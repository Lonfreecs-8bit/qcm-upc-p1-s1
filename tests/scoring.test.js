import test from 'node:test';
import assert from 'node:assert/strict';
import { score, fautes } from '../scoring.js';
import { next } from '../scheduler.js';

test('barème UPC : 1 / 0,7 / 0,1 / 0', () => {
  const k = ['A', 'C'];
  assert.equal(score(['A', 'C'], k), 1);
  assert.equal(score(['A'], k), 0.7);
  assert.equal(score(['A', 'B'], k), 0.1);
  assert.equal(score(['B', 'D', 'E'], k), 0);
  assert.equal(fautes([], ['A']), 1);
});
test('Répétition espacée : une réussite espace, 1 faute raccourcit, 2 fautes ramènent vite', () => {
  const t0 = Date.UTC(2026, 10, 1), later = t0 + 10 * 864e5;
  let st = next(undefined, 1, t0); st = next(st, 1, t0 + 864e5 * 2); st = next(st, 1, t0 + 864e5 * 6);
  const ok = next(st, 1, later), hard = next(st, 0.7, later), ko = next(st, 0.1, later);
  assert.ok(ok.due > hard.due && hard.due >= ko.due); assert.ok(ko.s < st.s); assert.equal(ko.lapses, st.lapses + 1);
  assert.ok(ok.box >= hard.box && hard.box >= ko.box);
});
