/* ---------- Library ---------- */
// Several redraws can overlap (a download finishing while the library redraws): only the latest one fills the list.
let libGen = 0;
async function renderLibrary() {
  renderNews();
  const gen = ++libGen, list = $('#pieceList');
  const pieces = (await idb.all('pieces')).sort((a: any, b: any) => Math.max(b.used || 0, b.updated || 0) - Math.max(a.used || 0, a.updated || 0));
  const media: any = new Map((await idb.all('media')).map((m: any) => [m.id, m]));
  if (gen !== libGen) return false;
  list.textContent = '';
  if (!pieces.length) list.append(h('li', { class: 'empty' }, tx('No pieces yet. Tap New piece to add a practice track and its lyrics or score.')));
  for (const p of pieces) {
    const ids = [...p.tracks.map((t: any) => t.id), ...allScoreIds(p)];
    const size = ids.reduce((s, id) => s + (media.get(id)?.size || 0), 0);
    const t0 = firstTrack(p), dur = t0 ? trackLen(t0) : undefined;
    // Which voice parts the piece has (from its track or video names), instead of counts.
    const srcs = p.tracks.length ? byVoice(p.tracks).map(trackLabel) : getVideos(p).map(v => v.name || '');
    const codes = sortParts(p.tracks.length ? p.tracks.flatMap(trackParts) : getVideos(p).flatMap(v => nameParts(v.name!)));
    // Short form (Dan): "SATB", "S1 S2 A T B", "Tutti SATB"; names only when the tracks have no voice parts.
    const sc = codes.filter(c => c !== 'F' && c !== 'P'), short = [codes.includes('F') ? tx(partName('F')) : null, sc.length ? sc.map(partShort).join(sc.every(c => c.length === 1) ? '' : ' ') : null].filter(Boolean).join(' ');
    const parts = codes.length ? [short, codes.includes('P') ? tx(partName('P')) : null].filter(Boolean) : srcs.length > 1 ? srcs : [];
    const meta = [p.part, dur ? fmt(dur) : null, parts.length ? parts.join(', ') : null, size ? fmtSize(size) : null, p.anchors.length ? null : tx('Not synced yet')].filter(Boolean).join(' · ');
    const more = h('button', { class: 'pl-ib pl-more', type: 'button', title: tx('Song menu'), 'aria-label': tx('Song menu'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e: UiEvent) => { if ($('#libMenu')) return closeLibMenu(); libMenu(e.currentTarget as HTMLButtonElement, p); } }, '⋮');
    // data-t: when it was last worked on; cloud.js slots the playlists in among the songs by it (newest on top).
    list.append(h('li', { class: 'lib-item', 'data-id': p.id, 'data-t': String(Math.max(p.used || 0, p.updated || 0)) }, h('div', { class: 'piece-item pl-head lib-head' }, h('button', { class: 'pl-title', onclick: () => openPiece(p.id) },
      libIcon('song'),
      h('div', { class: 'pi-main' }, h('div', { class: 'pi-title' }, p.title, p.demo ? h('span', { class: 'tag-demo' }, tx('Example')) : null), h('div', { class: 'pi-meta' }, meta), updLine(p.updated))), more)));
  }
  window.PP?.onLibrary?.();   // cloud.js: put the playlists back in among the songs
  storageNote();
  return true;
}
async function storageNote() {
  try { const est = await navigator.storage?.estimate?.(); if (est?.quota) $('#storageInfo').textContent = tx('Using {fmtSize} of about {fmtSize2} available on this device.', { fmtSize: fmtSize(est.usage || 0), fmtSize2: fmtSize(est.quota) }); } catch {}
}
// Type icon at the start of a library row: a note for a song, a list for a playlist (with a cloud: it comes from online storage).
function libIcon(kind: string, local?: undefined) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '20'); svg.setAttribute('height', '20'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = kind === 'playlist'
    ? '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h11M4 11h11M4 16h6"/><path fill="currentColor" d="M17 9v7.6a2.6 2.6 0 1 0 1.8 2.4V12h2.4V9z"/>'
    : '<path fill="currentColor" d="M9 3v11.3A3.5 3.5 0 1 0 11 17.5V8h6V3z"/>';
  const box = h('span', { class: 'lib-ic lib-ic-' + kind, title: kind === 'playlist' ? (local ? tx('Playlist on this device') : tx('Playlist from online storage')) : tx('Song on this device') });
  box.append(svg);
  if (kind === 'playlist' && !local) {
    const c = document.createElementNS(NS, 'svg');
    c.setAttribute('viewBox', '0 0 24 24'); c.setAttribute('class', 'lib-cloud'); c.setAttribute('aria-hidden', 'true');
    c.innerHTML = '<path fill="currentColor" d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 8.6 4.6 4.6 0 0 1 17.6 19z"/>';
    box.append(c);
  }
  return box;
}
// ⋮ menu of a song in the library: a small list under the button (same look as the playlist menu).
function libMenu(btn: HTMLButtonElement, p: Piece) {
  closeLibMenu();
  const item = (label: string, fn: any, cls?: string) => h('button', { class: 'pl-mi' + (cls ? ' ' + cls : ''), role: 'menuitem', onclick: () => { closeLibMenu(); fn(); } }, label);
  const m = h('div', { class: 'pl-menu', role: 'menu', id: 'libMenu' },
    item(tx('Open'), () => openPiece(p.id)),
    p.demo || !window.PPX?.addToPlaylist ? null : item(tx('Add to playlist…'), () => window.PPX.addToPlaylist(p)),
    advancedUI() ? item(tx('View JSON'), () => inspectSheet('p:' + p.id)) : null,
    item(tx('Duplicate this piece'), async () => { const c = await duplicatePiece(p.id); if (!c) return; toast(tx('Made “{title}”.', { title: c.title })); await renderLibrary(); }),
    item(tx('Delete piece'), () => {
      openSheet(p.title || tx('Untitled'), h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Delete this piece?')), h('span', { class: 'muted' }, tx('Its audio, score and timings are removed from this device.'))),
        h('button', { class: 'btn danger', onclick: async () => {
          closeSheet();
          try { await removePieces([p.id]); toast(tx('Deleted “{title}”.', { title: p.title })); } catch (e: any) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
          window.PP.renderLibrary();
        } }, tx('Delete'))));
    }, 'danger'));
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + hgt + 8 > innerHeight ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  setTimeout(() => { document.addEventListener('pointerdown', libOutside, true); document.addEventListener('keydown', libEsc); window.addEventListener('scroll', closeLibMenu, { once: true, capture: true }); }, 0);
  m.querySelector('button')!.focus({ preventScroll: true });
}
function libOutside(e: UiEvent) { if (!e.target.closest<HTMLElement>('#libMenu, .lib-head .pl-more')) closeLibMenu(); }
function libEsc(e: UiEvent) { if (e.key === 'Escape') closeLibMenu(); }
function closeLibMenu() {
  $('#libMenu')?.remove(); document.querySelectorAll<HTMLElement>('.lib-head .pl-more[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  document.removeEventListener('pointerdown', libOutside, true); document.removeEventListener('keydown', libEsc);
}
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
const cropOf = (sc: Score | null | undefined, n: any) => { const c = cleanCrop(n > 0 && sc?.pageCrop?.[n]) || cleanCrop(sc?.crop) || { l: 0, r: 1 }; return { t: 0, b: 1, ...c }; };
const hasCrop = (c: any) => !!c && (c.l > 0.001 || c.r < 0.999 || c.t > 0.001 || c.b < 0.999);
// Fit width (100%) fills the area inside page 1's left/right margins (Dan, 2026-12-19); the rest of the page
// still shows when you scroll sideways. While setting margins the whole page fits.
const fitOf = (sc: Score | null | undefined) => { const c = cropOf(sc, 0); return { f: 1 / (c.r - c.l), l: c.l }; };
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
// Open PDFs and their drawn pages are kept for the PDFs last shown, so switching panes needs no new parse or draw.
const pdfDocs = new Map(), pageCvs = new Map(), imgSizes = new Map();   // media id → { size, p: promise of the pdf.js document }; 'id:page' → canvas
async function pdfDocOf(m: any) {
  let e = pdfDocs.get(m.id);
  if (!e || e.size !== m.blob.size) {
    if (e) dropPdfDoc(m.id);
    e = { size: m.blob.size, p: (async () => { await loadPdfJs(); return window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise; })() };
    pdfDocs.set(m.id, e);
    while (pdfDocs.size > 3) dropPdfDoc(pdfDocs.keys().next().value);
  } else { pdfDocs.delete(m.id); pdfDocs.set(m.id, e); }   // most recently used last
  try { return await e.p; } catch (err: any) { if (pdfDocs.get(m.id) === e) pdfDocs.delete(m.id); throw err; }
}
function dropPdfDoc(id: string) {
  const e = pdfDocs.get(id); pdfDocs.delete(id);
  for (const k of [...pageCvs.keys()]) if (k.startsWith(id + ':')) pageCvs.delete(k);
  e?.p.then((d: any) => d.destroy?.(), () => {});
}
async function buildPages(root: any, sc: Score | null | undefined, alive: any, urls: string[], onImg: any, labels: boolean, reuseIn: any) {
  const todo = []; let p = 0;
  // Each page sits in a .pclip that carries its margins (data-cl/cr/ct/cb) for follow-along.
  const put = (pg: HTMLElement) => { const n = +pg.dataset.p!, c = cropOf(sc, n), clip = h('div', { class: 'pclip' }, pg), lbl = pg.querySelector<HTMLElement>(':scope > .lbl'); if (lbl) clip.append(lbl); setClip(clip, c); root.append(clip); };
  for (const it of scoreFiles(sc)) {
    const m = await idb.get('media', it!.id!); if (!alive()) return null;
    if (!isPdfFile(it) && m && (sc!.kind === 'pdf' || isPdfFile(m) || await sniffFile(m.blob) === 'application/pdf')) { it!.type = 'application/pdf'; if (m.type !== it!.type) { m.type = it!.type; idb.put('media', m); } }
    if (isPdfFile(it)) {
      if (!m) { const pg = h('div', { class: 'page', 'data-p': p++ }, h('div', { class: 'empty' }, tx('The PDF “{name}” is missing.', { name: it!.name }))); put(pg); p += Math.max(0, (it!.pages || 1) - 1); continue; }
      let doc;
      try { doc = await pdfDocOf(m); }
      catch (e: any) { root.append(h('div', { class: 'empty' }, tx('Could not open “{name}”: {error}', { name: it!.name, error: e.message || e }))); continue; }
      if (!alive()) return null;
      if (it!.pages !== doc.numPages) it!.pages = doc.numPages;
      for (let i = 0; i < doc.numPages; i++) {
        // A page drawn before (e.g. in the other pane) is reused, so it shows at once at its size and the view doesn't jump.
        const key = m.id + ':' + (i + 1), kept = pageCvs.get(key);
        const pg = h('div', { class: 'page', 'data-p': p }, kept && (!kept.isConnected || reuseIn?.contains(kept)) ? kept : h('canvas'));
        if (labels) pg.append(h('span', { class: 'lbl' }, 'p. ' + (p + 1))); put(pg); todo.push({ pg, doc, n: i + 1, key }); p++;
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
  return todo;
}
async function drawPages(todo: any[], width: number, alive: any, onFirst: any) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (let i = 0; i < todo.length; i++) {
    if (!alive()) return;
    const { pg, doc, n, key } = todo[i], page = await doc.getPage(n), vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2400, Math.round(width * dpr * (+pg.parentNode?.style.getPropertyValue('--cs') || 1))) / vp1.width });
    const old = pg.querySelector('canvas');
    if (old && old.width === Math.round(vp.width) && old.dataset.done) { if (i === 0) onFirst(); continue; }   // already drawn at this size
    if (old && !old.dataset.done) old.style.aspectRatio = vp1.width + ' / ' + vp1.height;   // the blank page takes its size now
    const cv = h('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); cv.style.aspectRatio = vp1.width + ' / ' + vp1.height;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    if (!alive()) return;
    cv.dataset.done = '1'; pg.querySelector('canvas')?.replaceWith(cv); if (key) pageCvs.set(key, cv);
    if (i === 0) onFirst();
  }
}
function allScoreIds(p: Piece) { return [...scoreMediaIds(p.score), ...scoreMediaIds(p.alt?.score), ...extraIds(p)]; }   // (and appended audio)
function lyricsView(p: Piece) { return p.score?.kind === 'lyrics' ? { score: p.score, anchors: p.anchors } : p.alt?.score?.kind === 'lyrics' ? p.alt : null; }
function scoreMediaIds(sc: Score | null | undefined) { if (!sc) return []; if (sc.kind === 'pdf') return [sc.id]; if (sc.kind === 'images') return sc.items!.map(i => i.id); return []; }

/* ---------- Sheets ---------- */
function openSheet(title: string, ...content: (HTMLElement | null)[]) {
  const panel = $('#sheetPanel'); panel.textContent = '';
  panel.append(h('div', { class: 'sheet-head' }, h('h2', { text: title }), h('button', { class: 'btn icon', 'aria-label': tx('Close'), onclick: closeSheet }, '✕')), ...content.filter(c => c != null && (c as any) !== false));
  if ($('#sheet').hidden && history.state?.pp !== 'sheet') navPush('sheet');
  $('#sheet').hidden = false; panel.scrollTop = 0;
}
function closeSheetNow() { $('#sheet').hidden = true; pvStop(); renderNews(); if (piece?.fresh) { delete piece.fresh; savePiece(); } }
// Closed by a button: also drop its back-button entry, unless another sheet opened right away (it reuses the entry).
function closeSheet() { closeSheetNow(); setTimeout(() => { if ($('#sheet').hidden && history.state?.pp === 'sheet' && !histSkip) navBackTo(navD() - 1); }, 0); }
// Back button (phones): one history entry for an open piece, one for an open sheet, so back steps out one level
// (sheet › piece › library) instead of leaving the app. state = { pp: kind, ppd: depth, piece: a piece was open }.
let histSkip = 0;
const navD = () => history.state?.ppd || 0;
function navPush(kind: string) { history.pushState({ pp: kind, ppd: navD() + 1, piece: !!piece }, ''); }
function navBackTo(d: number) { const n = navD() - Math.max(0, d); if (n > 0) { histSkip++; history.go(-n); } }
window.addEventListener('popstate', () => {
  if (histSkip) { histSkip--; return; }
  const st = history.state;
  if (!$('#sheet').hidden && st?.pp !== 'sheet') closeSheetNow();
  if (piece && !st?.piece) goLibraryNow();
});
// Back from Online storage can show this page from the browser's cache: show what changed there meanwhile.
window.addEventListener('pageshow', e => { if (e.persisted && !piece) { renderLibrary(); showKeyState(); } });
$('#sheet').addEventListener('click', (e: UiEvent) => { if (e.target.id === 'sheet') closeSheet(); });

function scoreFields(allowNone: boolean) {
  let kind = 'lyrics';
  const ta = h('textarea', { id: 'sfLyrics', placeholder: tx('Paste the lyrics here. Line breaks are kept exactly as you paste them.\n\nTimestamps from YouTube comments work too:\n0:12 Kyrie eleison\n0:45 Christe eleison') });
  const fi: any = h('input', { type: 'file', id: 'sfFile' });
  const fWrap = h('div', { class: 'field', hidden: true }, h('label', { for: 'sfFile', id: 'sfFileLbl' }, tx('PDF file')), fi);
  const tWrap = h('div', { class: 'field' }, h('label', { for: 'sfLyrics' }, tx('Text')), ta);
  const ctl = h('div', { class: 'segctl', role: 'tablist' });
  const kinds = [['lyrics', tx('Text')], ['pdf', 'PDF'], ['images', tx('Photos of pages')]];
  for (const [k, l] of kinds) ctl.append(h('button', { type: 'button', role: 'tab', 'aria-selected': k === kind ? 'true' : 'false', onclick: () => set(k) }, l));
  function set(k: string) {
    kind = k; [...ctl.children].forEach((b, i) => b.setAttribute('aria-selected', kinds[i][0] === k ? 'true' : 'false'));
    tWrap.hidden = k !== 'lyrics'; fWrap.hidden = k === 'lyrics';
    fi.value = ''; fi.multiple = k === 'images'; fi.accept = k === 'pdf' ? 'application/pdf,.pdf' : 'image/*';
    $('#sfFileLbl', fWrap).textContent = k === 'pdf' ? tx('PDF file') : tx('Page images, in order');
  }
  return {
    el: h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Score')), ctl, tWrap, fWrap),
    async collect() {
      if (kind === 'lyrics') {
        const text = ta.value.replace(/\r\n?/g, '\n').replace(/\s+$/, ''); if (!text.trim()) return allowNone ? null : { error: tx('Paste some lyrics, or pick a PDF or images.') };
        const pl = parseLyricLines(foldDashes(text.split('\n'))), sc = { kind: 'lyrics', text: pl.text, breaks: pl.breaks, links: pl.links };
        Object.defineProperty(sc, 'found', { value: pl.anchors, enumerable: false }); return sc;
      }
      const files = [...fi.files]; if (!files.length) return allowNone ? null : { error: kind === 'pdf' ? tx('Pick a PDF file.') : tx('Pick at least one image.') };
      if (kind === 'pdf') { const m = await addMedia(files[0]); return { kind: 'pdf', id: m.id, name: m.name, type: m.type }; }
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const items = []; for (const f of files) { const m = await addMedia(f); items.push({ id: m.id, name: m.name, type: m.type }); }
      return { kind: 'images', items };
    }
  };
}

async function newPieceSheet() {
  const p = { id: uid(), title: '', part: '', created: Date.now(), updated: Date.now(), tracks: [], score: null, anchors: [], mapTrack: null, fresh: true };
  await idb.put('pieces', p); await openPiece(p.id); setMode('sync', true); editToolsSheet(true);
}
// A new piece left with nothing in it is not kept.
const isEmptyPiece = (p: Piece) => p && !p.title && !p.tracks.length && !p.score && !getVideos(p).length;

