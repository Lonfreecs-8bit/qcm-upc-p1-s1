// Prévision de note au concours : 2 000 concours simulés à partir de tes résultats récents par bloc. Fonctions pures.
// Pour chaque question tirée : si le bloc est déjà travaillé, la note suit ta répartition récente dans ce bloc (1 / 0,7 / 0,1 / 0) ;
// pour la part du bloc jamais vue, elle suit ta répartition « première rencontre » (premières réponses à un QCM).
import { LEVELS } from './scoring.js';
const SC = LEVELS; // barème UPC : 1, 0,7, 0,1, 0
const rngOf = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const dist = arr => { const c = [0, 0, 0, 0]; for (const s of arr) c[SC.indexOf(s) >= 0 ? SC.indexOf(s) : s >= .85 ? 0 : s >= .4 ? 1 : s >= .05 ? 2 : 3]++; return c; };
// Lissage : on ajoute k réponses « fictives » réparties comme la référence, pour ne pas sur-réagir à peu de données.
const smooth = (c, ref, k) => { const n = c.reduce((a, b) => a + b, 0), rn = ref.reduce((a, b) => a + b, 0) || 1; return c.map((x, i) => (x + k * ref[i] / rn) / (n + k)); };
const draw = (p, r) => { let x = r(); for (let i = 0; i < 4; i++) { x -= p[i]; if (x <= 0) return SC[i]; } return 0; };

// items, attempts (toutes), blocks : répartition de l'examen { bloc: n }, scorable : filtre des QCM notés.
export function predict({ items, attempts, blocks, scorable = () => true, now = Date.now(), n = 2000, days = 60 }) {
  const byId = new Map(items.map(i => [i.id, i])), from = now - days * 864e5;
  const recent = attempts.filter(a => a.ts >= from && typeof a.score === 'number' && byId.has(a.itemId));
  const total = Object.values(blocks).reduce((a, b) => a + b, 0);
  if (recent.length < 100) return { ok: false, reason: `Encore ${100 - recent.length} réponse${100 - recent.length > 1 ? 's' : ''} (sur les ${days} derniers jours) pour une prévision fiable.`, total };
  // premières rencontres : la première réponse à chaque QCM
  const firstSeen = new Map(); for (const a of attempts.slice().sort((x, y) => x.ts - y.ts)) if (!firstSeen.has(a.itemId)) firstSeen.set(a.itemId, a.score);
  const global = dist(recent.map(a => a.score)), first = smooth(dist([...firstSeen.values()]), global, 10);
  const perB = {}, seenB = {}, totB = {};
  for (const it of items) if (scorable(it)) totB[it.blk] = (totB[it.blk] || 0) + 1;
  for (const id of firstSeen.keys()) { const it = byId.get(id); if (it && scorable(it)) seenB[it.blk] = (seenB[it.blk] || 0) + 1; }
  for (const a of recent) { const b = byId.get(a.itemId).blk; (perB[b] ||= []).push(a.score); }
  const blk = Object.entries(blocks).map(([b, k]) => ({ b, k, p: smooth(dist(perB[b] || []), global, 12), cov: totB[b] ? Math.min(1, (seenB[b] || 0) / totB[b]) : 0, data: (perB[b] || []).length }));
  const withData = blk.filter(x => x.data >= 5).reduce((s, x) => s + x.k, 0);
  if (withData < total / 2) return { ok: false, reason: 'Travaille au moins la moitié des blocs du concours (5 réponses par bloc) pour une prévision fiable.', total };
  const r = rngOf(Math.floor(now / 864e5) * 7919 + recent.length), res = new Float64Array(n);
  for (let s = 0; s < n; s++) { let sum = 0; for (const x of blk) for (let q = 0; q < x.k; q++) sum += draw(r() < x.cov ? x.p : first, r); res[s] = sum; }
  res.sort();
  const pct = q => res[Math.min(n - 1, Math.floor(q * n))];
  return { ok: true, median: pct(0.5), lo: pct(0.1), hi: pct(0.9), total, blocks: blk.map(x => ({ b: x.b, k: x.k, exp: x.k * (x.cov * x.p.reduce((t, v, i) => t + v * SC[i], 0) + (1 - x.cov) * first.reduce((t, v, i) => t + v * SC[i], 0)), cov: x.cov })) };
}
