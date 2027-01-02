/* ---------- Library ---------- */
// Several redraws can overlap (a download finishing while the library redraws): only the latest one fills the list.
let libGen = 0;
async function renderLibrary() {
  renderNews();
  const gen = ++libGen;
  const pieces = (await idb.all('pieces')).sort((a: any, b: any) => Math.max(b.used || 0, b.updated || 0) - Math.max(a.used || 0, a.updated || 0));
  const media: any = new Map((await idb.all('media')).map((m: any) => [m.id, m]));
  if (gen !== libGen) return false;
  UI.library.songs = pieces.map((p: Piece) => {
    const ids = [...p.tracks.map((t: any) => t.id), ...allScoreIds(p)];
    const size = ids.reduce((s, id) => s + (media.get(id)?.size || 0), 0);
    const t0 = firstTrack(p), dur = t0 ? trackLen(t0) : undefined;
    // Which voice parts the piece has (from its track or video names), instead of counts.
    const srcs = p.tracks.length ? byVoice(p.tracks).map(trackLabel) : getVideos(p).map(v => v.name || '');
    const codes = sortParts(p.tracks.length ? p.tracks.flatMap(trackParts) : getVideos(p).flatMap(v => nameParts(v.name!)));
    // Short form (Dan): "SATB", "S1 S2 A T B", "Tutti SATB"; names only when the tracks have no voice parts.
    const sc = codes.filter(c => c !== 'F' && c !== 'P'), short = [codes.includes('F') ? tx(partName('F')) : null, sc.length ? sc.map(partShort).join(sc.every(c => c.length === 1) ? '' : ' ') : null].filter(Boolean).join(' ');
    const parts = codes.length ? [short, codes.includes('P') ? tx(partName('P')) : null].filter(Boolean) : srcs.length > 1 ? srcs : [];
    const meta = [p.part, dur ? fmt(dur) : null, parts.length ? parts.join(', ') : null, size ? fmtSize(size) : null, p.anchors.length || p.bars?.length ? null : tx('Not synced yet')].filter(Boolean).join(' · ');
    return { p, meta, updated: updText(p.updated), t: Math.max(p.used || 0, p.updated || 0), size, stored: ids.every(id => media.has(id)) };
  });
  window.PP?.onLibrary?.();   // cloud.js: where the playlists stand among the songs
  UI.flushSync();
  storageNote();
  return true;
}
async function storageNote() {
  try { const est = await navigator.storage?.estimate?.(); if (est?.quota) $('#storageInfo').textContent = tx('Using {fmtSize} of about {fmtSize2} available on this device.', { fmtSize: fmtSize(est.usage || 0), fmtSize2: fmtSize(est.quota) }); } catch {}
}
UI.mount(UI.Library, { target: $('#pieceList') });
UI.mount(UI.LibraryTools, { target: $('#libTools') });
UI.mount(UI.JobBar, { target: $('#libJobs') });
// ⋮ menu of a song in the library.
const songMenu = (p: Piece) => [
  { text: tx('Open'), go: () => openPiece(p.id) },
  ...(p.demo || !window.PPX?.addToPlaylist ? [] : [{ text: tx('Add to playlist…'), go: () => window.PPX.addToPlaylist(p) }]),
  ...(advancedUI() ? [{ text: tx('View JSON'), go: () => inspectSheet('p:' + p.id) }] : []),
  { text: tx('Duplicate this piece'), go: async () => { const c = await duplicatePiece(p.id); if (!c) return; toast(tx('Made “{title}”.', { title: c.title })); await renderLibrary(); } },
  { text: tx('Delete piece'), danger: true, go: () => showSheet(p.title || tx('Untitled'), UI.Confirm, { title: tx('Delete this piece?'), sub: tx('Its audio, score and timings are removed from this device.'), yes: tx('Delete'), danger: true, go: async () => {
    closeSheet();
    try { await removePieces([p.id]); toast(tx('Deleted “{title}”.', { title: p.title })); } catch (e: any) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
    window.PP.renderLibrary();
  } }) }];
const viewName = (sc: Score | null | undefined) => !sc ? '' : sc.kind === 'lyrics' ? tx('Text') : tx('Score');
const isSheet = (sc: Score | null | undefined) => !!sc && sc.kind !== 'lyrics';
// A score on paper can be made of several files, PDFs and photos mixed; their pages are numbered one after another.
const scoreFiles: any = (sc: Score | null | undefined) => !isSheet(sc) ? [] : sc!.kind === 'pdf' ? [sc] : sc!.items || [];
const isPdfFile = (it: Score | FileRef | null | undefined) => /pdf/i.test(it?.type || '') || /\.pdf$/i.test(it?.name || '');
// Page margins (crop): the first page's margins are the default (sc.crop); a page can have its own (sc.pageCrop[n]).
// l / r are fractions of the page width, t / b of its height; at least 10% of each stays inside.
// The whole page is always shown: margins only tell follow-along how far it may scroll (Dan, 2026-12-16).
const cleanCrop = (c: boolean | Crop | undefined) => {
  if (!c || typeof c !== 'object') return null;
  const f = (v: string | number | null, d: number) => Math.min(1, Math.max(0, v == null ? d : +v || 0));
  const l = f(c.l, 0), r = f(c.r, 1), t = f(c.t!, 0), b = f(c.b!, 1);
  if (!(r - l >= 0.1) || !(b - t >= 0.1)) return null;
  return t > 0.001 || b < 0.999 ? { l, r, t, b } : { l, r };
};
const marginOf = (sc: Score | null | undefined, n: any) => { const c = cleanCrop(n > 0 && sc?.pageCrop?.[n]) || cleanCrop(sc?.crop) || { l: 0, r: 1 }; return { t: 0, b: 1, ...c }; };
// Within the part of the page that shows (sc.cut, see 21a-crop.ts): how far follow-along scrolls.
function scrollOf(sc: Score | null | undefined, n: any) {
  const m = marginOf(sc, n), c = cutOf(sc, n); if (!c) return m;
  const x = { l: Math.max(m.l, c.l), r: Math.min(m.r, c.r), t: Math.max(m.t, c.t), b: Math.min(m.b, c.b) };
  return x.r - x.l >= 0.1 && x.b - x.t >= 0.1 ? x : { l: c.l, r: c.r, t: c.t, b: c.b };
}
// The part of a page that is read for staves, words and bars: what the crop shows. Margins only stand in for it on pages
// without a crop, so margins close to the staves never hide the names of the voices from Detect.
function cropOf(sc: Score | null | undefined, n: any) { const c = cutOf(sc, n); return c ? { l: c.l, r: c.r, t: c.t, b: c.b } : marginOf(sc, n); }
const hasCrop = (c: any) => !!c && (c.l > 0.001 || c.r < 0.999 || c.t > 0.001 || c.b < 0.999);
const hasMargins = (sc: Score | null | undefined) => [sc?.crop, ...Object.values(sc?.pageCrop || {})].some(c => hasCrop(cleanCrop(c)));
// Fit width (100%) fills the area inside page 1's left/right margins (Dan, 2026-12-19); the rest of the page
// still shows when you scroll sideways. Aligned pages share one window (cutView): there the margins of all of them count.
const fitOf = (sc: Score | null | undefined) => {
  const lined = Object.entries(sc?.cut || {}).filter(([, c]) => c.s), c = marginOf(sc, 0), whole = { f: 1, l: 0 };
  const fit = (l: number, r: number) => r - l >= 0.1 ? { f: 1 / (r - l), l } : whole;
  if (lined.length) {
    const [n, o] = lined[0], v = cutView(sc!, +n, false), w = o.s![1] - o.s![0], L = (o.s![0] - v.x) / w, W = v.w / w; let l = 1, r = 0;
    for (const [k, { s, ...e }] of lined) {
      const m = marginOf(sc, +k), at = (x: number) => ((x - s![0]) / (s![1] - s![0]) + L) / W;
      l = Math.min(l, m.l > 0.001 ? Math.max(0, at(Math.max(m.l, e.l))) : 0); r = Math.max(r, m.r < 0.999 ? Math.min(1, at(Math.min(m.r, e.r))) : 1);
    }
    return fit(l, r);
  }
  if (c.l < 0.001 && c.r > 0.999) return whole;
  if (!cutOf(sc, 0)) return fit(c.l, c.r);
  const v = cutView(sc!, 0, false); return fit(Math.max(0, (c.l - v.x) / v.w), Math.min(1, (c.r - v.x) / v.w));
};
// The main pane in Crop shows everything; its preview a little smaller, so there is room to drag an edge outwards.
const viewFit = (sc: Score | null | undefined) => mode === 'crop' ? { f: cropShow && !sideOn() ? 0.9 : 1, l: 0 } : fitOf(sc);
// Sets el's --fit. When it changes the view keeps its place: at 100% it lines up with the left margin.
function applyFit(el: HTMLElement, box: HTMLElement, f: any, l: number, z: number) {
  const old = +el.style.getPropertyValue('--fit') || 1; if (Math.abs(old - f!) < 1e-4) return false;
  const top = box.scrollTop, left = box.scrollLeft;
  el.style.setProperty('--fit', f);
  if (box.hidden) return true;
  const r = f! / old; box.scrollTop = top * r;
  const clip = el.querySelector<HTMLElement>('.pclip');
  if (z === 1 && clip) alignFit(el, box, l); else box.scrollLeft = left * r;
  return true;
}
function alignFit(el: HTMLElement, box: HTMLElement, l: number) {
  const clip = el.querySelector<HTMLElement>('.pclip'); if (!clip || box.hidden) return;
  const cr = clip.getBoundingClientRect(), br = box.getBoundingClientRect();
  box.scrollLeft = Math.max(0, box.scrollLeft + cr.left + l * cr.width - br.left);
}
function setClip(clip: HTMLDivElement, c: any) { Object.assign(clip.dataset, { cl: c.l, cr: c.r, ct: c.t ?? 0, cb: c.b ?? 1 }); }
// Builds the pages of a sheet score into root. Returns the PDF pages still to draw.
// The open song's PDFs stay open, and pages drawn a moment ago are used again, so switching panes needs no new parse or
// draw. What isn't needed any more goes after a while: freeHeld (17a-draw-pages.ts).
const pdfDocs = new Map(), pageCvs = new Map<string, HTMLCanvasElement>(), imgSizes = new Map();   // media id → { size, p: promise of the pdf.js document, sizes }; 'id:page' → canvas
async function pdfDocOf(m: any) {
  let e = pdfDocs.get(m.id);
  if (!e || e.size !== m.blob.size) {
    if (e) dropPdfDoc(m.id);
    e = { size: m.blob.size, p: openPdf(m.blob) };
    pdfDocs.set(m.id, e);
  } else { pdfDocs.delete(m.id); pdfDocs.set(m.id, e); }   // most recently used last
  try { return await e.p; } catch (err: any) { if (pdfDocs.get(m.id) === e) pdfDocs.delete(m.id); throw err; }
}
function dropPdfDoc(id: string) {
  const e = pdfDocs.get(id); pdfDocs.delete(id);
  for (const k of [...pageCvs.keys()]) if (k.startsWith(id + ':')) { freeCanvas(pageCvs.get(k)); pageCvs.delete(k); }
  e?.p.then((d: any) => d.destroy?.(), () => {});
}
// Width and height of every page, so pages take their place before they are drawn.
function pdfSizes(id: string, doc: any): Promise<number[][]> {
  const read = () => Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1).then((p: any) => { const v = p.getViewport({ scale: 1 }); return [v.width, v.height]; }).catch(() => [595, 842])));
  const e = pdfDocs.get(id); return e ? e.sizes ||= read() : read();
}
async function buildPages(root: any, sc: Score | null | undefined, alive: any, urls: string[], onImg: any, labels: boolean, reuseIn: any) {
  const todo: PdfPage[] = []; let p = 0;
  // Each page sits in a .pclip that carries its margins (data-cl/cr/ct/cb) for follow-along.
  const put = (pg: HTMLElement) => { const n = +pg.dataset.p!, c = scrollOf(sc, n), clip = h('div', { class: 'pclip' }, pg), lbl = pg.querySelector<HTMLElement>(':scope > .lbl'); if (lbl) clip.append(lbl); setClip(clip, c); root.append(clip); };
  for (const it of scoreFiles(sc)) {
    const m = await idb.get('media', it!.id!); if (!alive()) return null;
    if (!isPdfFile(it) && m && (sc!.kind === 'pdf' || isPdfFile(m) || await sniffFile(m.blob) === 'application/pdf')) { it!.type = 'application/pdf'; if (m.type !== it!.type) { m.type = it!.type; idb.put('media', m); } }
    if (isPdfFile(it)) {
      if (!m) { const pg = h('div', { class: 'page', 'data-p': p++ }, h('div', { class: 'empty' }, tx('The PDF “{name}” is missing.', { name: it!.name }))); put(pg); p += Math.max(0, (it!.pages || 1) - 1); continue; }
      let doc;
      try { doc = await pdfDocOf(m); }
      catch (e: any) { root.append(h('div', { class: 'empty' }, tx('Could not open “{name}”: {error}', { name: it!.name, error: e.message || e }))); continue; }
      const sizes = await pdfSizes(m.id, doc); if (!alive()) return null;
      if (it!.pages !== doc.numPages) it!.pages = doc.numPages;
      for (let i = 0; i < doc.numPages; i++) {
        // A page drawn before (e.g. in the other pane) is reused, so it shows at once at its size and the view doesn't jump.
        const key = m.id + ':' + (i + 1), kept = pageCvs.get(key);
        const pg = h('div', { class: 'page', 'data-p': p, 'data-ar': sizes[i].join(' / ') }, kept && (!kept.isConnected || reuseIn?.contains(kept)) ? kept : h('canvas', { style: `aspect-ratio:${sizes[i].join(' / ')}` }));
        if (labels) pg.append(h('span', { class: 'lbl' }, 'p. ' + (p + 1))); put(pg); todo.push({ pg, doc, n: i + 1, key, size: sizes[i] }); p++;
      }
    } else {
      const pg = h('div', { class: 'page', 'data-p': p });
      if (m) { const u = URL.createObjectURL(m.blob); urls.push(u); const img = h('img', { src: u, alt: tx('Page {page}', { page: p + 1 }), draggable: 'false' }), sz = imgSizes.get(it!.id);
        if (sz) { img.width = sz[0]; img.height = sz[1]; }   // known size: the page takes its height before the image loads
        img.onload = () => { imgSizes.set(it!.id, [img.naturalWidth, img.naturalHeight]); onImg(); }; pg.append(img); }
      else pg.append(h('div', { class: 'empty' }, tx('Page image missing')));
      if (labels) pg.append(h('span', { class: 'lbl' }, 'p. ' + (p + 1)));
      put(pg); p++;
    }
  }
  applyCut(root, sc, labels ? cutMode() : '');   // labels: the main pane
  return todo;
}
// The untouched scans behind cleaned ones (21c-clean.ts). Only kept, never sent along.
const origIds = (p: Piece) => [p.score, p.alt?.score].flatMap(sc => scoreFiles(sc)).flatMap(it => (it as FileRef)?.orig?.id || []);
function allScoreIds(p: Piece) { return [...scoreMediaIds(p.score), ...scoreMediaIds(p.alt?.score), ...extraIds(p)]; }   // (and appended audio)
function lyricsView(p: Piece) { return p.score?.kind === 'lyrics' ? { score: p.score, anchors: p.anchors } : p.alt?.score?.kind === 'lyrics' ? p.alt : null; }
function scoreMediaIds(sc: Score | null | undefined) { if (!sc) return []; if (sc.kind === 'pdf') return [sc.id]; if (sc.kind === 'images') return sc.items!.map(i => i.id); return []; }

/* ---------- Sheets ---------- */
// Every sheet is a component of src/ui/ with its props. It is made when the sheet opens and taken away when it closes.
let sheet: { view?: SheetView; c: Record<string, any> } | null = null;
const sheetShows = (view: SheetView) => !!sheet && sheet.view === view;
// Display options opens where it was left, until another song is opened (Dan 2026-12-25).
let viewPos = { piece: '', top: 0 };
function clearSheet() { if (piece && sheetShows(UI.Playback)) viewPos = { piece: piece.id, top: $('#sheetPanel').scrollTop }; if (sheet) UI.unmount(sheet.c); sheet = null; $('#sheetPanel').textContent = ''; }
function showSheet(title: string | (() => string), view?: SheetView, props: Record<string, unknown> = {}) {
  clearSheet(); const panel = $('#sheetPanel');
  sheet = { view, c: UI.mount(UI.Sheet, { target: panel, props: { title, view, props } }) }; UI.flushSync();
  if ($('#sheet').hidden && history.state?.pp !== 'sheet') navPush('sheet');
  $('#sheet').hidden = false; panel.scrollTop = view === UI.Playback && piece?.id === viewPos.piece ? viewPos.top : 0;
}
// The same with ready-made elements (src/preview.js).
function openSheet(title: string, ...content: (Node | null | undefined | false)[]) { showSheet(title); $('#sheetPanel').append(...content.filter(c => c != null && c !== false)); }
function closeSheetNow() { clearSheet(); $('#sheet').hidden = true; pvStop(); renderNews(); if (piece?.fresh) { delete piece.fresh; savePiece(); } }
// Closed by a button: also drop its back-button entry, unless another sheet opened right away (it reuses the entry).
function closeSheet() { closeSheetNow(); setTimeout(() => { if ($('#sheet').hidden && history.state?.pp === 'sheet' && !histSkip) navBackTo(navD() - 1); }, 0); }
// Back button (phones): one history entry for an open piece, one for an open sheet, so back steps out one level
// (sheet › full screen › piece › library) instead of leaving the app. state = { pp: kind, ppd: depth, piece: a piece was open }.
let histSkip = 0;
const navD = () => history.state?.ppd || 0;
function navPush(kind: string) { history.pushState({ pp: kind, ppd: navD() + 1, piece: !!piece }, ''); }
function navBackTo(d: number) { const n = navD() - Math.max(0, d); if (n > 0) { histSkip++; history.go(-n); } }
window.addEventListener('popstate', () => {
  if (histSkip) { histSkip--; return dropLearnEntry(); }
  const st = history.state;
  if (!$('#sheet').hidden && st?.pp !== 'sheet') closeSheetNow();
  if (piece && !st?.piece) goLibraryNow();
  else if (!learnOn) dropLearnEntry(); else if (st?.pp !== 'learn' && st?.pp !== 'sheet') setLearn(false);
});
// Back from Online storage can show this page from the browser's cache: show what changed there meanwhile.
window.addEventListener('pageshow', e => { if (e.persisted && !piece) { renderLibrary(); showKeyState(); } });
$('#sheet').addEventListener('click', (e: UiEvent) => { if (e.target.id === 'sheet') closeSheet(); });

async function newPieceSheet() {
  const p = { id: uid(), title: '', part: '', created: Date.now(), updated: Date.now(), tracks: [], score: null, anchors: [], mapTrack: null, fresh: true };
  await idb.put('pieces', p); await openPiece(p.id); setMode('sync', true); editToolsSheet(true);
}
// A new piece left with nothing in it is not kept.
const isEmptyPiece = (p: Piece) => p && !p.title && !p.tracks.length && !p.score && !getVideos(p).length;

