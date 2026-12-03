import test from 'node:test';
import assert from 'node:assert/strict';
import { FAQ, search } from '../guide.js';
import { fmt } from '../focus.js';

test('guide : entrées complètes, ids uniques, rien d\'anatomie ni de Sorbonne', () => {
  assert.ok(FAQ.length >= 15); assert.equal(new Set(FAQ.map(e => e.id)).size, FAQ.length);
  for (const e of FAQ) { assert.ok(e.q && e.a && e.k, e.id); assert.doesNotMatch(e.q + e.a, /anatomie|Sorbonne|UE5|LAS1|TutAnat|coffre|gacha/i, e.id); }
});
test('guide : le barème affiché est celui de l\'UPC', () => {
  const t = FAQ.find(e => e.id === 'scale').a; assert.match(t, /0,7/); assert.match(t, /0,1/); assert.doesNotMatch(t, /0,5|0,2/);
});
test('guide : la recherche ignore accents et majuscules, classe par pertinence', () => {
  assert.equal(search('SAUVEGARDE')[0].id, 'backup');
  assert.equal(search('pièces')[0].id, 'coins');
  assert.equal(search('dyslexie')[0].id, 'readability');
  assert.deepEqual(search('zzzzqq'), []);
  assert.equal(search('').length, FAQ.length);
});
test('focus : format du minuteur', () => { assert.equal(fmt(25 * 60000), '25:00'); assert.equal(fmt(61000), '01:01'); assert.equal(fmt(-5), '00:00'); });
