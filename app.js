import * as DB from './db.js';
import { LETTERS, fautes, scoreFromFautes, fmt } from './scoring.js';
import { next as nextState, daysUntil } from './scheduler.js';
import { validateBase, parseCorrections } from './validate.js';
import { buildBackup, validateBackup, describeBackup, planImport } from './backup.js';
import { replayState, toCSV } from './analytics.js';
import { initHistory, viewStats } from './history.js';
import { pickExam, pickQuick, todayPlan, buildDaily, scorable, examTotal, EXAM_BLOCKS, chKey, normChapters, annotateItems, needsFigure } from './select.js';
import * as Images from './images.js';
import { ic, flame, medal } from './icons.js';
import { xpFor, totalXp, levelFor, mastery as masteryOf, badgeCtx, evalBadges } from './gamify.js';
import { bestStreak } from './analytics.js';
import * as FX from './fx.js';
import { initTrain, viewTrain } from './train.js';
import * as M from './motion.js';
import * as Learn from './learn.js';
import * as Notes from './notes.js';
import * as Print from './print.js';
import * as Reports from './reports.js';
import { predict } from './predict.js';
import { initOverlay } from './palette.js';
import { dayKey, activeDays, streak, lastDays, doneToday } from './stats.js';
import * as Cloud from './cloud.js';
import * as Wallet from './wallet.js';
import * as Shop from './shop.js';
import * as Doudou from './doudou.js';
import * as Guide from './guide.js';
import * as Focus from './focus.js';
import { initGroup, viewGroup, stopGroup, mountRaceBar, mountRaceRanking, homeGroupCard } from './group.js';

const DEFAULT_EXAM = '2027-01-15';
const EXAM_MIN = 45;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APPLE = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '') || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent || ''));
const MOD = APPLE ? '⌘' : 'Ctrl';
const plural = (n, a, b) => (n > 1 ? b : a);

/* ---------- préférences d'apparence (propres à chaque appareil, hors sauvegarde) ---------- */
const ACCENTS = [ // id, libellé, sombre, clair, texte sur sombre, texte sur clair
  ['glace', 'Glace', '#6FD3FF', '#08678C', '#04141C', '#FFFFFF'], ['bleu', 'Bleu', '#6C9BFF', '#1F4FD6', '#04141C', '#FFFFFF'],
  ['violet', 'Violet pastel', '#B9A4FF', '#6246D1', '#04141C', '#FFFFFF'], ['rose', 'Rose', '#FF9CC8', '#BE2A72', '#04141C', '#FFFFFF'],
  ['vert', 'Vert', '#5FD9A0', '#12724A', '#04141C', '#FFFFFF'], ['ambre', 'Ambre', '#FFC15A', '#8A5600', '#04141C', '#FFFFFF'],
  ['graphite', 'Graphite', '#E7E9ED', '#14171C', '#04141C', '#FFFFFF'],
];
const PREF_OPTS = { theme: ['auto', 'dark', 'light'], accent: ACCENTS.map(a => a[0]), nav: ['auto', 'side', 'bottom'], motion: ['auto', 'full', 'reduced'], sound: ['on', 'off'], swipe: ['on', 'off'], font: ['inter', 'atkinson', 'lexend', 'literata', 'opendyslexic'], fsize: ['m', 'l', 'xl'], lh: ['normal', 'roomy'] };
const HIDEABLE = ['exam', 'errors', 'stats'];
const DEF_PREFS = { theme: 'auto', accent: 'glace', nav: 'auto', motion: 'auto', sound: 'on', swipe: 'on', font: 'inter', fsize: 'm', lh: 'normal', menuHide: [] };
const cleanPrefs = p => { const o = { ...DEF_PREFS }; for (const k in PREF_OPTS) if (p && PREF_OPTS[k].includes(p[k])) o[k] = p[k]; o.menuHide = p && Array.isArray(p.menuHide) ? p.menuHide.filter(x => HIDEABLE.includes(x)) : []; return o; };

Reports.captureErrors(); // journal des erreurs JavaScript, joint aux signalements de bug
const S = {
  items: [], byId: new Map(), stats: new Map(), notes: new Map(), blocks: {}, chapters: [], examBlocks: EXAM_BLOCKS,
  settings: { examDate: DEFAULT_EXAM }, session: null, pending: null, mode: 'indexeddb', lastExam: null, lastBackup: null, attempts: 0,
  prefs: { ...DEF_PREFS }, sessions: [], days: new Set(), todayDaily: 0, sureOnly: false,
  filters: { blks: [], chs: [], src: 'all', n: 20, pick: 'all', tab: 'blk', q: '', last: null },
  // récompenses (recalculées depuis les réponses à chaque chargement)
  xp: 0, perfect: 0, best: 0, week: { start: 0, n: 0 }, raceWins: [], badgesSeen: null,
};
let MASTERY = null; // cache de la maîtrise par chapitre / bloc, invalidé à chaque réponse
const mastery = () => (MASTERY ||= masteryOf(S.items, S.stats, scorable));
// Lundi 0 h (heure locale) de la semaine de t.
const mondayOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
let timerId = null;
const Q = { qhost: null, revealing: false, revealTimer: 0, busy: false, asked: false };

function applyPrefs() {
  const d = document.documentElement, p = S.prefs;
  const skin = d.dataset.skin; // un thème acheté impose son mode clair ou sombre
  if (!skin) { if (p.theme === 'auto') delete d.dataset.theme; else d.dataset.theme = p.theme; }
  d.dataset.accent = p.accent; d.dataset.nav = p.nav; d.dataset.font = p.font; d.dataset.fsize = p.fsize; d.dataset.lh = p.lh;
  if (p.motion === 'auto') delete d.dataset.motion; else d.dataset.motion = p.motion;
  M.setMotion(p.motion); FX.setSound(p.sound !== 'off');
  const light = p.theme === 'light' || (p.theme === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  const m = document.querySelector('meta[name=theme-color]'); if (m && !skin) m.content = light ? '#F6F7F9' : '#0D0F12';
}
async function setMenuHide(id, hide) {
  const set = new Set(S.prefs.menuHide || []); hide ? set.add(id) : set.delete(id); S.prefs.menuHide = [...set];
  try { localStorage.setItem('qcm-upc-prefs', JSON.stringify(S.prefs)); } catch (e) { /* ignoré */ }
  try { await DB.kvSet('prefs', S.prefs); } catch (e) { console.error(e); }
  renderNav(); route();
}
async function setPref(k, v) {
  if (!PREF_OPTS[k] || !PREF_OPTS[k].includes(v)) return;
  S.prefs[k] = v; applyPrefs();
  try { localStorage.setItem('qcm-upc-prefs', JSON.stringify(S.prefs)); } catch (e) { /* stockage local indisponible : on garde la valeur en mémoire */ }
  try { await DB.kvSet('prefs', S.prefs); } catch (e) { console.error(e); }
}
const wideMQ = matchMedia('(min-width: 1000px)');
const syncWide = () => document.documentElement.toggleAttribute('data-wide', wideMQ.matches);
if (wideMQ.addEventListener) wideMQ.addEventListener('change', syncWide); syncWide();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyPrefs);

/* ---------- utilitaires ---------- */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
const say = msg => { const s = $('#sr'); if (s) { s.textContent = ''; setTimeout(() => { s.textContent = msg; }, 30); } };
const tutLabel = it => {
  const t = it.tut; if (!t) return S.blocks[it.blk] || 'Matière non identifiée';
  const pg = t.p ? `p. ${t.p[0]}${t.p[1] ? '–' + t.p[1] : '+'}` : '';
  return t.ch ? `Ch${t.ch}, ${t.name}${pg ? ', ' + pg : ''}` : `${t.name}${pg ? ', ' + pg : ''}`;
};
const tutConf = c => ({ base: 'chapitre indiqué par la base', 'mot-cle': 'chapitre estimé par mots-clés', bloc: 'bloc estimé (plusieurs chapitres)' }[c] || '');
const examName = it => `${it.exam}${it.year && !/\d{4}/.test(it.exam) ? ' ' + it.year : ''}`;
const colorFor = p => (p >= 0.7 ? 'good' : p >= 0.4 ? 'mid' : 'low');
const colVar = c => ({ good: 'var(--ok)', mid: 'var(--wa)', low: 'var(--ko)' }[c] || 'var(--dim)');
const examDays = () => daysUntil(S.settings.examDate);
const fmtDate = d => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const scorables = () => S.items.filter(scorable);
const imgCount = () => S.items.filter(i => Array.isArray(i.key) && needsFigure(i) && !scorable(i)).length; // QCM à figure dont l'image manque
const seg = (id, opts, cur, extra = '', label = '') => `<div class="seg ${extra}" id="${id}" role="radiogroup" aria-label="${esc(label)}" style="--n:${opts.length};--k:${Math.max(0, opts.findIndex(o => o[0] === cur))}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
function bindSeg(el, onChange) {
  if (!el) return;
  const btns = () => [...el.querySelectorAll('button')];
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.getAttribute('aria-checked') === 'true') return;
    const bs = btns(); bs.forEach(x => x.setAttribute('aria-checked', String(x === b))); el.style.setProperty('--k', bs.indexOf(b)); onChange(b.dataset.v);
  });
  el.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const bs = btns(), i = bs.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.focus(); n.click();
  });
}
const fileBtn = (id, label, accept, icon) => `<button type="button" class="btn block big" id="p-${id}">${ic(icon)}${label}</button><input id="${id}" type="file" accept="${accept}" hidden>`;
function bindFile(id, fn) { const b = $('#p-' + id), i = $('#' + id); if (!b || !i) return; b.onclick = () => i.click(); i.onchange = e => { const f = e.target.files[0]; e.target.value = ''; fn(f); }; }

/* ---------- récompenses ---------- */
const level = () => levelFor(S.xp);
// badgeCtx sait tout compter depuis les réponses ; ici on lui donne les compteurs tenus à jour plutôt que de relire toute la base.
function badgesNow() {
  const notesN = [...S.notes.values()].filter(n => n.text || n.page).length;
  const ctx = badgeCtx({ attempts: S.attemptsLite, sessions: S.sessions, m: mastery(), raceWins: S.raceWins.length, extra: { tfN: S.tfN, tfRow: S.tfRowBest, questsDone: Wallet.questsDoneCount(), notesN, figPerfect: S.figPerfect } });
  Object.assign(ctx, { answered: S.attempts, perfect: S.perfect, streak: Math.max(S.best, streak(S.days)) });
  return evalBadges(ctx);
}
const levelChip = (big = false) => { const l = level(); return `<span class="lvchip${big ? ' big' : ''}" title="${esc(l.title)} · ${l.xp} XP"><b>Niv. ${l.n}</b><span class="lvbar"><i style="--p:${l.p.toFixed(3)}"></i></span></span>`; };
// Bannière de célébration (niveau, badge) : 2,4 s, sans bloquer.
const CEL = { q: [], on: false };
function celebrate(title, sub, kind = 'badge') {
  CEL.q.push({ title, sub, kind }); if (!CEL.on) nextCelebration();
}
function nextCelebration() {
  const c = CEL.q.shift(); if (!c) { CEL.on = false; return; }
  CEL.on = true;
  let el = $('#cel'); if (!el) { el = document.createElement('div'); el.id = 'cel'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.className = 'cel ' + c.kind;
  el.innerHTML = `<span class="cel-ic">${ic(c.kind === 'level' ? 'star' : 'trophy', { size: 28, w: 2.2 })}</span><span><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></span>`;
  requestAnimationFrame(() => el.classList.add('on'));
  FX.chime(c.kind === 'level' ? 'level' : 'badge'); say(`${c.title}. ${c.sub}`);
  setTimeout(() => { el.classList.remove('on'); setTimeout(nextCelebration, 260); }, 2400);
}
async function checkQuests() {
  try {
    const fresh = await Wallet.checkQuests();
    fresh.forEach(q => celebrate(/:bonus$/.test(q.id) ? `Bonus : ${q.title}` : `Quête : ${q.title}`, `+${q.reward} pièces`, 'badge'));
    if (fresh.length) { checkBadges(); Doudou.react('quest'); updateFoot(); }
  } catch (e) { console.error(e); }
}
async function checkBadges() {
  if (!S.badgesSeen) return;
  const fresh = badgesNow().filter(b => b.got && !S.badgesSeen.has(b.id));
  if (!fresh.length) return;
  fresh.forEach(b => { S.badgesSeen.add(b.id); celebrate(`Badge : ${b.name}`, b.desc, 'badge'); });
  try { await DB.kvSet('badgesSeen', [...S.badgesSeen]); } catch (e) { console.error(e); }
}
async function noteRaceWin(raceId) {
  if (S.raceWins.includes(raceId)) return;
  S.raceWins.push(raceId); try { await DB.kvSet('raceWins', S.raceWins); } catch (e) { console.error(e); }
  checkBadges();
}

/* ---------- chargement ---------- */
async function load() {
  S.mode = await DB.open();
  S.items = await DB.getAll('items');
  await Images.load();
  S.items.sort((a, b) => a.id.localeCompare(b.id));
  S.byId = new Map(S.items.map(i => [i.id, i]));
  S.stats = new Map((await DB.getAll('state')).map(s => [s.id, s]));
  S.notes = new Map((await DB.getAll('notes')).map(n => [n.id, n]));
  S.settings = Object.assign({ examDate: DEFAULT_EXAM, retention: 0.9 }, (await DB.kvGet('settings')) || {});
  // Passage à FSRS : tout QCM dont l'état n'a pas de stabilité (ancienne version, ou sauvegarde ancienne) est recalculé en rejouant l'historique.
  if ([...S.stats.values()].some(st => !(st.s > 0))) {
    const all = await DB.getAll('attempts');
    if (all.length) { const states = replayState(all, S.settings.examDate, S.settings.retention); await DB.transact([{ store: 'state', clear: true }, ...states.map(st => ({ store: 'state', put: st }))]); S.stats = new Map(states.map(st => [st.id, st])); }
  }
  S.lastExam = (await DB.kvGet('lastExam')) || null;
  S.lastBackup = (await DB.kvGet('lastBackup')) || null;
  const att = await DB.getAll('attempts');
  S.attempts = att.length; S.days = activeDays(att); S.todayDaily = doneToday(att);
  const tfs = await DB.getAll('tf'); S.tfOk = tfs.filter(t => t.ok).length; S.tfN = tfs.length; Learn.resetCache();
  { let cur = 0; S.tfRowBest = 0; for (const t of tfs.sort((x, y) => x.ts - y.ts)) { cur = t.ok ? cur + 1 : 0; S.tfRowBest = Math.max(S.tfRowBest, cur); } S.tfRowCur = cur; }
  S.attemptsLite = att.map(a => ({ ts: a.ts, score: a.score }));
  await Wallet.load();
  S.xp = totalXp(att) + 2 * S.tfOk; S.perfect = att.filter(a => a.score === 1).length; S.figPerfect = att.filter(a => a.score === 1 && (S.byId.get(a.itemId) || {}).img).length; S.best = bestStreak(att);
  const wk = mondayOf(Date.now()); S.week = { start: wk, n: att.filter(a => a.ts >= wk).length };
  S.raceWins = (await DB.kvGet('raceWins')) || [];
  MASTERY = null;
  const meta = await DB.kvGet('meta');
  if (meta) { S.blocks = meta.blocks || {}; S.chapters = normChapters(meta.chapters || []); S.examBlocks = meta.exam || EXAM_BLOCKS; }
  annotateItems(S.items, S.chapters);
  // anciens filtres (numéros de chapitre) : on ne garde que les clés qui existent encore
  S.filters.chs = (S.filters.chs || []).map(String).filter(k => S.chapters.some(c => c.k === k));
  S.sessions = await DB.sessAll();
  try { await Reports.load(); } catch (e) { console.error(e); }
  const saved = await DB.kvGet('examSession');
  S.pending = saved && saved.endAt ? saved : null;
  // Badges déjà connus : au tout premier lancement de cette version, tout ce qui est acquis est considéré comme vu (pas d'avalanche de bannières).
  const seen = await DB.kvGet('badgesSeen');
  if (Array.isArray(seen)) S.badgesSeen = new Set(seen);
  else { S.badgesSeen = new Set(badgesNow().filter(b => b.got).map(b => b.id)); await DB.kvSet('badgesSeen', [...S.badgesSeen]); }
  let hasLocal = false; try { hasLocal = !!localStorage.getItem('qcm-upc-prefs'); } catch (e) { /* ignoré */ }
  const kp = hasLocal ? null : await DB.kvGet('prefs'); if (kp) { S.prefs = cleanPrefs(kp); applyPrefs(); try { localStorage.setItem('qcm-upc-prefs', JSON.stringify(S.prefs)); } catch (e) { /* ignoré */ } }
}

/* ---------- navigation ---------- */
const NAV_ALL = [['home', 'Accueil', 'home', '1', 'h'], ['train', 'Entraîner', 'train', '2', 't'], ['exam', 'Examen', 'exam', '3', 'e'], ['errors', 'Carnet', 'errors', '4', 'c'], ['stats', 'Stats', 'stats', '5', 's'], ['settings', 'Réglages', 'settings', '6', 'r']];
const EXTRAS = [['shop', 'Boutique', 'tag', 'Thèmes, Doudou, fond d\'écran'], ['guide', 'Guide', 'help', 'Questions fréquentes'], ['tf', 'Vrai/Faux éclair', 'cards', 'Une proposition à la fois'], ['search', 'Rechercher', 'search', 'Dans les QCM et tes notes'], ['group', 'Groupe', 'trophy', 'Courses et classement']];
let NAV = NAV_ALL;
// Menu : les onglets masqués passent dans « Plus », qui garde toujours ses entrées accessibles.
function buildNav() { const hide = S.prefs.menuHide || []; NAV = [...NAV_ALL.filter(n => !hide.includes(n[0])), ['more', 'Plus', 'more', String(NAV_ALL.length - hide.length + 1), 'p']]; }
function renderNav() {
  buildNav();
  $('#side').innerHTML = `<div class="brand"><span class="glyph">${ic('check', { size: 18, w: 2.6 })}</span><span>QCM</span></div>
    ${NAV.map(([id, label, icon, k]) => `<a class="nv spot brk" href="#/${id}" data-t="${id}"><span class="chip">${ic(icon)}</span><span class="lbl">${label}</span><kbd>${MOD} ${k}</kbd></a>`).join('')}
    <div class="side-sp"></div><div class="side-foot" id="sidefoot"></div>`;
  $('#tabs').innerHTML = NAV.map(([id, label, icon]) => `<a class="tab brk" href="#/${id}" data-t="${id}">${ic(icon, { size: 26 })}<span>${label}</span></a>`).join('');
  updateFoot();
}
function updateFoot() {
  const f = $('#sidefoot'); if (!f) return;
  const d = examDays(), st = streak(S.days);
  f.innerHTML = `<div class="row between" style="width:100%"><span class="num">${d >= 0 ? 'J-' + d : 'Terminé'}</span><span class="row" style="gap:6px">${st ? flame(16) : ''}<span class="num">${st} j</span></span></div>${levelChip()}<a class="coinchip" href="#/shop" title="Boutique"><i></i><b class="num">${Wallet.coins()}</b></a>`;
}
let swipeDir = 0; // sens du dernier changement d'écran par glissement (1 : vers l'écran suivant), pour l'animation
const currentRoute = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/')[0];
function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [name, arg] = h.split('/');
  const V = { home: viewHome, train: viewTrain, exam: viewExam, errors: viewErrors, stats: viewStats, group: viewGroup, settings: viewSettings, q: viewQuestion, result: viewResult, tf: Learn.viewTF, search: Learn.viewSearch, print: a => Print.viewPrint(a), shop: Shop.viewShop, guide: Guide.viewGuide, more: viewMore };
  const view = V[name] ? name : 'home';
  document.body.dataset.route = view;
  const active = view === 'q' ? (S.session ? S.session.tab : 'train') : view === 'result' ? (S.session ? S.session.tab : 'home') : view === 'tf' || view === 'search' ? 'train' : view === 'shop' || view === 'guide' || view === 'group' ? 'more' : view === 'print' ? 'errors' : view;
  const act = NAV.some(n => n[0] === active) ? active : 'more';
  document.querySelectorAll('#tabs a, #side a').forEach(a => { const on = a.dataset.t === act; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  clearInterval(timerId); endReveal(); stopGroup();
  V[view](arg);
  window.scrollTo(0, 0);
  const main = $('#view'); if (main) main.focus({ preventScroll: true });
  if (swipeDir && main) M.animate(main, [{ opacity: 0, transform: `translateX(${28 * swipeDir}px)` }, { opacity: 1, transform: 'none' }], { duration: 220 });
  swipeDir = 0;
}
const go = h => { if (location.hash === '#/' + h) route(); else location.hash = '#/' + h; };

/* ---------- ACCUEIL ---------- */
function blockStats() {
  const out = {};
  for (const it of scorables()) {
    const o = (out[it.blk] ||= { total: 0, seen: 0, sum: 0 });
    o.total++; const s = S.stats.get(it.id); if (s) { o.seen++; o.sum += s.last; }
  }
  return out;
}
function importCard() {
  return `<div class="grp"><div class="pad2"><h3>Aucune base chargée</h3>
    <p class="mut">Importe ton fichier <b>qcm-base-upc.json</b> (il reste sur cet appareil, jamais en ligne).</p>
    <p style="margin-top:14px"><button type="button" class="btn pri big block brk" id="p-fbase">${ic('upload')}Choisir le fichier</button><input id="fbase" type="file" accept=".json,application/json" hidden></p><div id="prev"></div></div></div>`;
}
function resumeCard() {
  const rows = S.sessions.filter(x => x.status === 'active').sort((a, b) => b.updatedTs - a.updatedTs).map(x => ({ id: x.id, t: MODE_LABEL[x.mode] || x.mode, ts: x.updatedTs, a: x.answered, m: x.max }));
  if (S.pending && S.pending.endAt) rows.unshift({ id: 'pending-exam', t: S.pending.race ? 'Course' : 'Examen en cours', ts: S.pending.startTs, a: Object.values(S.pending.picked || {}).filter(p => p && p.length).length, m: (S.pending.ids || []).length });
  if (!rows.length) return '';
  const when = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<section class="grp hresume" id="resume"><div class="ghead"><span>À reprendre</span><a href="#/stats/history">Historique</a></div>${rows.slice(0, 2).map(r => `<button type="button" class="tr spot rsrow" data-id="${esc(r.id)}" style="grid-template-columns:minmax(0,1fr) auto"><span class="rs1"><b>${esc(r.t)}</b><small class="mut">${esc(when(r.ts))} · ${r.a}/${r.m} répondues</small></span><span class="badge wa">Reprendre</span></button>`).join('')}</section>`;
}
function viewHome() {
  const v = $('#view'), n = scorables().length;
  if (!S.items.length) { v.innerHTML = `<div class="page"><h1>QCM UPC</h1>${importCard()}</div>`; bindFile('fbase', previewBase); return; }
  const first = M.once('home');
  const d = examDays(), plan = todayPlan(S.items, S.stats, d), bs = blockStats(), m = mastery();
  const need = Object.entries(bs).map(([b, o]) => ({ b, ...o, avg: o.seen ? o.sum / o.seen : null })).sort((a, b) => (a.avg ?? -1) - (b.avg ?? -1) || b.total - a.total);
  const dailyN = plan.due.length + plan.newQuota, done = S.todayDaily, total = done + dailyN;
  const sure = [...S.stats.values()].filter(s => s.lastConf === 'sure' && s.last < 1).length;
  const backupDue = S.attempts > 0 && (!S.lastBackup || Date.now() - S.lastBackup > 7 * 864e5);
  const nseg = Math.min(total, 40), fill = total ? Math.round(done / total * nseg) : 0;
  const days = lastDays(S.days, 7), st = streak(S.days), L = level();
  const dateLong = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const info = `${n} QCM notés, ${imgCount()} à figure sans image (non notés : importe les images dans Réglages), ${S.items.filter(i => !Array.isArray(i.key)).length} sans corrigé.`;
  const pills = [backupDue ? `<a class="pill wa" href="#/settings">${ic('download', { size: 18 })}Pense à sauvegarder</a>` : '',
    sure ? `<a class="pill ko" href="#/errors">${ic('errors', { size: 18 })}${sure} erreur${plural(sure, '', 's')} « sûr de toi »</a>` : ''].join('');
  v.innerHTML = `<div class="page wide fit home">
    <div class="fit-head"><div class="grow"><h1>Aujourd'hui</h1><p class="sub">${esc(dateLong.charAt(0).toUpperCase() + dateLong.slice(1))}, ${d >= 0 ? `examen dans ${d} jour${plural(d, '', 's')}` : 'examen terminé'}</p></div>
      ${pills ? `<div class="pills">${pills}</div>` : ''}
      <a class="lvcard spot" href="#/stats/rewards" aria-label="Niveau ${L.n}, ${esc(L.title)}, ${L.xp} XP"><span class="lvn num">${L.n}</span><span class="lvtx"><b>${esc(L.title)}</b><span class="lvbar"><i style="--p:${L.p.toFixed(3)}"></i></span><small class="num">encore ${L.need} XP</small></span></a></div>
    <div class="fill homegrid">
      <section class="grp spot hero"><div class="ghead"><span>Séance du jour</span><span class="num">${done} faite${plural(done, '', 's')} aujourd'hui</span></div>
        <div class="sess"><div class="n19">${dailyN}<small>QCM</small></div>
          <div class="meta"><div><span class="dot" style="background:var(--wa)"></span>${plan.due.length} à revoir</div><div><span class="dot" style="background:var(--acc)"></span>${plan.newQuota} nouveau${plural(plan.newQuota, '', 'x')}</div></div>
          <div class="acts"><button class="btn pri brk ${first ? 'sheen' : ''}" id="daily" ${dailyN ? '' : 'disabled'}>Lancer la séance<kbd>↵</kbd></button>
            <span class="acts-2"><button class="btn brk" id="gtrain">Entraîner<kbd>T</kbd></button><button class="btn brk" id="gexam">Examen blanc<kbd>E</kbd></button></span></div></div>
        ${nseg ? `<div class="segs-wrap"><div class="segs" aria-hidden="true">${Array.from({ length: nseg }, (_, i) => `<b class="${i < fill ? 'on' : ''}"></b>`).join('')}</div></div>` : ''}</section>
      <section class="grp stats hstats"><div><label>Examen</label><b id="jn">${d >= 0 ? 'J-' + d : 'Terminé'}</b></div>
        <div><label>Série</label><b>${st}<small> j</small></b><div class="days" aria-label="7 derniers jours">${days.map(x => `<i class="${x ? 'on' : ''}"></i>`).join('')}</div></div>
        <div><label>Dernier blanc</label><b>${S.lastExam ? fmt(S.lastExam.score) : '—'}${S.lastExam ? `<small> / ${S.lastExam.max}</small>` : ''}</b></div></section>
      ${resumeCard()}
      <section class="grp hgroup" id="hgroup" hidden></section>
      <section class="grp hblocks"><div class="ghead"><span title="${esc(info)}">Blocs</span><span class="num" title="${esc(info)}">${n} QCM</span></div><div class="tbl scroll-in" role="table" aria-label="Progression par bloc">
        ${need.map((o, i) => { const pct = o.avg == null ? 0 : Math.round(o.avg * 100), c = o.avg == null ? '' : colorFor(o.avg), t = m.blk[o.b] && m.blk[o.b].tier;
          return `<a class="tr spot hb" role="row" href="#/train/pick" data-b="${esc(o.b)}"><span><i class="dot" style="background:${colVar(c)}"></i><b>${esc(S.blocks[o.b] || o.b)}</b>${medal(t, 18)}</span><span class="r">${o.seen}/${o.total}</span>
            <div class="pb" style="--c:${colVar(c)}" data-p="${pct / 100}"><i style="--i:${i};${first ? '' : `--p:${pct / 100}`}"></i></div><span class="r" style="color:${o.avg == null ? 'var(--mut)' : colVar(c)}">${o.avg == null ? '—' : pct + ' %'}</span></a>`; }).join('')}
      </div></section>
    </div></div>`;
  homeGroupCard($('#hgroup'));
  v.querySelectorAll('.rsrow').forEach(b => b.onclick = () => (b.dataset.id === 'pending-exam' ? resumeExam() : resumeSession(b.dataset.id)));
  v.querySelectorAll('.hb').forEach(a => a.onclick = () => { S.filters.blks = [a.dataset.b]; S.filters.chs = []; S.filters.tab = 'ch'; S.filters.q = ''; });
  $('#daily').onclick = () => startSession('daily', buildDaily(plan), 'home');
  $('#gtrain').onclick = () => go('train');
  $('#gexam').onclick = () => go('exam');
  if (first) {
    requestAnimationFrame(() => requestAnimationFrame(() => v.querySelectorAll('.pb').forEach(p => p.firstElementChild.style.setProperty('--p', p.dataset.p))));
    if (d >= 0) M.countTo($('#jn'), d, { fmtFn: x => 'J-' + Math.round(x) });
  }
}

/* ---------- SESSIONS ---------- */
function startSession(mode, list, tab, label = '') {
  if (!list.length) return toast('Aucun QCM à traiter.');
  S.session = { id: newId(), createdTs: Date.now(), mode, tab, label, list, i: 0, ans: list.map(() => ({ picked: [], conf: null, done: false, score: null })), startTs: Date.now() };
  go('q');
}
async function startExamSession(list, saved) {
  // On ne garde que les QCM encore présents dans la base, et on construit list et ans à partir des MÊMES ids
  // (sinon les réponses se décalent d'une question quand un QCM a disparu).
  const ids = saved ? saved.ids.filter(id => S.byId.has(id)) : [];
  if (saved && !ids.length) { await DB.kvDel('examSession'); S.pending = null; toast('Examen en cours introuvable dans la base : il a été abandonné.'); return go('exam'); }
  S.session = saved ? {
    mode: 'exam', tab: 'exam', list: ids.map(id => S.byId.get(id)), i: 0, startTs: saved.startTs, race: saved.race || null, id: saved.sid || newId(), createdTs: saved.createdTs || saved.startTs,
    // Examen solo repris après une fermeture : le temps passé hors de l'app n'est pas décompté. Une course, elle, suit l'horloge du serveur.
    endAt: saved.endAt + (saved.pausedAt && !saved.race ? Math.max(0, Date.now() - saved.pausedAt) : 0),
    ans: ids.map(id => ({ picked: (saved.picked && saved.picked[id]) || [], conf: null, done: false, score: null })),
  } : {
    mode: 'exam', tab: 'exam', list, i: 0, startTs: Date.now(), endAt: Date.now() + EXAM_MIN * 60000, id: newId(), createdTs: Date.now(),
    ans: list.map(() => ({ picked: [], conf: null, done: false, score: null })),
  };
  saveExam(); go('q');
}
const saveExam = () => {
  const s = S.session; if (!s || s.mode !== 'exam') return;
  const picked = {}; s.list.forEach((it, k) => picked[it.id] = s.ans[k].picked);
  const rec = { ids: s.list.map(i => i.id), picked, startTs: s.startTs, endAt: s.endAt, race: s.race || null, sid: s.id, createdTs: s.createdTs, pausedAt: s.pausedAt || null };
  S.pending = rec; // toujours à jour : « Reprendre » repart des dernières réponses, pas de celles du chargement de la page
  DB.kvSet('examSession', rec).catch(e => console.error(e));
};
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Sauvegarde automatique de la session en cours (hors examen, qui a sa propre sauvegarde) : fermer la fenêtre = mise en pause.
function persistSession(final = false) {
  const s = S.session; if (!s || !s.id || s.mode === 'review' || (s.mode === 'exam' && !final)) return Promise.resolve();
  const touched = s.ans.some(a => a.done || a.picked.length);
  if (!touched) { if (S.sessions.some(x => x.id === s.id)) return dropSession(s.id); return Promise.resolve(); }
  const done = s.ans.filter(a => a.done), complete = final || done.length === s.list.length;
  const rec = { kind: 'session', id: s.id, mode: s.mode, tab: s.tab, race: !!s.race, ids: s.list.map(i => i.id), i: s.i, createdTs: s.createdTs || s.startTs, updatedTs: Date.now(),
    ans: s.ans.map(a => ({ p: a.picked.slice(), c: a.conf || null, d: a.done ? 1 : 0, s: a.score, f: a.fautes })), answered: s.mode === 'exam' ? s.ans.filter(a => a.picked.length).length : done.length,
    status: complete ? 'done' : 'active', score: done.reduce((t, a) => t + (a.score || 0), 0), max: s.list.length };
  if (s.mins != null) rec.mins = s.mins;
  const k = S.sessions.findIndex(x => x.id === s.id); if (k >= 0) S.sessions[k] = rec; else S.sessions.push(rec);
  return DB.sessPut(rec).catch(e => console.error(e));
}
async function dropSession(id) { S.sessions = S.sessions.filter(x => x.id !== id); try { await DB.sessDel(id); } catch (e) { console.error(e); } }

async function resumeSession(id) {
  const rec = S.sessions.find(x => x.id === id); if (!rec) return toast('Session introuvable.');
  const keep = rec.ids.map((qid, k) => [qid, k]).filter(([qid]) => S.byId.has(qid));
  if (!keep.length) { await dropSession(id); toast('Les QCM de cette session ne sont plus dans la base : elle a été supprimée.'); return go('stats/history'); }
  const list = keep.map(([qid]) => S.byId.get(qid));
  const ans = keep.map(([, k]) => { const a = rec.ans[k] || {}; return { picked: (a.p || []).slice(), conf: a.c || null, done: !!a.d, score: a.s == null ? null : a.s, fautes: a.f }; });
  let i = keep.findIndex(([, k]) => k === rec.i); if (i < 0) i = 0;
  if (ans[i].done) { const f = ans.findIndex(a => !a.done); if (f >= 0) i = f; }
  S.session = { id, createdTs: rec.createdTs, mode: rec.mode, tab: rec.tab || 'train', list, i, ans, startTs: Date.now() };
  if (ans.every(a => a.done)) { await persistSession(true); return go('result'); }
  go('q');
}
// Rouvre le bilan d'une session terminée.
function openSession(id) {
  const rec = S.sessions.find(x => x.id === id); if (!rec) return toast('Session introuvable.');
  const keep = rec.ids.map((qid, k) => [qid, k]).filter(([qid]) => S.byId.has(qid));
  if (!keep.length) return toast('Les QCM de cette session ne sont plus dans la base.');
  S.session = { id, mode: rec.mode, tab: 'stats', fromHistory: true, mins: rec.mins, list: keep.map(([qid]) => S.byId.get(qid)), i: 0, startTs: Date.now(),
    ans: keep.map(([, k]) => { const a = rec.ans[k] || {}; return { picked: (a.p || []).slice(), conf: a.c || null, done: !!a.d, score: a.s == null ? 0 : a.s, fautes: a.f || 0 }; }) };
  go('result');
}
const resumeExam = () => { if (S.pending) startExamSession(null, S.pending); };
// Supprime des sessions de l'historique. withAnswers : retire aussi leurs réponses de la progression (la répétition espacée est recalculée).
async function deleteSessions(ids, { withAnswers = false } = {}) {
  try {
    for (const id of ids) { if (id === 'pending-exam') { await DB.kvDel('examSession'); S.pending = null; } else await dropSession(id); }
    if (S.session && (ids.includes(S.session.id) || (ids.includes('pending-exam') && S.session.mode === 'exam'))) S.session = null;
    if (withAnswers) {
      const set = new Set(ids), n = await DB.deleteAttemptsWhere(a => a.sid && set.has(a.sid));
      const states = replayState(await DB.getAll('attempts'), S.settings.examDate, S.settings.retention);
      await DB.transact([{ store: 'state', clear: true }, ...states.map(st => ({ store: 'state', put: st }))]);
      await load(); updateFoot(); Cloud.afterLocalReset();
      toast(`${ids.length} session${plural(ids.length, '', 's')} supprimée${plural(ids.length, '', 's')}, ${n} réponse${plural(n, '', 's')} retirée${plural(n, '', 's')}`);
    } else toast(`${ids.length} session${plural(ids.length, '', 's')} supprimée${plural(ids.length, '', 's')}`);
  } catch (e) { console.error(e); toast('Suppression impossible.'); }
}

// Départ d'une course : même liste de QCM pour tous, horaires du serveur convertis à l'horloge de cet appareil.
async function startRace(race, offset) {
  if (S.pending && S.pending.race === race.id) return startExamSession(null, S.pending); // reprise de ma propre course
  const list = race.ids.map(id => S.byId.get(id));
  if (list.some(x => !x)) return toast('Il te manque des QCM de cette course : importe la même base que les autres.');
  S.session = { id: newId(), createdTs: Date.now(), mode: 'exam', tab: 'exam', list, i: 0, startTs: race.start_at - offset, endAt: race.end_at - offset, race: race.id,
    ans: list.map(() => ({ picked: [], conf: null, done: false, score: null })) };
  S.pending = null; saveExam(); go('q');
}

function viewExam() {
  const v = $('#view');
  if (!S.items.length) return go('home');
  const hasPending = S.pending && S.pending.endAt, tot = examTotal(S.examBlocks);
  v.innerHTML = `<div class="page fit"><h1>Examen blanc</h1><p class="sub num">${tot} QCM en ${EXAM_MIN} minutes, répartis par bloc comme au concours.</p>
    <section class="grp"><div class="pad2"><p class="mut">Pas de correction avant la fin. Barème UPC : 0 faute = 1, 1 faute = 0,7, 2 fautes = 0,1, 3 fautes ou plus = 0.</p>
    <div style="margin-top:16px;display:grid;gap:12px">${hasPending ? `<button class="btn pri big block brk" id="resume">Reprendre l'examen en cours<kbd>↵</kbd></button><button class="btn big block" id="drop">Abandonner et recommencer</button>`
      : `<button class="btn pri big block brk" id="start">Démarrer le chrono<kbd>↵</kbd></button>`}</div></div></section>
    ${S.lastExam ? `<p class="mut num" style="margin-top:16px">Dernier résultat : ${fmt(S.lastExam.score)} / ${S.lastExam.max} le ${new Date(S.lastExam.ts).toLocaleDateString('fr-FR')}.</p>` : ''}</div>`;
  const fresh = () => startExamSession(pickExam(S.items, S.stats, Math.random, S.examBlocks));
  if (hasPending) {
    $('#resume').onclick = () => startExamSession(null, S.pending);
    $('#drop').onclick = async () => { await DB.kvDel('examSession'); S.pending = null; fresh(); };
  } else $('#start').onclick = fresh;
}

/* ---------- QUESTION ---------- */
const MODE_LABEL = { daily: 'Séance du jour', train: 'Entraînement', errors: "Carnet d'erreurs", review: 'Révision', exam: 'Examen' };
const optHtml = (l, it, i) => `<div class="opt" role="checkbox" aria-checked="false" tabindex="0" data-l="${l}" style="--i:${i}"><span class="wash" aria-hidden="true"></span><span class="key" aria-hidden="true">${l}</span><div class="otx"><span class="t">${esc(it.p[l])}</span><span class="note"></span></div><span class="st" aria-hidden="true"></span></div>`;

function qBodyNode(i) {
  const s = S.session, it = s.list[i], a = s.ans[i], exam = s.mode === 'exam', t = it.tut;
  const el = document.createElement('div'); el.className = 'qbody';
  el.innerHTML = `<div class="tags"><span class="tag"><span class="dot" style="background:var(--acc)"></span>${esc(examName(it))}</span><span class="tag">Question ${esc(it.n)}</span>${t && t.name ? `<span class="tag">${esc(t.name)}</span>` : ''}</div>
    <div class="q" id="qtext">${esc(it.q)}</div>${Images.figuresHTML(it, 'q')}<p class="hint">Coche toutes les réponses justes.</p>
    <div role="group" aria-labelledby="qtext" class="opts">${LETTERS.map((l, k) => optHtml(l, it, k)).join('')}</div>
    ${!exam && !a.done ? `<div class="conf"><span>Ta certitude</span>${seg('conf', [['doubt', 'Doute'], ['mid', 'Moyen'], ['sure', 'Sûr']], a.conf, (a.conf ? '' : 'none'), 'Certitude')}</div>` : ''}`;
  Images.mountFigures(el);
  el.querySelectorAll('.opt').forEach(o => { if (a.picked.includes(o.dataset.l)) { o.classList.add('sel'); o.setAttribute('aria-checked', 'true'); } });
  return el;
}

function viewQuestion() {
  const s = S.session, v = $('#view');
  if (!s || !s.list.length) { S.session = null; return go('home'); }
  const exam = s.mode === 'exam';
  v.innerHTML = `<div class="qwrap"><div class="prog" id="prog" aria-hidden="true"><i></i></div><div class="crumb" id="crumb"></div>
    ${exam ? `<div class="knav" id="knav" role="group" aria-label="Aller à la question">${s.list.map((_, k) => `<button type="button" class="kn" data-k="${k}" aria-label="Question ${k + 1}">${k + 1}</button>`).join('')}</div>` : ''}
    ${s.race ? '<div class="racebar" id="racebar" aria-label="Progression de la course"></div>' : ''}
    <div class="qgrid" id="qgrid"><div class="qmain" id="qmain"><div class="qhost" id="qhost"></div></div><aside class="panel in" id="panel" hidden aria-label="Correction"></aside></div>
    <div class="dock" id="dock"></div></div>`;
  Q.qhost = $('#qhost'); Q.asked = false; Q.busy = false; Q.revealing = false;
  Q.qhost.onclick = e => {
    const o = e.target.closest('.opt'); if (o) { toggle(o.dataset.l); o.focus({ preventScroll: true }); return; }
    const c = e.target.closest('#conf button'); if (c) setConf(c.dataset.v);
  };
  Q.qhost.onkeydown = e => { const o = e.target.closest && e.target.closest('.opt'); if (o && (e.key === ' ' || e.key === 'Spacebar')) { e.preventDefault(); toggle(o.dataset.l); } };
  $('#dock').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'nx') advance(); else if (b.id === 'prev') goTo(S.session.i - 1, -1); };
  $('#panel').onclick = e => {
    if (e.target.closest('#nx')) return advance();
    if (e.target.closest('#pmore')) { const p = $('#panel'), o = !p.classList.contains('open'); p.classList.toggle('open', o); e.target.closest('#pmore').setAttribute('aria-expanded', String(o)); fitQuestion(); }
  };
  const nav = $('#knav'); if (nav) nav.onclick = e => { const b = e.target.closest('.kn'); if (b) { const k = +b.dataset.k; if (k !== S.session.i) goTo(k, k > S.session.i ? 1 : -1); } };
  $('#crumb').onclick = e => { if (e.target.closest('#quit')) quit(); };
  showQuestion(0, true);
  if (exam) startTimer();
  if (s.race) mountRaceBar($('#racebar'), s.race);
}

function showQuestion(dir, first) {
  const s = S.session, a = s.ans[s.i];
  if (first) Q.qhost.replaceChildren(qBodyNode(s.i)); else M.swap(Q.qhost, () => qBodyNode(s.i), dir);
  endReveal(); updateChrome();
  const exam = s.mode === 'exam';
  if (a.done && !exam) reveal(false); else { hidePanel(); renderDock(); }
  fitQuestion();
  if (!first) say(`Question ${s.i + 1} sur ${s.list.length}`);
}
function updateChrome() {
  const s = S.session, exam = s.mode === 'exam', n = s.list.length;
  $('#prog').style.setProperty('--p', (s.i + 1) / n);
  $('#crumb').innerHTML = exam
    ? `<span class="grow num"><b>${s.i + 1} sur ${n}</b>${s.race ? ' · Course' : ''}</span><span class="timer" id="tm" role="timer" aria-live="off"></span><button type="button" class="quit brk" id="quit">${Q.asked ? 'Confirmer ?' : 'Terminer'}</button>`
    : `<span class="grow num">${esc(MODE_LABEL[s.mode] || '')} / <b>${s.i + 1} sur ${n}</b></span><button type="button" class="quit brk" id="quit">Quitter <kbd>Échap</kbd></button>`;
  if (exam) {
    document.querySelectorAll('#knav .kn').forEach((b, k) => { b.classList.toggle('cur', k === s.i); b.classList.toggle('done', s.ans[k].picked.length > 0); if (k === s.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    const cur = $('#knav .cur'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
    tickTimer();
  }
}
function renderDock() {
  const s = S.session, a = s.ans[s.i], exam = s.mode === 'exam', d = $('#dock'), last = s.i === s.list.length - 1;
  d.hidden = a.done && !exam;
  d.innerHTML = exam
    ? `<button type="button" class="btn" id="prev" ${s.i === 0 ? 'disabled' : ''} aria-label="Question précédente">${ic('back')}</button><button type="button" class="btn pri brk" id="nx">${last ? "Terminer l'examen" : 'Suivant'}<kbd>↵</kbd></button>`
    : `<div class="hint">${LETTERS.map(l => `<kbd>${l}</kbd>`).join('')}<span>pour cocher</span></div><button type="button" class="btn pri brk" id="nx">Valider<kbd>↵</kbd></button>`;
}
function hidePanel() { const p = $('#panel'); p.hidden = true; p.innerHTML = ''; $('#qgrid').classList.remove('rev'); }
function goTo(i, dir) { const s = S.session; if (!s || i < 0 || i >= s.list.length) return; s.i = i; showQuestion(dir); persistSession(); }

function toggle(l) {
  const s = S.session; if (!s) return;
  const a = s.ans[s.i], exam = s.mode === 'exam';
  if (a.done && !exam) return;
  const k = a.picked.indexOf(l); if (k >= 0) a.picked.splice(k, 1); else a.picked.push(l);
  a.picked.sort(); saveExam(); persistSession();
  if (s.race) Cloud.raceProgress(s.race, s.ans.filter(x => x.picked.length).length);
  const el = Q.qhost.querySelector(`.opt[data-l="${l}"]`);
  if (el) { const on = a.picked.includes(l); el.classList.toggle('sel', on); el.setAttribute('aria-checked', String(on)); el.classList.add('kp'); setTimeout(() => el.classList.remove('kp'), 110); }
  if (exam) { const b = document.querySelector(`#knav .kn[data-k="${s.i}"]`); if (b) b.classList.toggle('done', a.picked.length > 0); }
}
function setConf(c) {
  const s = S.session, a = s.ans[s.i]; if (!s || a.done || s.mode === 'exam') return;
  a.conf = a.conf === c ? null : c; persistSession();
  const sg = $('#conf'); if (!sg) return;
  const order = ['doubt', 'mid', 'sure'];
  sg.classList.toggle('none', !a.conf); if (a.conf) sg.style.setProperty('--k', order.indexOf(a.conf));
  sg.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === a.conf)));
}

function reveal(anim) {
  const s = S.session, it = s.list[s.i], a = s.ans[s.i], key = it.key || [];
  const body = Q.qhost.querySelector('.qbody'); if (!body) return;
  const doAnim = anim && !M.reduced();
  body.querySelectorAll('.opt').forEach(el => {
    const l = el.dataset.l, k = key.includes(l), p = a.picked.includes(l);
    const st = k && p ? 'ok' : k ? 'miss' : p ? 'ko' : 'neu';
    const j = it.just && it.just[l] && it.just[l].j;
    const label = { ok: 'Vrai, coché', miss: 'Vrai, oublié', ko: 'Faux, coché à tort', neu: 'Faux' }[st];
    el.classList.remove('sel', 'ok', 'ko', 'miss', 'neu'); el.classList.add(st); if (doAnim) el.classList.add('rv');
    el.setAttribute('aria-disabled', 'true'); el.setAttribute('aria-checked', String(p)); el.removeAttribute('tabindex');
    el.setAttribute('aria-label', `Proposition ${l} : ${label.toLowerCase()}`);
    el.querySelector('.st').innerHTML = st === 'ok' ? ic('check', { size: 26, draw: true }) : st === 'ko' ? ic('x', { size: 26, draw: true }) : '';
    const note = st === 'ko' ? 'Coché à tort' : st === 'miss' ? 'Oublié : cette proposition était vraie' : '';
    el.querySelector('.note').textContent = [note, j].filter(Boolean).join(' : ');
  });
  const conf = body.querySelector('.conf'); if (conf) conf.remove();
  renderPanel(anim);
  renderDock();
  fitQuestion();
  if (anim) reward(a);
  say(`Note ${fmt(a.score)} sur 1, ${a.fautes} faute${plural(a.fautes, '', 's')}`);
  if (doAnim) { Q.revealing = true; clearTimeout(Q.revealTimer); Q.revealTimer = setTimeout(endReveal, 640); }
}
// Récompense immédiate : éclats + son pour un sans-faute, « +XP » qui s'envole, vibration légère.
function reward(a) {
  const sc = $('#score'), p = $('#panel');
  setTimeout(() => {
    if (!sc || !sc.isConnected) return;
    if (a.score === 1) { FX.burstFrom(sc); FX.chime('perfect'); FX.buzz(14); if (p) p.classList.add('win'); }
    else if (a.score > 0) FX.chime('partial');
    if (a.xp) FX.floatText(sc, `+${a.xp} XP`, a.score === 1 ? 'ok' : '');
  }, M.reduced() ? 0 : 300);
}
// Ajuste la taille du texte pour que la question tienne dans l'écran (au plus 3 crans), sinon défilement interne.
function fitQuestion() {
  const main = $('#qmain'), host = Q.qhost; if (!main || !host) return;
  const node = host.firstElementChild; if (!node) return;
  host.dataset.fit = '0';
  for (let k = 1; k <= 3 && node.offsetHeight > main.clientHeight + 1; k++) host.dataset.fit = String(k);
}
let fitRaf = 0;
addEventListener('resize', () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(() => { if (document.body.dataset.route === 'q') fitQuestion(); }); });
function endReveal() {
  clearTimeout(Q.revealTimer);
  if (!Q.revealing) return;
  Q.revealing = false;
  if (Q.qhost) Q.qhost.querySelectorAll('.opt.rv').forEach(el => el.classList.remove('rv'));
}
function renderPanel(anim) {
  const s = S.session, it = s.list[s.i], a = s.ans[s.i], f = a.fautes, sc = a.score, flags = it.flags || [], t = it.tut, nt = S.notes.get(it.id), key = it.key || [];
  const wrong = LETTERS.filter(l => a.picked.includes(l) && !key.includes(l)), miss = LETTERS.filter(l => key.includes(l) && !a.picked.includes(l));
  const detail = !wrong.length && !miss.length ? 'Aucune faute' : [wrong.length ? `${wrong.join(', ')} cochée${plural(wrong.length, '', 's')} à tort` : '', miss.length ? `${miss.join(', ')} oubliée${plural(miss.length, '', 's')}` : ''].filter(Boolean).join(', ');
  const last = s.i === s.list.length - 1, label = s.mode === 'review' ? 'Retour' : last ? 'Voir le bilan' : 'Suivant';
  const al = m => `<div class="pr al"><label>Attention</label><span class="grow">${m}</span></div>`;
  const p = $('#panel');
  const L = level(), alerts = flags.length || it.ksrc === 'claude';
  p.innerHTML = `<div class="pr pr-top"><label>Note</label><span class="scw"><span class="score" id="score">${fmt(sc)}</span><small class="mut">/ 1</small></span><span class="badge ${sc === 1 ? 'ok' : sc === 0 ? 'ko' : 'wa'}">${f} faute${plural(f, '', 's')}</span>
      <span class="grow"></span>${Reports.flagHTML(it)}${Learn.favHTML(it)}<button type="button" class="linkbtn pmore" id="pmore" aria-expanded="false" aria-controls="pdet">${alerts ? `<span class="dot" style="background:var(--wa)"></span>` : ''}Détails</button></div>
    <div class="pdet" id="pdet">
    ${a.xp != null && s.mode !== 'exam' ? `<div class="pr"><label>XP</label><span class="xpg num ${a.xp ? '' : 'mut'}">+${a.xp || 0}</span><span class="grow lvmini"><span class="num">Niv. ${L.n}</span><span class="lvbar"><i style="--p:${L.p.toFixed(3)}"></i></span></span></div>` : ''}
    ${Images.figuresHTML(it, 'c') ? `<div class="pr"><label>Figure</label><span class="grow">${Images.figuresHTML(it, 'c')}</span></div>` : ''}
    <div class="pr"><label>Détail</label><span class="grow">${esc(detail)}</span></div>
    ${flags.includes('erratum') ? al('Erratum possible sur ce corrigé : vérifie dans ton cours ou le Tutorat.') : ''}
    ${flags.includes('question-sur-le-faux') ? al('Question posée sur le FAUX : les lettres attendues sont les propositions fausses.') : ''}
    ${flags.includes('blague') ? al('Une proposition est une plaisanterie du sujet.') : ''}
    ${it.note && !flags.length ? `<div class="pr"><label>Note</label><span class="grow mut">${esc(it.note)}</span></div>` : ''}
    ${it.ksrc === 'claude' ? al('Corrigé établi par Claude : à vérifier dans ton cours ou le Tutorat.') : ''}
    <div class="pr"><label>Cours</label><span class="grow">${esc(tutLabel(it))}<small style="display:block;font-size:16px">${esc(t ? tutConf(t.conf) : '')}${t && t.alt ? ' · autre possibilité : Ch' + t.alt.join(', Ch') : ''}</small></span></div>
    <div class="pr"><label for="notep">Ma page</label><input id="notep" class="note-page" type="text" inputmode="numeric" placeholder="ex. 512" aria-label="Ma page exacte dans le Tut" value="${esc(nt ? nt.page : '')}"><kbd>P</kbd></div>
    ${Learn.notesHTML(it)}</div>
    <div class="acts2"><span></span><button type="button" class="btn pri brk" id="nx">${label}<kbd>↵</kbd></button></div>`;
  p.className = 'panel in' + (anim && !M.reduced() ? '' : ' now'); p.hidden = false; $('#qgrid').classList.add('rev');
  Images.mountFigures(p);
  const rer = () => { const open = p.classList.contains('open'); renderPanel(false); if (open) { p.classList.add('open'); const b = $('#pmore'); if (b) b.setAttribute('aria-expanded', 'true'); } };
  Learn.bindNotes(p, it, rer);
  const fv = p.querySelector('#nfav'); if (fv) fv.onclick = async () => { const on = await Learn.toggleFav(it); fv.classList.toggle('on', on); fv.setAttribute('aria-pressed', String(on)); toast(on ? 'Ajouté aux favoris' : 'Retiré des favoris'); };
  const nl = p.querySelector('.note-page');
  nl.onchange = () => saveNote(it, nl.value); nl.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); nl.blur(); } };
  const sc_el = p.querySelector('#score');
  if (anim && !M.reduced()) { sc_el.textContent = ''; setTimeout(() => { if (sc_el.isConnected) M.roll(sc_el, fmt(sc)); }, 260); }
}
async function saveNote(it, page) {
  await Notes.saveNote(it.id, { page: page.trim() || null });
  toast('Page enregistrée');
}
// XP gagnée hors QCM (cartes Vrai/Faux) : ajoutée à l'XP affichée, recalculée à chaque chargement depuis le store « tf ».
function addXp(n) { S.xp += n; updateFoot(); }
// Pastille sur l'icône de l'app installée : nombre de QCM à revoir aujourd'hui (0 : pastille retirée).
function updateAppBadge() {
  try {
    if (!navigator.setAppBadge) return;
    const n = S.items.length ? todayPlan(S.items, S.stats, examDays()).due.length : 0;
    if (n > 0) navigator.setAppBadge(n); else navigator.clearAppBadge();
  } catch (e) { /* non pris en charge : ignoré */ }
}
async function record(it, a, mode, ms, persist = true) {
  const f = fautes(a.picked, it.key), sc = scoreFromFautes(f), now = Date.now();
  a.fautes = f; a.score = sc; a.done = true; a.xp = 0; a.lvUp = 0;
  if (!persist) return;
  const before = level().n;
  a.xp = xpFor(sc); S.xp += a.xp; if (sc === 1) { S.perfect++; if (it.img) S.figPerfect++; } S.attemptsLite.push({ ts: now, score: sc });
  if (now >= S.week.start + 7 * 864e5) S.week = { start: mondayOf(now), n: 0 };
  S.week.n++;
  const after = level().n; if (after > before) a.lvUp = after;
  const prev = S.stats.get(it.id);
  const ns = nextState(prev, sc, now, S.settings.examDate, { conf: a.conf, retention: S.settings.retention });
  const st = { id: it.id, box: ns.box, due: ns.due, s: ns.s, d: ns.d, reps: ns.reps, lapses: ns.lapses, n: (prev ? prev.n : 0) + 1, last: sc, lastTs: now, lastConf: a.conf || null };
  S.stats.set(it.id, st);
  await DB.put('attempts', { itemId: it.id, ts: now, mode, picked: a.picked.slice(), fautes: f, score: sc, conf: a.conf || null, ms, sid: S.session && S.session.id || null });
  await DB.put('state', st);
  S.attempts++; S.days.add(dayKey(now)); if (mode === 'daily') S.todayDaily++;
  S.best = Math.max(S.best, streak(S.days)); MASTERY = null;
  Cloud.noteAnswer();
}
async function advance() {
  const s = S.session; if (!s) return;
  if (Q.revealing) { endReveal(); return; } // ↵ pendant l'animation : on la termine aussitôt
  const it = s.list[s.i], a = s.ans[s.i];
  if (s.mode === 'exam') { if (s.i === s.list.length - 1) return finishExam(); return goTo(s.i + 1, 1); }
  if (!a.done) {
    if (Q.busy) return; Q.busy = true;
    try { await record(it, a, s.mode, Date.now() - s.startTs); } finally { Q.busy = false; }
    if (S.session !== s) return;
    persistSession(); reveal(true); updateFoot();
    if (a.lvUp) setTimeout(() => celebrate(`Niveau ${a.lvUp} atteint`, levelFor(S.xp).title, 'level'), 700);
    setTimeout(checkBadges, a.lvUp ? 900 : 700); setTimeout(checkQuests, 1200);
    Doudou.react(a.score === 1 ? 'perfect' : a.score >= 0.7 ? 'ok' : 'wrong'); updateAppBadge();
    return;
  }
  if (s.mode === 'review') { S.session = s.back === 'result' ? s.parent : null; return go(s.back); }
  if (s.i === s.list.length - 1) { await persistSession(true); return go('result'); }
  s.startTs = Date.now(); goTo(s.i + 1, 1);
}
function quit() {
  const s = S.session; if (!s) return go('home');
  if (s.mode === 'exam') { if (!Q.asked) { Q.asked = true; const q = $('#quit'); if (q) q.textContent = 'Confirmer ?'; return; } return finishExam(); }
  if (s.mode === 'review') { S.session = s.back === 'result' ? s.parent : null; return go(s.back); }
  persistSession();
  if (s.ans.some(a => a.done || a.picked.length) && !s.ans.every(a => a.done)) toast('Session en pause : reprends-la depuis l\'accueil.');
  S.session = null; go(s.tab);
}
function tickTimer() {
  const s = S.session, el = $('#tm'); if (!s || s.mode !== 'exam' || !el) return;
  const left = Math.max(0, s.endAt - Date.now()), m = Math.floor(left / 60000), sec = Math.floor(left % 60000 / 1000);
  el.textContent = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  el.classList.toggle('low', left < 5 * 60000 && left >= 60000); el.classList.toggle('crit', left < 60000);
  if (left < 5 * 60000 && !s.said5) { s.said5 = true; say('Il reste 5 minutes.'); }
  if (left < 60000 && !s.said1) { s.said1 = true; say('Il reste 1 minute.'); }
  if (left <= 0) { clearInterval(timerId); finishExam(); }
}
function startTimer() { clearInterval(timerId); tickTimer(); timerId = setInterval(tickTimer, 500); }
async function finishExam() {
  const s = S.session; if (!s || s.finishing) return; s.finishing = true; clearInterval(timerId);
  // Une question laissée sans aucune case cochée compte dans la note, mais n'entre pas dans la progression ni le carnet d'erreurs.
  for (let k = 0; k < s.list.length; k++) await record(s.list[k], s.ans[k], 'exam', null, s.ans[k].picked.length > 0);
  const score = s.ans.reduce((x, a) => x + a.score, 0), lv = s.ans.reduce((x, a) => Math.max(x, a.lvUp || 0), 0);
  S.lastExam = { score, max: s.list.length, ts: Date.now(), mins: Math.round((Date.now() - s.startTs) / 60000) };
  await DB.kvSet('lastExam', S.lastExam);
  s.mins = S.lastExam.mins; await persistSession(true);
  await DB.kvDel('examSession'); S.pending = null;
  if (s.race) Cloud.raceFinish({ race: s.race, score, answered: s.ans.filter(a => a.picked.length).length, elapsed: Math.round(Math.max(0, Math.min(Date.now(), s.endAt) - s.startTs)) }); // sans attendre : mis de côté, envoyé dès que possible
  updateFoot(); go('result');
  if (lv) setTimeout(() => celebrate(`Niveau ${lv} atteint`, levelFor(S.xp).title, 'level'), 900);
  setTimeout(checkBadges, 1200);
}

/* ---------- BILAN ---------- */
function viewResult() {
  const s = S.session, v = $('#view');
  if (!s) return go('home');
  const done = s.ans.map((a, k) => ({ a, it: s.list[k], k })).filter(x => x.a.done);
  const sum = done.reduce((t, x) => t + x.a.score, 0);
  const perfect = done.filter(x => x.a.score === 1).length;
  const xp = done.reduce((t, x) => t + (x.a.xp != null ? x.a.xp : xpFor(x.a.score)), 0);
  const byB = {};
  done.forEach(x => { const o = (byB[x.it.blk] ||= { sum: 0, n: 0 }); o.sum += x.a.score; o.n++; });
  const wrong = done.filter(x => x.a.score < 1);
  const byC = {};
  done.forEach(x => { const k = chKey(x.it); if (k) { const o = (byC[k] ||= { sum: 0, n: 0 }); o.sum += x.a.score; o.n++; } });
  const chRows = Object.entries(byC).map(([k, o]) => { const c = S.chapters.find(y => y.k === k); return { k, ...o, name: c ? `Ch${c.n}, ${c.name}` : `Ch${k}` }; }).sort((a, b) => a.sum / a.n - b.sum / b.n || b.n - a.n);
  const mins = s.mode === 'exam' && (s.mins != null || S.lastExam) ? (s.mins != null ? s.mins : S.lastExam.mins) : null;
  v.innerHTML = `<div class="page wide fit"><div class="fit-head"><h1>${s.mode === 'exam' ? "Résultat de l'examen" : 'Bilan'}</h1></div>
    <div class="fill resgrid"><div class="hcol">
      <section class="grp"><div class="pad2 res-top"><div class="bigscore"><span id="tot">${fmt(sum)}</span><small> / ${done.length}</small></div>
        <div class="res-meta"><p class="num"><b>${perfect}</b> parfait${plural(perfect, '', 's')} · <b>${wrong.length}</b> à revoir${mins != null ? ` · ${mins} min` : ''}</p>
        ${s.fromHistory ? '' : `<p class="xpline"><span class="xpg num" id="xpg">+${xp} XP</span>${levelChip(true)}</p>`}</div></div></section>
      ${s.race ? '<section class="grp" id="racerank"><div class="ghead"><span>Course</span></div></section>' : ''}
      <section class="grp"><div class="ghead"><span>Par bloc</span></div><div class="gauges">${Object.entries(byB).map(([b, o]) => { const p = o.sum / o.n, c = colorFor(p);
        return `<div class="gauge" title="${esc(S.blocks[b] || b)} : ${fmt(o.sum)} / ${o.n}"><span class="ring" style="--p:${p};--c:${colVar(c)}"><span class="num">${Math.round(p * 100)}</span></span><small>${esc(S.blocks[b] || b)}</small></div>`; }).join('')}</div></section>
      ${chRows.length ? `<section class="grp"><div class="ghead"><span>Chapitres couverts</span><span class="num">${chRows.length}</span></div><div class="tbl scroll-in" style="max-height:30vh">${chRows.map(o => { const p = o.sum / o.n; return `<div class="tr"><span><i class="dot" style="background:${colVar(colorFor(p))}"></i><b>${esc(o.name)}</b></span><span class="r num">${fmt(o.sum)} / ${o.n}</span></div>`; }).join('')}</div></section>` : ''}
    </div><div class="hcol"><section class="grp grow-card"><div class="ghead"><span>Questions</span><span class="num">${done.length}</span></div><div class="scroll-in qlist">${done.map(x => `<button type="button" class="item" data-k="${x.k}"><div class="row between"><span>${x.k + 1}. ${esc(x.it.q.slice(0, 70))}…</span><span class="badge ${x.a.score === 1 ? 'ok' : x.a.score === 0 ? 'ko' : 'wa'}">${fmt(x.a.score)}</span></div><small>${esc(tutLabel(x.it))}</small></button>`).join('')}</div></section></div></div>
    <div class="trbar"><span class="grow"></span><button type="button" class="btn big" id="home">${s.fromHistory ? 'Historique' : 'Accueil'}</button><button type="button" class="btn pri big brk" id="again">${wrong.length ? 'Refaire mes erreurs' : 'Rejouer'}<kbd>↵</kbd></button></div></div>`;
  if (s.mode === 'exam' || done.length) M.countTo($('#tot'), sum, { fmtFn: x => fmt(x) });
  if (!s.fromHistory && xp) M.countTo($('#xpg'), xp, { fmtFn: x => `+${Math.round(x)} XP` });
  if (!s.fromHistory && done.length && perfect === done.length && !s.celebrated) { s.celebrated = true; setTimeout(() => { FX.burstFrom($('#tot'), { n: 60 }); FX.chime('level'); }, 500); }
  if (s.race) mountRaceRanking($('#racerank'), s.race, { score: sum, n: done.length });
  v.querySelectorAll('.item').forEach(b => b.onclick = () => { const k = +b.dataset.k; startReview(s.list[k], s.ans[k], true, 'result'); });
  $('#home').onclick = () => { const h = s.fromHistory; S.session = null; go(h ? 'stats/history' : 'home'); };
  $('#again').onclick = () => { const l = wrong.length ? wrong.map(x => x.it) : s.list; startSession('train', l, s.tab === 'exam' || s.fromHistory ? 'train' : s.tab); };
}
function startReview(it, a, done = true, back = 'result') {
  const parent = S.session;
  S.session = { mode: 'review', tab: back === 'result' ? (parent ? parent.tab : 'train') : back === 'stats' ? 'stats' : 'errors', back, parent, list: [it], i: 0, startTs: Date.now(),
    ans: [{ ...a, picked: a.picked.slice(), done }] };
  go('q');
}

/* ---------- CARNET D'ERREURS ---------- */
const errTabs = cur => seg('ctab', [['errors', 'Erreurs'], ['traps', 'Pièges'], ['mine', 'Mes QCM']], cur, '', 'Carnet');
function viewErrors() {
  const v = $('#view');
  if (!S.items.length) return go('home');
  const tab = S.cTab || 'errors';
  if (tab !== 'errors') {
    v.innerHTML = `<div class="page"><h1>Carnet</h1><div style="margin:14px 0">${errTabs(tab)}</div><div id="cbody"></div></div>`;
    bindSeg($('#ctab'), x => { S.cTab = x; viewErrors(); });
    return tab === 'traps' ? Learn.renderTraps($('#cbody')) : Learn.renderMine($('#cbody'));
  }
  let errs = S.items.filter(it => { const s = S.stats.get(it.id); return s && s.last < 1; });
  const all = errs.length;
  if (S.sureOnly) errs = errs.filter(it => S.stats.get(it.id).lastConf === 'sure');
  // Matière puis chapitre (clé unique chKey : deux chapitres de même numéro dans deux matières restent séparés).
  const bOrder = Object.keys(S.blocks), byB = {};
  errs.forEach(it => { const b = it.blk || '', k = chKey(it) || '_'; ((byB[b] ||= {})[k] ||= []).push(it); });
  const chTitle = (b, k) => { const c = S.chapters.find(x => x.k === k); if (c) return `Ch${String(c.n).padStart(2, '0')}, ${c.name}`; const it = (byB[b][k] || [])[0]; return k === '_' ? 'Non classé' : it && it.tut && it.tut.name ? `Ch${it.tut.ch}, ${it.tut.name}` : `Ch${k}`; };
  const chNum = (b, k) => { const c = S.chapters.find(x => x.k === k); return c ? c.n : k === '_' ? 1e9 : parseInt(String(k).split(':').pop(), 10) || 1e9; };
  const bKeys = Object.keys(byB).sort((a, b) => (bOrder.indexOf(a) < 0 ? 1e9 : bOrder.indexOf(a)) - (bOrder.indexOf(b) < 0 ? 1e9 : bOrder.indexOf(b)) || a.localeCompare(b));
  v.innerHTML = `<div class="page"><h1>Carnet d'erreurs</h1><p class="sub num">${all} erreur${plural(all, '', 's')} en cours</p>
    <div style="margin:14px 0 0">${errTabs('errors')}</div>
    <div class="row wrap" style="margin:18px 0 4px"><button type="button" class="btn brk" id="fs" aria-pressed="${S.sureOnly}" style="${S.sureOnly ? 'border-color:var(--acc);color:var(--acc)' : ''}">Sûr de moi</button>
      <span class="grow"></span><button type="button" class="btn brk" id="eprint" ${errs.length ? '' : 'disabled'}>${ic('print', { size: 18 })}Imprimer / PDF</button><button type="button" class="btn pri brk" id="rev" ${errs.length ? '' : 'disabled'}>Réviser (${errs.length})</button></div>
    ${!errs.length ? '<section class="grp"><div class="pad2"><p class="mut">Rien à revoir pour le moment. Les QCM ratés apparaîtront ici avec leur matière et leur source.</p></div></section>' : ''}
    ${bKeys.map(b => `<h2>${esc(S.blocks[b] || 'Matière non identifiée')}</h2>${Object.keys(byB[b]).sort((x, y) => chNum(b, x) - chNum(b, y)).map(k => `<div class="row between" style="margin:10px 0 4px"><b>${esc(chTitle(b, k))}</b>${k !== '_' ? `<button type="button" class="linkbtn trch" data-ch="${esc(k)}">S'entraîner sur ce chapitre</button>` : ''}</div><div>${byB[b][k].map(it => {
      const st = S.stats.get(it.id), nt = S.notes.get(it.id);
      return `<button type="button" class="item spot" data-id="${esc(it.id)}"><div class="row between"><span>${esc(it.q.slice(0, 80))}…</span><span class="badge ${st.last === 0 ? 'ko' : 'wa'}">${fmt(st.last)}</span></div>
        <small>${esc(examName(it))}, Q${esc(it.n)}, ${esc(tutLabel(it))}${nt && nt.page ? ' · <b>ma page : ' + esc(nt.page) + '</b>' : ''}${st.lastConf === 'sure' ? ' · <b style="color:var(--ko)">sûr de toi</b>' : ''}</small></button>`;
    }).join('')}</div>`).join('')}`).join('')}</div>`;
  v.querySelectorAll('.trch').forEach(b => b.onclick = () => { Object.assign(S.filters, { chs: [b.dataset.ch], blks: [], q: '', pick: 'weak' }); go('train/opts'); });
  bindSeg($('#ctab'), x => { S.cTab = x; viewErrors(); });
  $('#eprint').onclick = () => { Print.setList(null); go('print/errors'); };
  $('#fs').onclick = () => { S.sureOnly = !S.sureOnly; viewErrors(); };
  $('#rev').onclick = () => startSession('errors', errs.slice().sort(() => Math.random() - .5), 'errors');
  v.querySelectorAll('.item').forEach(b => b.onclick = () => { S.session = null; startReview(S.byId.get(b.dataset.id), { picked: [], conf: null }, false, 'errors'); });
}

/* ---------- PLUS ---------- */
function viewMore() {
  const hide = S.prefs.menuHide || [], hidden = NAV_ALL.filter(n => hide.includes(n[0])).map(n => [n[0], n[1], n[2], 'Masqué du menu']);
  const items = [...hidden, ...EXTRAS, ['focus', Focus.running() ? 'Focus en cours' : 'Mode focus', 'timer', 'Minuteur 25 min de travail, 5 min de pause']];
  $('#view').innerHTML = `<div class="page"><h1>Plus</h1><div class="morelist">${items.map(([id, l, i, d]) => `<a class="spot brk" href="#/${id}" data-more="${id}"><span class="chip">${ic(i)}</span><span><b>${esc(l)}</b><br><small class="mut">${esc(d)}</small></span></a>`).join('')}</div></div>`;
  const f = $('[data-more="focus"]'); if (f) f.onclick = e => { e.preventDefault(); if (Focus.running()) Focus.stop(); else Focus.start('work'); toast(Focus.running() ? 'Focus lancé : 25 minutes.' : 'Focus arrêté.'); };
}

/* ---------- RÉGLAGES ---------- */
function viewSettings() {
  const v = $('#view'), n = scorables().length, P = S.prefs;
  v.innerHTML = `<div class="page"><h1>Réglages</h1>
    <section class="grp"><div class="ghead"><span>Apparence</span><span>propre à cet appareil</span></div>
      <div class="setrow"><span class="lb">Thème</span><p class="desc">Auto suit le réglage de l'iPad ou du PC.</p>${seg('pt', [['auto', 'Auto'], ['dark', 'Sombre'], ['light', 'Clair']], P.theme, '', 'Thème')}</div>
      <div class="setrow"><span class="lb">Couleur d'accent</span><p class="desc">Appliquée aux boutons, aux sélections et à la progression.</p>
        <div class="swatches" role="radiogroup" aria-label="Couleur d'accent">${ACCENTS.map(([id, label, dk, lt, od, ol]) => `<button type="button" class="swa brk" role="radio" aria-checked="${P.accent === id}" aria-label="${esc(label)}" title="${esc(label)}" data-v="${id}" style="--cd:${dk};--cl:${lt};--od:${od};--ol:${ol}"><i></i>${ic('check', { size: 20, w: 3 })}</button>`).join('')}</div></div>
      <div class="setrow"><span class="lb">Navigation</span><p class="desc">Auto : barre latérale sur grand écran (iPad en paysage, PC), bandeau en bas sinon. Latérale ou horizontale : toujours le même mode.</p>${seg('pn', [['auto', 'Auto'], ['side', 'Latérale'], ['bottom', 'Horizontale']], P.nav, '', 'Navigation')}</div>
      <div class="setrow"><span class="lb">Animations</span><p class="desc">Auto suit « Réduire les animations » du système. Réduites : seulement des fondus rapides (pas d'éclats).</p>${seg('pm', [['auto', 'Auto'], ['full', 'Complètes'], ['reduced', 'Réduites']], P.motion, '', 'Animations')}</div>
      <div class="setrow"><span class="lb">Sons</span><p class="desc">Petit son quand une réponse est juste, à chaque niveau et à chaque badge. Coupé si l'iPad est en mode silencieux.</p>${seg('ps', [['on', 'Activés'], ['off', 'Désactivés']], P.sound, '', 'Sons')}</div>
      <div class="setrow"><span class="lb">Glisser entre les écrans</span><p class="desc">Glisse le doigt vers la gauche ou la droite pour passer à l'écran suivant ou précédent (Accueil, Entraîner, Examen, Carnet, Stats, Groupe, Réglages). Sans effet pendant une question ni depuis le bord de l'écran.</p>${seg('pw', [['on', 'Activé'], ['off', 'Désactivé']], P.swipe, '', 'Glisser entre les écrans')}</div></section>
    <section class="grp"><div class="ghead"><span>Lecture</span><span>propre à cet appareil</span></div>
      <div class="setrow"><span class="lb">Police</span><p class="desc">Atkinson et Lexend sont conçues pour la lisibilité, OpenDyslexic pour la dyslexie.</p>${seg('pf', [['inter', 'Inter'], ['atkinson', 'Atkinson'], ['lexend', 'Lexend'], ['literata', 'Literata'], ['opendyslexic', 'OpenDyslexic']], P.font, '', 'Police')}<p class="fontprev">Une proposition fausse cochée compte comme une faute : 0,7 point pour une faute, 0,1 pour deux.</p></div>
      <div class="setrow"><span class="lb">Taille du texte</span>${seg('pz', [['m', 'Normale'], ['l', 'Grande'], ['xl', 'Très grande']], P.fsize, '', 'Taille')}</div>
      <div class="setrow"><span class="lb">Interligne</span>${seg('pl', [['normal', 'Normal'], ['roomy', 'Aéré']], P.lh, '', 'Interligne')}</div></section>
    <section class="grp"><div class="ghead"><span>Menu</span><span>propre à cet appareil</span></div>
      ${HIDEABLE.map(id => { const n = NAV_ALL.find(x => x[0] === id); return `<div class="setrow"><span class="lb">${esc(n[1])}</span>${seg('pm-' + id, [['on', 'Affiché'], ['off', 'Dans « Plus »']], (P.menuHide || []).includes(id) ? 'off' : 'on', '', n[1])}</div>`; }).join('')}
      <p class="desc" style="padding:0 18px 14px">Les onglets masqués restent accessibles par « Plus » et par la palette (${MOD} K).</p></section>
    <section class="grp"><div class="setrow"><span class="lb">Rétention visée</span><p class="desc">Un QCM revient quand tu as environ cette chance de t'en souvenir. Plus c'est haut, plus tu révises souvent. 90 % convient à la plupart des cas.</p>${seg('pr', [['0.8', '80 %'], ['0.85', '85 %'], ['0.9', '90 %'], ['0.95', '95 %']], String(S.settings.retention || 0.9), '', 'Rétention visée')}</div></section>
    <section class="grp"><div class="setrow"><label class="lb" for="ed">Date de l'examen</label><p class="desc">Les révisions sont plafonnées pour que tout soit revu avant cette date.</p><input type="date" id="ed" value="${esc(S.settings.examDate)}"></div></section>
    <section class="grp"><div class="setrow"><span class="lb">Base de QCM</span><p class="desc num">${S.items.length} QCM chargés, ${n} notés, ${imgCount()} à figure sans image, ${S.items.filter(i => !Array.isArray(i.key)).length} sans corrigé (non notés).</p>
      <div style="display:grid;gap:12px">${fileBtn('fbase', 'Importer ou mettre à jour la base', '.json,application/json', 'upload')}${fileBtn('fcor', 'Importer des corrections (JSON ou JSONL)', '.json,.jsonl,.txt', 'upload')}</div><div id="prev"></div></div></section>
    <section class="grp"><div class="setrow"><span class="lb">Sauvegarde de ta progression</span><p class="desc num">${S.attempts} réponse${plural(S.attempts, '', 's')} enregistrée${plural(S.attempts, '', 's')} sur cet appareil${S.lastBackup ? ', dernière sauvegarde le ' + new Date(S.lastBackup).toLocaleDateString('fr-FR') : ''}. La sauvegarde contient tes réponses, ta répétition espacée, tes notes, ton historique de sessions et (si tu veux) la base de QCM. L'iPad et le PC ne partagent rien : exporte d'un côté, puis importe en « Fusionner » de l'autre. Supprimer l'icône ou vider Safari efface tout.</p>
      <div style="display:grid;gap:12px"><button type="button" class="btn pri big block brk" id="exp">${ic('download')}Exporter tout (progression, historique, base)</button><button type="button" class="btn big block brk" id="expl">${ic('download')}Exporter la progression seule (léger)</button>${fileBtn('fbk', 'Importer une sauvegarde', '.json,application/json', 'upload')}</div><div id="bprev"></div></div></section>
    <section class="grp"><div class="setrow"><span class="lb">Clavier</span><p class="desc">Palette ${MOD} K, raccourcis A à E, ↵, flèches, ${MOD} 1 à 7 pour changer d'écran.</p><button type="button" class="btn block big" id="khelp">${ic('keyboard')}Voir les raccourcis<kbd>?</kbd></button></div></section>
    <div id="imgsec"></div>
    <section class="grp"><div class="setrow"><span class="lb">Boutique</span><p class="desc">Thèmes, accessoires de Doudou, fond personnalisé : ${Wallet.coins()} pièces à dépenser.</p><a class="btn block big brk" href="#/shop">${ic('tag')}Ouvrir la boutique</a></div></section>
    <h2>Signalements</h2>${Reports.settingsHTML()}
    <section class="grp"><div class="setrow"><span class="lb">Remise à zéro</span><p class="desc">Efface la progression de cet appareil (réponses, répétition espacée, notes de page, historique des sessions). La base de QCM et les réglages sont conservés.</p><button type="button" class="btn ko big block" id="rst">Effacer ma progression</button></div></section>
    <p class="mut" style="margin-top:18px;font-size:16px">Stockage : ${S.mode === 'indexeddb' ? 'IndexedDB (fiable)' : '⚠ mémoire seulement (mode privé ?) : exporte souvent.'} · version 4</p></div>`;
  bindSeg($('#pf'), x => setPref('font', x)); bindSeg($('#pz'), x => setPref('fsize', x)); bindSeg($('#pl'), x => setPref('lh', x));
  HIDEABLE.forEach(id => bindSeg($('#pm-' + id), x => setMenuHide(id, x === 'off')));
  bindSeg($('#pt'), x => setPref('theme', x)); bindSeg($('#pn'), x => setPref('nav', x)); bindSeg($('#pm'), x => setPref('motion', x)); bindSeg($('#ps'), x => { setPref('sound', x); if (x === 'on') FX.chime('perfect'); }); bindSeg($('#pw'), x => setPref('swipe', x));
  const sw = v.querySelector('.swatches');
  sw.addEventListener('click', e => { const b = e.target.closest('.swa'); if (!b) return; sw.querySelectorAll('.swa').forEach(x => x.setAttribute('aria-checked', String(x === b))); setPref('accent', b.dataset.v); });
  sw.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; const bs = [...sw.querySelectorAll('.swa')], i = bs.indexOf(document.activeElement); if (i < 0) return; e.preventDefault(); const nx = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; nx.focus(); nx.click(); });
  bindSeg($('#pr'), async x => {
    S.settings.retention = +x; await DB.kvSet('settings', S.settings);
    const all = await DB.getAll('attempts');
    if (all.length) { const states = replayState(all, S.settings.examDate, S.settings.retention); await DB.transact([{ store: 'state', clear: true }, ...states.map(st => ({ store: 'state', put: st }))]); S.stats = new Map(states.map(st => [st.id, st])); }
    updateFoot(); toast('Rétention enregistrée : les dates de révision sont recalculées');
  });
  $('#ed').onchange = async e => { if (!e.target.value) return; S.settings.examDate = e.target.value; await DB.kvSet('settings', S.settings); updateFoot(); toast('Date enregistrée'); };
  bindFile('fbase', previewBase); bindFile('fcor', applyCorrections); bindFile('fbk', previewBackup);
  $('#exp').onclick = () => exportBackup(true); $('#expl').onclick = () => exportBackup(false);
  $('#khelp').onclick = () => ov.openHelp();
  Reports.bindSettings(v);
  Images.settingsHTML(S.items).then(h => { const box = $('#imgsec'); if (!box) return; box.innerHTML = h; Images.bindSettings(box, S.items, () => { MASTERY = null; viewSettings(); updateFoot(); }); });
  let ask = false;
  $('#rst').onclick = async () => {
    if (!ask) { ask = true; $('#rst').textContent = 'Appuie encore pour confirmer'; return; }
    for (const st of ['attempts', 'state', 'notes', 'tf']) await DB.clear(st);
    for (const x of S.sessions) await DB.sessDel(x.id); S.sessions = [];
    for (const k of ['lastExam', 'examSession', 'badgesSeen', 'raceWins']) await DB.kvDel(k);
    await load();
    Cloud.afterLocalReset(); updateFoot(); toast('Progression effacée'); viewSettings();
  };
}

const readJSON = async f => JSON.parse(await f.text());

async function previewBase(file) {
  if (!file) return;
  let doc; try { doc = await readJSON(file); } catch { return toast('Fichier illisible (JSON invalide).'); }
  const r = validateBase(doc), box = $('#prev') || $('#view');
  const sc = r.items.filter(scorable).length, dup = r.items.filter(i => S.byId.has(i.id)).length;
  const html = `<div class="grp" id="pv"><div class="pad2"><h3>Aperçu avant import</h3>
    <p class="num">${r.items.length} QCM valides, ${sc} avec corrigé, ${dup} déjà présent${plural(dup, '', 's')} (mis à jour).</p>
    ${(r.warnings || []).length ? `<div class="alert"><b>${r.warnings.length} avertissement${plural(r.warnings.length, '', 's')}</b><br>${r.warnings.slice(0, 6).map(esc).join('<br>')}</div>` : ''}
    ${r.errors.length ? `<div class="alert"><b>${r.errors.length} problème${plural(r.errors.length, '', 's')}</b><br>${r.errors.slice(0, 6).map(esc).join('<br>')}${r.errors.length > 6 ? '<br>…' : ''}</div>` : ''}
    <button type="button" class="btn pri big block brk" id="doimp" ${r.items.length ? '' : 'disabled'}>Importer ${r.items.length} QCM</button></div></div>`;
  if ($('#pv')) $('#pv').remove();
  box.insertAdjacentHTML('beforeend', html);
  $('#doimp').onclick = async () => {
    const old = new Map(S.byId);
    const merged = r.items.map(it => { const o = old.get(it.id); return o && o.ksrc === 'claude' && !Array.isArray(it.key) ? o : it; });
    await DB.putMany('items', merged);
    await DB.kvSet('meta', { blocks: doc.blocks || S.blocks, chapters: (doc.tut && doc.tut.chapters) || S.chapters, exam: doc.exam || S.examBlocks });
    await load(); updateFoot(); toast(`${merged.length} QCM importés`); go('home');
  };
}
async function applyCorrections(file) {
  if (!file) return;
  const r = parseCorrections(await file.text());
  const box = $('#prev'); let applied = 0, missing = 0; const upd = [];
  for (const c of r.corrections) {
    const it = S.byId.get(c.id); if (!it) { missing++; continue; }
    if (Array.isArray(it.key) && it.ksrc !== 'claude') continue; // ne jamais écraser un corrigé du Tutorat
    upd.push({ ...it, key: c.key, ksrc: 'claude' }); applied++;
  }
  if (upd.length) await DB.putMany('items', upd);
  await load();
  box.innerHTML = `<div class="grp" style="margin-top:12px"><div class="pad2"><p>${applied} correction${plural(applied, '', 's')} appliquée${plural(applied, '', 's')}, ${missing} id inconnu${plural(missing, '', 's')}${r.errors.length ? ', ' + r.errors.length + ' ligne(s) invalide(s)' : ''}. Les corrigés du Tutorat ne sont jamais écrasés.</p></div></div>`;
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
// Contexte joint à un signalement de QCM : chapitre, dernière réponse, écran.
const qctx = qid => { const it = S.byId.get(qid), st = S.stats.get(qid); return { ch: it && chKey(it), blk: it && it.blk, last: st ? st.last : null, route: currentRoute() }; };
async function exportBackup(includeBase = true) {
  try {
    const doc = buildBackup({ attempts: await DB.getAll('attempts'), state: await DB.getAll('state'), notes: await DB.getAll('notes'), settings: S.settings, lastExam: S.lastExam,
      sessions: S.sessions, pending: S.pending, items: S.items, meta: await DB.kvGet('meta'), tf: await DB.getAll('tf'), reports: Reports.list(), purchases: Wallet.W.purchases, questsDone: Wallet.W.questsDone, includeBase: includeBase !== false });
    download(`qcm-sauvegarde-${stamp()}${includeBase === false ? '-progression' : ''}.json`, JSON.stringify(doc), 'application/json');
    S.lastBackup = Date.now(); await DB.kvSet('lastBackup', S.lastBackup);
    toast(`Sauvegarde exportée : ${doc.attempts.length} réponse${plural(doc.attempts.length, '', 's')}, ${doc.sessions.length} session${plural(doc.sessions.length, '', 's')}`);
  } catch (e) { console.error(e); toast('Export impossible.'); }
}
async function exportCSV() {
  download(`qcm-reponses-${stamp()}.csv`, toCSV(await DB.getAll('attempts'), S.byId), 'text/csv;charset=utf-8');
  toast('CSV exporté');
}
async function previewBackup(file) {
  if (!file) return;
  let doc; try { doc = await readJSON(file); } catch { return toast('Fichier illisible.'); }
  const r = validateBackup(doc); if (!r.ok) return toast(r.errors[0]);
  const d = describeBackup(doc), box = $('#bprev') || $('#view'), day = t => (t ? new Date(t).toLocaleDateString('fr-FR') : '—');
  const cur = { attempts: S.attempts, sessions: S.sessions.length };
  let mode = 'merge', armed = false;
  const draw = () => {
    box.innerHTML = `<div class="grp" id="bk"><div class="pad2"><h3>Aperçu de la sauvegarde</h3>
      <p class="num">${d.attempts} réponse${plural(d.attempts, '', 's')} (du ${day(d.first)} au ${day(d.last)}), ${d.sessions} session${plural(d.sessions, '', 's')}, ${d.notes} note${plural(d.notes, '', 's')} de page${d.items ? `, ${d.items} QCM` : ', sans la base de QCM'}${d.exam ? ', 1 examen en cours' : ''}.</p>
      <p class="mut num">Sur cet appareil : ${cur.attempts} réponse${plural(cur.attempts, '', 's')}, ${cur.sessions} session${plural(cur.sessions, '', 's')}.</p>
      ${seg('bkm', [['merge', 'Fusionner'], ['replace', 'Remplacer']], mode, 'full', 'Mode d\'import')}
      <p class="mut" style="margin:10px 0 14px">${mode === 'merge' ? "Ajoute ce qui manque (réponses, sessions, notes) sans rien supprimer. C'est le bon choix pour synchroniser l'iPad et le PC, ou pour récupérer une ancienne sauvegarde." : 'Remplace toute la progression de cet appareil par celle du fichier. Les réponses absentes du fichier seront perdues.'}</p>
      <button type="button" class="btn ${mode === 'replace' ? 'ko' : 'pri'} big block brk" id="dobk">${armed ? 'Appuie encore pour confirmer' : mode === 'merge' ? 'Fusionner avec ma progression' : 'Remplacer ma progression'}</button></div></div>`;
    bindSeg($('#bkm'), x => { mode = x; armed = false; draw(); });
    $('#dobk').onclick = async () => {
      if (mode === 'replace' && !armed) { armed = true; return draw(); }
      const local = { attempts: await DB.getAll('attempts'), notes: S.notes, sessions: S.sessions, settings: S.settings, meta: await DB.kvGet('meta'), lastExam: S.lastExam, pending: S.pending, byId: S.byId, examDate: S.settings.examDate, retention: S.settings.retention, tf: await DB.getAll('tf'), reports: Reports.list(), purchases: Wallet.W.purchases, questsDone: Wallet.W.questsDone };
      const plan = planImport(doc, local, mode);
      // Tout est écrit en UNE transaction : si ça échoue, la progression actuelle reste intacte.
      try { await DB.transact(plan.ops); } catch (e) { console.error(e); return toast('Import impossible : ta progression actuelle est conservée.'); }
      await load(); Cloud.resetCursor(); updateFoot();
      toast(mode === 'merge' ? `Fusion terminée : +${plan.sum.attempts} réponse${plural(plan.sum.attempts, '', 's')}, +${plan.sum.sessions} session${plural(plan.sum.sessions, '', 's')}` : 'Sauvegarde restaurée');
      viewSettings();
    };
  };
  draw();
}

/* ---------- palette et raccourcis ---------- */
function commands() {
  const has = S.items.length > 0, c = [];
  const nav = (id, label, icon, k) => c.push({ label, icon, keys: [MOD, k], words: 'aller ouvrir ecran', run: () => go(id) });
  if (has) {
    c.push({ label: 'Lancer la séance du jour', icon: 'exam', keys: ['S'], words: 'revoir demarrer', run: () => { go('home'); setTimeout(() => { const b = $('#daily'); if (b && !b.disabled) b.click(); else toast('Aucun QCM à traiter.'); }, 0); } });
    c.push({ label: 'Démarrer un examen blanc', icon: 'exam', words: 'chrono concours', run: () => go('exam') });
  }
  NAV.forEach(([id, label, icon, k]) => nav(id, label, icon, k));
  if (has) c.push({ label: "Réviser mes erreurs", icon: 'errors', words: 'carnet', run: () => { S.sureOnly = false; go('errors'); } });
  if (Cloud.me()) c.push({ label: 'Synchroniser avec le groupe', icon: 'upload', words: 'envoyer en ligne', run: async () => toast((await Cloud.sync()) ? 'Synchronisé' : 'Synchronisation impossible pour le moment') });
  c.push({ label: 'Ouvrir mes statistiques', icon: 'stats', words: 'stats graphique progression', run: () => go('stats') });
  c.push({ label: 'Ouvrir l\'historique des sessions', icon: 'stats', words: 'reprendre supprimer sessions', run: () => go('stats/history') });
  c.push({ label: 'Exporter la progression', icon: 'download', words: 'sauvegarde backup', run: () => exportBackup(true) });
  c.push({ label: 'Exporter mes réponses (CSV)', icon: 'download', words: 'tableur excel donnees', run: exportCSV });
  c.push({ label: 'Importer une base de QCM', icon: 'upload', words: 'fichier json', run: () => { go('settings'); setTimeout(() => { const b = $('#p-fbase'); if (b) b.focus(); }, 30); } });
  c.push({ label: 'Voir les raccourcis clavier', icon: 'keyboard', keys: ['?'], words: 'aide', run: () => ov.openHelp() });
  [['auto', 'Auto'], ['dark', 'Sombre'], ['light', 'Clair']].forEach(([v, l]) => c.push({ label: `Thème : ${l}`, icon: 'settings', words: 'apparence couleur', run: () => { setPref('theme', v); if (currentRoute() === 'settings') viewSettings(); } }));
  [['auto', 'Auto'], ['side', 'Latérale'], ['bottom', 'Horizontale']].forEach(([v, l]) => c.push({ label: `Navigation : ${l}`, icon: 'settings', words: 'menu barre', run: () => { setPref('nav', v); if (currentRoute() === 'settings') viewSettings(); } }));
  ACCENTS.forEach(([id, l]) => c.push({ label: `Accent : ${l}`, icon: 'settings', words: 'couleur theme', run: () => { setPref('accent', id); if (currentRoute() === 'settings') viewSettings(); } }));
  [['auto', 'Auto'], ['full', 'Complètes'], ['reduced', 'Réduites']].forEach(([v, l]) => c.push({ label: `Animations : ${l}`, icon: 'settings', words: 'mouvement', run: () => { setPref('motion', v); if (currentRoute() === 'settings') viewSettings(); } }));
  [['on', 'activé'], ['off', 'désactivé']].forEach(([v, l]) => c.push({ label: `Glisser entre les écrans : ${l}`, icon: 'settings', words: 'swipe balayer tactile navigation doigt', run: () => { setPref('swipe', v); if (currentRoute() === 'settings') viewSettings(); } }));
  [['on', 'activés'], ['off', 'désactivés']].forEach(([v, l]) => c.push({ label: `Sons ${l}`, icon: 'settings', words: 'son audio bruit', run: () => { setPref('sound', v); if (currentRoute() === 'settings') viewSettings(); } }));
  c.push({ label: Focus.running() ? 'Arrêter le focus' : 'Lancer un focus de 25 minutes', icon: 'timer', words: 'pomodoro minuteur concentration pause', run: () => { if (Focus.running()) Focus.stop(); else Focus.start('work'); } });
  c.push({ label: 'Guide et questions fréquentes', icon: 'help', words: 'aide faq comment notice', run: () => go('guide') });
  c.push({ label: 'Plus (autres écrans)', icon: 'more', words: 'menu autres', run: () => go('more') });
  c.push({ label: 'Boutique (thèmes, Doudou)', icon: 'tag', words: 'pieces boutique theme acheter doudou fond', run: () => go('shop') });
  c.push({ label: 'Quêtes du jour', icon: 'target', words: 'quetes missions pieces', run: () => go('stats/rewards') });
  if (has) { c.push({ label: 'Rechercher dans les QCM', icon: 'search', words: 'recherche texte mot enonce proposition', run: () => go('search') }); c.push({ label: 'Vrai/Faux éclair', icon: 'cards', words: 'cartes proposition eclair', run: () => go('tf') }); c.push({ label: 'Voir mes pièges récurrents', icon: 'errors', words: 'pieges erreurs propositions', run: () => { S.cTab = 'traps'; go('errors'); } }); }
  if (S.session && currentRoute() === 'q' && S.session.list[S.session.i]) c.push({ label: 'Signaler une erreur dans ce QCM', icon: 'flag', words: 'flag drapeau erreur correction enonce', run: () => Reports.openFlag(S.session.list[S.session.i].id) });
  c.push({ label: 'Voir mes récompenses (niveau, badges)', icon: 'stats', words: 'xp niveau badge medaille maitrise', run: () => go('stats/rewards') });
  if (has) c.push({ label: 'Composer un entraînement', icon: 'train', words: 'chapitre bloc bibliotheque', run: () => go('train/pick') });
  return c;
}
const SHORTCUTS = () => [
  { group: 'Partout', rows: [{ label: 'Ouvrir la palette', keys: [MOD, 'K'] }, { label: 'Afficher cette aide', keys: ['?'] }, { label: 'Écran précédent ou suivant (tactile)', keys: ['Glisser ← →'] }, { label: 'Les onglets du menu, dans l\'ordre (le dernier : Plus)', keys: [MOD, '1 à 7'] }, { label: 'Aller à un écran (alternative)', keys: ['G', 'puis H T E C S G R'] }] },
  { group: 'Accueil', rows: [{ label: 'Lancer la séance', keys: ['↵'] }, { label: 'Lancer la séance (alternative)', keys: ['S'] }, { label: 'Entraînement', keys: ['T'] }, { label: 'Examen blanc', keys: ['E'] }] },
  { group: 'Question', rows: [{ label: 'Cocher une proposition', keys: ['A', 'B', 'C', 'D', 'E'] }, { label: 'Certitude : doute, moyen, sûr', keys: ['1', '2', '3'] }, { label: 'Valider, puis question suivante', keys: ['↵'] }, { label: 'Question précédente ou suivante (examen)', keys: ['←', '→'] }, { label: 'Ma page de cours (après correction)', keys: ['P'] }, { label: 'Quitter', keys: ['Échap'] }] },
  { group: 'Palette', rows: [{ label: 'Naviguer, exécuter, fermer', keys: ['↑', '↓', '↵', 'Échap'] }] },
];
const ov = initOverlay({ getCommands: commands, getShortcuts: SHORTCUTS });

/* ---------- glisser entre les écrans (tactile) ---------- */
// Un glissement horizontal sur un des 7 écrans passe à l'écran voisin du menu. Désactivable dans Réglages.
// Jamais pendant une question, ni depuis un champ de saisie, un sélecteur, une zone qui défile en largeur, ni depuis le bord de l'écran (geste « retour » de Safari).
const SWIPE = { x: 0, y: 0, t: 0, ok: false };
const horizScroll = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { if (e.scrollWidth > e.clientWidth + 16 && /(auto|scroll)/.test(getComputedStyle(e).overflowX)) return true; } return false; };
document.addEventListener('touchstart', e => {
  const t = e.touches[0], tg = e.target;
  SWIPE.ok = e.touches.length === 1 && S.prefs.swipe !== 'off' && !ov.isOpen() && NAV.some(n => n[0] === document.body.dataset.route)
    && t.clientX > 28 && t.clientX < innerWidth - 28
    && !(tg.closest && tg.closest('input, textarea, select, [contenteditable], .seg, .swatches, canvas')) && !horizScroll(tg);
  SWIPE.x = t.clientX; SWIPE.y = t.clientY; SWIPE.t = Date.now();
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!SWIPE.ok) return; SWIPE.ok = false;
  const t = e.changedTouches[0], dx = t.clientX - SWIPE.x, dy = t.clientY - SWIPE.y;
  if (Date.now() - SWIPE.t > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.7) return;
  const sel = window.getSelection && String(window.getSelection()); if (sel) return; // un texte est sélectionné : on laisse faire
  const i = NAV.findIndex(n => n[0] === document.body.dataset.route), j = i + (dx < 0 ? 1 : -1);
  if (i < 0 || j < 0 || j >= NAV.length) return;
  swipeDir = dx < 0 ? 1 : -1; go(NAV[j][0]);
}, { passive: true });
document.addEventListener('touchcancel', () => { SWIPE.ok = false; }, { passive: true });

let gPending = 0;
const onBtn = t => !!(t && t.closest && t.closest('button, a, summary'));
function questionKey(e) {
  const s = S.session; if (!s) return;
  const k = e.key, exam = s.mode === 'exam', a = s.ans[s.i];
  if (k.length === 1 && LETTERS.includes(k.toUpperCase())) { e.preventDefault(); toggle(k.toUpperCase()); return; }
  if (/^[123]$/.test(k) && !exam && !a.done) { e.preventDefault(); setConf(['doubt', 'mid', 'sure'][+k - 1]); return; }
  if (k === 'Enter') { if (onBtn(e.target)) return; e.preventDefault(); advance(); return; }
  if (k === 'Escape') { e.preventDefault(); quit(); return; }
  if ((k === 'p' || k === 'P') && a.done && !exam) { const i = $('.note-page'); if (i) { e.preventDefault(); const p = $('#panel'); if (p && !p.classList.contains('open')) { p.classList.add('open'); fitQuestion(); } i.focus(); i.select && i.select(); } return; }
  if (exam && k === 'ArrowLeft') { e.preventDefault(); goTo(s.i - 1, -1); }
  else if (exam && k === 'ArrowRight') { e.preventDefault(); goTo(s.i + 1, 1); }
}
document.addEventListener('keydown', e => {
  if (ov.isOpen()) return;
  const t = e.target, typing = t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
  const mod = e.metaKey || e.ctrlKey, key = e.key || '';
  if (mod && !e.altKey && key.toLowerCase() === 'k') { e.preventDefault(); ov.openPalette(); return; }
  if (mod && !e.altKey && /^[1-7]$/.test(key) && NAV[+key - 1]) { e.preventDefault(); go(NAV[+key - 1][0]); return; }
  if (!typing && !mod && Learn.tfKey(e)) return;
  if (typing || mod || e.altKey || e.repeat) return;
  const r = currentRoute();
  if (key === '?') { e.preventDefault(); ov.openHelp(); return; }
  if (gPending && Date.now() - gPending < 1200) { gPending = 0; const n = NAV.find(x => x[4] === key.toLowerCase()); if (n) { e.preventDefault(); go(n[0]); return; } }
  if (key.toLowerCase() === 'g' && r !== 'q') { gPending = Date.now(); return; }
  if (r === 'q') return questionKey(e);
  const click = sel => { const b = $(sel); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
  if (key === 'Enter') {
    if (onBtn(t)) return;
    if (r === 'home') click('#daily'); else if (r === 'train') click('#go'); else if (r === 'exam') click('#resume') || click('#start'); else if (r === 'result') click('#again');
  } else if (r === 'home' && S.items.length) {
    const lk = key.toLowerCase();
    if (lk === 's') click('#daily'); else if (lk === 't') click('#gtrain'); else if (lk === 'e') click('#gexam');
  }
});

/* ---------- démarrage ---------- */
// Examen solo : on note l'heure où l'app passe en arrière-plan. Si elle est fermée et rouverte, le temps d'absence n'est pas décompté.
function markPause(on) {
  const s = S.session; if (!s || s.mode !== 'exam' || s.race || s.finishing) return;
  s.pausedAt = on ? Date.now() : null; saveExam();
}
window.addEventListener('hashchange', route);
(async () => {
  try { S.prefs = cleanPrefs(JSON.parse(localStorage.getItem('qcm-upc-prefs') || '{}')); } catch (e) { /* valeurs par défaut */ }
  applyPrefs(); renderNav(); M.spotlight(document);
  initGroup({ S, $, esc, ic, toast, go, fmt, plural, colorFor, colVar, scorable, examTotal: () => examTotal(S.examBlocks), examMin: EXAM_MIN,
    pickRaceIds: (n = 0) => (n ? pickQuick(S.items, new Map(), n, Math.random, S.examBlocks) : pickExam(S.items, new Map(), Math.random, S.examBlocks)).map(i => i.id),
    startRace, levelFor, myXp: () => S.xp, myWeek: () => (Date.now() < S.week.start + 7 * 864e5 ? S.week.n : 0), onRaceWin: noteRaceWin });
  Notes.init({ S, DB, onNotes: () => setTimeout(checkBadges, 300) });
  Wallet.init({ S, DB, esc, badges: badgesNow, mastery });
  Shop.init({ S, DB, $, esc, ic, toast, seg, bindSeg, FX, badges: badgesNow, applyPrefs, updateFoot });
  Doudou.init({ level, streak: () => streak(S.days), examDays, currentRoute });
  Guide.init({ $, esc });
  Focus.init({ DB, onDone: (type, n) => { FX.chime(type === 'work' ? 'level' : 'partial'); toast(type === 'work' ? `Session ${n} terminée. Prends une pause.` : 'Pause terminée : on reprend ?'); Doudou.react(type === 'work' ? 'level' : 'greet'); } });
  Images.init({ S, DB, esc, ic, toast });
  Reports.init({ S, DB, esc, ic, toast, seg, bindSeg, version: '2', storageMode: DB.storageMode, qctx, onChange: () => { if (currentRoute() === 'settings') viewSettings(); }, refreshSettings: () => { if (currentRoute() === 'settings') viewSettings(); } });
  Reports.start();
  Print.init({ S, DB, $, esc, ic, go, fmt });
  Learn.init({ S, DB, $, esc, ic, go, toast, seg, bindSeg, fmt, scorable, startSession, addXp, FX, download, isFlagged: id => Reports.hasOpen(id),
    onTF: ok => { S.tfN++; if (ok) S.tfOk++; S.tfRowCur = ok ? (S.tfRowCur || 0) + 1 : 0; S.tfRowBest = Math.max(S.tfRowBest || 0, S.tfRowCur); setTimeout(checkBadges, 300); setTimeout(checkQuests, 600); }, reviewItem: (it, back) => { if (it) { S.session = null; startReview(it, { picked: [], conf: null }, false, back); } }, printList: (kind, ids) => { Print.setList(ids); go('print/' + kind); } });
  initTrain({ S, $, esc, ic, go, toast, plural, colorFor, colVar, seg, bindSeg, startSession, mastery });
  initHistory({ S, DB, $, esc, ic, toast, go, fmt, plural, colorFor, colVar, scorable, seg, bindSeg, streak, tutLabel, modeLabel: m => MODE_LABEL[m] || m,
    resumeSession, resumeExam, openSession, deleteSessions, exportCSV, predict: async () => predict({ items: S.items, attempts: await DB.getAll('attempts'), blocks: S.examBlocks, scorable }),
    trainChapter: ch => { Object.assign(S.filters, { chs: [String(ch)], blks: [], q: '' }); go('train/opts'); },
    rewards: () => ({ level: level(), badges: badgesNow(), m: mastery(), coins: Wallet.coins(), questsHTML: () => Wallet.questsView() }), medal, reviewItem: id => { const it = S.byId.get(id); if (it) startReview(it, { picked: [], conf: null }, false, 'stats'); } });
  try { await load(); } catch (e) { console.error(e); }
  Learn.warmIndex();
  Doudou.sanitize(Wallet.owns); Shop.restore(); Doudou.mount(); checkQuests(); Focus.load(); updateAppBadge();
  try { await Cloud.init(id => { const it = S.byId.get(id); return it ? { blk: it.blk, ch: it.tut && it.tut.ch } : null; }); } catch (e) { console.error(e); }
  addEventListener('online', () => Cloud.scheduleSync(500));
  document.addEventListener('visibilitychange', () => { markPause(document.hidden); if (!document.hidden) Cloud.scheduleSync(800); });
  addEventListener('pagehide', () => markPause(true));
  Cloud.scheduleSync(1500);
  updateFoot(); route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
