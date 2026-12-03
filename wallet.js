// Portefeuille : achats, quêtes terminées, solde. L'état vit dans IndexedDB (kv) ; le solde est toujours recalculé.
import * as K from './coins.js';
import * as Q from './quests.js';
import { CATALOG } from './catalog.js';
let C = null;
export const W = { purchases: [], questsDone: [], loaded: false };
export const init = ctx => { C = ctx; };
export async function load() {
  W.purchases = (await C.DB.kvGet('purchases')) || []; W.questsDone = (await C.DB.kvGet('questsDone')) || []; W.loaded = true;
}
export const earned = () => !C || !W.loaded ? { total: 0, parts: {} } : K.coinsEarned({ xp: C.S.xp, badges: C.badges(), best: C.S.best, sessions: C.S.sessions, m: C.mastery(), quests: W.questsDone });
export const coins = () => K.balance(earned().total, W.purchases);
export const owns = id => K.owns(id, W.purchases, CATALOG);
export const can = id => K.canBuy(id, { purchases: W.purchases, earned: earned().total, badges: C.badges(), catalog: CATALOG });
export async function purchase(id) {
  const r = can(id); if (!r.ok) return r;
  W.purchases = K.buy(id, W.purchases, CATALOG); await C.DB.kvSet('purchases', W.purchases); return { ok: true };
}
export const questsDoneCount = () => W.questsDone.filter(q => !/:bonus$/.test(q.id)).length;

/* ---------- quêtes ---------- */
// Chapitre à proposer : le plus faible parmi ceux déjà vus, sinon le premier.
function pickChapter() {
  const m = C.mastery(), chs = C.S.chapters;
  const seen = chs.filter(c => m.ch[c.k] && m.ch[c.k].seen > 0 && m.ch[c.k].tier !== 'or').sort((a, b) => (m.ch[a.k].avg ?? 1) - (m.ch[b.k].avg ?? 1));
  const c = seen[0] || chs.find(x => m.ch[x.k]) || chs[0];
  return c ? { ch: c.k, chName: `${c.name}` } : {};
}
let cache = null;
export const todays = (now = Date.now()) => { const k = Q.dayKey(now); if (!cache || cache.k !== k || !cache.ctx.ch) cache = { k, ctx: pickChapter(), q: null }; return cache.q = Q.generate(now, cache.ctx); };
export async function loadData() {
  const attempts = await C.DB.getAll('attempts'), tfs = await C.DB.getAll('tf'), firstTs = new Map();
  for (const a of attempts) { const o = firstTs.get(a.itemId); if (o == null || a.ts < o) firstTs.set(a.itemId, a.ts); }
  return { attempts, tfs, firstTs, byId: C.S.byId, sessions: C.S.sessions };
}
// Détecte les quêtes terminées, enregistre leurs pièces une seule fois, renvoie la liste des nouvelles.
export async function checkQuests(now = Date.now()) {
  if (!W.loaded || !C.S.items.length) return [];
  const data = await loadData(), t = todays(now), have = new Set(W.questsDone.map(q => q.id)), fresh = [];
  const done = (list, bonusId, bonus, label) => {
    let all = true;
    for (const q of list) { if (Q.progress(q, data, now) >= q.goal) { if (!have.has(q.id)) fresh.push({ id: q.id, reward: q.reward, ts: now, title: q.title }); } else all = false; }
    if (list.length && all && !have.has(bonusId)) fresh.push({ id: bonusId, reward: bonus, ts: now, title: label });
  };
  done(t.daily, `${t.dk}:bonus`, Q.BONUS.d, 'Les 3 quêtes du jour');
  done(t.weekly, `${t.wk}:bonus`, Q.BONUS.w, 'Les 3 quêtes de la semaine');
  if (fresh.length) { W.questsDone = [...W.questsDone, ...fresh.map(({ id, reward, ts }) => ({ id, reward, ts }))]; await C.DB.kvSet('questsDone', W.questsDone); }
  return fresh;
}
export async function questsView(now = Date.now()) {
  const data = await loadData(), t = todays(now), { esc } = C, have = new Set(W.questsDone.map(q => q.id));
  const row = q => { const p = Q.progress(q, data, now), ok = p >= q.goal; return `<div class="quest ${ok ? 'ok' : ''}"><span class="qt">${esc(q.title)}</span><span class="qp"><i style="--p:${(p / q.goal).toFixed(3)}"></i></span><span class="num qn">${p}/${q.goal}</span><span class="num qr">${have.has(q.id) || ok ? '✓ ' : ''}+${q.reward}</span></div>`; };
  return `<section class="grp"><div class="ghead"><span>Quêtes du jour</span><span class="num">bonus +${Q.BONUS.d} si les 3</span></div><div class="pad2">${t.daily.map(row).join('')}</div></section>
    <section class="grp"><div class="ghead"><span>Quêtes de la semaine</span><span class="num">bonus +${Q.BONUS.w} si les 3</span></div><div class="pad2">${t.weekly.map(row).join('')}</div></section>`;
}
