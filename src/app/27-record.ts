/* ---------- Sync: stamping anchors ---------- */
// Everything Undo brings back: both views' timings, and the words with their breaks and links while the text is edited
// (then also the other tracks' times, which stand on its lines).
const timesSnap = () => { const sc = isLyrics() ? piece.score! : null; return JSON.stringify({ m: piece.anchors, a: piece.alt?.anchors || [], l: piece.loose || [], b: piece.bars || [], ...(sc && { s: { text: sc.text, breaks: sc.breaks || [], links: sc.links || null }, sets: storedSets().map(s => s.lyrics || null) }) }); };
/* One step of Undo (undoStack) or Redo: the state to go back to. s: a snapshot. at: where the caret was. lines: the typing went
   on from s up to these lines (readEditedLines); they are read again when the step is taken. typed: a step of typing. */
type UndoStep = { s: string; at?: { idx: number; off: number } | null; lines?: any[] | null; typed?: boolean };
let redoStack: UndoStep[] = [], redoOf: any = null, replaying = false;
const canRedo = () => redoOf === undoStack && redoStack.length > 0;   // undoStack starts anew with another song, view or track
function pushStep(u: UndoStep) { if (replaying) return; undoStack.push(u); redoStack = []; if (undoStack.length > 300) { undoStack.shift(); takeDepth = Math.max(0, takeDepth - 1); } syncUndoIco(); }
const pushUndoAll = () => pushStep({ s: timesSnap() });
const pushUndo = pushUndoAll;
function stamp(make: any) {
  if (!audio.src || !activeTrack) { toast(tx('Add a practice track first.')); return; }
  const t = Math.max(0, Math.round(nowMs() - offsetMs * (speed / 100)));
  const before = piece.anchors;
  pushUndo();
  let cleared = 0, late = 0;
  const lyr = isLyrics() && !!model, start = !takeActive;
  // Score points: a new take replaces the timings after this moment. Lyrics: it replaces this line and the lines below (text order).
  if (start) { takeDepth = undoStack.length - 1; if (!lyr) { const keep = before.filter(a => a.t < t || (a.parts || '') !== editFor); cleared = before.length - keep.length; piece.anchors = keep; } takeActive = true; }
  const a = make(t);
  if (a && lyr && a.line != null && lateSeg(segOf(a))) { toast(tx('This track has one verse. Later verses reuse its timings.')); piece.anchors = before; undoStack.pop(); if (start) takeActive = false; return; }
  if (!a) { piece.anchors = before; undoStack.pop(); if (start) takeActive = false; return; }
  piece.anchors = [...piece.anchors, a];
  if (lyr && a.line != null) {
    const pos = timingPos(), s = pos.get(a), was = piece.anchors.length;
    // At the start of a take: everything from this line down. During a take: later lines timed before this tap.
    piece.anchors = piece.anchors.filter(x => x === a || !(x.line != null && editsTiming(x) && (pos.get(x) ?? -1) >= s! && (start || x.t < a.t)));
    if (start) cleared = was - piece.anchors.length; else late = was - piece.anchors.length;
  }
  piece.anchors.sort((x, y) => x.t - y.t);
  if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
  deriveLinked();
  refreshGutter();
  if (late) toast(txn('Cleared {n} later lines timed before this one. Undo brings them back.', late), 4200);
  else if (cleared) toast(lyr ? txn('Recording from this line. {n} timings from here down were replaced. Undo brings them back.', cleared) : txn('Recording from {time}. {n} later timings were replaced. Undo brings them back.', cleared, { time: fmt(t) }), 4200);
  savePiece(); curIdx = -2; renderDots(); tick();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
}
const textState = () => JSON.stringify([piece.score?.text, piece.score?.breaks || [], piece.score?.links || [], ownOnly(piece.anchors).map(a => [a.t, a.line, a.ch, a.parts])]);
function undo() {
  if (rawStepBack(false)) return;
  commitLyricEdits();
  if (!undoStack.length) return toast(tx('Nothing to undo.'));
  if (redoOf !== undoStack) { redoStack = []; redoOf = undoStack; }
  const was = textState(), back: UndoStep = { s: timesSnap(), at: caretPlace() };
  // Typing that left everything as it was is no step of its own.
  let u: UndoStep; do { u = undoStack.pop(); takeStep(u); } while (u.typed && undoStack.length && textState() === was);
  redoStack.push(back); syncUndoIco();
}
function redo() {
  if (rawStepBack(true)) return;
  commitLyricEdits();
  if (!canRedo()) return toast(tx('Nothing to redo.'));
  undoStack.push({ s: timesSnap(), at: caretPlace() }); takeStep(redoStack.pop()!); syncUndoIco();
}
function takeStep(step: UndoStep) {
  const u = JSON.parse(step.s), inText = document.activeElement === scoreEl || (!!rawTa && document.activeElement === rawTa), y = main.scrollTop;
  const sc = piece.score, text = !!u.s && isLyrics() && (!!step.lines || JSON.stringify([sc!.text, sc!.breaks || [], sc!.links || null]) !== JSON.stringify([u.s.text, u.s.breaks, u.s.links]));
  piece.anchors = u.m; if (piece.alt) piece.alt.anchors = u.a; piece.loose = u.l; setBarTimes(piece, u.b); barRun = null; vCache = null; compIdx = -2; forgetTimes();
  if (text) {
    piece.score = { ...sc!, ...u.s }; if (!u.s.links) delete piece.score!.links; altMd = null; opCache = {}; model = lyricModel(piece.score!);
    const st = storedSets(); if (st.length === u.sets.length) st.forEach((x, i) => { if (u.sets[i]) x.lyrics = u.sets[i]; else delete x.lyrics; });
  }
  if (undoStack.length <= takeDepth) takeActive = false;
  if (rerec) { if (undoStack.length < rerec.depth) rerec = null; else if (rerec.hist.length > undoStack.length - rerec.depth) { const p = rerec.hist.pop(); rerec.seg = p.seg; rerec.last = p.last; } updateRerecUi(); }
  // Paused, the views stay where they are (Dan, to-do 76): undo doesn't scroll to the current line or point.
  if (audio.paused) lastUserScroll = compUserScroll = Date.now();
  deriveLinked();
  if (!text) { savePiece(); curIdx = -2; renderDots(); tick(); highlight(true); refreshGutter(); return; }
  rawTa = null; lyrDirty = false; typing = [];
  if (step.lines) { replaying = true; try { commitLyricEdits(step.lines); } finally { replaying = false; } }
  else { savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick(); navSoon(); }
  if (audio.paused) main.scrollTop = y;
  if (inText) caretBack(step.at);
}
// The first lyric line (not a [Verse 1] label or a [T+B] label line), or an empty first section like [Intro], starts
// at 0:00 when it has no time of its own. It never replaces a time on that line. Removing that 0:00 by hand keeps it
// off until the first line changes (piece.noAutoStart holds that line's words; an older `true` no longer counts).
// textEdit: after a text change, an [Intro] typed above a line that starts at 0:00 takes that 0:00 over.
// A line with a bar number ("[m.1]") is a line like any other here; other lines of marks only ("[mf]") are skipped.
// That automatic 0:00 carries auto: 1 and is left out of the raw text view; a time set by hand (typed, Now, Next) has no flag.
const barTimed = (k: number) => editBarTimes().has(k);
const isRowSeg = (sg: Seg, md: TextModel = model) => !sg.mark || (!!md.marks[sg.line] && [...md.lines[sg.line].matchAll(MARK_RE)].some(x => markOf(x[1])?.k === 'bar'));
const firstSeg = () => model?.segs.find(x => isRowSeg(x));
const firstKey = () => { const sg = firstSeg(); return sg ? (sg.empty ? '[' : '') + sg.text : ''; };
function autoFirstTime(textEdit?: boolean) {
  const sg = firstSeg();
  if (!isLyrics() || !sg || (typeof piece.noAutoStart === 'string' && piece.noAutoStart === firstKey())) return false;
  const i0 = sg.index, i1 = model.segs.find(x => x.index > i0 && isRowSeg(x))?.index;
  if (piece.anchors.some(a => a.line != null && segOf(a) === i0)) return false;
  if (barTimed(i0)) return false;   // it has a bar number, and the bar's time is known
  if (piece.anchors.some(a => a.line != null && a.line !== END_LINE && segOf(a) >= 0 && segOf(a) < i0)) return false;   // a timed bar line above it starts the piece
  const z = sg.empty && i1 != null ? piece.anchors.find(a => a.line != null && a.t === 0 && !a.parts && segOf(a) === i1) : null;
  // Pieces timed before empty sections could be timed: an untimed [Intro] above a 0:00 line stays as it is when opened.
  if (sg.empty && piece.anchors.some(a => a.line != null && a.t === 0) && !(textEdit && z)) return false;
  autoTidy(() => {
    piece.anchors = [{ t: 0, line: sg.line, ch: sg.ch, auto: 1 }, ...piece.anchors.filter(a => a !== z)].sort((a, b) => a.t - b.t);
    if (isLinked(piece)) deriveLinked('lyrics');
  });
  savePiece(); curIdx = -2; tick(); refreshGutter();
  return true;
}
// One-verse audio: Sync stops at the end of the first pass (first verse plus sections like the chorus that come before the next verse).
// One-verse tracks: timings typed or imported on later verses are dropped (those verses reuse the first verse's times).
function dropLateVerseTimings() {
  if (!isLyrics() || !model) return 0;
  const lim = onePassEnd(); if (lim >= model.segs.length) return 0;
  const keep = piece.anchors.filter(a => a.line == null || !lateSeg(segOf(a))), n = piece.anchors.length - keep.length;
  if (!n) return 0;
  piece.anchors = keep; deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
  toast(txn('This track has one verse, so {n} timings on later verses were left out. Later verses reuse the first verse’s times.', n), 5000);
  return n;
}
// One-verse track: lines after the first pass take no timings of their own. The end of the piece still does.
const lateSeg = (k: number) => k >= onePassEnd() && !isFin(model, k);
function onePassEnd() {
  if (!timingTracks().some(t => t.oneVerse) || !model?.lineSegs) return Infinity;   // the tracks that share this timing
  if (opCache.md === model) return opCache.v;
  opCache = { md: model, v: onePassCalc() }; return opCache.v;
}
let opCache: any = {};
function onePassCalc() {
  const blocks = verseInfo(model, []).blocks; if (blocks.length < 2) return Infinity;
  const stem = (b: any) => b.name ? secStem(b.name) : '';
  const labelled = blocks.some(b => b.name);
  const seen = new Set(); let end = -1;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (i > 0 && (b.virtual || (labelled ? stem(b) && seen.has(stem(b)) : b.lines.length === blocks[0].lines.length))) break;
    seen.add(stem(b));
    for (const l of b.lines) for (const sg of model.lineSegs[l]) end = Math.max(end, sg.index);
  }
  return end + 1;
}
// Timing for some parts (e.g. T+B or S+A+T): Next goes only to lines tagged with exactly those parts. All: every line.
const linePartsOf = (line: number) => { const x = model?.timeParts[line] || ''; return x === 'SATB' ? '' : x; };
function nextSegFor(cs: number) { const cpy: any = cs >= 0 && copyOfSeg(cs); if (cpy?.same && cpy.segs[0] === cs) cs = cpy.segs[cpy.segs.length - 1]; let n = cs + 1; const p = editFor;
  // Lines of marks only ("[mf]") are skipped unless they already have a time (set one from the gutter). A line with a bar
  // number ("[m.17]") is a line of the song, shown as a dash, and gets its time in turn (Dan, TIME-6).
  const markOff = (i: number) => !isRowSeg(model.segs[i]) && !piece.anchors.some(a => a.line === model.segs[i].line);
  while (n < model.segs.length && !model.segs[n].fin && ((p && linePartsOf(model.segs[n].line) !== p) || model.segs[n].with != null || markOff(n))) n++; if (n >= onePassEnd() && !isFin(model, n)) return cs >= 0 && cs < model.fin ? model.fin : model.segs.length; return n; }
function nextSeg() {
  commitLyricEdits();
  if (!model) return;
  if (rerec) return rerecNext();
  // Text: re-recording is the default. Next times the line after the one playing and replaces only that line's time
  // (for the part being edited); the lines below keep theirs. Later Nexts go on line by line until the player is moved.
  if (isLyrics()) {
    if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
    const i = findIdx(nowMs()), cs = i >= 0 ? segOf(piece.anchors[i]) : -1, n = nextSegFor(cs);
    if (n >= model.segs.length && editFor && !model.segs.some((sg) => !sg.fin && linePartsOf(sg.line) === editFor)) return toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200);
    if (n >= model.segs.length) return toast(onePassEnd() < model.segs.length ? tx('That was the last line of the verse. The other verses reuse these timings.') : tx('That was the last line.'));
    stretchFrom = null; takeActive = false;
    rerec = { seg: n, last: null, hist: [], depth: undoStack.length, auto: true };
    return rerecNext();
  }
  stamp((t: number) => {
    const i = findIdx(t), cs = i >= 0 ? segOf(piece.anchors[i]) : -1, n = nextSegFor(cs);
    if (n >= model.segs.length && editFor && !model.segs.some((sg) => !sg.fin && linePartsOf(sg.line) === editFor)) { toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200); return null; }
    if (n >= model.segs.length) { toast(onePassEnd() < model.segs.length ? tx('That was the last line of the verse. The other verses reuse these timings.') : tx('That was the last line.')); return null; }
    const lp = model.timeParts[model.segs[n].line] || '';
    return { t, line: model.segs[n].line, ch: model.segs[n].ch, parts: editFor && editFor !== lp ? editFor : undefined };
  });
}
/* ---------- Re-recording ---------- */
// Re-record from a chosen line: each Next replaces the time of the marked line (for the part being edited) and marks the
// line after it. Every other time stays as it is; the time just recorded gets its own mark, the focus stays on the next line.
function startRerec(seg: number) {
  commitLyricEdits();
  if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
  if (!model?.segs[seg]) return;
  if (!recOn) { recFor = editFor; setRec(true); }
  stretchFrom = null; takeActive = false;
  rerec = { seg, last: null, hist: [], depth: undoStack.length };
  // Start a little before this line (its own time, or the time of the closest timed line above it).
  let from = lineTiming(seg)?.t;
  if (from == null) for (let k = seg - 1; k >= 0 && from == null; k--) from = lineTiming(k)?.t;
  lastUserScroll = 0;
  playFrom(Math.max(0, (from ?? 0) - 2000));
  updateRerecUi(); refreshGutter(); highlight(true);
  toast(tx('Re-recording. Press Next as each marked line starts. The other times stay as they are.'), 4200);
}
function stopRerec(msg?: string) {
  if (!rerec) return;
  rerec = null; updateRerecUi(); refreshGutter(); curIdx = -2; tick(); highlight(true);
  if (msg) toast(msg);
}
function rerecNext() {
  if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
  const seg = rerec.seg, sg = model.segs[seg];
  if (!sg || lateSeg(seg)) return stopRerec(tx('That was the last line. Re-recording ended.'));
  const t = Math.max(0, Math.round(nowMs() - offsetMs * (speed / 100)));
  const lp = model.timeParts[sg.line] || '';
  const old = lineTimings(seg).find(x => editsTiming(x));
  pushUndo();
  rerec.hist.push({ seg, last: rerec.last });
  const a = { t, line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined };
  piece.anchors = [...piece.anchors.filter(x => x !== old), a].sort(byT);
  if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
  rerec.last = a;
  fillCopy(seg);
  const n = nextSegFor(seg);
  deriveLinked(); savePiece(); curIdx = -2; renderDots();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
  if (n >= model.segs.length) { rerec.seg = n; refreshGutter(); stopRerec(rerec.auto ? tx('That was the last line.') : tx('That was the last line. Re-recording ended. Undo brings back the old time.')); return; }
  rerec.seg = n;
  refreshGutter(); tick(); highlight(true);
  if (badTimes().has(a)) toast(tx('This time is out of order with the lines around it (shown red).'));
}
// The time just recorded (matched by value, since Undo restores copies of the timings).
function isJust(a: Anchor) { const l = rerec?.last; return !!l && a.t === l.t && a.line === l.line && a.ch === l.ch && (a.parts || '') === (l.parts || ''); }
function updateRerecUi() {
  const b = $('#rerecStop'); if (!b) return;
  b.hidden = !rerec || rerec.auto || mode !== 'sync';
  $('#nextBtn').classList.toggle('rerec', !!rerec && !rerec.auto && mode === 'sync');
}
function toggleBreak(line: number, ch: number) {
  const segs = model.lineSegs[line]; if (!segs?.length) return;
  if (ch <= segs[0].ch) return toast(tx('A segment already starts here, at the start of the line.'));
  const br = piece.score!.breaks || (piece.score!.breaks = []);
  const k = br.findIndex(([l, c]) => l === line && c === ch);
  if (k >= 0) br.splice(k, 1); else br.push([line, ch]);
  savePiece(); renderLyrics(); curIdx = -2; tick();
}
function seekToSeg(i: number) {
  i = timeSeg(model, i);
  // A line without a time of its own plays from the estimated time of its bar, as it lights up.
  const bt = lineBarTime(i, piece.anchors, model); if (bt != null) { lastUserScroll = 0; compUserScroll = 0; seekPlay(bt + 5); return; }
  const vc = verses(); let vChanged = false;
  if (vc && vc.vi.count > 1) {
    const b = vc.vi.blockOfLine.get(model.segs[i]?.line);
    const want = b?.base ? b.verse : b?.timed ? 0 : (piece.verse || 0);
    if (want !== (piece.verse || 0)) { piece.verse = want; vCache = null; savePiece(); renderTracks(); navSoon(); vChanged = true; }
    const m2 = verses(); if (m2.v > 0) i = timeSeg(model, m2.map.inv.get(i) ?? i);
  }
  const occ: any[] = []; piece.anchors.forEach((a, k) => { if (segOf(a) === i) occ.push(k); });
  if (noAudio() && mode === 'practice' && (!occ.length || audio.paused)) return setManual(i, occ.length ? piece.anchors[occ[0]].t + 5 : null);
  if (!occ.length && viewOn()) return setManual(i);
  if (!occ.length) return toast(tx('This line has no timing yet. Use Sync to add it.'));
  let k = occ[0];
  if (curIdx >= 0 && segOf(piece.anchors[curIdx]) === i) k = occ.find(x => x > curIdx) ?? occ[0];
  if (videoOnly()) { curIdx = k; highlight(true); setYtLink(piece.anchors[k].t, model.segs[i]?.text!); return; }
  lastUserScroll = 0; compUserScroll = 0; seekPlay(piece.anchors[k].t + 5); showScoreAt(piece.anchors[k].t + 5);
  if (vChanged) highlight(true);   // same audio time in another verse: move the highlight to that verse's line
}
// A tapped line that another part sings first (S+A start the verse, T+B come in later): the singer's own timing
// is still an earlier one, so the score would stay where it was. Scroll the score to the tapped spot anyway;
// the marker and following go on as usual once the singer's own timing comes.
function showScoreAt(t: number) {
  if (mode !== 'practice' || !piece) return;
  const views: any[] = [];
  if (isPages()) views.push([piece.anchors, scoreEl, main, piece.score, () => curIdx]);
  if (splitOn() && compPages()) views.push([compAnchors(), compEl, compMain, piece.alt!.score, () => compIdx]);
  if (views.length) requestAnimationFrame(() => {
    for (const [a, root, box, sc, own] of views) {
      let k = -1; for (let j = 0; j < a.length && a[j].t <= t; j++) if (a[j].page != null && a[j].pt) k = j;
      if (k < 0 || k <= own()) continue;   // the singer's own spot is this one already, or a later one
      const pg = pageAt(root, a[k].page, a[k].pt); if (!pg) continue;
      follow(pg, true, a[k].pt, box, phraseEnd(a, k, sc), curStaff(a[k], sc));
    }
  });
}

// Points mode: drag a numbered point to move it (keeps its number and timing).
let ptDrag: any = null, ptDragEnd = 0;
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const pn = e.target.closest<HTMLElement>('.pnum'); if (!ptOn() || !pn || e.button > 0) return;
  ptDrag = { el: pn, i: +(pn as HTMLElement).dataset.q!, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  try { pn.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  if (!ptDrag || e.pointerId !== ptDrag.id) return;
  if (!ptDrag.moved && Math.hypot(e.clientX - ptDrag.x, e.clientY - ptDrag.y) < 6) return;
  if (!ptDrag.moved) scoreEl.querySelector('.ptctx')?.remove();   // back when it is let go
  ptDrag.moved = true; ptDrag.el.classList.add('dragging'); e.preventDefault();
  const pg = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest<HTMLElement>('.page')).find(x => x && scoreEl.contains(x)); if (!pg) return;
  const r = pg.getBoundingClientRect();
  if (ptDrag.el.parentNode !== pg) pg.append(ptDrag.el);
  ptDrag.page = +(pg as HTMLElement).dataset.p!;
  ptDrag.pt = [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000];
  ptDrag.el.style.left = ptDrag.pt[0] * 100 + '%'; ptDrag.el.style.top = ptDrag.pt[1] * 100 + '%';
  showPtGhosts(pg, ptDrag.i, ptDrag.page, ptDrag.pt);
});
const ptDrop = (e: UiEvent) => {
  if (!ptDrag || e.pointerId !== ptDrag.id) return;
  const d = ptDrag; ptDrag = null; d.el.classList.remove('dragging');
  if (!d.moved) return;
  ptDragEnd = Date.now();
  if (!d.pt) { renderDots(); return; }
  const q = points()[d.i]; if (!q) return;
  editPoints((list: Point[]) => { if (list[d.i].lx && !lxHolds(list[d.i], d.page, d.pt)) delete list[d.i].lx; if (list[d.i].beat != null && !keepsBeat(list[d.i], d.page, d.pt)) delete list[d.i].beat; list[d.i].page = d.page; list[d.i].pt = d.pt; selPoint = d.i; });
  let n = 0; for (const a of piece.anchors) if (a.pid === q.id) { a.page = d.page; a.pt = d.pt.slice(); n++; }
  const alt = piece.alt?.anchors; if (alt) for (const a of alt) if (a.pid === q.id) { a.page = d.page; a.pt = d.pt.slice(); }
  if (n) savePiece();
  toast(tx('Moved point {n}.', { n: d.i + 1 }));
};
// Its lyrics position on a line of words: dragged sideways within the line's box; a tap offers the automatic place again.
let lxDrag: { el: HTMLElement; pg: HTMLElement; i: number; l: WordLine; sy: StaffSystem; c: Crop; from: number; x0: number; x: number; id: number; moved: boolean } | null = null;
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const hit = e.target.closest<HTMLElement>('.lxgrip'); if (!ptOn() || !hit || e.button > 0 || lxDrag) return;
  // The handles of verses close together overlap: the nearest one counts.
  const pg = hit.closest<HTMLElement>('.page')!, off = (b: HTMLElement) => { const r = b.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY); };
  const el = [...pg.querySelectorAll<HTMLElement>('.lxgrip')].sort((a, b) => off(a) - off(b))[0], i = +el.dataset.q!, q = points()[i]; if (!q) return;
  const sy = systemAt(piece.score, q.page, q.pt[1], q.pt[0]), l = sy && lyAll(sy)[+el.dataset.l!]?.l; if (!sy || !l) return;
  const from = parseFloat(el.style.left) / 100;
  lxDrag = { el, pg, i, l, sy, c: cropOf(piece.score, q.page), from, x0: e.clientX, x: from, id: e.pointerId, moved: false };
  e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = lxDrag; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
  d.moved = true; e.preventDefault(); d.el.classList.add('dragging'); main.classList.add('lxmoving');
  const [a, b] = lySpan(d.l, d.c), x = d.from + (e.clientX - d.x0) / d.pg.getBoundingClientRect().width;
  d.x = r3(Math.min(Math.max(b, d.from), Math.max(Math.min(a, d.from), x)));
  d.el.style.left = d.x * 100 + '%'; d.el.style.top = (lyMid(d.l) + lyRise(d.l, d.x)) * 100 + '%';
});
// x null = back to the automatic place.
function setLyricX(i: number, sy: StaffSystem, l: WordLine, c: Crop, x: number | null) {
  editPoints((list: Point[]) => {
    const q = list[i], rest = (q.lx || []).filter(e => lxLine(sy, c, e) !== l);
    if (x != null) rest.push([r3(lyMid(l)), x]);
    if (rest.length) q.lx = rest; else delete q.lx;
  });
}
const lxDrop = (e: UiEvent) => {
  const d = lxDrag; if (!d || e.pointerId !== d.id) return;
  lxDrag = null; ptDragEnd = Date.now(); d.el.classList.remove('dragging'); main.classList.remove('lxmoving');
  if (e.type === 'pointercancel' || pinch || ppinch) { if (d.moved) renderDots(); return; }
  if (d.moved) { if (d.x !== d.from) setLyricX(d.i, d.sy, d.l, d.c, d.x); return; }
  if (lxOf(points()[d.i], d.sy, d.l, d.c) == null) toast(tx('Drag left or right to move the lyrics position'));
  else toolMenu(d.el as HTMLButtonElement, [[tx('Automatic position'), () => setLyricX(d.i, d.sy, d.l, d.c, null)]], tx('You moved the lyrics position of this point by hand.'));
};
scoreEl.addEventListener('pointerup', lxDrop); scoreEl.addEventListener('pointercancel', lxDrop);
scoreEl.addEventListener('pointerup', ptDrop); scoreEl.addEventListener('pointercancel', ptDrop);
scoreEl.addEventListener('click', (e: UiEvent) => {
  if (Date.now() - pinchEnd < 450 || Date.now() - ptDragEnd < 400 || ptHeld) return;
  if (!piece?.score) return;
  if (piece.score.kind === 'lyrics') {
    const w = e.target.closest<HTMLElement>('.w'), sg = e.target.closest<HTMLElement>('.seg');
    if (mode === 'breaks' && w) toggleBreak(+(w as HTMLElement).dataset.line!, +(w as HTMLElement).dataset.ch!);
    else if (pracLook() && sg) seekToSeg(+(sg as HTMLElement).dataset.i!);
    return;
  }
  if (mode === 'crop' || staffOn() || e.target.closest<HTMLElement>('.staff')) return;
  const pg = e.target.closest<HTMLElement>('.page');
  if (recBars()) return pg ? tapRecBar(pg, e) : undefined;
  const pn = e.target.closest<HTMLElement>('.pnum');
  if (ptOn()) {
    if (pn) { const i = +(pn as HTMLElement).dataset.q!; if (selPoint === i && ptMenu) closePtMenu(); else openPtMenu(i); return; }
    if (!pg || e.target.closest<HTMLElement>('.stctx')) return;
    if (!ptAdd && ptMenu) return closePtMenu();
    if (!ptAdd) { toast(tx('To add points, tap Add.')); return; }
    const r = pg.getBoundingClientRect();
    const pt = [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000];
    const page = +(pg as HTMLElement).dataset.p!, at = pointSlot(points(), page, pt), n = at + 1;
    editPoints((list: any[]) => { list.splice(at, 0, { id: 'q' + Math.random().toString(36).slice(2, 9), page, pt }); selPoint = at; });
    const last = points().length;   // the points from n on moved up by one
    toast(tx('Added point {n}.', { n }) + (last === n ? '' : ' ' + (last === n + 1 ? tx('Point {a} is now {b}.', { a: n, b: last }) : tx('Points {a}–{b} are now {c}–{d}.', { a: n, b: last - 1, c: n + 1, d: last }))));
    return;
  }
  if (mode === 'sync' && points().length) {
    if (pn) { const i = +(pn as HTMLElement).dataset.q!, q = points()[i]; lastUserScroll = 0; selPoint = i; updatePointCtx();
      if (!audio.paused && recOn) stamp((t: number) => ({ t, page: q.page, pt: q.pt.slice(), pid: q.id, parts: editFor || undefined }));
      else { const a = piece.anchors.find(x => x.pid === q.id); if (a) { seekTo(a.t); highlight(true); } else toast(tx('Point {n} has no time yet. Tap ●, then play and press Next as the music reaches it.', { n: i + 1 })); } }
    else if (pg) toast(tx('To add or move points, tap Point.'));
    return;
  }
  if (mode === 'sync' && pg && (audio.paused || !recOn)) { toast(tx('To add points, tap Point.')); return; }
  if (mode === 'sync' && pg) {
    const r = pg.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    lastUserScroll = 0;
    stamp((t: number) => ({ t, page: +(pg as HTMLElement).dataset.p!, pt: [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000] }));
    return;
  }
  if (tapToBar(pg, e)) return;
  const dot = e.target.closest<HTMLElement>('.dot') || (mode === 'practice' && pg ? nearDot(pg, e, piece.score) : null);
  if (dot) { const k = +(dot as HTMLElement).dataset.a!; if (videoOnly()) { curIdx = k; highlight(true); setYtLink(piece.anchors[k].t, tx('Page {page}', { page: piece.anchors[k].page! + 1 })); return; } lastUserScroll = 0; compUserScroll = 0; seekPlay(piece.anchors[k].t + 5); }
});

/* ---------- Loop ---------- */
function loopClick() {
  if (!audio.src) return;
  const t = nowMs(), i = findIdx(t), a = piece.anchors;
  if (loopA == null) { loopA = i >= 0 ? a[i].t : t; toast(tx('Loop start set at {time}. Tap Loop again at the end of the passage.', { time: fmt(loopA, 1) })); }
  else if (loopB == null) {
    let b = a[i + 1] && a[i + 1].t > loopA + 500 ? a[i + 1].t : t;
    if (b <= loopA + 500) { toast(tx('The end must come after the start.')); return; }
    loopB = b; seekTo(loopA); if (audio.paused) audio.play().catch(() => {});
  } else { loopA = loopB = null; toast(tx('Loop off.')); }
  updateLoopBtn();
}
function updateLoopBtn() { audio.setLoop(loopA, loopB); const b = $('#loopBtn'); b.classList.toggle('on', loopA != null); if (loopA == null) { b.innerHTML = ICON_LOOP; b.setAttribute('aria-label', tx('Loop a passage')); } else { b.textContent = loopB == null ? 'A…' : `${fmt(loopA)}–${fmt(loopB)}`; b.setAttribute('aria-label', loopB == null ? tx('Set loop end') : tx('Stop looping')); } }

/* ---------- Timings list (fine-tune) ---------- */
function anchorLabel(a: Anchor) {
  if (a.page != null) return tx('Page {page}, {x}% across, {y}% down', { page: a.page + 1, x: Math.round(a.pt![0] * 100), y: Math.round(a.pt![1] * 100) });
  const s = model?.segs[segOf(a)]; return s ? s.text : tx('Line {n}', { n: a.line! + 1 });
}

