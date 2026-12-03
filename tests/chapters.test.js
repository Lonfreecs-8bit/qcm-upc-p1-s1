import test from 'node:test';
import assert from 'node:assert/strict';
import { chKey, normChapters, annotateItems, filterItems, scorable } from '../select.js';
import { mastery } from '../gamify.js';
import { recommend } from '../recommend.js';
import { computeStats } from '../analytics.js';

const chapters = normChapters([{ blk: 'hea', n: 3, name: 'Épithélium' }, { blk: 'biocell', n: 3, name: 'Membrane' }]);
const mk = (id, blk, ch) => ({ id, key: ['A'], blk, tut: { ch, name: 'x' } });
const items = annotateItems([mk('h1', 'hea', 3), mk('h2', 'hea', 3), mk('b1', 'biocell', 3)], chapters);

test('clés de chapitre : par matière quand la base le déclare', () => {
  assert.deepEqual(chapters.map(c => c.k), ['hea:3', 'biocell:3']);
  assert.equal(chKey(items[0]), 'hea:3'); assert.equal(chKey(items[2]), 'biocell:3');
});

test('ancienne base (chapitres sans matière) : le numéro seul', () => {
  const old = normChapters([{ n: 22, name: 'Genou' }]);
  assert.equal(old[0].k, '22');
  const its = annotateItems([mk('a', 'hea', 22)], old);
  assert.equal(chKey(its[0]), '22');
  assert.equal(chKey({ tut: { ch: 5 } }), '5');
  assert.equal(chKey({ tut: null }), null);
});

test('deux chapitres de même numéro restent séparés', () => {
  const m = mastery(items, new Map(), scorable);
  assert.equal(m.ch['hea:3'].total, 2); assert.equal(m.ch['biocell:3'].total, 1); assert.equal(m.ch['hea:3'].blk, 'hea');
  const f = filterItems(items, { ch: ['biocell:3'] }, new Map());
  assert.deepEqual(f.map(i => i.id), ['b1']);
  const st = computeStats([{ itemId: 'h1', score: 1, ts: 1, mode: 'train' }, { itemId: 'b1', score: 0, ts: 2, mode: 'train' }], new Map(items.map(i => [i.id, i])));
  assert.equal(st.byChapter['hea:3'].n, 1); assert.equal(st.byChapter['biocell:3'].n, 1);
});

test('recommandation : le chapitre faible garde sa matière', () => {
  const pool = annotateItems([...Array.from({ length: 4 }, (_, i) => mk('w' + i, 'biocell', 3)), ...Array.from({ length: 4 }, (_, i) => mk('s' + i, 'hea', 3))], chapters);
  const stats = new Map(pool.map(i => [i.id, { last: i.blk === 'biocell' ? 0.1 : 1, due: Date.now() + 1e9 }]));
  const r = recommend(pool, stats, chapters, { hea: 'HEA', biocell: 'Biocell' });
  const weak = r.find(x => x.id === 'weak');
  assert.equal(weak.ch, 'biocell:3'); assert.match(weak.title, /Membrane/);
});

import { validateBase } from '../validate.js';
const base = tut => ({ kind: 'qcm-base', schemaVersion: 1, blocks: { hea: 'HEA', bio: 'Bio' }, tut, items: [{ id: 'a', q: 'q', p: { A: '1', B: '2', C: '3', D: '4', E: '5' }, key: ['A'] }] });
test('validation des chapitres', () => {
  assert.equal(validateBase(base({ chapters: [{ n: 3, name: 'x', blk: 'hea' }, { n: 3, name: 'y', blk: 'bio' }] })).ok, true);
  const dup = validateBase(base({ chapters: [{ n: 3, name: 'x' }, { n: 3, name: 'y' }] }));
  assert.equal(dup.ok, false); assert.match(dup.errors[0], /blk/);
  assert.equal(validateBase(base({ chapters: [{ n: 0, name: 'x' }] })).ok, false);
  assert.equal(validateBase(base({ chapters: [{ n: 3, name: 'x', blk: 'zz' }] })).warnings.length, 1);
  assert.equal(validateBase(base(undefined)).ok, true);
  assert.equal(validateBase(base({ chapters: [{ n: 1, name: 'a', blk: 'hea' }, { n: 2, name: 'b' }] })).warnings.length, 1);
});
