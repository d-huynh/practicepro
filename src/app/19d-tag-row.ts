/* ---------- The second row of the text toolbar: the tools at the cursor (Dan 2026-12-30) ---------- */
// "+" adds a tag. Then, by where the caret is: Split and Join in the words; the bar's time and its tools in "[#17]"; the menu of
// the section on its label, which a right click on the label opens too. The help bar (19a) stays away for these two, unless "?" is on.
let tagHelp = false, tagRowKey = '';
const inTagRow = (id: string | null, closed: boolean) => closed && (id === 'bar' || (id === 'section' && !rawTa?.isConnected));
// Is the caret, or a selection, in the text? Also while a button has the focus.
const caretInText = () => rawTa?.isConnected ? true : scoreEl.isContentEditable && !!getSelection()?.rangeCount && scoreEl.contains(getSelection()!.anchorNode) && getSelection()!.anchorNode !== scoreEl;
// The line of the model the caret is on; -1 = none. Typing that isn't read yet can make it wrong for a moment (see settle).
const caretRow = () => { const c = caretSpot(); return c && c.idx >= 0 && !(c.el as HTMLElement).classList.contains('virt') ? c.idx : -1; };
// Reads what was typed, so rows and lines agree, and keeps the caret.
function settle() {
  const at = caretPlace(); closeBracketPop();
  if (at && !rawTa?.isConnected && commitLyricEdits()) { placeCaret(at.idx, at.off); edCaretEl = caretSpot()?.el || null; }
  return at;
}

/* A bar tag: which bar of the score it names, when that is played, and its meter and tempo there. */
interface TagBar { n: number; k: number; t: number | null; own: boolean; info: string }
function tagBarInfo(inner: string, line: string): TagBar | null {
  const m = inner.match(/\d+/); if (!m) return null;
  const n = +m[0], out: TagBar = { n, k: -1, t: null, own: false, info: '' }, { lv, sv } = viewsOf(piece);
  if (!sv || !lv || !hasBars(sv.score)) return { ...out, info: tx(sv ? 'No bars found in the PDF yet' : 'No PDF') };
  const nums = lineBarNums(model), found = scoreBars(sv.score), jumps = isLinked(piece) ? linkMaps(sv, lv.score, model).jumps : new Map<number, number>();
  const num = detectedBar({ n, seg: -1 }, nums, jumps, found), p = barsPlay() ? barsPlayed(true) : null, bars = p?.bars || barLine(sv.score);
  const k = num <= found.max ? bars.findIndex(b => b.num === num && !b.off) : -1; if (k < 0) return { ...out, info: tx('Not in the PDF') };
  const b = bars[k]; Object.assign(out, { k, info: [b.m, b.q ? tempoText(b.q, b.u) : ''].filter(Boolean).join(' · ') });
  if (!p) return out;
  // A bar sung more than once: the time that goes with this line.
  const row = rawTa?.isConnected ? -1 : caretRow(), li = row >= 0 ? row : model.lines.findIndex(l => l.trim() === line.trim());
  const lead = nums.find(x => x.li === li && x.n === n)?.seg, seg = lead ?? model.lineSegs[li]?.[0]?.index, at = seg == null ? null : lineTiming(seg)?.t ?? editBarTimes().get(seg) ?? null;
  const ts = spotTimes(p, { k, f: 0 });
  out.t = (at == null ? ts[0] : lead != null ? [...ts].sort((x, y) => Math.abs(x - at) - Math.abs(y - at))[0] : ts.find(x => x >= at - 200) ?? ts.at(-1)) ?? null;
  out.own = out.t != null && p.est[k].some(e => e.pt && Math.abs(e.t - out.t!) < 30);
  return out;
}
function stepBar(d: number) {
  const g = caretTag(true), m = g?.inner.match(/\d+/); if (!g || !m || (d < 0 && +m[0] < 1)) return;
  g.write('[' + g.inner.replace(/\d+[a-z]?/i, String(+m[0] + d)) + ']' + g.gap); tagBarSoon();
}
// Takes the tag at the caret out, with one of the spaces around it.
function dropTag() {
  const g = caretTag(true); if (!g) return;
  if (rawTa?.isConnected) {
    g.write(''); const v: string = rawTa.value, i = rawTa.selectionStart; if (/^(?:\s|$)/.test(v.slice(i - 1, i)) && v[i] === ' ') { rawTa.setRangeText('', i, i + 1, 'end'); rawTa.dispatchEvent(new Event('input')); }
    return tagBarSoon();
  }
  const row = settle()!.idx, L = readEditedLines(), tag = '[' + g.inner + ']', raw: string = L[row]?.raw || ''; if (!raw) return;
  // The same tag can stand on the line twice: the one the caret is in, counted from the start of the line.
  const nth = g.line.slice(0, g.at).split(tag).length; let i = -1; for (let q = 0; q < nth; q++) i = raw.indexOf(tag, i + 1); if (i < 0) return;
  const eat = /(?:^|\s)$/.test(raw.slice(0, i)) && /^\s/.test(raw.slice(i + tag.length)) ? 1 : 0, len = tag.length + eat;
  L[row] = { ...L[row], raw: raw.slice(0, i) + raw.slice(i + len), marks: L[row].marks.map((m: any) => m.pos > i ? { ...m, pos: Math.max(i, m.pos - len) } : m) };
  rewrite(L, row, g.at);
}
// Shows bar k in the PDF beside the text and lights it up for a moment. still: a bar that is in view already doesn't move.
function showBar(k: number, still = false) {
  const sc = viewsOf(piece).sv!.score, b = (barsPlay() && barsPlayed(true)?.bars || barLine(sc))[k], pt = b && barSpotPt(sc, b), pg = b && pageAt(compEl, b.n, pt); if (!pg?.offsetHeight) return false;
  compEl.querySelectorAll('.barflash').forEach((e: Element) => e.remove());
  const el = h('div', { class: 'barflash', 'aria-hidden': 'true', style: barBox(sc, b, pg, 0.006) }); pg.append(el); setTimeout(() => el.remove(), 1800);
  compUserScroll = Date.now(); const box = compMain.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (still && r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right) return true;
  glide(compMain, compMain.scrollTop + r.top - box.top - box.height * 0.35, compMain.scrollLeft + r.left + r.width / 2 - box.left - box.width / 2);
  return true;
}
// The PDF goes to the bar as the cursor comes into its tag (Dan 2026-12-30); the button in the main toolbar turns it off.
let tagShown = '';
const pdfBars = () => splitOn() && compPages() && hasBars(viewsOf(piece).sv?.score);
function followTag(at: string, k: number) {
  if (at === tagShown) return;
  if (at && k >= 0 && ls.get('tagScroll') && !showBar(k, true)) return;   // the page isn't there yet: when it is drawn
  tagShown = at;
}
$('#txFollowBtn').onclick = () => { ls.set('tagScroll', !ls.get('tagScroll')); tagShown = ''; tagBarSoon(); };
function timeTagBar(k: number, n: number) {
  const t = nowMs(); barRun = null; if (!recordBar(k)) return;
  refreshGutter(); renderComp(); tagBarSoon(); toast(tx('Bar {n}', { n }) + ' · ' + fmt(t, true) + '. ' + tx('Undo takes it back.'));
}

/* Changing whole rows of the text: L as readEditedLines gives them. One step of Undo. */
function rewrite(L: any[], row: number, off: number) {
  typing = [{ lines: null, at: caretPlace() }]; commitLyricEdits(L);
  scoreEl.focus({ preventScroll: true }); placeCaret(Math.min(row, edLines().length - 1), off); edCaretEl = caretSpot()?.el || null; tagBarSoon();
}

/* ---------- The menu of a section ---------- */
// From its first time (or the estimated one of its first bar) to where the next section starts.
function sectSpan(li: number): { t: number; end: number; est: boolean } | null {
  const est = editBarTimes(), start = new Map<number, { t: number; est: boolean }>(); let cur = -1;
  for (const l of model.order) {
    if (model.labels[l]) cur = l; if (cur < 0) continue;
    for (const sg of model.lineSegs[l] || []) { const own = lineTiming(sg.index)?.t, t = own ?? est.get(sg.index), s = start.get(cur); if (t != null && (!s || t < s.t)) start.set(cur, { t, est: own == null }); }
  }
  const s = start.get(li); if (!s) return null;
  const later = [...start.values()].map(x => x.t).filter(t => t > s.t + 500), fin = piece.anchors.find(a => a.line === END_LINE && a.t > s.t)?.t;
  return { ...s, end: later.length ? Math.min(...later) : fin ?? Math.round((audio.duration || 0) * 1000) };
}
const spanText = (s: ReturnType<typeof sectSpan>) => !s ? tx('No time yet') : (s.est ? '~' : '') + fmt(s.t, true) + (s.end > s.t ? ' – ' + fmt(s.end, true) + ' (' + fmt(s.end - s.t) + ')' : '');
// The tags of one kind in the rows of a section's label, and of the settings right below it, taken out.
function dropSetting(L: any[], li: number, kind: string) {
  for (let i = li; i < L.length && (i === li || model.marks[i]); i++) L[i] = { ...L[i], raw: L[i].raw.replace(MARK_RE, (a: string, x: string) => markOf(x)?.k === kind ? '' : a).replace(/\s{2,}/g, ' ').trim() };
}
// A label with another name (and short name; undefined = keeps its own). Names that would mean something else, such as "A", are written in full.
function relabel(line: string, name: string, short?: string) {
  const k = lineKind(line)!, [nm, tr] = [k.name.split('|')[0], k.name.split('|')[1]], sh = short ?? nm.match(/=\s*([^=]+)$/)?.[1].trim() ?? '';
  const core = name + (sh ? ' = ' + sh : '') + (tr ? ' | ' + tr.trim() : ''), as = (s: string) => line.replace(k.raw, () => '[' + s + ']'), plain = as(core), r = lineKind(plain);
  return r?.type === 'label' && r.name === core ? plain : as(dirWord('section') + ': ' + core);
}
const bareName = (l: string) => (lineKind(l)?.name || '').split('|')[0].replace(/\s*=\s*[^=]*$/, '').trim();
const repeatsOf = (li: number) => [...model.repSec].filter(([, r]) => r.src === li).map(([l]) => l).filter(l => bareName(model.lines[l]).toLowerCase() === bareName(model.lines[li]).toLowerCase());
const placeNames = (li: number) => { const l = model.labels.slice(0, model.realCount); return seriesNames(l.slice(0, li), l.slice(li + 1)); };
function nameSheet(li: number) {
  const old = bareName(model.lines[li]), lb = model.labels[li], short = lb.match(/=\s*([^=]{1,8})$/)?.[1].trim() || '', reps = repeatsOf(li), line = model.lines[li];
  showSheet(tx('Name of the section'), UI.SectionName, { name: old, short, names: placeNames(li), repeats: reps.length, save: (name: string, sh: string) => {
    closeSheet(); const L = readEditedLines(); if (L[li]?.raw.trim() !== line.trim() || (name === old && sh === short)) return;
    dropSetting(L, li, 'short'); L[li] = { ...L[li], raw: relabel(L[li].raw, name, sh) };
    for (const r of reps) L[r] = { ...L[r], raw: relabel(L[r].raw, name) };
    // "[= Chorus 1]" elsewhere means this section.
    if (name !== old) for (const x of L) if (lineKind(x.raw)) x.raw = x.raw.replace(MARK_RE, (a: string, s: string) => { const d = markOf(s) as any; return d?.k === 'same' && d.from?.toLowerCase() === old.toLowerCase() ? '[= ' + name + ']' : a; });
    rewrite(L, li, L[li].raw.length);
  } });
}
function sectMenu(row: number, btn: HTMLElement, at?: { x: number; y: number }) {
  settle(); const li = row, lb = model.labels[li]; if (!lb || li >= model.realCount) return;
  const name = labelDisp(lb), span = sectSpan(li), rep = model.repSec.get(li), same = !!model.secSet[li]?.same, items: any[] = [];
  if (span && barsPlay()) items.push([tx('Play from here'), () => playFrom(span.t + 5)], [tx('Loop this section'), () => loopSpan(span.t, span.end, name)], null);
  items.push([tx('Name and short name…'), () => nameSheet(li)]);
  if (rep) items.push([tx('Same times as {name}', { name: labelDisp(model.labels[rep.src]) }), () => {
    const L = readEditedLines(); if (same) dropSetting(L, li, 'same'); else L[li] = { ...L[li], raw: L[li].raw.trimEnd() + ' [=]' }; rewrite(L, li, L[li].raw.length);
  }, same]);
  else { const secs = copySections(), me = secs.find(s => s.lines.length && s.lines[0] > li && !model.labels.slice(li + 1, s.lines[0]).some(Boolean)); if (me && secs.some(s => s !== me && s.src.length)) items.push([tx('Same times as…'), () => copyTimingsSheet(me)]); }
  if (piece.tracks.length > 1 || model.secTracks[li]) items.push([tx('Only for some tracks…'), () => sectionTracksSheet(li, model.lines[li].trim())]);
  items.push(null, [rep ? tx('Remove this repeat') : tx('Remove the label, keep the words'), () => { const L = readEditedLines(); L.splice(li, 1); rewrite(L, li, 0); toast(tx('“{name}” removed.', { name }) + ' ' + tx('Undo takes it back.')); }]);
  closeToolMenu(); toolMenu(btn, items, name + ' · ' + spanText(span), at); $('#toolMenu')?.setAttribute('aria-label', tx('Section {name}', { name }));
}
scoreEl.addEventListener('contextmenu', (e: UiEvent) => {
  if (!lyricEditable() || rawTa?.isConnected) return;
  const el = (e.target === scoreEl ? caretSpot()?.el as HTMLElement : e.target.closest?.('.sect, .mline')) as HTMLElement | null; if (!el || el.parentNode !== scoreEl || el.classList.contains('virt')) return;
  if (lineKind(edText(el))?.type !== 'label') return;
  const row = edLines().indexOf(el); if (row < 0) return; e.preventDefault();
  if (e.pointerType === 'touch') getSelection()?.collapseToStart();   // Android selects the word under a long tap first
  sectMenu(row, el, { x: e.clientX, y: e.clientY });
});

/* ---------- "+": adds a tag at the caret ---------- */
// back: how far the caret stands before the end of what was added. done: the tag is complete, so it is read at once.
function putTag(at: { idx: number; off: number }, tag: string, done = true, back = 0) {
  const raw = !!rawTa?.isConnected; let b = '', a = '';
  if (raw) { rawTa.focus({ preventScroll: true }); rawTa.setSelectionRange(at.off, at.off); } else { scoreEl.focus({ preventScroll: true }); placeCaret(at.idx, at.off); }
  // Behind a tag, never inside it.
  const rest = caretTag(true); if (rest?.closed && rest.rest) { at = { ...at, off: at.off + rest.rest }; if (raw) rawTa.setSelectionRange(at.off, at.off); else placeCaret(at.idx, at.off); }
  if (raw) { b = rawTa.value.slice(0, at.off); a = rawTa.value.slice(at.off); } else { const c = caretLine(); b = (c?.before || '').replace(/\ufeff/g, ''); a = (c?.after || '').replace(/\ufeff/g, ''); }
  // Inside a word a bar number stands without spaces: "nah[#16]n".
  const inWord = /[\p{L}\p{N}]$/u.test(b) && /^[\p{L}\p{N}]/u.test(a) && /^\[#/.test(tag), pre = !inWord && /\S$/.test(b) ? ' ' : '', post = tag.endsWith(']') && !inWord && /^\S/.test(a) ? ' ' : '', s = pre + tag + post; back += post.length;
  if (raw) { rawStep('new'); rawTa.setRangeText(s, at.off, at.off, 'end'); rawTa.selectionStart = rawTa.selectionEnd = at.off + s.length - back; rawTa.dispatchEvent(new Event('input')); return tagBarSoon(); }
  typeStep('new'); document.execCommand('insertText', false, s); closeBracketPop(); lyrDirty = true;
  const c = caretSpot(); if (!c) return; const off = c.off - back;
  if (done) commitLyricEdits();
  placeCaret(c.idx, off); edCaretEl = caretSpot()?.el || null; syncTextUndo(); tagBarSoon();
}
// The bar after the last one written above.
function nextBarNum(at: { idx: number; off: number }) {
  const rows = rawTa?.isConnected ? rawTa.value.slice(0, at.off).split('\n') : edLines().slice(0, at.idx + 1).map((el, i) => { const t = edText(el as HTMLElement); return i < at.idx ? t : t.slice(0, at.off); });
  for (const r of rows.reverse()) { const l = [...r.matchAll(MARK_RE)].map(m => markOf(m[1])).filter(d => d?.k === 'bar'); if (l.length) return parseInt(l.at(-1)!.text, 10) + 1; }
  return 1;
}
// A label on a row of its own above the line of the caret.
function putSection(at: { idx: number; off: number }, name: string, short = '') {
  const core = name + (short ? ' = ' + short : ''), k = lineKind('[' + core + ']'), tag = k?.type === 'label' && k.name === core ? '[' + core + ']' : '[' + dirWord('section') + ': ' + core + ']';
  if (rawTa?.isConnected) {
    const v: string = rawTa.value, i = v.lastIndexOf('\n', at.off - 1) + 1, e = v.indexOf('\n', i), empty = !v.slice(i, e < 0 ? v.length : e).trim(), s = (i > 0 && v.slice(0, i - 1).split('\n').at(-1)!.trim() ? '\n' : '') + tag + (empty ? '' : '\n');
    rawTa.focus({ preventScroll: true }); rawStep('new'); rawTa.setRangeText(s, i, i, 'end'); rawTa.dispatchEvent(new Event('input')); return tagBarSoon();
  }
  const L = readEditedLines(); while (L.length <= at.idx) L.push({ raw: '', marks: [] });
  let i = at.idx; while (i > 0 && model.joinPrev[i]) i--;
  const empty = !L[i].raw.trim(), inBlk = !empty && model.lineParts[i] && !model.prefixEnd[i] && !model.tagAt[i] && !model.inhPart[i];
  const add = [...(i > 0 && L[i - 1].raw.trim() ? [''] : []), tag + (inBlk ? ' [' + (model.voiceLbl[i] || partsLabel(model.lineParts[i])) + ']' : '')].map(raw => ({ raw, marks: [] }));
  L.splice(i, empty ? 1 : 0, ...add); rewrite(L, i + add.length - 1, tag.length);
}
function putVoice(at: { idx: number; off: number }, v: string) {
  if (!rawTa?.isConnected) return putTag(at, '[' + v + ']' + (edText(edLines()[at.idx] as HTMLElement).trim() ? '' : ' '), false);
  // In the view with the codes: before the words, after times and "@3", in place of the voice the line had.
  const s: string = rawTa.value, i = s.lastIndexOf('\n', at.off - 1) + 1, row = s.slice(i).split('\n')[0], n = row.match(/^(?:\s*(?:(?:[SATB+]+=)?\d+:\d\d(?:\.\d+)?|@(?:\d+|-))(?=\s))*\s*/)![0].length, was = row.slice(n).match(/^\[([^\[\]]+)\]\s+/), cut = was && voiceOf(was[1].trim()) ? was[0].length : 0;
  rawTa.focus({ preventScroll: true }); rawStep('new'); rawTa.setRangeText('[' + v + '] ', i + n, i + n + cut, 'end'); rawTa.dispatchEvent(new Event('input')); tagBarSoon();
}
$('#txAddBtn').onclick = () => {
  const btn = $('#txAddBtn'); if ($('#toolMenu')) return closeToolMenu();
  const at = caretInText() ? settle() : null; if (!at) return noCaret();
  const sub = (title: string, l: any[]) => toolMenu(btn, l, title), raw = !!rawTa?.isConnected;
  const chip = raw ? null : edLines()[at.idx]?.querySelector(':scope.line > .gtag button.pchip') as HTMLElement | null | undefined;
  toolMenu(btn, [
    [dirWord('voice'), () => chip ? chip.click() : sub(tx('Who sings from here on?'), ['All', 'S', 'A', 'T', 'B', ...usedMixes().map(partsLabel)].map(v => [v === 'All' ? tx('All') : v, () => putVoice(at, v)]))],
    [dirWord('bar'), () => putTag(at, '[#' + nextBarNum(at) + ']')],
    [dirWord('section'), () => {
      const names = raw ? seriesNames([], []) : sectionNames(model, at.idx);
      sub(tx('A new section above this line'), [...names.map(n => [n, () => putSection(at, n)]), null, [tx('Another name…'), () => showSheet(tx('New section'), UI.SectionName, { name: '', short: '', names, save: (n: string, s: string) => { closeSheet(); putSection(at, n, s); } })]]);
    }],
    [dirWord('note'), () => putTag(at, '[! ]', false, 1)],
    [dirWord('dynamic'), () => sub(tx('Dynamics and tempo'), ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'cresc.', 'dim.', 'rit.', 'a tempo'].map(d => [d, () => putTag(at, '[' + d + ']')]))],
    [dirWord('key'), () => putTag(at, '[' + dirWord('key') + ': ', false)],
  ]);
};

/* ---------- Drawing the row ---------- */
function syncTagRow() {
  const fb = $('#txFollowBtn'); fb.hidden = !piece || $('#txCtx').hidden || !pdfBars(); fb.setAttribute('aria-pressed', String(!!ls.get('tagScroll')));
  if (!piece || $('#txCtx').hidden) { tagShown = ''; return; }
  const raw = !!rawTa?.isConnected, on = caretInText(), g = on ? caretTag(true) : null, id = g?.closed ? tagIdAt(g.inner, true, g.line, g.at) : null, kind = inTagRow(id, !!g?.closed) ? id! : on ? 'words' : '';
  const row = raw || !on ? -1 : caretRow(), text = row >= 0 ? edText(edLines()[row] as HTMLElement).trim() : '', words = kind === 'words' && (raw || (!!text && !lineKind(text)));
  $('#txAddBtn').disabled = !on;
  for (const s of ['#txSplitBtn', '#txJoinBtn']) { $(s).hidden = kind !== 'words'; $(s).disabled = !words; }
  const x = kind === 'bar' ? tagBarInfo(g!.inner, g!.line) : null, span = kind === 'section' && !lyrDirty ? sectSpan(row) : null, pdf = !!x && x.k >= 0 && splitOn() && compPages();
  followTag(pdf ? [row, g!.at, x!.k].join() : '', x?.k ?? -1);
  const key = JSON.stringify([kind, x, pdf, span, kind === 'section' && text, tagHelp, barsPlay()]); if (key === tagRowKey && $('#txTag').isConnected) return; tagRowKey = key;
  const box = $('#txTag'); box.hidden = kind === 'words'; box.textContent = '';
  const ico = (n: string) => { const s = document.createElement('span'); s.style.display = 'contents'; s.innerHTML = `<svg class="ti" aria-hidden="true"><use href="#i-${n}"/></svg>`; return s; };
  const btn = (label: any[], title: string, fn: (e: UiEvent) => void, more: any = {}) => h('button', { type: 'button', class: 'btn', title, onclick: fn, ...more }, ...label);
  const named = (i: string, label: string, title: string, fn: () => void, more: any = {}) => btn([ico(i), h('span', { class: 'tl' }, label)], title, fn, { 'aria-label': label, ...more });
  const help = () => btn(['?'], tx('What this tag does'), () => { tagHelp = !tagHelp; tagRowKey = ''; tagBarSoon(); }, { class: 'btn icon', 'aria-label': tx('What this tag does'), 'aria-pressed': String(tagHelp) });
  if (!kind) return box.append(h('span', { class: 'info' }, tx('Tap into the text for its tools.')));
  if (kind === 'section') return box.append(btn([labelDisp(lineKind(text)?.name.split('|')[0].trim() || '') + ' ▾'], tx('What you can do with this section'), e => { if ($('#toolMenu')) closeToolMenu(); else sectMenu(caretRow(), e.currentTarget as HTMLElement); }, { id: 'txSectBtn', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }), h('span', { class: 'info' }, spanText(span)), h('span', { class: 'tsp' }), help());
  if (!x) return;
  const t = x.t;
  box.append(...[
    h('span', { class: 'barstep' }, btn(['‹'], tx('One bar earlier'), () => stepBar(-1), { 'aria-label': tx('One bar earlier'), disabled: x.n < 1 }), h('b', null, h('span', { class: 'barw' }, dirWord('bar') + ' '), String(x.n)), btn(['›'], tx('One bar later'), () => stepBar(1), { 'aria-label': tx('One bar later') })),
    t == null ? null : btn(['▶ ' + (x.own ? '' : '~') + fmt(t, true)], x.own ? tx('Play from this bar') : tx('Play from this bar; its time is worked out from the bars around it'), () => playFrom(t + 5)),
    x.info ? h('span', { class: 'info' + (x.k >= 0 ? ' barinfo' : '') }, x.info) : null, h('span', { class: 'tsp' }),
    pdf ? named('bar', tx('Show'), tx('Show this bar in the PDF'), () => showBar(x.k)) : null,
    x.k >= 0 && barsPlay() ? named('target', tx('Time'), tx('Give this bar the time playing now'), () => timeTagBar(x.k, x.n)) : null,
    named('trash', tx('Remove'), tx('Remove this bar number'), dropTag), help()].filter(e => !!e) as HTMLElement[]);
}
