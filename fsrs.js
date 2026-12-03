// Répétition espacée FSRS (Free Spaced Repetition Scheduler, algorithme ouvert, version 5, paramètres par défaut).
// Chaque QCM a une stabilité S (en jours : durée au bout de laquelle la probabilité de s'en souvenir tombe à 90 %)
// et une difficulté D (1 à 10). La date de révision vise la « rétention » choisie (90 % par défaut).
export const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81, DAY = 864e5;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Barème UPC → note FSRS : 1 = à revoir, 2 = difficile, 3 = bien, 4 = facile.
// Un sans-faute « sûr de moi » est facile ; un sans-faute hésitant est bien ; une faute (0,7) est difficile ; deux fautes ou plus (0,1 ; 0) est à revoir.
export const grade = (sc, conf) => (sc === 1 ? (conf === 'sure' ? 4 : 3) : sc >= 0.7 ? 2 : 1);

// Probabilité de se souvenir après t jours avec une stabilité S.
export const retrievability = (t, S) => (S > 0 ? Math.pow(1 + FACTOR * Math.max(0, t) / S, DECAY) : 0);
// Intervalle (en jours) pour que la probabilité de se souvenir retombe à r.
export const intervalFor = (S, r = 0.9) => (S / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);

const d0 = G => clamp(W[4] - Math.exp(W[5] * (G - 1)) + 1, 1, 10);
const s0 = G => Math.max(0.1, W[G - 1]);
function nextD(D, G) {
  const dp = D + (-W[6] * (G - 3)) * (10 - D) / 9; // amortissement : plus D est haut, moins il monte
  return clamp(W[7] * d0(4) + (1 - W[7]) * dp, 1, 10); // retour lent vers la difficulté moyenne
}
function recallS(D, S, R, G) {
  const hard = G === 2 ? W[15] : 1, easy = G === 4 ? W[16] : 1;
  return S * (Math.exp(W[8]) * (11 - D) * Math.pow(S, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * hard * easy + 1);
}
function forgetS(D, S, R) {
  return Math.min(S, W[11] * Math.pow(D, -W[12]) * (Math.pow(S + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R)));
}
const shortS = (S, G) => S * Math.exp(W[17] * (G - 3 + W[18]));

// prev : { s, d, lastTs, reps, lapses } ou undefined (première réponse). Renvoie le nouvel état de mémoire.
export function review(prev, G, now) {
  if (!prev || !(prev.s > 0) || !prev.lastTs) return { s: s0(G), d: d0(G), reps: 1, lapses: G === 1 ? 1 : 0, lastTs: now };
  const t = (now - prev.lastTs) / DAY, R = retrievability(t, prev.s), D = prev.d || d0(3);
  let s;
  if (t < 1) s = shortS(prev.s, G);                 // même journée : petit ajustement seulement
  else s = G === 1 ? forgetS(D, prev.s, R) : recallS(D, prev.s, R, G);
  return { s: clamp(s, 0.1, 36500), d: nextD(D, G), reps: (prev.reps || 0) + 1, lapses: (prev.lapses || 0) + (G === 1 ? 1 : 0), lastTs: now };
}
// Boîte « à l'ancienne » (0 à 5) déduite de la stabilité, pour les graphiques.
export const boxOf = S => (S < 2 ? 0 : S < 4 ? 1 : S < 8 ? 2 : S < 16 ? 3 : S < 32 ? 4 : 5);
