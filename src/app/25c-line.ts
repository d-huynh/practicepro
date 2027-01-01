/* ---------- Continuous view (experimental, Dan 2026-12-25) ---------- */
// pdfView 'line': a score whose systems are known (Edit › Systems) is shown as one long line. Its systems
// stand side by side, a little apart, and one fits the height of the view. All of them stand on one line: the bottom line of
// the singer's staff. Singers put that line where they like it on the screen (scrolling, zooming), and following the music
// never moves it up or down (Dan 2026-12-26). There is room all around, so a system can be moved past the edges. It follows the music by the rules of a zoomed-in page: within a
// system the view moves sideways up to its end (scrollAlong and scrollDrift too), then it goes to the next one, in the middle
// of the view if all of it fits, in the way of its own settings, 'line.newSystem' and 'line.fade…'.
// Edit shows it too (Dan 2026-12-29), but for the tools that work on whole pages (wholePages). There the systems show more of what is
// above and below them, for words that were missed.
// Nothing about the song changes. Every system is a .pclip (the strip) with a .page of its own in it, placed so that only
// that system shows. A .page keeps the size of the whole page, so points, highlights and taps use page fractions as always;
// only which .page of page n is meant depends on the spot: pageAt(), or sysPage() for a system.
interface Strip {
  n: number; pg: HTMLElement; clip: HTMLElement; sys: StaffSystem[];
  /** What shows of the page (page fractions), the page's height / width, and its width in units (1 = the first page). */
  l: number; r: number; t: number; b: number; a: number; s: number;
  /** Up and down as practice shows it: the size at 100% goes by that, in Edit too. */
  t0: number; b0: number;
  /** Where it starts in the line and how wide it is, in units; whole: a page without systems. */
  at: number; w: number; whole: boolean;
  /** Its page of the PDF, still to be drawn. */
  pdf: { doc: any; n: number; key: string } | null;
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
const lineOn = (sc: Score | null | undefined) => ls.get('pdfView') === 'line' && isSheet(sc) && !videoOnly() && hasSystems(sc) && !(sc === piece?.score && wholePages());
// Edit's tools for whole pages: the crop, the locks, the systems themselves (new ones can be anywhere on a page), and two experiments.
const wholePages = () => mode === 'crop' || (staffOn() && /page|systems/.test(staffTab)) || (mode !== 'practice' && !!(cmpView || readView));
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

// The element of the open score's page n that shows the system sy.
function sysPage(n: number | string, sy?: StaffSystem | null): HTMLElement | null {
  const l = lineIn(main), s = l && sy && l.strips.find(s => s.sys.includes(sy)); return s ? s.pg : pageAt(scoreEl, n, sy ? [0.5, (sysTop(sy) + sysBot(sy)) / 2] : null);
}
// The part of page n that is read (cropOf), but no wider than what shows of the system in the line.
function shownCrop(n: number, pg: HTMLElement): Crop {
  const c = cropOf(piece.score, n), s = lineIn(main)?.strips.find(s => s.pg === pg); return s ? { ...c, l: Math.max(c.l, s.l), r: Math.min(c.r, s.r) } : c;
}
// Page n of the open score's PDF, for tools that read the page itself.
const pdfPageOf = (n: number): { doc: any; n: number; key: string } | null | undefined => lineIn(main)?.strips.find(s => s.n === n)?.pdf || pdfDoc?.find((t: any) => +t.pg.dataset.p === n);

/* Building it */
type Cut = Pick<Strip, 'l' | 'r' | 't' | 'b' | 't0' | 'b0' | 'sys'>;
// What shows of page n: a cut for each of its systems, or the page itself without any. first: no system comes before this page.
function lineCuts(sc: Score, n: number, first: boolean): Cut[] {
  // The left and right margins, where the song has some (Dan 2026-12-29). Else from the start of the staves to the last barline;
  // the first system of the piece then keeps what stands before it.
  const c = cropOf(sc, n), m = marginOf(sc, n), s = scrollOf(sc, n), ml = m.l > 0.001 ? s.l : null, mr = m.r < 0.999 ? s.r : null, list = lineSystems(sc, n);
  if (!list.length) { const t = c.t ?? 0, b = c.b ?? 1; return [{ l: ml ?? c.l, r: mr ?? c.r, t, b, t0: t, b0: b, sys: [] }]; }
  let end = c.t ?? 0; const more = mode !== 'practice' ? 0.045 : 0;
  return list.map((sys, i) => {
    const bars = sys.flatMap(sy => sy.bars?.length! > 1 ? [sy.bars!] : []), l = bars.length ? Math.min(...bars.map(b => b[0])) - 0.003 : c.l, r = bars.length ? Math.max(...bars.map(b => b.at(-1)!)) + 0.003 : c.r;
    // Up and down as far as its own notes and words go, and a little of the room beside them (tempo marks, slurs).
    const [top, bot] = sysReach(sys), next = list[i + 1] ? sysReach(list[i + 1])[0] : c.b ?? 1;
    const t = (d: number) => Math.max(0, Math.min(top, Math.max(end, top - d))), b = (d: number) => Math.min(1, Math.max(bot, Math.min(next, bot + d)));
    const cut = { l: ml ?? (first && !i ? Math.min(c.l, l) : Math.max(0, l)), r: mr ?? Math.min(1, r), t0: t(0.025), b0: b(0.012), t: t(Math.max(0.025, more)), b: b(Math.max(0.012, more)), sys }; end = bot;
    return cut;
  });
}
const pageScale = (sc: Score, n: number) => cutOf(sc, n) ? 1 / cutView(sc, n, false).w : 1;
async function buildLine(root: HTMLElement, sc: Score, box: HTMLElement, alive: () => boolean, urls: string[]) {
  const all = h('div'), todo = await buildPages(all, sc, alive, urls, () => {}, false, null); if (!todo) return false;
  const strips: Strip[] = [];
  for (const src of all.querySelectorAll('.page') as NodeListOf<HTMLElement>) {
    const n = +src.dataset.p!, pdf = todo.find((x: any) => x.pg === src), img = src.querySelector('img'); let a = 1.414;
    if (pdf) { const v = (await pdf.doc.getPage(pdf.n)).getViewport({ scale: 1 }); a = v.height / v.width; }
    else if (img) { try { await img.decode(); a = img.naturalHeight / img.naturalWidth; } catch {} }
    if (!alive()) return false;
    const scale = pageScale(sc, n);
    for (const x of lineCuts(sc, n, !strips.some(x => x.sys.length))) {
      const pg = h('div', { class: 'page', 'data-p': n, ...(turnOf(sc, n) && { 'data-turn': turnOf(sc, n) }) }, h('i', { class: 'hit', 'aria-hidden': 'true' })), clip = h('div', { class: 'pclip strip' }, pg);
      if (img) pg.append(img.cloneNode()); else if (!pdf) pg.append(...[...src.childNodes].map(e => e.cloneNode(true)));
      strips.push({ n, pg, clip, ...x, a, s: scale, at: 0, w: 0, whole: !x.sys.length, pdf: pdf ? { doc: pdf.doc, n: pdf.n, key: pdf.key } : null });
    }
  }
  const was = lines.get(root), line: Line = { sc, box, strips, up: 0, h: 0, lw: 0, busy: false, px: 0, py: 0, cw: 0, ch: 0, y: was?.sc === sc ? was.y : savedLineY(box), x: 0, on: null };
  was?.job?.cancel(); lines.set(root, line); if (was) freeLine(was);
  root.replaceChildren(...strips.map(s => s.clip)); lineLook(root); sizeLine(root); return true;
}
// The systems, the margins or the mode changed (Edit): the line shows it, without being built again unless systems came or went.
// False = it is being built again.
function syncStrips() {
  const l = lineIn(main); if (!l || l.sc !== piece?.score || !l.strips[0]?.clip.isConnected) return true;
  let first = true, dirty = false; const by = new Map<number, Strip[]>(); for (const s of l.strips) by.set(s.n, [...(by.get(s.n) || []), s]);
  const next: [Strip, Cut][] = [];
  for (const [n, own] of by) {
    const cuts = lineCuts(l.sc, n, first); if (cuts.some(c => c.sys.length)) first = false;
    if (cuts.length !== own.length || cuts.some((c, i) => !c.sys.length !== own[i].whole)) { places.set(l.sc, { ...places.get(l.sc), go: systemInView(main, l.sc, l) }); renderScore(); return false; }
    cuts.forEach((c, i) => next.push([own[i], c]));
  }
  for (const [s, c] of next) {
    const moved = (['l', 'r', 't', 'b'] as const).some(k => Math.abs(s[k] - c[k]) > 1e-4), cv = s.pg.querySelector('canvas');
    if (moved && cv) cv.dataset.w = '';   // drawn again; the old picture stays until then
    dirty ||= moved; Object.assign(s, c);
  }
  if (dirty) sizeLine(scoreEl);
  return true;
}
// The other view comes to the front (editOtherView): its line moves along with its elements, without the main view's marks.
function swapLines() {
  const a = lines.get(scoreEl), b = lines.get(compEl); lines.delete(scoreEl); lines.delete(compEl);
  if (b) lines.set(scoreEl, Object.assign(b, { box: main })); if (a) lines.set(compEl, Object.assign(a, { box: compMain }));
}
// After that, the line is there already: only what was drawn on it goes.
function lineKept(root: HTMLElement, sc: Score) {
  const l = lines.get(root); if (!l || !isLine(root) || l.sc !== sc || l.strips[0]?.clip.parentNode !== root) return false;
  for (const s of l.strips) for (const e of [...s.pg.children]) if (!e.matches('canvas, img, .hit, .empty')) e.remove();
  return true;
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

// The singer's staff in each system (each given as its staves). Where their part has none (it rests, or the voices aren't set there), the staff in its place:
// as in the nearest system that has one, so the line of staves doesn't jump. Without a voice, the top staff.
function singerStaves(sung: Staff[][]): Staff[] {
  const part = practicePart(), div = practiceDiv(part), of = (s: Staff[]) => [...s].sort((a, b) => a.y - b.y);
  // Voices only: a piano staff doesn't count, unless there is nothing else.
  const voices = (s: Staff[]) => { const all = of(s), v = all.filter(x => staffKind(x) !== 'pf'); return v.length ? v : all; };
  const own = sung.map(s => part ? partStaff(of(s), part, div) : null);
  return sung.map((s, i) => {
    const list = voices(s); let st = own[i];
    if (!st) {
      const j = own.reduce((m, o, k) => o && (m < 0 || Math.abs(k - i) < Math.abs(m - i)) ? k : m, -1), there = j < 0 ? [] : voices(sung[j]), at = j < 0 ? 0 : Math.max(0, there.indexOf(own[j]!));
      st = list[there.length === list.length ? at : there.length < 2 ? 0 : Math.round(at / (there.length - 1) * (list.length - 1))];
    }
    return st!;
  });
}
/* Its size: one system fits the height; on a narrow screen at least two fifths of its width show. */
function sizeLine(root: HTMLElement) {
  const l = lines.get(root); if (!l || !isLine(root)) return;
  // The bottom line of the singer's staff is at the same height all along.
  const sung = l.strips.filter(s => !s.whole), own = singerStaves(sung.map(s => s.sys.flatMap(sy => sy.staves))), base = new Map(sung.map((s, i) => [s, staffLines(own[i], (s.l + s.r) / 2)[1]]));
  const above = (k: 't' | 't0') => Math.max(...sung.map(s => (base.get(s)! - s[k]) * s.a * s.s)), below = (k: 'b' | 'b0') => Math.max(...sung.map(s => (s[k] - base.get(s)!) * s.a * s.s));
  l.up = above('t'); l.h = l.up + below('b'); const fit = above('t0') + below('b0');
  const H = l.h, pc = (v: number) => (v * 100).toFixed(4) + '%'; let at = 0;
  for (const s of l.strips) {
    if (s.whole) s.s = H / ((s.b - s.t) * s.a);   // a page without systems shows whole
    s.at = at; s.w = (s.r - s.l) * s.s; at += s.w + LINE_GAP;
    const top = s.whole ? -s.t * s.a * s.s : l.up - base.get(s)! * s.a * s.s;
    s.clip.style.cssText = `--w:${s.w.toFixed(5)}`;
    Object.assign(s.clip.dataset, { cl: s.l, cr: s.r, ct: s.t, cb: s.b });
    s.pg.querySelector<HTMLElement>('.hit')!.style.cssText = `left:${pc(s.l)};width:${pc(s.r - s.l)};top:${pc(s.t)};height:${pc(s.b - s.t)}`;
    s.pg.style.cssText = `left:${pc(-s.l / (s.r - s.l))};width:${pc(1 / (s.r - s.l))};top:${pc(top / H)};aspect-ratio:1 / ${s.a.toFixed(5)};--cp:inset(${pc(s.t)} 0 ${pc(1 - s.b)} 0)` + turnCss(turnOf(l.sc, s.n), { l: 0, r: 1, t: s.t, b: s.b }, s.a);
  }
  const cw = l.box.clientWidth, ch = l.box.clientHeight, lw = Math.min(ch * 0.98 / fit, cw * 2.5); if (!(lw > 0)) return;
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
const lineX = (l: Line, s: Strip) => l.px + s.at * lineK(l) - (lineFits(l, s) ? (l.cw - s.w * lineK(l)) / 2 + lineLean(l, s.w * lineK(l)) : standStart(l.box, lineEdge(l)));
// How far from the middle the singer moved a system that fits; it still shows whole.
const lineLean = (l: Line, w: number) => { const most = Math.max(0, (l.cw - w) / 2); return mode === 'practice' ? Math.max(-most, Math.min(most, (standOf(l.box).ox || 0) * l.cw)) : 0; };
// Where the staves' line is in the view (0 = top) as long as nobody moved it: the system is in the middle.
const lineHome = (l: Line) => l.h * lineK(l) <= l.ch ? (l.ch / 2 + (l.up - l.h / 2) * lineK(l)) / l.ch : 0.5;
const lineY = (l: Line) => (l.py + l.up * lineK(l) - l.box.scrollTop) / l.ch;
function savedLineY(box: HTMLElement): number | null {
  const y = standOf(box, 'line-').at; return typeof y === 'number' && y > 0.05 && y < 1 ? y : null;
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
// Brings the system of pg to its place.
function lineTo(pg: HTMLElement) { const l = lineIn(main), s = l?.strips.find(s => s.pg === pg); if (l && s) { l.on = s; glide(main, main.scrollTop, lineX(l, s)); } }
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
      if (lostCvs.has(cv)) { freeCanvas(cv); continue; }   // lost while it was drawn: once more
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
  if (!piece || viewBusy || ptDrag) return;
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
    if (go.first && !rowIn(box)) toTop(box);
    else {
    const pg = box.querySelector<HTMLElement>(`.page[data-p="${go.n}"]`), e = pg?.getBoundingClientRect();
    if (pg && rowIn(box)) showRowPage(box, pg, go.first ? 0 : go.y);
    else if (e) box.scrollTop = box.scrollTop + e.top + go.y * e.height - box.getBoundingClientRect().top - 8;
    }
  } else { box.scrollTop = go.a * box.scrollHeight; box.scrollLeft = go.b! * box.scrollWidth; }
  r.came = placeOf(box);
}

/* Following: like pages (25-follow.ts), sideways within a system up to its end */
// Where the view goes for a point at x (px in the view as it rests); ex: where the phrase ends. a, b: the system's edges, px too.
function lineSpot(l: Line, el: HTMLElement, x: number, ex: number | null, a: number, b: number) {
  const w = l.cw, m = lineEdge(l), m0 = standStart(l.box, m), fm = ls.get('follow'), next = l.on?.pg !== el;
  if (b - a <= w - 2 * m) return next || fm === 'center' || x < w * 0.02 || x > w * 0.98 ? a - (w - b + a) / 2 - lineLean(l, b - a) : 0;
  // Wider than the view: like a zoomed-in page (followSpot), from its start to its end, with a little room at both.
  const pad = w * 0.06, fits = ex != null && ex - x < w - 2 * pad, start = Math.abs(a - m0) < 2;
  if (!next && fm === 'needed' && !(x < w * 0.12 && !start) && x <= w * 0.8 && !(fits && ex! > w - pad / 2)) return 0;
  let by = x - w * (fm === 'center' ? standPoint(l.box) : 0.3);
  if (fm !== 'center') {
    if (next && x - a < w * 0.75) by = a - m0;
    if (ex != null && (fits || !next)) by = Math.min(Math.max(by, ex - w + pad), x - pad);
  }
  return Math.max(Math.min(by, b + m - w), a - m0);
}
// Whether the view fades to its next place. Smart, on to a later system: what counts is how far its start is past the right edge
// of the view, not how far the view moves. So a system right beside the one that ends scrolls in, also when the view moves by its
// whole width (Dan 2026-12-29). Back in the song the whole way counts. Scrolling past many systems would only be a blur, so a far jump always fades.
function lineFades(l: Line, box: HTMLElement, el: HTMLElement, to: { left: number }) {
  const w = box.clientWidth, d = to.left - box.scrollLeft, how = ls.get('line.newSystem'), from = how === 'smart' ? w * ls.get('line.fadeFrom') / 100 : w * 0.25;
  const s = l.strips.find(s => s.pg === el), out = d > 0 && s ? Math.max(0, l.px + s.at * lineK(l) - box.scrollLeft - w) : 0, left = (d > 0 ? -out : -d) / w * 100;
  if (Math.abs(d) > w * 3) return { left, fade: true, why: 'jump' as const };
  if (how === 'scroll') return { left, fade: false, why: 'scroll' as const };
  const other = l.on && l.on.pg !== el, fade = other ? how === 'fade' || out > from || -d > from : -d > from;
  return { left, fade, why: how === 'fade' ? (fade ? 'fade' as const : 'same' as const) : fade ? 'over' as const : 'short' as const };
}
