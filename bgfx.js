// Fonds animés (étoiles, neige, pétales, aurore) dessinés sur un canvas léger derrière l'app.
// Respecte « réduire les animations », se met en pause quand la page est cachée, jamais plus de 30 images/s.
let cv = null, g = null, raf = 0, kind = null, parts = [], last = 0, W = 0, H = 0, col = '#fff';
const rnd = (a, b) => a + Math.random() * (b - a);
const reduced = () => document.documentElement.dataset.motion === 'reduced' || (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
export const KINDS = ['stars', 'snow', 'petals', 'aurora'];
function size() { if (!cv) return; const d = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }
function seed() {
  const n = kind === 'aurora' ? 4 : Math.round(Math.min(90, (W * H) / 16000));
  parts = Array.from({ length: n }, (_, i) => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(0.6, kind === 'stars' ? 1.8 : 3.2), v: rnd(0.2, 1), p: rnd(0, 6.28), i }));
}
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (t - last < 33) return; last = t; const s = t / 1000;
  g.clearRect(0, 0, W, H); g.fillStyle = col; g.strokeStyle = col;
  if (kind === 'aurora') {
    for (const p of parts) { const gr = g.createLinearGradient(0, H * 0.1, 0, H * 0.7); gr.addColorStop(0, 'transparent'); gr.addColorStop(0.5, col); gr.addColorStop(1, 'transparent'); g.globalAlpha = 0.10; g.fillStyle = gr; g.beginPath();
      for (let x = 0; x <= W; x += 40) { const y = H * (0.25 + 0.05 * p.i) + Math.sin(x / 220 + s * 0.3 * p.v + p.p) * 40; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineTo(W, H * 0.8); g.lineTo(0, H * 0.8); g.closePath(); g.fill(); }
  } else for (const p of parts) {
    if (kind === 'stars') { g.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(s * p.v + p.p)); g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.28); g.fill(); }
    else { p.y += p.v * 0.7; p.x += Math.sin(s * p.v + p.p) * 0.4 + (kind === 'petals' ? 0.35 : 0); if (p.y > H + 8) { p.y = -8; p.x = rnd(0, W); } if (p.x > W + 8) p.x = -8;
      g.globalAlpha = 0.45; g.beginPath(); if (kind === 'petals') g.ellipse(p.x, p.y, p.r * 1.6, p.r * 0.9, s * p.v + p.p, 0, 6.28); else g.arc(p.x, p.y, p.r, 0, 6.28); g.fill(); }
  }
  g.globalAlpha = 1;
}
function stop() { cancelAnimationFrame(raf); raf = 0; }
export function set(k, color) {
  stop(); kind = KINDS.includes(k) ? k : null; col = color || '#fff';
  if (!kind || reduced()) { if (cv) cv.remove(); cv = g = null; return; }
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'bgfx'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv); g = cv.getContext('2d'); addEventListener('resize', () => { size(); seed(); }); }
  size(); seed(); raf = requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (cv && kind && !raf) raf = requestAnimationFrame(frame); });
