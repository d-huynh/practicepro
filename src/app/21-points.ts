const isPages = () => !!piece?.score && piece.score.kind !== 'lyrics';
const points = () => (isPages() && piece.score!.points) || [];
let selPoint: number | null = null, pointsUndo: string[] = [], pointsRedo: any = [];
// Point editing (Edit › score toolbar › Point, like Margins and Systems): numbers can be picked and dragged. Taps on the
// page place points only while its Add button is on (Dan 2026-12-24); it goes off with the tab. Video-only pieces' Points
// mode is always on, and starts with Add on.
let ptEdit = false, ptAdd = false;
const adding = () => ptOn() && ptAdd;
const ptOn = () => isPages() && !staffOn() && (mode === 'points' || (mode === 'sync' && ptEdit));
function updatePointsHint() {
  const n = points().length;
  if (ptOn() && !ptAdd) $('#hint').textContent = n ? tx('Tap a number to select it, drag it to move it. To add points, tap Add.') : tx('To add points, tap Add.');
  else if (ptOn()) $('#hint').textContent = n
    ? tx('Tap the page to add a point. It is numbered after the closest point to its left. Tap a number to select it, drag it to move it.')
    : tx('Tap the page to add points');
  updatePointCtx();
}
// The selected point's bar number, counted across the whole score (every page, top to bottom, in order), not
// just within its own system. Uses each system's detected bars (sy.bars); null when some system before it, or
// its own, has none detected, since the running count would then be wrong.
function pointBar(sc: Score | null | undefined, q: Point) {
  const pages = Object.keys(sc?.systems || {}).map(Number).sort((a, b) => a - b);
  let ok = true, cur = null;
  outer: for (const n of pages) {
    for (const sy of pageSystems(sc, n).slice().sort((a, b) => sysTop(a) - sysTop(b))) {
      if (n === q.page && sy === systemAt(sc, n, q.pt[1], q.pt[0])) { cur = sy; break outer; }
      if (!sy.bars) ok = false;
    }
  }
  if (!ok || !cur?.bars || cur.bars.length < 2) return null;
  const x = q.pt[0], bars = cur.bars, nums = barNums(sc).get(cur);
  for (let i = 0; i < bars.length - 1; i++) if (x <= bars[i + 1]) return nums[i];
  return nums.at(-1);
}
// The score toolbar (Dan, Dec 22): Page, Point, Bar and Systems show where you are; a tap on one turns its editing on
// and shows its tools in a second bar, with Undo and Redo at the right. A second tap turns it off again.
// Page is the page in view (what its tools work on), Point the selected point and Bar the bar it is in.
// Point = adding and moving points; the other three work on the systems drawn on the pages.
let staffTab = 'systems';   // which of page / bar / systems / lyrics is open while the systems are shown
const barTab = () => staffOn() && staffTab === 'bar';   // the bars are edited
// Where the bars and the points with a time are shown together (Show › Points with times): the Bar tab, and recording bars.
const barsView = () => barTab() || (recBars() && !staffOn()), timedPts = () => barsView() && stShow('pts');
const lyricsTab = () => staffOn() && staffTab === 'lyrics';   // only the lines of text are edited
const ctxOn = () => isPages() && (mode === 'points' || mode === 'sync');
// Icon + short label of a toolbar button; `name` is the full name for screen readers.
function setTool(b: any, label: string, icon?: string | null | undefined, name?: string) {
  const l = b.querySelector('.tl'), u = b.querySelector('use');
  if (l.textContent !== label) l.textContent = label;
  if (icon && u.getAttribute('href') !== '#i-' + icon) u.setAttribute('href', '#i-' + icon);
  if (name) b.setAttribute('aria-label', name);
}
const pageNums = () => [...new Set<number>([...scoreEl.querySelectorAll('.page')].map(pg => +pg.dataset.p))];
const narrow = matchMedia('(max-width: 420px)');
const activeTab = () => !ctxOn() ? null : staffOn() ? staffTab : ptOn() ? 'point' : null;
// Edit opens again with the tool used last in this song: a tab, 'crop', or none (Dan 2026-12-28). Only until the app is
// closed: never stored, never part of the song. Add, Draw and full screen start off, so a tap changes nothing by surprise.
const lastTool = new Map<string, string | null>();
function openTool(tool: string | null | undefined) {
  if (!tool) return;
  if (isPages()) { if (tool === 'crop') setMode('crop'); else if (tool !== activeTab()) setTab(tool); return; }
  // The text is being edited, with the PDF beside it: the tool shows once the PDF is tapped.
  if (tool === 'point') ptEdit = true; else { staffTab = tool === 'crop' ? 'page' : tool; staffEdit = true; }
}
function updatePointCtx() {
  const on = ctxOn(), tab = activeTab();
  if (ptMenu && !ptOn()) closePtMenu();
  if (on || mode === 'crop') lastTool.set(piece.id, on ? tab : 'crop');
  $('#tabRow').hidden = !on; const tools = recTools() ? 'rec' : tab; $('#ptCtxRow').hidden = !tools;
  if (!on) return;
  const pts = points(), q = selPoint != null ? pts[selPoint] : null, bar = barPick ? pickedBar()?.num : q && pointBar(piece.score, q);
  const page = pageInView()?.n ?? q?.page ?? 0, locked = pageLocked(page);
  // Only the open tab is spelled out ("Point 2"); the others show their icon and number. With no point or bar
  // picked they read Points and Bars (Dan).
  const nums = pageNums(), many = nums.length > 1;
  for (const [k, key, n, icon] of [['page', 'Page {n}', page + 1, locked ? 'lock' : 'page'], ['point', 'Point {n}', q ? selPoint! + 1 : null], ['bar', 'Bar {n}', bar ?? null]]) {
    const none = n == null, name = none ? (k === 'bar' ? tx('Bars') : tx('Points')) : tx(key, { n });
    setTool($(`#tabRow [data-tab="${k}"]`), tab === k && k === 'page' && many ? (narrow.matches ? ((name + nums.length).length > 7 ? n : name) + '/' + nums.length : tx('Page {n} of {m}', { n, m: nums.length })) : tab === k || none ? name : String(n), icon, k === 'page' && locked ? name + ' 🔒' : name);
  }
  for (const b of $('#tabRow').querySelectorAll('.tab')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  for (const b of $('#ctxScroll').children) b.hidden = !tools || !b.dataset.for.split(' ').includes(tools) || (b.id === 'syOddBtn' && !odd.length);
  $('#ptCtxRow').dataset.tab = tools || ''; $('#ptUndoBtn').hidden = $('#ptRedoBtn').hidden = tools === 'rec'; if (tools === 'rec') syncRecTools(); $('#ptCtxRow').classList.toggle('many', many);
  const open = nums.filter(n => !pageLocked(n)).length;
  if (!many) $('#ctxPagesBtn').hidden = true;
  // Phones: only how many are unlocked, with the open lock.
  setTool($('#ctxPagesBtn'), (narrow.matches ? open : open ? tx('{n} unlocked', { n: open }) : tx('All locked')) + ' ▾', narrow.matches ? 'unlock' : 'page', txn('{n} of {m} pages unlocked. Show the list of pages.', open, { m: nums.length }));
  setTool($('#stAddBtn'), narrow.matches ? tx('Staves') : tx('Add staves'), null, tx('Add staves'));
  setTool($('#ctxLockBtn'), (locked ? tx('Unlock') : tx('Lock')) + (many ? ' ▾' : ''), locked ? 'unlock' : 'lock', locked ? tx('Unlock') : tx('Lock'));
  $('#ctxLockBtn').title = locked ? tx('Locked: Detect leaves this page alone') : tx('Lock this page so Detect leaves it alone');
  $('#ptAddBtn').setAttribute('aria-pressed', String(adding())); main.classList.toggle('ptadd', adding());
  $('#ptDelBtn').disabled = !q; $('#ptSecBtn').disabled = !barPick && !q;
  $('#ptSecBtn').title = tx('Start a new section at the picked bar');
  $('#ptDelBtn').setAttribute('aria-label', q ? tx('Remove point {n}', { n: selPoint! + 1 }) : tx('Remove point'));
  $('#barOffBtn').setAttribute('aria-pressed', String(!!barSel)); $('#barCutBtn').setAttribute('aria-pressed', String(barCut)); $('#lyDrawBtn').setAttribute('aria-pressed', String(stDraw)); $('#lySnapBtn').setAttribute('aria-pressed', String(lySnapOn()));
  if (barArm && (tab !== 'bar' || (barArm.pages.length === 1 && barArm.pages[0] !== page))) disarmBars();
  $('#ptUndoBtn').disabled = !pointsUndo.length; $('#ptRedoBtn').disabled = !pointsRedo.length;
  if (!barArm) setTool($('#barDetectBtn'), tx('Detect') + (many ? ' ▾' : ''), 'wand', tx('Detect bar numbers'));
  setTool($('#ctxClearBtn'), tx('Clear') + ' ▾', tab === 'point' ? 'eraser' : 'trash', tx('Clear'));
  $('#ctxClearBtn').title = tab === 'point' ? tx('Clear the times of points, or remove points') : tx('Take away what was detected, to draw it by hand');
  if (tab === 'point') { syncPointList(q); $('#ctxClearBtn').disabled = !pts.length; } else $('#ctxClearBtn').disabled = false;
  setTool($('#lyDetectBtn'), tx('Detect') + (many || locked ? ' ▾' : ''), 'wand', tx('Detect lyrics'));
  syncDetectBtn();
}
function setTab(which: string | null | undefined) {
  if (which !== 'bar') barSel = barPick = null;
  stDraw = false;
  if (which === 'point') setPtEdit(true);
  else if (which) { staffTab = which; staffEdit = true; ptEdit = false; renderStaves(); }
  else { staffEdit = false; setPtEdit(false); }
  $('#ctxScroll').scrollLeft = 0; syncLine();   // some tools need whole pages
}
// Where a new point goes in the numbering (Dan, Dec 22): right after the closest point to its left in the same
// system, whatever point is selected. First in its system: after the last point of the row above, or of the page
// before; with nothing before it, it becomes point 1. Where points of a repeat share a spot, the selected one
// counts, else the last. Without a detected system, points within 5% of the page height count as one row.
function pointSlot(list: Point[], page: number, pt: number[]) {
  const sc = piece.score, all = list.map((q: Point, i: number) => ({ i, page: q.page, x: q.pt[0], y: q.pt[1] }));
  const sameRow = (n: number, y1: number, y2: number, x1: number, x2: number) => { const a = systemAt(sc, n, y1, x1), b = systemAt(sc, n, y2, x2); return a || b ? a === b : Math.abs(y1 - y2) <= 0.05; };
  const after = (row: any) => {
    const x = Math.max(...row.map((q: any) => q.x)), near = row.filter((q: any) => x - q.x <= 0.01);
    return (near.find((q: any) => q.i === selPoint) || near.at(-1)).i + 1;
  };
  const here = all.filter((q) => q.page === page), row = here.filter((q) => sameRow(page, q.y, pt[1], q.x, pt[0])), left: any = row.filter((q) => q.x <= pt[0]);
  if (left.length) return after(left);
  let above: any = here.filter((q) => !row.includes(q) && q.y < pt[1]);
  if (!above.length) { const before = all.filter((q) => q.page < page), n = Math.max(...before.map((q) => q.page)); above = before.filter((q) => q.page === n); }
  if (!above.length) return 0;
  const low = above.reduce((a: any, b: any) => b.y > a.y ? b : a);
  return after(above.filter((q: any) => sameRow(low.page, q.y, low.y, q.x, low.x)));
}
function editPoints(fn: any) {
  const lv = viewsOf(piece).lv;
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, links: lv?.score.links, an: piece.anchors, aa: piece.alt?.anchors, loose: piece.loose })); if (pointsUndo.length > 100) pointsUndo.shift();
  if (!piece.score!.points) piece.score!.points = [];
  const ids0 = piece.score!.points.map(q => q.id);
  fn(piece.score!.points); renumberLinks(ids0); deriveLinked(); savePiece(); renderDots(); updatePointsHint(); setMode(mode, true); redrawTextBeside();
}
// The text beside the PDF shows each line's point: after points were added, moved or removed it is drawn again in place.
function redrawTextBeside() { if (editSplit() && piece.alt!.score!.kind === 'lyrics') renderComp({ keep: [compMain.scrollTop, compMain.scrollLeft] }); }
// Text links name points by number ("@3"), so after points are added or removed in the PDF they are renumbered:
// a line linked to point 3 stays on that point. A line whose point was removed goes back to "in order", so the
// lines after it move up. Timings of removed points are kept as loose timestamps.
function renumberLinks(ids0: any[]) {
  const { lv, sv } = viewsOf(piece); if (!sv) return;
  const now = new Map((sv.score.points || []).map((q, i) => [q.id, i])), gone = new Set(ids0.filter((id: string) => !now.has(id)));
  const all = sv.score.points || [], last = ids0.length ? now.get(ids0.at(-1)) : -1, end = last == null ? all.length - ids0.length : last + 1 - ids0.length;   // how far the end of the old list moved
  if (lv?.score.links) lv.score.links = lv.score.links.flatMap(l => {
    if (!(l.point >= 1)) return [l];
    if (l.point > ids0.length) return [{ ...l, point: l.point + end }];   // waits for a point still to come (sectionFromPoint)
    const id = ids0[l.point - 1], i = id == null ? -1 : now.get(id) ?? -1;
    return i < 0 ? [] : [{ ...l, point: i + 1 }];
  });
  if (gone.size) {
    const an = viewAnchors(piece, sv), kept = new Set(lv ? ownOnly(viewAnchors(piece, lv)).map(a => a.id).filter(Boolean) : []);
    piece.loose = [...(piece.loose || []).map(a => gone.has(a.pid) ? { t: a.t } : a), ...an.filter(a => gone.has(a.pid) && !a.via && !kept.has(a.id)).map(a => ({ t: a.t }))].sort((a, b) => a.t - b.t);
    setViewAnchors(piece, sv, an.filter(a => !gone.has(a.pid)));
  }
  vCache = null; compIdx = -2;
}
// Puts the crop and the margins on the pages; in Crop also their frames and handles (21a-crop.ts).
function renderMargins() {
  scoreEl.querySelectorAll('.mg').forEach((e: any) => e.remove());
  const sc = piece?.score; if (!isSheet(sc) || isLine(scoreEl)) return;
  scoreEl.querySelectorAll('.pclip').forEach((clip: HTMLDivElement) => { const pg = clip.querySelector<HTMLElement>('.page'); if (pg) setClip(clip, scrollOf(sc, +(pg as HTMLElement).dataset.p!)); });
  if (scoreEl.classList.contains('pages')) {
    const comp = scoreEl === compEl, box = comp ? compMain : main; let cut = false, fit = false;
    if (!comp) { syncSide(); syncRow(); }
    const ft = paneFit(scoreEl, sc);
    keepPageSpot(box, scoreEl, () => cut = applyCut(scoreEl, sc, cutMode()));
    if (cut && isRow(scoreEl)) keepRowSpot(box, () => sizeRow(scoreEl));
    const s = isFree(box) && !isRow(scoreEl) && scoreEl.style.getPropertyValue('--fit') !== String(ft.f) ? rowSpot(box) : null; fit = applyFit(scoreEl, box, ft.f, ft.l, comp ? compZoom : zoom); if (fit && s) { const x = box.scrollLeft; putRowSpot(box, s); box.scrollLeft = x; }
    if (cut || fit) { if (comp) { if (compPdf) drawCompPdf(++compToken); } else if (pdfDoc) drawPdfPages(++renderToken); }
  }
  if (mode !== 'crop') return;
  scoreEl.classList.toggle('cropprev', cropShow); renderAlignLines(); scoreEl.querySelectorAll('.page').forEach((pg: HTMLElement) => renderCropPage(pg, +pg.dataset.p!));
}
// The shaded part outside a frame. Top and bottom shades sit between the left and right ones.
const shadeCss = (sd: string, c: any) => sd === 'l' ? `width:${c.l * 100}%` : sd === 'r' ? `width:${(1 - c.r) * 100}%`
  : `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;height:${(sd === 't' ? c.t : 1 - c.b) * 100}%`;
const handleCss = (sd: string, c: any) => sd === 'l' || sd === 'r' ? `left:${c[sd] * 100}%` : `top:${c[sd] * 100}%`;
let mgDrag: any = null;
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const hd = e.target.closest<HTMLElement>('.mhandle, .cguide'); if (mode !== 'crop' || !hd || e.button > 0) return;
  const pg = hd.closest<HTMLElement>('.page'), n = +(pg as HTMLElement).dataset.p!;
  const cut = cutOf(piece.score, n), inner = cropFrame === 'margins';
  mgDrag = { hd, pg, n, side: (hd as HTMLElement).dataset.side, inner, lim: inner && cut || NO_CUT, c: inner ? scrollOf(piece.score, n) : { ...NO_CUT, ...structuredClone(cut) }, id: e.pointerId };
  if (cropFrame === 'align') { const at = alignLines(piece.score, n); mgDrag.c.s = at.s; if (mgDrag.side === 'v') mgDrag.c.v = at.v; }
  if (cropShow && cropFrame === 'crop') pg!.parentElement!.classList.add('cutting');   // the hidden part shows while an edge moves
  cropAt = n; syncCropPage(); hd.classList.add('dragging'); e.preventDefault();
  try { hd.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  e.preventDefault();
  const r = d.pg.getBoundingClientRect(), fr = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v * 1000) / 1000));
  const x = fr((e.clientX - r.left) / r.width, d.lim.l, d.lim.r), y = fr((e.clientY - r.top) / r.height, d.lim.t, d.lim.b), sd = d.side;
  if (sd === 'l') d.c.l = Math.min(x, d.c.r - 0.1); else if (sd === 'r') d.c.r = Math.max(x, d.c.l + 0.1);
  else if (sd === 't') d.c.t = Math.min(y, d.c.b - 0.1); else if (sd === 'b') d.c.b = Math.max(y, d.c.t + 0.1);
  d.moved = true;
  if (sd === 'v') { d.c.v = y; d.hd.style.top = y * 100 + '%'; return; }
  if (sd === 's0' || sd === 's1') {   // Crop: where the staves start or end; a page with only short systems moves as a whole
    const s = d.c.s; if (sd === 's1') s[1] = Math.max(x, s[0] + 0.1); else if (s[2]) { s[1] = r3(s[1] + x - s[0]); s[0] = x; } else s[0] = Math.min(x, s[1] - 0.1);
    d.hd.style.left = s[+sd[1]] * 100 + '%'; return;
  }
  d.hd.style.cssText = handleCss(sd, d.c);
  if (d.inner) { d.pg.querySelector('.mframe').style.cssText = frameCss(d.c); return; }
  // Left / right also move the ends of the top and bottom shades and handles.
  for (const s of ['l', 'r', 't', 'b']) { const sh = d.pg.querySelector('.mshade.' + s); if (sh) sh.style.cssText = shadeCss(s, d.c); }
});
const mgDrop = (e: UiEvent) => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  mgDrag = null; d.hd.classList.remove('dragging'); d.pg.parentElement.classList.remove('cutting'); ptDragEnd = Date.now();
  if (d.moved) d.inner ? setMargin(d.n, d.c, d.side) : setCut(d.n, d.c, d.side);
};
scoreEl.addEventListener('pointerup', mgDrop); scoreEl.addEventListener('pointercancel', mgDrop);
// Voice staves (to-do 26): the staff layout belongs to the score's pages, not to points.
// sc.systems = { page: [ { staves: [{ c, p, y, h }] } ] }: the systems of each page, top to bottom, each with its
// staves top to bottom. y = top of a staff's band and h = its height, fractions of the page height.
// A system's bars, when Detect found them: sy.bars = [start, end of bar 1, end of bar 2, …], page x fractions left to
// right at the middle of the system's height (on a tilted scan the lines lean, see barMarks); bar i runs from
// bars[i] to bars[i + 1]. sy.nc = [i, …]: bars that don't count (a pickup, or the rest of a bar split over two lines).
// p = voice letters ('S', 'TB', 'SATB'; '' = piano / no voice). A point (or follow mode) uses the system it sits on.
// Staff kinds: c = 'tr' treble, 'ba' bass, 'pf' piano (a grand staff: one band over both its staves).
// Older pieces kept a copy of the layout on each point (q.staves, y relative to the point); migrateStaves() moves
// those onto the pages, and staffBand() still reads them when a page has no layout.
const STAFF_KINDS = ['tr', 'ba', 'pf'];
const kindName = (c: string) => c === 'ba' ? tx('Bass clef') : c === 'pf' ? tx('Piano') : tx('Treble clef');
const staffKind = (s: Staff) => s.c || (s.p === '' ? 'pf' : s.p === 'B' || s.p === 'TB' ? 'ba' : 'tr');
// dv = divisi of the staff ('1' / '2'): its voices are S1, A1… (absent: the whole part). vs = its part codes when dv can't
// say it (B3, baritone, S1+S2, T2+B1); p has their letters, which is all that versions before 2026-12-23 read. It counts
// only while it fits p, so a change made in such a version wins.
const staffCodes = (s: Staff): string[] => !s.dv && s.vs?.length && normParts(s.vs.map(c => c[0])) === s.p ? s.vs : [...(s.p || '')].map(c => c + (s.dv || ''));
function setStaffCodes(s: Staff, codes: string[]) {
  const l = sortParts(codes), d = new Set(l.map(c => c[1] || '')); s.p = normParts(l.map(c => c[0])); delete s.dv; delete s.vs;
  if (d.size === 1 && '12'.includes([...d][0])) { if (l[0].length > 1) s.dv = l[0][1]; } else if (l.some(c => c.length > 1)) s.vs = l;
}
const staffVoices = (s: Staff) => { const l = staffCodes(s); return l.some(c => c.length > 1) ? l.map(partShort).join('+') : tx(partsLabel(s.p!)); };
// On the page a staff says who sings it, without its clef (Dan); one nobody sings keeps its kind (Piano).
const staffShort = (s: Staff) => s.p ? staffVoices(s) : kindName(staffKind(s));
const staffLabel = (s: Staff) => s.p ? kindName(staffKind(s)) + ' · ' + staffVoices(s) : kindName(staffKind(s));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const sysTop = (sy: StaffSystem) => Math.min(...sy.staves.map((s: Staff) => s.y));
const sysBot = (sy: StaffSystem) => Math.max(...sy.staves.map((s: Staff) => s.y + s.h));
const pageSystems = (sc: Score | null | undefined, n: number) => sc?.systems?.[n] || [];
// The number of every bar of each system, counted across the whole piece in reading order. A bar that doesn't count
// (sy.nc) has the number of the bar before it: a pickup at the start is 0, the second half of a split bar 8 is 8 too.
function barNums(sc: Score | null | undefined) {
  const out = new Map(); let bar = 0;
  for (const n of Object.keys(sc!.systems || {}).map(Number).sort((a, b) => a - b)) for (const sy of sc!.systems![n]) out.set(sy, (sy.bars || []).slice(1).map((_, i: number) => sy.nc?.includes(i) ? bar : ++bar));
  return out;
}
// Bars found again: the ones that didn't count still don't, matched by where they are in the system.
function keepUncounted(sy: StaffSystem, bars: number[] | undefined, nc: any[]) {
  delete sy.nc; if (!nc?.length || !(sy.bars?.length! > 1) || !bars) return;
  const mid = (b: any, i: number) => (b[i] + b[i + 1]) / 2, within = (x: number, b: number[] | undefined, i: number) => x > b![i] && x < b![i + 1];
  const now = sy.bars!.slice(1).map((_, i: number) => i).filter((i: number) => nc.some((o: number) => within(mid(bars, o), sy.bars, i) && within(mid(sy.bars, i), bars, o)));
  if (now.length) sy.nc = now;
}
// The system a spot on a page belongs to: the one it is in, else the nearest within 12% of the page height.
// On a tilted scan the systems slope: with x given, the spot is compared with where the system is at that x.
function systemAt(sc: Score | null | undefined, n: number, y0: number, x?: number) {
  let best = null, bd = 0.12;
  for (const sy of pageSystems(sc, n)) { const y = y0 - lyRise(sy.staves[0], x ?? null), t = sysTop(sy), b = sysBot(sy), d = y < t ? t - y : y > b ? y - b : 0; if (d <= bd) { best = sy; bd = d; } }
  return best;
}
// To-do 66: a tap anywhere on a page in practice goes to the nearest point of the system tapped (the staves and
// the space around them), else to the nearest point on the page. Only the singer's own dots count.
function nearDot(pg: HTMLElement, e: UiEvent, sc: Score | null | undefined) {
  const dots = [...pg.querySelectorAll<HTMLElement>('.dot:not(.other)')]; if (!dots.length) return null;
  const r = pg.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, n = +pg.dataset.p!;
  const at = (d: Element) => [parseFloat((d as HTMLElement).style.left) / 100, parseFloat((d as HTMLElement).style.top) / 100];
  const sy = systemAt(sc, n, y, x), pool = sy ? dots.filter(d => systemAt(sc, n, at(d)[1], at(d)[0]) === sy) : [];
  let best = null, bd = Infinity;
  if (pool.length) for (const d of pool) { const [dx, dy] = at(d), v = Math.abs(dx - x) * r.width + Math.abs(dy - y) * r.height * 0.1; if (v < bd) { bd = v; best = d; } }
  else for (const d of dots) { const [dx, dy] = at(d), v = Math.hypot((dx - x) * r.width, (dy - y) * r.height * 2); if (v < bd) { bd = v; best = d; } }
  return best;
}
