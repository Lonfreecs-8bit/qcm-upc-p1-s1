// Notes perso d'un QCM : page, texte, favori, « à demander au tuteur », étiquettes. Enregistrées dans le store « notes ».
let C = null; // contexte fourni par app.js : S, DB, onNotes
export const init = ctx => { C = ctx; };

const EMPTY = n => !n.page && !n.text && !n.fav && !n.tutor && !(n.tags && n.tags.length);
export const note = id => C.S.notes.get(id) || { id };
export async function saveNote(id, patch) {
  const n = { ...note(id), ...patch, id, ts: Date.now() };
  for (const k of Object.keys(n)) if (n[k] == null || n[k] === '' || (Array.isArray(n[k]) && !n[k].length)) delete n[k];
  if (EMPTY(n)) { C.S.notes.delete(id); await C.DB.del('notes', id); return null; }
  C.S.notes.set(id, n); await C.DB.put('notes', n); C.onNotes && C.onNotes();
  return n;
}
// Fusion de deux versions d'une note (deux appareils) : la plus récente gagne, champ par champ quand c'est possible.
export function mergeNote(a, b) {
  if (!a) return b; if (!b) return a;
  const [o, n] = (a.ts || 0) >= (b.ts || 0) ? [b, a] : [a, b];
  const out = { ...o, ...n };
  if (!n.page && o.page) out.page = o.page; // une ancienne note de page (sans date) n'efface pas une page saisie ailleurs
  out.tags = [...new Set([...(o.tags || []), ...(n.tags || [])])]; if (!out.tags.length) delete out.tags;
  return out;
}
