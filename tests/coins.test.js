import test from 'node:test';
import assert from 'node:assert/strict';
import { coinsEarned, balance, canBuy, buy, mergePurchases, owns } from '../coins.js';
import { generate, progress, dayKey } from '../quests.js';
import { badgeCtx, evalBadges, habits } from '../gamify.js';

const cat = { a: { price: 100 }, b: { price: 50, badge: 'perfect1' }, free: { price: 0 } };
test('pièces : XP, séries, examens, maîtrise', () => {
  const r = coinsEarned({ xp: 255, best: 7, sessions: [{ mode: 'exam', status: 'done', max: 36, score: 30 }, { mode: 'exam', status: 'done', max: 10, score: 5 }], m: { ch: { 'x:1': { tier: 'or' }, 2: { tier: 'bronze' } } }, quests: [{ id: 'q', reward: 30 }, { id: 'q', reward: 30 }] });
  assert.equal(r.parts.answers, 25); assert.equal(r.parts.streak, 30 + 80);
  assert.equal(r.parts.exams, 40 + (30 - 18) + 10); assert.equal(r.parts.mastery, 160); assert.equal(r.parts.quests, 30);
});
test('achat : solde, badge requis, prix figé, fusion sans double débit', () => {
  assert.deepEqual(canBuy('a', { earned: 50, catalog: cat }), { ok: false, reason: 'coins', missing: 50 });
  assert.equal(canBuy('b', { earned: 500, badges: [], catalog: cat }).reason, 'badge');
  assert.equal(canBuy('b', { earned: 500, badges: [{ id: 'perfect1', got: true }], catalog: cat }).ok, true);
  assert.equal(canBuy('free', { earned: 0, catalog: cat }).reason, 'owned'); assert.equal(owns('free', [], cat), true);
  const p = buy('a', [], cat, 5); cat.a.price = 999; assert.equal(balance(150, p), 50);
  const m = mergePurchases(p, [{ id: 'a', price: 100, ts: 1 }, { id: 'zz', price: 1, ts: 1 }], cat); assert.equal(m.length, 1); assert.equal(m[0].ts, 1);
});
test('quêtes : tirage stable, progression plafonnée, chapitres par clé', () => {
  const now = new Date(2026, 8, 14, 12).getTime(), a = generate(now, { ch: 'hea:2', chName: 'Cœur' }), b = generate(now, { ch: 'hea:2', chName: 'Cœur' });
  assert.deepEqual(a, b); assert.equal(a.daily.length, 3); assert.equal(a.weekly.length, 3);
  const byId = new Map([[1, { chk: 'hea:2' }], [2, { chk: 'bio:2' }]]);
  const q = { t: 'd', kind: 'ch', ch: 'hea:2', goal: 2 };
  const att = [1, 1, 1, 2].map((id, i) => ({ itemId: id, ts: now + i, score: 1 }));
  assert.equal(progress(q, { attempts: att, byId }, now), 2);
  assert.equal(progress({ t: 'd', kind: 'row', goal: 9 }, { attempts: att, byId }, now), 4);
  assert.equal(dayKey(now), '2026-09-14');
});
test('badges : seuils d\'examen proportionnels, habitudes', () => {
  const sessions = [{ mode: 'exam', status: 'done', max: 40, score: 28 }];
  const b = evalBadges(badgeCtx({ sessions }));
  assert.equal(b.find(x => x.id === 'exam25').got, true); assert.equal(b.find(x => x.id === 'exam36').got, false);
  const d = x => new Date(2026, 8, x, 23, 30).getTime(); // 12 sept = samedi
  const h = habits([{ ts: d(12) }, { ts: d(13) }, { ts: d(30) }]);
  assert.equal(h.weekend, true); assert.equal(h.comeback, true);
});

import { derive, checkPalette, contrast, veilFor, isHex } from '../colors.js';
import { THEMES, ACCESSORIES, FEATURES, CATALOG, paletteOf } from '../catalog.js';
test('boutique : tous les thèmes sont lisibles, ids uniques, badges connus', async () => {
  const { BADGES } = await import('../gamify.js'), known = new Set(BADGES.map(b => b.id));
  assert.equal(new Set([...THEMES, ...ACCESSORIES, ...FEATURES].map(x => x.id)).size, THEMES.length + ACCESSORIES.length + FEATURES.length);
  for (const t of THEMES) { assert.deepEqual(checkPalette(paletteOf(t)), [], t.id); assert.ok(isHex(t.bg) && isHex(t.acc)); }
  for (const x of Object.values(CATALOG)) { assert.ok(x.price > 0); if (x.badge) assert.ok(known.has(x.badge), x.badge); }
});
test('couleurs : une palette illisible est corrigée, le voile s\'adapte à l\'image', () => {
  const p = derive('#202020', '#303030', 'dark'); assert.deepEqual(checkPalette(p), []);
  assert.ok(contrast(p.acc, p.bg) >= 3);
  assert.notDeepEqual(checkPalette({ ...p, tx: '#333333' }), []);
  assert.ok(veilFor(0.9, 'dark') > veilFor(0.1, 'dark')); assert.ok(veilFor(0.5, 'light') <= 0.85);
});

import { moodFor, stageOf } from '../doudou.js';
test('Doudou : humeur et stade', () => {
  assert.equal(moodFor({ hour: 2 }), 'sleepy'); assert.equal(moodFor({ hour: 12, lastScore: 0 }), 'sad');
  assert.equal(moodFor({ hour: 12, lastScore: 1 }), 'proud'); assert.equal(moodFor({ hour: 12, lastTs: 1, now: 9e9 }), 'sad');
  assert.equal(stageOf(1), 0); assert.equal(stageOf(6), 2); assert.equal(stageOf(99), 5);
});
