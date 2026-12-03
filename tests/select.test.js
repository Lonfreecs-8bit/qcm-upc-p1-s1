import test from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, scaleBlocks, pickQuick, EXAM_BLOCKS } from '../select.js';
import { recommend } from '../recommend.js';

const items = [
  { id: 'a', key: ['A'], blk: 'hea', src: 'annales', tut: { ch: 22 } },
  { id: 'b', key: ['B'], blk: 'hea', src: 'eb', tut: { ch: 23 } },
  { id: 'c', key: ['C'], blk: 'icm', src: 'annales', tut: { ch: 10 } },
  { id: 'd', key: null, blk: 'icm', src: 'annales', tut: { ch: 10 } },
];
const ids = l => l.map(i => i.id).sort().join('');

test('filterItems : ancienne forme', () => {
  const st = new Map();
  assert.equal(ids(filterItems(items, { blk: 'all', ch: 0, src: 'all' }, st)), 'abc');
  assert.equal(ids(filterItems(items, { blk: 'hea', ch: 0 }, st)), 'ab');
  assert.equal(ids(filterItems(items, { blk: 'all', ch: 10 }, st)), 'c');
});

test('filterItems : tableaux', () => {
  const st = new Map([['a', { last: 1 }], ['b', { last: 0.5 }]]);
  assert.equal(ids(filterItems(items, { blk: [], ch: [] }, st)), 'abc');
  assert.equal(ids(filterItems(items, { blk: ['hea', 'icm'], ch: [22, 10] }, st)), 'ac');
  assert.equal(ids(filterItems(items, { ch: [22, 23], src: 'annales' }, st)), 'a');
  assert.equal(ids(filterItems(items, { ch: [], unseen: true }, st)), 'c');
  assert.equal(ids(filterItems(items, { weak: true }, st)), 'b');
});

test('course rapide : proportions', () => {
  const b = scaleBlocks(EXAM_BLOCKS, 10);
  assert.equal(Object.values(b).reduce((x, y) => x + y, 0), 10);
  assert.ok(b.hea >= 2);
  const many = Array.from({ length: 60 }, (_, i) => ({ id: 'q' + i, key: ['A'], blk: Object.keys(EXAM_BLOCKS)[i % 7] }));
  assert.equal(pickQuick(many, new Map(), 10).length, 10);
});

test('recommandations', () => {
  const pool = Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i, key: ['A'], blk: i < 20 ? 'hea' : 'icm', tut: { ch: i < 10 ? 22 : i < 20 ? 23 : 10 } }));
  const stats = new Map();
  for (let i = 0; i < 10; i++) stats.set('x' + i, { last: i < 4 ? 0 : 1, lastConf: i < 4 ? 'sure' : null, due: 0 });
  for (let i = 10; i < 15; i++) stats.set('x' + i, { last: 0.2, due: Date.now() + 1e9 });
  const r = recommend(pool, stats, [{ n: 23, name: 'Hanche' }], { hea: 'HEA', icm: 'ICM' });
  const by = Object.fromEntries(r.map(x => [x.id, x]));
  assert.equal(by.sure.list.length, 4);
  assert.equal(by.weak.ch, '23'); assert.match(by.weak.title, /Hanche/);
  assert.equal(by.new.blk, 'icm');
  assert.equal(by.express.list.length, 10);
  assert.ok(r.length <= 4);
  assert.equal(recommend([], new Map(), [], {}).length, 0);
});
