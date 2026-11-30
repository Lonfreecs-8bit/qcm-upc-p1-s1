// Mode en ligne : identité de l'appareil, appels au serveur, synchronisation hors-ligne des réponses, état de la course.
// Principe : IndexedDB reste la source de vérité. Le serveur ne reçoit que des événements « réponse » (id du QCM, note, chapitre),
// jamais le texte des QCM. Sans connexion, rien ne change : les réponses attendent et partent dès que le réseau revient.
import * as DB from './db.js';
import { CLOUD } from './config.js';

export const enabled = () => !!(CLOUD && CLOUD.url && CLOUD.key);

export class CloudError extends Error {
  constructor(code, status = 0, offline = false) { super(code); this.code = code; this.status = status; this.offline = offline; }
}

let ident = null;            // { token, member, pseudo, code, name, share } une fois dans un groupe
let lookup = () => null;     // id de QCM -> { blk, ch }
let offset = 0, bestRtt = Infinity, bestAt = 0;
const ST = { online: true, syncing: false, lastSync: 0, lastError: null, pending: 0, authLost: false };
const subs = new Set();
export const status = () => ({ ...ST, joined: !!ident });
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => subs.forEach(f => { try { f(status()); } catch (e) { /* un abonné défaillant ne doit pas bloquer les autres */ } });

export const me = () => ident;
export const serverNow = () => Date.now() + offset;
export const clockOffset = () => offset;

/* ---------- appels au serveur ---------- */
export async function rpc(fn, args = {}, timeout = 8000) {
  if (!enabled()) throw new CloudError('not_configured');
  const headers = { 'Content-Type': 'application/json', apikey: CLOUD.key };
  if (/^eyJ/.test(CLOUD.key)) headers.Authorization = 'Bearer ' + CLOUD.key; // anciennes clés « anon » (JWT) ; les clés « publishable » n'en ont pas besoin
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
  const sent = Date.now(), t0 = performance.now();
  let res;
  try {
    res = await fetch(`${CLOUD.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: ctl.signal });
  } catch (e) {
    if (ST.online) { ST.online = false; emit(); }
    throw new CloudError('offline', 0, true);
  } finally { clearTimeout(tm); }
  const rtt = performance.now() - t0;
  let body = null; try { body = await res.json(); } catch (e) { /* corps vide ou illisible */ }
  if (!res.ok) {
    const code = (body && (body.message || body.code)) || 'http_' + res.status;
    const down = res.status >= 500;
    if (down && ST.online) { ST.online = false; emit(); }
    if (code === 'auth') { ST.authLost = true; emit(); }
    throw new CloudError(code, res.status, down);
  }
  if (!ST.online) { ST.online = true; emit(); }
  if (body && typeof body.now === 'number') noteServerTime(body.now, sent, rtt);
  return body;
}
// Décalage entre l'horloge du serveur et celle de l'appareil : on garde la mesure au plus petit temps d'aller-retour.
function noteServerTime(serverMs, sent, rtt) {
  if (rtt <= bestRtt || Date.now() - bestAt > 60000) { offset = Math.round(serverMs - (sent + rtt / 2)); bestRtt = rtt; bestAt = Date.now(); }
}
export function call(fn, args = {}, timeout) {
  if (!ident) return Promise.reject(new CloudError('no_group'));
  return rpc(fn, { p_token: ident.token, ...args }, timeout);
}

/* ---------- identité ---------- */
const genToken = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
export const normToken = t => String(t || '').toLowerCase().replace(/[^0-9a-f]/g, '');
export const showToken = t => (t || '').replace(/(.{4})/g, '$1 ').trim();
export const deviceToken = async () => { let t = await DB.kvGet('cloudToken'); if (!t) { t = genToken(); await DB.kvSet('cloudToken', t); } return t; };

export async function init(lookupFn) {
  lookup = lookupFn || lookup;
  ident = (await DB.kvGet('cloud')) || null;
  ST.lastSync = (await DB.kvGet('lastSync')) || 0;
  if (ident) ST.pending = await countPending();
}
async function setIdent(r, token) {
  ident = { token, member: r.member, pseudo: r.pseudo, code: r.code, name: r.name, share: r.share };
  ST.authLost = false;
  await DB.kvSet('cloud', ident); await DB.kvSet('cloudToken', token); await DB.kvSet('cloudPseudo', r.pseudo);
  await DB.kvSet('syncCursor', 0); await DB.kvDel('groupCache');
  ST.pending = await countPending(); emit();
  return ident;
}
export async function createGroup(name, pseudo) {
  const token = await deviceToken();
  return setIdent(await rpc('qcm_create_group', { p_name: name, p_pseudo: pseudo, p_token: token }), token);
}
// tokenOpt : clé d'un autre appareil de la même personne (pour fusionner les deux appareils sous un seul membre).
export async function joinGroup(code, pseudo, tokenOpt) {
  const token = normToken(tokenOpt) || await deviceToken();
  if (token.length < 16) throw new CloudError('auth');
  return setIdent(await rpc('qcm_join_group', { p_code: code, p_pseudo: pseudo, p_token: token }), token);
}
async function forget() {
  ident = null; ST.pending = 0; ST.authLost = false;
  for (const k of ['cloud', 'groupCache', 'syncCursor', 'racePending', 'pendingClear']) await DB.kvDel(k);
  emit();
}
export async function leaveGroup() { await call('qcm_leave_group'); await forget(); }
export const forgetLocal = forget; // quitter sans le serveur (groupe supprimé, appareil expulsé)
export async function setProfile({ pseudo = null, share = null }) {
  await call('qcm_set_profile', { p_pseudo: pseudo, p_share: share });
  if (pseudo) ident.pseudo = pseudo.trim(); if (share) ident.share = share;
  await DB.kvSet('cloud', ident); if (pseudo) await DB.kvSet('cloudPseudo', ident.pseudo); emit();
}

/* ---------- synchronisation des réponses ---------- */
const toEvent = a => { const m = lookup(a.itemId) || {}; return { i: a.itemId, b: m.blk || null, c: m.ch || 0, s: a.score, f: a.fautes || 0, m: a.mode || 'train', t: a.ts }; };
async function countPending() {
  const cur = (await DB.kvGet('syncCursor')) || 0;
  return (await DB.getAll('attempts')).filter(a => a.ts > cur).length;
}
let timer = 0;
export function scheduleSync(delay = 3000) { if (!ident) return; clearTimeout(timer); timer = setTimeout(() => { sync(); }, delay); }
export function noteAnswer() { if (!ident) return; ST.pending++; emit(); scheduleSync(); }

export async function sync() {
  if (!enabled() || !ident || ST.syncing) return false;
  ST.syncing = true; emit();
  try {
    if (await DB.kvGet('pendingClear')) { await call('qcm_clear_events'); await DB.kvDel('pendingClear'); await DB.kvSet('syncCursor', 0); }
    let cursor = (await DB.kvGet('syncCursor')) || 0;
    const todo = (await DB.getAll('attempts')).filter(a => a.ts >= cursor).sort((a, b) => a.ts - b.ts);
    for (let i = 0; i < todo.length; i += 400) {
      const chunk = todo.slice(i, i + 400);
      await call('qcm_push_events', { p_events: chunk.map(toEvent) }, 20000);
      cursor = chunk[chunk.length - 1].ts; await DB.kvSet('syncCursor', cursor); // l'envoi est idempotent : rejouer la dernière ligne est sans risque
    }
    await flushRace();
    ST.lastSync = Date.now(); ST.lastError = null; await DB.kvSet('lastSync', ST.lastSync);
    ST.pending = await countPending();
    return true;
  } catch (e) { ST.lastError = e.code || 'erreur'; return false; }
  finally { ST.syncing = false; emit(); }
}
// À appeler quand l'historique local change autrement qu'en répondant (import de sauvegarde) : on renverra tout (sans doublons côté serveur).
export async function resetCursor() { await DB.kvSet('syncCursor', 0); ST.pending = await countPending(); emit(); scheduleSync(500); }
// Effacement de la progression locale : on efface aussi les réponses du membre côté serveur (réessayé plus tard si hors-ligne).
export async function afterLocalReset() {
  if (!ident) return;
  await DB.kvSet('syncCursor', 0); ST.pending = 0;
  try { await call('qcm_clear_events'); } catch (e) { await DB.kvSet('pendingClear', true); }
  emit();
}

/* ---------- statistiques du groupe (avec copie locale pour consultation hors-ligne) ---------- */
export async function fetchStats() {
  const gs = await call('qcm_group_stats', { p_tz: -new Date().getTimezoneOffset() }, 12000);
  try { await DB.kvSet('groupCache', { at: Date.now(), data: gs }); } catch (e) { /* cache facultatif */ }
  return gs;
}
export const cachedStats = async () => (await DB.kvGet('groupCache')) || null;

/* ---------- course ---------- */
let prog = { timer: 0, race: null, answered: 0 };
export function raceProgress(race, answered) {
  if (!ident) return;
  prog.race = race; prog.answered = answered;
  if (prog.timer) return;
  prog.timer = setTimeout(async () => { prog.timer = 0; try { await call('qcm_race_progress', { p_race: prog.race, p_answered: prog.answered }, 6000); } catch (e) { /* hors-ligne : la note finale suffira */ } }, 2500);
}
// La note finale est d'abord mise de côté localement, puis envoyée : si la connexion tombe, elle partira à la reconnexion.
export async function raceFinish(p) {
  if (!ident) return null;
  clearTimeout(prog.timer); prog.timer = 0;
  await DB.kvSet('racePending', p);
  return flushRace();
}
let flushing = null;
export function flushRace() { return flushing || (flushing = doFlushRace().finally(() => { flushing = null; })); } // un seul envoi à la fois
async function doFlushRace() {
  const p = await DB.kvGet('racePending'); if (!p || !ident) return null;
  try {
    const r = await call('qcm_race_finish', { p_race: p.race, p_score: p.score, p_answered: p.answered, p_elapsed_ms: p.elapsed }, 10000);
    await DB.kvDel('racePending'); return r;
  } catch (e) {
    if (e.status >= 400 && e.status < 500) await DB.kvDel('racePending'); // refus définitif du serveur (course fermée, inconnue, appareil exclu…) : inutile de réessayer
    // hors-ligne ou serveur indisponible : on garde la note et on réessaiera
    return null;
  }
}
