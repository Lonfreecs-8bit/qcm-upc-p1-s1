// Récompenses : XP, niveaux, maîtrise par chapitre et badges. Fonctions pures, tout se recalcule à partir des réponses.
// Le serveur du mode en ligne applique exactement la même formule d'XP (voir qcm_group_stats dans supabase/schema.sql).
import { bestStreak } from './analytics.js';
import { chKey } from './select.js';

// XP d'une réponse : 10 × la note, + 5 pour un QCM parfait. 1 → 15, 0,7 → 7, 0,1 → 1, 0 → 0.
export const xpFor = score => (typeof score === 'number' ? Math.round(score * 10) + (score === 1 ? 5 : 0) : 0);
export const totalXp = attempts => attempts.reduce((t, a) => t + xpFor(a.score), 0);

// Niveau n atteint à 50·(n-1)·n XP : niveau 2 à 100 XP, niveau 3 à 300, niveau 4 à 600…
export const levelStart = n => 50 * (n - 1) * n;
const TITLES = ['Bizut', 'Carabin', 'Externe', 'Externe confirmé', 'Faisant fonction', 'Interne', 'Interne confirmé', 'Chef de clinique', 'Praticien', 'Agrégé', 'Professeur', 'Doyen'];
export const titleFor = n => TITLES[Math.min(TITLES.length, Math.ceil(n / 2)) - 1];
export function levelFor(xp) {
  xp = Math.max(0, xp | 0);
  let n = Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2); // racine de 50·n·(n-1) = xp
  while (levelStart(n + 1) <= xp) n++;
  while (n > 1 && levelStart(n) > xp) n--;
  const cur = levelStart(n), next = levelStart(n + 1);
  return { n, title: titleFor(n), xp, cur, next, into: xp - cur, need: next - xp, p: (xp - cur) / (next - cur) };
}

// Maîtrise : Bronze, Argent, Or selon la part des QCM vus et la moyenne de leur dernière note.
export const TIERS = { bronze: 'Bronze', argent: 'Argent', or: 'Or' };
export function masteryTier(seen, total, avg) {
  if (!total || !seen || avg == null) return null;
  const r = seen / total;
  if (r >= 1 && avg >= 0.85) return 'or';
  if (r >= 0.8 && avg >= 0.7) return 'argent';
  if (r >= 0.5 && avg >= 0.5) return 'bronze';
  return null;
}
const RANK = { bronze: 1, argent: 2, or: 3 };
export const tierAtLeast = (t, min) => (RANK[t] || 0) >= RANK[min];

// Progression par chapitre et par bloc. scorable : QCM notés. stats : Map id -> { last }.
// Renvoie { ch: { n: { total, seen, avg, tier, blk } }, blk: { b: { … } } } ; blk d'un chapitre = bloc le plus fréquent de ses QCM.
export function mastery(items, stats, scorable) {
  const mk = () => ({ total: 0, seen: 0, sum: 0, blks: {} });
  const ch = {}, blk = {};
  for (const it of items) {
    if (!scorable(it)) continue;
    const s = stats.get(it.id), c = chKey(it);
    const targets = [blk[it.blk] ||= mk()];
    if (c) { const o = (ch[c] ||= mk()); o.blks[it.blk] = (o.blks[it.blk] || 0) + 1; targets.push(o); }
    for (const o of targets) { o.total++; if (s) { o.seen++; o.sum += s.last; } }
  }
  const fin = o => { const avg = o.seen ? o.sum / o.seen : null; return { total: o.total, seen: o.seen, avg, tier: masteryTier(o.seen, o.total, avg) }; };
  const out = { ch: {}, blk: {} };
  for (const [k, o] of Object.entries(ch)) out.ch[k] = { ...fin(o), blk: Object.entries(o.blks).sort((a, b) => b[1] - a[1])[0][0] };
  for (const [k, o] of Object.entries(blk)) out.blk[k] = fin(o);
  return out;
}

// Contexte des badges, construit à partir des données de l'app.
// attempts : réponses ; sessions : historique ; m : résultat de mastery() ; raceWins : nombre de courses gagnées.
export function badgeCtx({ attempts = [], sessions = [], m = { ch: {}, blk: {} }, raceWins = 0, streakNow = 0 }) {
  const exams = sessions.filter(s => s.mode === 'exam' && s.status === 'done');
  const chs = Object.values(m.ch), byBlk = {};
  for (const c of chs) (byBlk[c.blk] ||= []).push(c);
  return {
    answered: attempts.length,
    perfect: attempts.filter(a => a.score === 1).length,
    streak: Math.max(bestStreak(attempts), streakNow),
    exams: exams.length,
    bestExam: exams.reduce((b, s) => Math.max(b, s.max ? (s.score || 0) / s.max : 0), 0),
    bestExam25: exams.some(s => s.max >= 36 && (s.score || 0) >= 25),
    examPerfect: exams.some(s => s.max >= 36 && (s.score || 0) >= s.max),
    goldCh: chs.filter(c => c.tier === 'or').length,
    silverBlock: Object.values(byBlk).some(l => l.length >= 2 && l.every(c => tierAtLeast(c.tier, 'argent'))),
    races: sessions.filter(s => s.mode === 'exam' && s.race && s.status === 'done').length,
    raceWins,
  };
}

export const BADGES = [
  { id: 'perfect1', name: 'Premier sans-faute', desc: 'Réussir un QCM sans aucune faute', test: c => c.perfect >= 1 },
  { id: 'perfect10', name: 'Main sûre', desc: '10 QCM parfaits', test: c => c.perfect >= 10 },
  { id: 'perfect100', name: 'Chirurgien', desc: '100 QCM parfaits', test: c => c.perfect >= 100 },
  { id: 'n100', name: 'Centurion', desc: 'Répondre à 100 QCM', test: c => c.answered >= 100 },
  { id: 'n500', name: 'Marathonien', desc: 'Répondre à 500 QCM', test: c => c.answered >= 500 },
  { id: 'n1000', name: 'Encyclopédie', desc: 'Répondre à 1000 QCM', test: c => c.answered >= 1000 },
  { id: 'streak3', name: 'Lancé', desc: '3 jours de suite', test: c => c.streak >= 3 },
  { id: 'streak7', name: 'Régulier', desc: '7 jours de suite', test: c => c.streak >= 7 },
  { id: 'streak30', name: 'Inarrêtable', desc: '30 jours de suite', test: c => c.streak >= 30 },
  { id: 'exam1', name: 'Baptême du feu', desc: 'Terminer un examen blanc', test: c => c.exams >= 1 },
  { id: 'exam25', name: 'Admissible', desc: 'Au moins 25 / 36 à un examen blanc', test: c => c.bestExam25 },
  { id: 'exam36', name: 'Major', desc: '36 / 36 à un examen blanc', test: c => c.examPerfect },
  { id: 'gold1', name: 'Chapitre en or', desc: 'Un chapitre maîtrisé au niveau Or', test: c => c.goldCh >= 1 },
  { id: 'silverblk', name: 'Bloc solide', desc: "Tous les chapitres d'un bloc en Argent ou mieux", test: c => c.silverBlock },
  { id: 'race1', name: 'Sur la ligne', desc: 'Terminer une course du groupe', test: c => c.races >= 1 },
  { id: 'racewin', name: 'Premier de la course', desc: 'Gagner une course du groupe', test: c => c.raceWins >= 1 },
];
export const evalBadges = ctx => BADGES.map(b => ({ id: b.id, name: b.name, desc: b.desc, got: !!b.test(ctx) }));
