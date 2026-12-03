// Quêtes du jour (3) et de la semaine (3). Tirage fixe pour une date donnée ; progression recalculée depuis les réponses.
// Une quête terminée est enregistrée une fois pour toutes (id = date + emplacement) : ses pièces ne se perdent pas et ne se doublent pas.
import { chKey } from './select.js';
const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const mondayOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
export const weekKey = t => 'S' + dayKey(mondayOf(t));

const DAILY = [
  r => { const n = [15, 20, 25, 30][Math.floor(r() * 4)]; return { kind: 'n', goal: n, reward: 15 + n, title: `Répondre à ${n} QCM` }; },
  r => { const k = r() < 0.5 ? 3 : 5; return { kind: 'row', goal: k, reward: k === 3 ? 30 : 50, title: `${k} sans-faute d'affilée` }; },
  (r, c) => c.ch ? { kind: 'ch', ch: c.ch, goal: 10, reward: 35, title: `10 QCM sur ${c.chName || 'un chapitre'}` } : null,
  () => ({ kind: 'tf', goal: 20, reward: 25, title: 'Une série Vrai/Faux (20 cartes)' }),
  () => ({ kind: 'tfok', goal: 15, reward: 30, title: '15 bonnes cartes Vrai/Faux' }),
  () => ({ kind: 'err', goal: 5, reward: 30, title: "Revoir 5 QCM du carnet d'erreurs" }),
  () => ({ kind: 'sure', goal: 5, reward: 25, title: '5 sans-faute « sûr de moi »' }),
  () => ({ kind: 'new', goal: 10, reward: 30, title: 'Découvrir 10 nouveaux QCM' }),
];
const WEEKLY = [
  () => ({ kind: 'n', goal: 150, reward: 120, title: '150 QCM cette semaine' }),
  () => ({ kind: 'exam', goal: 1, reward: 150, title: 'Terminer un examen blanc' }),
  () => ({ kind: 'days', goal: 5, reward: 150, title: 'Réviser 5 jours cette semaine' }),
  () => ({ kind: 'perfect', goal: 40, reward: 120, title: '40 sans-faute' }),
  () => ({ kind: 'tf', goal: 100, reward: 100, title: '100 cartes Vrai/Faux' }),
];
export const BONUS = { d: 30, w: 100 };
function pick(list, n, r, ctx) {
  const idx = list.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const out = []; for (const i of idx) { if (out.length >= n) break; const q = list[i](r, ctx); if (q) out.push(q); }
  return out;
}
// ctx : { ch (clé de chapitre), chName }
export function generate(now, ctx = {}) {
  const dk = dayKey(now), wk = weekKey(now);
  const daily = pick(DAILY, 3, rng(hash('d' + dk)), ctx).map((q, i) => ({ ...q, id: `${dk}:${i}`, t: 'd' }));
  const weekly = pick(WEEKLY, 3, rng(hash('w' + wk)), ctx).map((q, i) => ({ ...q, id: `${wk}:${i}`, t: 'w' }));
  return { dk, wk, daily, weekly };
}
// data : { attempts, tfs, sessions, byId, firstTs: Map id → 1re réponse }
export function progress(q, data, now) {
  const from = q.t === 'd' ? new Date(new Date(now).setHours(0, 0, 0, 0)).getTime() : mondayOf(now);
  const to = q.t === 'd' ? from + 864e5 : from + 7 * 864e5;
  const inP = ts => ts >= from && ts < to;
  const att = data.attempts.filter(a => inP(a.ts)).sort((a, b) => a.ts - b.ts), tfs = (data.tfs || []).filter(t => inP(t.ts));
  let v = 0;
  switch (q.kind) {
    case 'n': v = att.length; break;
    case 'row': { let cur = 0; for (const a of att) { cur = a.score === 1 ? cur + 1 : 0; v = Math.max(v, cur); } break; }
    case 'ch': v = att.filter(a => { const it = data.byId.get(a.itemId); return it && chKey(it) === q.ch; }).length; break;
    case 'tf': v = tfs.length; break;
    case 'tfok': v = tfs.filter(t => t.ok).length; break;
    case 'err': v = att.filter(a => a.mode === 'errors').length; break;
    case 'sure': v = att.filter(a => a.conf === 'sure' && a.score === 1).length; break;
    case 'new': v = att.filter(a => data.firstTs && data.firstTs.get(a.itemId) === a.ts).length; break;
    case 'perfect': v = att.filter(a => a.score === 1).length; break;
    case 'exam': v = (data.sessions || []).filter(s => s.mode === 'exam' && s.status === 'done' && s.max >= 30 && inP(s.updatedTs || 0)).length; break;
    case 'days': v = new Set(att.map(a => dayKey(a.ts))).size; break;
  }
  return Math.min(q.goal, v);
}
