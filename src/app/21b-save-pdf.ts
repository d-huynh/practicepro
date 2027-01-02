/* ---------- Saving the score as a PDF, cropped and lined up as it shows (Dan 2027-01-01) ---------- */
// Pages made by notation software stay as they are inside, only moved, turned and cut: sharp and small. A page that is a scan
// can be drawn anew with fewer dots, without its hidden edges. It is only taken when it is smaller than the page as it is:
// black and white scans often are tiny already. The song and its own file never change.
const PDFLIB = 'vendor/pdflib/pdf-lib.min.mjs', A4 = 595.28, MOST_DOTS = 16e6;   // iPhones can't draw larger pictures
const DPIS = [0, 300, 200, 150];   // 0: as in the file
interface SavedPdf { blob: Blob; pages: number; scans: number; redrawn: number }
const sheetOf = (p: Piece) => [p.score, p.alt?.score].find(isSheet) as Score | undefined;
let pdflibP: Promise<any> | null = null;
const loadPdfLib = () => pdflibP ||= import(new URL(PDFLIB, document.baseURI).href).catch(e => { pdflibP = null; console.warn('pdf-lib', e); throw new Error(tx('could not load what makes PDFs. Check your connection.')); });
const mat = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

// How many dots per inch a scanned page has; null: not a scan. A scan is a page covered by pictures with next to nothing
// else that shows (a stamp, a page number). Words found by a scanner lie on it unseen.
async function scanDpi(page: any): Promise<number | null> {
  const O = window.pdfjsLib.OPS, { width: W, height: H } = page.getViewport({ scale: 1 }), ol = await page.getOperatorList(), stack: any[] = [];
  let g = { m: [1, 0, 0, 1, 0, 0], tr: 0 }, area = 0, dpi = 0, glyphs = 0, paths = 0;
  const unit = Math.abs(page.getViewport({ scale: 1 }).transform[0] || page.getViewport({ scale: 1 }).transform[1]) || 1;
  const picture = (w: number, h: number, m = g.m) => {
    const x = Math.hypot(m[0], m[1]) * unit, y = Math.hypot(m[2], m[3]) * unit; if (!x || !y || !w || !h) return;
    const part = Math.min(1, x * y / (W * H)); area += part; if (part > 0.02) dpi = Math.max(dpi, w / x * 72, h / y * 72);
  };
  for (let i = 0; i < ol.fnArray.length; i++) {
    const f = ol.fnArray[i], a = ol.argsArray[i];
    if (f === O.save) stack.push({ ...g }); else if (f === O.restore) g = stack.pop() || g;
    else if (f === O.transform) g.m = mat(g.m, a);
    else if (f === O.paintFormXObjectBegin) { stack.push({ ...g }); if (a[0]) g.m = mat(g.m, a[0]); } else if (f === O.paintFormXObjectEnd) g = stack.pop() || g;
    else if (f === O.setTextRenderingMode) g.tr = a[0];
    else if (f === O.showText) { if (g.tr !== 3) glyphs += a[0].length; }
    else if (f === O.constructPath) paths++;
    else if (f === O.paintImageXObject) picture(a[1], a[2]);
    else if (f === O.paintInlineImageXObject || f === O.paintImageMaskXObject) picture(a[0].width, a[0].height);
  }
  return area > 0.6 && glyphs < 150 && paths < 60 && dpi ? dpi : null;
}

// Where page n goes: how large the new page is, how the picture of the page (W × H, turned) is moved onto it, and the box
// on the new page that shows, all counted from the top left.
function pdfPlace(sc: Score, n: number, W: number, H: number, wide: number | null) {
  const c = cutOf(sc, n), v = c ? shownPart(sc, n, false) : { x: 0, w: 1, top: 0, h: 1 }, e = c || NO_CUT, k = (c?.s && wide || v.w * W) / (v.w * W), x = v.x * W, y = v.top * H;
  const box = { x: (e.l * W - x) * k, y: (e.t * H - y) * k, w: (e.r - e.l) * W * k, h: (e.b - e.t) * H * k };
  return { w: v.w * W * k, h: v.h * H * k, k, x, y, e, box };
}

// The bytes of the pictures a page really uses. Some PDFs list the pictures of all pages on each page.
function pictureBytes(L: any, ctx: any, dict: any, words: () => string | null, seen = new Set<any>()): number {
  const list = dict?.lookupMaybe?.(L.PDFName.of('Resources'), L.PDFDict)?.lookupMaybe(L.PDFName.of('XObject'), L.PDFDict)?.entries() || []; let sum = 0;
  const used = list.length > 1 ? usedNames(words()) : null;
  const add = (ref: any) => { const o = ctx.lookup(ref); if (!o?.contents || seen.has(o)) return null; seen.add(o); sum += o.contents.length; for (const k of ['SMask', 'Mask']) add(o.dict.get(L.PDFName.of(k))); return o; };
  for (const [name, ref] of list) {
    if (used && !used.has(name.asString())) continue;
    const o = add(ref); if (o?.dict.get(L.PDFName.of('Subtype')) === L.PDFName.of('Form')) sum += pictureBytes(L, ctx, o.dict, () => textOfStream(L, o), seen);
  }
  return sum;
}
const textOfStream = (L: any, o: any) => { try { return new TextDecoder('latin1').decode(o instanceof L.PDFRawStream ? L.decodePDFRawStream(o).decode() : o.getContents()); } catch { return null; } };
function textOfPage(L: any, ctx: any, node: any) {
  const c = ctx.lookup(node.get(L.PDFName.of('Contents'))), l = c instanceof L.PDFArray ? c.asArray().map((r: any) => ctx.lookup(r)) : [c];
  const t = l.filter((o: any) => o?.dict).map((o: any) => textOfStream(L, o)); return t.includes(null) ? null : t.join('\n');
}

// A page that stays as it is takes only its own pictures along, not the scans of other pages its list may hold.
function dropUnused(L: any, ctx: any, node: any) {
  const N = (s: string) => L.PDFName.of(s), res = ctx.lookup(node.Resources()).clone(ctx), list = ctx.lookup(res.get(N('XObject')))?.clone(ctx); node.set(N('Resources'), res); if (!list) return;
  res.set(N('XObject'), list); const used = usedNames(textOfPage(L, ctx, node)); if (!used) return;
  const gone = list.entries().filter(([name]: any) => !used.has(name.asString()));
  // A drawing without a list of its own uses that of the page: then all stay.
  if (list.entries().some(([name, ref]: any) => { const d = ctx.lookup(ref)?.dict; return used.has(name.asString()) && d?.get(N('Subtype')) === N('Form') && !d.get(N('Resources')); })) return;
  for (const [name] of gone) list.delete(name);
}
// The pictures and drawings a page's text of commands calls. null: it can't be told for sure.
const usedNames = (text: string | null) => { const l = text == null ? null : [...text.matchAll(/\/([^\s/<>[\]()]+)\s+Do\b/g)].map(m => '/' + m[1]); return !l || l.some(n => n.includes('#')) ? null : new Set(l); };

// Notes, stamps and filled-in fields become part of the page, so that they move and turn with it. Links go: they would lead
// to pages of the old file (and take those along).
function settleNotes(L: any, ctx: any, node: any): string {
  const N = (s: string) => L.PDFName.of(s), nums = (a: any) => a instanceof L.PDFArray ? a.asArray().map((x: any) => ctx.lookup(x)?.asNumber?.() ?? 0) : null, annots = ctx.lookup(node.get(N('Annots'))); let out = '';
  if (annots instanceof L.PDFArray) for (const ref of annots.asArray()) try {
    const an = ctx.lookup(ref), flags = ctx.lookup(an.get(N('F')))?.asNumber() || 0, kind = an.get(N('Subtype')); if (flags & 0x22 || kind === N('Popup') || kind === N('Link')) continue;
    const ap = ctx.lookup(an.get(N('AP'))); let look = ap?.get(N('N')), o = ctx.lookup(look);
    if (o instanceof L.PDFDict) { look = o.get(ctx.lookup(an.get(N('AS'))) || N('Off')); o = ctx.lookup(look); }   // a field with several looks
    const r = nums(ctx.lookup(an.get(N('Rect')))), b = nums(ctx.lookup(o?.dict?.get(N('BBox')))); if (!o?.dict || !r || !b) continue;
    // The box of its look, turned by its own matrix, is stretched onto its place on the page.
    const m = nums(ctx.lookup(o.dict.get(N('Matrix')))) || [1, 0, 0, 1, 0, 0], at = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([i, j]) => [m[0] * b[i] + m[2] * b[j] + m[4], m[1] * b[i] + m[3] * b[j] + m[5]]);
    const [x0, x1] = [0, 1].map(i => Math[i ? 'max' : 'min'](...at.map(p => p[0]))), [y0, y1] = [0, 1].map(i => Math[i ? 'max' : 'min'](...at.map(p => p[1])));
    const sx = x1 - x0 ? Math.abs(r[2] - r[0]) / (x1 - x0) : 1, sy = y1 - y0 ? Math.abs(r[3] - r[1]) / (y1 - y0) : 1;
    if (!(look instanceof L.PDFRef)) look = ctx.register(o);
    o.dict.set(N('Type'), N('XObject')); o.dict.set(N('Subtype'), N('Form'));
    const name = node.newXObject('Note', look);
    out += `q ${nr([sx, 0, 0, sy, Math.min(r[0], r[2]) - x0 * sx, Math.min(r[1], r[3]) - y0 * sy])} cm ${name} Do Q\n`;
  } catch (e) { console.warn('note in the PDF', e); }
  for (const k of ['Annots', 'B', 'StructParents', 'Metadata', 'PieceInfo', 'Thumb', 'AA', 'Trans', 'Tabs']) node.delete(N(k));
  return out;
}
const nr = (l: number[]) => l.map(v => +v.toFixed(5)).join(' ');
const jpegOf = (cv: HTMLCanvasElement, q: number) => new Promise<Uint8Array>((ok, no) => cv.toBlob(b => b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), no) : no(new Error(tx('not enough memory for this page'))), 'image/jpeg', q));
const paperRgb = (s: string) => s === '#fff' ? [1, 1, 1] : (s.match(/\d+/g) || [255, 255, 255]).map(v => +v / 255);

// The picture of a page or photo, only the part that shows. dots: how many per point of the page.
async function drawPart(src: { page?: any; img?: HTMLImageElement; W: number; H: number }, rot: number, e: { l: number; r: number; t: number; b: number }, dots: number, paper?: string) {
  // A hair less than asked for: at exactly half the dots of a scan, PDF.js halves it first in one direction only (rounding), and
  // Safari's engine on Linux then draws a turned page askew.
  const s = Math.min(dots * (src.page && rot ? 0.999 : 1), Math.sqrt(MOST_DOTS / ((e.r - e.l) * (e.b - e.t) * src.W * src.H))), W = src.W * s, H = src.H * s, cv = document.createElement('canvas');
  const x = Math.round(e.l * W), y = Math.round(e.t * H); cv.width = Math.max(1, Math.round(e.r * W) - x); cv.height = Math.max(1, Math.round(e.b * H) - y);
  const m = turnMatrix(rot, W / 2, H / 2) || [1, 0, 0, 1, 0, 0]; m[4] -= x; m[5] -= y;
  try {
    if (src.page) await renderPage(src.page, cv, src.page.getViewport({ scale: s }), undefined, m, paper).promise;
    else { const cx = cv.getContext('2d')!; cx.fillStyle = paper || '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.setTransform(...m); cx.imageSmoothingQuality = 'high'; cx.drawImage(src.img!, 0, 0, W, H); }
  } catch (err) { freeCanvas(cv); throw err; }
  return cv;
}
const imgOf = (blob: Blob) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(), u = URL.createObjectURL(blob); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error(tx('a photo could not be read'))); }; i.src = u; });

// step: called before each page; false stops, and the result is null.
async function savedPdf(sc: Score, dpi: number, title: string, step: (i: number, of: number) => boolean): Promise<SavedPdf | null> {
  const L = await loadPdfLib(), N = (s: string) => L.PDFName.of(s), out = await L.PDFDocument.create({ updateMetadata: false }), ctx = out.context, res: SavedPdf = { blob: null!, pages: 0, scans: 0, redrawn: 0 };
  await loadPdfJs(); out.setTitle(title);
  const files: { it: FileRef; blob: Blob; doc?: any; lib?: any; copier?: any; n0: number; count: number }[] = [], sizes: number[][] = [];
  try {
    for (const it of scoreFiles(sc) as FileRef[]) {
      const blob = (await idb.get('media', it.id))?.blob; if (!blob) throw new Error(tx('That file is missing on this device.'));
      const f: (typeof files)[0] = { it, blob, n0: sizes.length, count: 1 }; files.push(f);
      if (isPdfFile(it)) { f.doc = await openPdf(blob); f.count = Math.min(it.pages || Infinity, f.doc.numPages); for (let i = 1; i <= f.count; i++) { const v = (await f.doc.getPage(i)).getViewport({ scale: 1 }); sizes.push([v.width, v.height]); } }
      else { const img = await imgOf(blob); sizes.push([A4, A4 * img.naturalHeight / img.naturalWidth]); }
    }
    // Aligned pages are equally wide, as on the screen, at the usual size of this score.
    const wide = medianOf(sizes.flatMap(([W], n) => cutOf(sc, n)?.s ? [shownPart(sc, n, false).w * W] : [])) ?? null;
    for (const f of files) {
      if (f.doc) try {
        f.lib = await L.PDFDocument.load(new Uint8Array(await f.blob.arrayBuffer()), { updateMetadata: false, password: '' }); if (f.lib.getPageCount() !== f.doc.numPages) throw new Error('pages');
        f.copier = L.PDFObjectCopier.for(f.lib.context, ctx);
        // Layers that are switched off in the file stay off.
        const oc = f.lib.catalog.get(N('OCProperties')); if (oc && !out.catalog.get(N('OCProperties'))) out.catalog.set(N('OCProperties'), f.copier.copy(oc));
      } catch (e) { console.warn('the pages of this PDF are saved as pictures', e); f.lib = null; }
      for (let i = 0; i < f.count; i++) {
        const n = f.n0 + i; if (!step(n, sizes.length)) return null;
        await new Promise(ok => setTimeout(ok, 0));
        await addPage(f, n, i, wide);
      }
      f.doc?.destroy(); f.doc = null; f.lib = f.copier = null;
    }
    res.pages = sizes.length; res.blob = new Blob([await out.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false })], { type: 'application/pdf' });
    return res;
  } finally { for (const f of files) f.doc?.destroy(); }

  async function addPage(f: (typeof files)[0], n: number, i: number, wide: number | null) {
    const [W, H] = sizes[n], rot = turnOf(sc, n), at = pdfPlace(sc, n, W, H, wide), { k, e, box } = at, page = f.doc ? await f.doc.getPage(i + 1) : null, img = page ? undefined : await imgOf(f.blob), src = { page, img, W, H };
    try {
      if (page) holdPage(page);
      const own = img ? img.naturalWidth / W * 72 : await scanDpi(page), blank = rot || box.x > 0.5 || box.y > 0.5 || box.x + box.w < at.w - 0.5 || box.y + box.h < at.h - 0.5;
      let paper = '#fff'; if (own && blank) { const cv = await drawPart(src, 0, NO_CUT, 300 / W); paper = paperOf(cv); freeCanvas(cv); }
      if (own) res.scans++;
      const node = f.lib?.getPage(i).node, fill = paper === '#fff' ? '' : `q ${nr(paperRgb(paper))} rg 0 0 ${nr([at.w, at.h])} re f Q\n`;
      let jpg: Uint8Array | null = null, w = 0, h = 0;
      if (!node || own && dpi) {
        // Never more dots than the scan has: it wouldn't get sharper.
        const cv = await drawPart(src, rot, e, Math.min((dpi || 300) * k, own || Infinity) / 72, paper); w = cv.width; h = cv.height;
        try { jpg = await jpegOf(cv, dpi ? 0.82 : 0.92); } finally { freeCanvas(cv); }
        if (node && jpg.length > pictureBytes(L, f.lib.context, node, () => textOfPage(L, f.lib.context, node)) * 0.95) jpg = null; else if (own && dpi) res.redrawn++;
      }
      if (jpg) {
        const p = out.addPage([at.w, at.h]), pic = ctx.register(ctx.stream(jpg, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' }));
        p.node.normalize(); const name = p.node.newXObject('Page', pic);
        p.node.set(N('Contents'), ctx.register(ctx.flateStream(`${fill}q ${nr([box.w, 0, 0, box.h, box.x, at.h - box.y - box.h])} cm ${name} Do Q`))); return;
      }
      // The page itself: from its own units to the picture of it (upside down, turned upright), straightened, then onto the new page.
      node.normalize(); dropUnused(L, f.lib.context, node); const notes = settleNotes(L, f.lib.context, node), up = page.getViewport({ scale: 1 }).transform, turn = turnMatrix(rot, W / 2, H / 2) || [1, 0, 0, 1, 0, 0];
      const m = mat([k, 0, 0, -k, -at.x * k, at.h + at.y * k], mat(turn, up)), copy = f.copier.copy(node), ref = ctx.register(copy), stream = (s: string) => ctx.register(ctx.stream(s));
      const before = `${fill}q ${nr([box.x, at.h - box.y - box.h, box.w, box.h])} re W n ${nr(m)} cm q\n`;
      copy.set(N('Contents'), ctx.obj([stream(before), ...(ctx.lookup(copy.get(N('Contents')))?.asArray?.() || []), stream(`\nQ ${notes}Q`)]));
      for (const b of ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'Rotate', 'UserUnit']) copy.delete(N(b));
      copy.set(N('MediaBox'), ctx.obj([0, 0, at.w, at.h]));
      out.addPage(L.PDFPage.of(copy, ref, out));
    } finally { if (page) dropHeld(page); }
  }
}
async function savePdfSheet() {
  const sc = sheetOf(piece); if (!sc) return; let size = 0;
  for (const it of scoreFiles(sc)) size += (await idb.get('media', it.id))?.blob?.size || 0;
  showSheet(tx('Save the score as a PDF'), UI.SavePdf, { sc, size, title: piece.title || tx('Untitled') });
}
