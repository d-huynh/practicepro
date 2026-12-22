const isPages = () => !!piece?.score && piece.score.kind !== 'lyrics';
const points = () => (isPages() && piece.score.points) || [];
let selPoint = null, pointsUndo = [], pointsRedo = [];
// Point editing (Edit › score toolbar › Point, like Margins and Systems): only while it is on do taps on the
// page add points and numbers drag; outside it taps never place points. Video-only pieces' Points mode is always on.
let ptEdit = false;
const ptOn = () => isPages() && !staffOn() && (mode === 'points' || (mode === 'sync' && ptEdit));
function updatePointsHint() {
  const n = points().length;
  if (ptOn()) $('#hint').textContent = n
    ? tx('Tap the page to add a point. It is numbered after the closest point to its left. Tap a number to select it, drag it to move it.')
    : tx('Tap the page to add points');
  updatePointCtx();
}
// The selected point's bar number, counted across the whole score (every page, top to bottom, in order), not
// just within its own system. Uses each system's detected bars (sy.bars); null when some system before it, or
// its own, has none detected, since the running count would then be wrong.
function pointBar(sc, q) {
  const pages = Object.keys(sc?.systems || {}).map(Number).sort((a, b) => a - b);
  let ok = true, cur = null;
  outer: for (const n of pages) {
    for (const sy of pageSystems(sc, n).slice().sort((a, b) => sysTop(a) - sysTop(b))) {
      if (n === q.page && sy === systemAt(sc, n, q.pt[1])) { cur = sy; break outer; }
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
let staffTab = 'systems';   // which of page / bar / systems is open while the systems are shown
const ctxOn = () => isPages() && (mode === 'points' || mode === 'sync');
// Icon + short label of a toolbar button; `name` is the full name for screen readers.
function setTool(b, label, icon, name) {
  const l = b.querySelector('.tl'), u = b.querySelector('use');
  if (l.textContent !== label) l.textContent = label;
  if (icon && u.getAttribute('href') !== '#i-' + icon) u.setAttribute('href', '#i-' + icon);
  if (name) b.setAttribute('aria-label', name);
}
const pageNums = () => [...scoreEl.querySelectorAll('.page')].map(pg => +pg.dataset.p);
const narrow = matchMedia('(max-width: 420px)');
const activeTab = () => !ctxOn() ? null : staffOn() ? staffTab : ptOn() ? 'point' : null;
function updatePointCtx() {
  const on = ctxOn(), tab = activeTab();
  $('#tabRow').hidden = !on; $('#ptCtxRow').hidden = !tab;
  if (!on) return;
  const pts = points(), q = selPoint != null ? pts[selPoint] : null, bar = q && pointBar(piece.score, q);
  const page = pageInView()?.n ?? q?.page ?? 0, locked = pageLocked(page);
  // Only the open tab is spelled out ("Point 2"); the others show their icon and number. With no point or bar
  // picked they read Points and Bars (Dan).
  const nums = pageNums(), many = nums.length > 1;
  for (const [k, key, n, icon] of [['page', 'Page {n}', page + 1, locked ? 'lock' : 'page'], ['point', 'Point {n}', q ? selPoint + 1 : null], ['bar', 'Bar {n}', bar ?? null]]) {
    const none = n == null, name = none ? (k === 'bar' ? tx('Bars') : tx('Points')) : tx(key, { n });
    setTool($(`#tabRow [data-tab="${k}"]`), tab === k && k === 'page' && many ? (narrow.matches ? ((name + nums.length).length > 7 ? n : name) + '/' + nums.length : tx('Page {n} of {m}', { n, m: nums.length })) : tab === k || none ? name : String(n), icon, k === 'page' && locked ? name + ' 🔒' : name);
  }
  for (const b of $('#tabRow').querySelectorAll('.tab')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  for (const b of $('#ctxScroll').children) b.hidden = !tab || !b.dataset.for.split(' ').includes(tab);
  $('#ptCtxRow').dataset.tab = tab || ''; $('#ptCtxRow').classList.toggle('many', many);
  const open = nums.filter(n => !pageLocked(n)).length;
  if (!many) $('#ctxPagesBtn').hidden = true;
  setTool($('#ctxPagesBtn'), (open ? tx('{n} unlocked', { n: open }) : tx('All locked')) + ' ▾', null, txn('{n} of {m} pages unlocked. Show the list of pages.', open, { m: nums.length }));
  setTool($('#ctxLockBtn'), (locked ? tx('Unlock') : tx('Lock')) + (many ? ' ▾' : ''), locked ? 'unlock' : 'lock', locked ? tx('Unlock') : tx('Lock'));
  $('#ctxLockBtn').title = locked ? tx('Locked: Detect leaves this page alone') : tx('Lock this page so Detect leaves it alone');
  $('#stHandlesBtn').setAttribute('aria-pressed', String(stHandles()));
  $('#ptDelBtn').disabled = !q;
  $('#ptDelBtn').setAttribute('aria-label', q ? tx('Remove point {n}', { n: selPoint + 1 }) : tx('Remove point'));
  $('#barOffBtn').setAttribute('aria-pressed', String(!!barSel));
  if (barArm && (tab !== 'bar' || (barArm.pages.length === 1 && barArm.pages[0] !== page))) disarmBars();
  $('#ptUndoBtn').disabled = !pointsUndo.length; $('#ptRedoBtn').disabled = !pointsRedo.length;
  if (!barArm) setTool($('#barDetectBtn'), tx('Detect') + (many ? ' ▾' : ''), 'wand', tx('Detect bar numbers'));
  syncDetectBtn();
}
function setTab(which) {
  if (which !== 'bar') barSel = null;
  if (which === 'point') setPtEdit(true);
  else if (which) { staffTab = which; staffEdit = true; ptEdit = false; renderStaves(); }
  else { staffEdit = false; setPtEdit(false); }
  $('#ctxScroll').scrollLeft = 0;
}
// Where a new point goes in the numbering (Dan, Dec 22): right after the closest point to its left in the same
// system, whatever point is selected. First in its system: after the last point of the row above, or of the page
// before; with nothing before it, it becomes point 1. Where points of a repeat share a spot, the selected one
// counts, else the last. Without a detected system, points within 5% of the page height count as one row.
function pointSlot(list, page, pt) {
  const sc = piece.score, all = list.map((q, i) => ({ i, page: q.page, x: q.pt[0], y: q.pt[1] }));
  const sameRow = (n, y1, y2) => { const a = systemAt(sc, n, y1), b = systemAt(sc, n, y2); return a || b ? a === b : Math.abs(y1 - y2) <= 0.05; };
  const after = row => {
    const x = Math.max(...row.map(q => q.x)), near = row.filter(q => x - q.x <= 0.01);
    return (near.find(q => q.i === selPoint) || near.at(-1)).i + 1;
  };
  const here = all.filter(q => q.page === page), row = here.filter(q => sameRow(page, q.y, pt[1])), left = row.filter(q => q.x <= pt[0]);
  if (left.length) return after(left);
  let above = here.filter(q => !row.includes(q) && q.y < pt[1]);
  if (!above.length) { const before = all.filter(q => q.page < page), n = Math.max(...before.map(q => q.page)); above = before.filter(q => q.page === n); }
  if (!above.length) return 0;
  const low = above.reduce((a, b) => b.y > a.y ? b : a);
  return after(above.filter(q => sameRow(low.page, q.y, low.y)));
}
function editPoints(fn) {
  const lv = viewsOf(piece).lv;
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, links: lv?.score.links, an: piece.anchors, aa: piece.alt?.anchors, loose: piece.loose })); if (pointsUndo.length > 100) pointsUndo.shift();
  if (!piece.score.points) piece.score.points = [];
  const ids0 = piece.score.points.map(q => q.id);
  fn(piece.score.points); renumberLinks(ids0); deriveLinked(); savePiece(); renderDots(); updatePointsHint(); setMode(mode, true);
}
// Text links name points by number ("@3"), so after points are added or removed in the PDF they are renumbered:
// a line linked to point 3 stays on that point. A line whose point was removed goes back to "in order", so the
// lines after it move up. Timings of removed points are kept as loose timestamps.
function renumberLinks(ids0) {
  const { lv, sv } = viewsOf(piece); if (!sv) return;
  const now = new Map((sv.score.points || []).map((q, i) => [q.id, i])), gone = new Set(ids0.filter(id => !now.has(id)));
  if (lv?.score.links) lv.score.links = lv.score.links.flatMap(l => {
    if (!(l.point >= 1)) return [l];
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
// Margins mode: whole pages, the cut-off parts shaded, a handle on each margin. Page 1 sets the default.
function renderMargins() {
  scoreEl.querySelectorAll('.mg').forEach(e => e.remove());
  const sc = piece?.score; if (!isSheet(sc)) return;
  scoreEl.querySelectorAll('.pclip').forEach(clip => { const pg = clip.querySelector('.page'); if (pg) setClip(clip, cropOf(sc, +pg.dataset.p)); });
  if (scoreEl.classList.contains('pages')) {
    const comp = scoreEl === compEl, ft = fitOf(sc);
    if (applyFit(scoreEl, comp ? compMain : main, mode === 'margins' ? 1 : ft.f, ft.l, comp ? compZoom : zoom)) {
      if (comp) { if (compPdf) drawCompPdf(++compToken); } else if (pdfDoc) drawPdfPages(++renderToken);
    }
  }
  if (mode !== 'margins') return;
  scoreEl.querySelectorAll('.page').forEach(pg => {
    const n = +pg.dataset.p, c = cropOf(sc, n), own = n > 0 && !!cleanCrop(sc.pageCrop?.[n]);
    const names = { l: tx('Left margin'), r: tx('Right margin'), t: tx('Top margin'), b: tx('Bottom margin') };
    const sides = ['l', 'r', 't', 'b'];
    sides.forEach(sd => pg.append(h('div', { class: 'mg mshade ' + sd, style: shadeCss(sd, c) })));
    sides.forEach(sd => pg.append(h('button', { type: 'button', class: 'mg mhandle', 'data-side': sd, 'aria-label': names[sd], style: handleCss(sd, c) })));
    if (n === 0) pg.append(h('span', { class: 'mg mtag' }, tx('All pages')));
    else if (own) pg.append(h('button', { type: 'button', class: 'mg mtag', onclick: () => setPageCrop(n, null) }, tx('Own margins · Use page 1’s')));
  });
}
// The shaded part outside a margin. Top and bottom shades sit between the left and right ones.
const shadeCss = (sd, c) => sd === 'l' ? `width:${c.l * 100}%` : sd === 'r' ? `width:${(1 - c.r) * 100}%`
  : `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;height:${(sd === 't' ? c.t : 1 - c.b) * 100}%`;
const handleCss = (sd, c) => sd === 'l' || sd === 'r' ? `left:${c[sd] * 100}%` : `top:${c[sd] * 100}%`;
function setPageCrop(n, c) {
  const sc = piece.score; c = cleanCrop(c);
  if (n === 0) { if (hasCrop(c)) sc.crop = c; else delete sc.crop; }
  else { sc.pageCrop = sc.pageCrop || {}; if (c) sc.pageCrop[n] = c; else delete sc.pageCrop[n]; if (!Object.keys(sc.pageCrop).length) delete sc.pageCrop; }
  savePiece(); renderMargins();
}
let mgDrag = null;
scoreEl.addEventListener('pointerdown', e => {
  const hd = e.target.closest('.mhandle'); if (mode !== 'margins' || !hd || e.button > 0) return;
  const pg = hd.closest('.page'), n = +pg.dataset.p;
  mgDrag = { hd, pg, n, side: hd.dataset.side, c: { ...cropOf(piece.score, n) }, id: e.pointerId };
  hd.classList.add('dragging'); e.preventDefault();
  try { hd.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', e => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  e.preventDefault();
  const r = d.pg.getBoundingClientRect(), fr = v => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  const x = fr((e.clientX - r.left) / r.width), y = fr((e.clientY - r.top) / r.height), sd = d.side;
  if (sd === 'l') d.c.l = Math.min(x, d.c.r - 0.1); else if (sd === 'r') d.c.r = Math.max(x, d.c.l + 0.1);
  else if (sd === 't') d.c.t = Math.min(y, d.c.b - 0.1); else d.c.b = Math.max(y, d.c.t + 0.1);
  d.moved = true;
  d.hd.style.cssText = handleCss(sd, d.c);
  // Left / right also move the ends of the top and bottom shades and handles.
  for (const s of ['l', 'r', 't', 'b']) { const sh = d.pg.querySelector('.mshade.' + s); if (sh) sh.style.cssText = shadeCss(s, d.c); }
});
const mgDrop = e => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  mgDrag = null; d.hd.classList.remove('dragging'); ptDragEnd = Date.now();
  if (d.moved) setPageCrop(d.n, d.c);
};
scoreEl.addEventListener('pointerup', mgDrop); scoreEl.addEventListener('pointercancel', mgDrop);
$('#mgDoneBtn').onclick = () => setMode(videoOnly() ? 'points' : 'sync');
$('#mgAllBtn').onclick = () => { const sc = piece.score; if (!sc.pageCrop) return toast(tx('All pages already use page 1’s margins.')); delete sc.pageCrop; savePiece(); renderMargins(); toast(tx('Every page now uses page 1’s margins.')); };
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
const kindName = c => c === 'ba' ? tx('Bass clef') : c === 'pf' ? tx('Piano') : tx('Treble clef');
const staffKind = s => s.c || (s.p === '' ? 'pf' : s.p === 'B' || s.p === 'TB' ? 'ba' : 'tr');
// dv = divisi of the staff ('1' / '2'): its voices are S1, A1… (absent: the whole part).
const staffVoices = s => s.dv && s.p ? s.p.split('').map(c => c + s.dv).join('+') : tx(partsLabel(s.p));
// On the page a staff says who sings it, without its clef (Dan); one nobody sings keeps its kind (Piano).
const staffShort = s => s.p ? staffVoices(s) : kindName(staffKind(s));
const staffLabel = s => s.p ? kindName(staffKind(s)) + ' · ' + staffVoices(s) : kindName(staffKind(s));
const r3 = v => Math.round(v * 1000) / 1000;
const sysTop = sy => Math.min(...sy.staves.map(s => s.y));
const sysBot = sy => Math.max(...sy.staves.map(s => s.y + s.h));
const pageSystems = (sc, n) => sc?.systems?.[n] || [];
// The number of every bar of each system, counted across the whole piece in reading order. A bar that doesn't count
// (sy.nc) has the number of the bar before it: a pickup at the start is 0, the second half of a split bar 8 is 8 too.
function barNums(sc) {
  const out = new Map(); let bar = 0;
  for (const n of Object.keys(sc.systems || {}).map(Number).sort((a, b) => a - b)) for (const sy of sc.systems[n]) out.set(sy, (sy.bars || []).slice(1).map((_, i) => sy.nc?.includes(i) ? bar : ++bar));
  return out;
}
// Bars found again: the ones that didn't count still don't, matched by where they are in the system.
function keepUncounted(sy, bars, nc) {
  delete sy.nc; if (!nc?.length || !(sy.bars?.length > 1) || !bars) return;
  const mid = (b, i) => (b[i] + b[i + 1]) / 2, within = (x, b, i) => x > b[i] && x < b[i + 1];
  const now = sy.bars.slice(1).map((_, i) => i).filter(i => nc.some(o => within(mid(bars, o), sy.bars, i) && within(mid(sy.bars, i), bars, o)));
  if (now.length) sy.nc = now;
}
// The system a spot on a page belongs to: the one it is in, else the nearest within 12% of the page height.
function systemAt(sc, n, y) {
  let best = null, bd = 0.12;
  for (const sy of pageSystems(sc, n)) { const t = sysTop(sy), b = sysBot(sy), d = y < t ? t - y : y > b ? y - b : 0; if (d <= bd) { best = sy; bd = d; } }
  return best;
}
// To-do 66: a tap anywhere on a page in practice goes to the nearest point of the system tapped (the staves and
// the space around them), else to the nearest point on the page. Only the singer's own dots count.
function nearDot(pg, e, sc) {
  const dots = [...pg.querySelectorAll('.dot:not(.other)')]; if (!dots.length) return null;
  const r = pg.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, n = +pg.dataset.p;
  const at = d => [parseFloat(d.style.left) / 100, parseFloat(d.style.top) / 100];
  const sy = systemAt(sc, n, y), pool = sy ? dots.filter(d => systemAt(sc, n, at(d)[1]) === sy) : [];
  let best = null, bd = Infinity;
  if (pool.length) for (const d of pool) { const [dx, dy] = at(d), v = Math.abs(dx - x) * r.width + Math.abs(dy - y) * r.height * 0.1; if (v < bd) { bd = v; best = d; } }
  else for (const d of dots) { const [dx, dy] = at(d), v = Math.hypot((dx - x) * r.width, (dy - y) * r.height * 2); if (v < bd) { bd = v; best = d; } }
  return best;
}
