/* ---------- The tag at the caret: what it does, and keys to pick from ---------- */
// Dan 2026-12-22: with the caret in a tag, a small bar at the bottom of the text says what the tag is. In "[Key: …]" it
// also offers keys: "##" two sharps, "bb" two flats, "D" the keys on D. Works in the text editor and the </> view.
const TAG_HELP: Record<string, [string, string, string?]> = {   // directive id -> what it does, a value, the short form
  section: ['Starts a section. With no words below it, it repeats the earlier section of that name.', 'Gloria', '[Gloria]'],
  voice: ['Who sings. On a line of its own it counts for the lines below, before words only for that line.', 'T+B', '[T+B]'],
  bar: ['Bar number, shown in the left margin.', '17', '[#17]'],
  mark: ['Rehearsal letter. On a line of its own it starts a section.', 'B', '[#B]'],
  key: ['The key, or a key change. On a line of its own it can take a time, where the recording plays it.', 'G'],
  pitch: ['Starting note. On a line of its own it starts a section and can take a time, where the recording plays it.', 'D'],
  dynamic: ['How loud to sing, from ppp to fff.', 'mf', '[mf]'],
  direction: ['How to sing, shown in italics.', 'softly', '[~ softly]'],
  note: ['A note to the singers.', '…', '[! …]'],
  same: ['This repeat keeps the times of the section named here, or of the first one.', '…', '[=]'],
  time: ['Goes together with the line above, with one time for both.', 'above', '[+]'],
  last: ['A section without words gets a button that plays its last seconds.', '8s', '[last 8s]'],
  short: ['Short name of the section on the section tabs, up to 8 characters.', 'Gl', '[Gloria = Gl]'],
  tracks: ['The section is only for those tracks.', 'Bass, Tenor', '[Gloria | Bass, Tenor]'],
};
const MARK_IDS: Record<string, string> = { reh: 'mark', dyn: 'dynamic', dir: 'direction', with: 'time' };
// Which directive "[inner]" is, where it stands in its line; '' = the app shows it as written, null = not known yet.
function tagIdAt(inner: string, closed: boolean, line: string, at: number): string | null {
  const s = inner.trim(), nm = s.match(/^([^:]{1,30}?)(?:\.[a-z]{2})?\s*:/i), named = nm && DIR_NAMES.get(nm[1].trim().toLowerCase());
  if (named) return named;
  if (!closed) return s[0] === '!' ? 'note' : s[0] === '~' ? 'direction' : /^#\s*\d/.test(s) ? 'bar' : /^#\s*[a-z]/i.test(s) ? 'mark' : null;
  const raw = '[' + inner + ']', kind = lineKind(line), d = markOf(inner);
  if (kind?.type === 'label' && kind.raw === raw && !/^(?:reh|pitch)$/.test(d?.k || '')) return 'section';
  if (d) return MARK_IDS[d.k] || d.k;
  return voiceOf(s) && (kind || leadVoice(line)?.i === at) ? 'voice' : '';
}
// The keys in the order of their signs: [major, minor] for 0–7 sharps, then 1–7 flats, in the editor's language.
const KEY_TABLE = (() => {
  const en = ['C A', 'G E', 'D B', 'A F#', 'E C#', 'B G#', 'F# D#', 'C# A#', 'F D', 'Bb G', 'Eb C', 'Ab F', 'Db Bb', 'Gb Eb', 'Cb Ab'];
  const de = ['C a', 'G e', 'D h', 'A fis', 'E cis', 'H gis', 'Fis dis', 'Cis ais', 'F d', 'B g', 'Es c', 'As f', 'Des b', 'Ges es', 'Ces as'];
  const UK: any = { C: 'до', D: 'ре', E: 'мі', F: 'фа', G: 'соль', A: 'ля', B: 'сі' };
  const uk = (n: string) => UK[n[0]] + (n[1] === '#' ? '-дієз' : n[1] ? '-бемоль' : '');
  return en.map((pair, i) => pair.split(' ').map((n, minor) => {
    const name = `${n} ${minor ? 'minor' : 'major'}`;
    return { signs: i < 8 ? i : 7 - i, order: n.length * 2 + minor, en: name, name: PPI.lang === 'de' ? `${de[i].split(' ')[minor]}-${minor ? 'Moll' : 'Dur'}` : PPI.lang === 'uk' ? `${uk(n)} ${minor ? 'мінор' : 'мажор'}` : name };
  }));
})();
// "##", "♯♯", "2#" -> 2; "bb", "2b" -> -2; anything else (also "B" and "Bb", which are notes) -> null.
function keySigns(v: string) {
  const s = v.replace(/\s+/g, ''), n = s.match(/^([1-7])([#♯b♭])$/), m = s.match(/^(?:[#♯]{1,7}|[b♭]{1,7})$/);
  const c = n ? +n[1] : m ? s.length : 0; return c ? (/[#♯]/.test(s) ? c : -c) : null;
}
function keyChoices(v: string) {
  const n = keySigns(v); if (n != null) return KEY_TABLE.find(p => p[0].signs === n)!;
  const fold = (x: string) => x.toLowerCase().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[\s-]+/g, ''), q = fold(v);
  if (!q) return KEY_TABLE[0];
  const all = KEY_TABLE.flat().sort((a, b) => a.order - b.order);   // plain notes first, major before minor
  for (const k of ['name', 'en'] as const) { if (all.some(x => fold(x[k]) === q)) return []; const l = all.filter(x => fold(x[k]).startsWith(q)); if (l.length) return l.slice(0, 6); }
  return [];
}
// The tag the caret is in: {inner, closed, line, at, rest: from the caret to its end} and how to write another one in its place.
// any: also while something else has the focus, such as a button.
function caretTag(any = false) {
  if (rawTa?.isConnected) {
    if ((!any && document.activeElement !== rawTa) || rawTa.selectionStart !== rawTa.selectionEnd) return null;
    const v = rawTa.value, i = rawTa.selectionStart, ls0 = v.lastIndexOf('\n', i - 1) + 1, le = v.indexOf('\n', i), row = v.slice(ls0, le < 0 ? v.length : le);
    // times and "@3" in front of the line are not part of its text
    const codes = row.match(/^(?:\s*(?:(?:[SATB+]+=)?\d+:\d\d(?:\.\d+)?|@(?:\d+|-))(?=\s))*\s*/)![0].length;
    const g = tagSpan(row, i - ls0); if (!g || g.a < codes) return null;
    return { ...g, line: row.slice(codes), at: g.a - codes, rest: g.b - (i - ls0), write: (s: string) => { rawStep('new'); rawTa.setRangeText(s, ls0 + g.a, ls0 + g.b, 'end'); rawTa.dispatchEvent(new Event('input')); rawTa.focus({ preventScroll: true }); } };
  }
  if (mode !== 'sync' || !scoreEl.isContentEditable || (!any && !scoreEl.contains(document.activeElement))) return null;
  const c = caretLine(); if (!c) return null;
  const node: any = c.node, g = tagSpan(node.data, c.off); if (!g) return null;
  return { ...g, line: (c.before + c.after).replace(/\ufeff/g, ''), at: c.before.replace(/\ufeff/g, '').length - (c.off - g.a), rest: g.b - c.off, write: (s: string) => {
    typeStep('new'); node.data = node.data.slice(0, g.a) + s + node.data.slice(g.b);
    const r = document.createRange(); r.setStart(node, g.a + s.length); caretAt(r); lyrDirty = true;
    // read at once, so the tag shows in place; the caret stays behind it
    const at = caretSpot(); commitLyricEdits();
    if (at) { scoreEl.focus({ preventScroll: true }); placeCaret(at.idx, at.off); edCaretEl = caretSpot()?.el || null; }
  } };
}
// The bracket around offset i of s (right behind its "]" counts). Not closed yet: it runs to the caret.
function tagSpan(s: string, i: number) {
  const behind = s[i - 1] === ']', a = s.lastIndexOf('[', i - (behind ? 2 : 1)); if (a < 0 || a >= i) return null;
  if (/[\]\n]/.test(s.slice(a, behind ? i - 1 : i))) return null;
  const m = behind ? i - 1 : s.slice(i).search(/[\[\]\n]/) + i, closed = m >= i - 1 && s[m] === ']', end = closed ? m : i;
  return { a, b: closed ? m + 1 : i, gap: !closed && /^[^\s\[\]\ufeff]/.test(s.slice(i)) ? ' ' : '', inner: s.slice(a + 1, end).replace(/\u00a0/g, ' ').replace(/\ufeff/g, ''), closed };
}
let tagBar: HTMLElement | null = null, tagSoon = 0;
const closeTagBar = () => { tagBar?.remove(); tagBar = null; };
const tagBarSoon = () => { if (!tagSoon) tagSoon = requestAnimationFrame(() => { tagSoon = 0; showTagBar(); }); };
function showTagBar() {
  // While the "[" suggestions are open they say what there is to pick.
  const g = document.querySelector('.bpop') || edComposing ? null : caretTag(), id = g ? tagIdAt(g.inner, g.closed, g.line, g.at) : null;
  syncTagRow(); syncTagLook();
  if (!g || id == null || (!tagHelp && inTagRow(id, g.closed))) return closeTagBar();
  if (!tagBar) { tagBar = h('div', { class: 'tagbar', role: 'group', 'aria-label': tx('About this tag') }); tagBar!.addEventListener('pointerdown', e => e.preventDefault()); document.body.append(tagBar!); }
  const bar = tagBar!, help = TAG_HELP[id];
  bar.textContent = '';
  if (help) {
    const full = `[${dirWord(id)}: ${id === 'time' ? ({ de: 'oben', uk: 'вище' } as any)[PPI.lang] || 'above' : help[1]}]`;
    bar.append(h('p', null, h('b', null, dirWord(id)), ' ', tx(help[0]), ' ', h('span', { class: 'tagbar-x' }, help[2] ? tx('{full} or {short}', { full, short: help[2] }) : full)));
  } else bar.append(h('p', null, h('b', null, tx('Not a tag')), ' ', tx('The app doesn’t know this one, so singers see it as written.')));
  if (id === 'bar' && g.closed) { const x = tagBarInfo(g.inner, g.line); if (x?.info) bar.append(h('p', null, x.info)); }   // on a phone the row has no room for it
  let pop = false;
  if (id === 'key' && /:/.test(g.inner)) {
    const v = g.inner.slice(g.inner.indexOf(':') + 1).trim(), signs = keySigns(v), list = keyChoices(v);
    if (!v) bar.append(h('p', { class: 'tagbar-x' }, tx('Type # or b once for every sharp or flat, or the first letter of the key.')));
    if (list.length) bar.append(h('div', { class: 'bpop-r', role: 'listbox', 'aria-label': tx('Keys') }, list.map(k => h('button', { type: 'button', class: 'bpop-b', role: 'option', onclick: () => pickKey(k.name) },
      keyName(k.name), h('span', { class: 'bpop-s' }, k.signs ? ` ${Math.abs(k.signs)}${k.signs > 0 ? '♯' : '♭'}` : ' ♮')))));
    bar.dataset.pick = signs != null ? '1' : '';
    pop = !!list.length && (!g.closed || signs != null);
  } else bar.dataset.pick = '';
  // At the bottom of the text, above the keyboard; keys being typed show at the caret, like the "[" suggestions.
  const vv = window.visualViewport, vh = vv ? vv.height + vv.offsetTop : innerHeight, box = main.getBoundingClientRect(), cr = rawTa?.isConnected ? null : caretRect();
  const w = Math.min(box.width - 16, pop && cr ? 360 : 560); bar.style.width = w + 'px';
  const hgt = bar.offsetHeight, low = Math.min(box.bottom, vh) - hgt - 8;
  let x = box.left + (box.width - w) / 2, y = low;
  if (cr && pop) { x = Math.max(box.left + 8, Math.min(box.right - w - 8, cr.left - 20)); y = cr.bottom + 6 + hgt > vh - 8 ? Math.max(8, cr.top - hgt - 6) : cr.bottom + 6; }
  else if (cr && cr.bottom > low - 4) y = Math.max(box.top + 8, Math.min(low, cr.top - hgt - 10));   // never over the line itself
  bar.style.left = x + 'px'; bar.style.top = y + 'px';
}
function caretRect() {
  const sel = getSelection(); if (!sel?.rangeCount) return null;
  const r = sel.getRangeAt(0).getBoundingClientRect(); return r.height ? r : (sel.anchorNode?.parentElement?.getBoundingClientRect() || null);
}
function pickKey(name: string) {
  const g = caretTag(); if (!g || !g.inner.includes(':')) return;
  g.write('[' + g.inner.slice(0, g.inner.indexOf(':') + 1).trim() + ' ' + name + ']' + g.gap); tagBarSoon();
}
for (const ev of ['selectionchange', 'input', 'keyup', 'click', 'focusin', 'focusout']) document.addEventListener(ev, e => { if ((e as KeyboardEvent).key !== 'Escape') tagBarSoon(); });
for (const ev of ['resize', 'scroll']) window.visualViewport?.addEventListener(ev, tagBarSoon);
main.addEventListener('scroll', () => { if (tagBar) tagBarSoon(); }, { passive: true });
// Enter or Tab after "##" takes the first key; Escape puts the bar away until the caret moves.
document.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (tagSoon && (e.key === 'Enter' || e.key === 'Tab')) { cancelAnimationFrame(tagSoon); tagSoon = 0; showTagBar(); }   // typed faster than the bar is drawn
  if (!tagBar) return;
  if (e.key === 'Escape') { e.preventDefault(); closeTagBar(); }
  else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && tagBar.dataset.pick && caretTag()) { e.preventDefault(); e.stopPropagation(); tagBar.querySelector<HTMLElement>('.bpop-b')?.click(); }
}, true);
