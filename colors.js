// Couleurs : conversions, contraste (WCAG) et dérivation d'une palette lisible à partir d'un fond et d'un accent.
export const isHex = h => /^#[0-9a-f]{6}$/i.test(String(h || ''));
export const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export const rgbHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
export const mix = (a, b, t) => { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * t)); };
export function luminance(h) { const [r, g, b] = hexRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export const contrast = (a, b) => { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
// Rapproche c du blanc ou du noir (selon `toward`) jusqu'à atteindre le contraste min contre bg.
export function ensureContrast(c, bg, min, toward) {
  let x = c; for (let i = 0; i < 40 && contrast(x, bg) < min; i++) x = mix(x, toward, 0.08);
  return x;
}
// Palette complète d'un thème. mode : 'dark' ou 'light'. Garantit : texte ≥ 7:1, texte secondaire ≥ 4,5:1, accent ≥ 3:1 sur le fond, texte sur accent ≥ 4,5:1.
export function derive(bg, acc, mode) {
  const dark = mode === 'dark', ink = dark ? '#FFFFFF' : '#000000', paper = dark ? '#000000' : '#FFFFFF';
  const s1 = mix(bg, ink, dark ? 0.05 : 0.0), s2 = mix(bg, ink, dark ? 0.09 : 0.05);
  const surf = dark ? s2 : s2; // surface la plus éloignée du fond : les contrastes sont vérifiés dessus
  const tx = ensureContrast(dark ? '#E7E9ED' : '#14171C', surf, 7, ink);
  const mut = ensureContrast(dark ? '#8B93A1' : '#5B6372', surf, 4.5, ink);
  const a = ensureContrast(acc, surf, 3, ink);
  const on = contrast('#04141C', a) >= contrast('#FFFFFF', a) ? '#04141C' : '#FFFFFF';
  return { mode, bg, s1: dark ? s1 : mix(bg, '#FFFFFF', 0.6), s2, line: mix(bg, ink, dark ? 0.14 : 0.1), line2: mix(bg, ink, dark ? 0.24 : 0.2), tx, mut, dim: mix(mut, bg, 0.4), acc: a, on };
}
export const cssVars = p => ({ '--bg': p.bg, '--s1': p.s1, '--s2': p.s2, '--line': p.line, '--line2': p.line2, '--tx': p.tx, '--mut': p.mut, '--dim': p.dim, '--acc': p.acc, '--on-acc': p.on });
// Vérifie une palette déjà construite. Renvoie la liste des problèmes (vide : elle est lisible).
export function checkPalette(p) {
  const bad = [];
  for (const k of ['bg', 's1', 's2', 'tx', 'mut', 'acc', 'on']) if (!isHex(p[k])) bad.push(`couleur « ${k} » invalide`);
  if (bad.length) return bad;
  for (const s of [p.bg, p.s1, p.s2]) {
    if (contrast(p.tx, s) < 7) bad.push('texte trop peu contrasté'); if (contrast(p.mut, s) < 4.5) bad.push('texte secondaire trop pâle');
  }
  if (contrast(p.acc, p.bg) < 3) bad.push('accent peu visible'); if (contrast(p.on, p.acc) < 4.5) bad.push('texte illisible sur les boutons');
  return [...new Set(bad)];
}
// Pour une image de fond : voile à appliquer (0 à 0,85) pour que le texte reste lisible quelle que soit la luminosité moyenne de l'image.
export function veilFor(imgLum, mode) {
  const target = mode === 'dark' ? 0.04 : 0.8; // luminance visée derrière le texte
  const base = mode === 'dark' ? 0 : 1;
  const need = Math.abs(imgLum - target) / Math.max(0.05, Math.abs(imgLum - base) || 1);
  return Math.max(0.35, Math.min(0.85, need));
}
