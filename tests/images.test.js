import test from 'node:test';
import assert from 'node:assert/strict';
import { scorable, setImages, imgIdsOf, needsFigure } from '../select.js';
import { matchFiles, idFromName } from '../images.js';

const qcm = (id, extra = {}) => ({ id, key: ['A'], blk: 'hea', ...extra });

test('QCM à figure : noté seulement quand toutes ses images sont présentes', () => {
  const a = qcm('a', { flags: ['image'], img: 'fig-a' }), b = qcm('b', { flags: ['image'], imgs: ['f1', 'f2'] }), c = qcm('c', { flags: ['image'] }), d = qcm('d');
  setImages(new Set());
  assert.equal(scorable(a), false); assert.equal(scorable(b), false); assert.equal(scorable(d), true);
  setImages(new Set(['fig-a', 'f1']));
  assert.equal(scorable(a), true); assert.equal(scorable(b), false, 'une figure sur deux ne suffit pas');
  setImages(new Set(['fig-a', 'f1', 'f2']));
  assert.equal(scorable(b), true);
  assert.equal(scorable(c), false, 'schéma sans identifiant d\'image : reste exclu');
  setImages(new Set());
  assert.equal(scorable(a), false, 'retirer l\'image sort le QCM de la note');
});

test('QCM sans corrigé : jamais noté, même avec son image', () => {
  setImages(new Set(['x']));
  assert.equal(scorable({ id: 'z', key: null, img: 'x' }), false);
  setImages(new Set());
});

test('figure déclarée sans drapeau image : elle compte quand même', () => {
  const it = qcm('e', { img: 'e-fig' });
  assert.equal(needsFigure(it), true); assert.deepEqual(imgIdsOf(it), ['e-fig']);
  setImages(new Set()); assert.equal(scorable(it), false); setImages(new Set(['e-fig'])); assert.equal(scorable(it), true); setImages(new Set());
});

test('import : rapprochement des noms de fichiers (casse, extension, dossier)', () => {
  assert.equal(idFromName('Dossier/HEA-Fig3.PNG'), 'hea-fig3'); assert.equal(idFromName('a.b.jpeg'), 'a.b');
  const items = [qcm('a', { img: 'hea-fig3' }), qcm('b', { imgs: ['bio-1', 'bio-2'] }), qcm('c', { img: 'hea-fig3' })];
  const r = matchFiles(['HEA-fig3.png', 'bio-1.jpg', 'intrus.png'], items);
  assert.deepEqual(r.matched.map(x => x.id), ['hea-fig3', 'bio-1']); assert.deepEqual(r.unmatched, ['intrus.png']);
  assert.deepEqual(r.missing, [{ id: 'bio-2', items: 1 }]);
  assert.equal(matchFiles(['bio-2.png'], items, new Set(['hea-fig3', 'bio-1'])).missing.length, 0);
});
