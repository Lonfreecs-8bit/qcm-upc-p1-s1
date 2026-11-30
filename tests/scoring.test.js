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
test('Leitner : 1 faute (0,7) garde la boîte, 2 fautes la remet à 0', () => {
  const now = Date.UTC(2026, 10, 30);
  assert.equal(next({ box: 3 }, 0.7, now).box, 3);
  assert.equal(next({ box: 3 }, 0.1, now).box, 0);
  assert.equal(next({ box: 3 }, 1, now).box, 4);
});
