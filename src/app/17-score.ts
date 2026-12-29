/* ---------- Score rendering ---------- */
let compReady = Promise.resolve();
// soft = { main, comp } view spots: the panes were just swapped (editOtherView), so each view is rebuilt without
// ever emptying its pane: text is rebuilt within one task, pages are built aside and put in place in one step,
// and the scroll spot is put back in that same step (before anything is painted).
let softSpots: any = null, scoreShown: string | null = null;   // scoreShown: which view the main pane shows, "piece id:kind"
async function renderScore() {
  const tok = ++renderToken; holdSoon(); let soft = softSpots; softSpots = null;
  compReady = renderComp(soft); renderViewCtl();
  // The same view again while editing paused (text or files changed in Info): it keeps its scroll position.
  const line = lineOn(piece.score), kept = line && !!soft?.main && lineKept(scoreEl, piece.score!), shown = piece.score ? piece.id + ':' + (piece.score.kind === 'lyrics' ? 'lyrics' : line ? 'line' : 'pages') : null;
  if (isPages() && line !== isLine(scoreEl)) { zoom = savedZoom(); scoreEl.classList.toggle('oneline', line); }
  if (!soft && shown && shown === scoreShown && viewHeld()) soft = { keep: [main.scrollTop, main.scrollLeft] };
  scoreShown = shown;
  const putBack = () => { if (soft?.keep) [main.scrollTop, main.scrollLeft] = soft.keep; else if (soft) putSpot(main, soft.main); };
  imgURLs.forEach(u => URL.revokeObjectURL(u)); imgURLs = []; pdfDoc = null;
  const sc = piece.score, aside = soft && (sc?.kind === 'pdf' || sc?.kind === 'images') && scoreEl.classList.contains('pages') && !line ? h('div') : null;
  if (!aside && !kept) { scoreEl.textContent = ''; scoreEl.className = 'gut'; scoreEl.contentEditable = 'false'; }
  segEls = []; model = null!;
  $('#breaksTab').hidden = sc?.kind !== 'lyrics' || videoOnly();
  updateZoomLbl();
  $('#pointsTab').hidden = !isPages() || videoOnly();
  if (!sc) {
    scoreEl.append(h('div', { class: 'empty' }, h('p', null, tx('This piece has no lyrics or score yet.')), h('button', { class: 'btn primary', onclick: addScoreSheet }, tx('Add lyrics or score'))));
    return;
  }
  if (sc.kind === 'lyrics') { renderLyrics(); putBack(); return; }
  const vars = () => { scoreEl.classList.add('pages'); scoreEl.style.setProperty('--zoom', zoom); rowLook(scoreEl, rowKind(sc)); delete scoreEl.dataset.row; scoreEl.style.setProperty('--fit', paneFit(scoreEl, sc).f); };
  if (line) {
    vars(); lineLook(scoreEl);
    if (kept) sizeLine(scoreEl); else if (!await buildLine(scoreEl, sc, main, () => tok === renderToken, imgURLs)) return;
    arriveView(main, sc); renderDots(); renderMargins(); highlight(true); return;
  }
  if (!aside) vars();
  const todo = await buildPages(aside || scoreEl, sc, () => tok === renderToken, imgURLs, () => highlight(true), true, scoreEl);
  if (!todo) return;
  if (aside) { vars(); scoreEl.replaceChildren(...aside.childNodes); sizeRow(scoreEl); putBack(); } else sizeRow(scoreEl);
  if (!scoreEl.children.length) scoreEl.append(h('div', { class: 'empty' }, tx('This score has no pages yet. Add a PDF or photos in Info.')));
  pdfDoc = todo.length ? todo : null;
  if (pdfDoc) drawPdfPages(tok);
  renderDots(); renderMargins(); highlight(true);
  if (!main.scrollLeft && zoom === 1 && !isRow(scoreEl)) alignFit(scoreEl, main, viewFit(sc).l);
  arriveView(main, sc);
}
async function drawPdfPages(tok: number) {
  if (!pdfDoc) return;
  placeLySel(); if (barTimesOn()) renderBarTimes();   // their size goes with the page's
  await drawPages(main, pdfDoc, Math.max(300, sideOn() ? sideWidth() : isRow(scoreEl) ? rowWidth(scoreEl) : scoreEl.clientWidth || main.clientWidth), () => tok === renderToken, () => highlight(true));
}
let pdfjsPromise: Promise<void> | null;
const pdfjsUrl = (f: string) => new URL(PDFJS + f, document.baseURI).href;
function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = (async () => {
    try { window.pdfjsLib = await import(pdfjsUrl('pdf.min.mjs')); } catch (e) { console.warn('pdf.js', e); throw new Error(tx('could not load the PDF viewer. Check your connection.')); }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsUrl('pdf.worker.min.mjs');
  })().catch(e => { pdfjsPromise = null; throw e; });
  return pdfjsPromise;
}
// wasmUrl: where pdf.js finds its readers for the pictures of scans.
async function openPdf(blob: Blob) {
  await loadPdfJs();
  return window.pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), wasmUrl: pdfjsUrl('') }).promise;
}
async function pdfPageCount(blob: Blob): Promise<number> { const doc = await openPdf(blob), n = doc.numPages; doc.destroy(); return n; }

const textEdit = () => mode === 'sync' && piece?.score?.kind === 'lyrics' && !videoOnly();
// Edit, Preview button: the text being edited shows as practice draws it, by the same code. compRender: the text as second
// pane keeps the editor's look.
let prevOn = false;
const prevText = () => prevOn && !compRender && textEdit();
const pracLook = () => mode === 'practice' || prevText();
const lyricEditable = () => textEdit() && !prevText();
// Lyrics editing: a gutter left of each line with its voice-part tag (tap to change) and its time (tap to hear it).
// The "[TB] " prefix lives in the gutter (data-prefix), so the words line up; it goes back into the text on save.
// A section with no words: a dash under its label, a line of its own that takes a time like any other.
function emptyRow(md: TextModel, li: number, ed: boolean, els: HTMLElement[]) {
  const sg: any = md.lineSegs[li]?.[0]; if (!sg?.empty) return null;
  const title = tx('{name}: no words. This line marks when it starts.', { name: labelDisp(md.labels[li]) });
  const sp = ed ? roDash('seg eseg', sg.index, title) : h('span', { class: 'seg eseg', 'data-i': sg.index, title }, '—');
  const div = h('div', { class: 'line erow', 'data-p': 'all', 'data-seg': sg.index });
  if (ed) div.append(gutterFor(li, [sg], '', false, true));
  div.append(sp); els[sg.index] = sp;
  if (ed) { div.append(CARET); keepDash(div); }
  if (!ed) { const b = lastBtn(md, li, sg.index); if (b) div.append(b); }
  return div;
}
// Edit: a section's first bar or key ("[#1]" or "[Key: G]" under "[Intro]") shares the dash row: the dash's time, the editable tag, the dash.
function ebarRow(md: TextModel, li: number, els: HTMLElement[] | null) {
  const sg: any = md.lineSegs[md.ebarOf.get(li)!]?.[0]; if (!sg?.empty) return markRow(md.lines[li], true, false, null, els);
  const d = h('div', { class: 'mline tmark ebar', 'data-seg': sg.index });
  const sp = roDash('seg eseg', sg.index, tx('{name}: no words. This line marks when it starts.', { name: labelDisp(md.labels[sg.line]) }));
  d.append(gutterFor(sg.line, [sg], '', false, true)); els![sg.index] = sp;
  fillText(d, md.lines[li].trim(), true, 0, 0, false);
  d.append(sp, CARET);
  return keepDash(d);
}
/* ---------- Play the end of a long section without words ---------- */
// Practice: a long [Intro] or [Interlude] gets a button that plays from X s before the words start.
// X: "[Interlude] [last 8s]" on the label line ("[last off]" hides it), else Settings › Advanced (5 s; 0 = off).
const lastDefault = () => { const v = +ls.get('lastSec'); return v >= 0 && v <= 120 ? v : 5; };
function lastSecOf(md: TextModel, li: number) {
  return md.secSet?.[li]?.last?.sec ?? lastDefault();
}
function lastBtn(md: TextModel, li: number, i: number) {
  if (!pracLook() || noAudio() || viewOn() || videoOnly()) return null;
  const sec = lastSecOf(md, li); if (!sec) return null;
  // Show it only when the section is clearly longer than that (its first timing to the next one for this part).
  const an = md === model ? piece.anchors : compAnchors(), k = an.findIndex(a => segOf(a, md) === i);
  if (k < 0) return null;
  const nx = wordsAt(an, k, md), end = nx < an.length ? an[nx].t : (audio.duration || 0) * 1000;
  if (end && end - an[k].t < (sec + 3) * 1000) return null;
  const lbl = tx('Last {n} s', { n: sec });
  return h('button', { type: 'button', class: 'lastbtn', title: tx('Play from {n} s before the words start', { n: sec }), 'aria-label': tx('Play from {n} s before the words start', { n: sec }),
    onclick: (e: any) => { e.preventDefault(); e.stopPropagation(); playLast(md, i, sec, e.currentTarget.closest('.erow')?.querySelector('.eseg')); } }, '⏭ ' + lbl);
}
function playLast(md: TextModel, i: number, sec: number, sp: any) {
  const isMain = md === model;
  // Go to the section first the usual way (picks the right verse and timing), then on to its end.
  if (isMain) { lastUserScroll = 0; seekToSeg(i); } else if (sp) sp.click();
  const [an, idx] = isMain ? textNow(nowMs()) : [textTimes(compAnchors(), md), compIdx];
  if (idx < 0 || !an[idx]) return;
  const nx = wordsAt(an, idx, md), end = nx < an.length ? an[nx].t : (audio.duration || 0) * 1000;
  if (!end) return;
  seekPlay(Math.max(an[idx].t + 5, end - sec * 1000));
}
function gutterFor(li: number, segs: any[], lp: Parts, vl: boolean, noTag?: boolean) {
  const own = !!(model.prefixEnd[li] || model.tagAt[li]), vt = model.voiceLbl[li] || partsLabel(lp);
  const g = h('span', { class: 'gtag', contenteditable: 'false', 'data-prefix': model.prefixEnd[li] ? model.lines[li].slice(0, segs[0].ch) : '' });
  const chip = h('button', { type: 'button', class: 'pchip' + (own ? '' : lp ? ' inh' : ' none'), 'data-p': lp || 'all', 'aria-label': (lp ? tx('For {parts}. Change', { parts: vt }) : tx('For everyone. Change')) }, lp ? vt : own ? tx('All') : '');   // no part set: an empty, still tappable spot
  if (vl) chip.disabled = true; else chip.onclick = e => { e.preventDefault(); e.stopPropagation(); lineTagSheet(li, g, lp, own); };
  const seg = segs[0].index;
  const tm = h('span', { class: 'gtimes', 'data-seg': seg });
  if (gptMap) g.append(ptCell(segs, vl));   // dual view with the PDF: the score point of each line, leftmost
  g.append(tm); if (!noTag) g.append(chip);   // time first, so the times line up in one column
  return g;
}
