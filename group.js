// Écran « Groupe » : classement, progression par chapitre, course d'examen blanc. Tout le réseau passe par cloud.js.
// Hors-ligne, l'écran affiche la dernière copie reçue ; rien ici n'est nécessaire pour utiliser le reste de l'app.
import * as Cloud from './cloud.js';
import * as DB from './db.js';
import { streak } from './stats.js';
import { flame } from './icons.js';

let C = null; // contexte fourni par app.js : S, $, esc, ic, toast, go, fmt, plural, colorFor, colVar, scorable, examTotal, examMin, pickRaceIds, startRace
export const initGroup = ctx => { C = ctx; };

const G = { gen: 0, timers: [], cd: 0, vis: null, unsub: null, stats: null, statsAt: 0, race: null, tab: 'ch', period: 'today', sel: null, launched: null, sawCd: null, stale: false };

export function stopGroup() {
  G.gen++;
  G.timers.forEach(t => { clearInterval(t); clearTimeout(t); }); G.timers = [];
  clearInterval(G.cd); G.cd = 0;
  if (G.unsub) { G.unsub(); G.unsub = null; }
  if (G.vis) { document.removeEventListener('visibilitychange', G.vis); G.vis = null; }
}

const ERR = {
  offline: 'Pas de connexion. Réessaie quand tu es en ligne.', not_configured: "Le mode en ligne n'est pas configuré.",
  auth: "Cet appareil n'est plus reconnu par le groupe. Rejoins-le à nouveau.", group_not_found: 'Code de groupe inconnu.',
  pseudo_taken: 'Ce pseudo est déjà pris dans ce groupe.', bad_pseudo: 'Pseudo : 1 à 24 caractères.', bad_name: 'Nom du groupe : 1 à 40 caractères.',
  token_in_use: "Cette clé est déjà utilisée dans un autre groupe : quitte-le d'abord.", group_full: 'Le groupe est complet (40 membres).',
  race_active: 'Une course est déjà en cours dans le groupe.', race_closed: "Cette course n'accepte plus de joueurs.", race_not_found: 'Course introuvable.',
  not_host: "Seul l'organisateur peut faire ça.", no_group: "Tu n'es dans aucun groupe.", no_base: "Importe d'abord ta base de QCM.",
};
const errMsg = e => ERR[e && e.code] || `Erreur du serveur (${(e && e.code) || 'inconnue'}).`;
const ago = t => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 45) return "à l'instant"; if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`; return `il y a ${Math.round(s / 86400)} j`;
};
const pct = a => (a == null ? '—' : Math.round(a * 100) + ' %');
const mmss = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const shortName = s => (s.length > 9 ? s.slice(0, 8) + '…' : s);
const copy = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } };
const every = (ms, fn) => { const t = setInterval(fn, ms); G.timers.push(t); return t; };
const withBusy = async (btn, fn) => { if (btn) btn.disabled = true; try { return await fn(); } finally { if (btn && btn.isConnected) btn.disabled = false; } };

/* ====================================================================== */
/*  Entrée : écran Groupe                                                  */
/* ====================================================================== */
export function viewGroup(arg) {
  stopGroup();
  const v = C.$('#view'), { esc } = C;
  if (!Cloud.enabled()) {
    v.innerHTML = `<div class="page"><h1>Groupe</h1><section class="grp"><div class="pad2"><h3>Mode en ligne non configuré</h3>
      <p class="mut">L'app fonctionne très bien sans : tout reste sur cet appareil. Pour comparer ta progression avec tes collègues et lancer des courses d'examen blanc, il faut relier l'app à un petit serveur gratuit (Supabase).</p>
      <p class="mut">Les étapes sont dans le README, section « Mode en ligne » : exécuter <b>supabase/schema.sql</b>, puis renseigner l'adresse et la clé publique dans <b>config.js</b>.</p></div></section></div>`;
    return;
  }
  if (!Cloud.me()) return renderJoin(arg);
  renderShell();
}

/* ---------- rejoindre / créer ---------- */
function renderJoin(arg) {
  const v = C.$('#view'), { esc, ic } = C;
  const pre = /^[A-Za-z0-9]{6}$/.test(arg || '') ? arg.toUpperCase() : '';
  v.innerHTML = `<div class="page"><h1>Groupe</h1><p class="sub">Compare ta progression avec tes collègues, chapitre par chapitre, et lance des courses d'examen blanc.</p>
    <div class="alert" id="g-off" ${navigator.onLine ? 'hidden' : ''}>Tu es hors-ligne : créer ou rejoindre un groupe demande une connexion. Tout le reste de l'app fonctionne normalement.</div>
    <section class="grp"><div class="ghead"><span>Rejoindre un groupe</span></div><div class="pad2">
      <label class="f" for="jc">Code du groupe</label><input id="jc" type="text" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ex. K7F2QX" value="${esc(pre)}">
      <label class="f" for="jp">Ton pseudo</label><input id="jp" type="text" maxlength="24" autocomplete="off" placeholder="Visible par le groupe">
      <details style="margin:14px 0 0"><summary class="mut" style="cursor:pointer">J'ai déjà rejoint depuis un autre appareil</summary>
        <p class="mut" style="margin:10px 0">Colle ici la clé de l'autre appareil (Groupe, en bas de page) : les deux appareils compteront pour une seule personne.</p>
        <input id="jk" type="text" autocomplete="off" spellcheck="false" placeholder="Clé d'appareil"></details>
      <p class="mut" style="margin:14px 0;font-size:16px">En rejoignant, ton historique de réponses (identifiant du QCM, note, chapitre, date) est envoyé au groupe. Jamais le texte des QCM.</p>
      <button type="button" class="btn pri big block brk" id="join">Rejoindre</button></div></section>
    <section class="grp"><div class="ghead"><span>Créer un groupe</span></div><div class="pad2">
      <label class="f" for="cn">Nom du groupe</label><input id="cn" type="text" maxlength="40" autocomplete="off" placeholder="ex. Promo LAS 1">
      <label class="f" for="cp">Ton pseudo</label><input id="cp" type="text" maxlength="24" autocomplete="off">
      <p style="margin-top:16px"><button type="button" class="btn big block brk" id="create">${ic('plus')}Créer le groupe</button></p></div></section></div>`;
  const gen = G.gen, off = C.$('#g-off');
  const sync = () => { if (G.gen === gen && off) off.hidden = navigator.onLine; };
  window.addEventListener('online', sync, { once: true }); window.addEventListener('offline', sync, { once: true });
  DB.kvGet('cloudPseudo').then(p => { if (p && G.gen === gen) for (const id of ['jp', 'cp']) { const i = C.$('#' + id); if (i && !i.value) i.value = p; } }).catch(() => { /* base pas encore ouverte : pseudo non prérempli */ })
  const done = async msg => { C.toast(msg); C.go('group'); };
  C.$('#join').onclick = e => withBusy(e.currentTarget, async () => {
    try { await Cloud.joinGroup(C.$('#jc').value.trim(), C.$('#jp').value.trim(), C.$('#jk').value); await done('Groupe rejoint'); } catch (er) { C.toast(errMsg(er)); }
  });
  C.$('#create').onclick = e => withBusy(e.currentTarget, async () => {
    try { await Cloud.createGroup(C.$('#cn').value.trim(), C.$('#cp').value.trim()); await done('Groupe créé'); } catch (er) { C.toast(errMsg(er)); }
  });
}

/* ---------- données locales de « moi » (affichées même hors-ligne) ---------- */
function localMe() {
  const S = C.S, ch = {}, blk = {}; let seen = 0, sum = 0;
  const add = (o, k, val) => { const x = (o[k] ||= { seen: 0, sum: 0 }); x.seen++; x.sum += val; };
  for (const [id, st] of S.stats) {
    const it = S.byId.get(id); if (!it) continue;
    seen++; sum += st.last;
    const c = it.tut && it.tut.ch; if (c) add(ch, c, st.last);
    if (it.blk) add(blk, it.blk, st.last);
  }
  const fin = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, { seen: x.seen, avg: x.sum / x.seen }]));
  return { seen, avg: seen ? sum / seen : null, ch: fin(ch), blk: fin(blk), days: [...S.days] };
}
function totals() {
  const ch = {}, blk = {};
  for (const it of C.S.items) { if (!C.scorable(it)) continue; const c = it.tut && it.tut.ch; if (c) ch[c] = (ch[c] || 0) + 1; if (it.blk) blk[it.blk] = (blk[it.blk] || 0) + 1; }
  return { ch, blk };
}
// Liste des membres, « moi » complété par les données locales (toujours à jour, même si l'envoi n'est pas fini).
// xp : calculée par le serveur depuis la mise à jour de schema.sql (absente sinon) ; wk : réponses depuis lundi (repli : 7 derniers jours).
function members(stats = G.stats) {
  const id = Cloud.me(), loc = localMe(), xp = C.myXp();
  const wkOf = m => (m.wk_cal != null ? m.wk_cal : m.week || 0);
  const list = (stats ? stats.members : []).map(m => (m.id === id.member ? { ...m, seen: loc.seen, avg: loc.avg, ch: loc.ch, blk: loc.blk, days: loc.days.length ? loc.days : m.days, xp, wk: Math.max(C.myWeek(), wkOf(m)) } : { ...m, xp: m.xp == null ? null : m.xp, wk: wkOf(m) }));
  if (!list.some(m => m.id === id.member)) list.unshift({ id: id.member, pseudo: id.pseudo, share: id.share, total: C.S.attempts, today: 0, week: 0, last_seen: Date.now(), seen: loc.seen, avg: loc.avg, ch: loc.ch, blk: loc.blk, days: loc.days, xp, wk: C.myWeek() });
  return list.sort((a, b) => (a.id === id.member ? -1 : b.id === id.member ? 1 : 0));
}
// Défi de la semaine : objectif commun, 100 QCM par membre (au moins 200), du lundi au dimanche.
function challenge(ms) {
  const goal = Math.max(200, 100 * ms.length), done = ms.reduce((t, m) => t + (m.wk || 0), 0);
  const d = new Date(), left = 7 - ((d.getDay() + 6) % 7);
  return { goal, done, p: Math.min(1, done / goal), left, top: ms.slice().sort((a, b) => b.wk - a.wk).filter(m => m.wk > 0) };
}
function challengeHtml(ms, compact = false) {
  const c = challenge(ms), { esc, plural } = C, ok = c.done >= c.goal;
  return `<div class="chal ${ok ? 'won' : ''}"><div class="row between"><b>${ok ? 'Défi de la semaine réussi !' : 'Défi de la semaine'}</b><span class="num mut">${c.done} / ${c.goal} QCM</span></div>
    <div class="pb chalbar"><i style="--p:${c.p.toFixed(3)}"></i></div>
    <small class="num">${ok ? 'Bravo à tout le groupe.' : `Encore ${c.goal - c.done} QCM à plusieurs, ${c.left} jour${plural(c.left, '', 's')} restant${plural(c.left, '', 's')}.`}${!compact && c.top.length ? ' ' + c.top.slice(0, 4).map(m => `${esc(m.pseudo)} ${m.wk}`).join(' · ') : ''}</small></div>`;
}
const lvTag = m => (m.xp == null ? '' : ` <small class="lvt num">Niv. ${C.levelFor(m.xp).n}</small>`);
const chapName = n => { const c = C.S.chapters.find(x => x.n === +n); return c ? `Ch${n}, ${c.name}` : `Ch${n}`; };
const keyLabel = (tab, k) => (tab === 'ch' ? chapName(k) : (C.S.blocks[k] || k));

/* ====================================================================== */
/*  Écran du groupe                                                        */
/* ====================================================================== */
function renderShell() {
  const v = C.$('#view'), id = Cloud.me(), { esc } = C;
  v.innerHTML = `<div class="page wide"><h1>${esc(id.name)}</h1><div id="g-top"></div><div id="g-alert"></div><section class="grp" id="g-chal" hidden></section>
    <div class="cols"><div><section class="grp" id="g-race"></section><section class="grp" id="g-board"></section></div>
    <div><section class="grp" id="g-map"></section><section class="grp" id="g-detail"></section></div></div>
    <section class="grp" id="g-set"></section></div>`;
  const gen = G.gen;
  G.race = undefined; G.stats = null; G.stale = false; G.launched = null; G.sawCd = null;
  Cloud.cachedStats().then(c => { if (c && G.gen === gen && !G.stats) { G.stats = c.data; G.statsAt = c.at; G.stale = true; renderStats(); } }).catch(() => {})
  renderTop(); renderRace(); renderStats(); renderSettings(); renderAlert();
  G.unsub = Cloud.subscribe(() => { if (G.gen === gen) { renderAlert(); renderTop(); renderSettingsStatus(); } });
  G.vis = () => { if (!document.hidden) tick(gen, true); };
  document.addEventListener('visibilitychange', G.vis);
  // D'abord envoyer ce qui est en attente, pour que les stats du groupe incluent mes dernières réponses.
  tick(gen, true);
  Cloud.sync().then(() => { if (G.gen === gen) tick(gen, true); });
  let n = 0; every(3000, () => tick(gen, ++n % 8 === 0));
}

async function tick(gen, full) {
  if (G.gen !== gen || document.hidden) return;
  try {
    const [rs, gs] = await Promise.all([Cloud.call('qcm_race_state', {}, 6000), full ? Cloud.fetchStats() : null]);
    if (G.gen !== gen) return;
    G.race = rs.race;
    if (gs) { G.stats = gs; G.statsAt = Date.now(); G.stale = false; }
    renderRace(); if (gs) { renderStats(); renderTop(); }
  } catch (e) {
    if (G.gen !== gen) return;
    if (e.code === 'auth') renderAlert();
    else if (e.offline && G.stats) { G.stale = true; renderStats(); }
  }
}

function renderTop() {
  const el = C.$('#g-top'); if (!el) return;
  const id = Cloud.me(), n = G.stats ? G.stats.members.length : 0, { esc, plural } = C;
  el.innerHTML = `<div class="row between wrap" style="gap:12px;margin:8px 0 0"><p class="sub" style="margin:0">Code <b class="codebox num">${esc(id.code)}</b>${n ? ` · ${n} membre${plural(n, '', 's')}` : ''}</p>
    <button type="button" class="btn brk" id="g-invite">Inviter</button></div>`;
  C.$('#g-invite').onclick = async () => {
    const url = `${location.origin}${location.pathname}#/group/${id.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'QCM Trainer', text: `Rejoins mon groupe « ${id.name} » (code ${id.code})`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    C.toast((await copy(url)) ? 'Lien copié' : `Code du groupe : ${id.code}`);
  };
}

function renderAlert() {
  const el = C.$('#g-alert'); if (!el) return;
  const st = Cloud.status();
  if (st.authLost) {
    el.innerHTML = `<div class="alert"><b>Cet appareil n'est plus reconnu par le groupe</b> (membre supprimé ou groupe effacé). <button type="button" class="linkbtn" id="g-forget">Quitter ce groupe ici</button></div>`;
    C.$('#g-forget').onclick = async () => { await Cloud.forgetLocal(); C.go('group'); };
  } else if (!st.online) {
    el.innerHTML = `<div class="alert">Hors-ligne : tu vois les dernières données reçues${G.statsAt ? ` (${ago(G.statsAt)})` : ''}. Tes réponses sont gardées sur l'appareil${st.pending ? ` (${st.pending} à envoyer)` : ''} et partiront au retour de la connexion.</div>`;
  } else el.innerHTML = '';
}

/* ---------- classement + progression ---------- */
function renderStats() { renderChal(); renderBoard(); renderMap(); renderDetail(); }
function renderChal() { const el = C.$('#g-chal'); if (!el) return; el.hidden = false; el.innerHTML = `<div class="pad2">${challengeHtml(members())}</div>`; }

function renderBoard() {
  const el = C.$('#g-board'); if (!el) return;
  const { esc, ic } = C, id = Cloud.me(), now = Cloud.serverNow();
  const key = { today: 'today', week: 'week', total: 'total', xp: 'xp' }[G.period] || 'today';
  const val = m => (m[key] == null ? -1 : m[key]);
  const ms = members().slice().sort((a, b) => (val(b) - val(a)) || (b.total - a.total) || a.pseudo.localeCompare(b.pseudo));
  const seg = [['today', "Aujourd'hui"], ['week', '7 jours'], ['total', 'Total'], ['xp', 'Niveau']];
  el.innerHTML = `<div class="ghead"><span>Classement</span><span class="seg" style="--n:4;--k:${Math.max(0, seg.findIndex(s => s[0] === G.period))}" role="radiogroup" aria-label="Période">${seg.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === G.period}" data-v="${v}">${l}</button>`).join('')}</span></div>
    <div class="tbl" role="table" aria-label="Classement du groupe"><div class="tr th gb" role="row"><span>Membre</span><span class="r">${key === 'xp' ? 'XP' : 'QCM'}</span><span class="r">Série</span><span class="r">Moy.</span></div>
    ${ms.map((m, i) => { const st = streak(new Set(m.days || [])), on = now - m.last_seen < 120000, mine = m.id === id.member, c = m.avg == null ? '' : C.colorFor(m.avg);
      return `<div class="tr gb spot" role="row" data-id="${esc(m.id)}" tabindex="0"><span><i class="dot" style="background:${on ? 'var(--ok)' : 'var(--dim)'}" title="${on ? 'en ligne' : 'hors-ligne'}"></i><b>${i + 1}. ${esc(m.pseudo)}${mine ? ' <small>(toi)</small>' : ''}</b>${lvTag(m)}</span>
        <span class="r num">${m[key] == null ? '—' : m[key]}</span><span class="r num">${st ? flame(16) + ' ' + st : '—'}</span><span class="r num" style="color:${m.avg == null ? 'var(--mut)' : C.colVar(c)}">${pct(m.avg)}</span></div>`; }).join('')}</div>
    ${G.stale ? `<p class="mut" style="padding:10px 22px;font-size:16px">Dernière mise à jour ${G.statsAt ? ago(G.statsAt) : 'inconnue'}.</p>` : ''}`;
  const sg = el.querySelector('.seg');
  sg.onclick = e => { const b = e.target.closest('button'); if (b) { G.period = b.dataset.v; renderBoard(); } };
  el.querySelectorAll('.tr[data-id]').forEach(r => { const pick = () => { G.sel = r.dataset.id; renderDetail(); const d = C.$('#g-detail'); if (d && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }; r.onclick = pick; r.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); pick(); } }; });
}

function tabSeg() {
  return `<span class="seg" style="--n:2;--k:${G.tab === 'ch' ? 0 : 1}" role="radiogroup" aria-label="Regrouper par"><button type="button" role="radio" aria-checked="${G.tab === 'ch'}" data-v="ch">Chapitres</button><button type="button" role="radio" aria-checked="${G.tab === 'blk'}" data-v="blk">Blocs</button></span>`;
}
function bindTab(el) { const sg = el.querySelector('.seg'); if (sg) sg.onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.v !== G.tab) { G.tab = b.dataset.v; renderMap(); renderDetail(); } }; }

function renderMap() {
  const el = C.$('#g-map'); if (!el) return;
  const { esc } = C, id = Cloud.me(), tab = G.tab, ms = members();
  const keys = [...new Set(ms.flatMap(m => (m[tab] ? Object.keys(m[tab]).filter(k => m[tab][k].seen && k !== 'inconnu') : [])))];
  keys.sort((a, b) => (tab === 'ch' ? a - b : keyLabel(tab, a).localeCompare(keyLabel(tab, b))));
  const head = `<div class="ghead"><span>Progression du groupe</span>${tabSeg()}</div>`;
  if (!keys.length) { el.innerHTML = head + `<div class="pad2"><p class="mut">Personne n'a encore répondu à un QCM classé par ${tab === 'ch' ? 'chapitre' : 'bloc'}. Les cases se remplissent au fil des séances.</p></div>`; bindTab(el); return; }
  const cell = (m, k) => {
    if (!m[tab]) return `<td class="c off" title="${esc(m.pseudo)} ne partage que son activité">·</td>`;
    const x = m[tab][k]; if (!x || !x.seen) return '<td class="c off">·</td>';
    return `<td class="c ${C.colorFor(x.avg)}" title="${esc(keyLabel(tab, k))} : ${esc(m.pseudo)}, ${Math.round(x.avg * 100)} %, ${x.seen} QCM vus"><b>${Math.round(x.avg * 100)}</b><i>${x.seen}</i></td>`;
  };
  // Points faibles du groupe : moyenne pondérée par le nombre de QCM vus, avec au moins 3 QCM vus au total.
  const weak = keys.map(k => { let s = 0, w = 0; ms.forEach(m => { const x = m[tab] && m[tab][k]; if (x && x.seen) { s += x.avg * x.seen; w += x.seen; } }); return { k, avg: w ? s / w : null, w }; })
    .filter(x => x.w >= 3 && x.avg < 0.7).sort((a, b) => a.avg - b.avg).slice(0, 3);
  el.innerHTML = head + `<div class="hm" tabindex="0" aria-label="Tableau de progression"><table><thead><tr><th scope="col">${tab === 'ch' ? 'Chapitre' : 'Bloc'}</th>${ms.map(m => `<th scope="col" class="${m.id === id.member ? 'me' : ''}" title="${esc(m.pseudo)}">${esc(shortName(m.pseudo))}</th>`).join('')}</tr></thead>
    <tbody>${keys.map(k => `<tr><th scope="row" title="${esc(keyLabel(tab, k))}">${esc(keyLabel(tab, k))}</th>${ms.map(m => cell(m, k)).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="mut" style="padding:10px 22px 0;font-size:16px">Gros chiffre : moyenne (%) · petit chiffre : QCM vus.</p>
    ${weak.length ? `<div class="alert" style="margin:12px 22px 18px"><b>À travailler ensemble :</b> ${weak.map(x => `${esc(keyLabel(tab, x.k))} (${Math.round(x.avg * 100)} %)`).join(', ')}</div>` : '<div style="height:14px"></div>'}`;
  bindTab(el);
}

function renderDetail() {
  const el = C.$('#g-detail'); if (!el) return;
  const { esc } = C, id = Cloud.me(), tab = G.tab, ms = members(), m = ms.find(x => x.id === (G.sel || id.member)) || ms[0];
  const tot = totals()[tab];
  const head = `<div class="ghead"><span>Détail de</span><select id="g-sel" aria-label="Membre" style="width:auto;min-height:40px">${ms.map(x => `<option value="${esc(x.id)}" ${x.id === m.id ? 'selected' : ''}>${esc(x.pseudo)}${x.id === id.member ? ' (toi)' : ''}</option>`).join('')}</select></div>`;
  if (!m[tab]) { el.innerHTML = head + `<div class="pad2"><p class="mut">${esc(m.pseudo)} ne partage que son activité (nombre de QCM), pas ses résultats par ${tab === 'ch' ? 'chapitre' : 'bloc'}.</p></div>`; }
  else {
    const keys = [...new Set([...Object.keys(tot), ...Object.keys(m[tab])])].filter(k => k !== 'inconnu').sort((a, b) => (tab === 'ch' ? a - b : keyLabel(tab, a).localeCompare(keyLabel(tab, b))));
    el.innerHTML = head + (keys.length ? `<div class="tbl" role="table">${keys.map(k => {
      const x = m[tab][k], seen = x ? x.seen : 0, total = tot[k] || 0, c = x ? C.colorFor(x.avg) : '';
      return `<div class="tr" role="row"><span><i class="dot" style="background:${x ? C.colVar(c) : 'var(--dim)'}"></i><b title="${esc(keyLabel(tab, k))}">${esc(keyLabel(tab, k))}</b></span><span class="r">${seen}${total ? '/' + total : ''}</span>
        <div class="pb" style="--c:${C.colVar(c)}"><i style="--p:${x ? x.avg : 0}"></i></div><span class="r" style="color:${x ? C.colVar(c) : 'var(--mut)'}">${x ? Math.round(x.avg * 100) + ' %' : '—'}</span></div>`; }).join('')}</div>`
      : `<div class="pad2"><p class="mut">Rien à afficher pour l'instant.</p></div>`);
  }
  el.querySelector('#g-sel').onchange = e => { G.sel = e.target.value; renderDetail(); };
}

/* ---------- réglages du groupe ---------- */
function syncText(st) {
  if (st.syncing) return 'Synchronisation…';
  if (!st.online) return `Hors-ligne${st.pending ? ` · ${st.pending} réponse${st.pending > 1 ? 's' : ''} en attente` : ''}`;
  if (st.pending) return `${st.pending} réponse${st.pending > 1 ? 's' : ''} à envoyer`;
  return st.lastSync ? `Synchronisé ${ago(st.lastSync)}` : 'Pas encore synchronisé';
}
function renderSettingsStatus() { const el = C.$('#g-syncst'); if (el) el.textContent = syncText(Cloud.status()); }
function renderSettings() {
  const el = C.$('#g-set'); if (!el) return;
  const { esc } = C, id = Cloud.me();
  el.innerHTML = `<div class="setrow"><span class="lb">Synchronisation</span><p class="desc" id="g-syncst">${esc(syncText(Cloud.status()))}</p><button type="button" class="btn block big" id="g-sync">Synchroniser maintenant</button></div>
    <div class="setrow"><span class="lb">Ce que les autres voient de moi</span><p class="desc">Dans tous les cas, le groupe voit combien de QCM tu fais et ta série. Les notes par chapitre sont facultatives.</p>
      <div class="seg full" style="--n:2;--k:${id.share === 'all' ? 0 : 1}" id="g-share" role="radiogroup" aria-label="Partage"><button type="button" role="radio" aria-checked="${id.share === 'all'}" data-v="all">Tout</button><button type="button" role="radio" aria-checked="${id.share === 'totals'}" data-v="totals">Activité</button></div></div>
    <div class="setrow"><label class="lb" for="g-pseudo">Mon pseudo</label><div class="row"><input id="g-pseudo" type="text" maxlength="24" value="${esc(id.pseudo)}"><button type="button" class="btn" id="g-pseudo-ok">Changer</button></div></div>
    <div class="setrow"><span class="lb">Utiliser un autre appareil</span><p class="desc">Sur l'autre appareil, choisis « J'ai déjà rejoint depuis un autre appareil » et colle cette clé. Ne la partage avec personne : elle donne accès à ton profil.</p>
      <button type="button" class="btn block big" id="g-key">Afficher la clé de cet appareil</button><p class="num" id="g-keyv" style="word-break:break-all;margin-top:10px"></p></div>
    <div class="setrow"><span class="lb">Quitter le groupe</span><p class="desc">Supprime ton profil et tes réponses du serveur. Ta progression sur cet appareil reste intacte.</p><button type="button" class="btn ko big block" id="g-leave">Quitter le groupe</button></div>`;
  C.$('#g-sync').onclick = e => withBusy(e.currentTarget, async () => { const ok = await Cloud.sync(); C.toast(ok ? 'Synchronisé' : 'Synchronisation impossible pour le moment'); if (ok) tick(G.gen, true); });
  const sg = C.$('#g-share');
  sg.onclick = async e => {
    const b = e.target.closest('button'); if (!b || b.getAttribute('aria-checked') === 'true') return;
    try { await Cloud.setProfile({ share: b.dataset.v }); sg.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === b))); sg.style.setProperty('--k', b.dataset.v === 'all' ? 0 : 1); tick(G.gen, true); } catch (er) { C.toast(errMsg(er)); }
  };
  C.$('#g-pseudo-ok').onclick = async () => { const p = C.$('#g-pseudo').value.trim(); if (!p || p === id.pseudo) return; try { await Cloud.setProfile({ pseudo: p }); C.toast('Pseudo modifié'); tick(G.gen, true); } catch (er) { C.toast(errMsg(er)); } };
  C.$('#g-key').onclick = async () => { const t = await Cloud.deviceToken(); C.$('#g-keyv').textContent = Cloud.showToken(t); };
  let ask = false;
  C.$('#g-leave').onclick = async e => {
    const b = e.currentTarget;
    if (!ask) { ask = true; b.textContent = 'Appuie encore pour confirmer'; return; }
    await withBusy(b, async () => { try { await Cloud.leaveGroup(); C.toast('Tu as quitté le groupe'); C.go('group'); } catch (er) { C.toast(errMsg(er)); ask = false; b.textContent = 'Quitter le groupe'; } });
  };
}

/* ====================================================================== */
/*  Course d'examen blanc                                                  */
/* ====================================================================== */
function playersChips(r) { return `<div class="chips">${r.players.map(p => `<span class="chip2 ${p.id === Cloud.me().member ? 'me' : ''}">${C.esc(p.pseudo)}</span>`).join('')}</div>`; }

function resultsHtml(r) {
  const id = Cloud.me(), { esc, fmt } = C;
  const rows = r.players.map((p, i) => {
    const mine = p.id === id.member;
    return `<div class="tr rr ${mine ? 'me' : ''}" role="row"><span class="r">${p.finished && p.score != null ? i + 1 : '·'}</span><span><b>${esc(p.pseudo)}${mine ? ' <small>(toi)</small>' : ''}</b></span>
      <span class="r num">${p.finished ? (p.score != null ? `${fmt(p.score)} / ${r.n}` : 'a fini') : "n'a pas fini"}</span><span class="r num">${p.elapsed_ms != null ? mmss(p.elapsed_ms) : ''}</span></div>`;
  }).join('');
  return `<div class="tbl" role="table" aria-label="Classement de la course">${rows}</div>`;
}
function progressHtml(r) {
  const id = Cloud.me(), { esc } = C;
  return `<div class="racebar">${r.players.map(p => `<div class="rb ${p.id === id.member ? 'me' : ''}"><b>${esc(p.pseudo)}</b><div class="pb"><i style="--p:${p.finished ? 1 : p.answered / r.n}"></i></div><span class="num">${p.finished ? 'fini' : p.answered + '/' + r.n}</span></div>`).join('')}</div>`;
}

function renderRace() {
  const el = C.$('#g-race'); if (!el) return;
  const { esc, ic } = C, id = Cloud.me(), now = Cloud.serverNow();
  let r = G.race && G.race.phase !== 'cancelled' ? G.race : null;
  const unknown = G.race === undefined;
  if (r && r.phase === 'over' && now - r.created_ms > 6 * 3600e3) r = null; // une vieille course ne reste pas affichée
  const tot = C.examTotal(), min = C.examMin, on = C.S.items.length > 0;
  const newBtns = (label = 'Lancer') => `<div class="row wrap"><button type="button" class="btn pri big grow brk" id="r-quick" ${on ? '' : 'disabled'}>${ic('bolt')}Course rapide · 10 QCM, 10 min</button><button type="button" class="btn big grow brk" id="r-new" ${on ? '' : 'disabled'}>${label === 'Lancer' ? 'Examen blanc' : 'Nouvel examen blanc'} · ${tot} QCM, ${min} min</button></div>`;
  const missing = r ? r.ids.filter(x => !C.S.byId.has(x)).length : 0;
  const soloPending = C.S.pending && C.S.pending.endAt && !C.S.pending.race;
  const idle = `<p class="mut">Les mêmes QCM pour tout le monde, départ synchronisé. Les notes des autres ne s'affichent que quand tu as fini.</p>
    ${soloPending ? '<p class="mut">Ton examen solo en cours sera abandonné si tu lances ou rejoins une course.</p>' : ''}
    ${newBtns()}${on ? '' : '<p class="mut" style="margin-top:10px">Importe d\'abord ta base de QCM.</p>'}`;
  let body = '', title = 'Course', right = '';
  if (unknown) body = Cloud.status().online ? '<p class="mut">Chargement…</p>' : '<p class="mut">Les courses demandent une connexion.</p>';
  else if (!r) body = idle;
  else if (r.phase === 'lobby') {
    title = 'Course en préparation'; right = `${r.n} QCM, ${r.duration_min || min} min · par ${esc(r.host_pseudo || '?')}`;
    const host = r.host === id.member;
    body = `${playersChips(r)}${missing ? `<div class="alert">Il te manque ${missing} QCM de cette course : importe la même base que les autres pour participer.</div>` : ''}
      ${soloPending && !r.me_joined ? '<p class="mut">Ton examen solo en cours sera abandonné si tu rejoins.</p>' : ''}
      ${!r.me_joined ? `<button type="button" class="btn pri big block brk" id="r-join" ${missing ? 'disabled' : ''}>Rejoindre la course</button>`
        : host ? `<div class="row wrap"><button type="button" class="btn pri big grow brk" id="r-start">Lancer pour tous (départ dans 10 s)</button><button type="button" class="btn big" id="r-cancel">Annuler</button></div>`
        : `<p class="mut">Tu es inscrit. En attente du lancement par ${esc(r.host_pseudo || "l'organisateur")}…</p>`}`;
  } else if (r.phase === 'running') {
    const left = r.start_at - now;
    if (left > 0) {
      title = 'Départ imminent';
      body = `<div class="cd" aria-live="polite"><span id="cd">${Math.ceil(left / 1000)}</span><small>secondes</small></div>${playersChips(r)}${r.me_joined ? '<p class="mut" style="text-align:center">Reste sur cet écran : la course démarre toute seule.</p>' : '<p class="mut" style="text-align:center">Tu n\'as pas rejoint cette course.</p>'}`;
      startCountdown(r);
    } else {
      title = 'Course en cours'; right = `${mmss(Math.max(0, r.end_at - now))} restantes`;
      const canPlay = r.me_joined && !r.me_finished && now < r.end_at && !missing;
      body = `${progressHtml(r)}${canPlay ? `<button type="button" class="btn pri big block brk" id="r-go" style="margin-top:14px">${C.S.pending && C.S.pending.race === r.id ? 'Reprendre ma course' : 'Rejoindre la course'}</button>`
        : r.me_finished ? `<p class="mut" style="margin-top:12px">Tu as fini. Les notes des autres apparaissent ici au fur et à mesure.</p>${resultsHtml(r)}` : '<p class="mut" style="margin-top:12px">Tu ne participes pas à cette course.</p>'}`;
    }
  } else if (r.phase === 'over') {
    title = 'Dernière course'; right = `${r.n} QCM`;
    body = `${resultsHtml(r)}<div style="margin-top:16px">${newBtns('Nouvelle')}</div>`;
    noteWin(r);
  }
  const past = (G.stats && G.stats.races || []).filter(x => !r || x.id !== r.id).slice(0, 3);
  el.innerHTML = `<div class="ghead"><span>${esc(title)}</span><span>${right}</span></div><div class="pad2">${body}</div>
    ${past.length ? `<div class="past"><small>Courses précédentes</small>${past.map(x => `<div>${new Date(x.created_ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${x.players.slice(0, 3).map(p => `${esc(p.pseudo)} ${C.fmt(p.score)}`).join(' · ')}</div>`).join('')}</div>` : ''}`;
  bindRace(r);
}

function startCountdown(r) {
  if (G.cd) return;
  G.cd = setInterval(() => {
    const cur = G.race, now = Cloud.serverNow();
    if (!cur || cur.id !== r.id || cur.phase !== 'running') { clearInterval(G.cd); G.cd = 0; return; }
    const left = cur.start_at - now, el = C.$('#cd');
    if (left > 0) { G.sawCd = cur.id; if (el) el.textContent = Math.ceil(left / 1000); return; }
    clearInterval(G.cd); G.cd = 0;
    // Départ : on lance seulement si on a assisté au compte à rebours (pas de surprise en ouvrant l'app en cours de course).
    if (G.sawCd === cur.id && cur.me_joined && !cur.me_finished && G.launched !== cur.id && now < cur.end_at) launch(cur); else renderRace();
  }, 200);
}
function launch(r) {
  if (r.ids.some(x => !C.S.byId.has(x))) { C.toast('Il te manque des QCM de cette course.'); return renderRace(); }
  G.launched = r.id; C.startRace(r, Cloud.clockOffset());
}

// n = 0 : examen blanc complet. La course rapide reprend la répartition de l'examen, réduite à n QCM.
async function createRace(n, minutes) {
  const ids = C.pickRaceIds(n); if (!ids.length) throw Object.assign(new Error('no_base'), { code: 'no_base' });
  return Cloud.call('qcm_race_create', { p_ids: ids, p_duration: minutes });
}
// Course terminée : si je suis premier (meilleure note, puis temps), c'est une victoire (badge).
function noteWin(r) {
  const id = Cloud.me(); if (!r || r.phase !== 'over' || !id || r.players.length < 2) return;
  const fin = r.players.filter(p => p.finished && p.score != null);
  if (fin.length && fin[0].id === id.member) C.onRaceWin(r.id);
}
function bindRace(r) {
  const $ = C.$, act = (sel, fn) => { const b = $(sel); if (b) b.onclick = e => withBusy(e.currentTarget, async () => { try { await fn(); } catch (er) { C.toast(errMsg(er)); if (er.code === 'race_closed' || er.code === 'race_active') tick(G.gen, false); } }); };
  const take = x => { G.race = x.race; renderRace(); };
  act('#r-new', async () => take(await createRace(0, C.examMin)));
  act('#r-quick', async () => take(await createRace(10, 10)));
  act('#r-join', async () => take(await Cloud.call('qcm_race_join', { p_race: r.id })));
  act('#r-start', async () => take(await Cloud.call('qcm_race_start', { p_race: r.id })));
  act('#r-cancel', async () => { await Cloud.call('qcm_race_cancel', { p_race: r.id }); G.race = null; renderRace(); });
  act('#r-go', async () => launch(r));
}

/* ---------- barre de progression pendant la course (écran de question) ---------- */
export function mountRaceBar(el, raceId) {
  if (!el) return;
  const gen = G.gen;
  const draw = r => { if (G.gen === gen && r && r.id === raceId && el.isConnected) el.innerHTML = progressHtml(r); };
  const poll = async () => {
    if (G.gen !== gen || document.hidden) return;
    try { const rs = await Cloud.call('qcm_race_state', {}, 5000); draw(rs.race); el.classList.remove('off'); } catch (e) { if (G.gen === gen) el.classList.add('off'); }
  };
  poll(); every(3000, poll);
}

/* ---------- classement sur l'écran de résultat ---------- */
export function mountRaceRanking(el, raceId, mine) {
  if (!el) return;
  const gen = G.gen, { esc, fmt } = C;
  const local = `<p class="mut" style="padding:14px 22px 0">Ta note : <b>${fmt(mine.score)} / ${mine.n}</b></p>`;
  el.innerHTML = `${local}<div class="pad2" id="rr-body"><p class="mut">Envoi de ta note…</p></div>`;
  const body = () => el.querySelector('#rr-body');
  const poll = async () => {
    if (G.gen !== gen || !el.isConnected) return;
    try {
      await Cloud.flushRace();
      const rs = await Cloud.call('qcm_race_state', {}, 6000), r = rs.race;
      if (!r || r.id !== raceId) return;
      const b = body(); if (!b) return;
      const fin = r.players.filter(p => p.finished).length;
      b.innerHTML = `${r.phase === 'over' ? '' : `<p class="mut">${fin} / ${r.players.length} ont fini. Les autres notes apparaissent quand tu as fini et que ta note est envoyée.</p>`}${resultsHtml(r)}`;
      if (r.phase === 'over') { G.timers.forEach(t => clearInterval(t)); G.timers = []; noteWin(r); }
    } catch (e) {
      const b = body(); if (b && e.offline) b.innerHTML = `<p class="mut">Hors-ligne : ta note sera envoyée dès que la connexion revient. Retrouve le classement dans l'onglet Groupe.</p>`;
    }
  };
  poll(); every(3500, poll);
}

/* ---------- bandeau sur l'accueil ---------- */
export async function raceBanner(el) {
  if (!Cloud.enabled() || !Cloud.me() || !el) return;
  try {
    const rs = await Cloud.call('qcm_race_state', {}, 4000), r = rs.race;
    if (!r || !el.isConnected) return;
    const open = r.phase === 'lobby' || (r.phase === 'running' && r.me_joined && !r.me_finished && Cloud.serverNow() < r.end_at);
    if (open) el.insertAdjacentHTML('afterbegin', `<div class="alert"><b>Course ${r.phase === 'lobby' ? 'en préparation' : 'en cours'}</b> dans ton groupe. <a href="#/group">Ouvrir</a></div>`);
  } catch (e) { /* hors-ligne : pas de bandeau */ }
}

/* ---------- carte « Groupe » sur l'accueil ---------- */
// Affiche qui a révisé aujourd'hui, ma place de la semaine, le défi commun, une course ouverte, et lance une course rapide en un geste.
export async function homeGroupCard(el) {
  if (!el || !Cloud.enabled()) return;
  const { esc, ic } = C, id = Cloud.me();
  el.hidden = false;
  if (!id) {
    el.innerHTML = `<div class="pad2 hg-invite"><b>Révise avec ta promo</b><p class="mut">Classement, défi de la semaine, courses d'examen blanc.</p><a class="btn brk" href="#/group">${ic('group')}Rejoindre un groupe</a></div>`;
    return;
  }
  const draw = (gs, stale) => {
    if (!el.isConnected) return;
    const ms = members(gs), wk = ms.slice().sort((a, b) => b.wk - a.wk || a.pseudo.localeCompare(b.pseudo));
    const rank = wk.findIndex(m => m.id === id.member) + 1, active = ms.filter(m => (m.id === id.member ? C.S.todayDaily > 0 || m.today > 0 : m.today > 0));
    el.innerHTML = `<div class="ghead"><span>${esc(id.name)}</span><a href="#/group">Ouvrir</a></div><div class="pad2 hg">
      <div id="hg-race"></div>
      <div class="row between wrap hg-top"><span class="chips" style="margin:0">${active.length ? active.slice(0, 6).map(m => `<span class="chip2 ${m.id === id.member ? 'me' : ''}">${esc(m.pseudo)}</span>`).join('') : '<span class="mut">Personne n\'a encore révisé aujourd\'hui.</span>'}</span>
        ${ms.length > 1 ? `<span class="num mut">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup> sur ${ms.length} cette semaine</span>` : ''}</div>
      ${challengeHtml(ms, true)}
      <div class="row wrap" style="margin-top:12px"><button type="button" class="btn pri grow brk" id="hg-quick" ${C.S.items.length ? '' : 'disabled'}>${ic('bolt')}Course rapide</button><a class="btn grow brk" href="#/group">Classement</a></div>
      ${stale ? '<p class="mut" style="margin:8px 0 0;font-size:15px">Hors-ligne : dernières données reçues.</p>' : ''}</div>`;
    const q = el.querySelector('#hg-quick');
    if (q) q.onclick = e => withBusy(e.currentTarget, async () => { try { await createRace(10, 10); C.toast('Course créée : invite le groupe à la rejoindre'); C.go('group'); } catch (er) { C.toast(errMsg(er)); } });
    if (G.homeRace) showRace(G.homeRace);
  };
  const showRace = r => {
    const box = el.querySelector('#hg-race'); if (!box || !r) return;
    const open = r.phase === 'lobby' || (r.phase === 'running' && Cloud.serverNow() < r.end_at && (!r.me_joined || !r.me_finished));
    box.innerHTML = open ? `<a class="pill wa" href="#/group" style="margin:0 0 12px">${ic('bolt', { size: 18 })}Course ${r.phase === 'lobby' ? 'en préparation' : 'en cours'} · ${r.n} QCM · rejoindre</a>` : '';
  };
  G.homeRace = null;
  try { const c = await Cloud.cachedStats(); if (c) draw(c.data, true); else draw(null, false); } catch (e) { draw(null, false); }
  try { const gs = await Cloud.fetchStats(); draw(gs, false); } catch (e) { /* hors-ligne : la copie locale reste affichée */ }
  try { const rs = await Cloud.call('qcm_race_state', {}, 4000); G.homeRace = rs.race; if (el.isConnected) showRace(rs.race); } catch (e) { /* pas de course visible hors-ligne */ }
}
