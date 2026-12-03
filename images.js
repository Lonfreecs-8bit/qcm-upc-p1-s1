// Images des QCM : figures des énoncés et des corrections. Elles ne sont JAMAIS dans le dépôt ni dans la base JSON :
// on les importe à part (Réglages), elles sont réduites puis gardées sur l'appareil (store « imgs »).
// Un QCM déclare ses figures avec "img": "<id>" (ou "imgs": ["<id>", …]) et, facultatif, "imgIn": "q" (énoncé, par défaut) ou "c" (correction).
// Dans la base, un fichier d'image s'appelle <id>.png, <id>.jpg, <id>.jpeg ou <id>.webp (casse ignorée).
import { imgIdsOf, setImages } from './select.js';

let C = null; // contexte : DB, esc, ic, toast, $
export const init = ctx => { C = ctx; };
const HAVE = new Set(), URLS = new Map();
export const MAX_SIDE = 1600, MAX_FILE = 25 * 1024 * 1024;
export const have = () => HAVE;

// Dernière extension retirée, minuscules : « Hea-Fig.PNG » → « hea-fig ».
export const idFromName = name => String(name || '').replace(/^.*[\\/]/, '').replace(/\.(png|jpe?g|webp|gif)$/i, '').trim().toLowerCase();
const norm = s => String(s || '').trim().toLowerCase();

// Pur : rapproche des noms de fichiers des QCM de la base.
// Renvoie { matched: [{ name, id }], unmatched: [name], missing: [{ id, items }] } (missing : figures voulues par la base et toujours absentes).
export function matchFiles(names, items, already = new Set()) {
  const wanted = new Map(); // id normalisé → id d'origine
  for (const it of items) for (const id of imgIdsOf(it)) wanted.set(norm(id), id);
  const matched = [], unmatched = [], got = new Set([...already].map(norm));
  for (const name of names) { const k = idFromName(name); if (wanted.has(k)) { matched.push({ name, id: wanted.get(k) }); got.add(k); } else unmatched.push(name); }
  const missing = [...wanted].filter(([k]) => !got.has(k)).map(([, id]) => ({ id, items: items.filter(it => imgIdsOf(it).includes(id)).length }));
  return { matched, unmatched, missing };
}

async function refresh() {
  const rows = await C.DB.getAll('imgs');
  HAVE.clear(); rows.forEach(r => HAVE.add(r.id)); setImages(HAVE);
  return rows;
}
export async function load() { try { return await refresh(); } catch (e) { console.error(e); return []; } }
export async function urlOf(id) {
  if (URLS.has(id)) return URLS.get(id);
  const r = await C.DB.get('imgs', id); if (!r || !r.blob) return null;
  const u = URL.createObjectURL(r.blob); URLS.set(id, u); return u;
}
const dropUrls = () => { for (const u of URLS.values()) URL.revokeObjectURL(u); URLS.clear(); };

// Réduit une image à MAX_SIDE pixels au plus (WebP si le navigateur sait, sinon JPEG ; PNG gardé tel quel si petit).
export function shrink(file) {
  return new Promise(res => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
      if (k === 1 && file.size < 400 * 1024) return res({ blob: file, w, h });
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      cv.toBlob(b => (b && b.type === 'image/webp' ? res({ blob: b, w, h }) : cv.toBlob(j => res(j ? { blob: j, w, h } : null), 'image/jpeg', 0.88)), 'image/webp', 0.88);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); };
    img.src = url;
  });
}

// Import de plusieurs fichiers. Renvoie un bilan lisible.
export async function importFiles(files, items) {
  const list = [...files].filter(f => f && /^image\//.test(f.type || '') || /\.(png|jpe?g|webp|gif)$/i.test(f.name || ''));
  const m = matchFiles(list.map(f => f.name), items, HAVE);
  const byName = new Map(list.map(f => [f.name, f]));
  let ok = 0, bad = 0, big = 0;
  for (const { name, id } of m.matched) {
    const f = byName.get(name);
    if (f.size > MAX_FILE) { big++; continue; }
    const r = await shrink(f); if (!r) { bad++; continue; }
    await C.DB.put('imgs', { id, blob: r.blob, type: r.blob.type, w: r.w, h: r.h, ts: Date.now() }); ok++;
  }
  dropUrls(); await refresh();
  const lacking = items.filter(it => imgIdsOf(it).length && !imgIdsOf(it).every(id => HAVE.has(id))).length;
  return { ok, bad, big, unmatched: m.unmatched, lacking };
}
export async function clearAll() { await C.DB.clear('imgs'); dropUrls(); await refresh(); }
export async function stats() { const rows = await C.DB.getAll('imgs'); return { n: rows.length, bytes: rows.reduce((t, r) => t + (r.blob && r.blob.size || 0), 0) }; }

/* ---------- affichage ---------- */
// Figures d'un QCM pour une partie (« q » énoncé, « c » correction). Les images sont chargées après l'affichage (data-fig).
export function figuresHTML(it, part = 'q') {
  const ids = imgIdsOf(it), where = it.imgIn === 'c' ? 'c' : 'q';
  if (!ids.length || where !== part) return '';
  const { esc } = C;
  return `<div class="qfigs">${ids.map(id => HAVE.has(id)
    ? `<button type="button" class="qfig" data-fig="${esc(id)}" aria-label="Agrandir la figure"><span class="qfig-ph">Chargement…</span></button>`
    : `<div class="qfig miss" role="note">Figure absente : importe les images dans Réglages (« Images des QCM »). Ce QCM n'est pas noté tant qu'elle manque.</div>`).join('')}</div>`;
}
export function mountFigures(root) {
  root.querySelectorAll('.qfig[data-fig]').forEach(async b => {
    if (b.dataset.done) return; b.dataset.done = '1';
    const u = await urlOf(b.dataset.fig); if (!u || !b.isConnected) return;
    const im = new Image(); im.alt = 'Figure du QCM'; im.src = u; im.decoding = 'async'; b.textContent = ''; b.appendChild(im);
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); openViewer(u); };
  });
}

// Visionneuse plein écran : molette ou pincement pour zoomer, glisser pour déplacer, double toucher pour agrandir, Échap pour fermer.
export function openViewer(url) {
  let el = document.getElementById('figov'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'figov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Figure agrandie');
  el.innerHTML = `<img alt="Figure agrandie" src="${url}" draggable="false"><button type="button" class="figclose" aria-label="Fermer">×</button><div class="fighint">Pince ou molette pour zoomer · double toucher · Échap pour fermer</div>`;
  document.body.appendChild(el);
  const img = el.querySelector('img'); let s = 1, x = 0, y = 0; const pts = new Map(); let d0 = 0, s0 = 1;
  const apply = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${s})`; };
  const zoom = (k, cx = 0, cy = 0) => { const ns = Math.min(8, Math.max(1, s * k)); x = (x - cx) * (ns / s) + cx; y = (y - cy) * (ns / s) + cy; s = ns; if (s === 1) { x = 0; y = 0; } apply(); };
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.querySelector('.figclose').onclick = close;
  el.onclick = e => { if (e.target === el) close(); };
  el.addEventListener('wheel', e => { e.preventDefault(); const r = img.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); }, { passive: false });
  img.addEventListener('dblclick', e => { s > 1 ? zoom(1 / s) : zoom(2.5, 0, 0); });
  img.addEventListener('pointerdown', e => { img.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); s0 = s; } });
  img.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) { const target = Math.min(8, Math.max(1, s0 * d / d0)); zoom(target / s); } }
    else if (s > 1) { x += e.clientX - prev[0]; y += e.clientY - prev[1]; apply(); }
  });
  const up = e => { pts.delete(e.pointerId); d0 = 0; }; img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
  el.querySelector('.figclose').focus();
}

/* ---------- Réglages ---------- */
export async function settingsHTML(items) {
  const { esc, ic } = C, st = await stats();
  const needs = items.filter(it => imgIdsOf(it).length), lacking = needs.filter(it => !imgIdsOf(it).every(id => HAVE.has(id))).length;
  const legacy = items.filter(it => (it.flags || []).includes('image') && !imgIdsOf(it).length).length;
  const mo = (st.bytes / 1048576).toFixed(1).replace('.', ',');
  return `<section class="grp"><div class="setrow"><span class="lb">Images des QCM</span>
    <p class="desc num">${st.n} image${st.n > 1 ? 's' : ''} sur cet appareil (${mo} Mo). ${needs.length ? `${needs.length - lacking} QCM à figure notés, ${lacking} en attente d'image.` : "Aucun QCM de la base ne déclare de figure (champ « img »)."}${legacy ? ` ${legacy} QCM sur schéma n'ont pas d'identifiant d'image : ils restent exclus de la note.` : ''}</p>
    <p class="desc">Les images ne sont pas dans la sauvegarde JSON : garde le dossier d'origine. Nomme chaque fichier comme l'identifiant de l'image (ex. <code>hea-fig3.png</code>). Elles sont réduites à ${MAX_SIDE} pixels.</p>
    <div style="display:grid;gap:12px"><button type="button" class="btn block big brk" id="p-fimgs">${ic('upload')}Importer des images</button><input id="fimgs" type="file" accept="image/*" multiple hidden>
      ${st.n ? `<button type="button" class="btn ko block big brk" id="imgclr">Supprimer toutes les images</button>` : ''}</div><div id="imgrep">${lastRep}</div></div></section>`;
}
let lastRep = '';
export function bindSettings(root, items, onChange) {
  const pick = root.querySelector('#p-fimgs'), inp = root.querySelector('#fimgs'); if (!pick || !inp) return;
  pick.onclick = () => inp.click();
  inp.onchange = async () => {
    const files = [...inp.files]; inp.value = ''; if (!files.length) return;
    const rep = root.querySelector('#imgrep'); rep.innerHTML = `<p class="mut">Import de ${files.length} fichier${files.length > 1 ? 's' : ''}…</p>`;
    const r = await importFiles(files, items); const { esc } = C;
    rep.innerHTML = `<div class="alert ${r.ok ? '' : 'warn'}"><b>${r.ok} image${r.ok > 1 ? 's' : ''} importée${r.ok > 1 ? 's' : ''}</b>${r.bad ? `<br>${r.bad} illisible${r.bad > 1 ? 's' : ''}` : ''}${r.big ? `<br>${r.big} trop lourde${r.big > 1 ? 's' : ''} (plus de 25 Mo)` : ''}
      ${r.unmatched.length ? `<br>${r.unmatched.length} sans QCM correspondant : ${r.unmatched.slice(0, 5).map(esc).join(', ')}${r.unmatched.length > 5 ? '…' : ''}` : ''}<br>${r.lacking ? `${r.lacking} QCM à figure attendent encore leur image.` : 'Tous les QCM à figure ont leur image.'}</div>`;
    lastRep = rep.innerHTML; onChange && onChange();
  };
  const clr = root.querySelector('#imgclr'); let armed = false;
  if (clr) clr.onclick = async () => { if (!armed) { armed = true; clr.textContent = 'Appuie encore pour confirmer'; return; } await clearAll(); onChange && onChange(); };
}
