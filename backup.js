// Sauvegarde complète : construction du fichier, validation, et plan d'import (fusion ou remplacement).
// Fonctions pures : elles produisent une liste d'opérations pour DB.transact, sans rien écrire elles-mêmes.
import { replayState } from './analytics.js';
import { mergeNote } from './notes.js';
import { mergeReports, validateList } from './reports.js';
import { validateBase } from './validate.js';
import { mergePurchases } from './coins.js';
import { CATALOG } from './catalog.js';

export const BACKUP_VERSION = 2;

export function buildBackup({ attempts, state, notes, settings, lastExam, sessions, pending, items, meta, tf = [], reports = [], purchases = [], questsDone = [], includeBase = true, now = Date.now() }) {
  const doc = {
    kind: 'qcm-backup', schemaVersion: BACKUP_VERSION, app: 'qcm-upc', ts: now, settings, lastExam: lastExam || null,
    attempts, state, notes, sessions, tf, reports, purchases, questsDone,
    corrections: items.filter(i => i.ksrc === 'claude').map(i => ({ id: i.id, key: i.key })),
  };
  if (pending && pending.endAt && !pending.race) doc.examSession = { ...pending, pausedAt: undefined, leftMs: Math.max(0, pending.endAt - (pending.pausedAt || now)) };
  if (includeBase) { doc.items = items; doc.meta = meta || null; }
  return doc;
}

export function validateBackup(doc) {
  if (!doc || doc.kind !== 'qcm-backup' || ![1, 2].includes(doc.schemaVersion)) return { ok: false, errors: ['Ce n\'est pas une sauvegarde de cette app.'] };
  if (!Array.isArray(doc.attempts)) return { ok: false, errors: ['Sauvegarde sans historique.'] };
  for (const k of ['state', 'notes', 'corrections', 'sessions', 'items', 'tf', 'reports', 'purchases', 'questsDone']) if (doc[k] != null && !Array.isArray(doc[k])) return { ok: false, errors: [`Sauvegarde invalide : "${k}" doit être une liste.`] };
  if (doc.attempts.some(a => !a || typeof a.itemId !== 'string' || typeof a.ts !== 'number' || typeof a.score !== 'number')) return { ok: false, errors: ['Sauvegarde invalide : une réponse est incomplète.'] };
  if ((doc.state || []).some(s => !s || typeof s.id !== 'string') || (doc.notes || []).some(n => !n || typeof n.id !== 'string')) return { ok: false, errors: ['Sauvegarde invalide : entrée sans identifiant.'] };
  if ((doc.sessions || []).some(s => !s || typeof s.id !== 'string' || !Array.isArray(s.ids) || !Array.isArray(s.ans))) return { ok: false, errors: ['Sauvegarde invalide : une session est incomplète.'] };
  return { ok: true, errors: [] };
}

// Ce que contient le fichier, pour l'aperçu avant import.
export function describeBackup(doc) {
  const att = doc.attempts.length, ts = doc.attempts.map(a => a.ts);
  return {
    attempts: att, sessions: (doc.sessions || []).length, notes: (doc.notes || []).length, items: (doc.items || []).length,
    exam: doc.examSession ? 1 : 0, first: att ? Math.min(...ts) : null, last: att ? Math.max(...ts) : null, ts: doc.ts || null, version: doc.schemaVersion,
  };
}

const akey = a => `${a.itemId}|${a.ts}`;
// Garde la version de la session qui a le plus avancé (puis la plus récente).
const better = (a, b) => ((b.status === 'done') - (a.status === 'done')) || ((b.answered || 0) - (a.answered || 0)) || ((b.updatedTs || 0) - (a.updatedTs || 0));

// local : { attempts, notes: Map, sessions: [], settings, meta, lastExam, pending, byId: Map, examDate }
// mode : 'merge' (ajoute ce qui manque, ne supprime rien) | 'replace' (remplace la progression par celle du fichier)
export function planImport(doc, local, mode, now = Date.now()) {
  const ops = [], sum = { attempts: 0, sessions: 0, notes: 0, items: 0, corrections: 0, tf: 0, reports: 0, purchases: 0, quests: 0 };
  const merge = mode === 'merge';
  const sessKey = id => 'sess:' + id;

  // 1. Base de QCM : on ajoute seulement les QCM absents (on n'écrase jamais un QCM existant).
  if (doc.items && doc.items.length) {
    const r = validateBase({ kind: 'qcm-base', schemaVersion: 1, items: doc.items });
    for (const it of r.items) if (!local.byId.has(it.id)) { ops.push({ store: 'items', put: it }); sum.items++; }
    if (doc.meta && !local.meta) ops.push({ store: 'kv', put: doc.meta, key: 'meta' });
  }

  // 2. Réponses et répétition espacée.
  let attempts;
  if (merge) {
    const seen = new Set(local.attempts.map(akey)), add = [];
    for (const a of doc.attempts) { const k = akey(a); if (!seen.has(k)) { seen.add(k); add.push(a); } }
    add.forEach(a => ops.push({ store: 'attempts', put: a })); sum.attempts = add.length;
    attempts = local.attempts.concat(add);
    ops.push({ store: 'state', clear: true }); replayState(attempts, local.examDate, local.retention).forEach(s => ops.push({ store: 'state', put: s }));
  } else {
    ops.push({ store: 'attempts', clear: true }); doc.attempts.forEach(a => ops.push({ store: 'attempts', put: a })); sum.attempts = doc.attempts.length;
    ops.push({ store: 'state', clear: true });
    (doc.state && doc.state.length && doc.state.every(s => s.s > 0) ? doc.state : replayState(doc.attempts, local.examDate, local.retention)).forEach(s => ops.push({ store: 'state', put: s }));
  }

  // 3. Notes (page, texte, favori, tuteur, étiquettes) : à la fusion, champ par champ, la plus récente gagne.
  if (merge) { for (const n of doc.notes || []) { const mine = local.notes.get(n.id), m = mergeNote(mine, n); if (!mine || JSON.stringify(m) !== JSON.stringify(mine)) { ops.push({ store: 'notes', put: m }); sum.notes++; } } }
  else { ops.push({ store: 'notes', clear: true }); (doc.notes || []).forEach(n => { ops.push({ store: 'notes', put: n }); sum.notes++; }); }

  // 3 bis. Cartes Vrai/Faux (ajout sans doublon) et signalements (fusion par identifiant, le plus récent gagne).
  const tk = t => `${t.itemId}|${t.l}|${t.ts}`, lt = new Set((local.tf || []).map(tk));
  const newTf = (doc.tf || []).filter(t => t && typeof t.itemId === 'string' && typeof t.ts === 'number' && !lt.has(tk(t)));
  if (!merge && doc.tf) { ops.push({ store: 'tf', clear: true }); doc.tf.forEach(t => ops.push({ store: 'tf', put: t })); sum.tf = doc.tf.length; }
  else newTf.forEach(t => { ops.push({ store: 'tf', put: t }); sum.tf++; });
  if (doc.reports && validateList(doc.reports)) {
    const m = mergeReports(merge ? local.reports || [] : [], doc.reports);
    if (!merge || m.length !== (local.reports || []).length || JSON.stringify(m) !== JSON.stringify(local.reports || [])) { ops.push({ store: 'kv', put: m, key: 'reports' }); sum.reports = m.length; }
  }

  // Boutique et quêtes : union sans double débit ni double gain (les pièces sont recalculées, jamais copiées).
  if (Array.isArray(doc.purchases)) {
    const m = mergePurchases(merge ? local.purchases || [] : [], doc.purchases, CATALOG);
    if (JSON.stringify(m) !== JSON.stringify(local.purchases || [])) { ops.push({ store: 'kv', put: m, key: 'purchases' }); sum.purchases = m.length; }
  }
  if (Array.isArray(doc.questsDone)) {
    const seen = new Map(); for (const q of [...(merge ? local.questsDone || [] : []), ...doc.questsDone]) if (q && typeof q.id === 'string' && !seen.has(q.id)) seen.set(q.id, { id: q.id, reward: Math.max(0, Math.min(500, +q.reward || 0)), ts: +q.ts || 0 });
    const m = [...seen.values()];
    if (JSON.stringify(m) !== JSON.stringify(local.questsDone || [])) { ops.push({ store: 'kv', put: m, key: 'questsDone' }); sum.quests = m.length; }
  }

  // 4. Historique des sessions.
  const localById = new Map(local.sessions.map(s => [s.id, s]));
  for (const s of doc.sessions || []) {
    const mine = localById.get(s.id);
    if (!merge || !mine || better(mine, s) > 0) { ops.push({ store: 'kv', put: { ...s, kind: 'session' }, key: sessKey(s.id) }); if (!mine) sum.sessions++; }
  }
  if (!merge) { const inDoc = new Set((doc.sessions || []).map(s => s.id)); local.sessions.forEach(s => { if (!inDoc.has(s.id)) ops.push({ store: 'kv', del: sessKey(s.id) }); }); }

  // 5. Divers.
  if (doc.lastExam && (!merge || !local.lastExam || doc.lastExam.ts > local.lastExam.ts)) ops.push({ store: 'kv', put: doc.lastExam, key: 'lastExam' });
  if (!merge && doc.settings) ops.push({ store: 'kv', put: doc.settings, key: 'settings' });
  const have = id => local.byId.get(id) || (doc.items || []).find(i => i.id === id);
  for (const c of doc.corrections || []) {
    const it = have(c.id); if (!it || !Array.isArray(c.key)) continue;
    if (Array.isArray(it.key) && it.ksrc !== 'claude') continue; // jamais écraser un corrigé du Tutorat
    ops.push({ store: 'items', put: { ...it, key: c.key, ksrc: 'claude' } }); sum.corrections++;
  }
  if (doc.examSession && doc.examSession.leftMs > 0 && !doc.examSession.race && !local.pending) {
    const { leftMs, ...rest } = doc.examSession;
    ops.push({ store: 'kv', put: { ...rest, endAt: now + leftMs }, key: 'examSession' }); sum.exam = 1;
  }
  return { ops, sum };
}
