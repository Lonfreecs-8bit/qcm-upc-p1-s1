import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor, totalXp, levelFor, levelStart, masteryTier, mastery, badgeCtx, evalBadges } from '../gamify.js';
import { scorable } from '../select.js';

test('XP par réponse', () => {
  assert.equal(xpFor(1), 15); assert.equal(xpFor(0.5), 5); assert.equal(xpFor(0.2), 2); assert.equal(xpFor(0), 0); assert.equal(xpFor(null), 0);
  assert.equal(totalXp([{ score: 1 }, { score: 0.5 }, { score: 0 }]), 20);
});

test('niveaux et seuils', () => {
  assert.equal(levelStart(1), 0); assert.equal(levelStart(2), 100); assert.equal(levelStart(3), 300);
  assert.equal(levelFor(0).n, 1); assert.equal(levelFor(99).n, 1); assert.equal(levelFor(100).n, 2); assert.equal(levelFor(299).n, 2); assert.equal(levelFor(300).n, 3);
  for (let xp = 0; xp < 200000; xp += 137) { const l = levelFor(xp); assert.ok(l.cur <= xp && xp < l.next, `xp ${xp}`); assert.ok(l.p >= 0 && l.p < 1); }
  assert.equal(levelFor(150).need, 150); assert.ok(levelFor(5000).title);
});

test('paliers de maîtrise', () => {
  assert.equal(masteryTier(0, 10, null), null);
  assert.equal(masteryTier(4, 10, 0.9), null);
  assert.equal(masteryTier(5, 10, 0.5), 'bronze');
  assert.equal(masteryTier(8, 10, 0.7), 'argent');
  assert.equal(masteryTier(10, 10, 0.84), 'argent');
  assert.equal(masteryTier(10, 10, 0.85), 'or');
});

const items = [
  ...Array.from({ length: 4 }, (_, i) => ({ id: 'g' + i, key: ['A'], blk: 'hea', tut: { ch: 22 } })),
  ...Array.from({ length: 4 }, (_, i) => ({ id: 'h' + i, key: ['A'], blk: 'hea', tut: { ch: 23 } })),
  { id: 'img', key: ['A'], blk: 'hea', flags: ['image'], tut: { ch: 22 } },
];

test('maîtrise par chapitre et bloc', () => {
  const stats = new Map(['g0', 'g1', 'g2', 'g3'].map(id => [id, { last: 1 }]));
  const m = mastery(items, stats, scorable);
  assert.equal(m.ch[22].total, 4); assert.equal(m.ch[22].tier, 'or'); assert.equal(m.ch[22].blk, 'hea');
  assert.equal(m.ch[23].tier, null); assert.equal(m.blk.hea.seen, 4); assert.equal(m.blk.hea.tier, 'bronze');
});

test('badges', () => {
  const day = 864e5, t0 = new Date(2026, 10, 2, 12).getTime();
  const attempts = Array.from({ length: 120 }, (_, i) => ({ score: i % 2 ? 1 : 0.5, ts: t0 + Math.floor(i / 20) * day }));
  const stats = new Map(items.filter(scorable).map(it => [it.id, { last: 1 }]));
  const ctx = badgeCtx({ attempts, sessions: [{ mode: 'exam', status: 'done', score: 26, max: 36 }], m: mastery(items, stats, scorable) });
  const got = new Set(evalBadges(ctx).filter(b => b.got).map(b => b.id));
  for (const id of ['perfect1', 'perfect10', 'n100', 'streak3', 'exam1', 'exam25', 'gold1', 'silverblk']) assert.ok(got.has(id), id);
  for (const id of ['perfect100', 'n500', 'streak7', 'exam36', 'race1', 'racewin']) assert.ok(!got.has(id), id);
});
