/* ---------- Recording the times of bars (Dan 2026-12-25) ----------
   With the score in focus, recording (●) times its bars: play, and each Next gives the next bar the time it starts at. After
   two bars the others get estimated times (barTimes), so one can go anywhere and time a landmark bar there: a tap on a bar
   while the music plays gives it the time right then; paused, it goes to just before that bar and makes it the next one.
   Only tapped times are stored (piece.bars), for every voice; the estimates follow from them.
   Open Point tab, or no bars found: Next times the points, as before. Text in focus: its lines. */
// The last bar timed, while the player goes on from there (gap = how long the bar before it took, if that was timed too); barGoal: the bar picked to be next, until its estimated time is long past.
let barRun: { t: number; k: number; gap?: number } | null = null, barGoal: { k: number; until: number } | null = null;
const hasBars = (sc: Score | null | undefined) => !!sc?.systems && Object.values(sc.systems).some(l => l.some(sy => sy.bars?.length! > 1));
const barRec = () => mode === 'sync' && isPages() && !ptOn() && !videoOnly() && hasBars(piece.score);
const recBars = () => recOn && barRec();
const barHint = () => recOn ? tx('Press play, then Next as each bar starts. Or scroll to any bar and tap it as it starts.') : tx('Tap ● to time the bars. To add, move or remove points, tap Point.');

// Where the bars start by what is known now, in the order they are played; len = how long the bar lasts.
let recPlan: { key: unknown[]; bars: BarSpot[]; est: BarEst[][]; seq: { t: number; k: number; len: number }[] } | null = null;
function recBarPlan() {
  const an = piece.anchors, key = [piece, piece.score, piece.score!.systems, piece.bars, an, an.length, activeTrack, an.reduce((s, a) => s + a.t, 0)];
  if (recPlan && key.every((x, i) => x === recPlan!.key[i])) return recPlan;
  const { bars, est } = liveBarTimes()!;
  return recPlan = { key, bars, est, seq: est.flatMap((l, k) => bars[k].off ? [] : l.map(e => ({ t: e.t, k, len: e.mq * bars[k].len }))).sort(byT) };
}
// The bar Next times at time t (-1 = past the last one): the one picked; else, a moment after a tap, the bar after that one;
// else the one that is about to start by the estimates, or has just started. Bars that don't count are skipped.
function nextRecBar(t: number) {
  const { bars, seq } = recBarPlan(), from = (k: number) => { while (k < bars.length && bars[k].off) k++; return k < bars.length ? k : -1; };
  if (barGoal && t < barGoal.until) return barGoal.k;
  if (barRun && t >= barRun.t) { const x = seq.find(s => s.k === barRun!.k && s.t === barRun!.t); if (!x || t < x.t + 2.5 * Math.max(x.len, barRun.gap || 0)) return from(barRun.k + 1); }
  const x = seq.find(s => s.t > t - 0.35 * s.len); if (x) return x.k;
  return from(seq.length ? seq.at(-1)!.k + 1 : 0);
}
let recShown = -2, recWas = false, nextBarEl: HTMLElement | null = null;
// Marks the bar Next times, and brings it into view, unless someone scrolled elsewhere: then the score stays there until the
// next bar is timed.
function recTick(t: number, force?: boolean) {
  const on = !!piece && recBars();
  if (on !== recWas) {
    recWas = on; recShown = -2; main.classList.toggle('recbars', on); $('#forBtn').hidden = on;
    if (piece?.score && isPages() && mode === 'sync') { $('#nextBtn').hidden = !points().length && !barRec(); if (barRec()) $('#hint').textContent = barHint(); }
  }
  if (!on) { nextBarEl?.remove(); return; }
  const k = nextRecBar(t); if (k === recShown && !force) return;
  recShown = k;
  const { bars } = recBarPlan(), b = bars[k], pg: HTMLElement | null = b && scoreEl.querySelector(`.page[data-p="${b.n}"]`);
  $('#nextLbl').textContent = b ? recBarName(b) + ' · ' + tx('Page {page}', { page: b.n + 1 }) : tx('End of the score');
  if (!b || !pg) { nextBarEl?.remove(); return; }
  const l = barSystems(piece.score!, b), x0 = l[0].bars![b.i], x1 = l[0].bars![b.i + 1], A = l[0].staves[0], Z = l.at(-1)!.staves.at(-1)!, mid = A.sk?.[0] ?? (x0 + x1) / 2;
  const top = staffLines(A, mid)[0] - 0.004, bot = staffLines(Z, mid)[1] + 0.004;
  nextBarEl ??= h('div', { class: 'barnext', 'aria-hidden': 'true' });
  nextBarEl!.setAttribute('style', `left:${x0 * 100}%;width:${(x1 - x0) * 100}%;top:${top * 100}%;height:${(bot - top) * 100}%` + lySkew(A, pg, x0, x1));
  if (nextBarEl!.parentNode !== pg) pg.append(nextBarEl!);
  if (!lastUserScroll) requestAnimationFrame(() => { if (recBars() && !lastUserScroll && pg.isConnected) follow(pg, true, barSpotPt(piece.score!, b), main, x1, null, true); });
}
const recBarName = (b: BarSpot) => b.off ? tx('Bar not counted') : tx('Bar {n}', { n: b.num });

function recNextBar() {
  const k = nextRecBar(nowMs());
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
  const sc = piece.score!, { bars, seq } = recBarPlan(), b = bars[k], old = piece.bars || [], at = new Map(tapBars(sc, bars, old).map((j, i): [BarTime, number] => [old[i], j]));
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
  barRun = { t, k, gap: last && k === last.k + 1 ? t - last.t : undefined }; barGoal = null; lastUserScroll = 0;
  barsChanged();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
  return true;
}
function barsChanged() { savePiece(); navSoon(); renderDots(); highlight(true); }
// A tap on a page while recording bars.
function tapRecBar(pg: HTMLElement, e: UiEvent) {
  const r = pg.getBoundingClientRect(), key = barKeyAt(piece.score!, +pg.dataset.p!, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  const { bars, seq } = recBarPlan(), k = key ? bars.findIndex(b => `${b.n}:${b.si}:${b.i}` === key) : -1;
  if (k < 0) return toast(tx('No bar was found here. Bar › Detect looks for the bars of a page.'), 4000);
  const name = recBarName(bars[k]);
  if (!audio.paused) { const t = nowMs(); if (recordBar(k)) toast(name + ' · ' + fmt(t, true)); return; }
  // Paused: to a moment before the bar, by the estimates (of several times through, the one nearest to the player).
  const now = nowMs(), to = seq.filter(s => s.k === k).sort((x, y) => Math.abs(x.t - now) - Math.abs(y.t - now))[0];
  if (to) seekTo(Math.max(0, to.t - Math.max(2000, to.len)), true);
  barRun = null; barGoal = { k, until: to ? to.t + 2.5 * to.len : Infinity };
  lastUserScroll = Date.now(); recTick(nowMs(), true);
  toast(tx('{bar} is next. Press play, then Next as it starts.', { bar: name }));
}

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
