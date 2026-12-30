/* ---------- Recording the times of bars (Dan 2026-12-25) ----------
   With the score in focus, recording (●) times its bars: play, and each Next gives the next bar the time it starts at. After
   two bars the others get estimated times (barTimes), so not every bar needs one, only the landmarks (Dan 2026-12-28):
   - The bar playing is filled, the one Next times has an outline and a tag. Next is always the bar after the one playing.
   - Paused, a tap on a bar makes it the target: Next times that one, whenever it comes, and until then the score stays where
     it is, also while the music plays. Once timed, the score follows the bar playing again.
     A second tap lets it go.
   - A tap on a time plays from there, an estimated one from shortly before it. The target stays.
   - While the music plays, a tap on a bar gives it the time right then.
   - After a stop, the music starts again a little earlier (recLead), to hear what leads up to the bar.
   - The second toolbar moves or removes a recorded time, and says whether the score follows the music (recFollow).
   Only tapped times are stored (piece.bars), for every voice; the estimates follow from them.
   Open Point tab, or no bars found: Next times the points, as before. Text in focus: its lines. */
// The last bar timed, while the player goes on from there (gap = how long the bar before it took, if that was timed too).
let barRun: { t: number; k: number; gap?: number } | null = null;
// The target: at = its place, so it is found again when the bars are edited (k = its index in bars).
let barGoal: { at: BarTime; bars: BarSpot[]; k: number } | null = null;
const hasBars = (sc: Score | null | undefined) => !!sc?.systems && Object.values(sc.systems).some(l => l.some(sy => sy.bars?.length! > 1));
const barRec = () => mode === 'sync' && isPages() && !ptOn() && !videoOnly() && hasBars(piece.score);
const recBars = () => recOn && barRec();
// The recording tools stand in the second toolbar, unless the systems, lyrics or page tools are open.
const recTools = () => recBars() && (!staffOn() || barTab());
const barHint = () => recOn ? tx('Press play, then Next as each bar starts. Or pause and tap any bar to time that one next.') : tx('Tap ● to time the bars. To add, move or remove points, tap Point.');

// Where the bars start by what is known now, in the order they are played; len = how long the bar lasts.
let recPlan: { key: unknown[]; bars: BarSpot[]; est: BarEst[][]; seq: { t: number; k: number; len: number }[]; taps: number[] } | null = null;
function recBarPlan() {
  const sv = viewsOf(piece).sv!, sc = sv.score, an = viewAnchors(piece, sv), key = [piece, sc, sc.systems, piece.bars, an, an.length, activeTrack, an.reduce((s, a) => s + a.t, 0), placeKey(sc)];
  if (recPlan && key.every((x, i) => x === recPlan!.key[i])) return recPlan;
  const { bars, est } = liveBarTimes()!;
  return recPlan = { key, bars, est, taps: tapBars(sc, bars, piece.bars || []), seq: est.flatMap((l, k) => bars[k].off ? [] : l.map(e => ({ t: e.t, k, len: e.mq * bars[k].len }))).sort(byT) };
}
// The target's index in the bars as they are now; -1 = none.
function goalBar(bars: BarSpot[]) {
  if (barGoal && barGoal.bars !== bars) { const k = tapBars(piece.score!, bars, [barGoal.at])[0]; barGoal = k < 0 ? null : { ...barGoal, bars, k }; }
  return barGoal ? barGoal.k : -1;
}
// The bar playing at time t and the one Next times (-1 = none, past the last one). Bars that don't count are skipped.
// Timed one after the other, the bars go by the taps: the last one tapped counts as playing for up to twice as long as the one
// before it took. Otherwise by the estimates. press: Next is pressed now. Just after a bar began by the estimates, that
// bar is meant: people press a little late, and estimates can be early.
function recNow(t: number, press?: boolean) {
  const { bars, seq } = recBarPlan(), goal = goalBar(bars), from = (k: number) => { while (k < bars.length && bars[k].off) k++; return k < bars.length ? k : -1; };
  let i = barRun?.gap && t >= barRun.t && t < barRun.t + 2 * barRun.gap ? seq.findIndex(s => s.k === barRun!.k && s.t === barRun!.t) : -1; const run = i >= 0;
  if (!run) i = seq.findLastIndex(s => s.t <= t);
  const x = seq[i], y = seq[i + 1], near = (at: number) => at < x.t + 1.5 * x.len;
  const play = x && (run || near(t)) ? x.k : -1;
  if (goal >= 0) return { play, next: goal };
  if (press && x && !run && !audio.paused && t - x.t < 0.35 * x.len && barRun?.t !== x.t) return { play, next: x.k };
  return { play, next: !x ? seq[0]?.k ?? from(0) : y && near(y.t) ? y.k : from(x.k + 1) };
}
let recShown = '', recWas = false, nextBarEl: HTMLElement | null = null, playBarEl: HTMLElement | null = null;
const recPage = (b?: BarSpot): HTMLElement | null => b ? sysPage(b.n, piece.score?.systems?.[b.n]?.[b.si]) : null;
// Marks the bar playing and the one Next times, and follows the bar playing. With a target the score stays where it is; so it
// does when someone scrolled elsewhere, until the next bar is timed.
function recTick(t: number, force?: boolean) {
  const on = !!piece && recBars();
  if (on !== recWas) {
    recWas = on; recShown = ''; main.classList.toggle('recbars', on); $('#nextBtn').classList.toggle('bars', on); $('#forBtn').hidden = on;
    if (piece?.score && isPages() && mode === 'sync') { $('#nextBtn').hidden = !points().length && !barRec(); if (barRec()) $('#hint').textContent = barHint(); }
  }
  if (!on) { nextBarEl?.remove(); playBarEl?.remove(); return; }
  const { play, next } = recNow(t), sel = recSel(t), key = [play, next, !!barGoal, sel.k, sel.o?.t].join(); if (key === recShown && !force) return;
  recShown = key;
  if (recTools()) syncRecTools(sel);
  const sc = piece.score!, { bars } = recBarPlan(), p = bars[play], b = bars[next];
  $('#nextLbl').textContent = b ? recBarName(b) + ' · ' + tx('Page {page}', { page: b.n + 1 }) : tx('End of the score');
  playBarEl ??= h('div', { class: 'barplay', 'aria-hidden': 'true' });
  nextBarEl ??= h('div', { class: 'barnext' });
  for (const [el, x] of [[playBarEl, p], [nextBarEl, b]] as [HTMLElement, BarSpot | undefined][]) {
    const pg = recPage(x); if (!pg) { el.remove(); continue; }
    el.setAttribute('style', barBox(sc, x!, pg, 0.004)); if (el.parentNode !== pg) pg.append(el);
  }
  nextBarEl!.replaceChildren(barGoal ? h('button', { type: 'button', class: 'barnexttag', title: tx('Follow the music again'), 'aria-label': tx('Follow the music again'), onclick: (e: UiEvent) => { e.stopPropagation(); dropGoal(); } }, tx('Next') + ' ✕') : h('span', { class: 'barnexttag', 'aria-hidden': 'true' }, tx('Next')));
  // Both in view: from the bar playing to the end of the next one. At the end of a system, the system that comes.
  const same = p && b && p.n === b.n && p.si === b.si && b.i > p.i, to = p && (same || !b) ? p : b, pg = recPage(to); if (!pg) return;
  const free = () => !barGoal && !lastUserScroll && ls.get('recFollow');
  if (free()) requestAnimationFrame(() => { if (recBars() && free() && pg.isConnected) follow(pg, true, barSpotPt(sc, to), main, (same ? b : to).x1, null, true); });
}
function setGoal(k: number) {
  const { bars } = recBarPlan(); barRun = null; barGoal = { at: barTimeAt(piece.score!, bars[k], 0), bars, k };
  recTick(nowMs(), true);
  toast(tx('{bar} is next. Press play, then Next as it starts.', { bar: recBarName(bars[k]) }));
}
function dropGoal() { barGoal = null; lastUserScroll = 0; recTick(nowMs(), true); }
// Rewinding or moving the position bar: the target stays.
function seekKeepGoal(ms: number) { const g = barGoal; seekTo(ms); if (g) { barGoal = g; recTick(nowMs(), true); } }
const recBarName = (b: BarSpot) => b.off ? tx('Bar not counted') : tx('Bar {n}', { n: b.num });

function recNextBar() {
  const k = recNow(nowMs(), true).next;
  if (k < 0) return toast(tx('That was the last bar. If the music goes back, tap the bar it goes back to.'), 4000);
  recordBar(k);
}
// A time for bar b, kept with the middle of the bar.
function barTimeAt(sc: Score, b: BarSpot, t: number): BarTime {
  const sy = sc.systems![b.n][b.si], x = (sy.bars![b.i] + sy.bars![b.i + 1]) / 2, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return { t, page: b.n, pt: [r4(x), r4((sysTop(sy) + sysBot(sy)) / 2 + lyRise(sy.staves[0], x))] };
}
// Gives bar k the time playing now. It replaces the time that bar had in this time through the music, and tapped times that
// can't be right any more: earlier bars after it or later bars before it. Other bars keep theirs.
function recordBar(k: number) {
  if (!audio.src || !activeTrack) { toast(tx('Add a practice track first.')); return false; }
  const sc = viewsOf(piece).sv!.score, { bars, seq } = recBarPlan(), b = bars[k], old = piece.bars || [], at = new Map(tapBars(sc, bars, old).map((j, i): [BarTime, number] => [old[i], j]));
  const t = Math.max(0, Math.round(nowMs() - (audio.paused ? 0 : offsetMs * (speed / 100))));
  // Going back after a bar timed just before is a repeat: the times of the time through before it stay.
  const last = barRun && barRun.t < t ? barRun : null, back = !!last && last.k > k;
  const len = seq.reduce<typeof seq[0] | null>((m, s) => !m || Math.abs(s.t - t) < Math.abs(m.t - t) ? s : m, null)?.len || 2000;
  const was = old.filter(o => at.get(o) === k && Math.abs(o.t - t) < 4 * len && (!back || o.t > last!.t)).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
  const keep = old.filter(o => {
    const j = at.get(o)!; if (o === was) return false; if (j < 0) return true;
    if (was && ((j > k && o.t >= was.t && o.t <= t) || (j < k && o.t <= was.t && o.t >= t))) return false;
    return !(last && !back && o.t > last.t && o.t < t && (j <= last.k || j >= k));
  });
  pushUndo(); takeActive = false;
  setBarTimes(piece, [...keep, barTimeAt(sc, b, t)]);
  if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
  recMoved = null; barRun = { t, k, gap: last && k === last.k + 1 ? t - last.t : undefined }; barGoal = null; lastUserScroll = 0;
  barsChanged();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
  return true;
}
function barsChanged() { savePiece(); navSoon(); renderDots(); highlight(true); }
// A tap on a page while recording bars.
function tapRecBar(pg: HTMLElement, e: UiEvent) {
  const r = pg.getBoundingClientRect(), key = barKeyAt(piece.score!, +pg.dataset.p!, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  const { bars } = recBarPlan(), k = key ? bars.findIndex(b => `${b.n}:${b.si}:${b.i}` === key) : -1;
  if (k < 0) return toast(tx('No bar was found here. Bar › Detect looks for the bars of a page.'), 4000);
  if (!audio.paused) timeBarNow(k); else if (goalBar(bars) === k) dropGoal(); else setGoal(k);
}
function timeBarNow(k: number) { const t = nowMs(), name = recBarName(recBarPlan().bars[k]); if (recordBar(k)) toast(name + ' · ' + fmt(t, true)); }
// A tap on a time on the page while recording bars (Dan 2026-12-28): the music plays from there, and nothing is timed or picked. An
// estimate, and the target's own time, start a little earlier. Of several estimates (times through), the one nearest to the player.
function tapRecTime(k: number, ts: { t: number; pt?: boolean }[], known = !!ts[0].pt) {
  const now = nowMs(), to = known ? ts[0] : ts.reduce((m, o) => Math.abs(o.t - now) < Math.abs(m.t - now) ? o : m);
  seekKeepGoal(Math.max(0, to.t - (known && goalBar(recBarPlan().bars) !== k ? 0 : ls.get('recLead')))); recStop = null;
  if (audio.paused) audio.play().catch(() => {});
}

// Where the music was stopped while recording bars. Started again right there, it goes back a little; not after a seek.
let recStop: number | null = null;
function recRewind() {
  const at = recStop, t = nowMs(); recStop = null;
  if (at == null || !recBars() || Math.abs(t - at) > 60 || t > audio.duration * 1000 - 60) return;
  seekKeepGoal(Math.max(0, t - ls.get('recLead')));
}

/* ---------- The tools in the second toolbar while recording bars (Dan 2026-12-28) ---------- */
// The time they change: the one just moved while the player is near it, else the target's, else the last one recorded before the player.
let recMoved: number | null = null;   // its time
function recSel(t: number): { k: number; o?: BarTime } {
  const l = piece.bars || [], at = recBarPlan().taps, goal = goalBar(recBarPlan().bars), near = (k: number) => l.filter((_, i) => at[i] === k).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
  if (goal >= 0) return { k: goal, o: near(goal) };
  let i = recMoved == null || Math.abs(recMoved - t) > 3000 ? -1 : l.findIndex(o => o.t === recMoved);
  if (i < 0) l.forEach((o, j) => { if (at[j] >= 0 && o.t <= t && (i < 0 || o.t > l[i].t)) i = j; });
  return i < 0 ? { k: -1 } : { k: at[i], o: l[i] };
}
function syncRecTools({ k, o } = recSel(nowMs())) {
  const b = recBarPlan().bars[k];
  $('#recSel').textContent = b ? recBarName(b) + ' ' + (o ? fmt(o.t, true) : '–') : tx('No time yet');
  for (const id of ['#recEarly', '#recLate', '#recClear']) $(id).disabled = !o;
  $('#recFollow').setAttribute('aria-pressed', String(ls.get('recFollow')));
}
function moveRecTime(d: number | null) {
  const { k, o } = recSel(nowMs()), run = barRun; if (!o) return;
  const name = recBarName(recBarPlan().bars[k]), t = Math.max(0, o.t + (d || 0)); recMoved = d == null ? null : t;
  editBarTime(o, d); if (d != null && run) barRun = run.t === o.t ? { ...run, t } : run;
  if (d == null) toast(tx('Removed the time of {bar}. Undo brings it back.', { bar: name })); recTick(nowMs(), true);
}
$('#recEarly').onclick = () => moveRecTime(-100); $('#recLate').onclick = () => moveRecTime(100); $('#recClear').onclick = () => moveRecTime(null);
$('#recFollow').onclick = () => { ls.set('recFollow', !ls.get('recFollow')); lastUserScroll = 0; if (audio.paused) followOk.clear(); recTick(nowMs(), true); };
// A look at the bar playing. The score then stays there when it doesn't follow, or a target waits.
$('#recJump').onclick = () => {
  const t = nowMs(), { seq, bars } = recBarPlan(), k = seq.findLast(s => s.t <= t)?.k ?? recNow(t).next, b = bars[k]; if (!b) return;
  lastUserScroll = 0; bringPoint({ page: b.n, pt: barSpotPt(piece.score!, b) });
};

/* ---------- One bar's times (Bar tab › Start time) ---------- */
const recIndex = (x: { n: number; home: number; i: number }) => recBarPlan().bars.findIndex(b => b.n === x.n && b.si === x.home && b.i === x.i);
function barTimesOf(x: { n: number; home: number; i: number }) { const k = recIndex(x), l = piece.bars || [], at = tapBars(piece.score!, recBarPlan().bars, l); return l.filter((_, i) => at[i] === k); }
const barTimeText = (x: { n: number; home: number; i: number }) => { const l = barTimesOf(x); return l.length ? fmt(l[0].t, true) + (l.length > 1 ? ' +' + (l.length - 1) : '') : ''; };
function recordBarAt(x: { n: number; home: number; i: number }) { const k = recIndex(x); barRun = null; if (k >= 0) recordBar(k); }
// d: how far to move it, in ms; null takes it off.
function editBarTime(o: BarTime, d: number | null) {
  pushUndo(); takeActive = false; barRun = null;
  setBarTimes(piece, (piece.bars || []).flatMap(b => b !== o ? [b] : d == null ? [] : [{ ...b, t: Math.max(0, b.t + d) }]));
  barsChanged();
}
function clearBarTimes() {
  const n = piece.bars?.length || 0; pushUndo(); takeActive = false; barRun = null; setBarTimes(piece, null); barsChanged();
  toast(txn('Removed the times of {n} bars. Undo brings them back.', n));
}
