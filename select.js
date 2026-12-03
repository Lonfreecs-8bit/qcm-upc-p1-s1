// Construction des séances (fonctions pures, testables).
export const EXAM_BLOCKS = { hea: 8, biocell: 7, icm: 5, santepub: 4, chimie: 4, biochimie: 4, biophysique: 4 }; // = 36 (remplacé par le champ "exam" de la base importée)

// Chapitres. Un numéro de chapitre peut se répéter d'une matière à l'autre (Ch3 de HEA, Ch3 de Biocell) :
// quand la base déclare la matière de ses chapitres, la clé d'un chapitre est « matière:numéro », sinon son seul numéro (ancienne base).
// it.chk est calculé au chargement (annotateItems) ; chKey sert partout à la place de it.tut.ch.
export const chKey = it => (it.chk != null ? it.chk : it.tut && it.tut.ch != null && it.tut.ch !== '' ? String(it.tut.ch) : null);
export const perBlkChapters = chapters => (chapters || []).some(c => c && c.blk);
export const normChapters = (chapters = []) => { const per = perBlkChapters(chapters); return chapters.map(c => ({ ...c, k: per && c.blk ? `${c.blk}:${c.n}` : String(c.n) })); };
export function annotateItems(items, chapters) {
  const per = perBlkChapters(chapters);
  for (const it of items) { const c = it.tut && it.tut.ch; it.chk = c != null && c !== '' ? (per && it.blk ? `${it.blk}:${c}` : String(c)) : null; }
  return items;
}

// Figures : un QCM les déclare par "img" (ou "imgs"). Les images sont importées à part (images.js) ; setImages reçoit l'ensemble des identifiants présents.
let HAVE_IMG = new Set();
export const setImages = set => { HAVE_IMG = set instanceof Set ? set : new Set(set || []); };
export const imgIdsOf = it => (Array.isArray(it.imgs) ? it.imgs : it.img ? [it.img] : []).filter(x => typeof x === 'string' && x);
export const needsFigure = it => (it.flags || []).includes('image') || imgIdsOf(it).length > 0;
export const hasFigures = it => { const ids = imgIdsOf(it); return ids.length > 0 && ids.every(id => HAVE_IMG.has(id)); };
// Noté : corrigé connu, et, si le QCM repose sur une figure, ses images sont présentes sur l'appareil (sinon il reste chargé mais exclu de la note).
export const scorable = it => Array.isArray(it.key) && (!needsFigure(it) || hasFigures(it));

// stats : Map id -> { n, last, lastTs, box, due }
export const examTotal = (blocks = EXAM_BLOCKS) => Object.values(blocks).reduce((a, b) => a + b, 0);

// blocks : répartition par bloc { clé: nombre } ; par défaut EXAM_BLOCKS, ou celle fournie par la base (champ "exam").
export function pickExam(items, stats, rnd = Math.random, blocks = EXAM_BLOCKS) {
  const pool = items.filter(scorable);
  const byBlk = {};
  pool.forEach(it => (byBlk[it.blk] ||= []).push(it));
  const rank = it => { const s = stats.get(it.id); return (s ? 1 : 0) + rnd() * 0.5 + (s ? (s.lastTs || 0) / 1e15 : 0); };
  const chosen = [], used = new Set();
  for (const [b, n] of Object.entries(blocks)) {
    (byBlk[b] || []).slice().sort((a, c) => rank(a) - rank(c)).slice(0, n).forEach(it => { chosen.push(it); used.add(it.id); });
  }
  const total = examTotal(blocks);
  if (chosen.length < total) {
    pool.filter(it => !used.has(it.id)).sort((a, c) => rank(a) - rank(c)).slice(0, total - chosen.length).forEach(it => chosen.push(it));
  }
  return shuffle(chosen, rnd);
}

export function shuffle(a, rnd = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function todayPlan(items, stats, daysLeft, now = Date.now()) {
  const pool = items.filter(scorable);
  const due = pool.filter(it => { const s = stats.get(it.id); return s && s.due <= now; });
  const unseen = pool.filter(it => !stats.has(it.id));
  const horizon = Math.max(1, daysLeft - 3);
  const newQuota = Math.min(unseen.length, Math.max(5, Math.min(40, Math.ceil(unseen.length / horizon))));
  return { due, unseen, newQuota };
}

export function buildDaily(plan, rnd = Math.random) {
  const due = shuffle(plan.due, rnd).slice(0, 40);
  const fresh = shuffle(plan.unseen, rnd).slice(0, plan.newQuota);
  return shuffle(due.concat(fresh), rnd);
}

// Proportions de l'examen ramenées à n QCM (plus forts restes), pour une course rapide.
export function scaleBlocks(blocks = EXAM_BLOCKS, n = 10) {
  const tot = examTotal(blocks) || 1, rows = Object.entries(blocks).map(([b, k]) => { const x = k * n / tot; return { b, k: Math.floor(x), r: x - Math.floor(x) }; });
  let left = n - rows.reduce((t, x) => t + x.k, 0);
  rows.slice().sort((a, c) => c.r - a.r).forEach(x => { if (left > 0) { x.k++; left--; } });
  return Object.fromEntries(rows.filter(x => x.k > 0).map(x => [x.b, x.k]));
}
export const pickQuick = (items, stats, n = 10, rnd = Math.random, blocks = EXAM_BLOCKS) => pickExam(items, stats, rnd, scaleBlocks(blocks, n));

// f.blk / f.ch : 'all' ou 0 (tout), une valeur, ou un tableau de valeurs (vide = tout).
const asSet = (v, none) => (Array.isArray(v) ? (v.length ? new Set(v.map(String)) : null) : v && v !== none ? new Set([String(v)]) : null);
export function filterItems(items, f, stats) {
  const blks = asSet(f.blk, 'all'), chs = asSet(f.ch, 0);
  return items.filter(it => {
    if (!scorable(it)) return false;
    if (blks && !blks.has(it.blk)) return false;
    if (chs && !chs.has(chKey(it))) return false;
    if (f.src && f.src !== 'all' && it.src !== f.src) return false;
    if (f.unseen && stats.has(it.id)) return false;
    if (f.weak) { const s = stats.get(it.id); if (!s || s.last >= 1) return false; }
    return true;
  });
}
