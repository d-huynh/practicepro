/* ---------- "## Timings": every timestamp of the song, one per row ----------
   0:05     point 1  Ave, ave verum corpus
   T+B=0:12 point 2  natum de Maria virgine
   0:20     point 4
   -        point 5  (no time)
   0:33     (not linked)
   In both text views, for songs with score points or unlinked times. Only rows that were changed, added or removed count;
   the words of a row name its line (the second line with the same words has " (2)"). */
const T_HEAD = '## Timings', T_HEAD_USED = () => timingsList().length > 0;
const splitTimings = (v: string) => { const m = /^##[ \t]*timings[ \t]*$/im.exec(v); return m ? { text: v.slice(0, m.index).replace(/\s+$/, ''), rows: v.slice(m.index + m[0].length).split('\n').map((x: string) => x.trim().replace(/\s+/g, ' ')).filter(Boolean) } : { text: v, rows: null }; };
const cut40 = (x: string | undefined) => { x = x!.replace(/\s+/g, ' ').trim(); return x.length > 40 ? x.slice(0, 39).trimEnd() + '…' : x; };
function segLabels(md: TextModel) {
  const seen = new Map();
  return (md?.segs || []).map((sg: Seg) => { const b = sg.fin ? '(end)' : sg.mark ? sg.text!.trim() : sg.empty ? '[' + sg.text + ']' : cut40(sg.text), n = (seen.get(b) || 0) + 1; seen.set(b, n); return n > 1 ? `${b} (${n})` : b; });
}
function timingsList() {
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  if (!pts.length && !piece.loose?.length) return [];
  const names = segLabels(lmd!);
  const out = rows.map(r => {
    const P = (r.la || r.pa)?.parts || '', code = (P ? P.split('').join('+') + '=' : '') + fmtTs(r.t), k = r.la ? segOf(r.la, lmd!) : -1;
    const pt = r.pa?.pid ? pts.findIndex(q => q.id === r.pa.pid) + 1 : 0, was = loosePt(r.lo, pts), cf = r.la && !r.pa ? lineConflicts(r.la).find(c => !c.lo) : null;
    const place = pt ? 'point ' + pt : r.pa ? 'page ' + (r.pa.page! + 1) : '', words = k >= 0 ? names[k] : r.lo ? (was ? `(not linked, was point ${was})` : '(not linked)') : '';
    const cells = [code.padEnd(8), place && (words ? place.padEnd(9) : place), words + (cf ? `  (point ${cf.n} is at ${fmtTs(cf.t)})` : '')].filter(Boolean);
    return { r, pt, text: cells.join(' '), target: place + '|' + (k >= 0 ? names[k] : r.lo ? 'loose' + r.t : ''), parts: P };
  });
  // Points without a time, each after the point before it ("-" stands where the time goes).
  const timed = new Set(rows.map(r => r.pa?.pid).filter(Boolean)), mp = lv && pts.length ? linkMaps(sv!, lv.score, lmd!) : null;
  pts.forEach((q, i) => {
    if (timed.has(q.id)) return;
    const k = mp ? mp.ptSegs[i].find(x => mp.jumps.has(x)) : null; let at = 0;
    if (i) out.forEach((x, n) => { if (x.pt === i) at = n + 1; });
    out.splice(at, 0, { text: '-'.padEnd(8) + ' ' + ('point ' + (i + 1)).padEnd(9) + ' ' + (k != null ? names[k] + ' ' : '') + '(no time)', pt: i + 1, untimed: true } as any);
  });
  return out;
}
const timingsText = () => timingsList().map(x => x.text).join('\n');
// Applies the changed rows. A row with the same point and words and another time moves that timestamp; a row that is gone
// removes it; a new row adds one (a point, a line, both, or neither). Returns true when something changed.
function applyTimings(rows: any) {
  if (!rows) return false;
  const left: any = timingsList().map(x => ({ ...x, key: x.text.replace(/\s+/g, ' ').trim() })), add = [], bad = [];
  const { lv, sv, lmd } = tpRows(), pts = sv?.score.points || [], names = segLabels(lmd!);
  const RE = new RegExp(String.raw`^(?:([SATB](?:\+?[SATB]){0,3})=)?` + TS + String.raw`(?=\s|$)\s*(?:point\s+(\d+)(?=\s|$))?\s*(page\s+\d+)?\s*(.*)$`, 'i');
  for (const row of rows) {
    const i = left.findIndex((x: any) => x.key === row); if (i >= 0) { left.splice(i, 1); continue; }
    const u = row.match(/^[-–—]\s+point\s+(\d+)(?=\s|$)/i); if (u && pts[u[1] - 1]) continue;   // a point without a time (its time, if it had one, goes)
    const m = row.match(RE); if (!m || (m[3] && !pts[m[3] - 1])) { bad.push(row); continue; }
    const words = m[5].replace(/\s*\((?:no text|no time|not linked|point)[^)]*\)\s*$/i, '').trim(), k = words ? timeSeg(lmd!, names.indexOf(words)) : -1;
    if (words && k < 0) { bad.push(row); continue; }
    add.push({ t: Math.round(tsToMs(m[2])), parts: m[1] ? normParts(m[1]) : '', pt: m[3] ? +m[3] : 0, k, page: m[4] || '', target: (m[3] ? 'point ' + +m[3] : (m[4] || '').toLowerCase()) + '|' + (words || '') });
  }
  for (let i = left.length - 1; i >= 0; i--) if (left[i].untimed) left.splice(i, 1);   // nothing to take away there
  // A row that can't be read changes nothing: while there is one, no row is taken as removed.
  if (bad.length) toast(txn('{n} rows under “Timings” could not be read: {row}', bad.length, { row: bad[0] }), 6000);
  if (!add.length && (!left.length || bad.length)) return false;
  pushUndo(); takeActive = false;
  const lA = lv ? [...ownOnly(viewAnchors(piece, lv))] : null, sA = sv ? ownOnly(viewAnchors(piece, sv)) : null; piece.loose = piece.loose || [];
  const gone = [], jobs = [];
  for (const n of add) {
    const i = left.findIndex((x: any) => x.target === n.target && x.parts === n.parts), o = i >= 0 ? left.splice(i, 1)[0].r : null;
    if (o) for (const a of [o.la, o.pa]) { if (a) { a.t = n.t; delete a.auto; } } else jobs.push(n);
  }
  if (!bad.length) gone.push(...left);
  for (const { r } of gone) { for (const [l, a] of [[lA, r.la], [sA, r.pa], [piece.loose, r.lo]]) { const i = a && l ? l.indexOf(a) : -1; if (i >= 0) l!.splice(i, 1); } }
  const links = new Map((lv?.score.links || []).map(l => [l.line + ':' + l.ch, l])); let linked = false;
  const mp = lv && pts.length ? linkMaps(sv!, lv.score, lmd!) : null;
  for (const n of jobs) {
    const old = gone.find(g => fmtTs(g.r.t) === fmtTs(n.t)), t = old ? old.r.t : n.t, q = pts[n.pt - 1], sg = n.k >= 0 ? lmd!.segs[n.k] : null;   // a row that only changed its link keeps the exact time
    if (sg) { const tag = lmd!.timeParts[sg.line] || ''; const ps = n.parts && n.parts !== tag ? n.parts : '';
      if (!lA!.some(a => a.line === sg.line && a.ch === sg.ch && a.t === t && (a.parts || '') === ps)) lA!.push({ t, line: sg.line, ch: sg.ch, ...(ps ? { parts: ps } : {}) }); }
    if (q) sA!.push({ t, page: q.page, pt: q.pt.slice(), pid: q.id, ...(n.parts || (sg && lmd!.timeParts[sg.line]) ? { parts: n.parts || lmd!.timeParts[sg!.line] } : {}) });
    if (sg && q && !sg.fin && (mp!.segPt[n.k] !== n.pt - 1 || weakSeg(lmd!, mp!, n.k))) { links.set(sg.line + ':' + sg.ch, { point: n.pt, line: sg.line, ch: sg.ch }); linked = true; }
    if (!sg && !q) piece.loose.push({ t });
  }
  if (lA) setViewAnchors(piece, lv!, lA.sort(byT)); if (sA) setViewAnchors(piece, sv!, sA.sort(byT)); piece.loose.sort(byT);
  if (linked) { lv!.score.links = [...links.values()]; piece.linked = true; }
  deriveLinked('lyrics'); vCache = null; altMd = null; savePiece(); curIdx = -2; compIdx = -2; tick(); renderDots(); renderComp();
  return true;
}
// A row of a copied line: only codes and "=".
const rawCopyRow = (row: any) => { if (!row.includes('=')) return null; const r = parseLyricLines([row]); return /^=(?: =)*$/.test(r.text.trim()) ? r : null; };
const rawSplit = (rows: any[]) => { const text: HTMLElement[] = [], eq: any[] = []; rows.forEach((row: HTMLElement) => { const r = rawCopyRow(row); if (r && text.length) eq[text.length - 1] = [...(eq[text.length - 1] || []), r]; else if (!r) text.push(row); }); return { text, eq }; };
// Copied lines' times and links sit on the model's extra lines; text edits move them by section label and position.
function moveVirt(a: Anchor, om: TextModel, nm: TextModel, lm: any[]) {
  const k = om.repOf?.get(a.line!); if (!k) return null;
  const ns = lm[k.sec]; if (ns == null || ns < 0) return null;
  const pos = om.repSec.get(k.sec)!.lines.indexOf(a.line!), vl = nm.repSec?.get(ns)?.lines[pos]; if (vl == null) return null;
  const j = Math.max(0, (om.lineSegs[a.line!] || []).findIndex((sg: Seg) => sg.ch === a.ch)), segs = nm.lineSegs[vl] || [], sg = segs[Math.min(j, segs.length - 1)];
  return sg ? { ...a, line: vl, ch: sg.ch } : null;
}
// Reads the raw text back. Unchanged lines keep their text, breaks, timings and links exactly; changed lines are parsed.
function applyRaw() {
  if (!rawTa || !piece?.score || piece.score.kind !== 'lyrics') return false;
  const base = rawBase; let val = rawTa.value.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (val === base) return false;
  { const had = new Set(base.split('\n')), cut = splitTimings(val).text.length; val = val.slice(0, cut).split('\n').map((l: string) => had.has(l) ? l : l.replace(HASH_BAR, '$1[#$2]$3')).join('\n') + val.slice(cut); }
  rawBase = val;
  const nt = splitTimings(val), bt = splitTimings(base);
  const tim = nt.rows && nt.rows.join('\n') !== (bt.rows || []).join('\n') ? applyTimings(nt.rows) : false;
  if (nt.text === bt.text) return tim;
  const depth = undoStack.length, ok = applyRawLyrics(nt.text, bt.text);
  if (tim && ok && undoStack.length > depth) undoStack.splice(depth, 1);   // one step back undoes both
  return ok || tim;
}
function applyRawLyrics(val: string, base: string) {
  const ve = rawEnd(val), be = rawEnd(base);
  // end of the piece: kept exactly while its row reads the same; else read from the row (no row: no end times)
  const endA = ve.end === be.end ? (piece.anchors || []).filter(a => a.line === END_LINE)
    : ve.end ? parseLyricLines([ve.end + ' x']).anchors.map((a: Anchor) => { const o: any = { t: a.t, line: END_LINE, ch: 0 }; if (a.parts) o.parts = a.parts; return o; }) : [];
  return applyRawText(ve.text, be.text, endA);
}
function wipedToast() { takeActive = false; toast(tx('Text deleted.') + ' ' + tx('Undo takes it back.'), 5000); }
function applyRawText(val: string, base: string, endA: any[]) {
  const sc = piece.score, md0 = lyricModel(sc!), nw = rawSplit(foldDashes(val.split('\n'), md0)), newL = nw.text, r = parseLyricLines(newL);
  const wiped = !r.text.trim(); if (wiped) endA = [];
  const oldL = rawSplit(foldDashes(base.split('\n'), md0)).text, oldT = sc!.text!.split('\n'), map = lineMap(oldL, newL), same = new Map();
  map.forEach((j, i) => { if (j >= 0 && oldL[i] === newL[j]) same.set(j, i); });
  const newT = r.text.split('\n').map((l: any, j: number) => same.has(j) ? oldT[same.get(j)] : l);
  const onLine = (list: any[], j: number) => list.filter((x: any) => x[0] === j || x.line === j);
  const breaks: number[][] = [];
  newT.forEach((_: any, j: number) => { if (same.has(j)) { const i = same.get(j); for (const [l, c] of sc!.breaks || []) if (l === i) breaks.push([j, c]); } else breaks.push(...onLine(r.breaks, j)); });
  const oldMd = md0, newMd = lyricModel({ text: newT.join('\n'), breaks });
  // Words typed into a section that had none: what was on its dash goes to the first of them.
  const toWords = (x: any) => {
    if (x.line == null || x.line < 0 || !newMd.labels[x.line] || newMd.lineSegs[x.line]?.length) return x;
    const sg = newMd.segs.find(q => q.line > x.line && q.line < newMd.realCount && !q.empty); if (!sg || newMd.labels.slice(x.line + 1, sg.line).some(Boolean)) return x;
    return { ...x, line: sg.line, ch: sg.ch };
  };
  { const nthOf = (md: TextModel, li: number) => md.labels.slice(0, li).filter((_, k) => md.lines[k].trim() === md.lines[li].trim()).length;
    for (const li of oldMd.emptySec) if (map[li] < 0) { const n = nthOf(oldMd, li), j = newMd.labels.findIndex((l, k) => l && k < newMd.realCount && newMd.lines[k].trim() === oldMd.lines[li].trim() && nthOf(newMd, k) === n); if (j >= 0 && !map.includes(j)) map[li] = j; } }
  const first = (md: TextModel, li: number) => md.lineSegs[li]?.[0]?.ch;
  // other tracks' timings: kept on unchanged lines; a changed line keeps the time of its first part
  const mvOther = (a: Anchor) => {
    if (a.line == null || a.line === END_LINE) return a;
    if (a.line >= oldMd.realCount) return moveVirt(a, oldMd, newMd, map);
    const j = map[a.line]; if (j == null || j < 0) return null;
    if (same.get(j) === a.line || oldMd.emptySec.has(a.line)) return toWords({ ...a, line: j });
    if (a.ch === first(oldMd, a.line) && first(newMd, j) != null) return { ...a, line: j, ch: first(newMd, j) };
    return null;
  };
  const fromOld = (list: any) => ownOnly(list).flatMap(a => {
    if (a.line == null) return [a];
    if (a.line >= oldMd.realCount) return [];
    const j = map[a.line]; return j >= 0 && same.get(j) === a.line ? [toWords({ ...a, line: j })] : [];
  });
  const typed = (list: any[], isA?: boolean) => list.filter((x: Anchor) => !same.has(x.line)).map((x0: any) => {
    const x = toWords(x0), k = segOf(x, newMd), sg = k >= 0 ? newMd.segs[k] : null, o = { ...x, line: sg ? sg.line : x.line, ch: sg ? sg.ch : x.ch };
    if (isA && o.parts && o.parts === (newMd.timeParts[o.line] || '')) delete o.parts;
    return o;
  });
  // "=" rows: the codes of each copied line, in order under its repeat's label
  const vA: any[] = [], vL: any[] = [];
  nw.eq.forEach((rows, j) => {
    const vls: any = newMd.repSec?.get(j)?.lines || [];
    (rows || []).forEach((rr: any, n: string | number) => {
      const vl = vls[n], segs = vl == null ? [] : newMd.lineSegs[vl] || []; if (!segs.length) return;
      const at = (ch: number) => segs[Math.min(rr.breaks.filter((b: number[]) => b[1] <= ch).length, segs.length - 1)];
      for (const a of rr.anchors) { const sg = at(a.ch), o: any = { t: a.t, line: vl, ch: sg.ch }; if (a.parts && a.parts !== (newMd.timeParts[vl] || '')) o.parts = a.parts; vA.push(o); }
      for (const l of rr.links) { const sg = at(l.ch); vL.push({ point: l.point, line: vl, ch: sg.ch }); }
    });
  });
  const inv = new Map(); map.forEach((j, i) => { if (j >= 0) inv.set(j, i); });
  const oldV = (piece.anchors || []).filter(a => a.line != null && a.line >= oldMd.realCount).map(a => ({ a, m: moveVirt(a, oldMd, newMd, map) })).filter(x => x.m);
  const exact = (list: any[]) => list.map((a: Anchor) => {
    let o;
    if (a.line! >= newMd.realCount) { const x = oldV.find(x => x.m!.line === a.line && x.m!.ch === a.ch && (x.a.parts || '') === (a.parts || '') && fmtTs(x.a.t) === fmtTs(a.t)); o = x?.a; }
    else { const i = inv.get(a.line); o = i == null ? null : piece.anchors.find(x => !x.via && x.line === i && (x.parts || '') === (a.parts || '') && fmtTs(x.t) === fmtTs(a.t)); }
    return o ? { ...a, t: o.t, ...(o.via ? {} : { id: o.id }) } : a;
  });
  const tA = exact([...typed(r.anchors, true), ...vA]);
  pushUndo(); if (wiped) wipedToast();
  piece.anchors = [...fromOld(piece.anchors), ...tA, ...endA].sort((a, b) => a.t - b.t);
  for (const st of storedSets()) if (st.lyrics) st.lyrics = st.lyrics.map(mvOther).filter(Boolean);
  piece.score = { ...sc!, text: newT.join('\n'), breaks, links: [...fromOld(sc!.links), ...typed(r.links), ...vL] };
  vCache = null; altMd = null; opCache = {}; model = lyricModel(piece.score!);
  // "@N" typed on a line: like picking the point in the points column.
  syncTimes({ from: tA.length ? 'lyrics' : 'sheet', relink: new Set([...typed(r.links), ...vL].map(l => segOf(l)).filter(k => k >= 0)) });
  linkTypedBars(sc, oldMd, lineMap(oldMd.lines.slice(0, oldMd.realCount), newT));
  savePiece(); dropLateVerseTimings(); autoFirstTime(true); curIdx = -2; tick(); renderComp();
  return true;
}
function commitRaw() { if (!applyRaw()) return false; renderLyrics(); return true; }
// The two buttons over the text: raw text with its codes, and a preview of practice. Leaving the preview goes back to the
// look it was opened from. The line at the top of the view stays there, since rows differ in height between the looks.
function setTextLook(raw: boolean, prev: boolean) {
  if (!textEdit() || (raw === rawOn && prev === prevOn)) return;
  closeBracketPop(); commitLyricEdits();
  const top = main.getBoundingClientRect().top, y = main.scrollTop, part = y / (main.scrollHeight - main.clientHeight || 1);
  const at = y > 0 ? segEls.findIndex(e => e?.isConnected && e.getBoundingClientRect().height && e.getBoundingClientRect().bottom > top) : -1;
  const off = at >= 0 ? segEls[at].getBoundingClientRect().top - top : 0;
  rawOn = raw; prevOn = prev; curIdx = -2; renderLyrics(); tick();
  if (rawTa) rawTa.style.height = rawTa.scrollHeight + 4 + 'px';
  if (at >= 0 && segEls[at]?.isConnected) main.scrollTop += segEls[at].getBoundingClientRect().top - top - off;
  else main.scrollTop = part * (main.scrollHeight - main.clientHeight);
  if (rawTa) rawTa.focus({ preventScroll: true });
}
function syncTextBtns() {
  const on = textEdit(), pv = prevText();
  for (const [id, down] of [['#rawBtn', rawOn && !pv], ['#txPrevBtn', pv]] as [string, boolean][]) { $(id).hidden = !on; $(id).setAttribute('aria-pressed', on && down ? 'true' : 'false'); }
  $('#txBar').hidden = !on; $('#txCtx').hidden = !on || pv; tagBarSoon(); syncTextUndo(); if (pv || rawOn) $('#txMergeBtn').hidden = true;
  const fb = $('#txFillBtn'); fb.hidden = !on || !fillable(); fb.disabled = pv; fb.classList.toggle('primary', !hasWords(model)); fb.setAttribute('aria-label', tx('Fill from PDF'));
  if (!on) return;
  main.className = pv ? 'mode-practice' : 'mode-sync';
  $('#hint').textContent = pv ? tx('Preview: this is how the text looks in practice. Tap the eye again to go on editing.') : textHint();
}
function renderRaw() {
  scoreEl.contentEditable = 'false'; scoreEl.classList.add('rawmode');
  rawBase = rawTextNow();
  rawTa = h('textarea', { class: 'rawta', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': tx('Text with timings') });
  rawTa.value = rawBase;
  // Grow with the text. Collapsing to measure would shrink the page and pull the scroll position up, so put it back.
  const fit = () => {
    if (!rawTa) return;   // the look was switched before the next frame
    paintRaw();
    const sc = [main, document.scrollingElement].map(el => [el, el.scrollTop]);
    rawTa.style.height = 'auto'; rawTa.style.height = rawTa.scrollHeight + 4 + 'px';
    for (const [el, y] of sc) if (el.scrollTop !== y) el.scrollTop = y;
    // Typing at the end: keep the last line (the caret) in view above the bottom edge.
    if (document.activeElement === rawTa && !/\S/.test(rawTa.value.slice(rawTa.selectionEnd))) {
      const over = rawTa.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom + 24;
      if (over > 0) main.scrollTop += over;
    }
  };
  hashInBox(rawTa); rawTa.addEventListener('input', fit);
  // A new line started right before a "|": the "|" stays at the end of the line before.
  const pastBar = () => { const v = rawTa.value, i = rawTa.selectionStart; if (i !== rawTa.selectionEnd) return; const m = v.slice(i).match(/^ *\| */); if (m && /\S/.test(v.slice(v.lastIndexOf('\n', i - 1) + 1, i))) rawTa.setSelectionRange(i + m[0].length, i + m[0].length); };
  rawTa.addEventListener('keydown', (e: UiEvent) => { if (e.key === 'Enter' && !e.isComposing && !e.defaultPrevented) pastBar(); });
  // Shift+Enter: soft break on two lines, as in the normal editor ("words |" then the rest on the next line).
  const rawBreak = () => { rawStep('new'); const v = rawTa.value, i = rawTa.selectionStart, ls = v.lastIndexOf('\n', i - 1) + 1; if (!/\S/.test(v.slice(ls, i))) return false;
    rawTa.setRangeText((/\| *$/.test(v.slice(ls, i)) ? '' : /\s$/.test(v.slice(0, i)) ? '|' : ' |') + '\n', i, rawTa.selectionEnd, 'end'); rawTa.dispatchEvent(new Event('input')); return true; };
  rawTa.addEventListener('keydown', (e: UiEvent) => { if (e.key !== 'Enter' || !e.shiftKey || e.isComposing) return; e.preventDefault(); rawBreak(); });
  // Ctrl+Enter: a new line with the voice of this one, as in the normal editor.
  rawTa.addEventListener('keydown', (e: UiEvent) => { if (!isSplitKey(e) || e.defaultPrevented) return; e.preventDefault(); splitRaw(); });
  rawSteps = []; rawRedo = [];
  // "|" typed at the end of a line also starts the continuation line.
  rawTa.addEventListener('beforeinput', (e: UiEvent) => { if (e.inputType !== 'insertText' || e.data !== '|' || rawTa.selectionStart !== rawTa.selectionEnd) return;
    const v = rawTa.value, i = rawTa.selectionStart, le = v.indexOf('\n', i); if (/\S/.test(v.slice(i, le < 0 ? v.length : le))) return;
    if (rawBreak()) e.preventDefault(); });
  scoreEl.append(h('p', { class: 'muted small rawhint' }, tx('Times in front of a line are its timings. “T+B=0:12” is a time for some parts only, “@3” links the line to point 3, “|” splits a line. A “=” row under a repeated section is one of its copied lines. The time before “(end)” on the last row is when the last words end.') + ' ' + (T_HEAD_USED() ? tx('“## Timings” lists every time of the song with its point and line. Change, add or remove rows there.') : '')), h('div', { class: 'rawbox' }, h('div', { class: 'rawpaint', 'aria-hidden': 'true' }), rawTa));
  paintRaw();
  requestAnimationFrame(fit);
}
function splitRaw() {
  rawStep('new');
  const v = rawTa.value, i = rawTa.selectionStart, rows = v.slice(0, i).split('\n').map((l: string) => parseLyricLines([l]).text + (/\|\s*$/.test(l) ? '|' : ''));
  rawTa.setRangeText('\n' + (/\| *$/.test(v.slice(0, i)) ? '' : voiceTagOf(rows)), i, rawTa.selectionEnd + (v.slice(rawTa.selectionEnd).match(/^ */)[0].length), 'end'); rawTa.dispatchEvent(new Event('input'));
}
// draft: lines to take instead of what the editor shows (an earlier state of the typing for Undo, or joined lines).
function commitLyricEdits(draft?: any[] | null) {
  if (!draft) {
    if (rawTa?.isConnected) return commitRaw();
    if (!lyrDirty || !scoreEl.isContentEditable) return false;
  }
  if (piece?.score?.kind !== 'lyrics') return false;
  if (!draft) hashEnds();
  lyrDirty = false;
  const lines = draft || readEditedLines(), r = parseLyricLines(lines.map(l => l.raw));
  const oldModel = model, oldScore = piece.score, oldToNew = new Map();
  const wiped = !r.text.trim() && !!oldScore.text!.trim(); if (wiped) r.text = '';
  const newModel = lyricModel({ text: r.text, breaks: r.breaks });
  // r.parts are the typed lines' segments in text order: no repeated copies, no lines of sections without words.
  const typedSegs = newModel.segs.filter(x => !x.empty && x.line < newModel.realCount).sort((a, b) => a.line - b.line || a.ch - b.ch);
  // A line of marks only ("[m.17]") keeps its time while it stays a line of marks (first:
  // Enter at its end can copy its time span into the new line of words below).
  lines.forEach((L, i) => { const ns = newModel.lineSegs[i]?.[0], mk = L.marks[0]; if (ns?.mark && mk && oldModel.segs[mk.old]?.mark && !oldToNew.has(mk.old)) oldToNew.set(mk.old, ns.index); });
  r.parts.forEach(([li, k]: [number, number], n: number) => {
    const L = lines[li]; let off = 0; const pieces = L.raw.split('|'); for (let q = 0; q < k; q++) off += pieces[q].length + 1;
    let mk = null; for (const m of L.marks) if (m.pos <= off) mk = m; if (!mk && k === 0) mk = L.marks[0];
    if (mk && !oldToNew.has(mk.old) && typedSegs[n]) oldToNew.set(mk.old, typedSegs[n].index);
  });
  // A line of words that became a line of marks ("[#5" to "[#56]") keeps its time too, and so does "[Pitch: D]" when the
  // words below it are deleted.
  lines.forEach((L, i) => { const ns = newModel.lineSegs[i]?.[0], mk = L.marks[0]; if (ns?.empty && mk && !oldToNew.has(mk.old) && ![...oldToNew.values()].includes(ns.index)) oldToNew.set(mk.old, ns.index); });
  // A section with no words keeps its time; once words are typed into it, the time goes to its first line.
  const taken = new Set(oldToNew.values());
  lines.forEach((L, i) => {
    if (L.emark == null || oldToNew.has(L.emark)) return;
    let k = i; while (k >= 0 && !newModel.labels[k]) k--; if (k < 0) return;
    let sg = newModel.lineSegs[k]?.[0];
    if (!sg) { const nx = newModel.segs.find(x => x.line > k && x.line < newModel.realCount); if (nx && !newModel.labels.slice(k + 1, nx.line).some(Boolean)) sg = nx; }
    if (sg && !taken.has(sg.index)) { oldToNew.set(L.emark, sg.index); taken.add(sg.index); }
  });
  const lm = lineMap(oldModel.lines.slice(0, oldModel.realCount), r.text.split('\n'));
  const mv = (list: Anchor[]) => list.map((a: Anchor) => {
    if (a.line === END_LINE) return wiped ? null : { ...a };
    if (a.line! >= oldModel.realCount) { const m = moveVirt(a, oldModel, newModel, lm); return m && { t: m.t, line: m.line, ch: m.ch, parts: a.parts, id: a.id }; }
    const n = oldToNew.get(segOf(a, oldModel)); return n != null ? { t: a.t, line: newModel.segs[n].line, ch: newModel.segs[n].ch, parts: a.parts, id: a.id, auto: a.auto } : null;
  }).filter(Boolean).map((a: any) => { if (!a.parts) delete a.parts; if (!a.auto) delete a.auto; return a; });
  const moved = mv(ownOnly(piece.anchors));
  for (const st of storedSets()) if (st.lyrics) st.lyrics = mv(st.lyrics);   // other tracks' timings follow the lines too
  const typed = new Set(r.anchors.map((a: Anchor) => a.line + ':' + a.ch));
  pushTyping(); if (wiped && !replaying) wipedToast();
  const vLinks = (piece.score.links || []).filter(l => l.line >= oldModel.realCount).map((l: any) => moveVirt(l, oldModel, newModel, lm)).filter(Boolean);
  // Sections without words and lines of marks show no "@N" in the text: their score point links move with them
  // (to the first new line once words are typed into the section).
  const rk = new Set(r.links.map((l: any) => l.line + ':' + l.ch));
  const eLinks = (piece.score.links || []).filter(l => l.line < oldModel.realCount && oldModel.segs[segOf(l, oldModel)]?.empty).map(l => {
    const n = oldToNew.get(segOf(l, oldModel)), sg = n != null ? newModel.segs[n] : null;
    return sg && !rk.has(sg.line + ':' + sg.ch) ? { point: l.point, line: sg.line, ch: sg.ch } : null;
  }).filter(Boolean);
  // A repeat ("[Verse 2]" with no lines) that got words of its own: they start on the point its first copied line stood on.
  for (const [sec, { lines: cp }] of oldModel.repSec) {
    const l = (piece.score.links || []).find(x => x.line === cp[0]), ns = lm[sec]; if (!l || !(ns >= 0) || newModel.repSec.has(ns)) continue;
    const sg = newModel.segs.find(x => x.line > ns && x.line < newModel.realCount && x.with == null);
    if (sg && !newModel.labels.slice(ns + 1, sg.line + 1).some(Boolean) && !rk.has(sg.line + ':' + sg.ch)) eLinks.push({ point: l.point, line: sg.line, ch: sg.ch });
  }
  piece.score = { ...piece.score, text: r.text, breaks: r.breaks, links: [...r.links, ...eLinks, ...vLinks] };
  piece.anchors = [...moved.filter((a: Anchor) => !typed.has(a.line + ':' + a.ch)), ...r.anchors].sort((a, b) => a.t - b.t);
  vCache = null;
  if (isLinked(piece)) deriveLinked(r.anchors.length ? 'lyrics' : 'sheet');
  linkTypedBars(oldScore, oldModel, lm);
  if (audio.paused) lastUserScroll = Date.now();   // paused: the text stays where it is (to-do 76)
  savePiece(); renderLyrics(); dropLateVerseTimings(); autoFirstTime(true); curIdx = -2; tick(); renderComp();
  return true;
}
