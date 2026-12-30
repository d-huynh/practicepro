/* ---------- How tags look while the text is edited ---------- */
// Dan 2026-12-30: tags are small labels (.mk-e in app.css), their brackets faded until the caret is in the tag. The brackets
// stay plain text of the label, one text node with the rest; only a CSS highlight colours them. Browsers without highlights
// show them like the rest of the tag.
const tagHl: any = (() => { const H = (window as any).Highlight, reg = (CSS as any).highlights; if (!H || !reg) return null; const x = new H(); reg.set('tagbr', x); return x; })();
const caretMark = () => { const s = getSelection(); return s?.rangeCount && s.isCollapsed ? (s.anchorNode?.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode as Element | null)?.closest?.('.mk-e') || null : null; };
function syncTagLook() {
  if (!tagHl) return;
  tagHl.clear(); if (!scoreEl.isContentEditable) return;
  const on = scoreEl.contains(document.activeElement) ? caretMark() : null;
  for (const el of scoreEl.querySelectorAll('.mk-e:not(.open)')) {
    const n = el.firstChild as Text | null; if (el === on || n?.nodeType !== 3 || n.length < 2) continue;
    for (const i of [0, n.length - 1]) tagHl.add(new StaticRange({ startContainer: n, startOffset: i, endContainer: n, endOffset: i + 1 }));
  }
}
// Typing right behind or in front of a tag lands inside its label: those letters move out into the words. A tag that lost a
// bracket looks like words until it is whole again.
function tidyTags() {
  const c = caretSpot(); if (!c) return;
  plainTyping(c.el as HTMLElement);
  const s = getSelection()!; let node: Node = s.anchorNode!, off = s.anchorOffset, moved = false;
  for (const el of (c.el as HTMLElement).querySelectorAll<HTMLElement>('.mk-e')) {
    const t = el.firstChild as Text | null; if (el.childNodes.length !== 1 || t?.nodeType !== 3) { el.classList.add('open'); continue; }
    // the "]" typed again can land in the words behind the label
    const nx = el.nextSibling as Text | null;
    if (/^\[[^\[\]]+$/.test(t.data) && nx?.nodeType === 3 && nx.data[0] === ']') { const at = node === nx ? off : -1; nx.data = nx.data.slice(1); t.data += ']'; if (at >= 0) { if (at <= 1) { node = t; off = t.length; } else off = at - 1; moved = true; } }
    const m = t.data.match(/^([^\[\]]*)(\[[^\[\]]+\])([^\[\]]*)$/); el.classList.toggle('open', !m); if (!m) continue;
    const [, pre, tag, post] = m; if (!pre && !post) continue;
    const at = node === t ? off : -1;
    if (post) { const x = document.createTextNode(post); el.after(x); if (at > pre.length + tag.length) { node = x; off = at - pre.length - tag.length; } }
    if (pre) { const x = document.createTextNode(pre); el.before(x); if (at >= 0 && at <= pre.length) { node = x; off = at; } }
    t.data = tag; if (node === t) off = Math.max(0, at - pre.length);
    moved = true;
  }
  if (moved) { const r = document.createRange(); r.setStart(node, off); caretAt(r); }
}
// Where a tag was deleted, browsers go on typing in its look (<font>, <b>, <span style>): only the letters stay.
function plainTyping(row: HTMLElement) {
  const junk = [...row.querySelectorAll<HTMLElement>('font, b, i, u, span[style]:not([class])')].filter(x => x.isContentEditable && !x.closest('.gtag, .stk, .bk, .lk, .rodash')); if (!junk.length) return;
  const s = getSelection()!, n = s.anchorNode!, off = s.anchorOffset;
  for (const x of junk) x.replaceWith(...x.childNodes);
  if (n.nodeType === 3 && n.isConnected) { const r = document.createRange(); r.setStart(n, off); caretAt(r); }
  row.normalize();   // the caret stays where it is
}
scoreEl.addEventListener('input', (e: UiEvent) => { if (scoreEl.isContentEditable && !e.isComposing && !edComposing) tidyTags(); });
scoreEl.addEventListener('compositionend', () => setTimeout(() => { if (scoreEl.isContentEditable && !edComposing) tidyTags(); }, 0));

// The </> view: a textarea can't colour its text, so the same text lies behind it with the tags coloured, and the
// textarea's own letters are see-through. If the two ever wrap differently, the textarea shows its text itself.
function paintRaw() {
  const box = rawTa?.parentElement, back = box?.querySelector('.rawpaint') as HTMLElement | null; if (!box || !back) return;
  const v: string = rawTa.value, out: (Node | string)[] = []; let last = 0;
  for (const m of v.matchAll(MARK_RE)) {
    const d = markOf(m[1]), who = d ? null : voiceOf(m[1]); if (!d && !who) continue;
    out.push(v.slice(last, m.index), h('span', { class: 'rt rt-' + (d ? d.k : 'voice'), 'data-v': who?.p }, m[0])); last = m.index + m[0].length;
  }
  back.replaceChildren(...out, v.slice(last) + '\u200b');   // the last, empty line counts too
  box.classList.add('painted');
  if (rawTa.isConnected && rawTa.style.height) box.classList.toggle('painted', Math.abs(back.scrollHeight - rawTa.scrollHeight) < 6);
}
