/* ---------- Cleaning up scans: flat pages without shadows (PDF-31, Dan 2027-01-02) ---------- */
// A cleaned page is baked into a new file that takes the place of the scan in the song, so drawing, Detect, Save PDF and
// older versions of the app need to know nothing about it. The untouched scan stays on this device (FileRef.orig): cleaning
// again always starts from it, and it can come back at any time. It is never exported or uploaded.
// The work is done by scan.js, in a worker. Pages made by notation software are left alone.
const GRID = 16, HAND = { cols: 5, rows: 7 }, SCAN_SIDE = 4000, CLEAN_SIDE = 3600;   // pixels of the longer side: read, written
let cleanOpts: CleanOpts = { flat: true, light: true, specks: true, gray: false, white: 50, ink: 30 };   // the last choices, until the app is closed
interface ScanPic { data: ImageData; W: number; H: number; scan: boolean }
interface ScanGrid { x: number[]; y: number[]; W: number; H: number }
interface ScanFound { how: 'staves' | 'edges' | 'none'; staves: number; lines: number[][][]; w: number; h: number; flat: ScanGrid; plain: ScanGrid }
interface ScanPage { data: ArrayBuffer; width: number; height: number; g: ScanGrid; gray: Uint8Array | null }
/** One page of the score: in which file it is, and which page of that file. */
const fileAt = (sc: Score, n: number) => { let p = 0; for (const it of scoreFiles(sc) as FileRef[]) { const c = isPdfFile(it) ? it.pages || 1 : 1; if (n < p + c) return { it, k: n - p, n0: p }; p += c; } return null; };
const cleanOf = (sc: Score, n: number) => { const p = fileAt(sc, n); return p?.it.orig?.clean[p.k] || null; };

function scanWorker() {
  const w = new Worker(new URL('scan.js', document.baseURI)), waits = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(); let id = 0;
  const fail = () => { const l = [...waits.values()]; waits.clear(); for (const x of l) x.no(new Error(tx('the part that cleans scans could not be loaded. Check your connection.'))); };
  w.onmessage = ({ data: m }) => { const x = waits.get(m.id); waits.delete(m.id); if (m.error) x?.no(new Error(m.error)); else x?.ok(m); };
  w.onerror = e => { e.preventDefault(); fail(); };
  const ask = <T>(m: object, move: Transferable[] = []) => new Promise<T>((ok, no) => { waits.set(++id, { ok, no }); w.postMessage({ ...m, id }, move); });
  return {
    load: (p: ImageData) => { const b = p.data.buffer as ArrayBuffer; return ask<ScanFound>({ type: 'load', data: b, width: p.width, height: p.height }, [b]); },
    render: (c: { o: CleanOpts; mv?: CleanMoves }, size: number, save = false) => ask<ScanPage>({ type: 'render', save, o: { ...c.o, white: c.o.white / 100, ink: c.o.ink / 100, moves: c.mv, size } }),
    stop: () => { w.terminate(); fail(); },
  };
}

// How far the grid moved by hand pulls a spot of the page (fractions of the scan): smooth between its points, as in scan.js.
const handWeights = (t: number, n: number) => { const k = Math.min(n - 2, Math.max(0, Math.floor(t * (n - 1)))), f = t * (n - 1) - k, r = Array(n).fill(0); [(-f + 2 * f * f - f ** 3) / 2, (2 - 5 * f * f + 3 * f ** 3) / 2, (f + 4 * f * f - 3 * f ** 3) / 2, (f ** 3 - f * f) / 2].forEach((v, i) => { const j = k - 1 + i; if (j < 0) { r[0] += 2 * v; r[1] -= v; } else if (j >= n) { r[n - 1] += 2 * v; r[n - 2] -= v; } else r[j] += v; }); return r as number[]; };
function handAt(mv: CleanMoves, u: number, v: number) { const a = handWeights(u, mv.cols), b = handWeights(v, mv.rows); let x = 0, y = 0; b.forEach((q, j) => a.forEach((p, i) => { x += p * q * mv.dx[j * mv.cols + i]; y += p * q * mv.dy[j * mv.cols + i]; })); return [x, y]; }

/* The picture of a page as it was scanned */
let scanDoc: { id: string; doc: any } | null = null;
const freeScanDoc = () => { scanDoc?.doc.destroy(); scanDoc = null; };
async function scanFile(it: FileRef) {
  // Without the untouched scan (a song restored from a file without it), what is there counts as the scan.
  if (it.orig && !(await idb.get('media', it.orig.id))?.blob) delete it.orig;
  const id = it.orig?.id || it.id, blob = (await idb.get('media', id))?.blob; if (!blob) throw new Error(tx('That file is missing on this device.'));
  return { id, blob: blob as Blob };
}
async function scanPageOf(it: FileRef, k: number) {
  const { id, blob } = await scanFile(it);
  if (scanDoc?.id !== id) { freeScanDoc(); await loadPdfJs(); scanDoc = { id, doc: await openPdf(blob) }; }
  return scanDoc.doc.getPage(k + 1);
}
// q: quarter turns to the right. null: not a scan, unless any.
async function scanPicture(it: FileRef, k: number, q: number, any: boolean): Promise<ScanPic | null> {
  let src: Parameters<typeof drawPart>[0], scan = true, dots = 1;
  if (isPdfFile(it)) {
    const page = await scanPageOf(it, k), { width: W, height: H } = page.getViewport({ scale: 1 }), dpi = await scanDpi(page); scan = dpi != null; if (!scan && !any) { page.cleanup(); return null; }
    src = { page, W, H }; dots = (dpi || 300) / 72;
  } else { const img = await imgOf((await scanFile(it)).blob); src = { img, W: img.naturalWidth, H: img.naturalHeight }; }
  let cv = await drawPart(src, 0, NO_CUT, Math.min(dots, SCAN_SIDE / Math.max(src.W, src.H))); src.page?.cleanup();
  if (q) { const t = document.createElement('canvas'), odd = q % 2; t.width = odd ? cv.height : cv.width; t.height = odd ? cv.width : cv.height; const x = t.getContext('2d')!; x.translate(t.width / 2, t.height / 2); x.rotate(q * Math.PI / 2); x.drawImage(cv, -cv.width / 2, -cv.height / 2); freeCanvas(cv); cv = t; }
  const data = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height); freeCanvas(cv);
  return { data, W: src.W, H: src.H, scan };
}

/* Where a spot of the scan is on the cleaned page, and back */
const unturn = (x: number, y: number, q = 0): [number, number] => q === 1 ? [y, 1 - x] : q === 2 ? [1 - x, 1 - y] : q === 3 ? [1 - y, x] : [x, y];
const packGrid = (g: ScanGrid, q?: number) => g.x.flatMap((x, i) => unturn(x, g.y[i], q).map(v => Math.round(v * 1e4)));
// The spot of the scan, and how it changes sideways and down. Outside the page the edge goes straight on.
function gridAt(g: number[], x: number, y: number) {
  const cell = (v: number) => Math.min(GRID - 1, Math.max(0, Math.floor(v * GRID))), i = cell(x), j = cell(y), u = x * GRID - i, v = y * GRID - j, p = (a: number, b: number, c: number) => g[((j + b) * (GRID + 1) + i + a) * 2 + c] / 1e4;
  return [0, 1].map(c => { const a = p(0, 0, c), b = p(1, 0, c), d = p(0, 1, c), e = p(1, 1, c); return [a * (1 - u) * (1 - v) + b * u * (1 - v) + d * (1 - u) * v + e * u * v, ((b - a) * (1 - v) + (e - d) * v) * GRID, ((d - a) * (1 - u) + (e - b) * u) * GRID]; });
}
const toScan = (c: CleanPage | null): Spot => c ? (x, y) => gridAt(c.g, x, y).map(l => l[0]) : (x, y) => [x, y];
function fromScan(c: CleanPage | null): Spot {
  if (!c) return (x, y) => [x, y];
  return (X, Y) => {
    let best = 0, near = Infinity; for (let o = 0; o < c.g.length; o += 2) { const d = (c.g[o] / 1e4 - X) ** 2 + (c.g[o + 1] / 1e4 - Y) ** 2; if (d < near) { near = d; best = o / 2; } }
    let x = best % (GRID + 1) / GRID, y = Math.floor(best / (GRID + 1)) / GRID;
    for (let t = 0; t < 20; t++) {
      const [[a, ax, ay], [b, bx, by]] = gridAt(c.g, x, y), det = ax * by - ay * bx; if (Math.abs(det) < 1e-9) break;
      const dx = ((X - a) * by - (Y - b) * ay) / det, dy = ((Y - b) * ax - (X - a) * bx) / det; x += dx; y += dy; if (Math.abs(dx) + Math.abs(dy) < 1e-6) break;
    }
    return [x, y];
  };
}
// From the page as it was (cleaned or not, turned by its crop or not) to the page as it will be.
function cleanMove(was: CleanPage | null, cut0: PageCut | null | undefined, now: CleanPage | null, cut1: PageCut | null | undefined): Spot {
  const back = turnSpot(-(cut0?.rot || 0), cut0?.a || 1), a = toScan(was), b = fromScan(now), turn = turnSpot(cut1?.rot || 0, cut1?.a || 1);
  return (x, y) => { const [x1, y1] = back(x, y), [x2, y2] = a(x1, y1), [x3, y3] = b(x2, y2); return turn(x3, y3); };
}
// The staves, words and bars of a system. A bent staff becomes straight, so its box follows the line that fits best.
// a: the height of the new page / its width. lines: the middle lines of the staves that were found, on the new page: a staff
// that has one goes exactly there, and the words near it keep their distance.
function cleanSystem(sy: StaffSystem, at: Spot, a: number, lines: number[][][]) {
  const fitted = (p: number[][]) => { const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length, xx = p.reduce((s, q) => s + (q[0] - mx) ** 2, 0); return { mx, my, k: xx ? p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / xx : 0 }; };
  const ends = sy.bars?.length! > 1 ? [sy.bars![0], sy.bars!.at(-1)!] : [0.08, 0.92], xs = Array.from({ length: 9 }, (_, i) => ends[0] + (ends[1] - ends[0]) * i / 8);
  const mid = (o: Staff | WordLine) => { const y = o.y + o.h / 2, [x0, k] = o.sk || [0.5, 0]; return (x: number) => y + (x - x0) * k; }, along = (line: (x: number) => number) => (x: number) => r4(at(x, line(x))[0]);
  const old = sy.staves.map(s => ({ line: mid(s), y: s.y + s.h / 2 })), snapped: ({ line: (x: number) => number; k: number } | null)[] = [];
  const box = (o: Staff | WordLine, span = xs, staff = -1) => {
    const line = mid(o), h = o.h, was = o.y, p = span.map(x => at(x, line(x))), high = span.map(x => at(x, line(x) + h / 2)[1] - at(x, line(x) - h / 2)[1]).reduce((s, v) => s + v, 0) / span.length;
    const k1 = high / h; let { mx, my, k } = fitted(p);
    if (staff >= 0) {
      const l = (o as Staff).l, off = l ? (l[0] + l[1] / 2 - h / 2) * k1 : 0, near = lines.map(fitted).map(f => ({ f, d: Math.abs(f.my + (mx - f.mx) * f.k - my - off) })).sort((p, q) => p.d - q.d)[0];
      if (near && near.d < (l ? l[1] : h / 2) * k1 * 0.6) { const f = near.f; my = f.my + (mx - f.mx) * f.k - off; k = f.k; snapped[staff] = { line: x => my + (x - mx) * k, k: k1 }; } else snapped[staff] = null;
    } else {
      const y = o.y + h / 2, i = old.map((s, i) => ({ i, d: Math.abs(s.y - y) })).sort((p, q) => p.d - q.d)[0]?.i, s = snapped[i];
      if (s) ({ mx, my, k } = fitted(span.map((x, j) => [p[j][0], s.line(p[j][0]) + (line(x) - old[i].line(x)) * s.k])));
    }
    const lean = Math.abs(k * a) >= 0.0009; o.h = r4(high);
    if (lean) { o.sk = [r4(mx), r4(k)]; o.y = r4(my - high / 2); } else { delete o.sk; o.y = r4(my + (0.5 - mx) * k - high / 2); }
    return { k: k1, y: o.y, was };
  };
  const fx = along(x => { const s = sy.staves[0], [x0, k] = s?.sk || [0.5, 0]; return (sysTop(sy) + sysBot(sy)) / 2 + (x - x0) * k; }), bars = sy.bars?.map(fx), be = sy.be && { add: sy.be.add.map(fx), del: sy.be.del.map(fx) };
  const by = sy.staves.map((s, i) => { const b = box(s, xs, i); if (s.l) s.l = s.l.map(v => r4(v * b.k)); return b; });
  for (const { l } of lyAll(sy)) {
    const f = along(mid(l)), w = l.w?.length ? [l.w[0][0], l.w.at(-1)![1]] : ends, span = xs.map((_, i) => w[0] + (w[1] - w[0]) * i / 8);
    const to = { w: l.w?.map(p => p.map(f)), ext: l.ext?.map(f), x0: l.x0 == null ? undefined : f(l.x0), x1: l.x1 == null ? undefined : f(l.x1), be: l.be ? f(l.be) : undefined, sp: l.sp?.map(s => ({ ...s, x: f(s.x) })) };
    box(l, span); for (const [k, v] of Object.entries(to)) if (v !== undefined) (l as any)[k] = v;
  }
  for (const { l } of lyAll(sy)) { const o = l as any, b = o.cut && by[o.cut[0]]; if (b) o.cut = [o.cut[0], r4(b.y + (o.cut[1] - b.was) * b.k), r4(o.cut[2] * b.k)]; }
  if (bars) sy.bars = bars; if (be) sy.be = be;
}

/* Putting the new files in the song */
const filesNow = (sc: Score) => (scoreFiles(sc) as FileRef[]).map(({ id, name, type, pages, orig }) => ({ id, name, type, pages, orig })) as FileRef[];
// The tapped times of all pages whose cleaning changes move along. Points and staves are moved by changeFiles, or come from the undo step.
function putFiles(sc: Score, files: FileRef[], cut: Record<number, PageCut>, each?: (n: number, at: Spot, was: CleanPage | null, now: CleanPage | null) => void) {
  const list = scoreFiles(sc) as FileRef[]; if (list.length !== files.length) return; let n = 0;
  list.forEach((it, i) => {
    for (let k = 0, c = isPdfFile(it) ? it.pages || 1 : 1; k < c; k++, n++) {
      const was = it.orig?.clean[k] || null, now = files[i].orig?.clean[k] || null; if (JSON.stringify(was) === JSON.stringify(now)) continue;
      const at = cleanMove(was, sc.cut?.[n], now, cut[n]); each?.(n, at, was, now); moveTimes(piece, n, at);
    }
    const { id, name, type, pages, orig } = files[i]; Object.assign(it, { id, name, type }); if (pages) it.pages = pages; else delete it.pages; if (orig) it.orig = orig; else delete it.orig;
  });
  if (Object.keys(cut).length) sc.cut = cut; else delete sc.cut;
  queueMicrotask(async () => { for (const r of [scoreEl, compEl]) { const l = lines.get(r); if (l) { lines.delete(r); freeLine(l); } } vCache = null; grayKeep = null; sysCache.clear(); detectTry.clear(); await checkMissing(); await renderScore(); renderDots(); highlight(true); });
}
// size: how high the pages that change are, for their width. One undo step.
// lines: the staves found on the scan, per page.
function changeFiles(files: FileRef[], size: Map<number, number>, lines: Map<number, number[][][]>) {
  const sc = piece.score!, cut = structuredClone(sc.cut || {}), all = allMargins(sc), had = hasMargins(sc);
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, sys: sc.systems || null, cut: sc.cut || null, mg: [sc.crop || null, sc.pageCrop || null], fl: filesNow(sc) })); if (pointsUndo.length > 100) pointsUndo.shift();
  for (const n of size.keys()) if (cut[n]) { delete cut[n].rot; delete cut[n].was; cut[n].a = r4(size.get(n)!); }
  putFiles(sc, files, cut, (n, at, was, now) => {
    const frame = <T extends { l: number; r: number; t: number; b: number }>(e: T) => {
      const x = (e.l + e.r) / 2, y = (e.t + e.b) / 2, near = (v: number, end: number) => Math.abs(v - end) < 0.012 ? end : r3(Math.min(1, Math.max(0, v)));
      const f = { l: e.l <= 0 ? 0 : near(at(e.l, y)[0], 0), r: e.r >= 1 ? 1 : near(at(e.r, y)[0], 1), t: e.t <= 0 ? 0 : near(at(x, e.t)[1], 0), b: e.b >= 1 ? 1 : near(at(x, e.b)[1], 1) };
      return Object.assign(e, f.r - f.l > 0.1 && f.b - f.t > 0.1 ? f : NO_CUT);
    };
    const list = pageSystems(sc, n), c = cut[n], turned = ((was?.q || 0) + (now?.q || 0)) % 2, y0 = list.length ? medianOf(list.map(sy => (sysTop(sy) + sysBot(sy)) / 2)) : 0.5;
    if (c) { const s = c.s; if (s && !turned) { const v = c.v; if (v != null) c.v = r4(at((s[0] + s[1]) / 2, v)[1]); c.s = [r3(at(s[0], y0)[0]), r3(at(s[1], y0)[0]), ...s.slice(2)]; } else { delete c.s; delete c.v; } frame(c); if (!kept(c)) delete cut[n]; }
    if (had) frame(all[n]);
    if (turned && sc.systems) delete sc.systems[n];   // found on a page lying on its side: nothing to keep
    const there = fromScan(now), found = (now && lines.get(n) || []).map(l => l.map(p => there(p[0], p[1])));
    movePage(sc, n, at, sy => cleanSystem(sy, at, size.get(n)!, found));
  });
  if (had) storeMargins(sc, all);
  for (const a of [...piece.anchors, ...(piece.alt?.anchors || [])]) { const q = a.pid && points().find(q => q.id === a.pid); if (q) a.pt = q.pt!.slice(); }
  const saved = savePiece(true); syncCropRow(); renderMargins(); return saved;
}

/* The new files */
// w, h: the size of the page in the PDF. Without colour a page is stored in 16 shades: sharp, and smaller than a JPEG.
type CleanPic = { gray: Uint8Array | null; jpg: Uint8Array | null; px: number[]; w: number; h: number };
async function cleanedPdf(it: FileRef, next: Record<number, CleanPage>, pics: Map<number, CleanPic>) {
  const L = await loadPdfLib(), N = (s: string) => L.PDFName.of(s), out = await L.PDFDocument.create({ updateMetadata: false }), ctx = out.context;
  const load = async (b: Blob) => { const lib = await L.PDFDocument.load(new Uint8Array(await b.arrayBuffer()), { updateMetadata: false, password: '' }); return { lib, copier: L.PDFObjectCopier.for(lib.context, ctx) }; };
  const org = await load((await scanFile(it)).blob), cur = it.orig ? await load((await idb.get('media', it.id))!.blob) : org, oc = org.lib.catalog.get(N('OCProperties'));
  if (oc) out.catalog.set(N('OCProperties'), org.copier.copy(oc));
  for (let i = 0, c = org.lib.getPageCount(); i < c; i++) {
    const pic = pics.get(i);
    if (pic) {
      const { gray, jpg, px, w, h } = pic, dict = { Type: 'XObject', Subtype: 'Image', Width: px[0], Height: px[1] };
      const img = gray ? ctx.flateStream(gray, { ...dict, ColorSpace: 'DeviceGray', BitsPerComponent: 4 }) : ctx.stream(jpg, { ...dict, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
      const pg = out.addPage([w, h]); pg.node.normalize(); const name = pg.node.newXObject('Page', ctx.register(img));
      pg.node.set(N('Contents'), ctx.register(ctx.stream(`q ${nr([w, 0, 0, h, 0, 0])} cm ${name} Do Q`)));
      continue;
    }
    // A page that stays as it is takes only its own pictures along.
    const from = next[i] ? cur : org, node = from.lib.getPage(i).node; node.normalize(); dropUnused(L, from.lib.context, node);
    const notes = settleNotes(L, from.lib.context, node), copy = from.copier.copy(node), stream = (s: string) => ctx.register(ctx.stream(s));
    copy.set(N('Contents'), ctx.obj([stream('q\n'), ...(ctx.lookup(copy.get(N('Contents')))?.asArray?.() || []), stream(`\nQ ${notes}`)]));
    out.addPage(L.PDFPage.of(copy, ctx.register(copy), out));
  }
  return new Blob([await out.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false })], { type: 'application/pdf' });
}
const drawScan = (p: ScanPage, cv: HTMLCanvasElement) => { cv.width = p.width; cv.height = p.height; cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0); };
async function scanJpeg(p: ScanPage, q: number) { const cv = document.createElement('canvas'); try { drawScan(p, cv); return await jpegOf(cv, q); } finally { freeCanvas(cv); } }

/** Cleans pages of the score (want: page to choices; null puts the scan back), then puts them in the song. step: called before
    each page; false stops, and nothing changes. Gives how many pages changed. */
async function cleanPages(want: Map<number, { o: CleanOpts; q?: number; mv?: CleanMoves } | null>, any: boolean, step: (i: number, of: number) => boolean): Promise<number> {
  const sc = piece.score!, p0 = piece, files = filesNow(sc), list = scoreFiles(sc) as FileRef[], size = new Map<number, number>(), lines = new Map<number, number[][][]>(); let w: ReturnType<typeof scanWorker> | null = null, i = 0;
  try {
    for (const [f, it] of list.entries()) {
      const mine = [...want].filter(([n]) => fileAt(sc, n)?.it === it).sort((a, b) => a[0] - b[0]); if (!mine.length) continue;
      const next: Record<number, CleanPage> = structuredClone(it.orig?.clean || {}), pics = new Map<number, CleanPic>(); let changed = false;
      for (const [n, c] of mine) {
        if (!step(i++, want.size)) return 0; await new Promise(ok => setTimeout(ok, 0));
        const k = fileAt(sc, n)!.k;
        if (!c) { if (!next[k]) continue; delete next[k]; changed = true; size.set(n, await scanShape(it, k)); continue; }
        const q = c.q || 0, pic = await scanPicture(it, k, q, any); if (!pic) continue;
        w ||= scanWorker(); const found = await w.load(pic.data); lines.set(n, found.lines.map(l => l.map(p => unturn(p[0], p[1], q)))); const page = await w.render(c, CLEAN_SIDE, true), [W, H] = q % 2 ? [pic.H, pic.W] : [pic.W, pic.H];
        next[k] = { o: { ...c.o }, ...(q && { q }), ...(c.mv && { mv: c.mv }), g: packGrid(page.g, q) }; changed = true;
        const gray = isPdfFile(it) ? page.gray : null; pics.set(k, { gray, jpg: gray ? null : await scanJpeg(page, 0.86), px: [page.width, page.height], w: page.g.W * W, h: page.g.H * H }); size.set(n, page.height / page.width);
      }
      if (!changed) continue;
      if (!Object.keys(next).length) { const { id, name, type } = it.orig!; files[f] = { id, name, type, pages: it.pages }; continue; }
      const orig = { id: it.orig?.id || it.id, name: it.orig ? it.orig.name : it.name, type: it.orig ? it.orig.type : it.type, clean: next }, base = (it.name || 'scan').replace(/\.[^.]+$/, '');
      const file = isPdfFile(it) ? new File([await cleanedPdf(it, next, pics)], base + '.pdf', { type: 'application/pdf' }) : new File([pics.get(0)!.jpg as BlobPart], base + '.jpg', { type: 'image/jpeg' });
      const m: any = await addMedia(file); files[f] = { id: m.id, name: m.name, type: m.type, pages: it.pages, orig };
    }
  } finally { w?.stop(); }
  if (piece !== p0 || piece.score !== sc || !size.size) return 0;
  await changeFiles(files, size, lines); return size.size;
}
async function scanShape(it: FileRef, k: number) {
  if (isPdfFile(it)) { const v = (await scanPageOf(it, k)).getViewport({ scale: 1 }); return v.height / v.width; }
  const img = await imgOf((await scanFile(it)).blob); return img.naturalHeight / img.naturalWidth;
}
const openClean = () => { const n = pageInView()?.n; if (n != null) showSheet(tx('Clean up the scan'), UI.Clean, { start: n }); };
$('#ctxCleanBtn').onclick = openClean;
