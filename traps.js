// Pièges récurrents : les propositions (QCM + lettre) sur lesquelles tu te trompes encore et encore. Fonctions pures.
// Sources : les réponses aux QCM (coché à tort / oublié) et les cartes Vrai/Faux. Les erreurs récentes pèsent plus.
const DAY = 864e5;

// Vérité d'une proposition : pour une question posée « sur le FAUX », les lettres attendues sont les propositions fausses.
export const truth = (it, l) => { const k = Array.isArray(it.key) && it.key.includes(l); return (it.flags || []).includes('question-sur-le-faux') ? !k : k; };
export const scorableTF = it => Array.isArray(it.key) && !(it.flags || []).includes('image') && it.p;

// Renvoie Map "id|L" → { id, l, wrong, cocheTort, oubli, right, last: [true/false…] (plus récent à la fin), score, lastTs }
export function propHistory(attempts, tfs, byId, now = Date.now()) {
  const m = new Map(), get = (id, l) => { const k = id + '|' + l; let o = m.get(k); if (!o) m.set(k, o = { id, l, wrong: 0, cocheTort: 0, oubli: 0, right: 0, w: 0, last: [], lastTs: 0 }); return o; };
  const ev = [];
  for (const a of attempts) { const it = byId.get(a.itemId); if (!it || !Array.isArray(it.key) || !Array.isArray(a.picked)) continue; ev.push({ ts: a.ts, it, picked: a.picked }); }
  for (const t of tfs || []) { const it = byId.get(t.itemId); if (!it || !Array.isArray(it.key)) continue; ev.push({ ts: t.ts, it, tf: t }); }
  ev.sort((x, y) => x.ts - y.ts);
  for (const e of ev) {
    const age = Math.max(0, (now - e.ts) / DAY), wt = Math.pow(0.5, age / 30);
    if (e.tf) {
      const o = get(e.it.id, e.tf.l), ok = e.tf.ans === truth(e.it, e.tf.l);
      if (ok) { o.right++; o.last.push(true); } else { o.wrong++; o.w += wt; if (e.tf.ans) o.cocheTort++; else o.oubli++; o.last.push(false); }
      o.lastTs = Math.max(o.lastTs, e.ts); continue;
    }
    const key = e.it.key;
    for (const l of ['A', 'B', 'C', 'D', 'E']) {
      const p = e.picked.includes(l), k = key.includes(l), o = get(e.it.id, l);
      if (p === k) { if (o.wrong) { o.right++; o.last.push(true); } } // une proposition jamais ratée ne s'inscrit pas
      else { o.wrong++; o.w += wt; if (p) o.cocheTort++; else o.oubli++; o.last.push(false); }
      o.lastTs = Math.max(o.lastTs, e.ts);
    }
  }
  for (const o of m.values()) { o.last = o.last.slice(-5); o.score = o.w - 0.35 * o.last.filter(Boolean).length; }
  return m;
}
// Un piège : au moins 2 erreurs, et pas encore réussi 3 fois de suite depuis.
export const isTrap = o => o.wrong >= 2 && !(o.last.length >= 3 && o.last.slice(-3).every(Boolean)) && o.score > 0.25;
// Piège vaincu : il a été un piège (2 erreurs ou plus) et les 3 dernières fois sont justes.
export const isBeaten = o => o.wrong >= 2 && o.last.length >= 3 && o.last.slice(-3).every(Boolean);
export function traps(attempts, tfs, byId, now) {
  return [...propHistory(attempts, tfs, byId, now).values()].filter(isTrap).sort((a, b) => b.score - a.score || b.wrong - a.wrong);
}
