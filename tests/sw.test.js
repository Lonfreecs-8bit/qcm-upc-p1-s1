import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// Tout module importé (directement ou non) par app.js doit être dans le cache hors-ligne de sw.js, sinon l'app casse sans réseau.
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const listed = new Set([...sw.matchAll(/'([^']+\.(?:js|css|json|png|woff2|html))'/g)].map(m => m[1]));
function deps(file, seen = new Set()) {
  if (seen.has(file)) return seen; seen.add(file);
  const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*'\.\/([^']+\.js)'/g)) deps(m[1], seen);
  return seen;
}
test('sw.js : tous les modules de l\'app sont mis en cache', () => {
  const all = [...deps('app.js')];
  const missing = all.filter(f => !listed.has(f));
  assert.deepEqual(missing, []);
});
test('sw.js : chaque fichier listé existe', () => {
  for (const f of listed) if (f !== './') assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
});
