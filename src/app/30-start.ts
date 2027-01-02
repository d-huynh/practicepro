/* ---------- Navigation and wiring ---------- */
function goLibrary() { goLibraryNow(); navBackTo(0); }
function goLibraryNow() { let saving = null; if (dead.has(piece)) piece = null!; const was = piece, upd0 = piece?.updated; commitLyricEdits(); stopAudio(); viewAwake(false); if (isEmptyPiece(piece)) idb.del('pieces', piece.id); else if (piece) { delete piece.fresh; saving = savePiece(true); } piece = null!; holdSoon(); setLearn(false); closeSheetNow(); $('#pieceView').hidden = true; $('#libView').hidden = false; Promise.resolve(saving).catch(() => {}).then(() => { window.PP.renderLibrary(); if (was && was.updated !== upd0) window.PPX?.recheck?.([was.src?.key, was.pub?.key].filter(Boolean)); }); }   // after the save, so playlist rows see the change (sync button)
$('#backBtn').onclick = goLibrary;
$('#newBtn').onclick = newPieceSheet;
$('#importBtn').onclick = () => pickFile('.zip,.ppro,.json,.msf,application/zip,application/json,application/octet-stream', openFiles, true);
$('#ttlBtn').onclick = () => { openTr.delete('#edit'); editToolsSheet(); };   // Edit details starts folded each time
$('#skinBtn').onclick = () => sourceSheet(true);
$('#trackBtn').onclick = () => trackSheet();
$('#rwBtn').onclick = () => skip(-5);
$('#ffBtn').onclick = () => skip(5);
$('#settingsBtn').onclick = settingsSheet;
$('#playBtn').onclick = togglePlay;
$('#loopBtn').onclick = loopClick;
// Previous / next timed point (or lyric line). Previous goes to the start of the current one first.
function jumpPoint(dir: number) {
  const a = piece?.anchors || []; if (!a.length) return skip(dir * 5);
  const t = nowMs(), i = findIdx(t + 30);
  const md = isLyrics() ? model : null, p = partIn(md!);
  let k = dir > 0 ? nextFor(a, i, md) : (i >= 0 && t - a[i].t > 1500 ? i : i - 1);
  if (dir < 0) while (k >= 0 && !forPart(a[k], p, md!)) k--;
  if (dir < 0 && k < 0) { seekTo(0); return backToNow(); }
  if (k >= a.length) { backToNow(); return toast(tx('That was the last timing.')); }
  lastUserScroll = 0; compUserScroll = 0; seekTo(a[k].t + 5);
  // Landing on a score point: select it too, like tapping its number does.
  if (isPages() && a[k].pid) { const pi = points().findIndex(q => q.id === a[k].pid); if (pi >= 0) { selPoint = pi; updatePointCtx(); } }
}
// Previous at the first point or Next at the last one: nothing changes, so the view goes back to the current point or
// line, in case it was scrolled away (Dan 2026-12-24). Before the first timing it shows the first point.
function backToNow() {
  lastUserScroll = 0; compUserScroll = 0; letFollow(); highlight(true);
  if (isPages() && curIdx < 0 && !manPtOn() && points().length) bringPoint(points()[0]);
}
// PDF points in practice (to-do 68): Previous / Next go point by point. A point with a timing for the singer seeks
// there (playing or not, as before); a point with no timing yet (no audio, or not timed) gets the marker by hand:
// the player pauses, the PDF scrolls to it. Timed pieces keep stepping by time (repeats play in order) until the
// timings run out, then go on through the untimed points after the last timed one.
const manPtOn = () => manPt >= 0 && mode === 'practice' && isPages() && audio.paused;
function ptTiming(q: Point) { const a = piece.anchors, p = curPart(); return a.find(x => x.pid === q.id && forPart(x, p, null)); }
function stepPoint(dir: number) {
  const pts = points(), a = piece.anchors, p = curPart();
  if (!manPtOn()) manPt = -1;
  const timed = a.some(x => x.pid && forPart(x, p, null));
  if (manPt < 0 && timed) {
    // By time while there are timings ahead (or behind).
    const t = nowMs(), i = findIdx(t + 30);
    if (dir < 0 || nextFor(a, i, null) < a.length) return jumpPoint(dir);
    // Past the last timing: the untimed points after the last timed one.
    const last = [...a].reverse().find(x => x.pid && forPart(x, p, null));
    const k = pts.findIndex(q => q.id === last!.pid);
    if (k + 1 >= pts.length) { backToNow(); return toast(tx('That was the last point.')); }
    return setManPt(k + 1);
  }
  let k = (manPt >= 0 ? manPt : -1) + dir;
  if (manPt < 0 && dir < 0) k = -1;
  if (k < 0) { backToNow(); return toast(tx('This is the first point.')); }
  if (k >= pts.length) { backToNow(); return toast(tx('That was the last point.')); }
  const x = ptTiming(pts[k]);
  if (x && !noAudio()) { manPt = -1; lastUserScroll = 0; compUserScroll = 0; selPoint = k; updatePointCtx(); seekTo(x.t + 5); return highlight(true); }
  setManPt(k, x?.t);
}
function setManPt(k: number | null, t?: number | null | undefined) {
  if (!audio.paused) audio.pause();
  manPt = k; lastUserScroll = 0; compUserScroll = 0; selPoint = k; updatePointCtx();
  if (t != null && (activeTrack === SILENT || viewSrc)) { try { audio.currentTime = (t + 5) / 1000; } catch {} updateTimes(); }
  highlight(true);
}
// Point tools: Previous / Next select point by point, timed or not (Dan). A timed one also moves the audio to its
// time, as before (all, or only those picked in its list: walkSet); an untimed one leaves the audio alone and only scrolls into view.
function stepSel(dir: number) {
  const pts = points(), { set, list } = walkSet(), k = selPoint == null ? (dir > 0 ? list[0] : list.at(-1)!) : dir > 0 ? list.find(i => i > selPoint!) : list.findLast(i => i < selPoint!);
  if (k == null) {
    bringPoint(pts[selPoint!] || pts[0]);
    return toast(set === 'timed' ? (dir < 0 ? tx('No earlier point with a time.') : tx('No later point with a time.')) : set === 'untimed' ? (dir < 0 ? tx('No earlier point without a time.') : tx('No later point without a time.')) : dir < 0 ? tx('This is the first point.') : tx('That was the last point.'));
  }
  goPoint(k);
}
// Selects a point in the Point tools: a timed one also moves the audio.
function goPoint(k: number) {
  const q = points()[k], x = noAudio() ? null : ptTiming(q);
  selPoint = k; if (ptMenu) ptMenu = { id: q.id, beats: ptMenu.beats };   // an open menu goes along, so beats can be set point after point
  renderDots(); updatePointsHint();
  const t = x ? x.t : noAudio() ? null : pointEst(q);
  if (t != null) { lastUserScroll = 0; compUserScroll = 0; seekTo(t + 5); }
  bringPoint(q);
}
// follow() leaves a paused view alone while editing, so a point picked with the buttons is brought into view here.
function bringPoint(q: Pick<Point, 'page' | 'pt'>) {
  const pg = pageAt(scoreEl, q.page, q.pt); if (!pg || main.hidden) return;
  const to = followSpot(main, pg, true, q.pt, restOf(main), null, null), l = lineIn(main); if (l) l.on = l.strips.find(s => s.pg === pg) || null;
  glide(main, to.top, to.left);
}
// Edit, outside the Point tools and while not recording: Previous / Next go through every point of the PDF, or every
// line of the text, timed or not (Dan, Dec 23). A timed one moves the audio there. An untimed one is outlined and
// brought into view; the player pauses, because it has no place in the audio. Repeats still play in order: when the
// next time belongs to an earlier point or line, that one comes next.
let edSel: { k: number | null; t: number; pages: boolean } = { k: null, t: 0, pages: true };   // the last one picked, and where the audio was
function stepEdit(dir: number) {
  const pages = isPages(); if (!pages) commitLyricEdits();
  const md = pages ? null : model, p = partIn(md), pts = points(), bad = md ? badTimes() : null;
  const at = (a: Anchor) => md ? segOf(a, md) : a.pid ? pts.findIndex(q => q.id === a.pid) : -1;
  const an = piece.anchors.filter(a => forPart(a, p, md!) && !bad?.has(a)).map(a => ({ t: a.t, k: at(a) })).filter(a => a.k >= 0 && (!md || a.k < md.fin));
  const timed = new Set(an.map(a => a.k)), n = md ? md.fin : pts.length, now = nowMs();
  const skipped = (k: number) => !!md && k >= 0 && k < n && (md.segs[k].with != null || (!!md.segs[k].mark && !timed.has(k)));
  // Start from the one picked last, unless the audio has moved on since; then from the one at the current time.
  if (pages ? selPoint !== edSel.k || !edSel.pages : edSel.pages) edSel = { k: pages ? selPoint : null, t: now, pages };
  const picked = edSel.k != null && edSel.k < n && (!an.length || Math.abs(now - edSel.t) < 60);
  let ci = an.findLastIndex(a => a.t <= now + 30);
  if (picked) { const same = an.findIndex(a => a.k === edSel.k && Math.abs(a.t - now) < 60); if (same >= 0) ci = same; }
  const base = picked ? edSel.k! : ci >= 0 ? an[ci].k : -1;
  const go = (k: number, t?: number) => {
    lastUserScroll = 0; compUserScroll = 0;
    if (t == null) { if (!audio.paused) audio.pause(); followOk.clear(); }
    if (pages) { selPoint = k; updatePointCtx(); }
    edSel = { k, t: t == null ? nowMs() : t + 5, pages };
    if (t != null) { seekTo(t + 5); highlight(true); }
    clearPicks();
    const el = pages ? scoreEl.querySelector(`.pnum[data-q="${k}"]`) : segEls[k];
    el?.classList.add('pick');
    if (t == null) { if (pages) bringPoint(pts[k]); else if (el) tpBring(main, el); }
  };
  if (dir < 0 && !picked && ci >= 0 && now - an[ci].t > 1500) return go(base, an[ci].t);   // first back to its own start
  const near = ci < 0 || an[ci].k === base ? an[ci + dir] : null;
  let k = base + dir; while (skipped(k)) k += dir;
  const mine = an.filter(a => a.k === k), t = (dir > 0 ? mine.find(a => a.t >= now - 30) : mine.findLast(a => a.t <= now + 30))?.t;
  if (near && ((near.k - base) * dir <= 0 || (mine.length && t == null))) return go(near.k, near.t);
  if (k >= 0 && k < n) return go(k, t ?? mine[0]?.t);
  // Nowhere further: back to the one it is on, in case the view was scrolled away (Dan 2026-12-24).
  const at0 = Math.max(0, Math.min(n - 1, base)), stay = () => { if (pages) bringPoint(pts[at0]); else if (segEls[at0]) tpBring(main, segEls[at0]); };
  if (dir < 0 && an.length && now > 30) { seekTo(0); return stay(); }
  stay();
  toast(pages ? (dir < 0 ? tx('This is the first point.') : tx('That was the last point.')) : (dir < 0 ? tx('This is the first line.') : tx('That was the last line.')));
}
// Bar tab (Dan 2026-12-28): Previous / Next go by recorded times only, those of points and of tapped bars, in the order of the
// music, also while recording bars. Points without a time are passed over, and all of them while they aren't shown.
function stepTimed(dir: number) {
  const p = partIn(null), pts = points(), stops: { t: number; page: number; pt: number[]; k: number }[] = [];
  const all = [...(stShow('pts') ? piece.anchors : []).filter(a => a.page != null && a.pt && forPart(a, p, null)).map(a => ({ t: a.t, page: a.page!, pt: a.pt!, k: a.pid ? pts.findIndex(q => q.id === a.pid) : -1 })),
    ...(piece.bars || []).map(b => ({ t: b.t, page: b.page, pt: b.pt, k: -1 }))].sort(byT);
  for (const x of all) { const l = stops.at(-1); if (l && x.t - l.t < 250) { if (l.k < 0 && x.k >= 0) stops[stops.length - 1] = x; } else stops.push(x); }   // a point and its bar: one stop
  if (!stops.length) return skip(dir * 5);
  const now = nowMs(), i = stops.findLastIndex(x => x.t <= now + 30), k = dir > 0 ? i + 1 : i >= 0 && now - stops[i].t > 1500 ? i : i - 1;
  const x = stops[Math.max(0, Math.min(stops.length - 1, k))], show = () => { if (audio.paused || (recBars() && !ls.get('recFollow'))) bringPoint(x); };
  lastUserScroll = 0; compUserScroll = 0;
  if (k >= stops.length) { show(); return toast(tx('That was the last timing.')); }
  if (k < 0) { seekTo(0); return show(); }
  seekTo(x.t + 5); highlight(true); clearPicks();
  if (x.k >= 0) { selPoint = x.k; scoreEl.querySelector(`.pnum[data-q="${x.k}"]`)?.classList.add('pick'); }
  show();
}
const clearPicks = () => document.querySelectorAll<HTMLElement>('.seg.pick, .marker.pick, .pnum.pick').forEach(e => e.classList.remove('pick'));
audio.addEventListener('play', clearPicks);
const stepsEdit = () => mode === 'sync' && !recOn && !rerec && (isPages() ? points().length > 0 : isLyrics() && !!model && model.fin > 0 && !rawTa?.isConnected);
const stepsSel = () => ptOn() && points().length > 0;
const stepPrev = () => barsView() ? stepTimed(-1) : stepsSel() ? stepSel(-1) : stepsEdit() ? stepEdit(-1) : isPages() && mode === 'practice' && points().length ? stepPoint(-1) : jumpPoint(-1);
const stepNext = () => barsView() ? stepTimed(1) : stepsSel() ? stepSel(1) : stepsEdit() ? stepEdit(1) : isPages() && mode === 'practice' && points().length ? stepPoint(1) : jumpPoint(1);
$('#prevBtn').onclick = () => navOn('skip') && navSecs.length && !stepsSel() && !barsView() ? navSkip(-1) : stepPrev();
// Side by side or one above the other: follows the screen until the person picks one (remembered).
const splitRow = () => getComputedStyle($('#scoreWrap')).flexDirection === 'row';
function applySplitDir() {
  const d = ls.get('splitDir'), w = $('#scoreWrap');
  w.classList.toggle('dir-row', d === 'row'); w.classList.toggle('dir-col', d === 'col');
  const row = splitRow(), b = $('#splitBtn');
  w.classList.toggle('is-row', row); w.classList.toggle('is-col', !row); w.classList.toggle('swap', !!ls.get('splitSwap'));
  applySplitPos(ls.get('splitPos'));
  $('#swapBtn').setAttribute('aria-label', row ? tx('Swap left and right') : tx('Swap top and bottom'));
  $('#swapBtn').style.transform = row ? 'rotate(90deg)' : '';
  b.setAttribute('aria-label', row ? tx('Put the views one above the other') : tx('Put the views side by side'));
  b.innerHTML = row
    ? '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18" stroke="currentColor" stroke-width="2"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v18" stroke="currentColor" stroke-width="2"/></svg>';
}
// Draggable divider between the two views. pp.splitPos = share of the space for the view you edit.
function applySplitPos(p: number) { const on = splitOn(); $('.pane').style.flex = on ? `${p} 1 0` : ''; $('#cpane').style.flex = on ? `${1 - p} 1 0` : ''; }
(() => {
  const d = $('#divider'); let drag: boolean | null = null;
  const at = (e: UiEvent) => {
    const r = $('#scoreWrap').getBoundingClientRect(), row = splitRow();
    let v = row ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    v = Math.max(0.15, Math.min(0.85, v));
    return ls.get('splitSwap') ? 1 - v : v;
  };
  d.addEventListener('pointerdown', (e: UiEvent) => { drag = true; d.setPointerCapture(e.pointerId); d.classList.add('drag'); e.preventDefault(); });
  d.addEventListener('pointermove', (e: UiEvent) => { if (drag && !pinch) applySplitPos(at(e)); });   // a pinch that lands on the divider zooms, it doesn't resize
  const end = (e: UiEvent) => {
    if (!drag) return; drag = null; d.classList.remove('drag');
    const p = at(e); applySplitPos(p); ls.set('splitPos', p);
    if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); highlight(true); compTick(nowMs(), true);
  };
  d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
  d.addEventListener('dblclick', () => { ls.set('splitPos', 0.5); applySplitPos(0.5); });
  d.addEventListener('keydown', (e: UiEvent) => {
    const k = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (!k) return; e.preventDefault();
    const sw = ls.get('splitSwap') ? -1 : 1, p = Math.max(0.15, Math.min(0.85, ls.get('splitPos') + k * sw * 0.05));
    ls.set('splitPos', p); applySplitPos(p);
  });
})();
$('#swapBtn').onclick = () => { ls.set('splitSwap', !ls.get('splitSwap')); applySplitDir(); };
$('#splitBtn').onclick = () => {
  ls.set('splitDir', splitRow() ? 'col' : 'row'); applySplitDir();
  clearTimeout(resizeT); resizeT = setTimeout(() => { if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); highlight(true); compTick(nowMs(), true); }, 150);
};
window.addEventListener('resize', () => { if (piece && splitOn()) applySplitDir(); if (piece) navSoon(); });
$('#fwdBtn').onclick = () => navOn('skip') && navSecs.length && !stepsSel() && !barsView() ? navSkip(1) : stepNext();
try { navigator.mediaSession.setActionHandler('previoustrack', stepPrev); navigator.mediaSession.setActionHandler('nexttrack', stepNext); } catch {}
$('#undoBtn').onclick = $('#undoIco').onclick = undo;
$('#recBtn').onclick = () => setRec(!recOn);
$('#rerecStop').onclick = () => stopRerec(tx('Re-recording ended.'));
const pressNext = () => recBars() ? recNextBar() : isPages() ? nextPoint() : nextSeg();
$('#nextBtn').onclick = pressNext;
// Undo and Redo of point and staff edits: each step stores the state before it; stepping saves the current state
// (same parts) on the other stack. A new edit clears Redo.
function ptSnap(o: any) {
  const r: any = { pts: points(), sel: selPoint };
  if ('sys' in o) r.sys = piece.score!.systems || null;
  if ('cut' in o) r.cut = piece.score!.cut || null;
  if ('mg' in o) r.mg = [piece.score!.crop || null, piece.score!.pageCrop || null];
  if ('fl' in o) r.fl = filesNow(piece.score!);
  if ('tb' in o) r.tb = [allBarTimes(), o.tb[0]];
  if ('an' in o) { const lv = viewsOf(piece).lv; r.links = lv?.score.links; r.an = piece.anchors; r.aa = piece.alt?.anchors; r.loose = piece.loose; }
  if ('ly' in o) r.ly = textSnap(o.ly.score?.text ?? null);
  return JSON.stringify(r);
}
function ptStep(from: any[], to: any[]) { const s = from.pop(); if (!s) return;
  const o = JSON.parse(s);   // o.ly: the text (the systems in o.sys have an ly of their own)
  if ('ly' in o && (o.ly?.now ?? null) !== (viewsOf(piece).lv?.score.text ?? null)) { updatePointCtx(); return toast(tx('The text was changed since, so this step can’t be taken back.'), 4000); } if (audio.paused) lastUserScroll = compUserScroll = Date.now();   // paused: neither view moves (to-do 76)
  to.push(ptSnap(o)); if (to.length > 100) to.shift(); piece.score!.points = o.pts; selPoint = o.sel; if ('sys' in o) { stSel = null; if (o.sys) piece.score!.systems = o.sys; else delete piece.score!.systems; renderStaves(); }
  // Bars changed by hand: their tapped times go back too, unless more were tapped since.
  if ('tb' in o && JSON.stringify(allBarTimes()) === JSON.stringify(o.tb[1])) { setAllBarTimes(o.tb[0]); navSoon(); }
  if ('fl' in o) putFiles(piece.score!, o.fl, o.cut || {});   // scans cleaned, or not any more (21c)
  if ('cut' in o) { for (const { n, d, a } of turnsTo(piece.score!, o.cut || {})) turnTimes(piece, n, d, a); if (o.cut) piece.score!.cut = o.cut; else delete piece.score!.cut; }
  if ('mg' in o) { const sc = piece.score!, [c, pc] = o.mg; if (c) sc.crop = c; else delete sc.crop; if (pc) sc.pageCrop = pc; else delete sc.pageCrop; }
  // A section started from a point: the text goes back too, with every track's times on its lines.
  if ('ly' in o) { if (o.ly.score) piece.alt = { ...piece.alt!, score: o.ly.score }; else delete piece.alt; piece.split = o.ly.split; storedSets().forEach((st, i) => { if (o.ly.sets[i]) st.lyrics = o.ly.sets[i]; else delete st.lyrics; }); }
  if ('an' in o) { const lv = viewsOf(piece).lv; if (lv) { if (o.links) lv.score.links = o.links; else delete lv.score.links; } piece.anchors = o.an; if (o.aa && piece.alt) piece.alt.anchors = o.aa; piece.loose = o.loose || []; forgetTimes(); vCache = null; compIdx = -2; } const byId = new Map(o.pts.map((q: any) => [q.id, q])); for (const a of [...piece.anchors, ...(piece.alt?.anchors || [])]) { const q: any = a.pid && byId.get(a.pid); if (q) { a.page = q.page; a.pt = q.pt.slice(); } } deriveLinked(); curIdx = -2; savePiece(); tick(); renderDots(); updatePointsHint(); setMode(mode, true); if ('ly' in o) textBesideChanged(); else if ('an' in o) redrawTextBeside(); }
$('#ptUndoBtn').onclick = () => ptStep(pointsUndo, pointsRedo);
$('#ptRedoBtn').onclick = () => ptStep(pointsRedo, pointsUndo);
$('#ptDelBtn').onclick = () => { if (selPoint == null || !points().length) return; editPoints((list: any) => { list.splice(selPoint, 1); selPoint = list.length ? Math.max(0, Math.min(selPoint! - 1, list.length - 1)) : null; }); };
// Dan (Dec 21): Edit points › "+ System starts" adds a point where the music starts on each detected system (after the
// clef and key, read from the page; else a little right of the left margin), at the middle of its sung staves (PDF-13):
// halfway between the top line of the first and the bottom line of the last; with nobody singing, of all its staves.
// Systems that already have a point near their start, and locked pages, are skipped. New points go in reading
// order (page, system, x) before the first point that comes after them, so links to later points are renumbered.
// One Undo step takes them all away. The view does not move.
$('#ptSysBtn').onclick = (e: UiEvent) => {
  const v = pageInView(); if (!v) return;
  if (!Object.values(piece?.score?.systems || {}).some(l => l.length)) return toast(tx('No systems found yet. Detect them first: Systems › Detect.'), 5000);
  // Always a menu, so one stray tap adds nothing (Dan). Every choice only fills in systems without a point at their start.
  const items = pageRanges(v, addSystemPoints, null, tx('All missing systems'));
  toolMenu(e.currentTarget as HTMLButtonElement, pageNums().length > 1 ? items : items.slice(-1), tx('Add a point at the start of each system that has none there. Locked pages are skipped.'));
};
async function addSystemPoints(every: any[]) {
  const sc = piece.score, btn = $('#ptSysBtn'), only = every.length === 1 ? every[0] : null;
  const withSys = every.filter((n: number) => pageSystems(sc, n).length);
  if (!withSys.length) return toast(only == null ? tx('No systems found yet. Detect them first: Systems › Detect.') : tx('No systems on page {n} yet. Detect them first: Systems › Detect.', { n: only + 1 }), 5000);
  const pages = withSys.filter((n: number) => !pageLocked(n)), locked = withSys.length - pages.length;
  if (!pages.length) return toast(only == null ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: only + 1 }));
  btn.disabled = true;
  try {
    const add: any[] = [], id = piece.id;
    for (const [i, n] of pages.entries()) {
      if (!await detectStep(i, pages, id)) return;
      const c = cropOf(sc, n), list = pageSystems(sc, n);
      let det = null; try { det = await systemsOf(n); } catch { /* no page image: estimate x */ }
      for (const sy of list) {
        const t = sysTop(sy), b = sysBot(sy);
        // The detected system at the same height gives where the music starts.
        const d = det?.systems.find((x: any[]) => Math.min(b, x[x.length - 1].b / det.H) - Math.max(t, x[0].t / det.H) > 0);
        let x = d?.[0].cx != null ? d[0].cx / det.W : c.l + (c.r - c.l) * 0.08;
        x = Math.round(Math.min(c.r - 0.01, Math.max(c.l, x)) * 1000) / 1000;
        if (points().some(q => q.page === n && systemAt(sc, n, q.pt[1], q.pt[0]) === sy && q.pt[0] < x + 0.08)) continue;
        const sung = sy.staves.filter(s => ownP(s)), st = sung.length ? sung : sy.staves, y = r3((staffLines(st[0], x)[0] + staffLines(st.at(-1)!, x)[1]) / 2);
        add.push({ id: 'q' + Math.random().toString(36).slice(2, 9), page: n, pt: [x, y] });
      }
    }
    if (piece?.id !== id) return void $('#toast').classList.remove('show');
    const skipped = locked ? ' ' + txn('{n} locked pages left as they were.', locked) : '';
    if (!add.length) return toast(tx('Every system already has a point at its start.') + skipped, 4000);
    // Reading order: page, then system (top to bottom), then x.
    const key = (q: any) => { const i = pageSystems(sc, q.page).indexOf(systemAt(sc, q.page, q.pt[1], q.pt[0])!); return [q.page, i < 0 ? q.pt[1] * 1000 : i, q.pt[0]]; };
    const before = (a: any, b: any) => { const A = key(a), B = key(b); for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] < B[i]; return false; };
    if (audio.paused) lastUserScroll = compUserScroll = Date.now();   // the views stay where they are
    const selId = points()[selPoint!]?.id;
    editPoints((list: any[]) => {
      for (const q of add) { const at = list.findIndex((o: any) => before(q, o)); list.splice(at < 0 ? list.length : at, 0, q); }
      const i = list.findIndex((o: any) => o.id === selId); selPoint = i >= 0 ? i : selPoint;
    });
    toast(txn('Added {n} points at the start of systems.', add.length) + skipped, 4000);
  } finally { btn.disabled = false; }
}
const seekEl = $('#seek');
// Touching the bar or the section buttons shows every button-to-mark line (when lines are on).
{ const dock = $('#dock'); let t = 0; const on = () => { clearTimeout(t); dock.classList.add('navtouch'); }, off = () => { clearTimeout(t); t = setTimeout(() => dock.classList.remove('navtouch'), 900); };
  for (const el of [seekEl, $('#navTabs')]) { el.addEventListener('pointerdown', on); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, off); }
  let st = 0; $('#navTabs').addEventListener('scroll', () => { cancelAnimationFrame(st); st = requestAnimationFrame(() => { navLines(); navMore(); }); }, { passive: true }); }
seekEl.addEventListener('input', () => { seeking = true; seekEl.style.setProperty('--p', seekEl.value / 1000); const d = (audio.duration || 0) * 1000; $('#tCur').textContent = fmtClock(seekEl.value / 1000 * d); });
seekEl.addEventListener('change', () => { const d = (audio.duration || 0) * 1000; seeking = false; seekKeepGoal(navSnap(seekEl.value / 1000 * d)); lastUserScroll = 0; });
const sp = $('#speedSel'); SPEEDS.forEach(v => sp.append(h('option', { value: v }, (v / 100) + '×'))); sp.value = speed;
sp.onchange = () => { speed = +sp.value; applySpeed(); };
function applySize() { document.documentElement.style.setProperty('--lyric-size', lyricRem.toFixed(3) + 'rem'); }
const isLyrics = () => piece?.score?.kind === 'lyrics';
let sizeSaveT: number | undefined;
function setLyricRem(r: any) { lyricRem = Math.max(0.9, Math.min(3.4, r)); applySize(); if (isLyrics()) wakeZoom(); else if (piece?.alt?.score) wakeCompZoom(); clearTimeout(sizeSaveT); sizeSaveT = setTimeout(() => ls.set('lyricRem', lyricRem), 300); }
const sizeUp = () => isLyrics() ? setLyricRem(lyricRem * 1.15) : setZoom(zoom * 1.25);
const sizeDown = () => isLyrics() ? setLyricRem(lyricRem / 1.15) : setZoom(zoom / 1.25);
let zoomT: number | undefined;
function setZoom(z: number, fx?: number | null | undefined, fy?: number | null | undefined) {
  z = Math.max(lineIn(main) ? 0.2 : 0.4, Math.min(4, Math.round(z * 100) / 100)); if (z === zoom) return;   // out far enough to see a whole system in continuous view
  const mr = main.getBoundingClientRect();
  // In continuous view the room around the systems keeps its size, and the singer's staff its height.
  const l = lineIn(main), px = l?.px || 0, py = l?.py || 0;
  const mx = fx != null ? fx - mr.left : mr.width / 2, my = fy != null ? fy - mr.top : l ? lineY(l) * l.ch : mr.height * 0.3;
  const cx = main.scrollLeft + mx - px, cy = main.scrollTop + my - py, r = z / zoom;
  const size = () => { zoom = z; scoreEl.style.setProperty('--zoom', zoom); };
  if (isRow(scoreEl)) { const shown = fy == null && (!rowTall(main) || rowStaff(main) != null); keepRowSpot(main, size, mr.left + mx, mr.top + my); flipLook(main); rowZoomed(main, shown); standHome(main); }
  else if (isFree(main)) { keepRowSpot(main, size, mr.left + mx, mr.top + my); standHome(main); }
  else { size(); main.scrollLeft = cx * r - mx + px; main.scrollTop = cy * r - my + py; noteLine(main); }
  lastUserScroll = Date.now(); dropView(main); regrip.add(main); handStarts(main, true); zoomedByHand(main); updateZoomLbl(); wakeZoom();
  if (piece) { if (!isLine(scoreEl) && !isRow(scoreEl)) piece.zoom = zoom; else { const v = piece.vstate ||= {}, k = isRow(scoreEl) ? rowKey(rowOf(scoreEl)) + orient() : vsKey(); v[k] = { x: 0, y: 0, ...v[k], z: zoom }; } saveVState(); }
  clearTimeout(zoomT); zoomT = setTimeout(() => { if (ptMenu) renderPtMenu(); if (isLine(scoreEl)) drawLineSoon(scoreEl); else if (pdfDoc) drawPdfPages(++renderToken); }, 350);
}
function updateZoomLbl() {
  const pill = $('#zoomPill'); pill.hidden = !piece?.score;
  $('#zoomLbl').textContent = isLyrics() ? tx('Aa') : Math.round(zoom * 100) + '%';
  $('#zoomLbl').setAttribute('aria-label', isLyrics() ? tx('Text size') : tx('Fit to width'));
  $('#zoomOut').setAttribute('aria-label', isLyrics() ? tx('Smaller text') : tx('Zoom out'));
  $('#zoomIn').setAttribute('aria-label', isLyrics() ? tx('Bigger text') : tx('Zoom in'));
}
$('#zoomIn').onclick = sizeUp; $('#zoomOut').onclick = sizeDown;
// The zoom control stays out of the way. In practice mode it shows only while you zoom (pinch, ctrl+wheel, its own
// buttons), so follow-mode scrolling or a tap on the music never brings it back. In edit mode a touch or click
// over the score shows it too (not scrolling or hovering). It fades after 2.5 s without use.
let zoomIdleT: number | undefined;
function wakeZoom() { const z = $('#zoomPill'); z.classList.remove('idle'); clearTimeout(zoomIdleT); zoomIdleT = setTimeout(() => z.classList.add('idle'), 2500); }
const wakeOnTouch = (fn: any) => (e: UiEvent) => { if (mode !== 'practice' && !(e.type === 'pointerdown' && e.pointerType === 'touch')) fn(); };
['pointerdown', 'touchstart'].forEach(ev => { main.addEventListener(ev, wakeOnTouch(() => { if (!textEdit()) wakeZoom(); }), { passive: true }); $('#zoomPill').addEventListener(ev, wakeZoom, { passive: true }); });
$('#zoomPill').addEventListener('click', wakeZoom); $('#zoomPill').classList.add('idle');
$('#zoomLbl').onclick = () => { if (isLyrics()) return; setZoom(1); standReset(main); if (isPages() && !isRow(scoreEl)) alignFit(scoreEl, main, viewFit(piece.score).l); };
// The second pane (score beside the lyrics) zooms on its own: pinch, ctrl+wheel or its own − % + control.
let compZoom = 1, compZoomT: number | undefined;
const compPages = () => !compMain.hidden && compEl.classList.contains('pages');
function setCompZoom(z: number, fx?: number | null | undefined, fy?: number | null | undefined) {
  z = Math.max(lineIn(compMain) ? 0.2 : 0.4, Math.min(4, Math.round(z * 100) / 100)); if (z === compZoom) return;
  const mr = compMain.getBoundingClientRect();
  const l = lineIn(compMain), px = l?.px || 0, py = l?.py || 0;
  const mx = fx != null ? fx - mr.left : mr.width / 2, my = fy != null ? fy - mr.top : l ? lineY(l) * l.ch : mr.height * 0.3;
  const cx = compMain.scrollLeft + mx - px, cy = compMain.scrollTop + my - py, r = z / compZoom;
  const size = () => { compZoom = z; compEl.style.setProperty('--zoom', compZoom); };
  if (isRow(compEl)) { const shown = fy == null && (!rowTall(compMain) || rowStaff(compMain) != null); keepRowSpot(compMain, size, mr.left + mx, mr.top + my); flipLook(compMain); rowZoomed(compMain, shown); standHome(compMain); }
  else if (isFree(compMain)) { keepRowSpot(compMain, size, mr.left + mx, mr.top + my); standHome(compMain); }
  else { size(); compMain.scrollLeft = cx * r - mx + px; compMain.scrollTop = cy * r - my + py; noteLine(compMain); }
  compUserScroll = Date.now(); dropView(compMain); regrip.add(compMain); handStarts(compMain, true); zoomedByHand(compMain); updateCompZoomLbl(); wakeCompZoom();
  if (piece) { if (isLine(compEl)) { const v = piece.vstate ||= {}; v.compLine = { ...v.compLine, z: compZoom }; } else if (isRow(compEl)) { const v = piece.vstate ||= {}, k = rowZoomKey(rowOf(compEl)); v[k] = { ...v[k], z: compZoom }; } else piece.compZoom = compZoom; savePiece(); }
  clearTimeout(compZoomT); compZoomT = setTimeout(() => { if (isLine(compEl)) drawLineSoon(compEl); else if (compPdf) drawCompPdf(++compToken); }, 350);
}
function updateCompZoomLbl() {
  const pill = $('#compZoomPill'); if (!pill) return;
  pill.hidden = !compPages(); $('#cZoomLbl').textContent = Math.round(compZoom * 100) + '%';
}
let cZoomIdleT: number | undefined;
function wakeCompZoom() { const z = $('#compZoomPill'); if (!z) return; updateCompZoomLbl(); z.classList.remove('idle'); clearTimeout(cZoomIdleT); cZoomIdleT = setTimeout(() => z.classList.add('idle'), 2500); }
['pointerdown', 'touchstart'].forEach(ev => { compMain.addEventListener(ev, wakeOnTouch(wakeCompZoom), { passive: true }); $('#compZoomPill').addEventListener(ev, wakeCompZoom, { passive: true }); });
$('#compZoomPill').addEventListener('click', wakeCompZoom); $('#compZoomPill').classList.add('idle');
$('#cZoomIn').onclick = () => setCompZoom(compZoom * 1.25);
$('#cZoomOut').onclick = () => setCompZoom(compZoom / 1.25);
$('#cZoomLbl').onclick = () => { setCompZoom(1); standReset(compMain); if (compPages() && !isRow(compEl)) alignFit(compEl, compMain, fitOf(piece.alt!.score).l); };
compMain.addEventListener('wheel', (e: UiEvent) => {
  if (!e.ctrlKey || !piece?.alt?.score) return;
  e.preventDefault(); const f = Math.exp(-e.deltaY * 0.01);
  if (compPages()) setCompZoom(compZoom * f, e.clientX, e.clientY); else setLyricRem(lyricRem * f);
}, { passive: false });
let pinch: any = null, pinchEnd = 0;
const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
// Pinch is caught on the whole score area, not per pane: with two panes the second finger often lands in the
// other pane or on the divider, and the browser would then zoom the whole page. The pane under the first finger zooms.
const scoreWrapEl = $('#scoreWrap');
scoreWrapEl.addEventListener('touchstart', (e: UiEvent) => {
  if (e.touches.length !== 2 || !piece?.score) return;
  const t0 = e.touches[0].target, comp = !compMain.hidden && compMain.contains(t0 instanceof Element ? t0 : (t0 as HTMLElement).parentElement);
  const pages = comp ? compPages() : !isLyrics();
  pinch = { d: dist(e.touches[0], e.touches[1]), x: (e.touches[0].clientX + e.touches[1].clientX) / 2, y: (e.touches[0].clientY + e.touches[1].clientY) / 2, comp, pages, z: pages ? (comp ? compZoom : zoom) : lyricRem };
}, { passive: true });
scoreWrapEl.addEventListener('touchmove', (e: UiEvent) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches, f = dist(a, b) / pinch.d, fx = (a.clientX + b.clientX) / 2, fy = (a.clientY + b.clientY) / 2;
  if (pinch.pages) { moveAlong(pinch.comp ? compMain : main, fx - pinch.x, fy - pinch.y); pinch.x = fx; pinch.y = fy; }
  if (!pinch.pages) setLyricRem(pinch.z * f); else if (pinch.comp) setCompZoom(pinch.z * f, fx, fy); else setZoom(pinch.z * f, fx, fy);
}, { passive: false });
scoreWrapEl.addEventListener('touchend', (e: UiEvent) => { if (pinch && e.touches.length < 2) { if (pinch.pages) pinchDone(pinch.comp ? compMain : main); pinch = null; pinchEnd = Date.now(); } });
scoreWrapEl.addEventListener('touchcancel', () => { pinch = null; });
main.addEventListener('wheel', (e: UiEvent) => {
  if (!e.ctrlKey || !piece?.score) return;
  e.preventDefault(); const f = Math.exp(-e.deltaY * 0.01);
  if (isLyrics()) setLyricRem(lyricRem * f); else setZoom(zoom * f, e.clientX, e.clientY);
}, { passive: false });
// Desktop-style Chrome (Samsung DeX, laptops) turns a pinch into ctrl+wheel: over the divider or the pane edges it must
// not zoom the whole page either.
scoreWrapEl.addEventListener('wheel', (e: UiEvent) => { if (e.ctrlKey && piece?.score && !main.contains(e.target) && !compMain.contains(e.target)) e.preventDefault(); }, { passive: false });
// Same pinch from pointer events, for browsers that send no touch events (desktop mode). Only used when no touch events came.
let touchSeen = 0, ptrs = new Map(), ppinch: any = null;
['touchstart', 'touchmove'].forEach(ev => scoreWrapEl.addEventListener(ev, () => { touchSeen = Date.now(); }, { passive: true, capture: true }));
scoreWrapEl.addEventListener('pointerdown', (e: UiEvent) => {
  if (e.pointerType !== 'touch') return; ptrs.set(e.pointerId, e);
  if (ptrs.size === 2 && piece?.score) {
    const [a, b] = [...ptrs.values()], t0 = a.target, comp = !compMain.hidden && compMain.contains(t0);
    const pages = comp ? compPages() : !isLyrics();
    ppinch = { d: dist(a, b), comp, pages, z: pages ? (comp ? compZoom : zoom) : lyricRem };
  }
});
scoreWrapEl.addEventListener('pointermove', (e: UiEvent) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e);
  if (!ppinch || ptrs.size !== 2 || Date.now() - touchSeen < 800) return;
  const [a, b] = [...ptrs.values()], f = dist(a, b) / ppinch.d, fx = (a.clientX + b.clientX) / 2, fy = (a.clientY + b.clientY) / 2;
  if (!ppinch.pages) setLyricRem(ppinch.z * f); else if (ppinch.comp) setCompZoom(ppinch.z * f, fx, fy); else setZoom(ppinch.z * f, fx, fy);
});
['pointerup', 'pointercancel'].forEach(ev => scoreWrapEl.addEventListener(ev, (e: UiEvent) => { ptrs.delete(e.pointerId); if (ptrs.size < 2 && ppinch) { ppinch = null; pinchEnd = Date.now(); } }));
applySize();
let resizeT: number | undefined, lastW = 0; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => {
  if (piece && vsOrient && orient() !== vsOrient) { clearTimeout(vsT); restoreVState(); standAgain(compMain); } if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); }, 400); });
['touchmove', 'wheel', 'handmove'].forEach(ev => compMain.addEventListener(ev, () => { compUserScroll = Date.now(); dropView(compMain); regrip.add(compMain); handStarts(compMain); zoomedByHand(compMain); }, { passive: true }));
document.addEventListener('keydown', e => {
  if (!piece || !$('#sheet').hidden || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).isContentEditable) return;
  if (viewOn()) {   // also what page-turner pedals send
    const go = { ArrowLeft: () => viewStep(-1), ArrowRight: () => viewStep(1), ' ': () => viewStep(1), ArrowUp: () => viewSystem(-1), PageUp: () => viewSystem(-1), ArrowDown: () => viewSystem(1), PageDown: () => viewSystem(1) }[e.key];
    if (go && !(e.key === ' ' && (e.target as HTMLElement).closest?.('button'))) { e.preventDefault(); go(); }
    return;
  }
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (recording() && (e.key === 'Enter' || e.key === 'ArrowDown' || e.key.toLowerCase() === 'n') && (piece.score?.kind === 'lyrics' || points().length || recBars())) { e.preventDefault(); pressNext(); }
  else if (e.key === 'Escape' && barGoal) { e.preventDefault(); dropGoal(); }
  else if (mode === 'sync' && (e.key === 'Backspace' || e.key === 'ArrowUp')) { e.preventDefault(); undo(); }
  else if (e.key === 'ArrowLeft') skip(-5); else if (e.key === 'ArrowRight') skip(5);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (piece) savePiece(true); return; } if (viewOn()) viewAwake(true); playAwake(); redrawLost(); backInView(); });
setPlayIcons();

// First visit: ask for the singer's voice part once (optional). It picks the track or video on every piece.
// Version at the bottom of the library (for checking that a reload picked up the latest app).
const shortVersion = (v: string) => 'v' + v.split('-').pop();
function showVersion() {
  const el = $('#verInfo'); if (!el) return;
  const v = window.PP_VERSION || 'dev';
  // Short form beside the app title: the HHMM part of the stamp (UTC), e.g. v1949.
  const short = $('#verShort'); if (short) short.textContent = shortVersion(v);
  // Build time in the viewer's own time zone (the version id itself is UTC).
  const m = v.match(/^(\d{4})\.(\d\d)\.(\d\d)-(\d\d)(\d\d)$/);
  const at: any = window.PP_BUILT ? new Date(window.PP_BUILT) : m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])) : null;
  let when = '';
  if (at && !isNaN(at)) try { when = ' · ' + tx('updated {date}', { date: PPI.date(at) }); } catch { when = ' · ' + tx('updated {date}', { date: at.toISOString() }); }
  // The version opens the list of changes, written for singers.
  el.replaceChildren(h('a', { href: 'https://github.com/d-huynh/practicepro/blob/main/CHANGELOG.md', target: '_blank', rel: 'noopener', title: tx('What’s new') }, tx('PracticePro {v}{when}', { v, when })));
  navigator.serviceWorker?.getRegistration?.().then(r => { if (r?.waiting) el.append(' · ' + tx('update ready, close and reopen the app')); }).catch(() => {});
}
// Tap on the app title: ask the site for its current version.js (app files only, no songs) and reload into a newer one.
let checking = false;
async function checkUpdate() {
  if (checking) return;
  if (jobsBusy()) return toast(tx('Wait until the backup or restore is over.'));
  checking = true;
  toast(tx('Checking for updates…'), 10000);
  try {
    // ?fresh goes past the service worker, so an offline copy is never mistaken for the newest version.
    const r = await fetch('version.js?fresh=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const latest = r.ok && (await r.text()).match(/PP_VERSION\s*=\s*'([\d.]+-\d+)'/)?.[1];
    if (!latest) throw new Error('no version');
    // Stamps sort as text; an older answer is only a stale server copy.
    if (latest <= (window.PP_VERSION || '')) toast(tx('Up to date ({v})', { v: shortVersion(window.PP_VERSION || latest) }));
    else await applyUpdate();
  } catch { toast(tx('Could not check for updates. Are you online?')); }
  finally { checking = false; }
}
// Waits until the new service worker has stored the complete new version, then switches to it (PPUpdate in index.html).
async function applyUpdate() {
  toast(tx('Updating…'), 60000);
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (!reg || !window.PPUpdate) return location.reload();
  let ready = null;
  try {
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (w) await Promise.race([new Promise(res => setTimeout(res, 60000)), new Promise<void>(res => { const done = () => { if (w.state !== 'installing') res(); }; w.addEventListener('statechange', done); done(); })]);
    ready = reg.waiting;
  } catch (e: any) { console.warn(e); }
  if (ready) PPUpdate.apply(ready);
  else toast(tx('The new version is not ready yet. Try again in a few minutes.'), 5000);
}
$('#brandBtn').addEventListener('click', checkUpdate);
$('#manageBtn').addEventListener('click', manageSheet);
$('#backupBtn').addEventListener('click', () => backupSheet());
$('#licBtn').addEventListener('click', () => showSheet(() => tx('Open source licenses'), UI.Licenses));
// Library footer: when this browser has stored R2 keys, a button shows whether they are unlocked in this tab
// (sessionStorage pp.r2s, set by the Online storage page) and opens that page, which asks for the password if locked.
// Nothing is decrypted here.
function showKeyState() {
  const b = $('#keyBtn'); if (!b) return;
  const st = ls.get('r2', null);
  if (!st?.enc?.ct) { b.hidden = true; return; }
  let open = false; try { open = !!sessionStorage.getItem('pp.r2s'); } catch {}
  const name = st.name || st.bucket || 'R2';
  const icon = open ? 'M8 11V7a4 4 0 0 1 7.9-.9' : 'M8 11V7a4 4 0 0 1 8 0v4';
  b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="${icon}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  b.append(h('span', { text: name }));
  b.classList.toggle('open', open);
  const lbl = open ? tx('R2 keys “{name}” are unlocked in this tab. Open Online storage.', { name }) : tx('R2 keys “{name}” are locked. Open Online storage to unlock them.', { name });
  b.title = lbl; b.setAttribute('aria-label', lbl);
  b.hidden = false;
}
function voicePrompt() {
  if (ls.get('myPart', '') || ls.get('partAsked', false)) return;
  const box = $('.lib-inner'), c = UI.mount(UI.VoiceAsk, { target: box, anchor: box.firstChild || undefined, props: { gone: () => UI.unmount(c) } });
}

(async () => {
  voicePrompt(); showVersion(); showKeyState(); applyBarSkin();
  try {
    const keys = await idb.keys('pieces');
    window.PPBoot?.ok();   // index.html: the app runs, no recovery needed
    if (!keys.length && !ls.get('exampleMade', false)) ls.set('exampleV', 0);
    await updateExample(keys);
  } catch (e: any) { console.warn(e); }
  renderLibrary().catch(e => { console.warn(e); window.PPBoot?.fail(); });
  sweepOrphans().catch(e => console.warn(e));
  window.PPX?.start?.();
})();
// Internals shared with cloud.js (playlists and publishing).
window.PP = { UI, showSheet, sheetShows, updText, advancedUI, inspectSheet, mapJSON, staffBand, partOf, nameParts, trackParts, myParts, partScore, partName, partsName, sortParts, byVoice, PART_CODES, removePieces, sweepOrphans, trackLabel, allScoreIds, checkMissing: async () => { if (piece) { await checkMissing(); renderTracks(); } }, reloadIfStreaming: async (id: string) => { if (piece && activeTrack === id && audio.src && !audioURL) { piece.src = (await idb.get('pieces', piece.id))?.src || piece.src; await loadTrack(id); } }, $, h, ls, idb, toast, openSheet, closeSheet, buildBundle, importFile, openFiles, busy: jobsBusy, openPiece, goLibrary, renderLibrary, renderPieceList: renderLibrary, fmtSize, slug, pickFile, isOpen: () => !!piece, current: () => piece };
