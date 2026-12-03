// Mieux apprendre : mode Vrai/Faux éclair, recherche plein texte, pièges récurrents, notes et étiquettes (« Mes QCM »).
import { truth, scorableTF, traps as computeTraps } from './traps.js';
import { search, markHTML, buildIndex } from './search.js';
import * as Study from './notes.js';
import { chKey } from './select.js';

let C = null; // contexte fourni par app.js
export const init = ctx => { C = ctx; };
const LET = ['A', 'B', 'C', 'D', 'E'];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const blkOf = it => (C.S.blocks && C.S.blocks[it.blk]) || '';
const chName = it => { const t = it.tut, b = blkOf(it); return (t && t.ch ? `Ch${t.ch}, ${t.name}` : t ? t.name : 'Non classé') + (b && t && t.ch ? ` (${b})` : ''); };
let TFS_CACHE = null; // réponses Vrai/Faux en mémoire (pour les pièges), rechargées au besoin
export async function tfAll() { if (!TFS_CACHE) TFS_CACHE = await C.DB.getAll('tf'); return TFS_CACHE; }
export const resetCache = () => { TFS_CACHE = null; };
export async function trapList() { return computeTraps(await C.DB.getAll('attempts'), await tfAll(), C.S.byId); }

/* ================= VRAI / FAUX ÉCLAIR ================= */
const TF = { deck: [], i: 0, ok: 0, xp: 0, wrong: [], mode: 'mix', answered: false, drag: null };
async function buildDeck(mode, n = 20) {
  const { S } = C, pool = S.items.filter(scorableTF), seen = new Set(), deck = [];
  const push = (it, l) => { const k = it.id + '|' + l; if (seen.has(k) || !it.p[l]) return; seen.add(k); deck.push({ it, l, truth: truth(it, l) }); };
  const tr = await trapList();
  if (mode === 'traps') { for (const t of tr) { const it = S.byId.get(t.id); if (it && scorableTF(it)) push(it, t.l); } return shuffle(deck).slice(0, n); }
  for (const t of tr.slice(0, 8)) { const it = S.byId.get(t.id); if (it && scorableTF(it)) push(it, t.l); }
  const weak = shuffle(pool.filter(it => { const s = S.stats.get(it.id); return s && s.last < 1; })), seenOk = shuffle(pool.filter(it => S.stats.has(it.id))), fresh = shuffle(pool.filter(it => !S.stats.has(it.id)));
  for (const src of [weak, seenOk, fresh]) for (const it of src) { if (deck.length >= n) break; push(it, LET[Math.floor(Math.random() * 5)]); }
  // pas deux cartes du même QCM à la suite
  const out = shuffle(deck).slice(0, n);
  for (let i = 1; i < out.length; i++) if (out[i].it.id === out[i - 1].it.id) { const j = out.findIndex((c, k) => k > i && c.it.id !== out[i].it.id); if (j > 0) [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
export async function viewTF(arg) {
  const v = C.$('#view');
  if (!C.S.items.length) return C.go('home');
  if (TF.keep === 'end') { TF.keep = false; return drawTFEnd(); }
  if (TF.keep && TF.deck.length) { TF.keep = false; TF.answered = false; TF.i++; return drawTF(); } // retour après « Voir le QCM complet »
  TF.mode = arg === 'traps' ? 'traps' : 'mix';
  TF.deck = await buildDeck(TF.mode); TF.i = 0; TF.ok = 0; TF.xp = 0; TF.wrong = []; TF.answered = false;
  if (!TF.deck.length) { v.innerHTML = `<div class="page"><h1>Vrai / Faux éclair</h1><section class="grp"><div class="pad2"><p class="mut">${TF.mode === 'traps' ? 'Aucun piège pour le moment : bravo ! Les propositions ratées plusieurs fois apparaîtront ici.' : 'Aucune carte disponible : importe une base de QCM avec corrigés.'}</p><button type="button" class="btn big block" id="tfback">Retour</button></div></section></div>`; C.$('#tfback').onclick = () => C.go('train'); return; }
  drawTF();
}
function drawTF() {
  const v = C.$('#view'), { esc, ic } = C;
  if (TF.i >= TF.deck.length) return drawTFEnd();
  const c = TF.deck[TF.i], n = TF.deck.length;
  v.innerHTML = `<div class="tfwrap"><div class="prog" aria-hidden="true" style="--p:${TF.i / n}"><i></i></div>
    <div class="crumb"><span class="grow num">Vrai / Faux${TF.mode === 'traps' ? ' · pièges' : ''} / <b>${TF.i + 1} sur ${n}</b> · <span class="okc">${TF.ok} juste${TF.ok > 1 ? 's' : ''}</span></span><button type="button" class="quit brk" id="tfquit">Quitter <kbd>Échap</kbd></button></div>
    <div class="tfstage"><article class="tfcard" id="tfcard" tabindex="0" aria-live="polite">
      <div class="tags"><span class="tag">${esc(chName(c.it))}</span><span class="tag">${esc(c.it.exam || '')}${c.it.n ? ' · Q' + esc(c.it.n) : ''}</span></div>
      <p class="tfq">${esc(short(c.it.q, 260))}</p>
      <div class="tfp"><span class="key">${c.l}</span><span class="t">${esc(c.it.p[c.l])}</span></div>
      <p class="tfask">Cette proposition est-elle vraie ?</p>
      <div class="tfres" id="tfres" hidden></div>
      <span class="tfstamp f" aria-hidden="true">FAUX</span><span class="tfstamp v" aria-hidden="true">VRAI</span>
    </article></div>
    <div class="tfacts"><button type="button" class="btn big tfb f" id="tff">${ic('back', { size: 20 })}Faux<kbd>F</kbd></button><button type="button" class="btn big tfb v" id="tfv">Vrai<kbd>V</kbd>${ic('chev', { size: 20 })}</button></div></div>`;
  C.$('#tfquit').onclick = () => C.go('train');
  C.$('#tff').onclick = () => answerTF(false); C.$('#tfv').onclick = () => answerTF(true);
  bindDrag(C.$('#tfcard'));
}
function bindDrag(card) {
  let x0 = 0, y0 = 0, dx = 0, on = false;
  card.addEventListener('pointerdown', e => { if (TF.answered || e.target.closest('button')) return; on = true; x0 = e.clientX; y0 = e.clientY; dx = 0; card.setPointerCapture(e.pointerId); card.classList.add('drag'); });
  card.addEventListener('pointermove', e => {
    if (!on) return; dx = e.clientX - x0; const dy = e.clientY - y0;
    card.style.transform = `translate(${dx}px, ${dy * 0.2}px) rotate(${dx / 22}deg)`;
    card.style.setProperty('--v', Math.max(0, Math.min(1, dx / 120))); card.style.setProperty('--f', Math.max(0, Math.min(1, -dx / 120)));
  });
  const up = () => { if (!on) return; on = false; card.classList.remove('drag'); if (Math.abs(dx) > 110) answerTF(dx > 0, dx); else { card.style.transform = ''; card.style.setProperty('--v', 0); card.style.setProperty('--f', 0); } };
  card.addEventListener('pointerup', up); card.addEventListener('pointercancel', up);
}
async function answerTF(said, dx = 0) {
  if (TF.answered) return; TF.answered = true;
  const c = TF.deck[TF.i], ok = said === c.truth, card = C.$('#tfcard');
  const rec = { itemId: c.it.id, l: c.l, ans: said, ok, ts: Date.now() };
  try { await C.DB.put('tf', rec); if (TFS_CACHE) TFS_CACHE.push(rec); } catch (e) { console.error(e); }
  if (ok) { TF.ok++; TF.xp += 2; C.addXp(2, 'tf'); C.FX.chime('partial'); } else { TF.wrong.push(c); C.FX.buzz(20); }
  C.onTF && C.onTF(ok);
  card.classList.add(ok ? 'good' : 'bad', said ? 'saidv' : 'saidf');
  card.style.transform = dx ? `translate(${dx > 0 ? 40 : -40}px,0) rotate(${dx > 0 ? 3 : -3}deg)` : '';
  const j = c.it.just && c.it.just[c.l] && c.it.just[c.l].j;
  const res = C.$('#tfres'); res.hidden = false;
  res.innerHTML = `<b class="${ok ? 'okc' : 'koc'}">${ok ? 'Juste' : 'Raté'} : la proposition est ${c.truth ? 'VRAIE' : 'FAUSSE'}${ok ? ' · +2 XP' : ''}</b>${j ? `<span class="mut">${C.esc(j)}</span>` : ''}
    <span class="row" style="gap:10px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn" id="tfsee">Voir le QCM complet</button><button type="button" class="btn pri" id="tfnext">Continuer<kbd>↵</kbd></button></span>`;
  C.$('#tfsee').onclick = () => { clearTimeout(TF.autoT); TF.keep = true; C.reviewItem(c.it, TF.mode === 'traps' ? 'tf/traps' : 'tf'); };
  C.$('#tfnext').onclick = nextTF;
  if (ok) TF.autoT = setTimeout(nextTF, 1100);
}
function nextTF() { clearTimeout(TF.autoT); if (!TF.answered || document.body.dataset.route !== 'tf') return; TF.answered = false; TF.i++; drawTF(); }
function drawTFEnd() {
  const v = C.$('#view'), { esc } = C, n = TF.deck.length;
  v.innerHTML = `<div class="page"><h1>Vrai / Faux : bilan</h1><section class="grp"><div class="pad2 tfend"><b class="big num">${TF.ok} / ${n}</b><span class="mut num">+${TF.xp} XP</span></div>
    ${TF.wrong.length ? `<div class="tbl st">${TF.wrong.map(c => `<button type="button" class="tr spot tfw" data-id="${esc(c.it.id)}"><span><b>${c.l}.</b> ${esc(short(c.it.p[c.l], 90))}</span><span class="r">${c.truth ? 'Vraie' : 'Fausse'}</span></button>`).join('')}</div>` : '<p class="note2">Sans-faute !</p>'}</section>
    <div class="row" style="gap:12px;margin-top:18px;flex-wrap:wrap"><button type="button" class="btn pri big" id="tfagain">Encore 20 cartes</button><button type="button" class="btn big" id="tfdone">Terminer</button></div></div>`;
  v.querySelectorAll('.tfw').forEach(b => b.onclick = () => { TF.keep = 'end'; C.reviewItem(C.S.byId.get(b.dataset.id), TF.mode === 'traps' ? 'tf/traps' : 'tf'); });
  C.$('#tfagain').onclick = () => viewTF(TF.mode === 'traps' ? 'traps' : ''); C.$('#tfdone').onclick = () => C.go('train');
}
export function tfKey(e) {
  if (document.body.dataset.route !== 'tf') return false;
  const k = e.key;
  if (k === 'Escape') { C.go('train'); return true; }
  if (TF.answered) { if ((k === 'Enter' || k === ' ') && !(e.target.closest && e.target.closest('#tfsee, #tfquit'))) { e.preventDefault(); nextTF(); return true; } return false; }
  if (k === 'ArrowLeft' || k === 'f' || k === 'F') { e.preventDefault(); answerTF(false); return true; }
  if (k === 'ArrowRight' || k === 'v' || k === 'V') { e.preventDefault(); answerTF(true); return true; }
  return false;
}

/* ================= RECHERCHE ================= */
const SR = { q: '', ch: '', src: 'all', st: 'all' };
export function viewSearch() {
  const v = C.$('#view'), { S, esc, ic } = C;
  if (!S.items.length) return C.go('home');
  const srcs = [...new Set(S.items.map(i => i.src).filter(Boolean))];
  const chs = S.chapters.filter(c => S.items.some(i => chKey(i) === c.k));
  v.innerHTML = `<div class="page wide"><h1>Recherche</h1><p class="sub">Dans tous les énoncés et propositions, sans tenir compte des accents.</p>
    <label class="search big">${ic('search')}<input type="search" id="sq" placeholder="ex. épithélium, glycolyse, 22" value="${esc(SR.q)}" autocomplete="off" spellcheck="false" aria-label="Rechercher dans les QCM"></label>
    <div class="row wrap stfilters" style="margin-top:12px">${C.seg('sst', [['all', 'Tous'], ['unseen', 'Jamais vus'], ['wrong', 'Ratés']], SR.st, '', 'État')}
      <select id="sch" aria-label="Chapitre"><option value="">Tous les chapitres</option>${chs.map(c => `<option value="${esc(c.k)}" ${SR.ch === c.k ? 'selected' : ''}>Ch${c.n}, ${esc(c.name)}${c.blk && S.blocks[c.blk] ? ' (' + esc(S.blocks[c.blk]) + ')' : ''}</option>`).join('')}</select>
      ${srcs.length > 1 ? `<select id="ssrc" aria-label="Source"><option value="all">Toutes les sources</option>${srcs.map(s => `<option value="${esc(s)}" ${SR.src === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''}</div>
    <div id="sres"></div></div>`;
  const run = () => {
    const box = C.$('#sres'); if (!box) return;
    if (!SR.q.trim()) { box.innerHTML = '<p class="mut" style="margin-top:16px">Tape un ou plusieurs mots. Le dernier peut être un début de mot.</p>'; return; }
    let res = search(S.items, SR.q).map(r => r.it).filter(it => (!SR.ch || chKey(it) === SR.ch) && (SR.src === 'all' || it.src === SR.src)
      && (SR.st === 'all' || (SR.st === 'unseen' ? !S.stats.has(it.id) : (S.stats.get(it.id) || {}).last < 1)));
    const can = res.filter(C.scorable);
    box.innerHTML = `<div class="row between" style="margin:16px 0 10px;gap:12px;flex-wrap:wrap"><span class="mut num">${res.length} QCM trouvé${res.length > 1 ? 's' : ''}</span>${can.length ? `<button type="button" class="btn pri" id="sgo">${ic('train', { size: 18 })}Entraînement sur ${Math.min(can.length, 60)} QCM</button>` : ''}</div>
      <div class="slist">${res.slice(0, 150).map(it => { const st = S.stats.get(it.id); const hit = LET.filter(l => it.p && markHTML(esc(it.p[l]), SR.q).includes('<mark>'));
        return `<button type="button" class="item spot sitem" data-id="${esc(it.id)}"><div class="row between"><small>${esc(chName(it))} · ${esc(it.exam || '')} Q${esc(it.n)}</small>${st ? `<span class="badge ${st.last === 1 ? 'ok' : st.last === 0 ? 'ko' : 'wa'}">${C.fmt(st.last)}</span>` : ''}</div>
          <span class="sq">${markHTML(esc(short(it.q, 220)), SR.q)}</span>${hit.slice(0, 2).map(l => `<small class="sp"><b>${l}.</b> ${markHTML(esc(short(it.p[l], 140)), SR.q)}</small>`).join('')}</button>`; }).join('')}</div>
      ${res.length > 150 ? `<p class="mut">… et ${res.length - 150} autres : précise ta recherche.</p>` : ''}`;
    box.querySelectorAll('.sitem').forEach(b => b.onclick = () => C.reviewItem(S.byId.get(b.dataset.id), 'search'));
    const g = C.$('#sgo'); if (g) g.onclick = () => C.startSession('train', shuffle(can).slice(0, 60), 'train', `Recherche « ${SR.q.trim()} »`);
  };
  let t = 0;
  C.$('#sq').oninput = e => { SR.q = e.target.value; clearTimeout(t); t = setTimeout(run, 120); };
  C.$('#sch').onchange = e => { SR.ch = e.target.value; run(); };
  const ss = C.$('#ssrc'); if (ss) ss.onchange = e => { SR.src = e.target.value; run(); };
  C.bindSeg(C.$('#sst'), x => { SR.st = x; run(); });
  run(); setTimeout(() => { const i = C.$('#sq'); if (i) i.focus(); }, 60);
}
export const warmIndex = () => { const go = () => { try { buildIndex(C.S.items); } catch (e) { console.error(e); } }; if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500); };

/* ================= NOTES DU QCM (dans la correction) ================= */
export function notesHTML(it) {
  const n = Study.note(it.id), { esc, ic } = C;
  const all = [...new Set([...C.S.notes.values()].flatMap(x => x.tags || []))].filter(t => !(n.tags || []).includes(t)).slice(0, 6);
  return `<div class="pr mynote"><label>Mes notes</label><span class="grow">
      <span class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="chip2 ${n.tutor ? 'on' : ''}" id="ntutor" aria-pressed="${!!n.tutor}">${ic('brain', { size: 16 })}À demander au tuteur</button>
        ${(n.tags || []).map(t => `<button type="button" class="chip2 on" data-rmtag="${esc(t)}" aria-label="Retirer l'étiquette ${esc(t)}">${ic('tag', { size: 15 })}${esc(t)} ×</button>`).join('')}
        ${all.map(t => `<button type="button" class="chip2" data-addtag="${esc(t)}">+ ${esc(t)}</button>`).join('')}
        <input type="text" id="ntag" class="tagin" maxlength="24" placeholder="+ étiquette" aria-label="Ajouter une étiquette"></span>
      <textarea id="ntext" rows="2" maxlength="2000" placeholder="Une remarque, un moyen mnémotechnique…" aria-label="Note perso">${esc(n.text || '')}</textarea></span></div>`;
}
export function bindNotes(root, it, rerender) {
  const tut = root.querySelector('#ntutor'); if (!tut) return;
  tut.onclick = async () => { const n = Study.note(it.id); await Study.saveNote(it.id, { tutor: !n.tutor || null }); rerender(); };
  root.querySelectorAll('[data-rmtag]').forEach(b => b.onclick = async () => { const n = Study.note(it.id); await Study.saveNote(it.id, { tags: (n.tags || []).filter(t => t !== b.dataset.rmtag) }); rerender(); });
  root.querySelectorAll('[data-addtag]').forEach(b => b.onclick = async () => { const n = Study.note(it.id); await Study.saveNote(it.id, { tags: [...new Set([...(n.tags || []), b.dataset.addtag])] }); rerender(); });
  const ti = root.querySelector('#ntag');
  ti.onkeydown = async e => { if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); const t = ti.value.trim().toLowerCase(); if (!t) return; const n = Study.note(it.id); await Study.saveNote(it.id, { tags: [...new Set([...(n.tags || []), t])] }); rerender(); };
  const ta = root.querySelector('#ntext'); let tm = 0;
  ta.onkeydown = e => e.stopPropagation(); // les lettres tapées ne cochent pas de proposition
  ta.oninput = () => { clearTimeout(tm); tm = setTimeout(() => Study.saveNote(it.id, { text: ta.value.trim() }), 500); };
  ta.onblur = () => { clearTimeout(tm); Study.saveNote(it.id, { text: ta.value.trim() }); };
}
export const favHTML = it => `<button type="button" class="favb ${Study.note(it.id).fav ? 'on' : ''}" id="nfav" aria-pressed="${!!Study.note(it.id).fav}" aria-label="Favori" title="Favori">${C.ic('star', { size: 22 })}</button>`;
export async function toggleFav(it) { const n = Study.note(it.id); await Study.saveNote(it.id, { fav: !n.fav || null }); return !n.fav; }

/* ================= CARNET : PIÈGES ================= */
export async function renderTraps(box) {
  const { S, esc, ic } = C, list = await trapList();
  if (document.body.dataset.route !== 'errors') return;
  const groups = {};
  list.forEach(t => { const it = S.byId.get(t.id); if (!it) return; const g = chName(it); (groups[g] ||= []).push({ t, it }); });
  box.innerHTML = `<p class="mut" style="margin:0 0 14px">Les propositions ratées au moins 2 fois et pas encore réussies 3 fois de suite. Les erreurs récentes comptent plus.</p>
    ${list.length ? `<div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:6px"><button type="button" class="btn pri" id="trtf">${ic('cards', { size: 18 })}Entraîner en Vrai/Faux (${Math.min(20, list.length)})</button><button type="button" class="btn" id="trqcm">${ic('train', { size: 18 })}En QCM complets</button></div>` : '<section class="grp"><div class="pad2"><p class="mut">Aucun piège récurrent pour l\'instant. Ils apparaîtront ici quand une même proposition te piège plusieurs fois.</p></div></section>'}
    ${Object.keys(groups).sort().map(g => `<h2>${esc(g)}</h2><div>${groups[g].map(({ t, it }) => `<button type="button" class="item spot trap" data-id="${esc(it.id)}">
      <div class="row between"><span><b>${t.l}.</b> ${esc(short(it.p[t.l], 120))}</span><span class="badge ko">${t.wrong}×</span></div>
      <small>${t.cocheTort ? `cochée à tort ×${t.cocheTort}` : ''}${t.cocheTort && t.oubli ? ' · ' : ''}${t.oubli ? `oubliée ×${t.oubli}` : ''} · elle est <b>${truth(it, t.l) ? 'vraie' : 'fausse'}</b> · ${esc(short(it.q, 70))}</small></button>`).join('')}</div>`).join('')}`;
  box.querySelectorAll('.trap').forEach(b => b.onclick = () => C.reviewItem(S.byId.get(b.dataset.id), 'errors'));
  const a = box.querySelector('#trtf'); if (a) a.onclick = () => C.go('tf/traps');
  const q = box.querySelector('#trqcm'); if (q) q.onclick = () => { const ids = [...new Set(list.map(t => t.id))].map(id => S.byId.get(id)).filter(C.scorable); C.startSession('errors', shuffle(ids).slice(0, 40), 'errors', 'Pièges récurrents'); };
}

/* ================= CARNET : MES QCM ================= */
const MF = { f: 'all' };
export function renderMine(box) {
  const { S, esc, ic } = C, flagged = id => !!(C.isFlagged && C.isFlagged(id));
  let notes = [...S.notes.values()].filter(n => S.byId.has(n.id) && (n.fav || n.tutor || n.text || (n.tags && n.tags.length)));
  const have = new Set(notes.map(n => n.id)); notes = notes.concat(S.items.filter(it => flagged(it.id) && !have.has(it.id)).map(it => ({ id: it.id, ts: 0 }))); // un QCM signalé apparaît même sans note
  const tags = [...new Set(notes.flatMap(n => n.tags || []))].sort();
  const pass = n => MF.f === 'all' || (MF.f === 'fav' && n.fav) || (MF.f === 'tutor' && n.tutor) || (MF.f === 'text' && n.text) || (MF.f === 'flag' && flagged(n.id)) || (MF.f.startsWith('#') && (n.tags || []).includes(MF.f.slice(1)));
  const list = notes.filter(pass).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  box.innerHTML = `<div class="row wrap" style="gap:8px;margin-bottom:12px">${[['all', 'Tout'], ['fav', 'Favoris'], ['tutor', 'À demander au tuteur'], ['text', 'Avec une note'], ['flag', 'Signalés']].map(([k, l]) => `<button type="button" class="chip2 ${MF.f === k ? 'on' : ''}" data-f="${k}">${esc(l)}</button>`).join('')}
      ${tags.map(t => `<button type="button" class="chip2 ${MF.f === '#' + t ? 'on' : ''}" data-f="#${esc(t)}">${ic('tag', { size: 14 })}${esc(t)}</button>`).join('')}</div>
    ${list.length ? `<div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:10px"><button type="button" class="btn pri" id="mrev">Réviser ces ${list.length} QCM</button><button type="button" class="btn" id="mcsv">${ic('download', { size: 18 })}CSV</button><button type="button" class="btn" id="mprint">${ic('print', { size: 18 })}Imprimer / PDF</button></div>` : ''}
    ${list.length ? list.map(n => { const it = S.byId.get(n.id); return `<button type="button" class="item spot mine" data-id="${esc(n.id)}"><div class="row between"><span>${esc(short(it.q, 90))}</span><span class="row" style="gap:6px">${n.fav ? ic('star', { size: 18 }) : ''}${n.tutor ? ic('brain', { size: 18 }) : ''}</span></div>
      <small>${esc(chName(it))}${(n.tags || []).length ? ' · ' + n.tags.map(t => '#' + esc(t)).join(' ') : ''}${n.page ? ' · p. ' + esc(n.page) : ''}</small>${n.text ? `<small class="mnote">${esc(short(n.text, 200))}</small>` : ''}</button>`; }).join('')
      : '<section class="grp"><div class="pad2"><p class="mut">Rien ici pour l\'instant. Après une correction, mets un QCM en favori, ajoute une étiquette, une note, ou marque-le « À demander au tuteur ».</p></div></section>'}`;
  box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { MF.f = b.dataset.f; renderMine(box); });
  box.querySelectorAll('.mine').forEach(b => b.onclick = () => C.reviewItem(S.byId.get(b.dataset.id), 'errors'));
  const r = box.querySelector('#mrev'); if (r) r.onclick = () => C.startSession('errors', list.map(n => S.byId.get(n.id)).filter(C.scorable), 'errors', 'Mes QCM' + (MF.f === 'all' ? '' : MF.f === 'fav' ? ' : favoris' : MF.f === 'tutor' ? ' : à demander au tuteur' : MF.f === 'text' ? ' : avec une note' : MF.f === 'flag' ? ' : signalés' : ' : ' + MF.f));
  const csv = box.querySelector('#mcsv'); if (csv) csv.onclick = () => {
    const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
    const rows = [['id', 'examen', 'question', 'chapitre', 'favori', 'tuteur', 'etiquettes', 'page', 'note'].join(';'), ...list.map(n => { const it = S.byId.get(n.id); return [it.id, it.exam, it.n, chName(it), n.fav ? 'oui' : '', n.tutor ? 'oui' : '', (n.tags || []).join(' '), n.page || '', n.text || ''].map(q).join(';'); })];
    C.download(`qcm-mes-qcm-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + rows.join('\n'), 'text/csv;charset=utf-8');
  };
  const pr = box.querySelector('#mprint'); if (pr) pr.onclick = () => C.printList && C.printList('mine', list.map(n => n.id));
}
