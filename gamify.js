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
export function badgeCtx({ attempts = [], sessions = [], m = { ch: {}, blk: {} }, raceWins = 0, streakNow = 0, extra = {} }) {
  const exams = sessions.filter(s => s.mode === 'exam' && s.status === 'done');
  const chs = Object.values(m.ch), byBlk = {};
  for (const c of chs) (byBlk[c.blk] ||= []).push(c);
  return {
    answered: attempts.length,
    perfect: attempts.filter(a => a.score === 1).length,
    streak: Math.max(bestStreak(attempts), streakNow),
    exams: exams.length,
    bestExam: exams.reduce((b, s) => Math.max(b, s.max ? (s.score || 0) / s.max : 0), 0),
    // seuils proportionnels : l'examen compte autant de QCM que la base le prévoit
    bestExam25: exams.some(s => s.max >= 30 && (s.score || 0) / s.max >= 0.7),
    examPerfect: exams.some(s => s.max >= 30 && (s.score || 0) >= s.max),
    goldCh: chs.filter(c => c.tier === 'or').length,
    silverBlock: Object.values(byBlk).some(l => l.length >= 2 && l.every(c => tierAtLeast(c.tier, 'argent'))),
    races: sessions.filter(s => s.mode === 'exam' && s.race && s.status === 'done').length,
    raceWins,
    ...habits(attempts, m),
    ...extra,
  };
}

// Habitudes déduites des dates de réponse : week-end complet, retour après une pause, tôt le matin, tard le soir.
export function habits(attempts, m = { ch: {} }) {
  const hr = a => new Date(a.ts).getHours();
  const days = [...new Set(attempts.map(a => { const d = new Date(a.ts); return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 864e5 + 0.5); }))].sort((a, b) => a - b);
  const dow = d => new Date(d * 864e5).getUTCDay();
  const set = new Set(days);
  return {
    night: attempts.filter(a => hr(a) >= 23 || hr(a) < 4).length,
    early: attempts.filter(a => hr(a) >= 5 && hr(a) < 7).length,
    comeback: days.some((d, i) => i > 0 && d - days[i - 1] >= 14),
    weekend: days.some(d => dow(d) === 6 && set.has(d + 1)),
    chPerfect: Object.values(m.ch || {}).some(c => c.tier === 'or' && c.avg === 1 && c.seen >= 5),
    polyvalent: (() => { const b = Object.values(m.blk || {}); return b.length >= 3 && b.every(x => x.seen >= 20); })(),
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
  { id: 'exam25', name: 'Admissible', desc: '70 % ou plus à un examen blanc', test: c => c.bestExam25 },
  { id: 'exam36', name: 'Major', desc: 'Sans-faute à un examen blanc', test: c => c.examPerfect },
  { id: 'gold1', name: 'Chapitre en or', desc: 'Un chapitre maîtrisé au niveau Or', test: c => c.goldCh >= 1 },
  { id: 'silverblk', name: 'Bloc solide', desc: "Tous les chapitres d'un bloc en Argent ou mieux", test: c => c.silverBlock },
  { id: 'race1', name: 'Sur la ligne', desc: 'Terminer une course du groupe', test: c => c.races >= 1 },
  { id: 'racewin', name: 'Premier de la course', desc: 'Gagner une course du groupe', test: c => c.raceWins >= 1 },
  { id: 'tf100', name: 'Éclair', desc: '100 cartes Vrai/Faux', test: c => (c.tfN || 0) >= 100 },
  { id: 'tf20row', name: 'Œil de lynx', desc: '20 bonnes cartes Vrai/Faux d\'affilée', test: c => (c.tfRow || 0) >= 20 },
  { id: 'quests10', name: 'Appliqué', desc: '10 quêtes terminées', test: c => (c.questsDone || 0) >= 10 },
  { id: 'quests50', name: 'Infatigable', desc: '50 quêtes terminées', test: c => (c.questsDone || 0) >= 50 },
  { id: 'notes10', name: 'Annotateur', desc: '10 notes personnelles', test: c => (c.notesN || 0) >= 10 },
  { id: 'fig10', name: 'Œil de lynx visuel', desc: '10 QCM à figure réussis sans faute', test: c => (c.figPerfect || 0) >= 10 },
  { id: 'chperfect', name: 'Chapitre parfait', desc: 'Un chapitre en Or sans aucune faute', test: c => c.chPerfect },
  { id: 'polyvalent', name: 'Polyvalent', desc: 'Au moins 20 QCM vus dans chaque matière', test: c => c.polyvalent },
  { id: 'comeback', name: 'De retour', desc: 'Reprendre après 14 jours de pause', test: c => c.comeback },
  { id: 'weekend', name: 'Week-end studieux', desc: 'Réviser le samedi et le dimanche', test: c => c.weekend },
  { id: 'nightowl', name: 'Oiseau de nuit', desc: '10 QCM entre 23 h et 4 h', test: c => c.night >= 10 },
  { id: 'earlybird', name: 'Lève-tôt', desc: '10 QCM entre 5 h et 7 h', test: c => c.early >= 10 },
];
export const evalBadges = ctx => BADGES.map(b => ({ id: b.id, name: b.name, desc: b.desc, got: !!b.test(ctx) }));
