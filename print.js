// Version imprimable (ou « Enregistrer en PDF ») du carnet d'erreurs et de « Mes QCM » : énoncé, bonne réponse, ta dernière réponse, pages.
let C = null;
export const init = ctx => { C = ctx; };
const LET = ['A', 'B', 'C', 'D', 'E'];
let IDS = null; // liste explicite à imprimer (Mes QCM filtrés)
export const setList = ids => { IDS = ids; };
export async function viewPrint(kind) {
  const v = C.$('#view'), { S, esc, ic } = C;
  if (!S.items.length) return C.go('home');
  let list, title;
  if (kind === 'mine' && IDS) { list = IDS.map(id => S.byId.get(id)).filter(Boolean); title = 'Mes QCM'; }
  else { list = S.items.filter(it => { const s = S.stats.get(it.id); return s && s.last < 1; }); title = "Carnet d'erreurs"; }
  // dernière réponse de chaque QCM
  const last = new Map(); for (const a of await C.DB.getAll('attempts')) { const o = last.get(a.itemId); if (!o || a.ts > o.ts) last.set(a.itemId, a); }
  if (document.body.dataset.route !== 'print') return;
  const groups = {};
  const gname = it => { const t = it.tut, b = S.blocks[it.blk] || 'Matière non identifiée'; return b + ' · ' + (t && t.ch ? 'Ch' + String(t.ch).padStart(2, '0') + ', ' + t.name : (t ? t.name : 'Non classé')); };
  list.forEach(it => { (groups[gname(it)] ||= []).push(it); });
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  v.innerHTML = `<div class="page printpage"><div class="noprint row between" style="gap:12px;flex-wrap:wrap;margin-bottom:18px"><button type="button" class="btn" id="pback">${ic('back', { size: 18 })}Retour</button>
      <button type="button" class="btn pri big" id="pgo">${ic('print', { size: 20 })}Imprimer ou enregistrer en PDF</button></div>
    <p class="noprint mut" style="margin:0 0 16px">Sur iPad et Mac : dans la fenêtre d'impression, choisis « Enregistrer en PDF » (ou pince l'aperçu sur iPad, puis Partager).</p>
    <header class="ph"><h1>${esc(title)}</h1><p class="num">${list.length} QCM · ${esc(date)} · QCM UPC</p></header>
    ${Object.keys(groups).sort().map(g => `<h2 class="pg">${esc(g)}</h2>${groups[g].map(it => { const a = last.get(it.id), n = S.notes.get(it.id) || {}, key = it.key || [];
      return `<article class="pq"><p class="pmeta">${esc(it.exam || '')}${it.n ? ' · Q' + esc(it.n) : ''}${it.tut && it.tut.p ? ` · p. ${esc(it.tut.p[0])}${it.tut.p[1] ? '–' + esc(it.tut.p[1]) : ''}` : ''}${n.page ? ` · ma page : ${esc(n.page)}` : ''}${a ? ` · dernière note : ${C.fmt(a.score)}` : ''}</p>
        <p class="pqt">${esc(it.q)}</p><ol class="pops">${LET.map(l => { const k = key.includes(l), p = a && a.picked && a.picked.includes(l);
          return `<li class="${k ? 'k' : ''}"><b>${l}</b><span>${esc(it.p[l])}</span><em>${k ? '✓ attendue' : ''}${p && !k ? '✗ cochée à tort' : ''}${!p && k && a ? ' · oubliée' : ''}</em></li>`; }).join('')}</ol>
        ${(it.flags || []).includes('question-sur-le-faux') ? '<p class="pnote">Question posée sur le FAUX : les lettres attendues sont les propositions fausses.</p>' : ''}
        ${n.text ? `<p class="pnote">Ma note : ${esc(n.text)}</p>` : ''}</article>`; }).join('')}`).join('') || '<p>Rien à imprimer.</p>'}</div>`;
  C.$('#pback').onclick = () => history.length > 1 ? history.back() : C.go('errors');
  C.$('#pgo').onclick = () => window.print();
}
