// Répliques de Doudou, écrites pour la L.AS de l'Université Paris Cité. Courtes, bienveillantes, jamais culpabilisantes.
export const LINES = {
  greet: ['Salut ! On s\'y met quand tu veux.', 'Content de te revoir.', 'Un chapitre à la fois, on avance.', 'Petite séance ? Je t\'attends.'],
  tap: ['Je suis là.', 'Un QCM, un seul, et on voit.', 'La régularité bat l\'intensité.', 'Tu as le droit de faire une pause.', 'Les erreurs d\'aujourd\'hui sont les points de demain.'],
  perfect: ['Sans-faute !', 'Propre.', 'Exactement.', 'Tu l\'avais.'],
  ok: ['Presque parfait, relis la faute.', 'Bien, il reste un détail.'],
  wrong: ['Ce n\'est pas grave, lis le corrigé.', 'On le reverra : c\'est comme ça qu\'on le retient.', 'Respire, la suivante est pour toi.'],
  level: ['Niveau supérieur !', 'Je grandis avec toi.'],
  quest: ['Quête terminée !', 'Des pièces en plus.'],
  streak: ['Ta série tient bon.', 'Encore un jour de plus.'],
  exam: n => n <= 7 ? [`J-${n} : on révise ce qui est fragile.`, `Plus que ${n} jours, on reste calme.`] : [`J-${n}, il y a de la marge. Régularité.`],
  idle: ['Je m\'ennuie un peu…', 'Un petit QCM ?', 'Tu veux qu\'on revoie tes erreurs ?'],
  night: ['Il est tard : dors, la mémoire fixe pendant le sommeil.'],
};
export const pick = (k, arg) => { const l = typeof LINES[k] === 'function' ? LINES[k](arg) : LINES[k]; return l[Math.floor(Math.random() * l.length)]; };
