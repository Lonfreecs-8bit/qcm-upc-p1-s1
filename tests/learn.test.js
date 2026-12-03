import test from 'node:test';
import assert from 'node:assert/strict';
import { truth, traps, isBeaten } from '../traps.js';
import { search, tokens } from '../search.js';
import { predict } from '../predict.js';
import { buildBackup, validateBackup, planImport } from '../backup.js';
import { mergeNote } from '../notes.js';
import { makeQcmReport, mergeReports, exportDoc, validateExport } from '../reports.js';
import { LEVELS, scoreFromFautes } from '../scoring.js';

const it = (id, key, extra = {}) => ({ id, q: `Énoncé ${id} épithélium`, p: { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e' }, key, blk: 'hea', ...extra });

test('barème : un seul tableau LEVELS', () => {
  assert.deepEqual(LEVELS, [1, 0.7, 0.1, 0]); assert.equal(scoreFromFautes(1), 0.7); assert.equal(scoreFromFautes(5), 0);
});

test('pièges : 2 erreurs sur la même proposition, vaincu après 3 réussites', () => {
  const byId = new Map([['a', it('a', ['A'])]]);
  const att = [{ itemId: 'a', ts: Date.now() - 3e5, picked: ['B'] }, { itemId: 'a', ts: Date.now() - 2e5, picked: ['B'] }];
  const t = traps(att, [], byId); assert.ok(t.some(x => x.l === 'B' && x.cocheTort === 2));
  const ok = [...att, ...[1, 2, 3].map(i => ({ itemId: 'a', ts: Date.now() - 1e5 + i, picked: ['A'] }))];
  assert.equal(traps(ok, [], byId).length, 0);
  assert.equal(truth(it('q', ['A'], { flags: ['question-sur-le-faux'] }), 'A'), false);
});

test('recherche : accents ignorés, tous les mots', () => {
  const items = [it('a', ['A']), it('b', ['B'], { q: 'Autre sujet glycolyse' })];
  assert.deepEqual(search(items, 'epithelium').map(r => r.it.id), ['a']);
  assert.equal(search(items, 'epithelium glycolyse').length, 0);
  assert.ok(tokens('Épithélium').includes('epithelium'));
});

test('prévision : refuse sans données, puis donne une fourchette cohérente', () => {
  const items = []; for (let i = 0; i < 40; i++) items.push(it('x' + i, ['A'], { blk: i < 20 ? 'hea' : 'icm' }));
  assert.equal(predict({ items, attempts: [], blocks: { hea: 4, icm: 4 } }).ok, false);
  const now = Date.now(), att = items.flatMap((x, i) => [0, 1, 2].map(k => ({ itemId: x.id, ts: now - (k + i) * 1e5, score: k === 0 ? 1 : 0.7 })));
  const r = predict({ items, attempts: att, blocks: { hea: 4, icm: 4 }, now });
  assert.equal(r.ok, true); assert.ok(r.lo <= r.median && r.median <= r.hi && r.hi <= r.total); assert.equal(r.total, 8);
});

test('notes : fusion champ par champ, étiquettes réunies', () => {
  const m = mergeNote({ id: 'a', page: '12', tags: ['x'], ts: 1 }, { id: 'a', text: 'ok', tags: ['y'], ts: 5 });
  assert.equal(m.page, '12'); assert.equal(m.text, 'ok'); assert.deepEqual(m.tags.sort(), ['x', 'y']);
});

test('signalements : un seul actif par QCM, export validé', () => {
  assert.equal(makeQcmReport({ qid: 'a', why: [] }).ok, false);
  const r1 = makeQcmReport({ qid: 'a', why: ['enonce'], note: 'faux' }, 1000).rec, r2 = makeQcmReport({ qid: 'a', why: ['correction'] }, 2000, r1).rec;
  assert.equal(r2.i, r1.i); assert.equal(mergeReports([r1], [r2]).length, 1);
  assert.equal(validateExport(exportDoc([r2], {})), true);
});

test('sauvegarde : cartes V/F et signalements font l\'aller-retour, la fusion n\'ajoute pas de doublon', () => {
  const rep = makeQcmReport({ qid: 'a', why: ['typo'] }, 1000).rec;
  const doc = buildBackup({ attempts: [{ itemId: 'a', ts: 1, score: 1 }], state: [], notes: [{ id: 'a', fav: true, ts: 3 }], settings: {}, sessions: [], items: [it('a', ['A'])], tf: [{ itemId: 'a', l: 'A', ts: 5, ok: true, ans: true }], reports: [rep] });
  assert.equal(validateBackup(JSON.parse(JSON.stringify(doc))).ok, true);
  const local = { attempts: [], notes: new Map(), sessions: [], settings: {}, byId: new Map(), examDate: null, tf: [], reports: [] };
  const p1 = planImport(doc, local, 'merge'); assert.equal(p1.sum.tf, 1); assert.equal(p1.sum.reports, 1); assert.equal(p1.sum.notes, 1);
  const again = planImport(doc, { ...local, tf: doc.tf, reports: doc.reports, notes: new Map([['a', doc.notes[0]]]) }, 'merge');
  assert.equal(again.sum.tf, 0); assert.equal(again.sum.notes, 0);
  const rep2 = planImport(doc, local, 'replace'); assert.equal(rep2.sum.tf, 1);
});
