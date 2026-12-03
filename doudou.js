// Doudou : un petit cœur en pixel art qui grandit avec ton niveau, porte les accessoires achetés, réagit à tes réponses.
// Il se glisse n'importe où à l'écran (position mémorisée sur l'appareil). Aucune image chargée : tout est dessiné ici.
import { pick } from './doudou-lines.js';
import { CATALOG } from './catalog.js';
let C = null, el = null, g = null, cv = null, T = 0, raf = 0, mood = 'happy', jump = 0, sayT = 0, idleT = 0;
const KEY = 'qcm-upc-doudou', W = 40;
export const STAGES = [{ lv: 1, name: 'Bébé cœur' }, { lv: 3, name: 'Petit cœur' }, { lv: 6, name: 'Cœur battant' }, { lv: 10, name: 'Cœur d\'étudiant' }, { lv: 15, name: 'Cœur interne' }, { lv: 25, name: 'Cœur doyen' }];
export const stageOf = lv => { let k = 0; STAGES.forEach((s, i) => { if (lv >= s.lv) k = i; }); return k; };
const ST = { on: true, equip: {}, pos: null };
export const state = () => ST;
function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { /* ignoré */ } }
export function init(ctx) { C = ctx; try { Object.assign(ST, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* ignoré */ } }

/* ---------- humeur (pur, testable) ---------- */
// ctx : { lastTs, now, hour, lastScore, streak }
export function moodFor({ lastTs = 0, now = Date.now(), hour = 12, lastScore = null, streak = 0 } = {}) {
  if (hour >= 23 || hour < 5) return 'sleepy';
  if (lastScore === 0) return 'sad';
  if (lastScore === 1 || streak >= 7) return 'proud';
  if (lastTs && now - lastTs > 3 * 864e5) return 'sad';
  return 'happy';
}

/* ---------- dessin ---------- */
const PAL = { body: '#FF6F8E', hi: '#FFB8C8', out: '#6E1832', cheek: '#FF9FB8', white: '#FFFFFF', dark: '#2A2230', gold: '#F2C23B', steel: '#8A93A3' };
const MASKS = {};
function mask(w, h) { const k = w + 'x' + h; if (MASKS[k]) return MASKS[k]; const m = []; for (let y = 0; y < h; y++) { m[y] = []; for (let x = 0; x < w; x++) { const u = ((x + 0.5 - w / 2) / (w / 2)) * 1.2, v = 1.26 - ((y + 0.5) / h) * 2.34; m[y][x] = (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0; } } return MASKS[k] = m; }
export function draw(g, st) {
  const size = [16, 18, 20, 22, 24, 26][st.stage || 0], hh = Math.round(size * 0.9), m = mask(size, hh);
  const bob = Math.round(Math.sin(st.t * 2)) - Math.round((st.jump || 0) * 8), x0 = Math.round((W - size) / 2), y0 = W - hh - 6 + bob, eq = st.equip || {};
  const px = (x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x0 + x, y0 + y, w, h); };
  g.clearRect(0, 0, W, W); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x0 + 2, W - 5, size - 4, 2);
  for (let y = 0; y < hh; y++) for (let x = 0; x < size; x++) if (m[y][x]) { const edge = !m[y - 1]?.[x] || !m[y + 1]?.[x] || !m[y][x - 1] || !m[y][x + 1]; px(x, y, edge ? PAL.out : (x + y < size * 0.55 ? PAL.hi : PAL.body)); }
  const cx = Math.floor(size / 2), ey = Math.round(hh * 0.4), blink = (st.t % 4) > 3.85 || st.mood === 'sleepy';
  const eye = x => blink ? px(x, ey + 1, PAL.dark, 2, 1) : (px(x, ey, PAL.dark, 2, 3), px(x, ey, PAL.white, 1, 1));
  eye(cx - 4); eye(cx + 2); px(cx - 6, ey + 3, PAL.cheek, 2, 1); px(cx + 4, ey + 3, PAL.cheek, 2, 1);
  const my = ey + 5;
  if (st.mood === 'sad') { px(cx - 1, my + 1, PAL.dark, 3, 1); px(cx - 2, my + 2, PAL.dark); px(cx + 2, my + 2, PAL.dark); }
  else if (st.mood === 'proud') { px(cx - 2, my, PAL.dark, 5, 1); px(cx - 1, my + 1, PAL.dark, 3, 1); }
  else if (st.mood === 'sleepy') px(cx - 1, my, PAL.dark, 3, 1);
  else { px(cx - 2, my, PAL.dark); px(cx + 2, my, PAL.dark); px(cx - 1, my + 1, PAL.dark, 3, 1); }
  // accessoires
  if (eq.head === 'bonnet') { px(cx - 5, 0, '#4FA3D9', 10, 3); px(cx - 4, -1, '#4FA3D9', 8, 1); }
  if (eq.head === 'couronne') { px(cx - 4, 0, PAL.gold, 8, 2); [-4, -1, 2].forEach(d => px(cx + d, -2, PAL.gold, 2, 2)); }
  if (eq.head === 'diplome') { px(cx - 6, 0, PAL.dark, 12, 1); px(cx - 3, -2, PAL.dark, 6, 2); px(cx + 5, 1, PAL.gold, 1, 3); }
  if (eq.eyes === 'lunettes') { px(cx - 5, ey - 1, PAL.dark, 4, 1); px(cx - 5, ey + 3, PAL.dark, 4, 1); px(cx + 1, ey - 1, PAL.dark, 4, 1); px(cx + 1, ey + 3, PAL.dark, 4, 1); px(cx - 1, ey, PAL.dark, 2, 1); }
  if (eq.neck === 'stetho') { px(cx - 5, hh - 5, PAL.steel, 1, 4); px(cx + 4, hh - 5, PAL.steel, 1, 4); px(cx - 5, hh - 2, PAL.steel, 10, 1); px(cx - 1, hh - 1, '#D5DAE2', 3, 2); }
  if (eq.neck === 'echarpe') { px(cx - 6, hh - 5, '#D9534F', 12, 2); px(cx + 3, hh - 3, '#D9534F', 2, 3); }
  if (eq.hand === 'cafe') { px(size - 2, hh - 5, PAL.white, 4, 4); px(size + 2, hh - 4, PAL.white, 1, 2); px(size - 1, hh - 4, '#6B3F1D', 2, 1); }
  if (eq.hand === 'fiche') { px(size - 2, hh - 6, PAL.white, 5, 6); px(size - 1, hh - 5, PAL.steel, 3, 1); px(size - 1, hh - 3, PAL.steel, 3, 1); }
}

/* ---------- affichage ---------- */
function loop(t) { raf = requestAnimationFrame(loop); if (!g || document.hidden) return; T = t / 1000; jump = Math.max(0, jump - 0.04); draw(g, { stage: stageOf(C.level().n), equip: ST.equip, mood, t: T, jump }); }
export function say(text, ms = 3200) { if (!el || !text) return; const b = el.querySelector('.say'); b.textContent = text; const right = el.offsetLeft > innerWidth - 270, left = el.offsetLeft < 130; b.style.left = right ? 'auto' : left ? '0' : '50%'; b.style.right = right ? '0' : 'auto'; b.style.transform = right || left ? 'none' : 'translateX(-50%)'; b.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => b.classList.remove('on'), ms); jump = 1; }
export function react(kind, arg) { if (!ST.on || !el) return; mood = kind === 'wrong' ? 'sad' : kind === 'perfect' ? 'proud' : mood; if (kind === 'perfect' && Math.random() > 0.35) return; say(pick(kind, arg)); resetIdle(); }
function resetIdle() { clearTimeout(idleT); idleT = setTimeout(() => { if (ST.on && el && !document.hidden && C.currentRoute() !== 'q') say(pick('idle')); resetIdle(); }, 120000); }
function place() { if (!el) return; const p = ST.pos || { x: innerWidth - 140, y: innerHeight - 220 }; el.style.left = Math.max(0, Math.min(innerWidth - 120, p.x)) + 'px'; el.style.top = Math.max(0, Math.min(innerHeight - 120, p.y)) + 'px'; }
function drag() {
  let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, on = false;
  el.addEventListener('pointerdown', e => { on = true; moved = false; sx = e.clientX; sy = e.clientY; ox = el.offsetLeft; oy = el.offsetTop; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (!on) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; el.classList.add('drag'); ST.pos = { x: ox + dx, y: oy + dy }; place(); });
  const up = () => { if (!on) return; on = false; el.classList.remove('drag'); if (moved) save(); else say(pick('tap')); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { on = false; el.classList.remove('drag'); });
}
export function mount() {
  if (!ST.on) return unmount();
  if (el) return place();
  el = document.createElement('div'); el.id = 'doudou'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Doudou, ton compagnon. Touche-le pour qu\'il te parle.');
  cv = document.createElement('canvas'); cv.width = cv.height = W; g = cv.getContext('2d'); el.append(cv); el.insertAdjacentHTML('beforeend', '<div class="say" role="status"></div>'); document.body.append(el);
  place(); drag(); addEventListener('resize', place); raf = requestAnimationFrame(loop); resetIdle();
  const h = new Date().getHours(); mood = moodFor({ hour: h, lastScore: null, streak: C.streak() });
  setTimeout(() => { const d = C.examDays(); say(h >= 23 || h < 5 ? pick('night') : d >= 0 && d <= 21 && Math.random() < 0.5 ? pick('exam', d) : pick('greet')); }, 900);
}
export function unmount() { cancelAnimationFrame(raf); clearTimeout(idleT); if (el) el.remove(); el = g = cv = null; }
export async function setOn(on) { ST.on = !!on; save(); on ? mount() : unmount(); }
export async function equip(id) { const a = CATALOG[id]; if (!a || a.kind !== 'acc') return; if (ST.equip[a.slot] === id) delete ST.equip[a.slot]; else ST.equip[a.slot] = id; save(); }
// Objets équipés qu'on ne possède plus (sauvegarde restaurée) : retirés.
export function sanitize(owns) { for (const [s, id] of Object.entries(ST.equip)) if (!owns(id)) delete ST.equip[s]; save(); }
