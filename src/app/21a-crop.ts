/* ---------- Cropping and aligning pages (PDF-17) ---------- */
// Dan 2026-12-24: unlike margins, a crop really hides the edges of a page (some scans are ugly), in practice too. The
// file stays whole: sc.cut only says what shows, and an older version of the app shows the whole pages.
// sc.cut = { page: { l, r, t, b, a, s? } }: the part that shows (page fractions) and a, the page's height / width.
// s = [x0, x1]: where the page's staves start and end. Pages with s are drawn so that these line up and are equally wide
// on all of them, so cropping one page never changes the size of its notes. s[2] = 1: a page with only short systems; its
// x1 is where they would end at the size of the other pages.
const cutOf = (sc: Score | null | undefined, n: number): PageCut | null => sc?.cut?.[n] || null;
const NO_CUT = { l: 0, r: 1, t: 0, b: 1 };
const pageCount = (sc: Score) => scoreFiles(sc).reduce((n: number, it: FileRef) => n + (isPdfFile(it) ? it.pages || 1 : 1), 0) as number;
let cropShow = false;   // Crop: the result shows instead of the whole pages with their handles
// Edit › Margins shows the pages as they are ('off'); Crop shows them whole but aligned, the hidden part shaded ('whole').
const cutMode = () => mode === 'margins' ? 'off' : mode === 'crop' && !cropShow ? 'whole' : '';
// What the pane shows of page n: from x, w wide (page widths; it can reach past the page's edges). Pages with staves share
// one view, the others another: as much room beside the staves (or the page) as the page that needs most.
function cutView(sc: Score, n: number, whole: boolean) {
  const c = cutOf(sc, n), [a, z] = c?.s || [0, 1], w = z - a;
  let L = -Infinity, R = -Infinity;
  for (let i = 0, N = Math.max(pageCount(sc), n + 1); i < N; i++) {
    const o = cutOf(sc, i); if (!!o?.s !== !!c?.s) continue;
    const [p, q] = o?.s || [0, 1], e = whole || !o ? NO_CUT : o;
    L = Math.max(L, (p - e.l) / (q - p)); R = Math.max(R, (e.r - q) / (q - p));
  }
  return { x: a - L * w, w: Math.max(0.05, w * (1 + L + R)) };
}
// Puts the crop on the pages in root. Returns whether anything changed.
function applyCut(root: HTMLElement, sc: Score | null | undefined, how: string) {
  let changed = false; const pc = (v: number) => (v * 100).toFixed(3) + '%';
  for (const clip of root.querySelectorAll<HTMLElement>('.pclip')) {
    const pg = clip.querySelector('.page') as HTMLElement, c = how === 'off' ? null : cutOf(sc, +pg.dataset.p!);
    let css = '', page = '';
    if (c) {
      const v = cutView(sc!, +pg.dataset.p!, how === 'whole'), e = how === 'whole' ? NO_CUT : c, h1 = e.b - e.t;
      css = `--cs:${(1 / v.w).toFixed(5)};aspect-ratio:${v.w.toFixed(5)} / ${(h1 * c.a).toFixed(5)}`;
      page = `left:${pc(-v.x / v.w)};top:${pc(-e.t / h1)};width:${pc(1 / v.w)};--vt:${pc(e.t)};--vr:${pc(1 - e.r)};--vb:${pc(1 - e.b)};--cp:inset(0 ${pc(1 - e.r)} 0 ${pc(e.l)})`;
    }
    if ((clip.dataset.cut || '') === css + page) continue;
    changed = true; clip.dataset.cut = css + page; clip.classList.toggle('cut', !!c); clip.style.cssText = css; pg.style.cssText = page;
  }
  return changed;
}
// Runs fn, which changes the size of the pages, and keeps the same spot of the same page in view.
function keepPageSpot(box: HTMLElement, root: HTMLElement, fn: () => boolean) {
  const y0 = () => { const r = box.getBoundingClientRect(); return r.top + r.height * 0.3; };
  const y = y0(), clip = [...root.querySelectorAll<HTMLElement>('.pclip')].find(e => e.getBoundingClientRect().bottom > y);
  const pg = clip?.querySelector('.page'), r = pg?.getBoundingClientRect(), at = r?.height ? (y - r.top) / r.height : 0, atTop = box.scrollTop < 8;
  if (!fn() || !pg || box.hidden || atTop) return;
  const q = pg.getBoundingClientRect(); box.scrollTop += q.top + at * q.height - y0();
}
// Every change goes through here: one undo step, saved, redrawn.
function editCut(fn: (cut: Record<number, PageCut>) => void) {
  const sc = piece.score!, cut = structuredClone(sc.cut || {});
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, cut: sc.cut || null })); if (pointsUndo.length > 100) pointsUndo.shift();
  fn(cut);
  if (Object.keys(cut).length) sc.cut = cut; else delete sc.cut;
  savePiece(); renderMargins(); syncCropRow();
}
function setCut(n: number, c: Partial<PageCut>) {
  const pg = scoreEl.querySelector(`.page[data-p="${n}"]`) as HTMLElement | null, r = pg?.getBoundingClientRect(); if (!r?.width) return;
  editCut(cut => {
    const o: PageCut = { ...(cut[n] || { ...NO_CUT, a: Math.round(r.height / r.width * 1e4) / 1e4 }), ...c };
    if (hasCrop(o) || o.s) cut[n] = o; else delete cut[n];
  });
}
function syncCropRow() {
  const on = mode === 'crop'; $('#cropRow').hidden = !on; if (!on) return;
  const own = (l: any[]) => !!l.length && 'cut' in JSON.parse(l.at(-1));   // only steps made here
  $('#crUndoBtn').disabled = !own(pointsUndo); $('#crRedoBtn').disabled = !own(pointsRedo);
  $('#crShowBtn').disabled = $('#crOffBtn').disabled = !piece.score?.cut;
  $('#crShowBtn').setAttribute('aria-pressed', String(cropShow));
}
// The handles of the crop: the same as the margins' (renderMargins), and two lines at the ends of the staves.
function renderCropPage(pg: HTMLElement, n: number) {
  const c = cutOf(piece.score, n), names: any = { l: tx('Left edge'), r: tx('Right edge'), t: tx('Top edge'), b: tx('Bottom edge') }, e = c || NO_CUT;
  for (const sd of ['l', 'r', 't', 'b']) pg.append(h('div', { class: 'mg mshade ' + sd, style: shadeCss(sd, e) }));
  for (const sd of ['l', 'r', 't', 'b']) pg.append(h('button', { type: 'button', class: 'mg mhandle', 'data-side': sd, 'aria-label': names[sd], style: handleCss(sd, e) }));
  c?.s?.slice(0, c.s[2] ? 1 : 2).forEach((x, i) => pg.append(h('button', { type: 'button', class: 'mg cguide', 'data-side': i ? 's1' : 's0', 'aria-label': i ? tx('Where the staves end') : tx('Where the staves start'), style: `left:${x * 100}%` })));
}
function openCrop() { staffEdit = false; cropShow = false; setMode('crop'); }
$('#ctxCropBtn').onclick = openCrop;
$('#crDoneBtn').onclick = () => { setMode(videoOnly() ? 'points' : 'sync'); setTab('page'); };
$('#crAlignBtn').onclick = () => alignPages();
$('#crShowBtn').onclick = () => { cropShow = !cropShow; renderMargins(); syncCropRow(); };
$('#crUndoBtn').onclick = () => ptStep(pointsUndo, pointsRedo);
$('#crRedoBtn').onclick = () => ptStep(pointsRedo, pointsUndo);
$('#crOffBtn').onclick = (e: UiEvent) => {
  const v = pageInView(); if (!v) return;
  const all = () => { cropShow = false; editCut(cut => { for (const k of Object.keys(cut)) delete cut[+k]; }); };
  toolMenu(e.currentTarget as HTMLButtonElement, [...(pageNums().length > 1 && cutOf(piece.score, v.n) ? [[tx('This page ({n})', { n: v.n + 1 }), () => editCut(cut => { delete cut[v.n]; })]] : []), [tx('All pages'), all]], tx('Show the whole page again. The file itself was never changed.'));
};

/* Align pages: the staves of every page get the same place and width; what lies outside the music and the text is cropped. */
// The value most systems of a page agree on; of equally common ones the outermost (dir -1 left, 1 right), so an indented
// first system or a short last one doesn't count.
function commonEdge(xs: number[], dir: number) {
  const near = (x: number) => xs.filter(y => Math.abs(x - y) < 0.012), best = xs.slice().sort((a, b) => near(b).length - near(a).length || (b - a) * dir)[0];
  return medianOf(near(best));
}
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
  const pad = Math.round(W * 0.012), grow = (at: number, step: number, end: number, free: (v: number) => boolean) => { for (let k = 0; k < pad && at !== end && free(at + step); k++) at += step; return at; };
  const L = grow(l, -1, 0, x => clear(x, x, t, b)), R = grow(r, 1, W - 1, x => clear(x, x, t, b));
  return { box: [L / W, Math.min(1, (R + 1) / W), grow(t, -1, 0, y => clear(L, R, y, y)) / H, Math.min(1, (grow(b, 1, H - 1, y => clear(L, R, y, y)) + 1) / H)].map(r3), dirty };
}
interface PageEdges { n: number; a: number; s: [number, number] | null; lines: number; box: number[]; dirty: boolean }
// Reads one page: where its staves start and end (the systems of the song, else found now) and what is printed on it.
async function pageEdges(n: number): Promise<PageEdges | null> {
  const sc = piece.score!; let list = pageSystems(sc, n).filter(sy => sy.bars?.length! > 1);
  if (!list.length) { const r = await systemsOf(n); list = (r?.systems || []).map((sys: any) => systemLayout(sys, r!.H, r!.W)).filter((sy: StaffSystem) => sy.bars?.length! > 1); }
  const g = grayKeep?.k.startsWith(piece.id + ':' + n + ':') ? grayKeep.g : await pageGray(n); if (!g) return null;
  const a = g.h / g.w, s: [number, number] | null = list.length ? [commonEdge(list.map(sy => sy.bars![0]), -1), commonEdge(list.map(sy => sy.bars!.at(-1)!), 1)] : null;
  const high = list.flatMap(sy => sy.staves.filter(x => x.l && staffKind(x) !== 'pf').map(x => x.l![1] * a));
  // The music, its words and the points always stay in view.
  const ys = [...list, ...pageSystems(sc, n)].flatMap(sy => sy.staves.flatMap(x => { const l = staffLines(x); return [l[0], l[1]]; }).concat(lyAll(sy).flatMap(o => [o.l.y, o.l.y + o.l.h])));
  const pts = (sc.points || []).filter(q => q.page === n && q.pt), xs = [...(s || []), ...pts.map(q => q.pt![0])]; ys.push(...pts.map(q => q.pt![1]));
  const lim = (v: number) => Math.min(1, Math.max(0, v)), keep = xs.length && ys.length ? [lim(Math.min(...xs)), lim(Math.max(...xs)), lim(Math.min(...ys)), lim(Math.max(...ys))] : null;
  const p = printedBox(g, keep); if (!p) return null;
  return { n, a: Math.round(a * 1e4) / 1e4, s: s && s[1] - s[0] > 0.1 ? s : null, lines: high.length ? medianOf(high) : 0, box: p.box, dirty: p.dirty };
}
// The crops for pages read by pageEdges. A page with only short systems (short for the size of its staves) keeps its size:
// it is only moved.
function alignedCuts(list: PageEdges[]) {
  const cut: Record<number, PageCut> = {}, st = list.filter(p => p.s), wide = (p: PageEdges) => p.s![1] - p.s![0], long = (p: PageEdges) => wide(p) / p.lines;
  const sized = st.filter(p => p.lines), usual = sized.length ? medianOf(sized.map(long)) : 0, most = st.length ? medianOf(st.map(wide)) : 0;
  const short = (p: PageEdges) => p.lines ? long(p) < usual * 0.85 : wide(p) < most * 0.8;
  const full = st.filter(p => !short(p)), w = full.length ? medianOf(full.map(wide)) : most;
  for (const p of list) {
    if (!p.s && !p.dirty) continue;   // a page without music shows whole, unless its scan has ugly edges
    const [l, r, t, b] = p.box;
    cut[p.n] = { l, r, t, b, a: p.a, ...(p.s && { s: short(p) ? [p.s[0], r3(p.s[0] + w), 1] : [...p.s] }) };
  }
  return cut;
}
async function alignPages() {
  const nums = pageNums(), id = piece.id, btn = $('#crAlignBtn'); btn.disabled = true;
  try {
    const list: PageEdges[] = [];
    for (const n of nums) {
      if (nums.length > 1) toast(tx('Reading page {n} of {m}…', { n: n + 1, m: nums.length }), 20000);
      await new Promise(ok => setTimeout(ok, 0));
      const p = await pageEdges(n); if (piece?.id !== id || mode !== 'crop') return toast(tx('Stopped. Nothing was changed.'));
      if (p) list.push(p);
    }
    const got = list.filter(p => p.s).length;
    if (!got) return toast(tx('No staves found on the pages, so there is nothing to line up. You can still crop each page by hand.'), 5000);
    const cut = alignedCuts(list), missed = nums.filter(n => !list.find(p => p.n === n)?.s);
    editCut(all => { for (const k of Object.keys(all)) delete all[+k]; Object.assign(all, cut); });
    toast(txn('{n} pages lined up. Check them, then tap Done.', got) + (missed.length ? ' ' + tx('No staves found on: {list}.', { list: missed.map(n => n + 1).join(', ') }) : ''), 6000);
  } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { btn.disabled = false; }
}
