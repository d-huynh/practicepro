/* ---------- Point tab: how many points have a time, going through them, and clearing (Dan 2026-12-28) ----------
   The first button of the Point tools shows the time of the selected point and how many points have one. Its menu lists the
   points and picks which of them Previous and Next in the player go through: all, those with a time, or those without. */
type PointSet = 'all' | 'timed' | 'untimed';
let ptWalk: { id: string; set: PointSet } | null = null;   // for this song, until the app is closed
// The times of a point that the part being edited follows, earliest first (a repeat can give it several).
const ptTimes = (q: Point) => piece.anchors.filter(a => a.pid === q.id && forPart(a, curPart(), null)).sort(byT);
const hasTime = () => { const p = curPart(), s = new Set<string>(); for (const a of piece.anchors) if (a.pid && forPart(a, p, null)) s.add(a.pid); return s; };
// The points Previous and Next go through, by index. Nothing left of the chosen kind: all of them.
function walkSet(): { set: PointSet; list: number[] } {
  const pts = points(), all = pts.map((_, i) => i), set = ptWalk?.id === piece.id ? ptWalk.set : 'all', has = set === 'all' ? null : hasTime();
  const list = has ? all.filter(i => has.has(pts[i].id) === (set === 'timed')) : all;
  return list.length ? { set, list } : { set: 'all', list: all };
}
function syncPointList(q: Point | null | undefined) {
  const b = $('#ptListBtn'), m = points().length, n = m ? hasTime().size : 0, ts = q ? ptTimes(q) : [];
  b.disabled = !m;
  const est = q && !ts.length ? pointEst(q) : null, time = est != null ? '~' + fmt(est, true) : ts.length ? fmt(ts[0].t, true) + (ts.length > 1 ? ' +' + (ts.length - 1) : '') : '', count = txn('{n} of {m} points have a time', n, { m });
  setTool(b, [q ? time || (narrow.matches ? '–' : tx('No time')) : '', narrow.matches ? n + '/' + m : tx('{n} of {m} timed', { n, m })].filter(Boolean).join(narrow.matches ? '\n' : ' · ') + ' ▾', null,   // phones: the count under the time
    [q ? tx('Point {n}', { n: selPoint! + 1 }) + ': ' + (time || tx('No time')) : '', count].filter(Boolean).join('. '));
}
function pointListMenu(btn: HTMLButtonElement) {
  const pts = points(), has = hasTime(), n = pts.filter(q => has.has(q.id)).length, { set, list } = walkSet(), many = pageNums().length > 1;
  const pick = (s: PointSet, label: string, c: number) => [`${label} (${c})`, () => { if (!c) return toast(s === 'timed' ? tx('No point has a time yet.') : tx('Every point has a time.')); ptWalk = { id: piece.id, set: s }; pointListMenu(btn); }, set === s];
  const row = (i: number) => {
    const q = pts[i], ts = ptTimes(q);
    return h('span', { class: 'pgrow' + (i === selPoint ? ' cur' : '') }, tx('Point {n}', { n: i + 1 }) + (many ? ' · ' + tx('Page {page}', { page: q.page + 1 }) : ''), h('small', {}, ts.length ? ts.map(a => fmt(a.t, true)).join(' · ') : (e => e == null ? '–' : '~' + fmt(e, true))(pointEst(q))));
  };
  toolMenu(btn, [pick('all', tx('All points'), pts.length), pick('timed', tx('With a time'), n), pick('untimed', tx('Without a time'), pts.length - n), null, ...list.map(i => [row(i), () => goPoint(i)])],
    tx('Choose which points to list. Previous and Next in the player go through the same ones. Tap a point to go to it.'));
}
$('#ptListBtn').onclick = (e: UiEvent) => pointListMenu(e.currentTarget as HTMLButtonElement);

/* Clear on the Point tab: only the times, or the points themselves, for this page, from this page on or all pages. A locked page
   counts too: the lock is about Detect. With only the timed or the untimed points chosen in the list (walkSet), only those are
   cleared (Dan 2026-12-30). A line of text on a point shares its time, so that goes as well. One Undo step. */
const clearsTime = (a: Anchor) => !!a.pid && (!editFor || editsTiming(a));   // All is being edited: also the times of single parts
function pointClearMenu(btn: HTMLButtonElement, n: number) {
  const pts = points(), many = pageNums().length > 1, timed = new Set(piece.anchors.filter(clearsTime).map(a => a.pid)), { set, list } = walkSet();
  // Without a time: not for another voice or in another track's own timing either, so no recorded time is lost.
  const any = new Set([...piece.anchors, ...storedSets().flatMap(s => s.sheet || [])].map(a => a.pid)), chosen = set === 'all' ? pts : list.map(i => pts[i]).filter(q => set === 'timed' || !any.has(q.id));
  const names = { all: ['Points on this page ({n})', 'Points from this page on ({n})', 'All points ({n})'], timed: ['Points with a time on this page ({n})', 'Points with a time from this page on ({n})', 'All points with a time ({n})'],
    untimed: ['Points without a time on this page ({n})', 'Points without a time from this page on ({n})', 'All points without a time ({n})'] }[set];
  const on: [(p: number) => boolean, string, string][] = [...(many ? [[p => p === n, 'Times on this page ({n})', names[0]], [p => p >= n, 'Times from this page on ({n})', names[1]]] as [(p: number) => boolean, string, string][] : []), [() => true, 'All times ({n})', names[2]]];
  const items = (times: boolean) => on.map(([ok, t, p]) => {
    const l = (times ? pts : chosen).filter(q => ok(q.page) && (!times || timed.has(q.id)));
    return [tx(times ? t : p, { n: l.length }), () => l.length ? times ? clearPointTimes(l) : clearPoints(l) : toast(tx('Nothing to clear there.'))];
  });
  toolMenu(btn, set === 'untimed' ? items(false) : [...items(true), null, ...items(false)], set === 'untimed' ? tx('Take away the points without a time, as chosen in the list of points. Points with a time stay.') : tx('Clear only the times, or take the points away. Clearing times also clears them on the lines of text linked to the points.'));
}
function clearPointTimes(l: Point[]) {
  const ids = new Set(l.map(q => q.id)), out = new Set(piece.anchors.filter(a => clearsTime(a) && ids.has(a.pid!)));
  const shared = new Set([...out].map(a => a.id).filter(Boolean)), keep = (a: Anchor) => !out.has(a) && !(a.id && shared.has(a.id));
  takeActive = false; stay();
  editPoints(() => { piece.anchors = piece.anchors.filter(keep); if (piece.alt?.anchors) piece.alt.anchors = piece.alt.anchors.filter(keep); });
  afterClear(); toast(txn('Cleared the times of {n} points. Undo brings them back.', l.length), 4200);
}
function clearPoints(l: Point[]) {
  const ids = new Set(l.map(q => q.id)), sel = points()[selPoint!]?.id;
  takeActive = false; stay();
  editPoints((list: Point[]) => { const rest = list.filter(q => !ids.has(q.id)); list.splice(0, list.length, ...rest); const i = rest.findIndex(q => q.id === sel); selPoint = i < 0 ? null : i; });
  afterClear(); toast(txn('Removed {n} points. Undo brings them back.', l.length), 4200);   // times of theirs that no line has stay as unlinked times (renumberLinks)
}
const stay = () => { if (audio.paused) lastUserScroll = compUserScroll = Date.now(); };   // the views stay where they are
function afterClear() { curIdx = -2; compIdx = -2; tick(); navSoon(); }
