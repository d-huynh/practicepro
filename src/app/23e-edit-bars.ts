/* ---------- Bars by hand (PDF-9, Dan 2026-12-26) ----------
   Where Detect missed a barline, saw one too many or put it in the wrong place: a picked bar (Bar tab) can be split, joined with
   the bar beside it, and its two barlines can be dragged. What moves with the bars: the ones that don't count (nc), sections,
   keys, meters and tempos (mt), and the times tapped for them (piece.bars).
   sy.be = { add, del }: page x of the barlines set and taken away by hand. Detecting again keeps both. */
const BAR_NEAR = 0.006, BAR_MIN = 0.012;   // page widths: the same barline; the narrowest bar
const nearX = (l: number[] | undefined, x: number) => !!l?.some(v => Math.abs(v - x) < BAR_NEAR);
function markBarEdit(sy: StaffSystem, add: number[], del: number[]) {
  const be = { add: sy.be?.add || [], del: sy.be?.del || [] };
  be.add = [...be.add.filter(x => !nearX(del, x) && !nearX(add, x)), ...add].sort((a, b) => a - b);
  be.del = [...be.del.filter(x => !nearX(add, x)), ...del.filter(x => !nearX(be.del, x))].sort((a, b) => a - b);
  sy.be = be;
}
// Bars found again: the barlines set by hand in the system that was there (o) come back, those taken away stay away.
function keepBarEdits(sy: StaffSystem, o: StaffSystem | undefined) {
  if (!o?.be) return;
  sy.be = structuredClone(o.be);
  const { add, del } = sy.be, found = sy.bars?.length! > 1 ? [...sy.bars!.filter(x => !nearX(del, x) && !nearX(add, x)), ...add].sort((a, b) => a - b) : o.bars;
  if (found) sy.bars = [...found];
}
// The systems of page n that system si stands for one with (sameSystems): their bars change together.
function barGroup(sc: Score, n: number, si: number) { const as = sameSystems(sc, n); return { home: as[si], list: pageSystems(sc, n).filter((_, i) => as[i] === as[si]) }; }
// The tapped times of every timing of the song, the one in use first.
const allBarTimes = () => [piece.bars || null, ...storedSets().map(s => s.bars || null)];
function setAllBarTimes(l: (BarTime[] | null)[]) { setBarTimes(piece, l[0]); storedSets().forEach((s, i) => { if (l[i + 1]) s.bars = l[i + 1]!; else delete s.bars; }); }

type BarEdit = { split: number; x: number } | { join: number } | { move: number; x: number };
/* One change of the bars of system si on page n, one undo step.
   split: bar number split gets a barline at x. join: barline number join goes (bars join - 1 and join become one).
   move: barline number move goes to x. */
function editBars(n: number, si: number, e: BarEdit) {
  const sc = piece.score!, { home, list } = barGroup(sc, n, si), b0 = list[0].bars!, dx = 'move' in e ? e.x - pageSystems(sc, n)[si].bars![e.move] : 0;
  // Which bar each tapped time belongs to, while the bars are still as they were.
  const was = allBarTimes(), of = was.map(l => l?.map(o => { const k = o.page === n ? barKeyAt(sc, n, o.pt[0], o.pt[1])?.split(':') : null; return k && +k[1] === home ? +k[2] : -1; }));
  // Bar k after the change; null = its barline is gone.
  const to = (k: number) => 'split' in e ? (k > e.split ? k + 1 : k) : 'join' in e ? (k === e.join ? null : k > e.join ? k - 1 : k) : k;
  editSystems(() => {
    for (const sy of list) {
      const b = [...sy.bars!];
      if ('split' in e) { b.splice(e.split + 1, 0, r3(e.x)); markBarEdit(sy, [r3(e.x)], []); }
      else if ('join' in e) { const [x] = b.splice(e.join, 1); markBarEdit(sy, [], [x]); }
      else { const x = b[e.move]; b[e.move] = r3(x + dx); markBarEdit(sy, [b[e.move]], [x]); }
      sy.bars = b; barEnds(sy, n, true);
      if (sy.nc) {
        const off = new Set(sy.nc), nc = b.slice(1).map((_, i) => i).filter(i => {
          if ('split' in e) return off.has(i > e.split ? i - 1 : i);
          if ('join' in e) return i === e.join - 1 ? off.has(i) && off.has(i + 1) : off.has(i >= e.join ? i + 1 : i);
          return off.has(i);
        });
        if (nc.length) sy.nc = nc; else delete sy.nc;
      }
      // A joined bar keeps what its two parts had; where both had something, the first one's. A length of its own is gone after
      // a split or a join.
      if (sy.mt) { const mt: BarMark[] = [], cut = 'split' in e ? [e.split] : 'join' in e ? [e.join - 1, e.join] : []; for (const m of sy.mt) { const o = { ...m }; if (cut.includes(o.i)) { delete o.len; if (Object.keys(o).length < 2) continue; } const i = to(o.i) ?? o.i - 1, same = mt.find(x => x.i === i); if (same) Object.assign(same, { ...o, ...same }); else mt.push({ ...o, i }); } if (mt.length) sy.mt = mt; else delete sy.mt; }
    }
    if (!was.some(Boolean)) return;
    const b = list[0].bars!;
    setAllBarTimes(was.map((l, s) => l && l.flatMap((o, i) => { const k = of[s]![i]; if (k < 0) return [o]; const j = to(k); return j == null ? [] : [{ ...o, pt: [Math.round((b[j] + b[j + 1]) / 2 * 1e4) / 1e4, o.pt[1]] }]; })));
  }, () => ({ tb: [was, allBarTimes()] }));
  if (b0.length !== list[0].bars!.length || was.some(Boolean)) navSoon();
}
// Split the picked bar where it was tapped (else in its middle): at the printed barline there, when one can be seen nearby.
let barBusy = false;
async function splitBar() {
  const x = pickedBar(), sy = pickedSys(); if (!x || !sy || barBusy) return;
  const b = sy.bars!, a = b[x.i] + BAR_MIN, z = b[x.i + 1] - BAR_MIN;
  if (z <= a) return toast(tx('This bar is too narrow to split.'));
  const tap = stTap?.n === x.n && stTap.x > a && stTap.x < z ? stTap.x : (a + z) / 2;
  let at = null; barBusy = true;
  try { at = await printedBarline(x.n, sy, tap, a, z); } catch {} finally { barBusy = false; }
  if (pickedSys() !== sy || sy.bars !== b || barPick.i !== x.i) return;   // changed meanwhile
  stTap = null; editBars(x.n, x.si, { split: x.i, x: at ?? tap });
  toast(tx('Bar split. Drag its barline to move it.'), 3500);
}
function joinBar() {
  const x = pickedBar(), sy = pickedSys(); if (!x || !sy || sy.bars!.length < 3) return;
  const j = x.i + 2 < sy.bars!.length ? x.i + 1 : x.i;   // the last bar joins the one before it
  barPick = { ...barPick, i: j - 1 }; editBars(x.n, x.si, { join: j });
}
// The barline printed nearest to x, between a and z: a column dark from the top line to the bottom line of at least three
// quarters of the staves. Read off the page as Detect reads it.
async function printedBarline(n: number, sy: StaffSystem, x: number, a: number, z: number) {
  if (!isPages()) return null;
  const r = await straightGray(n); if (!r) return null;
  const { gray, w: W, h: H } = r.g.straight.g, reach = 0.015, st = sy.staves.filter(linesOk).map(s => staffLines(s).map(v => Math.round(v * H))); if (!st.length) return null;
  const dark = (c: number) => st.filter(([t, b]) => { let k = 0; for (let y = t; y <= b; y++) { const i = y * W + c; if (gray[i] < 150 || gray[i - 1] < 150 || gray[i + 1] < 150) k++; } return k >= (b - t + 1) * 0.95; }).length >= st.length * 0.75;
  const lo = Math.max(1, Math.round(Math.max(a, x - reach) * W)), hi = Math.min(W - 2, Math.round(Math.min(z, x + reach) * W)), at = Math.round(x * W);
  let best: number | null = null;
  for (let c = lo; c <= hi; c++) {
    if (!dark(c)) continue;
    let e = c; while (e < hi && dark(e + 1)) e++;
    const mid = (c + e) / 2; if (e - c < 0.006 * W && (best == null || Math.abs(mid - at) < Math.abs(best - at))) best = mid;
    c = e;
  }
  return best == null ? null : r3(best / W);
}
// A system in which no bars were found: one bar from end to end, to be split by hand. Its ends are those of the song's other systems.
let barless: { n: number; si: number } | null = null;
function addBars(n: number, si: number) {
  const sc = piece.score!, c = cropOf(sc, n), other = [...pageSystems(sc, n), ...Object.values(sc.systems || {}).flat()].find(o => o.bars?.length! > 1)?.bars;
  const b = [r3(other?.[0] ?? c.l), r3(other?.at(-1) ?? c.r)];
  barless = null; barPick = { n, si, i: 0 };
  editStaff(n, si, (_: Staff[], sy: StaffSystem) => { sy.bars = b; markBarEdit(sy, b, []); });
  toast(tx('Tap where a barline is, then Split.'), 4000);
}

/* The barlines of the picked bar: drag sideways. */
let barHx: { el: HTMLElement; pick: HTMLElement; pg: HTMLElement; n: number; si: number; j: number; x: number; at: number; lo: number; hi: number; x0: number; id: number; moved: boolean } | null = null;
function barHandles(sy: StaffSystem, i: number, top: number, bot: number) {
  return [i, i + 1].map(j => h('button', { type: 'button', class: 'barhx', 'data-j': j, 'aria-label': tx('Barline: drag it sideways'), style: `left:${sy.bars![j] * 100}%;top:${top * 100}%;height:${(bot - top) * 100}%` }));
}
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const el = e.target.closest<HTMLElement>('.barhx'), sy = pickedSys(); if (!el || !sy || !staffOn() || e.button > 0) return;
  const j = +el.dataset.j!, b = sy.bars!, pg = el.closest<HTMLElement>('.page')!;
  barHx = { el, pick: pg.querySelector<HTMLElement>('.sybarpick')!, pg, n: barPick.n, si: barPick.si, j, x: b[j], at: b[j], lo: j ? b[j - 1] + BAR_MIN : 0, hi: j + 1 < b.length ? b[j + 1] - BAR_MIN : 1, x0: e.clientX, id: e.pointerId, moved: false };
  e.preventDefault(); e.stopPropagation();
  try { el.setPointerCapture(e.pointerId); } catch {}
}, true);
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = barHx; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  d.at = Math.min(d.hi, Math.max(d.lo, d.x + (e.clientX - d.x0) / d.pg.getBoundingClientRect().width));
  d.el.style.left = d.at * 100 + '%'; d.pg.querySelector('.stctx')?.remove();   // back when it is let go
  const b = pickedSys()?.bars, i = barPick?.i; if (!b || !d.pick) return;
  const [l, r] = [i, i + 1].map(k => k === d.j ? d.at : b[k]); d.pick.style.left = l * 100 + '%'; d.pick.style.width = (r - l) * 100 + '%';
}, true);
const barHxDrop = (e: UiEvent) => {
  const d = barHx; if (!d || e.pointerId !== d.id) return;
  barHx = null; ptDragEnd = stMoved = Date.now(); e.stopPropagation();
  if (!d.moved) return;
  if (e.type === 'pointercancel' || Math.abs(d.at - d.x) < 0.0005) return renderStaves();
  editBars(d.n, d.si, { move: d.j, x: d.at });
};
scoreEl.addEventListener('pointerup', barHxDrop, true); scoreEl.addEventListener('pointercancel', barHxDrop, true);
