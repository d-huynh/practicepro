/* ---------- The text editor's toolbar: Split and Join (in its second row, 19d), Fill from PDF, text size, preview, codes, Undo and Redo (Dan 2026-12-30) ---------- */
/* Steps of typing for Undo (undo() in 27-record.ts). The text is only read into the song when the caret leaves the line, so
   until then the states in between are kept here, about one per word; then they become steps of Undo. */
let typing: { lines: any[] | null; at: { idx: number; off: number } | null }[] = [], typKind = '', typAt = 0, typWord = false;
const caretPlace = () => {
  if (rawTa?.isConnected) return { idx: 0, off: rawTa.selectionStart };
  const c = scoreEl.isContentEditable ? caretSpot() : null; return c && c.idx >= 0 ? { idx: c.idx, off: c.off } : null;
};
function caretBack(at: UndoStep['at']) {
  if (rawTa?.isConnected) { rawTa.focus({ preventScroll: true }); if (at) rawTa.setSelectionRange(at.off, at.off); return; }
  if (!scoreEl.isContentEditable) return;
  scoreEl.focus({ preventScroll: true }); if (!at) return;
  placeCaret(Math.min(at.idx, edLines().length - 1), at.off); const c = caretSpot(); edCaretEl = c?.el || null;
  const r = (c?.el as HTMLElement)?.getBoundingClientRect(), m = main.getBoundingClientRect(); if (r && (r.top < m.top || r.bottom > m.bottom)) main.scrollTop += r.top - m.top - m.height * 0.35;
}
// Does this change start a new step? Deleting, and typing one word, go together until a pause.
function newStep(kind: string, data = '') {
  const now = Date.now(), same = kind !== 'new' && kind === typKind && now - typAt < 1500 && !(kind === 'ins' && typWord && /^\S/.test(data));
  typKind = kind; typAt = now; typWord = kind === 'ins' && /\s$/.test(data); return !same;
}
const kindOf = (e: UiEvent) => e.inputType?.startsWith('delete') ? 'del' : /^insert(?:Composition)?Text$/.test(e.inputType) ? 'ins' : 'new';
// Called before the text changes.
function typeStep(kind: string, data?: string) {
  if (!scoreEl.isContentEditable || replaying) return;
  if (!lyrDirty) typing = [];
  if (!newStep(kind, data) && typing.length) return;
  const lines = lyrDirty ? readEditedLines() : null, last = typing[typing.length - 1], key = (l: any[] | null) => l && l.map(x => x.raw).join('\n');
  if (last && key(last.lines) === key(lines)) return;
  typing.push({ lines, at: caretPlace() });
}
// The typing that is being read into the song becomes steps of Undo. Called before the song changes.
function pushTyping() {
  if (replaying) return;
  const s = timesSnap(), steps = typing; typing = []; if (!steps.length || steps[0].lines) steps.unshift({ lines: null, at: steps[0]?.at || null });
  for (const x of steps) pushStep({ s, lines: x.lines, at: x.at, typed: true });
}
// The view with the codes is a plain text box: its steps are kept until it is read.
let rawSteps: { v: string; a: number; b: number }[] = [], rawRedo: typeof rawSteps = [];
const rawNow = () => ({ v: rawTa.value as string, a: rawTa.selectionStart as number, b: rawTa.selectionEnd as number });
function rawStep(kind: string, data?: string) { const go = newStep(kind, data); rawRedo = []; if (go || !rawSteps.length) rawSteps.push(rawNow()); }
function rawStepBack(redo: boolean) {
  const from = redo ? rawRedo : rawSteps; if (!rawTa?.isConnected || !from.length) return false;
  (redo ? rawSteps : rawRedo).push(rawNow()); const x = from.pop()!; typKind = '';
  rawTa.value = x.v; rawTa.setSelectionRange(x.a, x.b); rawTa.dispatchEvent(new Event('input')); syncTextUndo(); return true;
}
document.addEventListener('beforeinput', (e: UiEvent) => {
  const raw = !!rawTa && e.target === rawTa; if (!raw && !(scoreEl.isContentEditable && scoreEl.contains(e.target))) return;
  // From the browser's own menu, or shaking an iPhone. Its own history knows nothing of the lines as they are redrawn.
  if (/^history/.test(e.inputType)) { e.preventDefault(); e.stopImmediatePropagation(); if (e.inputType === 'historyUndo') undo(); else redo(); return; }
  if (raw) rawStep(kindOf(e), e.data || ''); else typeStep(kindOf(e), e.data || '');
}, true);
document.addEventListener('input', (e: UiEvent) => { if (e.target === rawTa || scoreEl.contains(e.target)) syncTextUndo(); });
function syncTextUndo() {
  if (!textEdit()) return;
  const raw = !!rawTa?.isConnected; $('#txUndoBtn').disabled = prevText() || !(undoStack.length || lyrDirty || raw && rawSteps.length); $('#txRedoBtn').disabled = prevText() || !(raw && rawRedo.length || canRedo());
}
// Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z (Mac: Cmd): the Undo and Redo of what is being edited.
document.addEventListener('keydown', (e: UiEvent) => {
  const k = e.key?.toLowerCase(); if (!(e.ctrlKey || e.metaKey) || e.altKey || !(k === 'z' || (k === 'y' && !e.shiftKey)) || e.defaultPrevented) return;
  if (!piece || mode === 'practice' || $('#pieceView').hidden || !$('#sheet').hidden || prevText()) return;
  const t = e.target; if (t !== rawTa && t !== scoreEl && (/^(?:textarea|select)$/i.test(t.tagName || '') || (/^input$/i.test(t.tagName || '') && t.type !== 'range'))) return;
  e.preventDefault(); const back = k === 'z' && !e.shiftKey;
  const b = $(mode === 'crop' ? (back ? '#crUndoBtn' : '#crRedoBtn') : (back ? '#ptUndoBtn' : '#ptRedoBtn'));
  if (!textEdit() && b.offsetParent) { if (!b.disabled) b.click(); return; }
  if (canRec()) { closeBracketPop(); if (back) undo(); else redo(); }
});

/* Join: the next line of the same voice goes to the end of this one, also with lines of other voices in between. It stays within
   the section. The line that is added loses its own time, voice tag and "@N"; what is inside it stays, with its times. */
const voiceKey = (md: TextModel, li: number) => (md.lineParts[li] || '') + '|' + (md.voiceLbl[li] || '');
const wordLine = (md: TextModel, li: number) => !!md.lineSegs[li]?.length && !md.labels[li] && !md.marks[li] && md.partLbl[li] == null;
function joinTarget(md: TextModel, li: number) {
  for (let j = li + 1; j < md.realCount && !md.labels[j]; j++) {
    if (!wordLine(md, j) || voiceKey(md, j) !== voiceKey(md, li)) continue;
    if (j === li + 1) return j;
    return joinEnd(md.lines[li]) != null || md.joinPrev[j] ? -1 : j;   // half of a line that goes on over a soft break
  }
  return -1;
}
// The words of a line without the codes, voice tag and "[+]" it starts with; rest: from its first "|" on.
function joinWords(raw: string) {
  const cut = raw.indexOf('|'), head = cut < 0 ? raw : raw.slice(0, cut); let s: string = parseLyricLines([head]).text;
  const v = leadVoice(s), m = v ? null : s.match(PART_PREFIX);
  if (v) s = s.slice(0, v.i) + s.slice(v.end); else if (m && voiceInfo(m[2], true)) s = s.slice(m[0].length);
  if (leadWith(s)) s = s.replace(MARK_RE, (a, x: any) => markOf(x)?.k === 'with' ? '' : a);
  return { words: s.trim(), rest: cut < 0 ? '' : raw.slice(cut).trimEnd(), at: head.length };
}
const joinRaw = (a: string, b: { words: string; rest: string }) => a.replace(/\s*\|?\s*$/, '') + ' ' + b.words + (b.rest ? ' ' + b.rest : '');
// Rows lj … (with the ones that go on from it) join row li. T: rows of text, or lines as readEditedLines gives them.
function joinRowsOf<T>(rows: T[], md: TextModel, li: number, lj: number, joined: T) {
  let n = lj + 1; while (md.joinPrev[n]) n++;
  return [...rows.slice(0, li), joined, ...rows.slice(lj + 1, n), ...rows.slice(li + 1, lj), ...rows.slice(n)];
}
const noJoin = () => toast(tx('There is no later line of the same voice in this section.'));
const noCaret = () => toast(tx('Tap into a line of words first.'));
function joinLine() {
  if (rawTa?.isConnected) return joinRawLine();
  if (!lyricEditable()) return;
  // The line stays the same one when the text is read first.
  let c = caretSpot(); if (!c && getSelection()!.rangeCount && scoreEl.contains(getSelection()!.anchorNode)) { getSelection()!.collapseToStart(); c = caretSpot(); }
  if (!c) return noCaret();
  const { idx, off } = c; closeBracketPop(); if (commitLyricEdits()) placeCaret(idx, off);
  const row = edLines()[idx] as HTMLElement, i = row?.querySelector<HTMLElement>('.seg[data-i]')?.dataset.i, li = i == null ? -1 : model.segs[+i].line;
  if (li < 0 || !wordLine(model, li)) return noCaret();
  const lj = joinTarget(model, li), L = readEditedLines(); if (lj < 0 || !L[lj]) return noJoin();
  const b = joinWords(L[lj].raw), raw = joinRaw(L[li].raw, b), end = edText(row).trimEnd().length, d = raw.length - b.rest.length - b.at;
  const timed = ownOnly(piece.anchors).some(a => a.line === lj && a.ch === model.lineSegs[lj][0].ch);
  typing = [{ lines: null, at: { idx, off } }];
  commitLyricEdits(joinRowsOf(L, model, li, lj, { ...L[li], raw, marks: [...L[li].marks, ...L[lj].marks.filter((m: any) => b.rest && m.pos >= b.at).map((m: any) => ({ ...m, pos: m.pos + d }))] }));
  scoreEl.focus({ preventScroll: true }); placeCaret(idx, end); edCaretEl = caretSpot()?.el || null;
  if (timed) toast(tx('Joined. The second line’s own time is gone; Undo brings it back.'), 4200);
}
function joinRawLine() {
  const v: string = rawTa.value, rows = v.split('\n'), li = v.slice(0, rawTa.selectionStart).split('\n').length - 1, n = splitTimings(v).text.split('\n').length;
  if (li >= n) return noCaret();
  const text = rows.slice(0, n).map(r => { if (rawCopyRow(r) || /^\s*\(end\)|\(end\)\s*$/.test(r)) return ''; const t = parseLyricLines([r]).text; return t.trim() === '—' ? '' : t; });
  const md = lyricModel({ text: text.join('\n'), breaks: [] }); if (!wordLine(md, li)) return noCaret();
  const lj = joinTarget(md, li); if (lj < 0) return noJoin();
  const at = rows.slice(0, li).join('\n').length + (li ? 1 : 0) + rows[li].replace(/\s*\|?\s*$/, '').length;
  rawStep('new'); rawTa.value = joinRowsOf(rows, md, li, lj, joinRaw(rows[li], joinWords(rows[lj]))).join('\n');
  rawTa.focus({ preventScroll: true }); rawTa.setSelectionRange(at, at); rawTa.dispatchEvent(new Event('input')); syncTextUndo();
}
document.addEventListener('keydown', (e: UiEvent) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key?.toLowerCase() !== 'j' || e.isComposing) return;
  if (!lyricEditable() || !(e.target === rawTa || scoreEl.contains(e.target))) return;
  e.preventDefault(); joinLine();
});
/* The buttons. A tap on the bar keeps the caret and the phone's keyboard. */
for (const t of ['pointerdown', 'mousedown']) for (const bar of ['#txBar', '#txCtx']) $(bar).addEventListener(t, (e: UiEvent) => { if (e.target.closest('button')) e.preventDefault(); });
$('#txSplitBtn').onclick = () => {
  if (rawTa?.isConnected) { if (document.activeElement !== rawTa) return noCaret(); return splitRaw(); }
  if (!caretSpot()) return noCaret();
  closeBracketPop(); splitLine(); syncTextUndo();
};
$('#txJoinBtn').onclick = joinLine;
$('#txUndoBtn').onclick = undo; $('#txRedoBtn').onclick = redo;
$('#txSizeBtn').onclick = () => { if ($('#zoomPill').classList.contains('idle')) wakeZoom(); else $('#zoomPill').classList.add('idle'); };
for (const id of ['#txBar', '#txCtx']) new ResizeObserver(() => { const b = $(id); if (b.offsetWidth) { b.classList.toggle('narrow', b.offsetWidth < (id === '#txCtx' ? 700 : 620)); b.classList.toggle('phone', b.offsetWidth < 440); } }).observe($(id));
