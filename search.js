// Recherche plein texte dans les QCM et « QCM jumeaux » (mêmes notions), calculés sur l'appareil (TF-IDF). Le cœur est pur et testé.
const STOP = new Set(('a au aux avec ce ces cet cette dans de des du elle en est et il ils la le les leur leurs lui mais me meme ne ni nos notre nous on ou par pas pour qu que qui sa se ses son sont sur ta te tes ton tu un une vos votre vous y ' +
  'aussi comme dont donc ete etre fait faut il l d s n c j m t qu suivantes suivante parmi propositions proposition exacte exactes inexacte inexactes vrai vraie vraies faux fausse fausses concernant laquelle lesquelles quelle quelles est-il sont-ils plus moins tres tout tous toute toutes son sa ses').split(/\s+/));
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const tokens = s => norm(s).split(/[^a-z0-9]+/).filter(t => t && (t.length > 1 || /\d/.test(t)) && !STOP.has(t));
const textOf = it => [it.q, ...(it.p ? Object.values(it.p) : [])].join(' ');

// Index : une seule fois par base (clé = nombre de QCM + premier et dernier identifiant).
let IDX = null;
export function buildIndex(items) {
  const key = items.length + '|' + (items[0] && items[0].id) + '|' + (items.length && items[items.length - 1].id);
  if (IDX && IDX.key === key) return IDX;
  const docs = [], df = new Map();
  for (const it of items) {
    if (!it || !it.q) continue;
    const tf = new Map(); for (const t of tokens(textOf(it))) tf.set(t, (tf.get(t) || 0) + 1);
    docs.push({ it, tf, txt: norm(textOf(it)) }); for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = docs.length || 1;
  for (const d of docs) {
    let n2 = 0; d.v = new Map();
    for (const [t, c] of d.tf) { const w = (1 + Math.log(c)) * Math.log(1 + N / df.get(t)); d.v.set(t, w); n2 += w * w; }
    const n = Math.sqrt(n2) || 1; for (const [t, w] of d.v) d.v.set(t, w / n);
  }
  IDX = { key, docs, df, N, terms: [...df.keys()] };
  return IDX;
}
// Recherche : tous les mots doivent être présents (le dernier peut être un début de mot, pour la saisie en direct).
export function search(items, query, { limit = 500 } = {}) {
  const q = tokens(query); if (!q.length) return [];
  const idx = buildIndex(items), last = q[q.length - 1], full = q.slice(0, -1);
  const lastTerms = idx.terms.filter(t => t.startsWith(last));
  const out = [];
  for (const d of idx.docs) {
    if (!full.every(t => d.v.has(t))) continue;
    const lt = lastTerms.filter(t => d.v.has(t)); if (!lt.length) continue;
    let score = full.reduce((s, t) => s + d.v.get(t), 0) + Math.max(...lt.map(t => d.v.get(t)));
    if (d.txt.includes(norm(query).trim())) score += 0.5; // l'expression exacte remonte en tête
    out.push({ it: d.it, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
// QCM jumeaux : les plus proches par le vocabulaire (cosinus), avec un bonus pour le même chapitre.
export function twins(items, it, k = 3, ok = () => true) {
  const idx = buildIndex(items), me = idx.docs.find(d => d.it.id === it.id); if (!me) return [];
  const ch = it.tut && it.tut.ch, res = [];
  for (const d of idx.docs) {
    if (d.it.id === it.id || !ok(d.it)) continue;
    let s = 0; for (const [t, w] of me.v) { const x = d.v.get(t); if (x) s += w * x; }
    if (ch && d.it.tut && d.it.tut.ch === ch) s += 0.12;
    if (s > 0.18 && norm(d.it.q) !== norm(it.q)) res.push({ it: d.it, s });
    else if (s > 0.18 && Object.values(d.it.p || {}).join() !== Object.values(it.p || {}).join()) res.push({ it: d.it, s }); // même énoncé, autres propositions
  }
  return res.sort((a, b) => b.s - a.s).slice(0, k).map(x => x.it);
}
// Surlignage des mots trouvés, insensible aux accents et aux majuscules. html : texte déjà échappé.
const CLS = { a: '[aàâä]', c: '[cç]', e: '[eéèêë]', i: '[iîï]', o: '[oôö]', u: '[uùûü]', y: '[yÿ]' };
export function markHTML(html, query) {
  const q = tokens(query); if (!q.length) return html;
  const pat = q.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('').map(c => CLS[c] || c).join('')).sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`(${pat})`, 'gi');
  return html.split(/(<[^>]+>|&[a-z#0-9]+;)/i).map(part => (part.startsWith('<') || part.startsWith('&') ? part : part.replace(re, '<mark>$1</mark>'))).join('');
}
