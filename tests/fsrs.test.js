import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, review, retrievability, intervalFor } from '../fsrs.js';
import { next, DAY, startOfDay } from '../scheduler.js';
import { replayState } from '../analytics.js';

test('barème UPC → note FSRS', () => {
  assert.equal(grade(1, 'sure'), 4); assert.equal(grade(1, null), 3);
  assert.equal(grade(0.7), 2); assert.equal(grade(0.1), 1); assert.equal(grade(0), 1);
});

test('la stabilité croît avec les réussites et chute après un échec', () => {
  const t0 = Date.UTC(2026, 0, 1);
  let m = review(undefined, 3, t0), s1 = m.s;
  m = review(m, 3, t0 + 3 * DAY); assert.ok(m.s > s1);
  const good = m.s;
  const bad = review(m, 1, m.lastTs + 5 * DAY); assert.ok(bad.s < good); assert.equal(bad.lapses, 1);
});

test('retrievability : 90 % à l\'intervalle de la stabilité', () => {
  assert.ok(Math.abs(retrievability(intervalFor(10, 0.9), 10) - 0.9) < 1e-9);
  assert.ok(intervalFor(10, 0.95) < intervalFor(10, 0.9));
});

test('scheduler : plafonné la veille de l\'examen, jamais le jour même', () => {
  const now = Date.UTC(2026, 5, 1, 10), exam = '2026-06-10';
  let st; for (let i = 0; i < 6; i++) st = next(st, 1, now + i * DAY, exam, { conf: 'sure' });
  const cap = startOfDay(new Date(exam + 'T00:00:00').getTime()) - DAY;
  assert.ok(st.due <= cap); assert.ok(st.due > startOfDay(now));
});

test('rejeu de l\'historique : déterministe et complet', () => {
  const att = [{ itemId: 'a', score: 1, ts: 1e12, conf: 'sure' }, { itemId: 'a', score: 0.7, ts: 1e12 + 3 * DAY }, { itemId: 'b', score: 0, ts: 1e12 }];
  const x = replayState(att, null), y = replayState(att, null);
  assert.deepEqual(x, y); assert.equal(x.length, 2);
  const a = x.find(s => s.id === 'a'); assert.ok(a.s > 0); assert.equal(a.n, 2); assert.equal(a.last, 0.7); assert.equal(a.reps, 2);
  assert.ok(replayState(att, null, 0.95).find(s => s.id === 'a').due <= a.due);
});
