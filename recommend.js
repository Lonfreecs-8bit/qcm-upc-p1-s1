// Entraînements recommandés (fonction pure) : de quoi lancer une séance utile en un toucher.
import { scorable, shuffle, chKey } from './select.js';

// stats : Map id -> { last, lastConf, due } ; chapters : [{ n, name }] ; blocks : { clé: libellé }.
// Renvoie au plus 4 propositions { id, title, why, list } (list : QCM déjà choisis et mélangés).
export function recommend(items, stats, chapters, blocks, { now = Date.now(), rnd = Math.random } = {}) {
  const pool = items.filter(scorable), out = [];
  const chName = k => { const c = chapters.find(x => x.k === k || String(x.n) === k); return c ? `Ch${c.n} ${c.name}` : `Ch${k}`; };
  const pct = x => Math.round(x * 100) + ' %';
  // priorité : jamais réussi d'abord, puis pas encore vu, puis le reste
  const prio = it => { const s = stats.get(it.id); return s ? (s.last < 1 ? 0 : 2) : 1; };
  const pickPrio = (list, n) => shuffle(list, rnd).sort((a, b) => prio(a) - prio(b)).slice(0, n);

  const sure = pool.filter(it => { const s = stats.get(it.id); return s && s.last < 1 && s.lastConf === 'sure'; });
  if (sure.length >= 3) out.push({ id: 'sure', title: 'Erreurs « sûr de moi »', why: `${sure.length} QCM où tu étais certain mais faux`, list: shuffle(sure, rnd).slice(0, 20) });

  const byCh = {};
  for (const it of pool) { const c = chKey(it); if (c) (byCh[c] ||= []).push(it); }
  const chRows = Object.entries(byCh).map(([c, list]) => {
    const seen = list.filter(it => stats.has(it.id));
    return { c, list, seen: seen.length, avg: seen.length ? seen.reduce((t, it) => t + stats.get(it.id).last, 0) / seen.length : null };
  });
  const weak = chRows.filter(r => r.seen >= 3 && r.avg < 0.85).sort((a, b) => a.avg - b.avg || b.list.length - a.list.length)[0];
  if (weak) out.push({ id: 'weak', title: `Point faible : ${chName(weak.c)}`, why: `Moyenne ${pct(weak.avg)} sur ${weak.seen} QCM vus`, list: pickPrio(weak.list, 20), ch: weak.c });

  const byBlk = {};
  for (const it of pool) (byBlk[it.blk] ||= []).push(it);
  const fresh = Object.entries(byBlk).map(([b, list]) => ({ b, list, unseen: list.filter(it => !stats.has(it.id)) }))
    .filter(r => r.unseen.length).sort((a, b) => a.unseen.length / a.list.length < b.unseen.length / b.list.length ? 1 : -1)[0];
  if (fresh) out.push({ id: 'new', title: `À découvrir : ${blocks[fresh.b] || fresh.b}`, why: `${fresh.unseen.length} QCM jamais vus dans ce bloc`, list: shuffle(fresh.unseen, rnd).slice(0, 15), blk: fresh.b });

  const due = pool.filter(it => { const s = stats.get(it.id); return s && s.due <= now; });
  const express = due.length ? shuffle(due, rnd).slice(0, 10) : pickPrio(pool, 10);
  if (express.length) out.push({ id: 'express', title: 'Révision express', why: due.length ? `10 QCM parmi tes ${due.length} à revoir` : '10 QCM mélangés, tout le programme', list: express });

  return out.slice(0, 4);
}
