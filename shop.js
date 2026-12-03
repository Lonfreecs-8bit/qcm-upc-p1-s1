// Boutique : thèmes, accessoires de Doudou, fond personnalisé. Tout s'achète avec des pièces gagnées en travaillant.
import { THEMES, ACCESSORIES, FEATURES, SLOTS, CATALOG, paletteOf } from './catalog.js';
import { cssVars, veilFor, luminance, hexRgb } from './colors.js';
import * as BG from './bgfx.js';
import * as Wallet from './wallet.js';
import * as Doudou from './doudou.js';
let C = null, pvTimer = 0;
const SKIN_KEY = 'qcm-upc-skin';
export const init = ctx => { C = ctx; };
const REASON = { badge: 'Badge requis', coins: 'Pas assez de pièces', owned: 'Déjà acquis', unknown: 'Indisponible' };

/* ---------- application d'un thème ---------- */
const root = document.documentElement;
function clearVars() { for (const k of Object.keys(cssVars({ bg: 0, s1: 0, s2: 0, line: 0, line2: 0, tx: 0, mut: 0, dim: 0, acc: 0, on: 0 }))) root.style.removeProperty(k); }
export function paint(id) {
  clearVars(); BG.set(null);
  const t = CATALOG[id];
  if (!t || t.kind !== 'theme') { root.removeAttribute('data-skin'); return false; }
  const p = paletteOf(t), v = cssVars(p);
  for (const [k, x] of Object.entries(v)) root.style.setProperty(k, x);
  root.dataset.theme = p.mode; root.dataset.skin = id;
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = p.bg;
  BG.set(t.fx, p.acc);
  return true;
}
// Mémorise le thème actif (propre à cet appareil) avec ses variables : index.html les réapplique avant le premier affichage.
export function setSkin(id) {
  clearTimeout(pvTimer);
  try {
    if (id && CATALOG[id]) { const p = paletteOf(CATALOG[id]); localStorage.setItem(SKIN_KEY, JSON.stringify({ id, mode: p.mode, vars: cssVars(p), bg: p.bg, fx: CATALOG[id].fx || null, acc: p.acc })); }
    else localStorage.removeItem(SKIN_KEY);
  } catch (e) { /* ignoré */ }
  if (id) paint(id); else { root.removeAttribute('data-skin'); clearVars(); BG.set(null); C.applyPrefs(); }
}
export const activeSkin = () => { try { return (JSON.parse(localStorage.getItem(SKIN_KEY)) || {}).id || null; } catch (e) { return null; } };
// Au démarrage : un thème qu'on ne possède plus (retour en arrière, autre sauvegarde) est retiré.
export function restore() {
  const id = activeSkin();
  if (id && !Wallet.owns(id)) setSkin(null);
  else if (id) BG.set((CATALOG[id] || {}).fx, paletteOf(CATALOG[id]).acc);
  applyBgImage();
}
function preview(id) {
  clearTimeout(pvTimer); paint(id); const bar = C.$('#pvbar');
  let left = 15; const tick = () => { if (bar) bar.innerHTML = `Aperçu de « ${C.esc(CATALOG[id].name)} » : ${left} s <button type="button" class="btn" id="pvstop">Arrêter</button>`; const b = C.$('#pvstop'); if (b) b.onclick = stopPreview; if (left-- <= 0) return stopPreview(); pvTimer = setTimeout(tick, 1000); };
  tick();
}
function stopPreview() { clearTimeout(pvTimer); const a = activeSkin(); if (a) paint(a); else { root.removeAttribute('data-skin'); clearVars(); BG.set(null); C.applyPrefs(); } const bar = C.$('#pvbar'); if (bar) bar.innerHTML = ''; }

/* ---------- fond personnalisé (photo ou GIF) ---------- */
let bgData = null;
async function loadBg() { if (bgData === null) bgData = (await C.DB.kvGet('bgimg')) || false; return bgData; }
export async function applyBgImage() {
  const el = document.getElementById('bgimg'); const d = await loadBg();
  if (!d || !Wallet.owns('fondperso')) { if (el) el.remove(); return; }
  const e = el || Object.assign(document.createElement('div'), { id: 'bgimg' }); if (!el) document.body.prepend(e);
  e.style.backgroundImage = `url(${d.url})`; e.style.setProperty('--veil', d.veil);
}
function lumOf(img) {
  const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 24);
  const px = g.getImageData(0, 0, 24, 24).data; let s = 0; for (let i = 0; i < px.length; i += 4) s += luminance('#' + [px[i], px[i + 1], px[i + 2]].map(v => v.toString(16).padStart(2, '0')).join(''));
  return s / (px.length / 4);
}
async function importBg(file) {
  if (!file) return;
  const url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(file); });
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; }).catch(() => null);
  if (!img) return C.toast('Image illisible.');
  const gif = file.type === 'image/gif';
  if (gif && file.size > 6 * 1048576) return C.toast('GIF trop lourd (6 Mo maximum).');
  let out = url;
  if (!gif) { const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', 0.82); }
  const mode = root.dataset.theme === 'light' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  bgData = { url: out, veil: +veilFor(lumOf(img), mode).toFixed(2), gif };
  await C.DB.kvSet('bgimg', bgData); await applyBgImage(); C.toast(`Fond appliqué (voile ${Math.round(bgData.veil * 100)} % pour garder le texte lisible).`); viewShop('bg');
}

/* ---------- vue ---------- */
const coinChip = () => `<span class="coinchip" title="Pièces gagnées en travaillant"><i></i><b class="num">${Wallet.coins()}</b></span>`;
function buyBtn(id) {
  const t = CATALOG[id], r = Wallet.can(id);
  if (Wallet.owns(id)) return '';
  return `<button type="button" class="btn ${r.ok ? 'pri' : ''}" data-buy="${id}" ${r.ok ? '' : 'disabled'}>${r.ok ? `Acheter · ${t.price}` : `${t.price} · ${r.reason === 'coins' ? `il manque ${r.missing}` : REASON[r.reason]}`}</button>`;
}
function badgeName(id) { const b = C.badges().find(x => x.id === id); return b ? b.name : id; }
export function viewShop(arg) {
  const tab = ['themes', 'doudou', 'bg'].includes(arg) ? arg : 'themes', v = C.$('#view'), { esc, ic } = C;
  const act = activeSkin();
  let body = '';
  if (tab === 'themes') {
    body = `<div class="shopgrid"><div class="sitem ${act ? '' : 'on'}"><div class="sw" style="background:var(--bg)"><i style="background:var(--acc)"></i></div><b>Par défaut</b><div class="row"><button type="button" class="btn" data-use="">${act ? 'Utiliser' : 'Actif'}</button></div></div>
      ${THEMES.map(t => { const p = paletteOf(t), own = Wallet.owns(t.id); return `<div class="sitem ${act === t.id ? 'on' : ''}"><div class="sw" style="background:${p.bg}"><i style="background:${p.acc}"></i><i style="background:${p.tx}"></i><i style="background:${p.s2}"></i></div>
        <b>${esc(t.name)}</b><small class="mut">${t.mode === 'dark' ? 'Sombre' : 'Clair'}${t.fx ? ' · animé' : ''}${t.badge ? ` · badge « ${esc(badgeName(t.badge))} »` : ''}</small>
        <div class="row">${own ? `<button type="button" class="btn ${act === t.id ? '' : 'pri'}" data-use="${t.id}">${act === t.id ? 'Actif' : 'Utiliser'}</button>` : `${buyBtn(t.id)}<button type="button" class="btn" data-pv="${t.id}">Essayer 15 s</button>`}</div></div>`; }).join('')}</div>`;
  } else if (tab === 'doudou') {
    const st = Doudou.state();
    body = `<section class="grp"><div class="pad2"><div class="row between"><div><b>Doudou</b><p class="mut" style="margin:4px 0 0">Ton petit cœur grandit avec ton niveau. Touche-le pour qu'il te parle, glisse-le où tu veux.</p></div>${C.seg('dou-on', [['on', 'Affiché'], ['off', 'Masqué']], st.on ? 'on' : 'off', '', 'Doudou')}</div></div></section>
      ${SLOTS.map(([slot, label]) => `<div class="sech"><h2>${label}</h2></div><div class="shopgrid">${ACCESSORIES.filter(a => a.slot === slot).map(a => { const own = Wallet.owns(a.id), eq = st.equip[slot] === a.id; return `<div class="sitem ${eq ? 'on' : ''}"><b>${esc(a.name)}</b>${a.badge ? `<small class="mut">Badge « ${esc(badgeName(a.badge))} » requis</small>` : ''}<div class="row">${own ? `<button type="button" class="btn ${eq ? '' : 'pri'}" data-eq="${a.id}">${eq ? 'Retirer' : 'Équiper'}</button>` : buyBtn(a.id)}</div></div>`; }).join('')}</div>`).join('')}`;
  } else {
    const f = FEATURES[0], own = Wallet.owns(f.id);
    body = `<section class="grp"><div class="pad2"><b>${esc(f.name)}</b><p class="mut">${esc(f.desc)} Les GIF restent animés (6 Mo maximum). L'image reste sur cet appareil.</p>
      ${own ? `<div class="row" style="gap:12px;flex-wrap:wrap"><button type="button" class="btn pri" id="p-bgimg">${ic('upload')}Choisir une image ou un GIF</button><input id="bgimg-in" type="file" accept="image/*" hidden>${bgData ? '<button type="button" class="btn ko" id="bgclr">Retirer le fond</button>' : ''}</div>` : buyBtn(f.id)}</div></section>`;
  }
  v.innerHTML = `<div class="page wide"><div class="row between"><h1>Boutique</h1>${coinChip()}</div><div id="pvbar" class="mut"></div>
    <div class="sthead">${C.seg('shop-tab', [['themes', 'Thèmes'], ['doudou', 'Doudou'], ['bg', 'Fond']], tab, '', 'Rayon')}</div>${body}
    <p class="mut" style="margin-top:18px">Les pièces se gagnent en répondant, en finissant des quêtes, en décrochant des badges et en maîtrisant des chapitres. Pas de hasard : chaque objet a un prix affiché.</p></div>`;
  C.bindSeg(C.$('#shop-tab'), x => viewShop(x));
  v.querySelectorAll('[data-buy]').forEach(b => b.onclick = async () => { const r = await Wallet.purchase(b.dataset.buy); if (r.ok) { C.toast(`${CATALOG[b.dataset.buy].name} acheté.`); C.FX.chime('badge'); C.updateFoot(); if (b.dataset.buy === 'fondperso') applyBgImage(); } else C.toast(REASON[r.reason] || 'Impossible'); viewShop(tab); });
  v.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { setSkin(b.dataset.use || null); viewShop(tab); });
  v.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => preview(b.dataset.pv));
  v.querySelectorAll('[data-eq]').forEach(b => b.onclick = async () => { await Doudou.equip(b.dataset.eq); viewShop('doudou'); });
  const don = C.$('#dou-on'); if (don) C.bindSeg(don, async x => { await Doudou.setOn(x === 'on'); });
  const pick = C.$('#p-bgimg'), inp = C.$('#bgimg-in'); if (pick) { pick.onclick = () => inp.click(); inp.onchange = e => { const f = e.target.files[0]; e.target.value = ''; importBg(f); }; }
  const clr = C.$('#bgclr'); if (clr) clr.onclick = async () => { bgData = false; await C.DB.kvDel('bgimg'); await applyBgImage(); viewShop('bg'); };
}
