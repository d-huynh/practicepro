/* ---------- Continuous horizontal scrolling (experimental, Dan 2026-12-25) ---------- */
// newSystem = 'line': in practice, a score whose systems are known (Edit › Systems) is shown as one long line. Its systems
// stand side by side, one fits the height of the view, and while the music plays the line moves along with it.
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
interface Line { sc: Score; box: HTMLElement; strips: Strip[]; up: number; down: number; lw: number; who: string; bars: number[]; pace: { a: unknown; n: number; v: number } | null; busy: boolean }
const lines = new Map<HTMLElement, Line>();   // by pane content (scoreEl, compEl)
const lineOn = (sc: Score | null | undefined) => mode === 'practice' && ls.get('newSystem') === 'line' && isSheet(sc) && !videoOnly() && hasSystems(sc);
const hasSystems = (sc: Score | null | undefined) => Object.values(sc?.systems || {}).some(l => l.some(sy => sy.staves?.length));
const lineIn = (box: HTMLElement) => { const l = lines.get(box === main ? scoreEl : compEl); return l && (box === main ? scoreEl : compEl).classList.contains('oneline') ? l : null; };
const isLine = (root: HTMLElement) => root.classList.contains('oneline');
const LINE_AT = 0.33;   // where the music being sung is in the view (0 = left edge)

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
      const pg = h('div', { class: 'page', 'data-p': n }), clip = h('div', { class: 'pclip strip' }, pg);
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
  const line: Line = { sc, box, strips, up: 0, down: 0, lw: 0, who: '', bars: [], pace: null, busy: false };
  lines.set(root, line);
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
const lineWho = () => { const p = practicePart(); return p + practiceDiv(p); };
function sizeLine(root: HTMLElement) {
  const l = lines.get(root); if (!l || !isLine(root)) return;
  // The singer's staff (else the top one) is at the same height all along the line.
  const part = practicePart(), div = practiceDiv(part), eye = (s: Strip) => {
    const x = (s.l + s.r) / 2, st = s.sys[0].staves[0];
    const own = s.sys.map(sy => staffBand({ id: '', page: s.n, pt: [x, (sysTop(sy) + sysBot(sy)) / 2 + lyRise(sy.staves[0], x)] }, part, l.sc, div)).find(b => b?.lines), g = own?.lines || staffLines(st, x);
    return (g[0] + g[1]) / 2;
  };
  l.who = lineWho();
  const sung = l.strips.filter(s => !s.whole), mid = new Map(sung.map(s => [s, eye(s)]));
  l.up = Math.max(...sung.map(s => (mid.get(s)! - s.t) * s.a * s.s)); l.down = Math.max(...sung.map(s => (s.b - mid.get(s)!) * s.a * s.s));
  const H = l.up + l.down, pc = (v: number) => (v * 100).toFixed(4) + '%'; let at = 0; l.bars = []; l.pace = null;
  for (const s of l.strips) {
    if (s.whole) s.s = H / ((s.b - s.t) * s.a);   // a page without systems shows whole
    s.at = at; s.w = (s.r - s.l) * s.s; at += s.w;
    const top = s.whole ? -s.t * s.a * s.s : l.up - mid.get(s)! * s.a * s.s;
    s.clip.style.cssText = `--w:${s.w.toFixed(5)}`;
    s.pg.style.cssText = `left:${pc(-s.l / (s.r - s.l))};width:${pc(1 / (s.r - s.l))};top:${pc(top / H)};aspect-ratio:1 / ${s.a.toFixed(5)};--cp:inset(${pc(s.t)} 0 ${pc(1 - s.b)} 0)`;
    for (const x of s.sys[0]?.bars || []) { const u = s.at + (x - s.l) * s.s; if (u > (l.bars.at(-1) ?? -1) + 0.01) l.bars.push(u); }
  }
  const lw = Math.min(l.box.clientHeight * 0.98 / H, l.box.clientWidth * 2.5); if (!(lw > 0)) return;
  const v = rests.get(l.box), was = l.lw, x = l.box.scrollLeft + l.box.clientWidth * LINE_AT;
  l.lw = lw; root.style.setProperty('--lw', lw.toFixed(2) + 'px'); root.style.setProperty('--h', H.toFixed(5));
  if (was && Math.abs(was - lw) > 0.5) { if (v) dropView(l.box); l.box.scrollLeft = x * lw / was - l.box.clientWidth * LINE_AT; regrip.add(l.box); }
  drawLineSoon(root);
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
      const k = l.lw * lineZoom(root), w = l.box.clientWidth, x0 = l.box.scrollLeft, off = (s: Strip) => Math.max(s.at * k - x0 - w, x0 - (s.at + s.w) * k, 0) * (s.at * k < x0 ? 1.5 : 1);
      for (const s of l.strips) if (off(s) > 6 * w) s.pg.querySelector('canvas')?.remove();
      const dpr = Math.min(2, devicePixelRatio || 1), size = (s: Strip) => { const pw = s.s * k * dpr; return pw * Math.min(1, Math.sqrt(7e6 / (pw * (s.r - s.l) * pw * s.a * (s.b - s.t)))); };
      const s = l.strips.filter(s => s.pdf && !no.has(s) && off(s) < 2.5 * w && s.pg.querySelector('canvas')?.dataset.w !== String(Math.round(size(s)))).sort((a, b) => off(a) - off(b))[0]; if (!s) return;
      const pw = size(s), cv = h('canvas', { 'data-w': Math.round(pw) });
      try {
        const page = await s.pdf!.doc.getPage(s.pdf!.n), scale = pw / page.getViewport({ scale: 1 }).width;
        cv.width = Math.max(1, Math.round(pw * (s.r - s.l))); cv.height = Math.max(1, Math.round(pw * s.a * (s.b - s.t)));
        cv.style.cssText = `left:${s.l * 100}%;top:${s.t * 100}%;width:${(s.r - s.l) * 100}%;height:${(s.b - s.t) * 100}%`;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: page.getViewport({ scale, offsetX: -s.l * pw, offsetY: -s.t * pw * s.a }) }).promise;
      } catch { no.add(s); continue; }   // the PDF was closed meanwhile, or the page can't be drawn
      cv.dataset.done = '1'; s.pg.querySelector('canvas')?.remove(); s.pg.prepend(cv);
    }
  } finally { l.busy = false; }
}
const lineZoom = (root: HTMLElement) => +root.style.getPropertyValue('--zoom') || 1;
for (const [box, root] of [[main, scoreEl], [compMain, compEl]] as [HTMLElement, HTMLElement][]) {
  box.addEventListener('scroll', () => { if (isLine(root)) drawLineSoon(root, 120); }, { passive: true });
  // A mouse wheel turns up and down only: with nothing to scroll that way, it moves the line.
  box.addEventListener('wheel', e => {
    if (e.ctrlKey || !isLine(root) || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || box.scrollHeight > box.clientHeight + 2) return;
    e.preventDefault(); box.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? box.clientWidth : 1);
  }, { passive: false });
}
// Practice and Edit, or another choice for the next system, show the score in another way: built again when that changes.
function syncLine() {
  if (!piece || viewBusy) return;
  if (isPages() && scoreEl.classList.contains('pages') && isLine(scoreEl) !== lineOn(piece.score)) { renderScore(); return; }
  if (splitOn() && compEl.classList.contains('pages') && isLine(compEl) !== lineOn(piece.alt!.score)) renderComp();
}

/* Following */
// The view was brought to a point. While the music plays the line keeps moving by itself (lineAhead); here only a jump.
function lineFollow(box: HTMLElement, to: { top: number; left: number }, v: any, pk: string) {
  const w = box.clientWidth, far = Math.abs(to.left - v.x), y = Math.abs(to.top - v.y) > 4;
  if (v.early?.from === pk) return;   // already on its way to the next point
  v.early = null;
  if (v.pk === pk && v.anim) return;
  regrip.delete(box); v.pk = pk; v.ahead = false; rests.set(box, v);
  if (!audio.paused && !stillMotion() && !y && far < w * 0.5) return;
  if (far < 4 && !y) return;
  far > w * 1.5 ? turnTo(box, to.top, to.left) : glide(box, to.top, to.left);
}
// How far to scroll sideways for a point at x (px in the view). Paused, a point well in view stays where it is.
function lineLeft(box: HTMLElement, left: number, x: number) {
  const w = box.clientWidth, still = audio.paused || stillMotion();
  if (ls.get('follow') === 'needed' && still && x > w * 0.08 && x < w * 0.7) return left;
  return left + x - w * linePlace();
}
const linePlace = () => ls.get('follow') === 'center' ? 0.5 : LINE_AT;
const lineU = (l: Line, p: Point | Anchor) => { const s = p?.pt && p.page != null ? stripAt(l, p.page, p.pt) : null; return s ? s.at + (p.pt![0] - s.l) * s.s : null; };
// Units per ms from one point to the next, in the middle of all pairs: what is far faster is a jump (a skipped ending).
function linePace(l: Line, a: Anchor[]) {
  if (l.pace?.a === a && l.pace.n === a.length) return l.pace.v;
  const vs: number[] = [], pts = a.filter(x => x.pt && forPart(x, curPart(), null)); let was: number | null = null;
  pts.forEach((x, i) => { const u = lineU(l, x), dt = i ? x.t - pts[i - 1].t : 0; if (u != null && was != null && dt > 200 && u > was) vs.push((u - was) / dt); was = u; });
  l.pace = { a, n: a.length, v: vs.length ? medianOf(vs) : 0 }; return l.pace.v;
}
// Where the music is in the line at time t, in units; i, n: the point being sung and the next one.
function lineSpot(l: Line, a: Anchor[], i: number, n: Anchor | undefined, t: number) {
  const c = a[i], x0 = c ? lineU(l, c) : n ? lineU(l, n) : null; if (x0 == null || !c) return x0;
  const x1 = n ? lineU(l, n) : null, t1 = n ? n.t : Math.max(c.t + 1, (audio.duration || 0) * 1000), pace = linePace(l, a), dt = Math.max(1, t1 - c.t);
  const end = l.strips.at(-1)!.at + l.strips.at(-1)!.w, p = Math.max(0, Math.min(1, (t - c.t) / dt));
  if (x1 != null && x1 >= x0 && (!pace || x1 - x0 < 0.5 || (x1 - x0) / dt < pace * 4)) return x1 - x0 < 0.001 ? x0 : musicX(l.bars, x0, x1, p);
  return Math.min(end, x0 + pace * p * dt);   // it goes back (a repeat), skips something, or was the last point
}
// Every frame while the music plays. Moved by hand, the line rests until takeOver().
function lineAhead(l: Line, a: Anchor[], cur: number, oth: number, t: number, dt: number) {
  const box = l.box, w = box.clientWidth, i = oth >= 0 ? oth : cur, k = l.lw * lineZoom(box === main ? scoreEl : compEl);
  if (stillMotion() || l.strips.at(-1)!.at * k + l.strips.at(-1)!.w * k <= w) return;
  let v = rests.get(box);
  if (!v) {
    if ((i >= 0 && !regrip.has(box)) || byHand(box)) return;
    regrip.delete(box); v = restOf(box); rests.set(box, v);
  }
  if (v.early && t >= v.early.at - 300 && t < v.early.t) return;
  v.early = null; if (v.anim) return;
  if (!ownView(box, v)) return dropView(box);
  const n = a[nextShown(a, cur, oth)], c = a[i], wait = n && c?.pt ? (n.t - t) / (audio.playbackRate || 1) : -1;
  if (wait > 0 && wait < 2500 && !(loopB != null && n.t >= loopB)) {
    // The next point is a jump away (a repeat, something skipped): the line gets there by its time, as pages do.
    const u = lineU(l, n), end = lineSpot(l, a, i, n, n.t - 1), go = u == null ? v.x : Math.max(0, Math.min(u * k - w * linePlace(), box.scrollWidth - w)), d = Math.abs(go - v.x);
    if (u != null && end != null && Math.abs(u - end) * k > w * 0.25 && d > w * 0.25) {
      const turn = d > w * 1.5, [before, all] = fadeSpan(); if (wait <= (turn ? before + all : glideMs(box, 0, d).all) + EARLY) {
        v.early = { from: spotKey(String(c.page), c.pt!), t: n.t, at: t }; v.pk = spotKey(String(n.page), n.pt!); v.ahead = false;
        return turn ? turnTo(box, v.y, go, performance.now() + wait - all - EARLY / 2) : glide(box, v.y, go, 1, wait - EARLY / 2);
      }
    }
  }
  const x = lineSpot(l, a, i, n, t + 150); if (x == null) return;
  const want = Math.max(0, Math.min(x * k - w * linePlace(), box.scrollWidth - w)), d = want - v.x;
  if (Math.abs(d) > w * 1.5) return turnTo(box, v.y, want);
  if (Math.abs(d) > w * 0.25) return glide(box, v.y, want);
  if (Math.abs(d) < 0.1) return;
  v.ahead = true; putView(box, v, v.y, v.x + d * (1 - Math.exp(-dt / 150)));
}
