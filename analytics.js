// Statistiques détaillées calculées à partir de l'historique des réponses (fonctions pures, sans accès au stockage).
import { next as nextState } from './scheduler.js';
import { chKey } from './select.js';

// Numéro de jour (entier) du jour local de l'instant t : insensible aux changements d'heure.
export const dnum = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
const weekStart = n => n - ((new Date(n * 864e5).getUTCDay() + 6) % 7); // lundi

const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const acc = () => ({ n: 0, sum: 0, perfect: 0, ids: new Set() });
const add = (o, a) => { o.n++; o.sum += a.score; if (a.score === 1) o.perfect++; o.ids.add(a.itemId); };
const fin = o => ({ n: o.n, avg: o.n ? o.sum / o.n : null, perfect: o.n ? o.perfect / o.n : null, uniq: o.ids.size });

// opts : { period: jours (0 = tout), mode: 'all' | 'daily' | …, now }
export function filterAttempts(attempts, { period = 0, mode = 'all', now = Date.now() } = {}) {
  const from = period ? dnum(now) - period + 1 : -Infinity;
  return attempts.filter(a => (mode === 'all' || a.mode === mode) && dnum(a.ts) >= from && typeof a.score === 'number');
}

// Plus longue série de jours consécutifs avec au moins une réponse.
export function bestStreak(attempts) {
  const days = [...new Set(attempts.map(a => dnum(a.ts)))].sort((a, b) => a - b);
  let best = 0, cur = 0, prev = null;
  for (const d of days) { cur = prev !== null && d === prev + 1 ? cur + 1 : 1; if (cur > best) best = cur; prev = d; }
  return best;
}

// byId : Map id -> QCM (pour bloc et chapitre). Renvoie tout ce que l'écran Stats affiche.
export function computeStats(attempts, byId, { period = 0, mode = 'all', now = Date.now() } = {}) {
  const list = filterAttempts(attempts, { period, mode, now });
  const all = acc(), blk = {}, ch = {}, conf = { sure: acc(), mid: acc(), doubt: acc(), none: acc() }, byMode = {}, perItem = new Map(), times = [];
  for (const a of list) {
    add(all, a);
    const it = byId.get(a.itemId);
    if (it) {
      add(blk[it.blk] ||= acc(), a);
      const c = chKey(it); if (c) add(ch[c] ||= acc(), a);
    }
    add(conf[a.conf && conf[a.conf] ? a.conf : 'none'], a);
    (byMode[a.mode] ||= acc()); add(byMode[a.mode], a);
    const p = perItem.get(a.itemId) || { n: 0, sum: 0, last: 0 }; p.n++; p.sum += a.score; p.last = a.ts; perItem.set(a.itemId, p);
    if (a.mode !== 'exam' && typeof a.ms === 'number' && a.ms > 0 && a.ms < 10 * 60000) times.push(a.ms);
  }
  const days = new Set(list.map(a => dnum(a.ts)));
  const sureWrong = conf.sure.n - conf.sure.perfect;
  const fixObj = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fin(v)]));
  return {
    n: all.n, avg: all.n ? all.sum / all.n : null, perfect: all.n ? all.perfect / all.n : null, uniq: all.ids.size, days: days.size,
    medianMs: median(times), sureWrong, sureN: conf.sure.n,
    byBlock: fixObj(blk), byChapter: fixObj(ch), byConf: fixObj(conf), byMode: fixObj(byMode),
    hardest: [...perItem.entries()].filter(([, p]) => p.n >= 2).map(([id, p]) => ({ id, n: p.n, avg: p.sum / p.n }))
      .sort((a, b) => a.avg - b.avg || b.n - a.n).slice(0, 10),
  };
}

// Courbe : une barre par jour (période ≤ 30 j) ou par semaine (au-delà). Renvoie [{ key, label, n, avg }] sans trou.
export function timeline(attempts, { period = 30, mode = 'all', now = Date.now() } = {}) {
  const list = filterAttempts(attempts, { period, mode, now });
  const step = period && period <= 30 ? 1 : 7;
  const end = dnum(now);
  let start = period ? end - period + 1 : (list.length ? Math.min(...list.map(a => dnum(a.ts))) : end);
  if (step === 7) start = weekStart(start);
  const b = new Map();
  for (const a of list) { const d = dnum(a.ts), k = step === 7 ? weekStart(d) : d, o = b.get(k) || { n: 0, sum: 0 }; o.n++; o.sum += a.score; b.set(k, o); }
  const out = [];
  for (let k = start; k <= end; k += step) { const o = b.get(k); out.push({ key: k, label: new Date(k * 864e5).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }), n: o ? o.n : 0, avg: o ? o.sum / o.n : null }); }
  return { step, bars: out.slice(-60) };
}

// Boîtes de la répétition espacée : { boxes:[n0..n5], due, overdue, soon }
export function leitner(stateMap, now = Date.now()) {
  const boxes = [0, 0, 0, 0, 0, 0]; let due = 0, soon = 0;
  const today = dnum(now);
  for (const s of stateMap.values()) {
    boxes[Math.min(5, Math.max(0, s.box | 0))]++;
    if (s.due <= now) due++; else if (dnum(s.due) - today <= 7) soon++;
  }
  return { boxes, due, soon };
}

// Reconstruit l'état de répétition espacée de chaque QCM en rejouant ses réponses dans l'ordre.
export function replayState(attempts, examDate, retention = 0.9) {
  const by = new Map();
  for (const a of attempts) { if (typeof a.score !== 'number') continue; (by.get(a.itemId) || by.set(a.itemId, []).get(a.itemId)).push(a); }
  const out = [];
  for (const [id, arr] of by) {
    arr.sort((x, y) => x.ts - y.ts);
    let st = null, n = 0;
    for (const a of arr) {
      const ns = nextState(st || undefined, a.score, a.ts, examDate, { conf: a.conf, retention });
      n++; st = { id, box: ns.box, due: ns.due, s: ns.s, d: ns.d, reps: ns.reps, lapses: ns.lapses, n, last: a.score, lastTs: a.ts, lastConf: a.conf || null };
    }
    out.push(st);
  }
  return out;
}

// Une ligne par réponse, pour un tableur.
export function toCSV(attempts, byId, sessById = new Map()) {
  const q = v => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ['date', 'heure', 'mode', 'qcm', 'bloc', 'chapitre', 'note', 'fautes', 'reponse', 'certitude', 'secondes', 'session'];
  const rows = attempts.slice().sort((a, b) => a.ts - b.ts).map(a => {
    const d = new Date(a.ts), it = byId.get(a.itemId);
    const pad = n => String(n).padStart(2, '0');
    return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, a.mode, a.itemId,
      it ? it.blk : '', it && it.tut && it.tut.ch ? it.tut.ch : '', String(a.score).replace('.', ','), a.fautes, (a.picked || []).join(''), a.conf || '',
      typeof a.ms === 'number' ? Math.round(a.ms / 1000) : '', a.sid && sessById.has(a.sid) ? a.sid : (a.sid || '')].map(q).join(';');
  });
  return '﻿' + [head.join(';'), ...rows].join('\r\n');
}
