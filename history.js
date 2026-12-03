// Écran « Stats » : vue d'ensemble détaillée et historique des sessions (reprendre, revoir, filtrer, supprimer).
import { computeStats, timeline, leitner, bestStreak } from './analytics.js';
import { INTERVALS } from './scheduler.js';

let C = null; // contexte fourni par app.js
export const initHistory = ctx => { C = ctx; };

const F = { period: 30, mode: 'all', metric: 'n', allCh: false };        // filtres de la vue d'ensemble
const H = { status: 'all', mode: 'all', selecting: false, sel: new Set(), withAnswers: false, armed: '' }; // historique
let token = 0;

const MODES = [['all', 'Tous les modes'], ['daily', 'Séance du jour'], ['train', 'Entraînement'], ['errors', "Carnet d'erreurs"], ['exam', 'Examen']];
const fmtWhen = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const pct = x => (x == null ? '—' : Math.round(x * 100) + ' %');

export async function viewStats(arg) {
  const my = ++token, v = C.$('#view'); H.armed = '';
  const tab = arg === 'history' || arg === 'rewards' ? arg : 'overview';
  v.innerHTML = `<div class="page wide"><h1>Statistiques</h1><div class="sthead">${C.seg('st-tab', [['overview', "Vue d'ensemble"], ['rewards', 'Récompenses'], ['history', 'Historique']], tab, '', 'Section')}</div><div id="st-body"></div></div>`;
  C.bindSeg(C.$('#st-tab'), t => C.go(t === 'overview' ? 'stats' : 'stats/' + t));
  if (tab === 'history') return renderHistory(C.$('#st-body'));
  if (tab === 'rewards') return renderRewards(C.$('#st-body'));
  const attempts = await C.DB.getAll('attempts');
  if (my !== token || document.body.dataset.route !== 'stats') return;
  renderOverview(C.$('#st-body'), attempts);
}

/* ---------- vue d'ensemble ---------- */
function bars(tl, metric) {
  const W = 640, Hh = 170, top = 14, bot = 26, n = tl.bars.length, bw = W / Math.max(n, 1), bwid = Math.max(1, Math.min(40, bw - 2 * Math.min(6, bw * 0.25)));
  const max = metric === 'n' ? Math.max(1, ...tl.bars.map(b => b.n)) : 1;
  const val = b => (metric === 'n' ? b.n : b.avg);
  const body = tl.bars.map((b, i) => {
    const v = val(b); if (v == null || v === 0) return `<rect x="${(i * bw + (bw - bwid) / 2).toFixed(1)}" y="${Hh - bot - 2}" width="${bwid.toFixed(1)}" height="2" rx="1" class="z"><title>${b.label} : aucune réponse</title></rect>`;
    const h = Math.max(3, (v / max) * (Hh - top - bot)), c = C.colVar(C.colorFor(b.avg));
    return `<rect x="${(i * bw + (bw - bwid) / 2).toFixed(1)}" y="${(Hh - bot - h).toFixed(1)}" width="${bwid.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${c}"><title>${b.label} : ${b.n} réponse${C.plural(b.n, '', 's')}, note moyenne ${C.fmt(b.avg)} / 1</title></rect>`;
  }).join('');
  const lab = (i, anchor) => (tl.bars[i] ? `<text x="${anchor === 'end' ? W : anchor === 'middle' ? W / 2 : 0}" y="${Hh - 6}" text-anchor="${anchor}">${tl.bars[i].label}</text>` : '');
  const mx = metric === 'n' ? `<text x="0" y="10">${max}</text>` : `<text x="0" y="10">1</text>`;
  const sum = `${tl.bars.reduce((t, b) => t + b.n, 0)} réponses sur ${n} ${tl.step === 7 ? 'semaines' : 'jours'}`;
  return `<svg class="chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${C.esc(sum)}"><line x1="0" x2="${W}" y1="${Hh - bot}" y2="${Hh - bot}" class="ax"/>${mx}${body}${lab(0, 'start')}${n > 4 ? lab(n >> 1, 'middle') : ''}${lab(n - 1, 'end')}</svg>`;
}
const prow = (name, n, avg, extra = '') => {
  const c = avg == null ? '' : C.colorFor(avg);
  return `<span><i class="dot" style="background:${C.colVar(c)}"></i><b>${name}</b></span><span class="r">${n}</span><div class="pb" style="--c:${C.colVar(c)}"><i style="--p:${avg == null ? 0 : avg}"></i></div><span class="r" style="color:${avg == null ? 'var(--mut)' : C.colVar(c)}">${avg == null ? '—' : Math.round(avg * 100) + ' %'}</span>${extra}`;
};

function renderOverview(box, attempts) {
  const S = C.S, st = computeStats(attempts, S.byId, { period: F.period, mode: F.mode });
  const tl = timeline(attempts, { period: F.period, mode: F.mode });
  const total = S.items.filter(C.scorable).length, cur = C.streak(S.days), best = Math.max(bestStreak(attempts), cur);
  const lt = leitner(S.stats), unseen = Math.max(0, total - S.stats.size);
  const empty = !attempts.length;
  const blocks = Object.entries(st.byBlock).map(([b, o]) => ({ b, ...o })).filter(o => o.n).sort((a, b) => a.avg - b.avg);
  const chapters = Object.entries(st.byChapter).map(([c, o]) => ({ c, ...o })).filter(o => o.n).sort((a, b) => a.avg - b.avg || b.n - a.n);
  const chName = k => { const c = S.chapters.find(x => x.k === k); return c ? `Ch${c.n}, ${c.name}` : `Ch${k}`; };
  const shownCh = F.allCh ? chapters : chapters.slice(0, 8);
  const exams = S.sessions.filter(s => s.mode === 'exam' && s.status === 'done').sort((a, b) => (a.updatedTs || 0) - (b.updatedTs || 0)).slice(-10);
  const conf = [['sure', 'Sûr'], ['mid', 'Moyen'], ['doubt', 'Doute'], ['none', 'Aucune']].filter(([k]) => st.byConf[k] && st.byConf[k].n);
  const kp = (label, val, small = '') => `<div><label>${label}</label><b>${val}${small ? `<small> ${small}</small>` : ''}</b></div>`;
  box.innerHTML = `
    <div class="row wrap stfilters">${C.seg('sp', [['7', '7 j'], ['30', '30 j'], ['90', '90 j'], ['0', 'Tout']], String(F.period), '', 'Période')}
      <select id="sm" aria-label="Mode">${MODES.map(([v, l]) => `<option value="${v}" ${v === F.mode ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${empty ? '<section class="grp"><div class="pad2"><p class="mut">Aucune réponse enregistrée pour le moment. Tes statistiques apparaîtront dès ta première séance.</p></div></section>' : `
    <section class="grp kpis">
      ${kp('Réponses', st.n)}${kp('Note moyenne', st.avg == null ? '—' : C.fmt(st.avg), '/ 1')}${kp('QCM parfaits', st.perfect == null ? '—' : Math.round(st.perfect * 100), '%')}
      ${kp('QCM distincts', st.uniq, `/ ${total}`)}${kp('Série', cur, `j · record ${best}`)}${kp('Jours actifs', st.days)}
      ${kp('Temps médian', st.medianMs == null ? '—' : Math.round(st.medianMs / 1000), 's / QCM')}${kp('« Sûr » mais faux', st.sureWrong, st.sureN ? `sur ${st.sureN}` : '')}
    </section>
    <h2>Activité</h2><section class="grp"><div class="pad2">
      <div class="row between wrap" style="margin-bottom:10px"><p class="mut" style="margin:0">${F.metric === 'n' ? 'Réponses' : 'Note moyenne'} par ${tl.step === 7 ? 'semaine' : 'jour'}. La couleur indique la note moyenne.</p>
        ${C.seg('sx', [['n', 'Réponses'], ['avg', 'Note']], F.metric, '', 'Courbe')}</div>
      ${bars(tl, F.metric)}</div></section>
    <div class="cols"><div>
      <h2>Par bloc</h2><section class="grp"><div class="tbl st">${blocks.length ? `<div class="tr th"><span>Bloc</span><span class="r">Rép.</span><span>Moyenne</span><span class="r"></span></div>${blocks.map(o => `<div class="tr">${prow(C.esc(S.blocks[o.b] || o.b), o.n, o.avg)}</div>`).join('')}` : '<div class="pad2 mut">Aucune donnée sur cette période.</div>'}</div></section>
      <h2>Certitude et réussite</h2><section class="grp"><div class="tbl st">${conf.length ? conf.map(([k, l]) => { const o = st.byConf[k]; return `<div class="tr">${prow(l, o.n, o.avg)}</div>`; }).join('') : '<div class="pad2 mut">Indique ta certitude pendant les séances pour voir si elle est fiable.</div>'}</div>
        ${st.byConf.sure && st.byConf.sure.n >= 5 ? `<p class="mut note2">Quand tu te dis « sûr », tu as la note maximale ${pct(st.byConf.sure.perfect)} du temps.</p>` : ''}</section>
    </div><div>
      <h2>Par chapitre <small class="mut">les plus faibles d'abord</small></h2><section class="grp"><div class="tbl st">${shownCh.length ? shownCh.map(o => `<button type="button" class="tr spot chrow" data-ch="${o.c}" aria-label="S'entraîner sur ${C.esc(chName(o.c))}">${prow(C.esc(chName(o.c)), o.n, o.avg)}</button>`).join('') : '<div class="pad2 mut">Aucune donnée sur cette période.</div>'}
        ${chapters.length > 8 ? `<div class="linkrow"><button class="linkbtn" id="allch">${F.allCh ? 'Voir moins' : `Tous les chapitres (${chapters.length})`}</button></div>` : ''}</div>
        ${shownCh.length ? '<p class="mut note2">Touche un chapitre pour t\'entraîner dessus.</p>' : ''}</section>
      <h2>Répétition espacée <small class="mut">toutes périodes</small></h2><section class="grp"><div class="pad2">
        <div class="boxes" role="img" aria-label="Répartition des QCM par boîte">${lt.boxes.map((n, i) => { const m = Math.max(1, ...lt.boxes); return `<div><i style="height:${Math.round(n / m * 100)}%" title="${n} QCM"></i><b>${n}</b><span>${INTERVALS[i]} j</span></div>`; }).join('')}</div>
        <p class="mut num" style="margin-top:12px">${lt.due} à revoir maintenant, ${lt.soon} dans les 7 jours, ${unseen} jamais vu${C.plural(unseen, '', 's')}.</p></div></section>
    </div></div>
    ${empty ? '' : '<h2>Prévision de note</h2><section class="grp" id="fc"><div class="pad2"><p class="mut">Calcul en cours…</p></div></section>'}
    ${exams.length ? `<h2>Examens blancs</h2><section class="grp"><div class="tbl st">${exams.map(s => { const r = s.max ? s.score / s.max : 0; return `<button type="button" class="tr spot exrow" data-id="${C.esc(s.id)}">${prow(fmtWhen(s.updatedTs), `${C.fmt(s.score)} / ${s.max}`, r)}</button>`; }).join('')}</div></section>` : ''}
    ${st.hardest.length ? `<h2>QCM les plus difficiles <small class="mut">au moins 2 réponses</small></h2><div>${st.hardest.map(h => { const it = S.byId.get(h.id); if (!it) return ''; return `<button type="button" class="item spot hd" data-id="${C.esc(h.id)}"><div class="row between"><span>${C.esc(it.q.slice(0, 80))}…</span><span class="badge ${h.avg < .4 ? 'ko' : 'wa'}">${C.fmt(h.avg)}</span></div><small>${h.n} réponses, ${C.esc(C.tutLabel(it))}</small></button>`; }).join('')}</div>` : ''}`}
    <h2>Données</h2><section class="grp"><div class="pad2"><p class="mut">Un fichier CSV avec une ligne par réponse (date, mode, bloc, chapitre, note, temps, certitude) pour l'ouvrir dans un tableur.</p>
      <div style="display:grid;gap:12px;margin-top:14px"><button type="button" class="btn big block brk" id="csv" ${empty ? 'disabled' : ''}>${C.ic('download')}Exporter en CSV</button></div></div></section>`;
  C.bindSeg(C.$('#sp'), x => { F.period = +x; renderOverview(box, attempts); });
  C.bindSeg(C.$('#sx'), x => { F.metric = x; renderOverview(box, attempts); });
  const sm = C.$('#sm'); if (sm) sm.onchange = e => { F.mode = e.target.value; renderOverview(box, attempts); };
  const ac = C.$('#allch'); if (ac) ac.onclick = () => { F.allCh = !F.allCh; renderOverview(box, attempts); };
  questsHTML().then(x => { const q = box.querySelector('#quests'); if (q) q.innerHTML = x; });
  box.querySelectorAll('.chrow').forEach(b => b.onclick = () => C.trainChapter(b.dataset.ch));
  box.querySelectorAll('.exrow').forEach(b => b.onclick = () => C.openSession(b.dataset.id));
  box.querySelectorAll('.hd').forEach(b => b.onclick = () => C.reviewItem(b.dataset.id));
  const csv = C.$('#csv'); if (csv) csv.onclick = () => C.exportCSV();
  const fc = C.$('#fc'); if (fc && C.predict) C.predict().then(p => {
    if (!fc.isConnected) return;
    if (!p.ok) { fc.innerHTML = `<div class="pad2"><p class="mut">${C.esc(p.reason)}</p></div>`; return; }
    const f = x => C.fmt(Math.round(x * 10) / 10);
    fc.innerHTML = `<div class="pad2"><div class="kpis" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px"><div><label>Pire cas probable</label><b>${f(p.lo)}</b></div><div><label>Médiane</label><b>${f(p.median)}<small> / ${p.total}</small></b></div><div><label>Meilleur cas probable</label><b>${f(p.hi)}</b></div></div>
      <p class="mut" style="margin-top:12px">2 000 examens simulés d'après tes résultats des 60 derniers jours, bloc par bloc. La fourchette contient 8 cas sur 10. C'est une estimation, pas une promesse.</p></div>`;
  }).catch(e => { console.error(e); fc.innerHTML = ''; });
}

/* ---------- historique ---------- */
function rows() {
  const S = C.S, out = S.sessions.map(s => ({ id: s.id, mode: s.mode, ts: s.updatedTs || s.createdTs || 0, status: s.status, answered: s.answered || 0, max: s.max || s.ids.length, score: s.score || 0, mins: s.mins, kind: 'rec' }));
  if (S.pending && S.pending.endAt) {
    const p = S.pending, n = Object.values(p.picked || {}).filter(a => a && a.length).length;
    out.push({ id: 'pending-exam', mode: 'exam', ts: p.startTs || 0, status: 'active', answered: n, max: (p.ids || []).length, score: 0, kind: 'pending', endAt: p.endAt, race: !!p.race, pausedAt: p.pausedAt });
  }
  return out.sort((a, b) => b.ts - a.ts);
}
function renderHistory(box) {
  const all = rows(), list = all.filter(r => (H.status === 'all' || r.status === H.status) && (H.mode === 'all' || r.mode === H.mode));
  H.sel = new Set([...H.sel].filter(id => all.some(r => r.id === id)));
  const paused = all.filter(r => r.status === 'active');
  const label = r => (r.kind === 'pending' ? (r.race ? 'Course' : 'Examen en cours') : C.modeLabel(r.mode));
  const rowHtml = r => {
    const done = r.status === 'done', ratio = r.max ? r.score / r.max : 0;
    const info = r.kind === 'pending'
      ? `${r.answered}/${r.max} répondues · ${r.race ? 'course en cours' : 'temps restant à la reprise : ' + Math.max(0, Math.round((r.endAt - (r.pausedAt || Date.now())) / 60000)) + ' min'}`
      : done ? `${r.answered}/${r.max} répondues${r.mins ? ' · ' + r.mins + ' min' : ''}` : `${r.answered}/${r.max} répondues`;
    const badge = done ? `<span class="badge ${ratio >= .7 ? 'ok' : ratio >= .4 ? 'wa' : 'ko'}">${C.fmt(r.score)} / ${r.max}</span>` : `<span class="badge wa">${r.kind === 'pending' ? 'En cours' : 'En pause'}</span>`;
    const chk = H.selecting ? `<input type="checkbox" class="sw hck" data-id="${C.esc(r.id)}" aria-label="Sélectionner" ${H.sel.has(r.id) ? 'checked' : ''}>` : '';
    const del = H.selecting ? '' : `<button type="button" class="btn hdel ${H.armed === r.id ? 'ko' : ''}" data-id="${C.esc(r.id)}" aria-label="Supprimer cette session">${H.armed === r.id ? 'Confirmer ?' : C.ic('x', { size: 20 })}</button>`;
    return `<div class="hrow">${chk}<button type="button" class="item spot hopen" data-id="${C.esc(r.id)}"><div class="row between"><span><b>${C.esc(label(r))}</b> · ${C.esc(fmtWhen(r.ts))}</span>${badge}</div><small>${C.esc(info)}</small></button>${del}</div>`;
  };
  box.innerHTML = `
    <div class="row wrap stfilters">${C.seg('hs', [['all', 'Toutes'], ['active', 'En pause'], ['done', 'Terminées']], H.status, '', 'Statut')}
      <select id="hm" aria-label="Mode">${MODES.map(([v, l]) => `<option value="${v}" ${v === H.mode ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="grow"></span><button type="button" class="btn" id="hsel" aria-pressed="${H.selecting}">${H.selecting ? 'Terminer' : 'Sélectionner'}</button></div>
    ${H.selecting ? `<section class="grp"><div class="pad2"><div class="row wrap"><button type="button" class="btn" id="hall">Tout (${list.length})</button><button type="button" class="btn" id="hnone">Aucun</button><span class="grow"></span>
      <button type="button" class="btn ko ${H.armed === 'bulk' ? 'armed' : ''}" id="hrm" ${H.sel.size ? '' : 'disabled'}>${H.armed === 'bulk' ? 'Confirmer la suppression' : `Supprimer (${H.sel.size})`}</button></div>
      <label class="chk" style="margin-top:12px"><span>Retirer aussi ces réponses de ma progression<small class="mut" style="display:block;font-size:16px">Par défaut, seule la ligne de l'historique disparaît : tes stats et ta répétition espacée sont conservées.</small></span><input type="checkbox" class="sw" id="hwa" ${H.withAnswers ? 'checked' : ''}></label></div></section>` : ''}
    <p class="mut num" style="margin:4px 0 14px">${list.length} session${C.plural(list.length, '', 's')}${paused.length ? ` · ${paused.length} en pause` : ''}</p>
    ${list.length ? `<div class="hlist">${list.map(rowHtml).join('')}</div>` : `<section class="grp"><div class="pad2"><p class="mut">${all.length ? 'Aucune session ne correspond à ce filtre.' : "Aucune session pour l'instant. Les séances, entraînements et examens que tu lances apparaîtront ici, avec la possibilité de les reprendre."}</p></div></section>`}
    ${!H.selecting && paused.length ? `<div style="margin-top:18px"><button type="button" class="btn ko block big ${H.armed === 'paused' ? 'armed' : ''}" id="hclr">${H.armed === 'paused' ? 'Confirmer : supprimer les sessions en pause' : `Supprimer les sessions en pause (${paused.length})`}</button></div>` : ''}
    <p class="mut" style="margin-top:18px;font-size:16px">Les entraînements se sauvegardent à chaque réponse : si tu fermes la fenêtre, tu les retrouves ici ou sur l'accueil.</p>`;
  const again = () => renderHistory(box);
  C.bindSeg(C.$('#hs'), x => { H.status = x; H.armed = ''; again(); });
  C.$('#hm').onchange = e => { H.mode = e.target.value; H.armed = ''; again(); };
  C.$('#hsel').onclick = () => { H.selecting = !H.selecting; H.sel.clear(); H.armed = ''; again(); };
  box.querySelectorAll('.hopen').forEach(b => b.onclick = () => {
    const id = b.dataset.id;
    if (H.selecting) { H.sel.has(id) ? H.sel.delete(id) : H.sel.add(id); H.armed = ''; return again(); }
    const r = all.find(x => x.id === id); if (!r) return;
    if (r.kind === 'pending') C.resumeExam(); else if (r.status === 'active') C.resumeSession(id); else C.openSession(id);
  });
  box.querySelectorAll('.hck').forEach(c => c.onchange = () => { c.checked ? H.sel.add(c.dataset.id) : H.sel.delete(c.dataset.id); H.armed = ''; again(); });
  box.querySelectorAll('.hdel').forEach(b => b.onclick = async () => {
    const id = b.dataset.id; if (H.armed !== id) { H.armed = id; return again(); }
    H.armed = ''; await C.deleteSessions([id], { withAnswers: false }); again();
  });
  const hall = C.$('#hall'); if (hall) hall.onclick = () => { list.forEach(r => H.sel.add(r.id)); again(); };
  const hnone = C.$('#hnone'); if (hnone) hnone.onclick = () => { H.sel.clear(); H.armed = ''; again(); };
  const hwa = C.$('#hwa'); if (hwa) hwa.onchange = () => { H.withAnswers = hwa.checked; };
  const hrm = C.$('#hrm'); if (hrm) hrm.onclick = async () => {
    if (H.armed !== 'bulk') { H.armed = 'bulk'; return again(); }
    H.armed = ''; const ids = [...H.sel]; H.sel.clear(); await C.deleteSessions(ids, { withAnswers: H.withAnswers }); again();
  };
  const hclr = C.$('#hclr'); if (hclr) hclr.onclick = async () => {
    if (H.armed !== 'paused') { H.armed = 'paused'; return again(); }
    H.armed = ''; await C.deleteSessions(paused.map(r => r.id), { withAnswers: false }); again();
  };
}

/* ---------- récompenses : niveau, badges, maîtrise ---------- */
function renderRewards(box) {
  const { level: L, badges, m, coins, questsHTML } = C.rewards(), S = C.S, { esc, ic, medal } = C;
  const got = badges.filter(b => b.got).length;
  const chs = S.chapters.filter(c => m.ch[c.k]).map(c => ({ c, ...m.ch[c.k] }));
  const count = t => chs.filter(x => x.tier === t).length;
  box.innerHTML = `<section class="grp"><div class="pad2 row between"><span class="coinchip"><i></i><b class="num">${coins}</b> pièces</span><a class="btn pri" href="#/shop">${ic('tag')}Boutique</a></div></section><div id="quests"></div>`+`<section class="grp"><div class="pad2 lvbig"><span class="lvn num">${L.n}</span><div class="grow"><b>${esc(L.title)}</b>
      <div class="lvbar big"><i style="--p:${L.p.toFixed(3)}"></i></div><small class="num">${L.xp} XP · encore ${L.need} XP pour le niveau ${L.n + 1}</small></div></div>
    <p class="note2">Chaque réponse rapporte 10 XP × la note, plus 5 XP pour un QCM parfait.</p></section>
    <div class="sech"><h2>Badges</h2><span class="mut num">${got} / ${badges.length}</span></div>
    <div class="badges">${badges.map(b => `<div class="bdg ${b.got ? 'got' : ''}" title="${esc(b.desc)}"><span class="bdg-ic">${ic(b.got ? 'trophy' : 'lock', { size: 24 })}</span><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></div>`).join('')}</div>
    <div class="sech"><h2>Maîtrise des chapitres</h2><span class="mut num">${count('or')} or · ${count('argent')} argent · ${count('bronze')} bronze</span></div>
    <p class="mut" style="margin:0 0 6px">Bronze : la moitié des QCM vus, moyenne 50 %. Argent : 80 % vus, moyenne 70 %. Or : tout vu, moyenne 85 %. Touche un chapitre pour l'entraîner.</p>
    <section class="grp" style="margin-top:12px"><div class="tbl st">${chs.map(x => `<button type="button" class="tr spot chrow" data-ch="${x.c.k}"><span><b>Ch${x.c.n}, ${esc(x.c.name)}</b>${medal(x.tier, 18)}</span><span class="r num">${x.seen}/${x.total}</span><div class="pb" style="--c:${C.colVar(x.avg == null ? '' : C.colorFor(x.avg))}"><i style="--p:${x.avg || 0}"></i></div><span class="r num">${x.avg == null ? '—' : Math.round(x.avg * 100) + ' %'}</span></button>`).join('') || '<p class="pad2 mut">Importe une base de QCM pour voir tes chapitres.</p>'}</div></section>`;
  questsHTML().then(x => { const q = box.querySelector('#quests'); if (q) q.innerHTML = x; });
  box.querySelectorAll('.chrow').forEach(b => b.onclick = () => C.trainChapter(b.dataset.ch));
}
