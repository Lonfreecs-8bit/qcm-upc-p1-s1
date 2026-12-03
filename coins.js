// Pièces : gagnées uniquement par le travail (XP, badges, séries, examens, maîtrise, quêtes). Aucun coffre, aucun tirage au sort.
// Le solde est recalculé à partir de l'historique : rien n'est stocké en double, rien ne se perd.
export const COINS = {
  perXp: 10,
  badge: { perfect1: 50, perfect10: 80, perfect100: 250, n100: 60, n500: 150, n1000: 300, streak3: 40, streak7: 80, streak30: 250,
    exam1: 60, exam25: 150, exam36: 300, gold1: 120, silverblk: 150, race1: 50, racewin: 120,
    tf100: 80, tf20row: 120, quests10: 80, quests50: 200, notes10: 60, fig10: 80, chperfect: 250, polyvalent: 200, comeback: 150, weekend: 150, nightowl: 100, earlybird: 100 },
  streak: [[3, 30], [7, 80], [30, 400]],
  exam: 40,
  quickRace: 10,
  tier: { bronze: 20, argent: 60, or: 140 },
};
// ctx : { xp, badges: [{ id, got }], best, sessions, m (maîtrise), quests: [{ id, reward }] }
export function coinsEarned({ xp = 0, badges = [], best = 0, sessions = [], m = { ch: {} }, quests = [] } = {}) {
  const parts = { answers: Math.floor(Math.max(0, xp) / COINS.perXp), badges: 0, streak: 0, exams: 0, mastery: 0, quests: 0 };
  const seen = new Set();
  for (const q of quests) if (q && q.id && !seen.has(q.id)) { seen.add(q.id); parts.quests += Math.max(0, Math.min(500, +q.reward || 0)); }
  for (const b of badges) if (b.got) parts.badges += COINS.badge[b.id] || 0;
  for (const [d, c] of COINS.streak) if (best >= d) parts.streak += c;
  for (const s of sessions) {
    if (s.mode !== 'exam' || s.status !== 'done' || !s.max) continue;
    // examen complet = 30 QCM ou plus ; en dessous, c'est une course rapide
    if (s.max >= 30) parts.exams += COINS.exam + Math.max(0, Math.round(((s.score || 0) / s.max) * 36) - 18);
    else parts.exams += COINS.quickRace;
  }
  for (const c of Object.values(m.ch || {})) parts.mastery += COINS.tier[c.tier] || 0;
  return { total: parts.answers + parts.badges + parts.streak + parts.exams + parts.mastery + parts.quests, parts };
}
export const spent = purchases => (purchases || []).reduce((t, p) => t + (p.price || 0), 0);
export const balance = (earned, purchases) => Math.max(0, earned - spent(purchases));
export const owns = (id, purchases, catalog) => !!(catalog && catalog[id] && catalog[id].price === 0) || (purchases || []).some(p => p.id === id);
// reason : 'owned' | 'unknown' | 'badge' | 'coins'
export function canBuy(id, { purchases = [], earned = 0, badges = [], catalog = {} } = {}) {
  const t = catalog[id];
  if (!t) return { ok: false, reason: 'unknown' };
  if (owns(id, purchases, catalog)) return { ok: false, reason: 'owned' };
  if (t.badge && !badges.some(b => b.id === t.badge && b.got)) return { ok: false, reason: 'badge' };
  const bal = balance(earned, purchases);
  if (bal < t.price) return { ok: false, reason: 'coins', missing: t.price - bal };
  return { ok: true };
}
// Le prix est figé à l'achat.
export const buy = (id, purchases, catalog, now = Date.now()) => [...(purchases || []), { id, price: catalog[id].price, ts: now }];
// Fusion de deux appareils : union par objet, sans double débit (on garde l'achat le plus ancien).
export function mergePurchases(a = [], b = [], catalog = {}) {
  const m = new Map();
  for (const p of [...a, ...b]) {
    if (!p || typeof p.id !== 'string' || !catalog[p.id]) continue;
    const o = m.get(p.id); if (!o || (p.ts || 0) < (o.ts || 0)) m.set(p.id, { id: p.id, price: Math.max(0, +p.price || 0), ts: +p.ts || 0 });
  }
  return [...m.values()].sort((x, y) => x.ts - y.ts);
}
