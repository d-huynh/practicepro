/* ---------- "[" in the lyrics editor: suggestions for section labels and voice parts ---------- */
// Only at the start of a line (mid-line brackets stay free for chords). "]" or a tap re-reads the lyrics at once.
function caretLine() {
  const sel = getSelection(); if (!sel!.rangeCount || !sel!.isCollapsed) return null;
  const node = sel!.anchorNode, off = sel!.anchorOffset; if (!node || node.nodeType !== 3 || !scoreEl.contains(node)) return null;
  let el = node.parentNode; while (el && el.parentNode !== scoreEl) el = el.parentNode; if (!el || (el as HTMLElement).classList?.contains('virt')) return null;
  let before = '', after = '', seen = false;
  const walk = (n: any) => { for (const c of n.childNodes) {
    if (c.nodeType === 3) { if (c === node) { before += c.data.slice(0, off); after += c.data.slice(off); seen = true; } else if (seen) after += c.data; else before += c.data; }
    else if (c.nodeType === 1 && !c.classList.contains('gtag') && !c.classList.contains('stk') && !c.classList.contains('rodash')) walk(c);
  } };
  walk(el);
  return { el, node, off, before: before.replace(/ /g, ' '), after: after.replace(/ /g, ' ') };
}
// Every tag is listed, with its short form. Rows of {label, write, hint}: write ends in "]" = done, else the value is typed next.
function bracketSugs(q: string, lineHasText: boolean, before: string, el: Element) {
  // The sections above and below as typed so far. In the reader's language: "[Strophe 2]" means the same as "[Verse 2]".
  const ls = edLines(), at = ls.indexOf(el), labels = (l: Element[]) => l.map(x => { const k = lineKind(edText(x as HTMLElement)); return k?.type === 'label' ? k.name : null; });
  const prev = [...before.matchAll(MARK_RE)].map(m => m[1].trim()), named = lineKind(before)?.type === 'label', voiced = prev.some(voiceOf);
  const sect = lineHasText || named || voiced ? [] : seriesNames(labels(ls.slice(0, at)), labels(ls.slice(at + 1)));
  const parts = voiced ? [] : ['All', 'S+A', 'T+B', 'S', 'A', 'T', 'B'];
  const low = q.toLowerCase(), sym = /^[#!~=+]$/.test(q);
  const val = (id: string, w?: string) => ({ id, label: dirWord(id), write: w ?? dirWord(id) + ': ', hint: w ? '[' + w.trim() + ' …]' : '' });
  const tags = [{ ...val('bar', '#'), hint: '[#17]' }, { ...val('mark', '#'), hint: '[#A]' }, val('note', '! '), val('direction', '~ '), val('key'), val('pitch')];
  if (!named) tags.push({ id: 'time', label: tx('With the line above'), write: '+]', hint: '[+]' });
  if (named) tags.push({ id: 'same', label: dirWord('same'), write: '=]', hint: '[=]' }, val('last'), val('short'), val('tracks'));
  const dyn = ['p', 'mp', 'mf', 'f', 'cresc.', 'dim.', 'rit.', 'a tempo'];
  const ok = (x: string) => !q || x.toLowerCase().startsWith(low);
  const names = (id: string) => { const d = PPI.directives.find((x: any) => x.id === id); return [...Object.keys(PPI.langs).map(l => d[l]), ...(d.also || [])]; };
  return { sect: sect.filter(ok), tags: tags.filter(t => !q || (sym ? t.write.startsWith(q) : names(t.id).some(ok))), dyn: dyn.filter(ok), parts: parts.filter(ok) };
}
function closeBracketPop() { document.querySelector<HTMLElement>('.bpop')?.remove(); }
function bracketCheck(e: UiEvent) {
  const c = caretLine(); if (!c) return closeBracketPop();
  const open = c.before.match(/^((?:\s*\[[^\[\]]*\])*\s*)\[([^\[\]]{0,24})$/);
  if (open) return showBracketPop(c, open[2], open[1]);
  closeBracketPop();
  // "]" just typed to close a tag at the start of the line: read the lyrics again so it shows in place.
  const done = e?.data === ']' && c.before.match(/^(?:\s*\[[^\[\]]*\])*\s*\[([^\[\]]{1,60})\]$/);
  if (done) finishBracket(c, done[1].trim(), true);
}
function showBracketPop(c: any, q: string, before: string) {
  const hasText = /\S/.test(c.after);
  const sg = bracketSugs(q.trim(), hasText, before, c.el);
  if (!sg.sect.length && !sg.parts.length && !sg.tags.length && !sg.dyn.length) return closeBracketPop();
  let pop = document.querySelector<HTMLElement>('.bpop');
  if (!pop) { pop = h('div', { class: 'bpop', role: 'listbox', 'aria-label': tx('Tag suggestions') }); pop.addEventListener('pointerdown', e => e.preventDefault()); document.body.append(pop); }
  pop.textContent = '';
  const row = (title: string, list: any[], kind: string) => { if (!list.length) return; pop.append(h('div', { class: 'bpop-h' }, title));
    const r = h('div', { class: 'bpop-r' }); for (const x of list) r.append(h('button', { type: 'button', class: 'bpop-b' + (kind === 'part' ? ' part' : ''), 'data-p': kind === 'part' ? (partsOf(x) || 'all') : '', role: 'option', onclick: () => { const cc = caretLine(); if (cc) finishBracket(cc, x, false); } }, x)); pop.append(r); };
  row(tx('Section'), sg.sect, 'sect');
  row(hasText ? tx('Who sings this line') : tx('Voice part (lines below)'), sg.parts, 'part');
  if (sg.tags.length) { pop.append(h('div', { class: 'bpop-h' }, tx('Tags'))); const r = h('div', { class: 'bpop-r' });
    for (const x of sg.tags) r.append(h('button', { type: 'button', class: 'bpop-b', role: 'option', onclick: () => { const cc = caretLine(); if (cc) { if (x.write.endsWith(']')) finishBracket(cc, x.write.slice(0, -1), false); else startDirective(cc, x.write); } } }, x.label, x.hint ? h('span', { class: 'bpop-s' }, ' ' + x.hint) : null));
    pop.append(r); }
  row(tx('Dynamics and tempo'), sg.dyn, 'mark');
  const sel = getSelection(), rr = sel!.rangeCount ? sel!.getRangeAt(0).getBoundingClientRect() : null;
  const er = c.el.getBoundingClientRect(), y = rr && rr.height ? rr : er;
  const vh = window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;
  const vw = document.documentElement.clientWidth, w = Math.min(vw - 16, 360);
  (pop as HTMLElement).style.width = w + 'px'; (pop as HTMLElement).style.left = Math.max(8, Math.min(vw - w - 8, (rr?.left ?? er.left) - 20)) + 'px';
  const hgt = (pop as HTMLElement).offsetHeight;
  (pop as HTMLElement).style.top = (y.bottom + 6 + hgt > vh - 8 ? Math.max(8, y.top - hgt - 6) : y.bottom + 6) + 'px';
}
// "[Key: ", "[#", "[! " … written, caret after it: the value and "]" are typed next (finishBracket then reads it).
function startDirective(c: any, open: string) {
  closeBracketPop(); typeStep('new');
  const d = c.node.data, start = d.lastIndexOf('[', c.off - 1); if (start < 0) return;
  c.node.data = d.slice(0, start) + '[' + open.replace(/ $/, '\u00a0') + d.slice(c.off);
  const pos = start + open.length + 1, r = document.createRange(); r.setStart(c.node, pos); r.collapse(true);
  const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r); lyrDirty = true;
}
// Write the tag into the line, then re-read the lyrics and put the caret back on that line.
function finishBracket(c: any, name: string, typed: boolean) {
  closeBracketPop();
  const isPart = !!voiceOf(name), hasText = /\S/.test(c.after);
  const tag = isPart && /^(?:men|women)$/i.test(name) ? partsLabel(partsOf(name)!) : name;   // older names become S+A / T+B
  if (typed && !isPart && hasText) return;   // a section label needs its own line; leave the text as typed
  const d = c.node.data, start = d.lastIndexOf('[', c.off - 1);
  if (start < 0) return;
  if (!typed) typeStep('new');
  const head = d.slice(0, start), tail = d.slice(c.off);   // the query (or the typed "]") sits between them
  // A part tag before words needs a space after "]" ("[A]men" stays free for chords).
  c.node.data = (isPart || !typed) && hasText ? head + '[' + tag + '] ' + tail.replace(/^\s+/, '') : head + '[' + tag + ']' + tail;
  if (isPart && hasText && !/\]\s*\[[^\[]*$/.test(c.before)) { const g = c.el.querySelector('.gtag'); if (g) g.dataset.prefix = ''; }
  const idx = edLines().indexOf(c.el);
  lyrDirty = true; commitLyricEdits();
  const el = edLines()[idx]; if (!el) return;
  const r = document.createRange();
  // The caret goes to the first words, after the tags the line starts with.
  let tn = null; if (el.classList.contains('line')) for (const n of el.querySelector('.seg')?.childNodes || []) { if (n.nodeType === 3) { tn = n; if (/\S/.test(n.data)) break; } else if (!/\b(mk-e|lk|bk)\b/.test(n.className)) break; }
  if (tn) r.setStart(tn, tn.data.search(/\S/) > 0 ? tn.data.search(/\S/) : 0); else { r.selectNodeContents(el); r.collapse(false); }
  r.collapse(true); const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r);
  scoreEl.focus({ preventScroll: true }); sel!.removeAllRanges(); sel!.addRange(r);
  edCaretEl = caretSpot()?.el || null;   // already read: a space typed at once must not count as leaving the old line
}
scoreEl.addEventListener('keydown', (e: UiEvent) => {
  const pop = document.querySelector<HTMLElement>('.bpop'); if (!pop) return;
  if (e.key === 'Escape') { e.preventDefault(); closeBracketPop(); }
  else if (e.key === 'Tab' || e.key === 'Enter') { const b = pop.querySelector<HTMLElement>('.bpop-b'); if (b) { e.preventDefault(); e.stopPropagation(); (b as HTMLElement).click(); } }
});
// A new line started right before a "|": the "|" stays, as the last character of the line before (Dan 2026-12-30).
function caretPastBar() {
  const sel = getSelection(), sp = caretSpot(), row = sp?.el as HTMLElement; if (!sp || !sp.off || !row.classList.contains('line')) return false;
  for (const b of row.querySelectorAll<HTMLElement>('.seg > .bk')) {
    const r = document.createRange(); r.setStart(sel!.anchorNode!, sel!.anchorOffset); r.setEndBefore(b); if (r.collapsed && !(b.compareDocumentPosition(sel!.anchorNode!) & 2)) continue;
    if (r.toString().replace(/\ufeff/g, '').trim()) return false;
    const at = document.createRange(); at.selectNodeContents(b); at.collapse(false); caretAt(at); return true;
  }
  return false;
}
// Safari goes on with the caret it had before this event, so what follows a moved caret is done here, not left to the browser.
let again = false;
function insertHere(e: UiEvent, cmd: string, data?: string) { e.preventDefault(); e.stopImmediatePropagation(); again = true; try { document.execCommand(cmd, false, data); } finally { again = false; } }
scoreEl.addEventListener('beforeinput', (e: UiEvent) => { if (!again && e.inputType === 'insertParagraph' && !e.isComposing && scoreEl.isContentEditable && getSelection()!.isCollapsed && caretPastBar()) insertHere(e, 'insertParagraph'); }, true);
// Soft break on two lines: ends this line with "|", the rest goes on a new continuation line (↳, no "|" there).
function softBreak() {
  caretPastBar();
  const sp = caretSpot(); if (!sp || sp.off === 0 || !(sp.el as HTMLElement).classList.contains('line')) return false;
  const c = caretLine(), before = c ? c.before : ' ';
  if (c && !/\S/.test(before)) return false;
  typeStep('new');
  if (!/\|\s*$/.test(sp.el.contains(getSelection()!.anchorNode) && (getSelection()!.anchorNode as any).parentElement?.closest('.bk') ? '|' : before)) document.execCommand('insertText', false, /\s$/.test(before) ? '|' : ' |');
  document.execCommand('insertParagraph');
  // The new line shows ↳ at once (the re-read keeps it); it starts with no tag, time or point of its own.
  const nl = caretSpot()?.el; if (nl && nl !== sp.el && (nl as HTMLElement).classList.contains('line')) { (nl as HTMLElement).classList.add('cont'); (nl as HTMLElement).querySelectorAll<HTMLElement>(':scope > .gtag').forEach((g) => g.remove()); }
  lyrDirty = true;
  return true;
}
// Typing "|" at the end of a line does the same (Dan 2026-12-21); a "|" inside a line stays an inline break.
scoreEl.addEventListener('beforeinput', (e: UiEvent) => {
  if (e.inputType !== 'insertText' || e.data !== '|' || !scoreEl.isContentEditable || document.querySelector<HTMLElement>('.bpop')) return;
  const c = caretLine(); if (!c || /\S/.test(c.after) || !/\S/.test(c.before)) return;
  e.preventDefault(); softBreak();
});
// Shift+Enter: soft break on two lines (ends this line with "|", the rest goes on the next line). Backspace at the
// start of a continuation line removes the soft break and joins the words back with a space.
scoreEl.addEventListener('keydown', (e: UiEvent) => {
  if (!scoreEl.isContentEditable || e.defaultPrevented || e.isComposing || document.querySelector<HTMLElement>('.bpop')) return;
  if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); softBreak(); return; }
  if (e.key === 'Backspace' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const c = caretSpot(); if (!c || c.off !== 0 || !(c.el as HTMLElement).classList.contains('cont')) return;
    const prev = edLines()[c.idx - 1], jn = prev?.querySelector(':scope > .bk.jn'); if (!jn) return;
    e.preventDefault(); typeStep('new');
    const t = jn.previousSibling; jn.remove();
    if (!(t?.nodeType === 3 && /\s$/.test(t.data))) prev.append(' ');
    let off = 0; const count = (n: any) => { for (const k of n.childNodes) { if (k.nodeType === 3) off += k.data.length; else if (k.nodeType === 1 && !edSkip(k)) count(k); } };
    count(prev);
    // The words move up as plain text: the line's own time, tag and point go with the soft break.
    for (const k of [...c.el.childNodes]) { if (k.nodeType === 1 && (k as HTMLElement).classList.contains('gtag')) continue; if (k.nodeType === 1 && (k as HTMLElement).classList.contains('seg')) prev.append(...k.childNodes); else prev.append(k); }
    (c.el as HTMLElement).remove();
    lyrDirty = true; commitLyricEdits(); placeCaret(c.idx - 1, off); edCaretEl = caretSpot()?.el || null;
  }
});
// Ctrl+Enter (Mac: Cmd+Enter): splits the line in two and the new one keeps its voice (Dan 2026-12-30). A plain Enter starts
// a line without a tag of its own. After a soft break the new line has the voice anyway. Lines that get their voice from a "[TB]" above need nothing: the new line gets it too.
// The voice tag a line starts with, or the one it goes on from over soft breaks. rows: the lines up to and with this one.
function voiceTagOf(rows: string[]) {
  for (let i = rows.length - 1; i >= 0; i--) {
    for (const m of (rows[i].match(/^(?:\s*\[[^\[\]]*\])+/)?.[0] || '').matchAll(/\[([^\[\]]*)\]/g)) if (voiceOf(m[1].trim())) return m[0] + ' ';
    if (!i || !/\|\s*$/.test(rows[i - 1])) return '';
  }
  return '';
}
const isSplitKey = (e: UiEvent) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !e.isComposing;
function splitLine() {
  const goesOn = caretPastBar() || /\|\s*$/.test(caretLine()?.before || '');
  const sp = caretSpot(); if (!sp) return; typeStep('new');
  const el = sp.el as HTMLElement, rows = edLines(), at = rows.indexOf(el);
  const raw = (r: Element) => ((r.querySelector(':scope > .gtag') as HTMLElement)?.dataset.prefix || '') + edText(r as HTMLElement) + (r.querySelector(':scope > .bk.jn') ? '|' : '');
  const words = el.classList.contains('line') && sp.off > 0 && !goesOn, tag = words ? voiceTagOf(rows.slice(0, at + 1).map(raw)) : '';
  document.execCommand('insertParagraph');
  const nl = caretSpot()?.el as HTMLElement; if (!nl || nl === el || nl.parentNode !== scoreEl) return;
  if (tag) {
    nl.querySelectorAll(':scope > .gtag').forEach(g => g.remove());
    const v = voiceOf(tag.trim().slice(1, -1))!, ps = partsOf(tag.trim().slice(1, -1)) || '';
    { const w = document.createTreeWalker(nl, NodeFilter.SHOW_TEXT); for (let n = w.nextNode() as Text; n; n = w.nextNode() as Text) { n.data = n.data.replace(/^[\s\u00a0]+/, ''); if (n.data) break; } }
    nl.prepend(h('span', { class: 'gtag', contenteditable: 'false', 'data-prefix': tag }, partChip(ps, v.label || '')));
  }
  lyrDirty = true;
  if (!edText(nl).trim()) return;   // at the end of a line: read once words are typed
  const idx = edLines().indexOf(nl); if (commitLyricEdits()) { placeCaret(idx, 0); edCaretEl = caretSpot()?.el || null; }
}
scoreEl.addEventListener('keydown', (e: UiEvent) => {
  if (!scoreEl.isContentEditable || e.defaultPrevented || !isSplitKey(e) || document.querySelector<HTMLElement>('.bpop')) return;
  e.preventDefault(); if (getSelection()!.isCollapsed) splitLine();
});
// Select all: the browser's own runs past the text, since the rows around it can't be edited, and then no key does anything.
function textRange() {
  const rows = [...scoreEl.children].filter(x => !x.classList.contains('virt')); if (!rows.length) return null;
  const r = document.createRange(); r.setStart(rows[0], 0); r.setEnd(rows[rows.length - 1], rows[rows.length - 1].childNodes.length); return r;
}
function selectRange(r: Range) { const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r); }
scoreEl.addEventListener('keydown', (e: UiEvent) => {
  if (!scoreEl.isContentEditable || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'a') return;
  const r = textRange(); if (r) { e.preventDefault(); selectRange(r); }
});
// "Select all" from a phone's or the mouse's menu: the event comes from the text as a whole, with no finger or button down.
let pointerIn = false;
document.addEventListener('pointerdown', () => { pointerIn = true; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { pointerIn = false; }, true);
scoreEl.addEventListener('selectstart', (e: UiEvent) => {
  if (e.target !== scoreEl || pointerIn || !scoreEl.isContentEditable) return;
  const r = textRange(); if (r) { e.preventDefault(); selectRange(r); }
});
// Any other way that runs past the text.
document.addEventListener('selectionchange', () => {
  const sel = getSelection(); if (!scoreEl.isContentEditable || document.activeElement !== scoreEl || !sel!.rangeCount || sel!.isCollapsed) return;
  const r = sel!.getRangeAt(0), a = scoreEl.contains(r.startContainer), b = scoreEl.contains(r.endContainer); if (a && b) return;
  const all = textRange(); if (!all || !r.intersectsNode(scoreEl)) return;
  if (a) all.setStart(r.startContainer, r.startOffset); if (b) all.setEnd(r.endContainer, r.endOffset);
  selectRange(all);
});
let pasteEmpty = false;
// The whole text is selected (more than one line of it).
function allSelected() {
  const sel = getSelection(), all = textRange(); if (!all || !sel!.rangeCount || sel!.isCollapsed) return false;
  const r = sel!.getRangeAt(0); if (!scoreEl.contains(r.startContainer) || !scoreEl.contains(r.endContainer)) return false;
  const rowOf = (n: Node | null) => { while (n && n.parentNode !== scoreEl) n = n.parentNode; return n; };
  if (rowOf(r.startContainer) && rowOf(r.startContainer) === rowOf(r.endContainer)) return false;
  const none = (from: [Node, number], to: [Node, number]) => { const x = document.createRange(); x.setStart(...from); x.setEnd(...to); if (x.collapsed) return true;
    const f = x.cloneContents(); f.querySelectorAll('.gtag, .stk, .rodash, .virt').forEach(n => n.remove()); return !f.textContent!.replace(/\ufeff/g, '').trim(); };
  return none([all.startContainer, all.startOffset], [r.startContainer, r.startOffset]) && none([r.endContainer, r.endOffset], [all.endContainer, all.endOffset]);
}
// Deleting or replacing all of it is done here: the browser would leave times, dashes and voices of the old lines behind.
function clearText() {
  scoreEl.querySelectorAll(':scope > :not(.virt)').forEach((x: Element) => x.remove());
  const row = h('div', { class: 'line' }, h('br')), end = scoreEl.querySelector(':scope > .endrow'); scoreEl.insertBefore(row, end);
  const r = document.createRange(); r.setStart(row, 0); caretAt(r); lyrDirty = true;
}
const readCleared = () => { if (commitLyricEdits()) { placeCaret(0, 0); edCaretEl = caretSpot()?.el || null; } };
// Pasting over all of it: cleared before the browser looks where to paste (Safari doesn't look again after "beforeinput").
scoreEl.addEventListener('paste', (e: ClipboardEvent) => {
  if (!scoreEl.isContentEditable || e.defaultPrevented || !(e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text/html')) || !allSelected()) return;
  typeStep('new'); clearText(); readCleared();
}, true);
scoreEl.addEventListener('beforeinput', (e: UiEvent) => {
  if (!scoreEl.isContentEditable || e.isComposing || !/^(?:delete|insert)/.test(e.inputType)) return;
  const all = allSelected(); pasteEmpty = e.inputType === 'insertFromPaste' && (all || !piece.score!.text!.trim() && !readEditedLines().length);
  if (!all) return;
  const del = e.inputType.startsWith('delete');
  clearText();
  if (del || e.inputType === 'insertParagraph') { e.preventDefault(); e.stopImmediatePropagation(); }
  readCleared();
  if (e.inputType === 'insertText' && e.data) insertHere(e, 'insertText', e.data);
}, true);
// Lines pasted into an empty text land inside or below its empty line: that line goes.
scoreEl.addEventListener('input', (e: UiEvent) => {
  if (!pasteEmpty || e.inputType !== 'insertFromPaste') return; pasteEmpty = false;
  const rows = [...scoreEl.children].filter(x => !x.classList.contains('virt')); if (rows[0]?.querySelector(':scope > div')) rows[0].replaceWith(...rows[0].childNodes); else if (rows.length > 1 && !(rows[0].textContent || '').trim()) rows[0].remove();
}, true);
document.addEventListener('selectionchange', () => { if (document.querySelector<HTMLElement>('.bpop') && !caretLine()?.before.match(/^(?:\s*\[[^\[\]]*\])*\s*\[[^\[\]]*$/)) closeBracketPop(); });
scoreEl.addEventListener('focusout', () => setTimeout(() => { if (!scoreEl.contains(document.activeElement)) commitLyricEdits(); }, 0));
/* Re-read the text as soon as the caret leaves the line that was typed on (not on every key):
   tags, marks, labels and gutter times then update in place, the caret and scroll position stay. */
const edLines = () => [...scoreEl.children].filter(x => !x.classList.contains('virt') && !(x.classList.contains('erow') && !rowWords(x)));
const edSkip = (n: HTMLElement) => n.nodeType === 1 && /\b(gtag|stk|bk|lk|rodash)\b/.test(n.className);
function caretSpot() {
  const sel = getSelection(); if (!sel!.rangeCount || !sel!.isCollapsed || !scoreEl.contains(sel!.anchorNode)) return null;
  let el = sel!.anchorNode; if (el === scoreEl) el = scoreEl.childNodes[sel!.anchorOffset] || scoreEl.lastChild;
  while (el && el.parentNode !== scoreEl) el = el.parentNode;
  if (!el || el.nodeType !== 1) return null;
  const r = document.createRange(); r.selectNodeContents(el); r.setEnd(sel!.anchorNode!, sel!.anchorOffset);
  let off = 0; const walk = (n: any) => { for (const c of n.childNodes) { if (!r.intersectsNode(c)) continue; if (c.nodeType === 3) off += c === sel!.anchorNode ? sel!.anchorOffset : c.data.length; else if (!edSkip(c)) walk(c); } };
  walk(el);
  if (off) off -= (r.toString().match(/\ufeff/g) || []).length;
  // words typed right after a dash get a space before them once the text is read (readEditedLines)
  const dash = (el as HTMLElement).classList.contains('mline') ? (el as HTMLElement).querySelector<HTMLElement>('.rodash') : null, aft = dash && rowWords(el) ? document.createRange() : null;
  if (aft) { aft.setStartAfter(dash!); if (aft.comparePoint(sel!.anchorNode!, sel!.anchorOffset) >= 0) { aft.setEnd(el, el.childNodes.length); if (/^\S/.test(aft.toString().replace(/\ufeff/g, ''))) off++; } }
  return { el, idx: edLines().indexOf(el), off };
}
const edText = (el: HTMLElement) => { let t = ''; const walk = (n: any) => { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.data; else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } }; walk(el); return t.replace(/\ufeff/g, '').replace(/\u00a0/g, ' '); };
function placeCaret(idx: number, off: number) {
  const el = edLines()[idx]; if (!el) return;
  if (el.querySelector('.rodash') && !rowWords(el) && off >= edText(el).length) return caretAfterDash(el);
  const r = document.createRange(); let left = off, done = false;
  const walk = (n: any) => { for (const c of n.childNodes) { if (done) return; if (c.nodeType === 3) { if (left <= c.data.length) { r.setStart(c, left); done = true; return; } left -= c.data.length; } else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } };
  walk(el);
  if (!done) { const tn = [...el.querySelectorAll('.seg')].pop() || el; r.selectNodeContents(tn); r.collapse(false); if (!el.querySelector('.seg') && el.querySelector('br')) r.setStartBefore(el.querySelector('br')); }
  r.collapse(true); const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r);
}
let edCaretEl: Node | null = null, edComposing = false;
scoreEl.addEventListener('compositionstart', () => { edComposing = true; });
scoreEl.addEventListener('compositionend', () => { edComposing = false; setTimeout(() => { if (scoreEl.isContentEditable && !document.querySelector<HTMLElement>('.bpop')) hashToBar(true); }, 0); });
document.addEventListener('selectionchange', () => {
  if (!scoreEl.isContentEditable) { edCaretEl = null; return; }
  const c: any = caretSpot(); if (!c) return;
  const prev = edCaretEl; edCaretEl = c.el;
  if (!prev?.isConnected || prev === c.el || !lyrDirty || edComposing || c.idx < 0 || document.querySelector<HTMLElement>('.bpop')) return;
  // A new empty line (Enter, above all at the end of the text) is not read yet: reading would drop it and the caret.
  if (!edText(c.el).trim()) return;
  const scr = []; for (let n = scoreEl; n; n = n.parentElement) if (n.scrollTop) scr.push([n, n.scrollTop]);
  if (!commitLyricEdits()) return;
  scr.forEach(([n, t]) => { n.scrollTop = t; });
  placeCaret(c.idx, c.off); edCaretEl = caretSpot()?.el || null;
  scr.forEach(([n, t]) => { n.scrollTop = t; });
});
function readEditedLines() {
  const lines: any[] = []; let cur: any = null;
  const nl = () => { cur = { raw: '', marks: [] }; lines.push(cur); };
  const walk = (node: any) => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { const t = ch.data.replace(/\ufeff/g, '').replace(/\n/g, ' ').replace(/\u00a0/g, ' '); if (!t && ch.data) continue; if (!cur) nl();
        // words typed after a dash: one space between the line's tag and them
        if (cur.dash && /\S/.test(t)) { cur.raw = cur.raw.trim() ? cur.raw.trimEnd() + ' ' + t.trimStart() : t.trimStart(); cur.dash = false; } else cur.raw += t;
        continue; }
      if (ch.nodeType !== 1) continue;
      if (ch.tagName === 'BR') { if (!cur) nl(); cur = null; continue; }
      if (ch.classList.contains('gtag')) { if (!cur) nl(); cur.raw += ch.dataset.prefix || ''; cur.pre = cur.raw.trim(); continue; }
      if (ch.classList.contains('stk')) continue;
      if (ch.classList.contains('rodash')) { if (!cur) nl(); cur.dash = true; if (ch.parentNode.classList.contains('ebar')) cur.emark = +ch.dataset.i; continue; }
      // a section's dash row: a line of the text only once something is typed on it
      if (ch.classList.contains('erow')) { const L = lines[lines.length - 1]; if (L) L.emark ??= +ch.dataset.seg; if (edText(ch).trim()) { nl(); walk(ch); } cur = null; continue; }
      if (ch.classList.contains('seg') && ch.dataset.i != null) { if (!cur) nl(); cur.marks.push({ pos: cur.raw.length, old: +ch.dataset.i }); walk(ch); continue; }
      if (ch.classList.contains('virt')) { cur = null; continue; }
      if (/^(DIV|P|LI)$/.test(ch.tagName)) { nl(); walk(ch); cur = null; continue; }
      walk(ch);
    }
  };
  walk(scoreEl);
  // A line whose words are gone: its voice goes too. Alone on a line, "[TB]" would set the voice of the lines below.
  for (const L of lines) if (L.pre && L.raw.trim() === L.pre) L.raw = '';
  while (lines.length && !lines[lines.length - 1].raw.trim()) lines.pop();
  return lines;
}
// Raw text (Edit): the whole text with its codes in front of each line or "|" part: times, "T+B=0:12" (a time for
// some parts only), "@3"/"@-" (score point links). Times show to 0.1 s; lines left as they were keep their exact data, and
// a changed line keeps a time's exact value while it still reads the same. Under a repeated section's label, one "="
// row per copied line holds that copy's codes ("0:47.2 ="), so the words are not written twice.
let rawOn = false, rawTa: any = null, rawBase = '';
function rawLyricLines(sc: Score | null | undefined, anchors: Anchor[]) {
  const md = lyricModel(sc!), lines = (sc!.text || '').split('\n'), brk = new Map(), codes = new Map();
  for (const [l, c] of sc!.breaks || []) { if (!brk.has(l)) brk.set(l, []); brk.get(l).push(c); }
  for (const b of brk.values()) b.sort((x: number, y: number) => x - y);
  const pieceOf = (li: number, ch: number) => li >= md.realCount ? Math.max(0, (md.lineSegs[li] || []).findIndex((sg: Seg) => sg.ch === ch)) : (brk.get(li) || []).filter((b: number) => b <= ch).length;
  const add = (li: number, ch: number | undefined, ord: number, s: string) => { if (li >= md.lines.length) return; const k = li + ':' + pieceOf(li, ch!); if (!codes.has(k)) codes.set(k, []); codes.get(k).push([ord, s]); };
  for (const a of ownOnly(anchors).sort((x, y) => x.t - y.t)) if (a.line != null && !(a.auto && a.t === 0)) add(a.line, a.ch, a.parts ? 1 : 0, (a.parts ? a.parts.split('').join('+') + '=' : '') + fmtTs(a.t));
  for (const l of sc!.links || []) add(l.line, l.ch, 2, l.point > 0 ? '@' + l.point : '@-');
  const cs = (k: string) => codes.get(k)?.sort((x: number[], y: number[]) => x[0] - y[0]).map((x: any[]) => x[1]).join(' ');
  const out = [];
  lines.forEach((line: string, li: number) => {
    // A section without words: its time and point stand on the line below, before a dash or its bar number (see foldDashes).
    if (md.emptySec.has(li)) { out.push(line.trim()); if (!md.ebar.has(li)) out.push(((cs(li + ':0') || '') + ' —').trim()); return; }
    if (md.ebarOf.has(li)) { out.push([cs(md.ebarOf.get(li) + ':0'), line.trim()].filter(Boolean).join(' ')); return; }
    const cuts = [0, ...(brk.get(li) || []), line.length], row = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const p = line.slice(cuts[k], cuts[k + 1]), c = cs(li + ':' + k);
      const body = c ? p.trim() : k === 0 ? p.replace(/\s+$/, '') : p.trim();
      row.push(c ? c + (body ? ' ' + body : '') : body);
    }
    out.push(row.join(' | '));
    for (const vl of md.repSec?.get(li)?.lines || []) out.push((md.lineSegs[vl] || [null]).map((_, k: number) => { const c = cs(vl + ':' + k); return c ? c + ' =' : '='; }).join(' | '));
  });
  if (md.segs[md.fin]) { const c = cs(END_LINE + ':0'); out.push(c ? c + ' ' + RAW_END : RAW_END); }
  return out;
}
// The last row, "(end)", holds the times of the end of the piece (the hidden line after the last words).
const RAW_END = '(end)';
function rawEnd(v: string) {
  const rows = v.split('\n'); let k = rows.length - 1; while (k >= 0 && !rows[k].trim()) k--;
  const m = k >= 0 && rows[k].match(/^(.*?)\(end\)\s*$/i);
  if (!m || (m[1].trim() && parseLyricLines([m[1] + ' x']).text.trim() !== 'x')) return { text: v, end: null };
  return { text: rows.slice(0, k).join('\n').replace(/\s+$/, ''), end: m[1].trim() };
}
const rawTextNow = () => { const t = timingsText(); return rawLyricLines(piece.score, piece.anchors).join('\n').replace(/\s+$/, '') + (t ? '\n\n' + T_HEAD + '\n' + t : ''); };
