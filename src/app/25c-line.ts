/* ---------- Continuous view (experimental, Dan 2026-12-25) ---------- */
// pdfView 'line': in practice, a score whose systems are known (Edit › Systems) is shown as one long line. Its systems
// stand side by side, a little apart, and one fits the height of the view. All of them stand on one line: the bottom line of
// the singer's staff. Singers put that line where they like it on the screen (scrolling, zooming), and following the music
// never moves it up or down (Dan 2026-12-26). There is room all around, so a system can be moved past the edges. It follows the music by the rules of a zoomed-in page: within a
// system the view moves sideways up to its end (scrollAlong and scrollDrift too), then it goes to the next one, in the middle
// of the view if all of it fits, in the way of its own settings, 'line.newSystem' and 'line.fade…'.
// Nothing about the song changes. Every system is a .pclip (the strip) with a .page of its own in it, placed so that only
// that system shows. A .page keeps the size of the whole page, so points, highlights and taps use page fractions as always;
// only which .page of page n is meant depends on the spot: pageAt().
interface Strip {
  n: number; pg: HTMLElement; clip: HTMLElement; sys: StaffSystem[];
  /** What shows of the page (page fractions), the page's height / width, and its width in units (1 = the first page). */
  l: number; r: number; t: number; b: number; a: number; s: number;
  /** Where it starts in the line and how wide it is, in units; whole: a page without systems. */
  at: number; w: number; whole: boolean;
  /** Its page of the PDF, still to be drawn. */
  pdf: { doc: any; n: number } | null;
}
interface Line { sc: Score; box: HTMLElement; strips: Strip[]; up: number; h: number; lw: number; busy: boolean;
  /** The room around the systems, and the size of the view it was made for, in px. */
  px: number; py: number; cw: number; ch: number;
  /** The line the staves stand on: its height in the view (0 = top) if the singer moved it, null = the system is in the middle. */
  y: number | null;
  /** What is in the middle of the view, in units, and the system the view was brought to last. */
  x: number; on: Strip | null;
  /** The drawing in progress. */
  job?: { cancel(): void } | null }
const lines = new Map<HTMLElement, Line>();   // by pane content (scoreEl, compEl)
const lineOn = (sc: Score | null | undefined) => mode === 'practice' && ls.get('pdfView') === 'line' && isSheet(sc) && !videoOnly() && hasSystems(sc);
const hasSystems = (sc: Score | null | undefined) => Object.values(sc?.systems || {}).some(l => l.some(sy => sy.staves?.length));
// Whether the settings are about continuous view: it is on, and the open score (if any) can show in it.
const lineShown = (): boolean => ls.get('pdfView') === 'line' && (!piece || hasSystems(isPages() ? piece.score : piece.alt?.score));
const lineIn = (box: HTMLElement) => { const l = lines.get(box === main ? scoreEl : compEl); return l && (box === main ? scoreEl : compEl).classList.contains('oneline') ? l : null; };
const isLine = (root: HTMLElement) => root.classList.contains('oneline');
const LINE_GAP = 0.035;   // between two systems, in units

// The element of page n that shows the spot pt.
function pageAt(root: HTMLElement, n: number | string | undefined, pt?: number[] | null): HTMLElement | null {
  const l = isLine(root) ? lines.get(root) : null;
  if (!l) return root.querySelector<HTMLElement>(`.page[data-p="${n}"]`);
  return stripAt(l, +n!, pt)?.pg || null;
}
function stripAt(l: Line, n: number, pt?: number[] | null) {
  const own = l.strips.filter(s => s.n === n); if (own.length < 2 || !pt) return own[0] || null;
  const sy = systemAt(l.sc, n, pt[1], pt[0]), far = (s: Strip) => Math.max(s.t - pt[1], pt[1] - s.b, 0);
  return own.find(s => sy && s.sys.includes(sy)) || own.reduce((a, b) => far(b) < far(a) ? b : a);
}

/* Building it */
async function buildLine(root: HTMLElement, sc: Score, box: HTMLElement, alive: () => boolean, urls: string[]) {
  const all = h('div'), todo = await buildPages(all, sc, alive, urls, () => {}, false, null); if (!todo) return false;
  const strips: Strip[] = [];
  for (const src of all.querySelectorAll('.page') as NodeListOf<HTMLElement>) {
    const n = +src.dataset.p!, pdf = todo.find((x: any) => x.pg === src), img = src.querySelector('img'); let a = 1.414;
    if (pdf) { const v = (await pdf.doc.getPage(pdf.n)).getViewport({ scale: 1 }); a = v.height / v.width; }
    else if (img) { try { await img.decode(); a = img.naturalHeight / img.naturalWidth; } catch {} }
    if (!alive()) return false;
    const c = cropOf(sc, n), s = cutOf(sc, n) ? 1 / cutView(sc, n, false).w : 1;
    const add = (x: Pick<Strip, 'l' | 'r' | 't' | 'b'>, sys: StaffSystem[]) => {
      const pg = h('div', { class: 'page', 'data-p': n, ...(turnOf(sc, n) && { 'data-turn': turnOf(sc, n) }) }), clip = h('div', { class: 'pclip strip' }, pg);
      if (img) pg.append(img.cloneNode()); else if (!pdf) pg.append(...[...src.childNodes].map(e => e.cloneNode(true)));
      Object.assign(clip.dataset, { cl: x.l, cr: x.r, ct: x.t, cb: x.b });
      strips.push({ n, pg, clip, sys, ...x, a, s, at: 0, w: 0, whole: !sys.length, pdf: pdf ? { doc: pdf.doc, n: pdf.n } : null });
    };
    const list = lineSystems(sc, n);
    if (!list.length) add({ l: c.l, r: c.r, t: c.t ?? 0, b: c.b ?? 1 }, []);
    let end = c.t ?? 0;
    list.forEach((sys, i) => {
      // From the start of the staves to the last barline. The first system of the piece keeps what stands before it.
      const bars = sys.flatMap(sy => sy.bars?.length! > 1 ? [sy.bars!] : []), l = bars.length ? Math.min(...bars.map(b => b[0])) - 0.003 : c.l, r = bars.length ? Math.max(...bars.map(b => b.at(-1)!)) + 0.003 : c.r;
      // Up and down as far as its own notes and words go, and a little of the room beside them (tempo marks, slurs).
      const [top, bot] = sysReach(sys), next = list[i + 1] ? sysReach(list[i + 1])[0] : c.b ?? 1;
      const t = Math.min(top, Math.max(end, top - 0.025)), b = Math.max(bot, Math.min(next, bot + 0.012));
      add({ l: strips.some(x => x.sys.length) ? Math.max(0, l) : Math.min(c.l, l), r: Math.min(1, r), t: Math.max(0, t), b: Math.min(1, b) }, sys); end = bot;
    });
  }
  const was = lines.get(root), line: Line = { sc, box, strips, up: 0, h: 0, lw: 0, busy: false, px: 0, py: 0, cw: 0, ch: 0, y: was?.sc === sc ? was.y : savedLineY(box), x: 0, on: null };
  was?.job?.cancel(); lines.set(root, line); if (was) freeLine(was);
  root.replaceChildren(...strips.map(s => s.clip)); lineLook(root); sizeLine(root); return true;
}
// The systems of a page from top to bottom; staves that were found as systems of their own but belong together are one.
function lineSystems(sc: Score, n: number) {
  const as = sameSystems(sc, n), out = new Map<number, StaffSystem[]>();
  pageSystems(sc, n).forEach((sy, i) => { if (sy.staves?.length) out.set(as[i], [...(out.get(as[i]) || []), sy]); });
  return [...out.values()].sort((a, b) => sysReach(a)[0] - sysReach(b)[0]);
}
// From the highest to the lowest spot of a system, its words and its slant included.
function sysReach(sys: StaffSystem[]) {
  const e = Math.max(...sys.map(sy => Math.abs(sy.staves[0].sk?.[1] || 0) / 2));
  return [Math.min(...sys.map(sysTop)) - e, Math.max(...sys.flatMap(sy => [sysBot(sy), ...lyAll(sy).map(o => o.l.y + o.l.h)])) + e];
}
const lineLook = (root: HTMLElement) => { root.classList.add('pages', 'oneline'); root.style.setProperty('--fit', '1'); };

/* Its size: one system fits the height; on a narrow screen at least two fifths of its width show. */
function sizeLine(root: HTMLElement) {
  const l = lines.get(root); if (!l || !isLine(root)) return;
  // The bottom line of the singer's staff (else of the top one) is at the same height all along.
  const part = practicePart(), div = practiceDiv(part), foot = (s: Strip) => {
    const x = (s.l + s.r) / 2, st = s.sys[0].staves[0];
    const own = s.sys.map(sy => staffBand({ id: '', page: s.n, pt: [x, (sysTop(sy) + sysBot(sy)) / 2 + lyRise(sy.staves[0], x)] }, part, l.sc, div)).find(b => b?.lines), g = own?.lines || staffLines(st, x);
    return g[1];
  };
  const sung = l.strips.filter(s => !s.whole), base = new Map(sung.map(s => [s, foot(s)]));
  l.up = Math.max(...sung.map(s => (base.get(s)! - s.t) * s.a * s.s)); l.h = l.up + Math.max(...sung.map(s => (s.b - base.get(s)!) * s.a * s.s));
  const H = l.h, pc = (v: number) => (v * 100).toFixed(4) + '%'; let at = 0;
  for (const s of l.strips) {
    if (s.whole) s.s = H / ((s.b - s.t) * s.a);   // a page without systems shows whole
    s.at = at; s.w = (s.r - s.l) * s.s; at += s.w + LINE_GAP;
    const top = s.whole ? -s.t * s.a * s.s : l.up - base.get(s)! * s.a * s.s;
    s.clip.style.cssText = `--w:${s.w.toFixed(5)}`;
    s.pg.style.cssText = `left:${pc(-s.l / (s.r - s.l))};width:${pc(1 / (s.r - s.l))};top:${pc(top / H)};aspect-ratio:1 / ${s.a.toFixed(5)};--cp:inset(${pc(s.t)} 0 ${pc(1 - s.b)} 0)` + turnCss(turnOf(l.sc, s.n), { l: 0, r: 1, t: s.t, b: s.b }, s.a);
  }
  const cw = l.box.clientWidth, ch = l.box.clientHeight, lw = Math.min(ch * 0.98 / H, cw * 2.5); if (!(lw > 0)) return;
  const first = !l.lw; Object.assign(l, { lw, cw, ch, px: Math.round(cw * 0.9), py: Math.round(ch * 0.9) });
  for (const [k, v] of [['--lw', lw.toFixed(2) + 'px'], ['--h', H.toFixed(5)], ['--gap', String(LINE_GAP)], ['--px', l.px + 'px'], ['--py', l.py + 'px']]) root.style.setProperty(k, v);
  if (first) l.x = (lineX(l, l.strips[0]) + cw / 2 - l.px) / lineK(l);
  placeLine(l);
  drawLineSoon(root);
}
/* Where the view is */
const lineK = (l: Line) => l.lw * lineZoom(l.box === main ? scoreEl : compEl);   // px per unit
const lineEdge = (l: Line) => Math.max(16, l.cw * 0.06);   // what a system keeps from the edges of the view
const lineFits = (l: Line, s: Strip) => s.w * lineK(l) <= l.cw - 2 * lineEdge(l);
// How far to scroll sideways for a system: it is in the middle, or starts at the left when it is wider than the view.
const lineX = (l: Line, s: Strip) => l.px + s.at * lineK(l) - (lineFits(l, s) ? (l.cw - s.w * lineK(l)) / 2 : lineEdge(l));
// Where the staves' line is in the view (0 = top) as long as nobody moved it: the system is in the middle.
const lineHome = (l: Line) => l.h * lineK(l) <= l.ch ? (l.ch / 2 + (l.up - l.h / 2) * lineK(l)) / l.ch : 0.5;
const lineY = (l: Line) => (l.py + l.up * lineK(l) - l.box.scrollTop) / l.ch;
function savedLineY(box: HTMLElement): number | null {
  const y = (box === main ? piece?.vstate?.[vsKey()] : piece?.vstate?.compLine)?.at; return typeof y === 'number' && y > 0.05 && y < 1 ? y : null;
}
// Puts the view back to its place, after its size, the voice or the saved place changed.
function placeLine(l: Line) {
  const top = l.py + l.up * lineK(l) - (l.y ?? lineHome(l)) * l.ch, left = l.px + l.x * lineK(l) - l.cw / 2;
  if (Math.abs(top - l.box.scrollTop) < 1 && Math.abs(left - l.box.scrollLeft) < 1) return;
  dropView(l.box); l.box.scrollTop = top; l.box.scrollLeft = left; regrip.add(l.box);
}
// The view was scrolled or zoomed: what is in it now. Following only moves it sideways, so up and down it was the singer.
function noteLine(box: HTMLElement) {
  const l = lineIn(box); if (!l || !l.lw || l.cw !== box.clientWidth || l.ch !== box.clientHeight || !l.strips[0].clip.isConnected) return;
  const y = lineY(l); l.x = (box.scrollLeft + l.cw / 2 - l.px) / lineK(l); l.y = Math.abs(y - lineHome(l)) * l.ch > 4 ? y : null;
}
// Back to where it stands when nobody has moved it.
function lineReset(box: HTMLElement) {
  const l = lineIn(box); if (!l) return;
  const s = l.on || l.strips.reduce((a, b) => Math.abs(b.at + b.w / 2 - l.x) < Math.abs(a.at + a.w / 2 - l.x) ? b : a);
  l.y = null; l.x = (lineX(l, s) + l.cw / 2 - l.px) / lineK(l); placeLine(l);
}
new ResizeObserver(() => { for (const root of [scoreEl, compEl] as HTMLElement[]) if (isLine(root)) sizeLine(root); }).observe(main);
new ResizeObserver(() => { if (isLine(compEl)) sizeLine(compEl); }).observe(compMain);

/* Drawing: only the systems in and near the view have a picture, sharp at the size they are shown. */
const lineT = new Map<HTMLElement, number>();
function drawLineSoon(root: HTMLElement, ms = 60) { if (!lineT.has(root)) lineT.set(root, window.setTimeout(() => { lineT.delete(root); drawLine(root); }, ms)); }
async function drawLine(root: HTMLElement) {
  const l = lines.get(root); if (!l || l.busy || !isLine(root) || l.box.hidden) return;
  l.busy = true;
  try {
    for (const no = new Set<Strip>(); lines.get(root) === l && isLine(root);) {
      const k = lineK(l), w = l.box.clientWidth, x0 = l.box.scrollLeft - l.px, off = (s: Strip) => Math.max(s.at * k - x0 - w, x0 - (s.at + s.w) * k, 0) * (s.at * k < x0 ? 1.5 : 1);
      for (const s of l.strips) if (off(s) > 6 * w) { const cv = s.pg.querySelector('canvas'); freeCanvas(cv); cv?.remove(); }
      const dpr = Math.min(2, devicePixelRatio || 1), size = (s: Strip) => { const pw = s.s * k * dpr; return pw * Math.min(1, Math.sqrt(7e6 / (pw * (s.r - s.l) * pw * s.a * (s.b - s.t)))); };
      const s = l.strips.filter(s => s.pdf && !no.has(s) && off(s) < 2.5 * w && s.pg.querySelector('canvas')?.dataset.w !== String(Math.round(size(s)))).sort((a, b) => off(a) - off(b))[0]; if (!s) return;
      const pw = size(s), cv = h('canvas', { 'data-w': Math.round(pw) });
      try {
        const page = await s.pdf!.doc.getPage(s.pdf!.n), scale = pw / page.getViewport({ scale: 1 }).width;
        cv.width = Math.max(1, Math.round(pw * (s.r - s.l))); cv.height = Math.max(1, Math.round(pw * s.a * (s.b - s.t)));
        cv.style.cssText = `left:${s.l * 100}%;top:${s.t * 100}%;width:${(s.r - s.l) * 100}%;height:${(s.b - s.t) * 100}%`;
        l.job = renderPage(page, cv, page.getViewport({ scale, offsetX: -s.l * pw, offsetY: -s.t * pw * s.a }), undefined, turnMatrix(turnOf(l.sc, s.n), (0.5 - s.l) * pw, (0.5 - s.t) * pw * s.a)); await (l.job as any).promise;
      } catch { freeCanvas(cv); no.add(s); continue; } finally { l.job = null; }   // the PDF was closed meanwhile, or the page can't be drawn
      if (lines.get(root) !== l) return freeCanvas(cv);
      const old = s.pg.querySelector('canvas'); freeCanvas(old); old?.remove(); cv.dataset.done = '1'; s.pg.prepend(cv);
    }
  } finally { l.busy = false; }
}
const freeLine = (l: Line) => { for (const s of l.strips) { const cv = s.pg.querySelector('canvas'); freeCanvas(cv); cv?.remove(); } };
const lineZoom = (root: HTMLElement) => +root.style.getPropertyValue('--zoom') || 1;
for (const [box, root] of [[main, scoreEl], [compMain, compEl]] as [HTMLElement, HTMLElement][]) {
  box.addEventListener('scroll', () => { if (isLine(root)) { noteLine(box); drawLineSoon(root, 120); } }, { passive: true });
  // A mouse wheel turns up and down only: while a whole system fits the height, it moves the line.
  box.addEventListener('wheel', e => {
    const l = lineIn(box); if (e.ctrlKey || !l || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || l.h * lineK(l) > box.clientHeight + 2) return;
    e.preventDefault(); box.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? box.clientWidth : 1);
  }, { passive: false });
}
// Practice and Edit, or continuous view on and off, show the score in another way: built again when that changes.
function syncLine() {
  if (!piece || viewBusy) return;
  if (isPages() && scoreEl.classList.contains('pages') && isLine(scoreEl) !== lineOn(piece.score)) { leaveView(main, piece.score!); renderScore(); return; }
  if (splitOn() && compEl.classList.contains('pages') && isLine(compEl) !== lineOn(piece.alt!.score)) { leaveView(compMain, piece.alt!.score!); renderComp(); }
}
// The line and the pages show the same music (Dan 2026-12-28): the other one opens at the system in view, or, when this one
// wasn't moved, exactly where it was left. at: where each was left (pages: parts of the whole size); came: where this one opened.
type Place = { a: number; b: number | null };
const places = new WeakMap<Score, { line?: Place; pages?: Place; came?: Place; go?: Place | { n: number; y: number; first: boolean } }>();
const placeOf = (box: HTMLElement): Place => { const l = lineIn(box); return l ? { a: l.x, b: l.y } : { a: box.scrollTop / (box.scrollHeight || 1), b: box.scrollLeft / (box.scrollWidth || 1) }; };
function leaveView(box: HTMLElement, sc: Score) {
  const r = places.get(sc) || {}, l = lineIn(box), now = placeOf(box), other = l ? r.pages : r.line;
  const still = r.came && Math.abs(r.came.a - now.a) * (l ? lineK(l) : box.scrollHeight) < 4;
  r[l ? 'line' : 'pages'] = now; r.go = still && other || systemInView(box, sc, l); places.set(sc, r);
}
function systemInView(box: HTMLElement, sc: Score, l: Line | null) {
  if (l) { const s = l.strips.find(s => l.x <= s.at + s.w + LINE_GAP / 2) || l.strips.at(-1)!; return { n: s.n, y: s.t, first: s === l.strips[0] }; }
  const top = box.getBoundingClientRect().top; let seen: { n: number; y: number; first: boolean } | undefined;
  for (const pg of box.querySelectorAll<HTMLElement>('.page[data-p]')) {
    const c = clipOf(pg).getBoundingClientRect(), e = pg.getBoundingClientRect(), n = +pg.dataset.p!; if (c.bottom <= top || (isRow(rootOf(box)) && pg !== rowSpot(box)?.pg)) continue;
    seen ||= { n, y: 0.5, first: false };
    for (const sys of lineSystems(sc, n)) { const [a, b] = sysReach(sys), y = (a + b) / 2; if (e.top + y * e.height > top) return { n, y, first: false }; }
  }
  return seen;
}
// Called when the pages or the line are built.
function arriveView(box: HTMLElement, sc: Score) {
  const r = places.get(sc), go = r?.go, l = lineIn(box); if (!r || !go) return;
  r.go = undefined;
  if (l) {
    if ('n' in go) { const s = stripAt(l, go.n, [0.5, go.y]); if (s) { l.on = s; l.x = (lineX(l, s) + l.cw / 2 - l.px) / lineK(l); } }
    else l.x = go.a;
    if (!(l.lw > 0)) return;
    placeLine(l); drawLineSoon(l.box === main ? scoreEl : compEl);
  } else if ('n' in go) {
    const pg = box.querySelector<HTMLElement>(`.page[data-p="${go.n}"]`), e = pg?.getBoundingClientRect();
    if (pg && rowIn(box)) showRowPage(box, pg, go.first ? 0 : go.y);
    else if (e) box.scrollTop = go.first ? 0 : box.scrollTop + e.top + go.y * e.height - box.getBoundingClientRect().top - 8;
  } else { box.scrollTop = go.a * box.scrollHeight; box.scrollLeft = go.b! * box.scrollWidth; }
  r.came = placeOf(box);
}

/* Following: like pages (25-follow.ts), sideways within a system up to its end */
// Where the view goes for a point at x (px in the view as it rests); ex: where the phrase ends. a, b: the system's edges, px too.
function lineSpot(l: Line, el: HTMLElement, x: number, ex: number | null, a: number, b: number) {
  const w = l.cw, m = lineEdge(l), fm = ls.get('follow'), next = l.on?.pg !== el;
  if (b - a <= w - 2 * m) return next || fm === 'center' || x < w * 0.02 || x > w * 0.98 ? a - (w - b + a) / 2 : 0;
  // Wider than the view: like a zoomed-in page (followSpot), from its start to its end, with a little room at both.
  const pad = w * 0.06, fits = ex != null && ex - x < w - 2 * pad, start = Math.abs(a - m) < 2;
  if (!next && fm === 'needed' && !(x < w * 0.12 && !start) && x <= w * 0.8 && !(fits && ex! > w - pad / 2)) return 0;
  let by = x - w * (fm === 'center' ? 0.5 : 0.3);
  if (fm !== 'center') {
    if (next && x - a < w * 0.75) by = a - m;
    if (ex != null && (fits || !next)) by = Math.min(Math.max(by, ex - w + pad), x - pad);
  }
  return Math.max(Math.min(by, b + m - w), a - m);
}
// Whether the view fades to its next place. Scrolling past many systems would only be a blur, so a far jump always fades.
function lineFades(l: Line, box: HTMLElement, el: HTMLElement, to: { left: number }) {
  const w = box.clientWidth, d = to.left - box.scrollLeft, how = ls.get('line.newSystem'), from = how === 'smart' ? w * ls.get('line.fadeFrom') / 100 : w * 0.25;
  if (Math.abs(d) > w * 3) return { fade: true, why: 'jump' as const };
  if (how === 'scroll') return { fade: false, why: 'scroll' as const };
  const other = l.on && l.on.pg !== el, fade = other ? how === 'fade' || Math.abs(d) > from : -d > from;
  return { fade, why: how === 'fade' ? (fade ? 'fade' as const : 'same' as const) : fade ? 'over' as const : 'short' as const };
}
