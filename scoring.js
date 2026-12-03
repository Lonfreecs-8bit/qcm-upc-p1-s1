// Barème UPC (L.AS) : 0 faute = 1 ; 1F = 0,7 ; 2F = 0,1 ; 3F ou + = 0.
// Une « faute » = une proposition mal cochée (cochée à tort OU non cochée à tort).
export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export function fautes(picked, key) {
  const p = new Set(picked), k = new Set(key);
  return LETTERS.filter(l => p.has(l) !== k.has(l)).length;
}
// Notes par nombre de fautes (0, 1, 2, 3 ou plus). Tout module qui a besoin du barème le lit ici.
export const LEVELS = [1, 0.7, 0.1, 0];
export function scoreFromFautes(f) {
  return LEVELS[Math.min(Math.max(0, f), LEVELS.length - 1)];
}
export function score(picked, key) {
  return scoreFromFautes(fautes(picked, key));
}
export const fmt = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
