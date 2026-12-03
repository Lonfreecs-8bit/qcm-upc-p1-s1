// Mode focus : minuteur travail / pause. Il survit à un rechargement (état dans IndexedDB) et journalise les sessions terminées.
let C = null, st = null, timer = 0;
export const init = ctx => { C = ctx; };
export const WORK = 25, BREAK = 5, LONG = 15;
export const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
export const running = () => !!(st && st.phase);
export const state = () => st;
const persist = async () => { try { await C.DB.kvSet('focusState', st); } catch (e) { console.error(e); } };
export async function load() { st = (await C.DB.kvGet('focusState')) || null; if (st && st.endAt && !st.paused && Date.now() > st.endAt + 6 * 3600e3) st = null; if (running()) loop(); render(); }
export async function start(phase = 'work') { const mins = phase === 'work' ? WORK : phase === 'long' ? LONG : BREAK; st = { phase, endAt: Date.now() + mins * 60000, mins, n: (st && st.n) || 0, startedAt: Date.now(), paused: false }; await persist(); loop(); render(); }
export async function pause() { if (!running() || st.paused) return; st.paused = true; st.left = Math.max(0, st.endAt - Date.now()); await persist(); render(); }
export async function resume() { if (!running() || !st.paused) return; st.paused = false; st.endAt = Date.now() + st.left; await persist(); loop(); render(); }
export async function stop() { st = null; await persist(); clearInterval(timer); timer = 0; render(); }
const loop = () => { clearInterval(timer); timer = setInterval(tick, 1000); };
async function tick() { if (running() && !st.paused && Date.now() >= st.endAt) await finish(); render(); }
async function finish() {
  const s = st; if (s.done) return; s.done = true;
  if (s.phase === 'work') {
    const log = (await C.DB.kvGet('focusLog')) || []; log.push({ start: s.startedAt, end: s.endAt, mins: s.mins }); await C.DB.kvSet('focusLog', log.slice(-2000));
    const n = (s.n || 0) + 1; st = { phase: null, n, next: n % 4 === 0 ? 'long' : 'break' }; C.onDone && C.onDone('work', n);
  } else { st = { phase: null, n: s.n || 0, next: 'work' }; C.onDone && C.onDone('break'); }
  await persist(); clearInterval(timer); timer = 0;
}
export function render() {
  let b = document.getElementById('focusbar');
  if (!running()) { if (b) b.remove(); document.title = 'QCM UPC'; return; }
  if (!b) { b = document.createElement('div'); b.id = 'focusbar'; b.setAttribute('role', 'timer'); document.body.append(b);
    b.onclick = e => { const a = e.target.closest('button'); if (!a) return; if (a.dataset.a === 'p') (st.paused ? resume() : pause()); else if (a.dataset.a === 's') stop(); }; }
  const left = st.paused ? st.left : st.endAt - Date.now(), label = st.phase === 'work' ? 'Focus' : 'Pause';
  b.className = st.phase === 'work' ? 'work' : 'rest';
  b.innerHTML = `<span>${label}</span><b class="num">${fmt(left)}</b><button type="button" data-a="p" aria-label="${st.paused ? 'Reprendre' : 'Mettre en pause'}">${st.paused ? '▶' : '❚❚'}</button><button type="button" data-a="s" aria-label="Arrêter">■</button>`;
  document.title = `${fmt(left)} · ${label}`;
}
