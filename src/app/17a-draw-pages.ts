/* ---------- Drawing the pages of a PDF: only what is needed (Dan 2026-12-26) ---------- */
// A drawn page takes up to 30 MB, so only the pages in view have a picture, one page before them and two after them, and the
// pages the music goes to next (a repeat can jump back far). Pages further away give their picture back; they keep their
// size, so nothing moves. PDF.js also holds what a page is made of, for scans the whole picture in full size: that goes
// about 10 seconds after the last drawing or zoom. The PDF itself stays saved.
const AHEAD = 2, BEHIND = 1, HOLD_MS = 10000, HOLD_MOST = 6;
interface PdfPage { pg: HTMLElement; doc: any; n: number; key: string; size: number[]; page?: any; bad?: boolean }
interface PageView { todo: PdfPage[]; width: number; alive: () => boolean; now: { t: PdfPage; job: any } | null; busy: boolean; aim: HTMLElement | null }
const pageViews = new Map<HTMLElement, PageView>();   // by pane (main, compMain)
const pageViewOf = (box: HTMLElement) => { const v = pageViews.get(box); return v?.alive() ? v : null; };

// Gives the memory of a picture back at once; browsers (Safari above all) would keep it for a while.
function freeCanvas(cv: HTMLCanvasElement | null | undefined) { if (cv) { cv.width = cv.height = 0; delete cv.dataset.done; delete cv.dataset.paper; delete cv.dataset.w; } }

/* What PDF.js holds of pages it has read */
const held = new Set<any>(); let holdT: number | undefined;   // its pages, the one used last at the end
function holdPage(page: any) {
  held.delete(page); held.add(page); if (held.size > HOLD_MOST) dropHeld(held.values().next().value);
  holdSoon();
}
// While the page is still being drawn, PDF.js waits with this until it is done.
function dropHeld(page: any) { if (held.delete(page)) page.cleanup(); }
function holdSoon() { clearTimeout(holdT); holdT = window.setTimeout(freeHeld, HOLD_MS); }
function freeHeld() {
  for (const p of [...held]) dropHeld(p);
  // Pictures no view shows any more (kept so that switching views shows them at once), and the PDFs of other songs.
  for (const [k, cv] of [...pageCvs]) if (!piece || !cv.isConnected) { freeCanvas(cv); pageCvs.delete(k); }
  for (const l of lines.values()) if (!piece || !l.strips[0]?.clip.isConnected) freeLine(l);
  const own = piece ? allScoreIds(piece) : []; for (const id of [...pdfDocs.keys()]) if (!own.includes(id)) dropPdfDoc(id);
}
// Every drawing of a page goes through here. The caller may cancel() it.
// turn: how the page is turned to stand straight (turnMatrix). paper: the color behind it, white if not given.
function renderPage(page: any, cv: HTMLCanvasElement, viewport: any, cx = cv.getContext('2d'), turn?: number[] | null, paper?: string) {
  holdPage(page); for (const ev of ['contextlost', 'contextrestored']) cv.addEventListener(ev, pictureLost);
  const job = page.render({ canvasContext: cx, viewport, ...(turn && { transform: turn }), ...(paper && { background: paper }) });
  return { cancel: () => job.cancel(), promise: job.promise.finally(holdSoon) as Promise<void> };
}

/* Which pages */
const pageWidth = (t: PdfPage, width: number) => Math.min(2400, Math.round(width * Math.min(2, window.devicePixelRatio || 1) * (+(t.pg.parentNode as HTMLElement)?.style.getPropertyValue('--cs') || 1)));
const isDrawn = (t: PdfPage, width: number) => { const cv = t.pg.querySelector('canvas'); return !!cv?.dataset.done && cv.dataset.w === String(pageWidth(t, width)) && ['turn', 'part'].every(k => (cv.dataset[k] || '') === (t.pg.dataset[k] || '')); };
// The page the music goes to after the one it is on, and the page where a loop starts again.
function pagesSoon(box: HTMLElement) {
  if (mode !== 'practice') return [];
  const a = box === main ? piece.anchors : compAnchors(), i = box === main ? curIdx : compIdx, here = a[i]?.page, out: number[] = [];
  if (i >= 0) for (let k = i + 1; k < a.length; k++) if (a[k].page != null && a[k].page !== here) { out.push(+a[k].page!); break; }
  if (loopB != null) for (let k = a.length - 1; k >= 0; k--) if (a[k].page != null && a[k].t <= loopA!) { out.push(+a[k].page!); break; }
  return out;
}
// now: pages to draw before anything else, of those in view the one with the music first; draw: all pages to draw, in this order; keep: pages that may keep their picture.
function nearPages(box: HTMLElement, v: PageView) {
  const b = box.getBoundingClientRect(); if (!b.height || !b.width) return null;
  const off = v.todo.map(t => { const r = clipOf(t.pg).getBoundingClientRect(); return Math.max(r.top - b.bottom, b.top - r.bottom, ...(t.pg.closest('.side, .row') ? [r.left - b.right, b.left - r.right] : []), 0); });
  const least = Math.min(...off), seen = v.todo.filter((_, i) => off[i] <= least), first = v.todo.indexOf(seen[0]), last = v.todo.indexOf(seen.at(-1)!);
  const aim = v.todo.findIndex(t => t.pg === v.aim), at = (i: number) => i >= 0 && v.todo[i] ? [v.todo[i]] : [], range = (from: number, to: number) => v.todo.slice(Math.max(0, from), to + 1);
  const now = seen.includes(v.todo[aim]) ? [...new Set([v.todo[aim], ...seen])] : [...seen, ...at(aim)], soon = pagesSoon(box).flatMap(n => v.todo.filter(t => +t.pg.dataset.p! === n));
  const draw = [...new Set([...now, ...at(last + 1), ...soon, ...range(last + 2, last + AHEAD), ...range(first - BEHIND, first - 1)])];
  return { now, draw, keep: new Set([...draw, ...range(first - BEHIND - 1, last + AHEAD + 1)]) };
}

/* Drawing them */
// The pages of a view, new or at a new size. onFirst: the page in view is there (again).
function drawPages(box: HTMLElement, todo: PdfPage[], width: number, alive: () => boolean, onFirst: () => void) {
  const was = pageViews.get(box); was?.now?.job?.cancel();
  const v: PageView = { todo, width, alive, now: null, busy: false, aim: was?.aim || null }; pageViews.set(box, v); holdSoon();
  return drawNear(box, v, onFirst);
}
async function drawNear(box: HTMLElement, v: PageView, onFirst?: () => void) {
  if (v.busy) return; v.busy = true;
  try {
    while (pageViews.get(box) === v && v.alive()) {
      const near = nearPages(box, v); if (!near) return;   // not on the screen: drawn when it is (ResizeObserver below)
      for (const t of v.todo) if (!near.keep.has(t)) letGo(t);
      const t = near.draw.find(t => !t.bad && !isDrawn(t, v.width));
      if (t) await drawPage(v, t);
      if (onFirst && v.alive() && (!t || isDrawn(near.now[0], v.width))) { onFirst(); onFirst = undefined; }
      if (!t) return;
    }
  } finally { v.busy = false; }
}
async function drawPage(v: PageView, t: PdfPage) {
  const me = v.now = { t, job: null as any }, cv = h('canvas'), w = pageWidth(t, v.width), turn = t.pg.dataset.turn || '', part = t.pg.dataset.part || '', H = Math.round(w * t.size[1] / t.size[0]);
  try {
    t.page = await t.doc.getPage(t.n); if (!v.alive()) return;
    // Of a cropped page only what shows: a smaller picture, at its place on the page.
    const [l, top, r, b] = part ? part.split(',').map(Number) : [0, 0, 1, 1], x = Math.round(l * w), y = Math.round(top * H), pc = (v: number) => (v * 100).toFixed(4) + '%';
    cv.width = Math.max(1, Math.round(r * w) - x); cv.height = Math.max(1, Math.round(b * H) - y); cv.dataset.w = String(w);
    if (part) { cv.dataset.part = part; cv.style.cssText = `left:${pc(x / w)};top:${pc(y / H)};width:${pc(cv.width / w)};height:${pc(cv.height / H)}`; }
    else cv.style.aspectRatio = t.size.join(' / ');
    if (turn) cv.dataset.turn = turn;
    const m = turnMatrix(+turn, w / 2, H / 2) || [1, 0, 0, 1, 0, 0]; m[4] -= x; m[5] -= y;
    me.job = renderPage(t.page, cv, t.page.getViewport({ scale: w / t.size[0] }), undefined, turn || part ? m : null); await me.job.promise;
  } catch (e: any) {
    freeCanvas(cv); if (e?.name !== 'RenderingCancelledException' && v.alive()) { t.bad = true; console.warn('page ' + t.n, e); } return;
  } finally { v.now = null; }
  if (!v.alive() || lostCvs.has(cv)) return freeCanvas(cv);   // lost while it was drawn: drawNear draws it again
  const old = t.pg.querySelector('canvas'); cv.dataset.done = '1'; old?.replaceWith(cv); freeCanvas(old); pageCvs.set(t.key, cv); tintPaper(t.pg.closest<HTMLElement>('.pclip'));
}
function letGo(t: PdfPage) {
  const cv = t.pg.querySelector('canvas'); if (cv?.dataset.done) { freeCanvas(cv); delete cv.dataset.part; cv.style.cssText = 'aspect-ratio:' + t.size.join(' / '); if (pageCvs.get(t.key) === cv) pageCvs.delete(t.key); }
  if (t.page) { dropHeld(t.page); t.page = null; }
}
/* Pictures the browser threw away */
// A browser can lose what was drawn while the app is in the background: Android closes the process that holds the pictures when
// memory is short. The canvas stays, at its size, but empty, so the PDF was blank on return (Dan 2027-01-01). Such a page is
// drawn again. The browser tells with an event, but not every one does, so on return a dot of each picture is looked at as well.
const lostCvs = new WeakSet<HTMLCanvasElement>(); let lostT: number | undefined;
function pictureLost(e: Event) {
  if (e.type === 'contextlost') lostCvs.add(e.target as HTMLCanvasElement);
  clearTimeout(lostT); lostT = window.setTimeout(() => { if (!document.hidden) redrawLost(); }, 50);   // hidden: on return
}
// Which of these pictures are empty. A drawn page has paper everywhere, so a clear dot means it is gone.
function lostOf(cvs: HTMLCanvasElement[]) {
  const all = cvs.filter(cv => cv.dataset.done); if (!all.length) return new Set<HTMLCanvasElement>();
  // This large, the browser copies the dots where the pictures are, and only the dots are read back.
  const dots = h('canvas', { width: 256, height: 256 }), cx = dots.getContext('2d'); if (!cx) return new Set(all);
  all.forEach((cv, i) => cx.drawImage(cv, cv.width >> 1, cv.height >> 1, 1, 1, i % 256, i >> 8, 1, 1));
  const d = cx.getImageData(0, 0, 256, (all.length >> 8) + 1).data; freeCanvas(dots);
  return new Set(all.filter((cv, i) => lostCvs.has(cv) || !d[i * 4 + 3]));
}
function redrawLost() {
  if (!piece) return;
  const inLines = [...lines.values()].flatMap(l => l.strips.flatMap(s => s.pg.querySelector('canvas') || []));
  const views = [...pageViews].filter(([, v]) => v.alive()), inPages = views.flatMap(([, v]) => v.todo.flatMap(t => t.pg.querySelector('canvas') || []));
  const lost = lostOf([...new Set([...pageCvs.values(), ...inPages, ...inLines])]);
  for (const [box, v] of views) {
    for (const t of v.todo) { t.bad = false; if (lost.has(t.pg.querySelector('canvas')!)) letGo(t); }   // bad: there may have been no memory for it
    drawNearSoon(box, 0);
  }
  for (const [k, cv] of [...pageCvs]) if (lost.has(cv)) { freeCanvas(cv); pageCvs.delete(k); }
  for (const cv of inLines) if (lost.has(cv)) { freeCanvas(cv); cv.remove(); }
  for (const root of lines.keys()) drawLineSoon(root, 0);
}
// The view moved. A page in view without its picture is drawn at once; the ones around it wait until a scroll or fade is over.
const nearT = new Map<HTMLElement, number>();
function drawNearSoon(box: HTMLElement, ms = 40) {
  if (!pageViewOf(box) || nearT.has(box)) return;
  nearT.set(box, window.setTimeout(() => {
    nearT.delete(box); const v = pageViewOf(box), near = v && nearPages(box, v); if (!near) return;
    const due = near.now.some(t => !t.bad && !isDrawn(t, v.width)), t = v.now?.t;
    if (t && (!near.draw.includes(t) || (due && !near.now.includes(t)))) v.now!.job?.cancel();   // something else is needed now
    if (!due && rests.get(box)?.anim) return drawNearSoon(box, 250);
    drawNear(box, v);
  }, ms));
}
// Following is about to bring the page pg into view: its picture should be there by then.
function aimAt(box: HTMLElement, pg: HTMLElement) { const v = pageViewOf(box); if (v && v.aim !== pg) { v.aim = pg; drawNearSoon(box, 0); } }
for (const box of [main, compMain] as HTMLElement[]) {
  box.addEventListener('scroll', () => drawNearSoon(box), { passive: true });
  new ResizeObserver(() => drawNearSoon(box)).observe(box);
}
