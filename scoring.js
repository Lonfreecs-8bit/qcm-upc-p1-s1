// Barème UPC (L.AS) : 0 faute = 1 ; 1F = 0,7 ; 2F = 0,1 ; 3F ou + = 0.
// Une « faute » = une proposition mal cochée (cochée à tort OU non cochée à tort).
export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export function fautes(picked, key) {
  const p = new Set(picked), k = new Set(key);
  return LETTERS.filter(l => p.has(l) !== k.has(l)).length;
}
export function scoreFromFautes(f) {
  return f === 0 ? 1 : f === 1 ? 0.7 : f === 2 ? 0.1 : 0;
}
export function score(picked, key) {
  return scoreFromFautes(fautes(picked, key));
}
export const fmt = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
