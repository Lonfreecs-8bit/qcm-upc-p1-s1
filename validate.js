// Validation des fichiers importés, avec erreurs lisibles.
import { LETTERS } from './scoring.js';

export function validateBase(doc) {
  const errors = [];
  if (!doc || typeof doc !== 'object') return { ok: false, errors: ['Le fichier n\'est pas un objet JSON.'], items: [] };
  if (doc.kind !== 'qcm-base') errors.push('Champ "kind" attendu : "qcm-base".');
  if (doc.schemaVersion !== 1) errors.push(`schemaVersion ${doc.schemaVersion} non pris en charge (attendu : 1).`);
  if (!Array.isArray(doc.items)) { errors.push('Champ "items" manquant.'); return { ok: false, errors, items: [] }; }
  if (doc.exam != null && (typeof doc.exam !== 'object' || Array.isArray(doc.exam) || !Object.values(doc.exam).length
    || Object.values(doc.exam).some(n => !Number.isInteger(n) || n < 1))) errors.push('Champ "exam" invalide : attendu { "bloc": nombre entier ≥ 1, … }.');
  const seen = new Set(), items = [];
  doc.items.forEach((it, i) => {
    const where = `QCM n°${i + 1}${it && it.id ? ' (' + it.id + ')' : ''}`;
    const bad = m => errors.push(`${where} : ${m}`);
    if (!it || typeof it.id !== 'string' || !it.id) return bad('identifiant manquant.');
    if (seen.has(it.id)) return bad('identifiant en double.');
    if (typeof it.q !== 'string' || !it.q) return bad('énoncé manquant.');
    if (!it.p || LETTERS.some(l => typeof it.p[l] !== 'string')) return bad('il faut 5 propositions A à E.');
    if (it.key != null && (!Array.isArray(it.key) || it.key.some(l => !LETTERS.includes(l)))) return bad('"key" doit être une liste de lettres A–E.');
    seen.add(it.id); items.push(it);
  });
  return { ok: errors.length === 0, errors, items };
}

// Corrections : liste ou JSONL de {id, bonnes_reponses_claude:[...]} (ou {id,key:[...]})
export function parseCorrections(text) {
  const out = [], errors = [];
  let rows;
  try { const j = JSON.parse(text); rows = Array.isArray(j) ? j : [j]; }
  catch { rows = text.split(/\r?\n/).filter(l => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { errors.push(`Ligne ${i + 1} illisible.`); return null; } }); }
  rows.forEach((r, i) => {
    if (!r) return;
    const key = r.bonnes_reponses_claude || r.key;
    if (!r.id || !Array.isArray(key) || key.some(l => !LETTERS.includes(l))) errors.push(`Correction n°${i + 1} invalide (id ou lettres).`);
    else out.push({ id: r.id, key, just: r.correction_claude || null });
  });
  return { ok: errors.length === 0, errors, corrections: out };
}

export function validateBackup(doc) {
  if (!doc || doc.kind !== 'qcm-backup' || doc.schemaVersion !== 1) return { ok: false, errors: ['Ce n\'est pas une sauvegarde de cette app.'] };
  if (!Array.isArray(doc.attempts)) return { ok: false, errors: ['Sauvegarde sans historique.'] };
  for (const k of ['state', 'notes', 'corrections']) if (doc[k] != null && !Array.isArray(doc[k])) return { ok: false, errors: [`Sauvegarde invalide : "${k}" doit être une liste.`] };
  if ((doc.state || []).some(s => !s || typeof s.id !== 'string') || (doc.notes || []).some(n => !n || typeof n.id !== 'string')) return { ok: false, errors: ['Sauvegarde invalide : entrée sans identifiant.'] };
  return { ok: true, errors: [] };
}
