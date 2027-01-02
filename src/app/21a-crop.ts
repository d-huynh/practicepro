/* ---------- Cropping and aligning pages (PDF-17) ---------- */
// Dan 2026-12-24: unlike margins, a crop really hides the edges of a page (some scans are ugly), in practice too. The
// file stays whole: sc.cut only says what shows, and an older version of the app shows the whole pages.
// sc.cut = { page: { l, r, t, b, a, s? } }: the part that shows (page fractions) and a, the page's height / width.
// s = [x0, x1]: where the page's staves start and end. Pages with s are drawn so that these line up and are equally wide
// on all of them, so cropping one page never changes the size of its notes. s[2] = 1: a page with only short systems; its
// x1 is where they would end at the size of the other pages.
// v: the height on the page that lines up across pages (Dan 2026-12-26): the first system, or on a later page with a title
// where the first system would be. rot: how far the page is turned to stand straight, in degrees clockwise. Everything stored
// for a turned page (points, systems, bar times) is a place on the page as it is after turning; see turnPage.
// was = [s[0], s[1], v] as Auto crop found them, while they are somewhere else: moved by hand. Realign puts them back.
// Margins (sc.crop, sc.pageCrop, see marginOf) are the second, inner frame of Crop (Dan 2026-12-28): they hide nothing, they
// only say how far follow-along scrolls and what fills the width. Neither frame ever changes how the pages line up.
const cutOf = (sc: Score | null | undefined, n: number): PageCut | null => sc?.cut?.[n] || null;
const NO_CUT = { l: 0, r: 1, t: 0, b: 1 };
const pageCount = (sc: Score) => scoreFiles(sc).reduce((n: number, it: FileRef) => n + (isPdfFile(it) ? it.pages || 1 : 1), 0) as number;
let cropFrame: 'crop' | 'margins' | 'align' = 'crop';   // what can be dragged: an edge of one of the two frames, or the lines that align the pages
let cropShow = false;   // Crop: the result shows instead of the whole pages with their handles
// Crop shows the pages whole but aligned, the hidden part shaded ('whole').
const cutMode = () => mode === 'crop' && !cropShow ? 'whole' : '';
// What the pane shows of page n: from x, w wide (page widths; it can reach past the page's edges). Pages with staves share
// one view, the others another: as much room beside the staves (or the page) as the page that needs most, and always a bit.
const SIDE_ROOM = 0.02;   // of the staves' width
function cutView(sc: Score, n: number, whole: boolean) {
  const c = cutOf(sc, n), [a, z] = c?.s || [0, 1], w = z - a;
  let L = -Infinity, R = -Infinity;
  for (let i = 0, N = Math.max(pageCount(sc), n + 1); i < N; i++) {
    const o = cutOf(sc, i); if (!!o?.s !== !!c?.s) continue;
    const [p, q] = o?.s || [0, 1], e = whole || !o ? NO_CUT : o;
    L = Math.max(L, (p - e.l) / (q - p)); R = Math.max(R, (e.r - q) / (q - p));
  }
  if (c?.s && !whole) { L = Math.max(L, SIDE_ROOM); R = Math.max(R, SIDE_ROOM); }
  return { x: a - L * w, w: Math.max(0.05, w * (1 + L + R)) };
}
// How far down page n its line v is, in widths of its staves: these are equally wide on all aligned pages.
const roomAbove = (c: PageCut, top: number) => (c.v! - top) * c.a / (c.s![1] - c.s![0]);
// What shows above the line v: the same on every page, so the first systems stand equally high. A page with a long title
// above its music shows all of it.
function topRoom(sc: Score) {
  const l = Object.values(sc.cut || {}).filter(c => c.s && c.v != null).map(c => roomAbove(c, c.t)); if (!l.length) return 0;
  const mid = medianOf(l); return Math.max(...l.filter(x => x <= mid + 0.06));
}
// Side by side (Crop): how far each page is moved down so that the lines v stand equally high.
function sideDrop(sc: Score, n: number, whole: boolean) {
  const room = (c: PageCut | null) => !c?.s || c.v == null ? null : whole ? roomAbove(c, 0) : Math.max(topRoom(sc), roomAbove(c, c.t));
  const own = room(cutOf(sc, n)); return own == null ? 0 : Math.max(...Object.values(sc.cut!).map(c => room(c) ?? 0)) - own;
}
// What shows of page n, which has a crop: x and w in widths of the page, top and h in heights. Also used to save a PDF (21b).
function shownPart(sc: Score, n: number, whole: boolean) {
  const c = cutOf(sc, n)!, v = cutView(sc, n, whole), e = whole ? NO_CUT : c, w = c.s ? c.s[1] - c.s[0] : 1;
  const top = whole || !c.s || c.v == null ? e.t : e.t - Math.max(0, topRoom(sc) - roomAbove(c, c.t)) * w / c.a;
  return { ...v, top, h: e.b - top };
}
// Puts the crop on the pages in root. Returns whether anything changed.
function applyCut(root: HTMLElement, sc: Score | null | undefined, how: string) {
  let changed = false; const pc = (v: number) => (v * 100).toFixed(3) + '%';
  for (const clip of root.querySelectorAll<HTMLElement>('.pclip')) {
    const pg = clip.querySelector('.page') as HTMLElement, own = cutOf(sc, +pg.dataset.p!), c = own;
    let css = '', page = '';
    if (c) {
      const n = +pg.dataset.p!, whole = how === 'whole', v = shownPart(sc!, n, whole), { top, h: h1 } = v, e = whole ? NO_CUT : c, w = c.s ? c.s[1] - c.s[0] : 1;
      css = `--cs:${(1 / v.w).toFixed(5)};aspect-ratio:${v.w.toFixed(5)} / ${(h1 * c.a).toFixed(5)};--drop:${(sideDrop(sc!, n, whole) * w / v.w).toFixed(5)}`;
      page = `left:${pc(-v.x / v.w)};top:${pc(-top / h1)};width:${pc(1 / v.w)};--vt:${pc(Math.max(0, top))};--vr:${pc(1 - e.r)};--vb:${pc(1 - e.b)};--cp:inset(${pc(e.t)} ${pc(1 - e.r)} ${pc(1 - e.b)} ${pc(e.l)})`;
    }
    if (pg.dataset.ar) page += `;aspect-ratio:${pg.dataset.ar}`;   // its picture may be only the part that shows
    if (own?.rot) page += turnCss(own.rot, c && how !== 'whole' ? c : NO_CUT, own.a);
    const turn = String(own?.rot || ''); if (turn) pg.dataset.turn = turn; else delete pg.dataset.turn;
    // Only what the crop leaves is drawn (Dan 2026-12-30). Crop itself needs all of the page: an edge can be dragged out.
    const part = pg.dataset.ar && hasCrop(c) && !(mode === 'crop' && root !== compEl) ? [c!.l, c!.t, c!.r, c!.b].join() : '';
    if (part !== (pg.dataset.part || '')) { changed = true; if (part) pg.dataset.part = part; else delete pg.dataset.part; }
    if ((clip.dataset.cut || '') === css + page) continue;
    changed = true; clip.dataset.cut = css + page; clip.classList.toggle('cut', !!c); clip.style.cssText = css; pg.style.cssText = page; tintPaper(clip);
  }
  return changed;
}
// The color of the paper: what most of the page's picture has. Blank space beside a page cropped closer than the others
// gets it, so the staves line up and no white strip shows (Dan 2026-12-28).
function paperOf(src: HTMLCanvasElement | HTMLImageElement) {
  if (src.dataset.paper) return src.dataset.paper;
  const W = src instanceof HTMLImageElement ? src.naturalWidth : src.width, H = src instanceof HTMLImageElement ? src.naturalHeight : src.height, N = 40;
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingEnabled = false;
  x.drawImage(src, W * 0.1, H * 0.1, W * 0.8, H * 0.8, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, [r, g, b] = [0, 1, 2].map(k => medianOf(Array.from({ length: N * N }, (_, i) => d[i * 4 + k])));
  freeCanvas(cv); return src.dataset.paper = Math.min(r, g, b) < 100 || Math.min(r, g, b) > 250 ? '#fff' : `rgb(${r}, ${g}, ${b})`;
}
function tintPaper(clip: HTMLElement | null | undefined) {
  const src = clip?.classList.contains('cut') && clip.querySelector<HTMLCanvasElement | HTMLImageElement>('.page > :is(canvas, img)'); if (!clip || !src) return;
  if (src instanceof HTMLImageElement && !src.naturalWidth) return src.addEventListener('load', () => tintPaper(clip), { once: true });
  if (src instanceof HTMLImageElement || src.dataset.done) clip.style.setProperty('--paper', paperOf(src));
}
// Runs fn, which changes the size of the pages, and keeps the same spot of the same page in view.
function keepPageSpot(box: HTMLElement, root: HTMLElement, fn: () => boolean) {
  const y0 = () => { const r = box.getBoundingClientRect(); return r.top + r.height * 0.3; };
  const y = y0(), clip = [...root.querySelectorAll<HTMLElement>('.pclip')].find(e => e.getBoundingClientRect().bottom > y);
  const pg = clip?.querySelector('.page'), r = pg?.getBoundingClientRect(), at = r?.height ? (y - r.top) / r.height : 0, atTop = box.scrollTop < 8;
  if (!fn() || !pg || box.hidden || atTop || root.classList.contains('side')) return;
  const q = pg.getBoundingClientRect(); box.scrollTop += q.top + at * q.height - y0();
}
// Every change goes through here: one undo step, saved, redrawn. margins: the new margins of every page, if they change.
// found: the systems of pages that had none, as they are once the page is turned.
function editCut(fn: (cut: Record<number, PageCut>) => void, margins?: Record<number, Crop>, found: PageEdges[] = []) {
  const sc = piece.score!, cut = structuredClone(sc.cut || {});
  fn(cut); const turns = turnsTo(sc, cut);
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, cut: sc.cut || null, mg: [sc.crop || null, sc.pageCrop || null], ...((turns.length || found.length) && { sys: sc.systems || null }) })); if (pointsUndo.length > 100) pointsUndo.shift();
  for (const { n, d, a } of turns) { turnPage(sc, n, d, a); turnTimes(piece, n, d, a); }
  if (Object.keys(cut).length) sc.cut = cut; else delete sc.cut;
  if (margins) storeMargins(sc, margins);
  if (found.length) sc.systems = { ...sc.systems, ...Object.fromEntries(found.map(p => [p.n, p.found!])) };
  savePiece(); if (turns.length || found.length) renderDots(); syncCropRow(); renderMargins();
}
// Which pages a change by hand is for: all of them, from this one on, or only this one.
let cropScope = 'all';
const scopePages = (n: number) => pageNums().filter(k => k === n || cropScope === 'all' || (cropScope === 'from' && k > n));
const kept = (c: PageCut) => hasCrop(c) || !!c.s || !!c.rot;
// One edge of page n was dragged to where it is in c. On pages with staves left and right count from the staves, so the same
// strip shows on all of them however they were scanned. The dashed lines say where the music of one page is: never for others.
function setCut(n: number, c: PageCut, side: string) {
  const edge = side as 'l' | 'r' | 't' | 'b', from = c.s, from0 = structuredClone(cutOf(piece.score, n));
  editCut(cut => {
    for (const k of side.length > 1 || side === 'v' ? [n] : scopePages(n)) {
      const r = scoreEl.querySelector(`.page[data-p="${k}"]`)?.getBoundingClientRect(); if (!r?.width) continue;
      const o: PageCut = cut[k] || { ...NO_CUT, a: Math.round(r.height / r.width * 1e4) / 1e4 };
      if (k === n) Object.assign(o, c, { a: o.a });
      else {
        const s = o.s, x = s && from && (edge === 'l' || edge === 'r') ? s[0] + (c[edge] - from[0]) / (from[1] - from[0]) * (s[1] - s[0]) : c[edge], v = r3(Math.min(1, Math.max(0, x)));
        o[edge] = edge === 'l' ? Math.min(v, o.r - 0.1) : edge === 'r' ? Math.max(v, o.l + 0.1) : edge === 't' ? Math.min(v, o.b - 0.1) : Math.max(v, o.t + 0.1);
      }
      if (o.s && from0?.s && (side.length > 1 || side === 'v')) {
        const now = [o.s[0], o.s[1], o.v ?? null], was: (number | null)[] = o.was || [from0.s[0], from0.s[1], from0.v ?? null];
        if (was.some((x, i) => Math.abs((x ?? 0) - (now[i] ?? 0)) > 0.002)) o.was = was; else delete o.was;
      }
      if (kept(o)) cut[k] = o; else delete cut[k];
    }
  });
}
// The page these buttons are about: the one last changed by hand, until the view moves on, else the one in view.
let cropAt: number | null = null;
const cropPage = () => mgDrag?.n ?? cropAt ?? pageInView()?.n ?? 0;
function syncCropPage() {
  if (mode !== 'crop') return; const n = cropPage() + 1, m = pageNums().length, at = tx('Page {n} of {m}', { n, m });
  const [all, from, one] = $('#crScope').children; all.textContent = tx('All pages'); from.textContent = tx('From page {n} on', { n }); one.textContent = tx('Only page {n}', { n });
  all.title = tx('Changes count for every page'); from.title = tx('Changes count for page {n} and all after it', { n }); one.title = tx('Changes count for page {n} only', { n });
  setTool($('#crPageBtn'), m < 2 ? tx('Page {n}', { n }) : narrow.matches ? n + '/' + m : at, 'page', at);
}
for (const k of ['scroll', 'wheel', 'touchmove', 'pointerdown']) main.addEventListener(k, () => { if (mode !== 'crop' || mgDrag) return; if (k !== 'scroll') cropAt = null; syncCropPage(); }, { passive: true });
function syncCropRow() {
  const on = mode === 'crop', many = scoreEl.querySelectorAll('.page').length > 1; $('#cropRow').hidden = $('#cropCtx').hidden = !on; if (!on) { cropAt = null; return; } syncCropPage();
  const own = (l: any[]) => { const o = l.length && JSON.parse(l.at(-1)); return !!o && 'cut' in o && !('fl' in o); };   // only steps made here
  $('#crUndoBtn').disabled = !own(pointsUndo); $('#crRedoBtn').disabled = !own(pointsRedo);
  if (!piece.score?.cut) cropShow = false;
  const inner = cropFrame === 'margins', align = cropFrame === 'align', off = tx(inner ? 'Remove the margins' : align ? 'Take this page out of the alignment' : 'Remove the crop');
  $('#crScope').classList.toggle('off', align);   // the lines are always for one page
  $('#crShowBtn').disabled = !piece.score?.cut; $('#crOffBtn').disabled = inner ? !hasMargins(piece.score) : !piece.score?.cut;
  $('#crOffBtn').setAttribute('aria-label', off); $('#crOffBtn').title = inner || align ? off : tx('Show the whole page again. The file itself was never changed.');
  for (const b of $('#crFrame').children) b.setAttribute('aria-pressed', String(b.dataset.frame === cropFrame));
  const lost = outOfLine(piece.score); $('#crRealignBtn').hidden = !lost.length;
  $('#crRealignBtn').title = tx('Line up again, without changing the crop: page {list}', { list: lost.map(n => n + 1).join(', ') });
  $('#crShowBtn').setAttribute('aria-pressed', String(cropShow));
  $('#crSideBtn').hidden = $('#crScope').hidden = !many; $('#crSideBtn').setAttribute('aria-pressed', String(cropSide));
  for (const b of $('#crScope').children) b.setAttribute('aria-pressed', String(b.dataset.scope === cropScope));
}
const frameCss = (c: { l: number; r: number; t: number; b: number }) => `left:${c.l * 100}%;top:${c.t * 100}%;width:${(c.r - c.l) * 100}%;height:${(c.b - c.t) * 100}%`;
// The two frames of a page: the picked one has handles, the other is only a faint outline. The dashed lines say how the page
// lines up; Align makes them movable (Dan 2026-12-28).
function renderCropPage(pg: HTMLElement, n: number) {
  const sc = piece.score, c = cutOf(sc, n), e = c || NO_CUT, m = scrollOf(sc, n), inner = cropFrame === 'margins', align = cropFrame === 'align';
  const names: any = align ? {} : inner ? { l: tx('Left margin'), r: tx('Right margin'), t: tx('Top margin'), b: tx('Bottom margin') } : { l: tx('Left edge'), r: tx('Right edge'), t: tx('Top edge'), b: tx('Bottom edge') };
  for (const sd of ['l', 'r', 't', 'b']) pg.append(h('div', { class: 'mg mshade ' + sd, style: shadeCss(sd, e) }));
  if (inner || hasCrop(marginOf(sc, n))) pg.append(h('div', { class: 'mg mframe' + (inner ? ' on' : ''), style: frameCss(m) }));
  if ((inner || align) && hasCrop(c)) pg.append(h('div', { class: 'mg cframe', style: frameCss(e) }));
  if (!align) for (const sd of ['l', 'r', 't', 'b']) pg.append(h('button', { type: 'button', class: 'mg mhandle' + (inner ? ' inner' : ''), 'data-side': sd, 'aria-label': names[sd], style: handleCss(sd, inner ? m : e) }));
  const line = (cls: string, side: string, label: string, style: string) => pg.append(!align ? h('div', { class: `mg cguide thin${cls}`, 'aria-hidden': 'true', style }) : h('button', { type: 'button', class: 'mg cguide' + cls, 'data-side': side, 'aria-label': label, style }));
  const at = align ? alignLines(sc, n) : c, faint = (own: unknown) => own ? '' : ' guess';   // faint: only a proposal, the page doesn't line up there yet
  at?.s?.slice(0, at.s[2] ? 1 : 2).forEach((x, i) => line(faint(c?.s), i ? 's1' : 's0', i ? tx('Where the staves end') : tx('Where the staves start'), `left:${x * 100}%`));
  if (at?.v != null) line(' level' + faint(c?.v != null), 'v', tx('Height that lines up on all pages'), `top:${at.v * 100}%`);
}
// The lines of a page to drag in Align. Where nothing was found (or Auto crop never ran) they start at the systems the page
// has, else where the other pages have them.
function alignLines(sc: Score | null | undefined, n: number): { s: number[]; v: number } {
  const c = cutOf(sc, n), list = pageSystems(sc, n), bars = list.map(sy => sy.bars!).filter(b => b?.length > 1), rest = Object.values(sc?.cut || {}).filter(o => o.s && !o.s[2]), mid = (l: number[], or: number) => medianOf(l) ?? or;
  const s = c?.s || (bars.length ? [commonEdge(bars.map(b => b[0]), -1), commonEdge(bars.map(b => b.at(-1)!), 1)] : [mid(rest.map(o => o.s![0]), 0.08), mid(rest.map(o => o.s![1]), 0.92)]);
  const top = list[0]?.staves.reduce((a, b) => b.y < a.y ? b : a);
  return { s: [...s], v: c?.v ?? (top ? r3(staffLines(top, s[0])[0]) : mid(rest.filter(o => o.v != null).map(o => o.v!), 0.12)) };
}

/* Margins: page 1's are the default (sc.crop); pages where they differ have their own (sc.pageCrop). */
function storeMargins(sc: Score, all: Record<number, Crop>) {
  const clean = (n: number) => cleanCrop(all[n]) || { l: 0, r: 1 }, first = clean(0), own: Record<number, Crop> = {};
  for (let n = 1; n < pageCount(sc); n++) { const c = clean(n); if (JSON.stringify(c) !== JSON.stringify(first)) own[n] = c; }
  if (hasCrop(first)) sc.crop = first; else delete sc.crop;
  if (Object.keys(own).length) sc.pageCrop = own; else delete sc.pageCrop;
}
const allMargins = (sc: Score) => Object.fromEntries(Array.from({ length: pageCount(sc) }, (_, n) => [n, marginOf(sc, n)])) as Record<number, { l: number; r: number; t: number; b: number }>;
// One margin of page n was dragged to where it is in c. On aligned pages it counts from the staves and from the height that
// lines up, so it is at the same place in the music everywhere. At the edge of the crop: no margin on that side.
function setMargin(n: number, c: { l: number; r: number; t: number; b: number }, side: string) {
  const sc = piece.score!, edge = side as 'l' | 'r' | 't' | 'b', far = edge === 'l' || edge === 't' ? 0 : 1, all = allMargins(sc), from = cutOf(sc, n), wide = (o: PageCut) => o.s![1] - o.s![0];
  const none = Math.abs(c[edge] - (from || NO_CUT)[edge]) < 0.003;
  for (const k of scopePages(n)) {
    const to = cutOf(sc, k), m = all[k]; let v = c[edge];
    if (from?.s && to?.s && k !== n) {
      if (edge === 'l' || edge === 'r') v = to.s[0] + (v - from.s[0]) / wide(from) * wide(to);
      else if (from.v != null && to.v != null) v = to.v + (v - from.v) * from.a / wide(from) * wide(to) / to.a;
    }
    v = none ? far : r3(Math.min(1, Math.max(0, v)));
    m[edge] = edge === 'l' ? Math.min(v, m.r - 0.1) : edge === 'r' ? Math.max(v, m.l + 0.1) : edge === 't' ? Math.min(v, m.b - 0.1) : Math.max(v, m.t + 0.1);
  }
  editCut(() => {}, all);
}
// Margins for freshly aligned pages: a little beside the staves, equally far on every page. Above and below the crop is enough.
function autoMargins(sc: Score, cut: Record<number, PageCut>) {
  const all = allMargins(sc);
  for (const [k, { s, l, r }] of Object.entries(cut)) if (s && all[+k]) { const room = SIDE_ROOM * (s[1] - s[0]); all[+k].l = r3(Math.max(l, s[0] - room)); all[+k].r = r3(Math.min(r, s[1] + room)); }
  return all;
}

/* Side by side: the pages in one row, moved so that their first systems should stand equally high; a line runs through them all. */
let cropSide = false, sideZoom: number | null = null;   // sideZoom: the zoom from before
const sideOn = () => scoreEl.classList.contains('side'), sideWidth = () => (parseFloat(scoreEl.style.getPropertyValue('--sw')) || 300) * zoom;
function syncSide() {
  const on = mode === 'crop' && cropSide; if (on === sideOn()) return;
  const at = pageInView()?.n; scoreEl.classList.toggle('side', on);
  if (on) { sideZoom = zoom; sizeSide(); setZoom(1); } else if (sideZoom != null) { setZoom(sideZoom); sideZoom = null; }
  const pg = scoreEl.querySelector(`.page[data-p="${at}"]`) as HTMLElement | null;
  if (pg) requestAnimationFrame(() => { const r = clipOf(pg).getBoundingClientRect(), b = main.getBoundingClientRect(); if (on) main.scrollLeft += r.left - b.left - 8; else main.scrollTop += r.top - b.top - 4; drawPdfPages(++renderToken); });
}
// The tallest page fits the height, and a page is never wider than the view.
function sizeSide() {
  let most = 0; if (!scoreEl.style.getPropertyValue('--sw')) scoreEl.style.setProperty('--sw', '300px');
  for (const c of scoreEl.querySelectorAll('.pclip')) { const r = c.getBoundingClientRect(); if (r.width) most = Math.max(most, r.height / r.width + (+c.style.getPropertyValue('--drop') || 0)); }
  if (most) scoreEl.style.setProperty('--sw', Math.max(80, Math.min(main.clientWidth * 0.94, (main.clientHeight - 20) / most)).toFixed(1) + 'px');
}
new ResizeObserver(() => { if (sideOn()) { sizeSide(); drawPdfPages(++renderToken); } }).observe(main);
// The line through the first systems, in the preview too.
function renderAlignLines() {
  if (!sideOn()) return; sizeSide();
  for (const pg of scoreEl.querySelectorAll('.page')) { const c = cutOf(piece.score, +pg.dataset.p); if (c?.v != null) pg.append(h('div', { class: 'mg calign', 'aria-hidden': 'true', style: `top:${c.v * 100}%` })); }
}
// A mouse wheel turns up and down only: it moves the row as long as the pages fit the height.
main.addEventListener('wheel', (e: UiEvent) => {
  if (e.ctrlKey || !sideOn() || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || main.scrollHeight > main.clientHeight + 2) return;
  e.preventDefault(); main.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? main.clientWidth : 1);
}, { passive: false });
function openCrop() { staffEdit = false; cropShow = cropSide = false; cropFrame = 'crop'; setMode('crop'); }
$('#ctxCropBtn').onclick = openCrop;
$('#crDoneBtn').onclick = $('#crPageBtn').onclick = () => { setMode(videoOnly() ? 'points' : 'sync'); setTab('page'); };
$('#crAlignBtn').onclick = () => autoCrop();
$('#crRealignBtn').onclick = () => realign();
$('#crFrame').onclick = (e: UiEvent) => { const b = e.target.closest<HTMLElement>('[data-frame]'); if (b) { cropFrame = b.dataset.frame as typeof cropFrame; syncCropRow(); renderMargins(); } };
$('#crShowBtn').onclick = () => { cropShow = !cropShow; renderMargins(); syncCropRow(); };
$('#crUndoBtn').onclick = () => ptStep(pointsUndo, pointsRedo);
$('#crRedoBtn').onclick = () => ptStep(pointsRedo, pointsUndo);
$('#crSideBtn').onclick = () => { cropSide = !cropSide; renderMargins(); syncCropRow(); };
$('#crScope').onclick = (e: UiEvent) => { const b = e.target.closest<HTMLElement>('[data-scope]'); if (b) { cropScope = b.dataset.scope!; syncCropRow(); } };
// Taken off some pages, these still line up with the others; taken off all, everything is as in the file.
$('#crOffBtn').onclick = () => {
  const n = cropPage(), sc = piece.score!;
  if (cropFrame === 'margins') {
    const all = allMargins(sc), gone = scopePages(n).filter(k => hasCrop(all[k])); if (!gone.length) return toast(tx('This page has no margins.'));
    for (const k of gone) all[k] = { ...NO_CUT }; return editCut(() => {}, all);
  }
  if (cropFrame === 'align') {
    if (!cutOf(sc, n)?.s) return toast(tx('This page isn’t aligned.'));
    return editCut(cut => { const c = cut[n]; delete c.s; delete c.v; delete c.was; if (!kept(c)) delete cut[n]; });
  }
  const lined = (c: PageCut) => !!c.s && !hasCrop(c), pages = scopePages(n), every = Object.keys(sc.cut || {}).every(k => pages.includes(+k)), gone = pages.filter(k => { const c = cutOf(sc, k); return c && (every || !lined(c)); });
  if (!gone.length) return toast(tx('This page isn’t cropped.'));
  editCut(cut => { for (const k of gone) if (!every && cut[k].s) Object.assign(cut[k], NO_CUT); else delete cut[k]; });
};

/* Pages that stand askew are turned (Dan 2026-12-26). The file stays as it is: PDF pages are drawn turned, photos by the
   browser, and Detect reads the turned page. */
const turnOf = (sc: Score | null | undefined, n: number) => cutOf(sc, n)?.rot || 0;
// Turning by deg around (x, y), as the matrix of a canvas. null = not turned.
function turnMatrix(deg: number, x: number, y: number): [number, number, number, number, number, number] | null {
  if (!deg) return null; const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
}
// Where a spot of the page (page fractions) is once the page, a times as high as wide, is turned.
function turnSpot(deg: number, a: number) { const m = turnMatrix(deg, 0.5, a / 2) || [1, 0, 0, 1, 0, 0]; return (x: number, y: number) => [m[0] * x + m[2] * y * a + m[4], (m[1] * x + m[3] * y * a + m[5]) / a]; }
// For a photo: turned by the browser, and of it only what e shows (cut before turning, so the cut is turned back).
function turnCss(deg: number, e: { l: number; r: number; t: number; b: number }, a: number) {
  if (!deg) return ''; const back = turnSpot(-deg, a);
  return `;--rot:${deg}deg;--cpi:polygon(${[[e.l, e.t], [e.r, e.t], [e.r, e.b], [e.l, e.b]].map(([x, y]) => back(x, y).map(v => (v * 100).toFixed(3) + '%').join(' ')).join(',')})`;
}
function turnedGray(g: { gray: Uint8Array; w: number; h: number }, deg: number) {
  const { gray, w, h: H } = g, out = new Uint8Array(gray.length).fill(255), m = turnMatrix(-deg, w / 2, H / 2)!;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const u = m[0] * x + m[2] * y + m[4], v = m[1] * x + m[3] * y + m[5], i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= w - 1 || j >= H - 1) continue;
    const p = j * w + i, f = u - i, k = v - j; out[y * w + x] = (gray[p] * (1 - f) + gray[p + 1] * f) * (1 - k) + (gray[p + w] * (1 - f) + gray[p + w + 1] * f) * k;
  }
  return { gray: out, w, h: H };
}
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
// The pages that change how far they are turned when the crops become cut: by d degrees.
const turnsTo = (sc: Score, cut: Record<number, PageCut>) => [...new Set([...Object.keys(sc.cut || {}), ...Object.keys(cut)])].map(Number)
  .map(n => ({ n, d: (cut[n]?.rot || 0) - turnOf(sc, n), a: (cut[n] || sc.cut![n]).a })).filter(x => Math.abs(x.d) > 1e-6);
// Everything stored for page n moves along with the page when it is turned by d degrees.
const turnPage = (sc: Score, n: number, d: number, a: number) => movePage(sc, n, turnSpot(d, a), sy => turnSystem(sy, d, a));
type Spot = (x: number, y: number) => number[];
// at: the new place of any spot of the page.
function movePage(sc: Score, n: number, at: Spot, system: (sy: StaffSystem) => void) {
  const c = cropOf(sc, n), pts = (sc.points || []).filter(q => q.page === n && q.pt), moved: [Point, [WordLine | null, number, number][]][] = [];
  for (const q of pts) if (q.lx?.length) {   // lyrics positions set by hand keep to their line of words
    const sy = systemAt(sc, n, q.pt[1], q.pt[0]);
    moved.push([q, q.lx.map(e => { const l = sy && lxLine(sy, c, e), [x, y] = at(e[1], e[0] + (l ? lyRise(l, e[1]) : 0)); return [l, r4(x), r4(y)]; })]);
  }
  for (const q of pts) q.pt = at(q.pt[0], q.pt[1]).map(v => Math.min(1, Math.max(0, r4(v))));
  for (const sy of pageSystems(sc, n)) system(sy);
  for (const [q, l] of moved) q.lx = l.map(([line, x, y]) => [line ? lyMid(line) : y, x]);
}
function turnSystem(sy: StaffSystem, d: number, a: number) {
  const at = turnSpot(d, a), lean = (sk?: Slant) => ({ x: sk?.[0] ?? 0.5, k: sk?.[1] ?? 0 });
  // The new x of a spot at x on a line that is at y in the middle of its slant.
  const along = (y: number, sk?: Slant) => { const o = lean(sk); return (x: number) => r4(at(x, y + (x - o.x) * o.k)[0]); };
  const box = (o: Staff | WordLine) => {
    const { x, k } = lean(o.sk), [x1, y1] = at(x, o.y + o.h / 2), t = Math.tan(Math.atan(k * a) + d * Math.PI / 180), was = o.y;
    if (Math.abs(t) >= 0.0009) { o.sk = [r4(x1), r4(t / a)]; o.y = r4(y1 - o.h / 2); } else { delete o.sk; o.y = r4(y1 + (0.5 - x1) * t / a - o.h / 2); }
    return o.y - was;
  };
  const fx = along((sysTop(sy) + sysBot(sy)) / 2, sy.staves[0]?.sk);
  if (sy.bars) sy.bars = sy.bars.map(fx);
  if (sy.be) sy.be = { add: sy.be.add.map(fx), del: sy.be.del.map(fx) };
  for (const { l } of lyAll(sy)) {
    const f = along(lyMid(l), l.sk);
    if (l.w) l.w = l.w.map(p => p.map(f)); if (l.ext) l.ext = l.ext.map(f); if (l.x0 != null) l.x0 = f(l.x0); if (l.x1 != null) l.x1 = f(l.x1); if (l.be) l.be = f(l.be);
    if (l.sp) l.sp = l.sp.map(s => ({ ...s, x: f(s.x) })); box(l);
  }
  const by = sy.staves.map(box);
  for (const { l } of lyAll(sy)) { const o = l as any; if (o.cut && by[o.cut[0]] != null) o.cut = [o.cut[0], r4(o.cut[1] + by[o.cut[0]]), o.cut[2]]; }
}
// The same for what the timings hold: spots of points and tapped bars, in every set of times.
const turnTimes = (p: Piece, n: number, d: number, a: number) => moveTimes(p, n, turnSpot(d, a));
function moveTimes(p: Piece, n: number, at: Spot) {
  for (const l of [p.anchors, p.alt?.anchors, p.bars, ...storedSets(p).flatMap(s => Object.values(s))]) if (Array.isArray(l)) for (const o of l as { page?: number; pt?: number[] }[]) if (o.page === n && o.pt) o.pt = at(o.pt[0], o.pt[1]).map(r4);
}

/* Auto crop: the staves of every page get the same place and width; what lies outside the music and the text is cropped. */
// The value most systems of a page agree on; of equally common ones the outermost (dir -1 left, 1 right), so an indented
// first system or a short last one doesn't count.
function commonEdge(xs: number[], dir: number) {
  const near = (x: number) => xs.filter(y => Math.abs(x - y) < 0.012), best = xs.slice().sort((a, b) => near(b).length - near(a).length || (b - a) * dir)[0];
  return medianOf(near(best));
}
// How high the staves of a page are. Single heights are rounded, up to 2% off; the average of the usual ones is within 1%.
const staffSize = (l: number[]) => { const m = medianOf(l) || 0, near = l.filter(h => Math.abs(h - m) <= m * 0.06); return near.length ? near.reduce((a, b) => a + b) / near.length : 0; };
const medianOf = (l: number[]) => l.slice().sort((a, b) => a - b)[l.length >> 1];
// What is printed on a page, as [l, r, t, b] fractions. Dark borders and shadows of a scan, which touch the page's edge or
// lie right beside it, and specks don't count. keep: a box that always belongs to it (the music). dirty: there were some.
function printedBox(g: { gray: Uint8Array; w: number; h: number }, keep: number[] | null) {
  const C = 8, W = Math.ceil(g.w / C), H = Math.ceil(g.h / C), ink = new Uint8Array(W * H), seen = new Uint8Array(W * H);   // cells of 8 × 8 pixels; seen 2 = dirt
  for (let y = 0; y < g.h; y++) for (let x = 0, o = y * g.w; x < g.w; x++) if (g.gray[o + x] < 150) ink[(y / C | 0) * W + (x / C | 0)]++;
  const box = keep ? [Math.floor(keep[0] * W), Math.ceil(keep[1] * W) - 1, Math.floor(keep[2] * H), Math.ceil(keep[3] * H) - 1] : [W, -1, H, -1];
  const ex = W * 0.02, ey = H * 0.02; let dirty = false; const parts: number[][] = [];
  for (let i = 0; i < ink.length; i++) {
    if (ink[i] < 3 || seen[i]) continue;
    const list = [i]; seen[i] = 1; let x0 = W, x1 = 0, y0 = H, y1 = 0, sum = 0;
    for (let k = 0; k < list.length; k++) {
      const x = list[k] % W, y = list[k] / W | 0; sum += ink[list[k]];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { const j = v * W + u; if (ink[j] >= 3 && !seen[j]) { seen[j] = 1; list.push(j); } }
    }
    const edge = x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === H - 1 || x1 < ex || x0 >= W - ex || y1 < ey || y0 >= H - ey;
    const line = y1 - y0 > H * 0.2 && x1 - x0 < W * 0.02 && !!keep && (x1 < box[0] || x0 > box[1]);   // the long shadow of a fold
    if (edge || line) { if (sum > 40) { dirty = true; for (const j of list) seen[j] = 2; } continue; }
    if (sum >= 80) parts.push([x0, x1, y0, y1]);
  }
  // Sideways only what stands right beside the music counts (names of voices, braces): bits of the next page in a scan of
  // a book stand apart. Then everything above and below: title, page number, copyright.
  const far = keep ? W * 0.03 : W;
  for (let more = true; more;) {
    more = false;
    for (const [x0, x1] of parts) if (x1 >= box[0] - far && x0 <= box[1] + far && (x0 < box[0] || x1 > box[1])) { box[0] = Math.min(box[0], x0); box[1] = Math.max(box[1], x1); more = true; }
  }
  for (const [x0, x1, y0, y1] of parts) if (x0 <= box[1] && x1 >= box[0]) { box[2] = Math.min(box[2], y0); box[3] = Math.max(box[3], y1); }
  if (box[1] < box[0]) return null;
  // A little room around it, as far as there is no dirt.
  const [l, r, t, b] = box, clear = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (seen[y * W + x] === 2) return false; return true; };
  const grow = (at: number, step: number, end: number, free: (v: number) => boolean, pad = Math.round(W * 0.018)) => { for (let k = 0; k < pad && at !== end && free(at + step); k++) at += step; return at; };
  const wide = Math.round(W * 0.03), L = grow(l, -1, 0, x => clear(x, x, t, b), wide), R = grow(r, 1, W - 1, x => clear(x, x, t, b), wide);
  return { box: [L / W, Math.min(1, (R + 1) / W), grow(t, -1, 0, y => clear(L, R, y, y)) / H, Math.min(1, (grow(b, 1, H - 1, y => clear(L, R, y, y)) + 1) / H)].map(r3), dirty };
}
// lines: the size of its staves. tops: where its systems begin (their first staff's top line), rot: how far the page has to be turned, all in all. found: the systems just
// detected, on a page that had none.
interface PageEdges { n: number; a: number; s: [number, number] | null; lines: number; box: number[]; dirty: boolean; tops: number[]; rot: number; found?: StaffSystem[] }
// Pages Detect hasn't been run on yet: Auto crop does it (Dan 2026-12-28). Pages that have systems keep them.
const lacksSystems = (n: number) => !pageSystems(piece.score, n).length && !pageLocked(n);
// Reads one page: where its staves start and end (the systems of the song, else found now) and what is printed on it.
async function pageEdges(n: number): Promise<PageEdges | null> {
  const sc = piece.score!, barred = (sy: StaffSystem) => sy.bars?.length! > 1, own = structuredClone(pageSystems(sc, n)); let list = own.filter(barred), found: StaffSystem[] | undefined;
  if (!list.length) { const r = await systemsOf(n); list = (r?.systems || []).map((sys: any) => systemLayout(sys, r!.H, r!.W)); if (lacksSystems(n) && list.length) { dropInStaff(list); found = list; } list = list.filter(barred); }
  const keepKey = grayKey(n, cropOf(sc, n)); let g = grayKeep?.k === keepKey ? grayKeep.g : await pageGray(n); if (!g) return null;
  const a = g.h / g.w, ends = (): [number, number] | null => list.length ? [commonEdge(list.map(sy => sy.bars![0]), -1), commonEdge(list.map(sy => sy.bars!.at(-1)!), 1)] : null;
  let s = ends(), pts = (sc.points || []).filter(q => q.page === n && q.pt).map(q => q.pt!);
  // Straight first (Dan 2026-12-26): only what lies within the staves says how far the page leans.
  const lean = s ? straighten(g, Math.round(Math.max(0, s[0]) * g.w), Math.round(Math.min(1, s[1]) * g.w)).t : 0, d = Math.round(-Math.atan(lean) * 18000 / Math.PI) / 100, turn = Math.abs(d) >= 0.1 ? d : 0;
  if (turn) { g = turnedGray(g, turn); for (const sy of new Set([...list, ...own, ...(found || [])])) turnSystem(sy, turn, a); const at = turnSpot(turn, a); pts = pts.map(p => at(p[0], p[1])); s = ends(); }
  const high = list.flatMap(sy => sy.staves.filter(x => x.l && staffKind(x) !== 'pf').map(x => x.l![1] * a));
  // The music, its words and the points always stay in view.
  const ys = [...list, ...own].flatMap(sy => sy.staves.flatMap(x => { const l = staffLines(x); return [l[0], l[1]]; }).concat(lyAll(sy).flatMap(o => [o.l.y, o.l.y + o.l.h])));
  const xs = [...(s || []), ...pts.map(p => p[0])]; ys.push(...pts.map(p => p[1]));
  const lim = (v: number) => Math.min(1, Math.max(0, v)), keep = xs.length && ys.length ? [lim(Math.min(...xs)), lim(Math.max(...xs)), lim(Math.min(...ys)), lim(Math.max(...ys))] : null;
  const p = printedBox(g, keep); if (!p) return null;
  return { n, a: r4(a), s: s && s[1] - s[0] > 0.1 ? s : null, lines: staffSize(high), box: p.box, dirty: p.dirty,
    tops: list.map(sy => { const l = sy.staves.reduce((a, b) => b.y < a.y ? b : a); return staffLines(l, s![0])[0]; }).sort((p, q) => p - q), rot: Math.round((turnOf(sc, n) + turn) * 100) / 100, ...(found && { found }) };
}
// The height of every page that has to line up: its first system. A page that starts lower (a title above it) has fewer
// systems: if they stand like the later ones of the other pages, the height is where its first system would have been.
function levelsOf(list: { n: number; s: number[]; a: number; tops: number[]; top: number }[]) {
  const rel = list.map(p => p.tops.map(y => (y - p.tops[0]) * p.a / (p.s[1] - p.s[0]))), out = new Map<number, number>();
  const hits = (own: number[], ref: number[], by: number) => own.filter(y => ref.some(z => Math.abs(y + by - z) < 0.025)).length;
  const counts = rel.map(r => r.length), usual = medianOf(counts), full = rel.filter(r => r.length === usual);
  const ref = full.slice().sort((p, q) => full.reduce((s, r) => s + hits(r, q, 0) - hits(r, p, 0), 0))[0] || [];
  list.forEach((p, i) => {
    let best = 0, most = hits(rel[i], ref, 0);
    if (rel[i].length > 1 && rel[i].length < usual) for (const by of ref.slice(1)) { const k = hits(rel[i], ref, by); if (k > most && k > 1 && p.tops[0] - by * (p.s[1] - p.s[0]) / p.a >= p.top) { most = k; best = by; } }
    out.set(p.n, r4(p.tops[0] - best * (p.s[1] - p.s[0]) / p.a));
  });
  return out;
}
// The crops for pages read by pageEdges. Staves usually are equally large on all pages (Dan 2026-12-28), so where they are
// also equally long, their length gives the size, far more exactly than their height. On a page with only short systems
// (short for the size of its staves) it is the height that counts: its staves end where they would at the usual length.
// Staves printed clearly larger or smaller than on the other pages stay so.
function alignedCuts(list: PageEdges[]) {
  const cut: Record<number, PageCut> = {}, st = list.filter(p => p.s), wide = (p: PageEdges) => p.s![1] - p.s![0], long = (p: PageEdges) => wide(p) / p.lines;
  const sized = st.filter(p => p.lines), usual = sized.length ? medianOf(sized.map(long)) : 0, most = st.length ? medianOf(st.map(wide)) : 0;
  const short = (p: PageEdges) => p.lines ? long(p) < usual * 0.96 : wide(p) < most * 0.8;
  const full = st.filter(p => !short(p)), w = full.length ? medianOf(full.map(wide)) : most;
  // Up to 4% off is what measuring the height gives; more than 12% is another print size, not another scan.
  const length = (p: PageEdges) => { const x = p.lines * usual, off = Math.abs(x / w - 1); return x && off > 0.04 && off < 0.12 ? x : w; };
  for (const p of list) {
    if (!p.s && !p.dirty && !p.rot) continue;   // a page without music shows whole, unless its scan has ugly edges
    const [l, r, t, b] = p.box;
    cut[p.n] = { l, r, t, b, a: p.a, ...(p.s && { s: short(p) ? [p.s[0], r3(p.s[0] + length(p)), 1] : [...p.s] }), ...(p.rot && { rot: p.rot }) };
  }
  // The first page of music has the title above it, so it stays as it is up and down, and the others don't go by it (Dan 2026-12-28).
  for (const [n, v] of levelsOf(st.slice(1).map(p => ({ n: p.n, s: cut[p.n].s!, a: p.a, tops: p.tops, top: p.box[2] })))) cut[n].v = v;
  return cut;
}
// Reads all pages. null: stopped, or there are no staves (the message says so).
async function readPages() {
  const nums = pageNums(), id = piece.id, list: PageEdges[] = [];
  for (const n of nums) {
    if (nums.length > 1) toast(tx(lacksSystems(n) ? 'Detecting systems on page {n} of {m}…' : 'Reading page {n} of {m}…', { n: n + 1, m: nums.length }), 20000);
    await new Promise(ok => setTimeout(ok, 0));
    const p = await pageEdges(n); if (piece?.id !== id || mode !== 'crop') return toast(tx('Stopped. Nothing was changed.')), null;
    if (p) list.push(p);
  }
  if (list.some(p => p.s)) return list;
  toast(tx('No staves found on the pages, so there is nothing to line up. You can still crop each page by hand.'), 5000); return null;
}
async function busyCrop(fn: () => Promise<void>) {
  const btns = [$('#crAlignBtn'), $('#crRealignBtn')]; for (const b of btns) b.disabled = true;
  try { await fn(); } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { for (const b of btns) b.disabled = false; }
}
// Auto crop: detects systems where there are none, straightens, crops and lines up all pages, and sets margins if the song has none. The message says what it did.
const autoCrop = () => busyCrop(async () => {
  const list = await readPages(); if (!list) return;
  const sc = piece.score!, cut = alignedCuts(list), found = list.filter(p => p.found), turned = list.filter(p => p.rot !== turnOf(sc, p.n)).length, missed = pageNums().filter(n => !list.find(p => p.n === n)?.s), margins = hasMargins(sc) ? undefined : autoMargins(sc, cut);
  editCut(all => { for (const k of Object.keys(all)) delete all[+k]; Object.assign(all, cut); }, margins, found);
  const did = [found.length && txn('detected the systems on {n} pages', found.length), txn('cropped {n} pages', Object.keys(cut).length), turned && txn('straightened {n}', turned), tx('lined up the staves'), margins && tx('set the margins')].filter(Boolean).join(', ') + '.';
  toast(did[0].toUpperCase() + did.slice(1) + (missed.length ? ' ' + tx('No staves found on: {list}.', { list: missed.map(n => n + 1).join(', ') }) : ''), 6000);
});
// Pages out of line: the dashed lines were moved by hand, or a page with staves was never lined up while others were.
const outOfLine = (sc: Score | null | undefined) => !Object.values(sc?.cut || {}).some(c => c.s) ? [] : pageNums().filter(n => { const c = cutOf(sc, n); return c?.was || !c?.s && pageSystems(sc, n).some(sy => sy.bars?.length! > 1); });
// Lines these pages up again. What their crop shows stays.
const realign = () => busyCrop(async () => {
  const lost = outOfLine(piece.score), list = lost.some(n => !cutOf(piece.score, n)?.was) ? await readPages() : []; if (!list) return;
  const found = alignedCuts(list), done = lost.filter(n => cutOf(piece.score, n)?.was || found[n]?.s);
  if (!done.length) return toast(tx('No staves found on: {list}.', { list: lost.map(n => n + 1).join(', ') }));
  editCut(cut => {
    for (const n of done) {
      const c = cut[n];
      if (c?.was) { const [x, z, v] = c.was; c.s = [x!, z!, ...c.s!.slice(2)]; if (v != null) c.v = v; delete c.was; continue; }
      const { a, s, v, rot } = found[n]; cut[n] = { ...NO_CUT, ...c, a, s, ...(v != null && { v }), ...(rot && { rot }) };
    }
  });
  toast(txn('{n} pages lined up again.', done.length));
});
