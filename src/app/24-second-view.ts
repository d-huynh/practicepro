/* ---------- Second view (companion pane) and view toggles ---------- */
const ICON_V: any = {
  Score: '<svg width="25" height="25" viewBox="1 0 22 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="M10.6 20.2C11 22.4 13.6 22 13.4 19.6L11.4 4.6C11.1 2.6 13.8 1.6 14.4 3.4C15.3 6.2 12.4 8.3 9.9 10.6C7.2 13.1 7.6 17.4 11.6 17.5C15.1 17.6 16.1 13.6 13.5 12.5C11.4 11.6 9.6 13.2 10.6 14.9"/><circle cx="10.2" cy="20.3" r="1.5" fill="currentColor"/></svg>',
  Text: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h16M4 11h12M4 16h16M4 21h9"/></svg>',
  Video: '<svg width="20" height="16" viewBox="0 0 22 16" aria-hidden="true"><rect x="1" y="1" width="20" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 5v6l5-3z" fill="currentColor"/></svg>'
};
const splitOn = () => !!(piece?.split && piece.alt?.score);
const videoShown = () => !!(piece && !videoOnly() && getVideos(piece).length && piece.showVideo);
function renderViewCtl() {
  const c = $('#viewCtl'); c.textContent = '';
  const items = [];
  const none = !!piece.noViews; $('#scoreWrap').classList.toggle('none', none);
  const key = (sc: Score | null | undefined) => sc!.kind === 'lyrics' ? 'Text' : 'Score';   // English key: picks the icon; label is translated
  if (piece.score) items.push({ name: key(piece.score), on: !none, primary: true });
  if (piece.alt?.score) items.push({ name: key(piece.alt.score), on: !none && splitOn(), alt: true });
  if (!videoOnly() && getVideos(piece).length) items.push({ name: 'Video', on: videoShown(), video: true });
  c.hidden = items.length < 2;
  items.sort((a, b) => ['Score', 'Text', 'Video'].indexOf(a.name) - ['Score', 'Text', 'Video'].indexOf(b.name));
  for (const it of items) { c.append(h('button', { type: 'button', 'aria-pressed': it.on ? 'true' : 'false', 'aria-label': it.on ? tx('Hide {view}', { view: tx(it.name) }) : tx('Show {view}', { view: tx(it.name) }), title: tx(it.name), onclick: () => toggleView(it) })); c.lastChild.innerHTML = ICON_V[it.name]; }
}
function toggleView(it: any) {
  if (it.video) { piece.showVideo = !piece.showVideo; savePiece(); applyVideoMode(); renderViewCtl(); return; }
  // Everything hidden: either button brings its view back on its own.
  if (piece.noViews) {
    piece.noViews = false; piece.split = false;
    if (it.alt) { switchView(); renderComp(); renderViewCtl(); return; }
    savePiece(); renderComp(); renderViewCtl(); highlight(true); return;
  }
  if (it.alt) { piece.split = !piece.split; savePiece(); renderComp(); renderViewCtl(); highlight(true); return; }
  // the main view: hide it by bringing the second view to the front on its own; if it is the only one, hide everything
  if (!splitOn()) { commitLyricEdits(); piece.noViews = true; savePiece(); renderViewCtl(); return; }
  piece.split = false; savePiece(); switchView();
}
let compShown: Score | null | undefined = null;   // the score whose pages the second pane shows
async function renderComp(soft?: any) {
  navSoon();
  // A redraw of the same PDF (e.g. after a text edit beside it) keeps the view where it is.
  // While paused, the redraw doesn't follow to the current point either (it is often at the top of page 1).
  const line = lineOn(piece?.alt?.score);
  if (!soft && compShown && compShown === piece?.alt?.score && compEl.classList.contains('pages') && line === isLine(compEl)) {
    soft = { comp: viewSpot(compMain), keep: [compMain.scrollTop, compMain.scrollLeft] };
    if (audio.paused) compUserScroll = Date.now();
  } else if (!soft && !compMain.hidden && piece?.alt?.score?.kind === 'lyrics' && compEl.classList.contains('editing') && viewHeld(compMain)) {
    soft = { keep: [compMain.scrollTop, compMain.scrollLeft] };   // the text beside the PDF, redrawn while paused
  }
  const fresh = !soft;   // a view that was not there before may go to the current spot
  const tok = ++compToken;
  compURLs.forEach(u => URL.revokeObjectURL(u)); compURLs = []; compPdf = null; compModel = null; compSegEls = []; compIdx = -2; compMarker = null;
  const asc = piece?.alt?.score, aside = soft && (asc?.kind === 'pdf' || asc?.kind === 'images') && compEl.classList.contains('pages') && !line ? h('div') : null;
  const kept = line && !!soft?.comp && !soft.keep && lineKept(compEl, asc!);
  if (!aside && !kept) { compShown = null; compEl.textContent = ''; compEl.className = 'gut'; }
  $('#compZoomPill').hidden = true;
  $('#cpane').hidden = $('#divider').hidden = compMain.hidden = !splitOn(); applySplitDir();
  markEditPane();
  if (lyricEditable() && !!gptMap !== ptsColOn()) { commitLyricEdits(); renderLyrics(); }   // points column follows the PDF view
  if (compMain.hidden) return;
  const sc = piece.alt!.score;
  if (sc!.kind === 'lyrics') {
    if (mode !== 'practice') { if (fresh) letFollow(compMain); const r = renderCompEditor(); if (soft?.keep) [compMain.scrollTop, compMain.scrollLeft] = soft.keep; else if (soft) putSpot(compMain, soft.comp); return r; }
    compEl.className = 'gut lyrics'; compModel = altModel();
    const off = offTrackLines(compModel!);
    let row: HTMLDivElement | null = null;
    compModel!.order.forEach((li, oi) => {
      if (off.has(li)) return;
      if (!compModel!.joinPrev[li]) row = null;
      const line = compModel!.lines[li];
      if (compModel!.labels[li]) { compEl.append(...sectRows(compModel!, li, compSegEls, compAnchors())); return; }
      if (compModel!.marks[li]) { const r = practiceMarkLine(compModel!, li, oi, compSegEls, compAnchors()); if (r) compEl.append(r); return; }
      if (compModel!.partLbl[li] != null) { compEl.append(partHead(compModel!, li)); return; }
      const segs = compModel!.lineSegs[li];
      if (!segs.length) { compEl.append(h('div', { class: 'gap' })); return; }
      const lp = compModel!.lineParts[li] || '';
      let div, host; const isCont = !!row;
      if (row) { div = row; div.append(' '); host = joinPiece(div, lp, compModel!.voiceLbl[li]); }
      else {
        const chain = joinChain(compModel!, oi, off);
        div = h('div', { class: 'line' + (lp ? ' tagged' : ''), 'data-parts': lp, 'data-p': lp || 'all' });
        if (chain?.mixed) { delete div.dataset.parts; div.dataset.p = 'mix'; div.classList.add('mixed'); div.classList.toggle('tagged', chain.tagged); }
        if (chain) row = div;
        host = joinPiece(div, lp, compModel!.voiceLbl[li]);
      }
      if (segs[0].ch > 0 && !compModel!.prefixEnd[li]) host.append(line.slice(0, segs[0].ch));
      if ((compModel!.prefixEnd[li] || compModel!.tagAt[li]) && host === div && !isCont) host.append(partChip(lp, compModel!.voiceLbl[li]), ' ');
      for (const s_ of segs) { const raw = line.slice(s_.ch, s_.end), body = raw.replace(/\s+$/, ''); const sp = h('span', { class: 'seg', 'data-i': s_.index }); fillText(sp, body, false, li, s_.ch, false, compModel!.tagAt[li], noteOffAt(compModel!, li)); host.append(sp); if (raw.length > body.length) host.append(raw.slice(body.length)); compSegEls[s_.index] = sp; }
      if (div !== row || !div.isConnected) compEl.append(marginBars(div));
    });
    compEl.classList.toggle('hasbars', !!compEl.querySelector('.barm'));
    applyPartDim(compEl);
    if (soft) putSpot(compMain, soft.comp);
    return compTick(nowMs(), true);
  }
  const cvars = () => { compEl.classList.add('pages'); rowLook(compEl, rowKind(sc)); delete compEl.dataset.row; compZoom = compZoomOf(sc); compEl.style.setProperty('--zoom', compZoom); compEl.style.setProperty('--fit', paneFit(compEl, sc).f); };
  if (!aside) cvars();
  updateCompZoomLbl();
  if (line) lineLook(compEl);
  if (kept) sizeLine(compEl);
  const todo = line ? kept ? [] : await buildLine(compEl, sc!, compMain, () => tok === compToken, compURLs) && [] : await buildPages(aside || compEl, sc, () => tok === compToken, compURLs, () => compTick(nowMs(), true), false, compEl);
  if (!todo) return;
  if (line && soft?.keep) [compMain.scrollTop, compMain.scrollLeft] = soft.keep;
  if (aside) { cvars(); compEl.replaceChildren(...aside.childNodes); sizeRow(compEl); if (soft.keep) [compMain.scrollTop, compMain.scrollLeft] = soft.keep; else putSpot(compMain, soft.comp); }
  if (!aside) sizeRow(compEl);
  compShown = sc;
  compPdf = todo.length ? todo : null;
  if (compPdf) drawCompPdf(tok);
  if (tok !== compToken) return;
  if (!line && !isRow(compEl) && !compMain.scrollLeft && compZoom === 1) alignFit(compEl, compMain, fitOf(sc).l);
  arriveView(compMain, sc!);
  renderCompPoints();
  (piece.alt!.anchors || []).forEach((a, i) => {
    if (a.page == null) return; const pg = pageAt(compEl, a.page, a.pt); if (!pg) return;
    const mine = forPart(a, curPart(), null); if (!mine && mode === 'practice') return;
    pg.append(h('button', { class: 'dot' + (mine ? '' : ' other') + (a.parts ? ' tagged' : ''), 'data-a': i, 'data-parts': a.parts || '', 'aria-label': tx('Jump to {time}', { time: fmt(a.t) }) + (a.parts ? ' (' + partsLabel(a.parts) + ')' : ''), style: `left:${a.pt![0] * 100}%;top:${a.pt![1] * 100}%` }));
  });
  if (fresh) letFollow(compMain);
  compTick(nowMs(), true);
}
// Edit with the PDF as the view you edit: the text beside it looks just as it does when it is the one you edit
// (track row, points column, ▶ and times), drawn by renderLyrics with the two views swapped for a moment.
// It can't be typed in; a tap on it makes it the view you edit (#cpane), except ▶, which plays from that line.
let compRender = false;
function renderCompEditor() {
  const keep = { score: piece.score, anchors: piece.anchors, alt: piece.alt, model, segEls, gptMap, mode, rawOn, vCache, scoreEl, curIdx };
  piece.score = keep.alt!.score; piece.anchors = (keep.alt!.anchors || []).sort(byT); piece.alt = { ...keep.alt, score: keep.score, anchors: keep.anchors };
  mode = 'sync'; rawOn = false; vCache = null; scoreEl = compEl; compRender = true;
  try {
    renderLyrics();
    compModel = model; compSegEls = segEls;
    const tr = compEl.querySelector('#trackRow');
    if (tr) { const c = tr.cloneNode(true); c.removeAttribute('id'); tr.replaceWith(c); trackRowEl.hidden = true; }
  } finally {
    compRender = false; piece.score = keep.score; piece.anchors = keep.anchors; piece.alt = keep.alt;
    ({ model, segEls, gptMap, mode, rawOn, vCache, scoreEl, curIdx } = keep);
    edSegC = null;
  }
  compEl.contentEditable = 'false'; compEl.removeAttribute('aria-label');
  compEl.querySelectorAll('[contenteditable]').forEach((e: any) => e.removeAttribute('contenteditable'));
  return compTick(nowMs(), true);
}
async function drawCompPdf(tok: number) {
  if (!compPdf) return;
  await drawPages(compMain, compPdf, isRow(compEl) ? rowWidth(compEl) : Math.max(240, compMain.clientWidth - 32) * compZoom * (+compEl.style.getPropertyValue('--fit') || 1), () => tok === compToken && !!compPdf, () => compTick(nowMs(), true));
}
function compAnchors() { const a = piece.alt!.anchors || []; for (let i = 1; i < a.length; i++) if (a[i].t < a[i - 1].t) { a.sort((x, y) => x.t - y.t); break; } return a; }
function compTick(t: number, force?: boolean) {
  if (piece && videoShown() && Math.floor(t / 1000) !== Math.floor(ytMs / 1000)) setYtLink(t, tx('Same spot as the track. Embedded playback needs the hosted app.'));
  if (!splitOn() || compMain.hidden) return;
  if (force) barTick(t, true);
  const a = compModel ? textTimes(compAnchors(), compModel) : compAnchors(); let lo = 0, hi = a.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
  { const p = partIn(compModel!); while (i >= 0 && !forPart(a[i], p, compModel!)) i--; }
  if (introOver(a, i, t, compModel)) i = -1;
  let oi = compModel ? -1 : othPtAt(a, i, t);
  if (i === compIdx && oi === compOth && !force) return;
  compIdx = i; compOth = oi; let cur: Anchor | null = oi >= 0 ? a[oi] : i >= 0 ? a[i] : null;
  if (compModel) {
    const vc = verses(), fwd = vc && vc.md === compModel && vc.v > 0 ? vc.map.fwd : null;
    const route = cur ? routeSegs(a, compModel, fwd) : null;
    let cs = route ? route[i] : -1; if (isFin(compModel, cs) && !compEl.querySelector('.endrow')) cs = -1; compCs = cs;
    compEl.querySelectorAll('.seg.cur, .seg.othcur').forEach((e: any) => e.classList.remove('cur', 'othcur'));
    if (cs >= 0) {
      const also = pracLook() ? litWith(a, i, compModel, route) : [];
      const lit = groupLit(compModel, [cs, ...also]);
      lit.cur.forEach((k: any) => lightRow(compSegEls[k], true)); lit.oth.forEach((k: any) => softRow(compSegEls[k])); follow(litTop(compSegEls, cs, also, compMain), false, null, compMain);
    }
    return;
  }
  if (!compMarker) compMarker = h('div', { class: 'marker' });
  markSoon(compEl, a, nextFor(a, i, null), piece.alt?.score);
  if (!compStaffHlEl) compStaffHlEl = h('div', { class: 'staffhl' });
  const at = cur, endAt = cur ? phraseEnd(a, oi >= 0 ? oi : i, piece.alt?.score) : null, bs = barSpot(cur, compMain, t);
  if (bs) { cur = bs.cur; oi = -1; }
  if (!cur || cur.page == null) { compMarker.remove(); compStaffHlEl.remove(); compLyHlEls.forEach((e: any) => e.remove()); return; }
  const pg = pageAt(compEl, cur.page, cur.pt); if (!pg) return;
  if (compMarker.parentNode !== pg) pg.append(compMarker);
  compMarker.classList.toggle('oth', oi >= 0);
  const end = bs ? bs.end : endAt, band: any = oi >= 0 ? null : curStaff(cur, piece.alt?.score);
  placeMarker(compMarker, cur, piece.alt?.score, oi >= 0 ? othBand(cur, piece.alt?.score) : band);
  showStaffHl(compStaffHlEl, pg, band);
  showLyHls(compLyHlEls, pg, lyricBands(cur, piece.alt?.score, t, end), cur.pt?.[0]);
  if (!bs || ls.get('barScroll')) requestAnimationFrame(() => follow(pg, true, cur!.pt!, compMain, end, band));
  else followPoint(compEl, at, piece.alt?.score, compMain, endAt);
}
// Edit with two views: the view you edit is the main pane. A tap on the other view makes it the one you edit;
// the views stay where they are on screen (the swap flag and the divider share are flipped with them).
const editSplit = () => !!(piece && mode !== 'practice' && splitOn() && !compMain.hidden);
function markEditPane() {
  const on = editSplit(); $('#scoreWrap').classList.toggle('editsplit', on);
  const t = $('#editOther'); t.hidden = !on;
  if (on) t.textContent = tx('Tap to edit: {view}', { view: viewName(piece.alt!.score) });
}
// The view's top item (a text line or a PDF page) and where it is on screen, to put it back at the same spot.
function viewSpot(box: HTMLElement) {
  const r = box.getBoundingClientRect(); if (!r.height) return null;
  for (const el of box.querySelectorAll<HTMLElement>('.seg[data-i], .page[data-p]')) {
    const e = el.getBoundingClientRect(); if (!showsIn(el, r)) continue;
    return { sel: el.matches('.seg') ? `.seg[data-i="${(el as HTMLElement).dataset.i}"]` : `.page[data-p="${(el as HTMLElement).dataset.p}"]`, x: e.left, y: e.top };
  }
  return null;
}
function putSpot(box: HTMLElement, s: any) {
  const el = s && box.querySelector(s.sel); if (!el) return;
  const e = el.getBoundingClientRect();
  box.scrollTop += e.top - s.y; if (el.matches('.page')) box.scrollLeft += e.left - s.x;
}
// The two panes change places in the data (switchView), so what each one shows is moved along with it in the same
// step: content, classes, zoom variables, scroll and view state. Nothing is emptied, so nothing flashes.
function swapPaneContent() {
  const a = scoreEl, b = compEl, A = main, B = compMain;
  const keepAttrs = (el: HTMLElement) => [...el.attributes].filter(x => x.name !== 'id').map(x => [x.name, x.value]);
  const setAttrs = (el: HTMLElement, at: any[]) => { [...el.attributes].filter(x => x.name !== 'id').forEach(x => el.removeAttribute(x.name)); at.forEach(([n, v]) => el.setAttribute(n, v)); };
  const ka = [...a.childNodes], kb = [...b.childNodes], aa = keepAttrs(a), ab = keepAttrs(b);
  const sa = [A.scrollTop, A.scrollLeft], sb = [B.scrollTop, B.scrollLeft];
  a.replaceChildren(...kb); b.replaceChildren(...ka); setAttrs(a, ab); setAttrs(b, aa);
  A.scrollTop = sb[0]; A.scrollLeft = sb[1]; B.scrollTop = sa[0]; B.scrollLeft = sa[1];
  swapLines(); [model, compModel] = [compModel!, model]; [segEls, compSegEls] = [compSegEls, segEls];
}
// What a tap on the view you don't edit was on: a numbered point, a button beside the text (time, point, voice …) or a
// spot in the words. The same tap that brings that view to the front also selects it (Dan 2026-12-23, TEXT-8).
type OtherPick = { point?: number; cls?: string; i?: number; node?: Node; off?: number } | null;
function otherPick(e: UiEvent): OtherPick {
  if (!compEl.contains(e.target)) return null;
  if (piece.alt!.score!.kind !== 'lyrics') {
    // The numbers don't take taps while the page is not being edited, so the nearest one is measured.
    let best = null, bd = 24;
    for (const el of compEl.querySelectorAll('.pnum') as NodeListOf<HTMLElement>) { const r = el.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY); if (d <= bd) { bd = d; best = el; } }
    return best && { point: +best.dataset.q! };
  }
  const b = e.target.closest<HTMLElement>('button, .stk');
  if (b) { const cls = '.' + b.classList[0]; return { cls, i: [...compEl.querySelectorAll(cls)].indexOf(b) }; }
  let row: Node | null = e.target; while (row && row.parentNode !== compEl) row = row.parentNode;
  if (!row || (row as HTMLElement).classList.contains('virt') || e.target.closest('.gtag')) return null;
  const cp = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = cp ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const node = cp ? cp.offsetNode : r?.startContainer, off = cp ? cp.offset : r?.startOffset;
  return node && row.contains(node) ? { node, off } : null;
}
let otherTok = 0;
function editOtherView(pick: OtherPick = null) {
  if (!editSplit()) return;
  const toLyrics = piece.alt!.score!.kind === 'lyrics';
  const pdfZ = isPages() ? zoom : compPages() ? compZoom : null;
  if (toLyrics && mode === 'points') mode = 'sync';
  if (!toLyrics && mode === 'breaks') mode = 'sync';
  // Both views stay just where they are on screen: only the frame moves to the other one.
  const spots = { main: viewSpot(compMain), comp: viewSpot(main) };   // after the swap, what was in the second pane is in the main one
  ls.set('splitSwap', !ls.get('splitSwap')); ls.set('splitPos', 1 - ls.get('splitPos'));
  switchView(true);
  swapPaneContent(); applySplitDir();
  if (pick?.point != null) {
    // While times are recorded, points are only picked: the Point tools stay closed.
    if (!recording()) { ptEdit = true; staffEdit = false; }
    selPoint = pick.point;
  }
  // The caret: the words were just moved here as they are, so the spot is read now and put back after each redraw.
  const putCaret = (c: { idx: number; off: number } | null) => { if (!c || c.idx < 0 || !scoreEl.isContentEditable) return; scoreEl.focus({ preventScroll: true }); placeCaret(c.idx, c.off); edCaretEl = caretSpot()?.el || null; };
  let caret: ReturnType<typeof caretSpot> = null;
  if (pick?.node) { getSelection()!.collapse(pick.node, pick.off!); caret = caretSpot(); }
  const tok = ++otherTok;
  if (pdfZ != null) { clearTimeout(vsT); compZoom = zoom = pdfZ; const r = rowOf(scoreEl) || rowOf(compEl), k = isLine(scoreEl) || isLine(compEl) ? 'compLine' : r && rowZoomKey(r), v = piece.vstate ||= {}; if (k) v[k] = { ...v[k], z: pdfZ }; else piece.compZoom = pdfZ; updateZoomLbl(); }
  setMode(mode, true); updateLoopBtn(); putCaret(caret);
  putSpot(main, spots.main); putSpot(compMain, spots.comp);   // toolbars came or went: the panes changed height, the content stays put
  softSpots = spots;
  (async () => {
    lastUserScroll = compUserScroll = Date.now();
    await checkMissing();
    if (caret) { commitLyricEdits(); caret = caretSpot() || caret; }   // typed already: the redraw keeps it
    await renderScore(); putCaret(caret); applyVideoMode(); setMode(mode, true); renderTracks(); tick(); highlight(true);
    if (pick?.cls && tok === otherTok) scoreEl.querySelectorAll(pick.cls)[pick.i!]?.click();
    vsOrient = orient();
    await compReady;
    lastUserScroll = compUserScroll = Date.now();
    navSoon();
  })();
}
$('#cpane').addEventListener('click', (e: UiEvent) => {
  if (!editSplit() || e.target.closest<HTMLElement>('.splitctl, .zoompill, .gplay')) return;
  e.stopPropagation(); e.preventDefault(); editOtherView(otherPick(e));
}, true);
$('#editOther').addEventListener('click', (e: UiEvent) => { e.stopPropagation(); editOtherView(); });
compEl.addEventListener('click', (e: UiEvent) => {
  if (!splitOn()) return;
  const a = compAnchors(), cpg = e.target.closest<HTMLElement>('.page');
  if (tapToBar(cpg, e)) return;
  const d = e.target.closest<HTMLElement>('.dot') || (mode === 'practice' && cpg && isSheet(piece.alt!.score) ? nearDot(cpg, e, piece.alt!.score) : null);
  if (d) { const x = a[+(d as HTMLElement).dataset.a!]; if (x) { lastUserScroll = 0; compUserScroll = 0; seekPlay(x.t + 5); } return; }
  const sg = e.target.closest<HTMLElement>('.seg'); if (!sg || !compModel) return;
  let i = timeSeg(compModel, +(sg as HTMLElement).dataset.i!);
  const bt = lineBarTime(i, a, compModel); if (bt != null) { lastUserScroll = 0; compUserScroll = 0; seekPlay(bt + 5); return; }
  const vc = verses();
  if (vc && vc.md === compModel && vc.vi.count > 1) {
    const b = vc.vi.blockOfLine.get(compModel.segs[i]?.line), want = b?.base ? b.verse : b?.timed ? 0 : (piece.verse || 0);
    if (want !== (piece.verse || 0)) setVerse(want);
    const m2 = verses(); if (m2.v > 0) i = timeSeg(compModel, m2.map.inv.get(i) ?? i);
  }
  const k = a.findIndex(x => segOf(x, compModel!) === i);
  if (k < 0) return toast(isLinked(piece) ? tx('This line has no timing yet.') : tx('These lyrics have no timings yet. Add them in Edit with Times.'), 4000);
  lastUserScroll = 0; compUserScroll = 0; seekPlay(a[k].t + 5); showScoreAt(a[k].t + 5);
});

