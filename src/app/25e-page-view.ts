/* ---------- PDF display: pages in a row (Dan 2026-12-29) ---------- */
// pdfView says how the pages of a score stand, in practice and in Edit (Crop has a view of its own):
// - 'scroll' (default): below each other.
// - 'page': one page at a time. The pages stand in a row, each with a place as wide as the view, so only one shows. The view
//   always comes to rest on a page: a swipe turns to the next one, and a page zoomed wider than the view moves within its edges.
// - 'pages': side by side with a little space between them, moved freely. Zoomed in, the singer's staff has a height of its own
//   there, as in continuous view (Dan 2026-12-30): rowTall and below.
// - 'line': continuous view (25c-line.ts).
// In a row, 100% is the whole page in the view. The pages are the same elements as below each other; only the classes 'row' and
// 'one' of their root and the size of a page there (--sw) differ. Zoom and place are saved apart from those of the other views.
type RowKind = '' | 'page' | 'pages';
const ROW_GAP = 10;   // px between two pages
const rowKind = (sc: Score | null | undefined): RowKind => { const v = ls.get('pdfView'); return (v === 'page' || v === 'pages') && isSheet(sc) && mode !== 'crop' && !videoOnly() ? v : ''; };
const isRow = (root: HTMLElement) => root.classList.contains('row');
const rowOf = (root: HTMLElement): RowKind => !isRow(root) ? '' : root.classList.contains('one') ? 'page' : 'pages';
const rootOf = (box: HTMLElement) => (box === main ? scoreEl : compEl) as HTMLElement;
const rowIn = (box: HTMLElement) => isRow(rootOf(box));
const rowKey = (k: RowKind) => k === 'page' ? 'page-' : k === 'pages' ? 'row-' : '';
const rowZoomKey = (k: RowKind) => k === 'page' ? 'compPage' : 'compRow';   // the second pane's zoom, in piece.vstate
const compZoomOf = (sc: Score | null | undefined): number => { const k = rowKind(sc); return (lineOn(sc) ? piece.vstate?.compLine?.z : k ? piece.vstate?.[rowZoomKey(k)]?.z : piece.compZoom) || 1; };
const rowWidth = (root: HTMLElement) => (parseFloat(root.style.getPropertyValue('--sw')) || 300) * (root === scoreEl ? zoom : compZoom);
function rowLook(root: HTMLElement, k: RowKind) { root.classList.toggle('row', !!k); root.classList.toggle('one', k === 'page'); }

// Whether a finger turns the pages (below): one at a time, and the page fits the width.
function flipLook(box: HTMLElement) { const r = rootOf(box); box.classList.toggle('flip', r.classList.contains('one') && rowWidth(r) <= box.clientWidth + 1); }

/* Size: the tallest page fits the height of the view, and no page is wider than the view. */
function sizeRow(root: HTMLElement) {
  const box = root === scoreEl ? main : compMain, w = box.clientWidth, H = box.clientHeight; roomLook(root);
  if (!isRow(root) && w && H && isFree(box) && !box.scrollTop) toTop(box);
  if (!isRow(root) || !w || !H) return false;
  if (!root.style.getPropertyValue('--sw')) root.style.setProperty('--sw', '300px');
  let most = 0; for (const c of root.querySelectorAll('.pclip')) { const r = c.getBoundingClientRect(); if (r.width && r.height > 40) most = Math.max(most, r.height / r.width); }
  const sw = Math.max(80, Math.min(w * (root.classList.contains('one') ? 1 : 0.94), (H - 12) / (most || 1.414)));
  flipLook(box);
  const was = root.dataset.row, now = [sw.toFixed(1), w, H, most.toFixed(3)].join(); if (was === now) return false;
  root.dataset.row = now; root.style.setProperty('--ar', most.toFixed(4)); root.style.setProperty('--sw', sw.toFixed(1) + 'px'); root.style.setProperty('--vw', w + 'px'); root.style.setProperty('--vh', H + 'px'); flipLook(box);
  // Just built: not in the empty room above the pages.
  const first = root.querySelector<HTMLElement>('.page[data-p]'); if (!was && !box.scrollTop && first && (rowTall(box) || isFree(box))) showRowPage(box, first);
  return true;
}
// The page most in view, and the spot of it that is at (x, y) on the screen (default: a third down the middle).
function rowSpot(box: HTMLElement, x?: number, y?: number) {
  const m = box.getBoundingClientRect(); x ??= m.left + box.clientWidth / 2; y ??= m.top + box.clientHeight * 0.3; let best: HTMLElement | null = null, seen = -1;
  for (const pg of rootOf(box).querySelectorAll<HTMLElement>('.page[data-p]')) {
    const r = clipOf(pg).getBoundingClientRect(), v = Math.max(0, Math.min(r.right, m.right) - Math.max(r.left, m.left)) * Math.max(0, Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top));
    if (v > seen + 1) { seen = v; best = pg; }
  }
  if (!best) return null;
  const r = best.getBoundingClientRect(); return { pg: best, fx: (x - r.left) / (r.width || 1), fy: (y - r.top) / (r.height || 1), x: x - m.left, y: y - m.top };
}
type RowSpot = NonNullable<ReturnType<typeof rowSpot>>;
function putRowSpot(box: HTMLElement, s: RowSpot | null) {
  if (!s?.pg.isConnected) return;
  const m = box.getBoundingClientRect(), r = s.pg.getBoundingClientRect();
  box.scrollTop += r.top + s.fy * r.height - m.top - s.y; box.scrollLeft = rowLeft(box, box.scrollLeft + r.left + s.fx * r.width - m.left - s.x);
}
// Runs fn, which changes the size of the pages; the spot at (x, y) stays where it is.
function keepRowSpot(box: HTMLElement, fn: () => void, x?: number, y?: number) { const s = rowSpot(box, x, y); fn(); putRowSpot(box, s); }

/* Where the view may rest */
// One page at a time: the place nearest to `left` where only one page shows. Else `left` itself.
function rowLeft(box: HTMLElement, left: number, pg?: HTMLElement | null) {
  const root = rootOf(box); if (!pg && !root.classList.contains('one')) return left;
  const w = box.clientWidth, m = box.getBoundingClientRect().left, off = box.scrollLeft - m; let best = left, d = Infinity;
  for (const c of pg ? [clipOf(pg)] : root.querySelectorAll<HTMLElement>('.pclip')) {
    const r = c.getBoundingClientRect(), a = r.left + off, b = r.right + off, fits = r.width <= w + 1;
    const at = fits ? (root.classList.contains('one') ? isFree(box) ? homeLeft(box, c) : (a + b - w) / 2 : a - ROW_GAP / 2) : Math.min(Math.max(left, a), b - w);
    if (Math.abs(at - left) < d) { d = Math.abs(at - left); best = at; }
  }
  return Math.max(0, Math.min(best, box.scrollWidth - w));
}
// Brings page pg into view, without a scroll on the way. y: a spot on it (fraction of its height) for the top of the view.
function showRowPage(box: HTMLElement, pg: HTMLElement, y = 0) {
  const r = pg.getBoundingClientRect(), left = box.scrollLeft + clipOf(pg).getBoundingClientRect().left - box.getBoundingClientRect().left;
  if (isFree(box) && fitsY(box, clipOf(pg))) box.scrollTop = homeTop(box, clipOf(pg)); else box.scrollTop += r.top + y * r.height - box.getBoundingClientRect().top - 6;
  box.scrollLeft = rowLeft(box, left, pg);
}
// dir pages on from the one in view; it opens at its top, going back at its bottom.
function flipPage(box: HTMLElement, dir: number) {
  const at = rowSpot(box)?.pg, all = [...rootOf(box).querySelectorAll<HTMLElement>('.page[data-p]')], to = all[at ? all.indexOf(at) + dir : 0]; if (!to) return false;
  if (box === main) lastUserScroll = Date.now(); else compUserScroll = Date.now(); regrip.add(box);
  const left = box.scrollLeft + clipOf(to).getBoundingClientRect().left - box.getBoundingClientRect().left; aimAt(box, to);
  const r = clipOf(to).getBoundingClientRect(), m = box.getBoundingClientRect().top;
  glide(box, isFree(box) && fitsY(box, clipOf(to)) ? homeTop(box, clipOf(to)) : rowTall(box) || isFree(box) ? box.scrollTop + (dir > 0 ? r.top - m - 6 : r.bottom - m - box.clientHeight + 6) : dir > 0 ? 0 : box.scrollHeight, rowLeft(box, left, to)); return true;
}

/* Side by side, zoomed in until a page is higher or wider than the view: the view goes by systems (Dan 2026-12-30), not by pages.
   - Up and down: every system comes with the bottom line of the singer's staff to the same height in the view, wherever it is on
     its page, but a system that fits always shows whole. That height is where the singer moved it by hand. Until then the system
     stands in the middle, or the page, when all of its height shows.
   - Sideways: a system that shows whole stays; else it comes to where the singer left the last one, or to the middle.
   Both are kept per song (standOf, 25f-place.ts). There is room above and below the pages for that (app.css). While a whole page fits, only the sideways part counts. */
const rowHigh = (box: HTMLElement) => rowWidth(rootOf(box)) * (+rootOf(box).style.getPropertyValue('--ar') || 1.414) + 9 > box.clientHeight;
const rowTall = (box: HTMLElement) => rowOf(rootOf(box)) === 'pages' && (rowHigh(box) || rowWidth(rootOf(box)) - 1 > box.clientWidth);
const rowScore = (box: HTMLElement) => box === main ? piece?.score : piece?.alt?.score;
// Every system (staves that were found one by one count as one, as in continuous view) with the bottom line of the singer's staff
// (in its middle, so a leaning one doesn't move the view), its top and bottom, words included, and its left and right, if known.
interface RowSys { n: number; sys: StaffSystem[]; foot: number; top: number; bot: number; l: number | null; r: number | null }
function rowSystems(sc: Score | null | undefined): RowSys[] {
  if (!sc) return [];
  const all = Object.keys(sc.systems || {}).flatMap(n => lineSystems(sc, +n).map(sys => ({ n: +n, sys }))), own = singerStaves(all.map(x => x.sys.flatMap(sy => sy.staves)));
  return all.map((x, i) => { const [top, bot] = sysReach(x.sys), bars = x.sys.flatMap(sy => sy.bars?.length! > 1 ? [sy.bars!] : []);
    return { ...x, foot: staffLines(own[i], 0.5)[1], top, bot, l: bars.length ? Math.min(...bars.map(b => b[0])) : null, r: bars.length ? Math.max(...bars.map(b => b.at(-1)!)) : null }; });
}
// The system of the point pt on page el; null = not known, or another way of showing the pages.
function rowSys(box: HTMLElement, el: HTMLElement, pt: number[] | null | undefined): RowSys | null {
  const sc = rowScore(box); if (!pt || rowOf(rootOf(box)) !== 'pages' || !isSheet(sc)) return null;
  const sy = systemAt(sc, +el.dataset.p!, pt[1], pt[0]), x = sy && rowSystems(sc).find(x => x.sys.includes(sy));
  return x && pt[1] > x.top - 0.04 && pt[1] < x.bot + 0.04 ? x : null;
}
// The height the singer chose; null = none.
const rowChosen = (box: HTMLElement) => standAt(box);
// Where the staff of system x of page el comes to stand in the view, in px from its top.
function rowGoalY(box: HTMLElement, el: HTMLElement, x: RowSys) {
  const H = box.clientHeight, h = el.offsetHeight, chosen = rowChosen(box); let at: number;
  if (chosen != null) at = chosen * H;
  else if (!rowHigh(box)) { const c = clipOf(el), r = c.getBoundingClientRect(); return H / 2 + el.getBoundingClientRect().top + x.foot * h - (r.top + r.bottom) / 2; }
  else {
    // The middle, for the highest system of the song: the staff is at one height for all of them.
    let up = 0, down = 0; for (const s of rowSystems(rowScore(box))) { up = Math.max(up, s.foot - s.top); down = Math.max(down, s.bot - s.foot); }
    at = (up + down) * h <= H ? H / 2 + (up - down) * h / 2 : H / 2;
  }
  const up = (x.foot - x.top) * h, down = (x.bot - x.foot) * h, pad = Math.max(0, Math.min(8, (H - up - down) / 2)), a = up + pad, b = H - down - pad;
  return a <= b ? Math.max(a, Math.min(at, b)) : Math.max(b, Math.min(at, a));   // whole if it fits, else as much of it as can be
}
// How far the view goes sideways for system x, whose page has its left edge at `left` in the view and is w0 wide (px); null = the
// system is wider than the view: the rules for points. area: left and right of what is read of the page, in the view.
function rowGoalX(box: HTMLElement, x: RowSys, left: number, w0: number, area: { left: number; right: number }) {
  const w = box.clientWidth, a = x.l == null ? area.left : left + x.l * w0, b = x.r == null ? area.right : left + x.r * w0, pad = Math.min(w * 0.02, (w - b + a) / 2);
  if (b - a > w) return null;
  if (a >= -1 && b <= w + 1 && ls.get('follow') !== 'center') return 0;
  const { ax, ox } = standOf(box), fits = w0 <= w + 1;
  const to = ls.get('follow') === 'center' || typeof ax !== 'number' ? (fits && ls.get('follow') !== 'center' ? a - left + ROW_GAP / 2 : (w - b + a) / 2 + (ls.get('follow') === 'center' ? (ox || 0) * w : 0)) : ax * w;
  return a - Math.max(pad, Math.min(to, w - (b - a) - pad));
}
// What the view last went to, or would have gone to (the bar being played, else the point): a hand that moves it moves that.
const followedAt = new Map<HTMLElement, { el: HTMLElement; pt: number[] }>();
function spotNow(box: HTMLElement): { page: number; pt: number[] } | null {
  const f = followedAt.get(box); if (f?.el.isConnected && rootOf(box).contains(f.el)) return { page: +f.el.dataset.p!, pt: f.pt };
  const c = (box === main ? piece.anchors : compAnchors())[box === main ? curIdx : compIdx]; return c?.pt ? { page: c.page!, pt: c.pt } : null;
}
// The system being sung and where its staff is in the view (px), when it shows (or is no more than out views beyond). Before the
// music begins: the one nearest to its place.
function rowStaff(box: HTMLElement, out = 0): { pg: HTMLElement; x: RowSys; y: number } | null {
  const c = spotNow(box), root = rootOf(box), m = box.getBoundingClientRect(), H = box.clientHeight || 1; if (rowOf(root) !== 'pages') return null;
  const at = (pg: HTMLElement, x: RowSys) => { const r = pg.getBoundingClientRect(), y = r.top + x.foot * r.height - m.top; return r.right > m.left && r.left < m.right && y > H * (0.05 - out) && y < H * (0.95 + out) ? { pg, x, y } : null; };
  if (c) { const pg = pageAt(root, c.page, c.pt) as HTMLElement | null, x = pg && rowSys(box, pg, c.pt); return pg && x ? at(pg, x) : null; }
  const pg = rowSpot(box)?.pg; if (!pg) return null;
  const off = (s: { pg: HTMLElement; x: RowSys; y: number }) => Math.abs(s.y - rowGoalY(box, s.pg, s.x));
  return rowSystems(rowScore(box)).filter(x => x.n === +pg.dataset.p!).map(x => at(pg, x)).filter(a => a != null).sort((a, b) => off(a) - off(b))[0] ?? null;
}
// Moved by hand: that place counts from now on.
function noteRow(box: HTMLElement) {
  if (rests.has(box)) return;   // the music has moved it since
  const s = rowStaff(box, 0.2); if (!s) return;   // a little past the edge counts as at the edge
  const by = Math.abs(s.y - rowGoalY(box, s.pg, s.x)), m = box.getBoundingClientRect(), r = s.pg.getBoundingClientRect(), w = box.clientWidth, was = standOf(box);
  // All of the page's height shows and the staff has no height of its own yet: a finger that only meant to go sideways doesn't give it one.
  const at = rowTall(box) && by >= (rowChosen(box) == null && !rowHigh(box) ? 16 : 4) ? Math.max(0.06, Math.min(0.94, s.y / box.clientHeight)) : was.at ?? null;
  const area = pageArea(s.pg, r), a = (s.x.l == null ? area.left : r.left + s.x.l * r.width) - m.left, b = (s.x.r == null ? area.right : r.left + s.x.r * r.width) - m.left;
  const ax = b - a <= w && a >= -1 && b <= w + 1 ? a / w : was.ax ?? null;
  if (at !== (was.at ?? null) || ax !== (was.ax ?? null)) setStand(box, { at, ax });
}
// Zoomed with the buttons: the staff keeps its height, and comes to it when the pages only now are higher than the view.
function rowZoomed(box: HTMLElement, shown: boolean) { const s = shown && rowTall(box) ? rowStaff(box, 4) : null; if (s) box.scrollTop += s.y - rowGoalY(box, s.pg, s.x); }

/* Following (25-follow.ts): where the view goes sideways for page el. null = as on a page below the others. */
function rowGoal(box: HTMLElement, el: HTMLElement, left: number, dx: number) {
  const root = rootOf(box); if (!isRow(root)) return null;
  const r = clipOf(el).getBoundingClientRect(), m = box.getBoundingClientRect().left, w = box.clientWidth; if (r.width > w + 1) return null;
  const a = r.left + dx - m, fm = ls.get('follow');
  if (root.classList.contains('one')) return isFree(box) ? homeLeft(box, clipOf(el)) : left + a + (r.width - w) / 2;
  const { ax, ox } = standOf(box); if (fm === 'center') return left + a - (w - r.width) / 2 - lean(ox, r.width, w) * +isFree(box);
  return a >= -2 && a + r.width <= w + 2 ? left : left + a - (typeof ax === 'number' && isFree(box) ? Math.max(0, Math.min(ax * w, w - r.width)) : ROW_GAP / 2);
}
const rowFits = (box: HTMLElement, el: HTMLElement) => rowIn(box) && clipOf(el).getBoundingClientRect().width <= box.clientWidth + 1;
// Page el is wider than the view: the view stays within its edges.
function rowClamp(box: HTMLElement, el: HTMLElement, left: number) {
  if (!rowIn(box)) return left;
  const r = clipOf(el).getBoundingClientRect(), a = r.left + box.scrollLeft - box.getBoundingClientRect().left, room = rowOf(rootOf(box)) === 'pages' ? standStart(box, 0) : 0; return Math.max(a - room, Math.min(left, a + r.width - box.clientWidth));
}

/* Turning on and off */
function syncRow() {
  if (!piece || viewBusy) return;
  for (const [box, root, sc] of [[main, scoreEl, piece.score], [compMain, compEl, splitOn() ? piece.alt?.score : null]] as [HTMLElement, HTMLElement, Score | null][]) {
    flipLook(box);   // setMode takes the classes of the pane off
    if (!isSheet(sc) || !root.classList.contains('pages') || isLine(root) || lineOn(sc)) continue;
    const k = rowKind(sc); if (k === rowOf(root)) continue;
    const top = box.getBoundingClientRect().top, s = isRow(root) ? rowSpot(box, undefined, top + 8) : null, was = s ? null : firstInView(box), pg = s?.pg || was, y = pg ? Math.max(0, (top - pg.getBoundingClientRect().top) / (pg.getBoundingClientRect().height || 1)) : 0;
    dropView(box); delete root.dataset.row; rowLook(root, k);
    const z = root === scoreEl ? savedZoom() : compZoomOf(sc); if (root === scoreEl) { zoom = z; updateZoomLbl(); } else { compZoom = z; updateCompZoomLbl(); }
    const f = paneFit(root, sc); root.style.setProperty('--zoom', String(z)); root.style.setProperty('--fit', String(f.f));
    if (!k) for (const v of ['--sw', '--vw', '--vh', '--ar']) root.style.removeProperty(v);
    sizeRow(root); flipLook(box);
    if (pg) { if (k) showRowPage(box, pg, y); else { alignFit(root, box, f.l); const r = pg.getBoundingClientRect(); box.scrollTop += r.top + y * r.height - top; } }
    if (root === scoreEl) { if (pdfDoc) drawPdfPages(++renderToken); } else if (compPdf) drawCompPdf(++compToken);
    if (box === main) lastUserScroll = 0; else compUserScroll = 0;
  }
}
// The first page that shows in a view, from the top, or from the left in a row.
function firstInView(box: HTMLElement) {
  const m = box.getBoundingClientRect(); return [...rootOf(box).querySelectorAll<HTMLElement>('.page[data-p]')].find(p => showsIn(p, m)) || null;
}
const showsIn = (pg: HTMLElement, m: DOMRect) => { const r = clipOf(pg).getBoundingClientRect(); return r.bottom > m.top && (!pg.closest('.row') || r.right > m.left + 1); };
const paneFit = (root: HTMLElement, sc: Score | null | undefined) => isRow(root) ? { f: 1, l: 0 } : root === scoreEl ? viewFit(sc) : fitOf(sc);
const setPdfView = (v: string) => { ls.set('pdfView', v); syncLine(); syncRow(); };

/* The view changes its size, or the pictures of a photo score arrive */
let rowT: number | undefined;
const rowSeen = new ResizeObserver(() => { clearTimeout(rowT); rowT = window.setTimeout(() => {
  for (const box of [main, compMain] as HTMLElement[]) {
    const root = rootOf(box); if (box.hidden) continue;
    if (!isRow(root)) { widthChanged(box); continue; }
    // A page on its way in (just turned, with Edit opened a moment before) still comes.
    const v = rests.get(box), to = v?.anim && root.classList.contains('one') ? [...root.querySelectorAll<HTMLElement>('.page[data-p]')].find(p => Math.abs(rowLeft(box, v.left, p) - v.left) < 2) : null;
    const at = rowSpot(box), room = root.style.getPropertyValue('--room'); if (!sizeRow(root) && room === root.style.getPropertyValue('--room')) continue;   // the same size as before: the view is left alone
    dropView(box); if (to) showRowPage(box, to); else { putRowSpot(box, at); standAgain(box); }
    if (root === scoreEl) { if (pdfDoc) drawPdfPages(++renderToken); } else if (compPdf) drawCompPdf(++compToken);
  }
}, 30); });
for (const el of [main, compMain, scoreEl, compEl] as HTMLElement[]) rowSeen.observe(el);

// Pages below each other are as wide as the view, so they grow and shrink with it: what is at the top stays there.
const widths = new Map<HTMLElement, number>();
function widthChanged(box: HTMLElement) {
  const root = rootOf(box), w = box.clientWidth, w0 = widths.get(box); if (!root.classList.contains('pages') || isLine(root) || !isFree(box) || !w) { widths.delete(box); return; }
  widths.set(box, w); const f = w / (w0 || w), room = root.style.getPropertyValue('--room'); if (f === 1 && room === Math.round(box.clientHeight * 0.9) + 'px') return;
  if (f !== 1) {
    const top = box.scrollTop; let y0 = parseFloat(room), y = y0;   // the page's top before and now
    for (const c of root.querySelectorAll<HTMLElement>('.pclip')) { const h1 = c.offsetHeight, h0 = h1 / f; if (top <= y0 + h0 + 8) { box.scrollTop = y + (top - y0) * f; break; } y0 += h0 + 8; y += h1 + 8; }
    if (root === scoreEl) { if (pdfDoc) drawPdfPages(++renderToken); } else if (compPdf) drawCompPdf(++compToken);
  }
  syncRoom(box); standAgain(box);
}

/* By hand */
for (const box of [main, compMain] as HTMLElement[]) {
  // A finger on a page that fits the width turns it: the page goes with the finger, then a short pull or a flick is enough. The
  // browser only scrolls such a page up and down (class 'flip'); wider ones it scrolls itself, and the view then comes to rest below.
  let sw: { x: number; y: number; left: number; t: number; on: boolean } | null = null;
  box.addEventListener('touchstart', e => {
    const own = ptDrag || lxDrag || mgDrag || stDrag || stJoin || lyHx || lyDraw || !!scoreEl.closest('.stdraw');
    if (sw?.on && e.touches.length > 1) glide(box, box.scrollTop, rowLeft(box, box.scrollLeft), 0.6);
    sw = e.touches.length === 1 && !own && box.classList.contains('flip') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, left: rowLeft(box, box.scrollLeft), t: e.timeStamp, on: false } : null;
  }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (!sw || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (ptDrag || lxDrag || mgDrag || stDrag || stJoin || lyHx || lyDraw || (!sw.on && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx))) { sw = null; return; }
    if (!sw.on && Math.abs(dx) < 8) return;
    sw.on = true; box.scrollLeft = sw.left - dx;
  }, { passive: true });
  for (const ev of ['touchend', 'touchcancel'] as const) box.addEventListener(ev, e => {
    const s = sw; sw = null; if (!s?.on) return;
    const dx = e.changedTouches[0].clientX - s.x, w = box.clientWidth, far = Math.abs(dx) > w * 0.2 || (Math.abs(dx) > 24 && Math.abs(dx) / (e.timeStamp - s.t || 1) > 0.3);
    glide(box, box.scrollTop, rowLeft(box, s.left - (far && ev === 'touchend' ? Math.sign(dx) * w : 0)), 0.6);
  });
  // The mouse, the scroll bar, a zoom: once it is still, the nearest page. A short pull is enough to turn.
  let t = 0, from = 0;
  box.addEventListener('pointerdown', () => { if (rootOf(box).classList.contains('one')) from = rowLeft(box, box.scrollLeft); });   // the page a pull begins on, also right after a turn
  box.addEventListener('scroll', () => {
    if (!rootOf(box).classList.contains('one')) return;
    clearTimeout(t); t = window.setTimeout(function rest() {
      if (!rootOf(box).classList.contains('one')) return;
      if (fingers || pan?.on || rests.get(box)?.anim || rests.get(box)?.out) { t = window.setTimeout(rest, 120); return; }
      let to = rowLeft(box, box.scrollLeft); const by = box.scrollLeft - to, w = box.clientWidth;
      if (Math.abs(by) < 2) { from = to; return; }
      if (Math.abs(to - from) < 2 && Math.abs(by) > w * 0.12) to = rowLeft(box, to + Math.sign(by) * w);
      from = to; glide(box, box.scrollTop, to, 0.6);
    }, 90);
  }, { passive: true });
  // A mouse wheel only turns up and down. Side by side it moves the row while the pages fit the height; one at a time it turns
  // the page once the end of this one is reached.
  let turned = 0;
  box.addEventListener('wheel', e => {
    const k = rowOf(rootOf(box)); if (!k || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const most = box.scrollHeight - box.clientHeight, px = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? box.clientHeight : 1);
    const free = isFree(box); if (k === 'pages') { if (free ? !rowHigh(box) : most <= 2) { e.preventDefault(); box.scrollLeft += px; } return; }
    const pg = free ? rowSpot(box)?.pg : null, r = pg && clipOf(pg).getBoundingClientRect(), m = box.getBoundingClientRect();
    if (r ? r.height > box.clientHeight + 1 && (px > 0 ? r.bottom > m.top + box.clientHeight + 2 : r.top < m.top - 2) : px > 0 ? box.scrollTop < most - 2 : box.scrollTop > 2) { turned = Math.max(turned, Date.now() - 150); return; }
    e.preventDefault(); if (Math.abs(px) < 4 || Date.now() - turned < 450) return;
    turned = Date.now(); flipPage(box, Math.sign(px));
  }, { passive: false });
}
