// Signalements : un drapeau sur chaque QCM (énoncé faux, correction fausse, mauvaise page…) et un formulaire de bug.
// Tout reste sur l'appareil ; l'export est un fichier JSON compact (format « qcm-upc-reports », version 1) que tu peux envoyer toi-même.
// Les calculs (enregistrements, export, fusion) sont purs et testés ; l'interface se branche sur le contexte fourni par app.js.
import { LETTERS } from './scoring.js';

export const REASONS = [['enonce', 'Énoncé faux ou ambigu'], ['correction', 'Correction fausse'], ['page', 'Mauvais chapitre ou mauvaises pages'], ['doublon', 'Doublon'], ['typo', 'Typo ou mise en forme'], ['autre', 'Autre']];
export const BUG_CATS = [['bug', 'Ça ne marche pas'], ['affichage', 'Affichage'], ['lenteur', 'Lenteur, saccades'], ['donnees', 'Données, sauvegarde'], ['idee', 'Suggestion']];
export const SEVERITIES = [['gênant', 'Gênant'], ['bloquant', 'Bloquant'], ['mineur', 'Mineur']];
export const STATUS = [['o', 'À vérifier'], ['c', 'Confirmé'], ['f', 'Faux positif'], ['x', 'Corrigé']];
const REASON_IDS = REASONS.map(r => r[0]), CAT_IDS = BUG_CATS.map(r => r[0]), SEV_IDS = SEVERITIES.map(r => r[0]);
const MAX_NOTE = 1000, MAX_DESC = 2000, MAX_SK = 180000;
export const EXPORT_KIND = 'qcm-upc-reports';

/* ---------- enregistrements ---------- */
export const newId = (now = Date.now(), rnd = Math.random()) => 'r' + now.toString(36) + Math.floor(rnd * 36 ** 4).toString(36).padStart(4, '0');
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const okSketch = s => typeof s === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= MAX_SK ? s : null;

// Signalement d'un QCM : au moins un motif ; propositions facultatives. Un seul signalement actif par QCM (le même id est repris).
export function makeQcmReport(inp, now = Date.now(), prev = null) {
  const why = [...new Set((inp.why || []).filter(w => REASON_IDS.includes(w)))];
  if (!inp.qid || typeof inp.qid !== 'string') return { ok: false, error: 'QCM inconnu.' };
  if (!why.length) return { ok: false, error: 'Choisis au moins un motif.' };
  const props = [...new Set((inp.props || []).filter(l => LETTERS.includes(l)))].sort();
  const rec = { i: prev ? prev.i : newId(now), k: 'q', t: prev ? prev.t : now, u: now, s: prev && prev.s ? prev.s : 'o', q: inp.qid, w: why, p: props, n: clip(inp.note, MAX_NOTE), c: inp.ctx || {}, sk: okSketch(inp.sketch) };
  if (prev && prev.s && prev.s !== 'o') rec.s = 'o'; // une modification le remet à vérifier
  return { ok: true, rec };
}
export function makeBugReport(inp, tech, errors, now = Date.now()) {
  const d = clip(inp.desc, MAX_DESC); if (d.length < 5) return { ok: false, error: 'Décris le problème en quelques mots.' };
  return { ok: true, rec: { i: newId(now), k: 'b', t: now, u: now, s: 'o', cat: CAT_IDS.includes(inp.cat) ? inp.cat : 'bug', sev: SEV_IDS.includes(inp.sev) ? inp.sev : 'gênant', d, st: clip(inp.steps, MAX_DESC),
    sk: okSketch(inp.sketch), env: tech || null, e: (errors || []).slice(-20) } };
}
export const live = list => (list || []).filter(r => r && !r.del);
export const forQcm = (list, qid) => live(list).find(r => r.k === 'q' && r.q === qid) || null;
export const openQcm = (list, qid) => { const r = forQcm(list, qid); return !!r && r.s === 'o'; };
export function setStatus(rec, s, now = Date.now()) { return STATUS.some(x => x[0] === s) ? { ...rec, s, u: now } : rec; }
export const remove = (rec, now = Date.now()) => ({ i: rec.i, k: rec.k, u: now, t: rec.t, del: 1 }); // pierre tombale : la suppression se propage à la fusion

// Fusion sans doublon entre deux listes (autre appareil, sauvegarde) : par identifiant, la version la plus récente gagne.
export function mergeReports(a, b) {
  const m = new Map(); for (const r of [...(a || []), ...(b || [])]) { if (!r || typeof r.i !== 'string') continue; const o = m.get(r.i); if (!o || (r.u || 0) > (o.u || 0)) m.set(r.i, r); }
  return [...m.values()].sort((x, y) => (x.t || 0) - (y.t || 0));
}
export function validateList(list) { return Array.isArray(list) && list.every(r => r && typeof r.i === 'string' && (r.k === 'q' || r.k === 'b')); }

/* ---------- export compact ---------- */
// Un en-tête commun (appareil, version), puis des enregistrements à clés courtes ; les croquis sont rangés à part (« sk ») pour ne pas alourdir la lecture.
// incl : ajouter l'énoncé et les propositions des QCM signalés (désactivé par défaut : seul l'identifiant part).
export function exportDoc(list, env = {}, opts = {}) {
  const sk = {}; let n = 0;
  const r = live(list).map(x => {
    const o = { ...x }; delete o.env; delete o.sk; delete o.del;
    if (x.sk) { const key = 'k' + (++n); sk[key] = x.sk; o.sk = key; }
    if (x.k === 'b') { if (x.env && opts.tech !== false) o.env = x.env; } else if (opts.incl && opts.byId) { const it = opts.byId.get(x.q); if (it) o.qt = { q: it.q, p: it.p }; }
    if (!o.p || !o.p.length) delete o.p; if (!o.n) delete o.n; if (x.k === 'b' && (!x.e || !x.e.length)) delete o.e; if (!o.st) delete o.st;
    return o;
  });
  const doc = { kind: EXPORT_KIND, v: 1, at: new Date().toISOString(), env, n: r.length, r };
  if (n) doc.sk = sk;
  return doc;
}
export function validateExport(doc) {
  if (!doc || doc.kind !== EXPORT_KIND || doc.v !== 1 || !Array.isArray(doc.r)) return false;
  return doc.r.every(x => x && typeof x.i === 'string' && (x.k === 'q' ? typeof x.q === 'string' : x.k === 'b' ? typeof x.d === 'string' : false)) && doc.n === doc.r.length;
}

/* ---------- journal des erreurs JavaScript (les 20 dernières) ---------- */
const RING = [];
export const errors = () => RING.slice();
export function pushError(kind, msg, where = '', now = Date.now()) {
  const m = clip(msg, 240), last = RING[RING.length - 1];
  if (last && last.m === m && last.o === kind) { last.x = (last.x || 1) + 1; last.t = now; return last; }
  const e = { t: now, o: kind, m, w: clip(where, 120) }; RING.push(e); while (RING.length > 20) RING.shift();
  try { localStorage.setItem('qcm-errs', JSON.stringify(RING)); } catch (err) { /* sans stockage, le journal reste en mémoire */ }
  return e;
}
export function captureErrors() {
  if (captureErrors.done || typeof window === 'undefined') return; captureErrors.done = true;
  try { const old = JSON.parse(localStorage.getItem('qcm-errs') || '[]'); if (Array.isArray(old)) old.slice(-20).forEach(e => e && typeof e.m === 'string' && RING.push({ t: +e.t || 0, o: String(e.o || 'error'), m: clip(e.m, 240), w: clip(e.w, 120), x: e.x })); } catch (e) { /* journal précédent illisible */ }
  addEventListener('error', e => pushError('error', e.message || 'Erreur', (e.filename || '').split('/').pop() + ':' + (e.lineno || 0)));
  addEventListener('unhandledrejection', e => pushError('promesse', (e.reason && e.reason.message) || String(e.reason)));
  const ce = console.error; console.error = (...a) => { try { pushError('console', a.map(x => (x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); } catch (e) { /* ne casse jamais console.error */ } ce.apply(console, a); };
}

/* ---------- interface ---------- */
let C = null;
const R = { list: [], ready: false };
export const init = ctx => { C = ctx; };
export async function load() { R.list = (await C.DB.kvGet('reports')) || []; if (!validateList(R.list)) R.list = []; R.ready = true; }
export const list = () => R.list;
async function persist() { await C.DB.kvSet('reports', R.list); C.onChange && C.onChange(); refreshFlags(); }
async function upsert(rec) { R.list = mergeReports(R.list, [rec]); await persist(); }
export const hasOpen = qid => openQcm(R.list, qid);

export const flagHTML = it => `<button type="button" class="flagbtn ${hasOpen(it.id) ? 'on' : ''}" data-flag="${C.esc(it.id)}" aria-label="${hasOpen(it.id) ? 'Signalé : modifier le signalement' : 'Signaler une erreur dans ce QCM'}" title="Signaler une erreur">${C.ic('flag', { size: 22 })}</button>`;
function refreshFlags() { document.querySelectorAll('[data-flag]').forEach(b => { const on = hasOpen(b.dataset.flag); b.classList.toggle('on', on); if (b.tagName === 'BUTTON') b.setAttribute('aria-label', on ? 'Signalé : modifier le signalement' : 'Signaler une erreur dans ce QCM'); }); decorate(); }

// Petit drapeau ajouté automatiquement à chaque carte de QCM d'une liste (Carnet, Mes QCM, recherche, bilans).
let obs = null, decoRaf = 0;
function decorate() {
  const v = document.getElementById('view'); if (!v || !C) return;
  v.querySelectorAll('.item[data-id], .mine[data-id]').forEach(el => {
    if (el.querySelector('[data-flag]') || !C.S.byId.has(el.dataset.id)) return;
    const s = document.createElement('span'); s.className = 'flagmini' + (hasOpen(el.dataset.id) ? ' on' : ''); s.dataset.flag = el.dataset.id; s.setAttribute('role', 'button'); s.setAttribute('aria-label', 'Signaler une erreur dans ce QCM'); s.title = 'Signaler une erreur'; s.innerHTML = C.ic('flag', { size: 18 });
    el.appendChild(s);
  });
}
export function start() {
  if (obs || !C) return; const v = document.getElementById('view'); if (!v) return;
  obs = new MutationObserver(() => { cancelAnimationFrame(decoRaf); decoRaf = requestAnimationFrame(decorate); }); obs.observe(v, { childList: true, subtree: true });
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-flag]'); if (!b) return; e.preventDefault(); e.stopPropagation(); openFlag(b.dataset.flag); }, true);
}

const fmtD = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// Zone de croquis au doigt, au stylet ou à la souris (rouge ou noir, annuler, effacer). getURL() : PNG réduit, ou null si vide.
function sketchPad(host, { w = 480, h = 240 } = {}) {
  host.innerHTML = `<div class="skpad"><canvas width="${w}" height="${h}" aria-label="Zone de croquis"></canvas><div class="row skbar" style="gap:8px"><button type="button" class="chip2 on" data-c="#E5484D">Rouge</button><button type="button" class="chip2" data-c="#1F2328">Noir</button><span class="grow"></span><button type="button" class="chip2" data-a="undo">Annuler</button><button type="button" class="chip2" data-a="clear">Effacer</button></div></div>`;
  const cv = host.querySelector('canvas'), g = cv.getContext('2d'); cv.style.touchAction = 'none';
  let strokes = [], cur = null, col = '#E5484D';
  const paint = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; for (const s of strokes) { g.strokeStyle = s.c; g.lineWidth = s.w; g.beginPath(); s.p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (s.p.length === 1) g.lineTo(s.p[0][0] + 0.1, s.p[0][1]); g.stroke(); } };
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]; };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); cur = { c: col, w: e.pointerType === 'pen' ? 1 + e.pressure * 4 : 3, p: [pt(e)] }; strokes.push(cur); paint(); };
  cv.onpointermove = e => { if (!cur) return; cur.p.push(pt(e)); paint(); };
  cv.onpointerup = cv.onpointercancel = () => { cur = null; };
  host.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { col = b.dataset.c; host.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
  host.querySelector('[data-a="undo"]').onclick = () => { strokes.pop(); paint(); }; host.querySelector('[data-a="clear"]').onclick = () => { strokes = []; paint(); };
  paint();
  return { getURL: () => (strokes.length ? cv.toDataURL('image/png') : null) };
}
// Image de l'appareil réduite (≤ 800 px, JPEG) pour la joindre à un bug.
function shrinkImage(file) {
  return new Promise(res => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 800 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', 0.7)); };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); }; img.src = url;
  });
}

/* ----- feuille « Signaler un QCM » ----- */
export function openFlag(qid) {
  const it = C.S.byId.get(qid); if (!it) return C.toast('QCM introuvable.');
  const prev = forQcm(R.list, qid), why = new Set(prev ? prev.w : []), props = new Set(prev ? prev.p : []);
  let el = document.getElementById('flagov'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'flagov'; el.className = 'focusov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Signaler une erreur'); document.body.appendChild(el);
  const ctx = C.qctx ? C.qctx(qid) : {};
  el.innerHTML = `<div class="fo-card flagcard"><h3>${C.ic('flag', { size: 20 })} Signaler une erreur</h3>
    <p class="mut flagq">${C.esc(short(it.q, 140))}</p>
    ${prev ? `<p class="num mut" style="font-size:15px">Déjà signalé le ${fmtD(prev.t)}. Tu peux le modifier ou le retirer.</p>` : ''}
    <span class="lb sm">Motif</span><div class="rchips" role="group" aria-label="Motif">${REASONS.map(([k, l]) => `<button type="button" class="chip2 ${why.has(k) ? 'on' : ''}" data-why="${k}" aria-pressed="${why.has(k)}">${l}</button>`).join('')}</div>
    <span class="lb sm">Propositions concernées</span><div class="rchips" role="group" aria-label="Propositions">${LETTERS.map(l => `<button type="button" class="chip2 ${props.has(l) ? 'on' : ''}" data-p="${l}" aria-pressed="${props.has(l)}">${l}</button>`).join('')}</div>
    <label class="lb sm" for="rnote">Précision (facultatif)</label><textarea id="rnote" rows="3" maxlength="${MAX_NOTE}" placeholder="Ex. : la bonne réponse est B d'après le cours, p. 142">${C.esc(prev ? prev.n : '')}</textarea>
    <div id="rsk"></div><div class="row" style="gap:10px;margin-top:8px"><button type="button" class="btn" id="rskb">${C.ic('note', { size: 18 })}${prev && prev.sk ? 'Refaire le croquis' : 'Ajouter un croquis'}</button></div>
    <p class="mut" style="font-size:14px;margin:10px 0 0">Joint automatiquement : chapitre, ta réponse, la correction, l'écran. Rien ne part en ligne.</p>
    <p class="koc" id="rerr" role="alert" hidden></p>
    <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:14px"><button type="button" class="btn pri" id="rsave">${prev ? 'Mettre à jour' : 'Enregistrer'}</button><button type="button" class="btn" id="rcancel">Annuler</button>${prev ? '<button type="button" class="btn ko" id="rdel">Retirer</button>' : ''}</div></div>`;
  let pad = null; const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; document.addEventListener('keydown', onKey, true);
  el.onclick = e => { if (e.target === el) close(); };
  el.querySelectorAll('[data-why]').forEach(b => b.onclick = () => { const k = b.dataset.why; why.has(k) ? why.delete(k) : why.add(k); b.classList.toggle('on', why.has(k)); b.setAttribute('aria-pressed', String(why.has(k))); });
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const k = b.dataset.p; props.has(k) ? props.delete(k) : props.add(k); b.classList.toggle('on', props.has(k)); b.setAttribute('aria-pressed', String(props.has(k))); });
  el.querySelector('#rskb').onclick = e => { if (!pad) { pad = sketchPad(el.querySelector('#rsk')); e.currentTarget.hidden = true; } };
  el.querySelector('#rcancel').onclick = close;
  el.querySelector('#rsave').onclick = async () => {
    const r = makeQcmReport({ qid, why: [...why], props: [...props], note: el.querySelector('#rnote').value, sketch: pad ? pad.getURL() : prev && prev.sk, ctx }, Date.now(), prev);
    if (!r.ok) { const m = el.querySelector('#rerr'); m.textContent = r.error; m.hidden = false; return; }
    await upsert(r.rec); close(); C.toast('Signalement enregistré');
  };
  const d = el.querySelector('#rdel'); if (d) d.onclick = async () => { await upsert(remove(prev)); close(); C.toast('Signalement retiré'); };
  const f = el.querySelector('[data-why]'); if (f) f.focus();
}

/* ----- onglet Réglages → Signalements ----- */
const SET = { filter: 'all', status: 'all', incl: 'off', armed: false, sk: null, shot: null };
export function techInfo() {
  const P = C.S.prefs, keys = ['theme', 'accent', 'motion', 'nav', 'sound', 'swipe'];
  return { app: C.version, ua: navigator.userAgent, vp: [innerWidth, innerHeight], dpr: Math.round((devicePixelRatio || 1) * 100) / 100, lang: navigator.language, tz: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone, route: document.body.dataset.route || '',
    standalone: !!(matchMedia && matchMedia('(display-mode: standalone)').matches), online: navigator.onLine, store: C.storageMode ? C.storageMode() : '', items: C.S.items.length, attempts: C.S.attempts, prefs: Object.fromEntries(keys.map(k => [k, P[k]])), fps: SET.fps || null };
}
const measureFps = () => new Promise(res => { let n = 0, t0 = 0; const f = t => { if (!t0) t0 = t; n++; if (t - t0 >= 600) res(Math.round(n * 1000 / (t - t0))); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
const envOf = () => ({ ...techInfo(), prefs: undefined });

export function settingsHTML() {
  const { esc, ic, seg } = C, n = live(R.list).length;
  return `<section class="grp" id="bugform"><div class="ghead"><span>${ic('bug', { size: 18 })} Signaler un bug ou une idée</span><span>reste sur l'appareil</span></div>
    <div class="setrow"><span class="lb">Type</span>${seg('rb-cat', BUG_CATS, 'bug', '', 'Type de problème')}</div>
    <div class="setrow"><span class="lb">Gravité</span>${seg('rb-sev', SEVERITIES, 'gênant', '', 'Gravité')}</div>
    <div class="setrow"><label class="lb" for="rb-d">Description</label><textarea id="rb-d" rows="4" maxlength="${MAX_DESC}" placeholder="Qu'est-ce qui ne va pas ? Qu'attendais-tu ?"></textarea>
      <label class="lb sm" for="rb-s">Comment le reproduire (facultatif)</label><textarea id="rb-s" rows="3" maxlength="${MAX_DESC}" placeholder="1. J'ouvre… 2. Je touche… 3. Il se passe…"></textarea></div>
    <div class="setrow"><span class="lb">Capture ou croquis (facultatif)</span><p class="desc">Joins une image de l'appareil (réduite automatiquement) ou dessine ce qui cloche.</p>
      <div class="row" style="gap:10px;flex-wrap:wrap"><label class="btn" for="rb-f" tabindex="0" role="button" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">${ic('upload', { size: 18 })}Joindre une image</label><input type="file" id="rb-f" accept="image/*" hidden><button type="button" class="btn" id="rb-sk">${ic('note', { size: 18 })}Dessiner</button><span class="mut" id="rb-fn"></span></div><div id="rb-pad"></div></div>
    <div class="setrow"><label class="lb row" style="gap:10px;align-items:center"><input type="checkbox" id="rb-t" checked style="width:22px;height:22px;flex:none">Joindre les informations techniques</label>
      <p class="desc">Appareil, navigateur, taille d'écran, version, réglages d'affichage, fluidité mesurée et les 20 dernières erreurs. Aucun contenu de QCM.</p><details><summary class="linkbtn">Voir ce qui sera joint</summary><pre class="techpre" id="rb-tp"></pre></details></div>
    <div class="setrow"><p class="koc" id="rb-err" role="alert" hidden></p><button type="button" class="btn pri big block brk" id="rb-go">${ic('flag', { size: 18 })}Enregistrer le signalement</button></div></section>
  <section class="grp" id="replist"><div class="ghead"><span>Mes signalements</span><span class="num">${n}</span></div><div id="rl-body"></div></section>
  <section class="grp"><div class="ghead"><span>${ic('download', { size: 18 })} Exporter</span><span>JSON compact</span></div>
    <div class="setrow"><p class="desc">Un seul fichier <b>qcm-upc-reports</b> : un en-tête (appareil, version) puis tes signalements à clés courtes. Les croquis sont rangés à part. Pour qu'il reste léger, seul l'identifiant des QCM signalés est inclus.</p>
      <span class="lb sm">Contenu des QCM signalés</span>${seg('rx-incl', [['off', 'Identifiant seulement'], ['on', "Avec l'énoncé"]], SET.incl, '', 'Contenu des QCM')}
      <div style="display:grid;gap:10px;margin-top:12px"><button type="button" class="btn pri big block brk" id="rx-json" ${n ? '' : 'disabled'}>${ic('download')}Exporter (.json)</button>
        <button type="button" class="btn big block brk" id="rx-gz" ${n && typeof CompressionStream !== 'undefined' ? '' : 'disabled'}>${ic('download')}Exporter compressé (.json.gz)</button>
        <button type="button" class="btn big block brk" id="rx-cp" ${n && navigator.clipboard ? '' : 'disabled'}>${ic('note')}Copier le JSON</button></div></div></section>
  <section class="grp"><div class="ghead"><span>Journal d'erreurs récentes</span><span class="num">${errors().length}</span></div><div class="setrow"><p class="desc">Les erreurs de l'app sont notées ici (20 au plus) et jointes à tes bugs.</p>
    ${errors().length ? `<pre class="techpre">${esc(errors().slice(-8).map(e => `${new Date(e.t).toLocaleTimeString('fr-FR')} [${e.o}] ${e.m}${e.x > 1 ? ' ×' + e.x : ''}`).join('\n'))}</pre>` : '<p class="mut">Aucune erreur enregistrée.</p>'}</div></section>`;
}
function listBody() {
  const { esc, ic } = C, all = live(R.list).sort((a, b) => b.t - a.t);
  const rows = all.filter(r => (SET.filter === 'all' || r.k === SET.filter) && (SET.status === 'all' || r.s === SET.status));
  const head = `<div class="setrow" style="padding-bottom:6px"><div class="row" style="gap:8px;flex-wrap:wrap">${[['all', 'Tous'], ['q', 'QCM'], ['b', 'Bugs']].map(([k, l]) => `<button type="button" class="chip2 ${SET.filter === k ? 'on' : ''}" data-rf="${k}">${l}</button>`).join('')}<span class="grow"></span>${[['all', 'Tous statuts'], ...STATUS].map(([k, l]) => `<button type="button" class="chip2 ${SET.status === k ? 'on' : ''}" data-rs="${k}">${l}</button>`).join('')}</div></div>`;
  if (!rows.length) return head + `<div class="setrow"><p class="mut" style="margin:0">${all.length ? 'Aucun signalement dans ce filtre.' : "Rien pour l'instant. Le drapeau à côté de chaque QCM sert à signaler une erreur."}</p></div>`;
  return head + rows.map(r => {
    const it = r.k === 'q' ? C.S.byId.get(r.q) : null;
    const title = r.k === 'q' ? `${esc(it ? short(it.q, 70) : r.q)}` : `${esc(BUG_CATS.find(c => c[0] === r.cat)?.[1] || 'Bug')} · ${esc(short(r.d || '', 70))}`;
    const sub = r.k === 'q' ? esc((Array.isArray(r.w) ? r.w : []).map(w => REASONS.find(x => x[0] === w)?.[1] || w).join(', ')) + (Array.isArray(r.p) && r.p.length ? ' · ' + esc(r.p.join(' ')) : '') : esc(r.sev) + (r.e && r.e.length ? ` · ${r.e.length} erreur${r.e.length > 1 ? 's' : ''} jointe${r.e.length > 1 ? 's' : ''}` : '');
    return `<div class="setrow rrow"><div class="row between" style="gap:10px;align-items:flex-start"><div><b>${ic(r.k === 'q' ? 'flag' : 'bug', { size: 16 })} ${title}</b><br><small class="mut">${fmtD(r.t)} · ${sub}${r.n ? ' · « ' + esc(short(r.n, 80)) + ' »' : ''}${r.sk ? ' · croquis' : ''}</small></div>
      <div class="row" style="gap:8px;flex:none"><select data-st="${esc(r.i)}" aria-label="Statut">${STATUS.map(([k, l]) => `<option value="${k}" ${r.s === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="btn" data-del="${esc(r.i)}" aria-label="Supprimer">${ic('trash', { size: 18 })}</button></div></div></div>`;
  }).join('');
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
export async function exportBlob(gz) {
  const doc = exportDoc(R.list, envOf(), { incl: SET.incl === 'on', byId: C.S.byId }), txt = JSON.stringify(doc);
  if (!gz) return new Blob([txt], { type: 'application/json' });
  const cs = new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip')); return new Response(cs).blob();
}
export function bindSettings(root) {
  const { toast } = C;
  const draw = () => { const b = root.querySelector('#rl-body'); if (!b) return; b.innerHTML = listBody();
    b.querySelectorAll('[data-rf]').forEach(x => x.onclick = () => { SET.filter = x.dataset.rf; draw(); }); b.querySelectorAll('[data-rs]').forEach(x => x.onclick = () => { SET.status = x.dataset.rs; draw(); });
    b.querySelectorAll('[data-st]').forEach(x => x.onchange = async () => { const r = R.list.find(y => y.i === x.dataset.st); if (r) { await upsert(setStatus(r, x.value)); draw(); } });
    b.querySelectorAll('[data-del]').forEach(x => x.onclick = async () => { const r = R.list.find(y => y.i === x.dataset.del); if (r) { await upsert(remove(r)); draw(); toast('Signalement supprimé'); C.refreshSettings && C.refreshSettings(); } }); };
  draw();
  const tp = root.querySelector('#rb-tp'), upd = () => { if (tp) tp.textContent = JSON.stringify({ ...techInfo(), erreurs: errors().slice(-20) }, null, 1); };
  upd(); measureFps().then(f => { SET.fps = f; upd(); });
  let cat = 'bug', sev = 'gênant', pad = null, shot = null;
  C.bindSeg(root.querySelector('#rb-cat'), x => { cat = x; }); C.bindSeg(root.querySelector('#rb-sev'), x => { sev = x; });
  root.querySelector('#rb-sk').onclick = e => { if (!pad) { pad = sketchPad(root.querySelector('#rb-pad')); e.currentTarget.hidden = true; } };
  root.querySelector('#rb-f').onchange = async e => { const f = e.target.files[0]; if (!f) return; shot = await shrinkImage(f); e.target.value = ''; root.querySelector('#rb-fn').textContent = shot ? f.name : "Image illisible."; };
  root.querySelector('#rb-go').onclick = async () => {
    const withTech = root.querySelector('#rb-t').checked, sketch = (pad && pad.getURL()) || shot;
    const r = makeBugReport({ cat, sev, desc: root.querySelector('#rb-d').value, steps: root.querySelector('#rb-s').value, sketch }, withTech ? { ...techInfo(), fps: SET.fps || null } : null, withTech ? errors() : []);
    const m = root.querySelector('#rb-err'); if (!r.ok) { m.textContent = r.error; m.hidden = false; return; } m.hidden = true;
    await upsert(r.rec); toast('Signalement enregistré'); root.querySelector('#rb-d').value = ''; root.querySelector('#rb-s').value = ''; shot = null; root.querySelector('#rb-fn').textContent = ''; draw();
  };
  C.bindSeg(root.querySelector('#rx-incl'), x => { SET.incl = x; });
  const j = root.querySelector('#rx-json'), g = root.querySelector('#rx-gz'), cp = root.querySelector('#rx-cp'), stamp = () => new Date().toISOString().slice(0, 10);
  if (j) j.onclick = async () => { download(`qcm-upc-signalements-${stamp()}.json`, await exportBlob(false)); toast('Export prêt'); };
  if (g) g.onclick = async () => { try { download(`qcm-upc-signalements-${stamp()}.json.gz`, await exportBlob(true)); toast('Export compressé prêt'); } catch (e) { toast('Compression impossible ici : utilise le .json.'); } };
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(await (await exportBlob(false)).text()); toast('JSON copié'); } catch (e) { toast('Copie refusée par le navigateur.'); } };
}
