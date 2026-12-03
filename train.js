// Écran « Entraîner » en trois étapes : 1. recommandé (un toucher), 2. bibliothèque de blocs et de chapitres avec recherche, 3. options en pastilles.
import { filterItems, shuffle } from './select.js';
import { recommend } from './recommend.js';
import { medal } from './icons.js';

let C = null; // contexte fourni par app.js : S, $, esc, ic, go, toast, plural, colorFor, colVar, seg, bindSeg, startSession, mastery
export const initTrain = ctx => { C = ctx; };

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const F = () => {
  const f = C.S.filters;
  if (!Array.isArray(f.blks)) f.blks = f.blk && f.blk !== 'all' ? [f.blk] : [];
  f.chs = Array.isArray(f.chs) ? f.chs.map(String) : f.ch ? [String(f.ch)] : [];
  f.src ||= 'all'; f.pick ||= f.unseen ? 'unseen' : f.weak ? 'weak' : 'all'; f.tab ||= 'blk'; f.q ||= '';
  if (f.n == null) f.n = 20;
  return f;
};
// Les chapitres choisis priment : les blocs servent alors seulement à restreindre la liste des chapitres.
const toFilter = f => ({ blk: f.chs.length ? [] : f.blks, ch: f.chs, src: f.src, unseen: f.pick === 'unseen', weak: f.pick === 'weak' });
const chName = k => { const c = C.S.chapters.find(x => x.k === k); return c ? `Ch${c.n}, ${c.name}` : `Ch${k}`; };
const blkName = b => C.S.blocks[b] || b;
function scopeText(f) {
  const { plural } = C;
  if (f.chs.length) return f.chs.length <= 2 ? f.chs.map(chName).join(' · ') : `${f.chs.length} chapitre${plural(f.chs.length, '', 's')}`;
  if (f.blks.length) return f.blks.length <= 2 ? f.blks.map(blkName).join(' · ') : `${f.blks.length} blocs`;
  return 'Tout le programme';
}

function stepper(k) {
  const steps = [['train', 'Recommandé'], ['train/pick', 'Contenu'], ['train/opts', 'Options']];
  return `<nav class="stepper" aria-label="Étapes">${steps.map(([h, l], i) => `<a href="#/${h}" class="${i === k ? 'on' : i < k ? 'done' : ''}" ${i === k ? 'aria-current="step"' : ''}><b>${i + 1}</b><span>${l}</span></a>`).join('<i></i>')}</nav>`;
}
function launch(list, f) {
  if (!list.length) return C.toast('Aucun QCM ne correspond.');
  if (f) C.S.filters.last = { blks: f.blks.slice(), chs: f.chs.slice(), src: f.src, n: f.n, pick: f.pick };
  C.startSession('train', list, 'train');
}
function startFiltered(f) {
  let list = shuffle(filterItems(C.S.items, toFilter(f), C.S.stats));
  if (f.n) list = list.slice(0, f.n);
  launch(list, f);
}

export function viewTrain(arg) {
  if (!C.S.items.length) return C.go('home');
  if (arg === 'pick') return viewPick();
  if (arg === 'opts') return viewOpts();
  return viewReco();
}

/* ---------- 1. recommandé ---------- */
const RECO_IC = { sure: 'errors', weak: 'bolt', new: 'star', express: 'exam' };
function viewReco() {
  const { S, $, esc, ic } = C, f = F();
  const recos = recommend(S.items, S.stats, S.chapters, S.blocks);
  const last = f.last;
  const lastF = last ? { ...last, blks: last.blks || [], chs: last.chs || [] } : null;
  const lastN = lastF ? filterItems(S.items, toFilter(lastF), S.stats).length : 0;
  C.$('#view').innerHTML = `<div class="page wide fit"><div class="fit-head"><h1>Entraînement</h1>${stepper(0)}</div>
    <p class="sub">Un toucher pour lancer, ou compose le tien.</p>
    <div class="fill reco-grid">${recos.map((r, i) => `<button type="button" class="reco spot brk" data-i="${i}" style="--i:${i}"><span class="reco-ic">${ic(RECO_IC[r.id] || 'train', { size: 24 })}</span>
      <span class="reco-tx"><b>${esc(r.title)}</b><small>${esc(r.why)}</small></span><span class="reco-n num">${r.list.length}<small>QCM</small></span></button>`).join('')}
      ${recos.length ? '' : '<p class="mut">Aucune recommandation pour le moment.</p>'}</div>
    <div class="trbar"><div class="grow">${lastF && lastN ? `<button type="button" class="linkbtn" id="again" style="padding-left:0">${ic('back', { size: 18 })} Comme la dernière fois : ${esc(scopeText(lastF))}${lastF.n ? ` · ${Math.min(lastF.n, lastN)} QCM` : ''}</button>` : ''}</div>
      <button type="button" class="btn big brk" id="gtf">${ic('cards', { size: 18 })}Vrai / Faux éclair</button><button type="button" class="btn big brk" id="gsr">${ic('search', { size: 18 })}Rechercher</button>
      <button type="button" class="btn pri big brk" id="go">Composer mon entraînement<kbd>↵</kbd></button></div></div>`;
  C.$('#view').querySelectorAll('.reco').forEach(b => b.onclick = () => launch(recos[+b.dataset.i].list));
  $('#go').onclick = () => C.go('train/pick');
  $('#gtf').onclick = () => C.go('tf'); $('#gsr').onclick = () => C.go('search');
  const ag = $('#again'); if (ag) ag.onclick = () => startFiltered(lastF);
}

/* ---------- 2. bibliothèque ---------- */
function libRows(f) {
  const { S } = C, m = C.mastery(), q = norm(f.q).trim();
  const match = (...txt) => !q || txt.some(t => norm(t).includes(q));
  if (f.tab === 'blk') {
    return Object.entries(S.blocks).filter(([b]) => m.blk[b]).map(([b, l]) => ({ k: b, name: l, ...m.blk[b], on: f.blks.includes(b) })).filter(r => match(r.name, r.k));
  }
  return S.chapters.filter(c => m.ch[c.k] && (!f.blks.length || f.blks.includes(m.ch[c.k].blk)))
    .map(c => ({ k: c.k, name: `Ch${c.n}, ${c.name}`, sub: blkName(m.ch[c.k].blk), ...m.ch[c.k], on: f.chs.includes(c.k) }))
    .filter(r => match(r.name, String(r.k), r.sub, blkName(m.ch[r.k].blk)))
    .sort((a, b) => bi(a.blk) - bi(b.blk) || chN(a.k) - chN(b.k));
}
const bi = b => { const i = Object.keys(C.S.blocks).indexOf(b); return i < 0 ? 1e9 : i; };
const chN = k => { const c = C.S.chapters.find(x => x.k === k); return c ? c.n : 1e9; };
function libCard(r) {
  const { esc, colorFor, colVar } = C, p = r.total ? r.seen / r.total : 0, c = r.avg == null ? 'var(--dim)' : colVar(colorFor(r.avg));
  return `<button type="button" class="lib-it spot" role="checkbox" aria-checked="${r.on}" data-k="${esc(r.k)}">
    <span class="ring" style="--p:${p};--c:${c}" title="${r.seen} vus sur ${r.total}"><span class="num">${r.avg == null ? '—' : Math.round(r.avg * 100)}</span></span>
    <span class="lib-tx"><b>${esc(r.name)}</b><small class="num">${r.total} QCM · ${Math.round(p * 100)} % vus${r.sub ? ' · ' + esc(r.sub) : ''}</small></span>
    ${medal(r.tier)}<span class="lib-ck" aria-hidden="true">${C.ic('check', { size: 18, w: 3 })}</span></button>`;
}
function viewPick() {
  const { $, esc, seg, bindSeg, plural } = C, f = F();
  C.$('#view').innerHTML = `<div class="page wide fit"><div class="fit-head"><h1>Que veux-tu travailler ?</h1>${stepper(1)}</div>
    <div class="libtools">${seg('lt', [['blk', 'Blocs'], ['ch', 'Chapitres']], f.tab, '', 'Bibliothèque')}
      <label class="search">${C.ic('search')}<input type="search" id="lq" placeholder="${f.tab === 'ch' ? 'Chercher un chapitre (ex. genou, 22)' : 'Chercher un bloc'}" value="${esc(f.q)}" autocomplete="off" spellcheck="false" aria-label="Rechercher"></label></div>
    <div id="lfil" class="libfil"></div>
    <div class="fill scroll-in"><div class="lib" id="lib" role="group" aria-label="Bibliothèque"></div></div>
    <div class="trbar"><span class="grow num" id="lsum"></span><button type="button" class="btn big" id="lclr">Tout effacer</button><button type="button" class="btn pri big brk" id="go">Continuer<kbd>↵</kbd></button></div></div>`;
  const draw = () => {
    const rows = libRows(f);
    let lastB = null; const grouped = f.tab === 'ch' && new Set(rows.map(r => r.blk)).size > 1;
    $('#lib').innerHTML = rows.map(r => { const h = grouped && r.blk !== lastB ? `<h3 class="libgrp">${esc(blkName(r.blk))}</h3>` : ''; lastB = r.blk; return h + libCard(r); }).join('') || `<p class="mut" style="padding:8px 4px">Rien ne correspond à « ${esc(f.q)} ».</p>`;
    $('#lfil').innerHTML = f.tab === 'ch' && f.blks.length ? `<span class="mut">Chapitres de : ${f.blks.map(b => `<b>${esc(blkName(b))}</b>`).join(', ')}</span> <button type="button" class="linkbtn" id="lall">Voir tous les chapitres</button>` : '';
    const la = $('#lall'); if (la) la.onclick = () => { f.blks = []; draw(); };
    const n = filterItems(C.S.items, toFilter({ ...f, pick: 'all', src: 'all' }), C.S.stats).length;
    const sel = f.chs.length ? `${f.chs.length} chapitre${plural(f.chs.length, '', 's')}` : f.blks.length ? `${f.blks.length} bloc${plural(f.blks.length, '', 's')}` : 'Tout le programme';
    $('#lsum').innerHTML = `<b>${sel}</b> · ${n} QCM`;
    $('#lclr').hidden = !f.chs.length && !f.blks.length;
  };
  $('#lib').onclick = e => {
    const b = e.target.closest('.lib-it'); if (!b) return;
    const arr = f.tab === 'blk' ? f.blks : f.chs, k = b.dataset.k, i = arr.indexOf(k);
    if (i >= 0) arr.splice(i, 1); else arr.push(k);
    if (f.tab === 'blk') { const m = C.mastery(); f.chs = f.chs.filter(c => !f.blks.length || (m.ch[c] && f.blks.includes(m.ch[c].blk))); }
    draw();
  };
  bindSeg($('#lt'), t => { f.tab = t; f.q = ''; $('#lq').value = ''; $('#lq').placeholder = t === 'ch' ? 'Chercher un chapitre (ex. genou, 22)' : 'Chercher un bloc'; draw(); });
  $('#lq').oninput = e => { f.q = e.target.value; draw(); };
  $('#lq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const first = $('#lib .lib-it'); if (first) first.click(); } };
  $('#lclr').onclick = () => { f.blks = []; f.chs = []; draw(); };
  $('#go').onclick = () => C.go('train/opts');
  draw();
}

/* ---------- 3. options ---------- */
function viewOpts() {
  const { $, esc, seg, bindSeg, plural } = C, f = F();
  C.$('#view').innerHTML = `<div class="page fit"><div class="fit-head"><h1>Derniers réglages</h1>${stepper(2)}</div>
    <div class="fill"><section class="grp"><button type="button" class="scope spot" id="scope"><span class="grow"><small>Contenu</small><b>${esc(scopeText(f))}</b></span><span class="linkbtn">Modifier</span></button>
      <div class="pad2 opts2">
        <div><label class="f">Quels QCM</label>${seg('fp', [['all', 'Tous'], ['unseen', 'Pas encore vus'], ['weak', 'Mes erreurs']], f.pick, 'full', 'Quels QCM')}</div>
        <div><label class="f">Source</label>${seg('fs', [['all', 'Tout'], ['annales', 'Annales'], ['eb', 'Examens blancs']], f.src, 'full', 'Source')}</div>
        <div><label class="f">Nombre de QCM</label>${seg('fn', [['10', '10'], ['20', '20'], ['36', '36'], ['0', 'Tous']], String(f.n), 'full', 'Nombre de QCM')}</div>
      </div></section></div>
    <div class="trbar"><span class="grow num" id="cnt"></span><button type="button" class="btn pri big brk" id="go">Commencer<kbd>↵</kbd></button></div></div>`;
  const upd = () => {
    const c = filterItems(C.S.items, toFilter(f), C.S.stats).length, k = f.n ? Math.min(f.n, c) : c;
    $('#cnt').innerHTML = c ? `<b>${k} QCM</b> sur ${c} disponible${plural(c, '', 's')}` : '<b>Aucun QCM</b> ne correspond : change un réglage.';
    $('#go').disabled = !c;
  };
  bindSeg($('#fp'), x => { f.pick = x; upd(); }); bindSeg($('#fs'), x => { f.src = x; upd(); }); bindSeg($('#fn'), x => { f.n = +x; upd(); });
  $('#scope').onclick = () => C.go('train/pick');
  $('#go').onclick = () => startFiltered(f);
  upd();
}
