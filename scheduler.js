// Répétition espacée par QCM, plafonnée par la date d'examen.
import { grade, review, intervalFor, boxOf } from './fsrs.js';
export const DAY = 86400000;
export const INTERVALS = [1, 2, 4, 8, 16, 32]; // jours par boîte

export function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

export function daysUntil(dateStr, now = Date.now()) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  return Math.round((target - startOfDay(now)) / DAY);
}

// Répétition espacée FSRS (voir fsrs.js), plafonnée par la date d'examen.
// state = { s, d, lastTs, reps, lapses } | undefined ; sc = score du barème UPC (1, 0.7, 0.1, 0) ; opts = { conf, retention }
export function next(state, sc, now = Date.now(), examDate = null, opts = {}) {
  const r = Math.min(0.97, Math.max(0.7, +opts.retention || 0.9));
  const G = grade(sc, opts.conf), mem = review(state && state.s > 0 ? state : undefined, G, now);
  let days = G === 1 ? 1 : Math.max(1, Math.round(intervalFor(mem.s, r)));
  if (G === 2) days = Math.min(days, Math.max(1, Math.round(intervalFor(mem.s, r) * 0.8)));
  days = Math.min(days, 365);
  let due = startOfDay(now) + days * DAY;
  if (examDate) {
    const exam = startOfDay(new Date(examDate + 'T00:00:00').getTime());
    const cap = exam - DAY; // dernière révision la veille
    // Jamais « dû » le jour même : sinon un QCM réussi la veille de l'examen reviendrait aussitôt dans la séance.
    if (due > cap) due = Math.max(cap, startOfDay(now) + DAY);
  }
  return { box: boxOf(mem.s), due, s: mem.s, d: mem.d, reps: mem.reps, lapses: mem.lapses };
}
