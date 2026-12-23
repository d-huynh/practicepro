/* ---------- Alternative verses ---------- */
// Verses are blocks of lines separated by blank lines. A block with no timings that follows a timed
// block reuses that block's timings (preferring one with the same number of lines).
function verseInfo(md: TextModel, anchors: Anchor[]) {
  const blocks: any[] = []; let cur: any = null;
  const labelled = md.labels.some(Boolean);
  md.order.forEach((li: number) => {
    if (labelled) {
      if (md.labels[li]) { cur = { lines: [], alts: [], name: md.labels[li] }; blocks.push(cur); return; }
      if (md.virt.has(li)) cur.virtual = true;
      if (md.lineSegs[li].length && !md.lineSegs[li][0].mark) { if (!cur) { cur = { lines: [], alts: [], name: '' }; blocks.push(cur); } cur.lines.push(li); }
      return;
    }
    // older pieces without labels: blank lines separate verses
    if (md.lineSegs[li].length && !md.lineSegs[li][0].mark) { if (!cur) { cur = { lines: [], alts: [] }; blocks.push(cur); } cur.lines.push(li); } else if (md.partLbl?.[li] == null && !md.marks?.[li]) cur = null;
  });
  for (let k = blocks.length - 1; k >= 0; k--) if (!blocks[k].lines.length) blocks.splice(k, 1);
  const timed = new Set(anchors.map((a: Anchor) => a.line).filter(x => x != null));
  const stem = (b: any) => b.name ? secStem(b.name) : '';
  blocks.forEach(b => b.timed = b.lines.some((l: number) => timed.has(l)));
  blocks.forEach((b, i) => {
    if (b.timed || b.virtual) return;
    let base = null;
    const tests = [(x: any) => stem(x) === stem(b) && x.lines.length === b.lines.length, (x: any) => stem(x) === stem(b), (x: any) => x.lines.length === b.lines.length, () => true];
    for (const ok of tests) { for (let j = i - 1; j >= 0 && !base; j--) if (blocks[j].timed && !blocks[j].virtual && ok(blocks[j])) base = blocks[j]; if (base) break; }
    if (base) { base.alts.push(b); b.base = base; b.verse = base.alts.length; }
  });
  const tCount = 1 + Math.max(0, ...blocks.filter(b => b.timed).map(b => b.alts.length));
  // From the text alone (no timings needed): the [Verse] sections, else the most repeated section name, else the blocks.
  const real = blocks.filter(b => !b.virtual), per = new Map();
  for (const b of real) { const k = stem(b); if (k || !labelled) per.set(k, (per.get(k) || 0) + 1); }
  const textCount = per.has('verse') ? per.get('verse') : Math.max(1, ...per.values());
  // Once lines have timings, they decide (untimed blocks reuse the timed ones as later verses); before that, the text.
  // The editor can set the number by hand (piece.verseCount).
  const set = Number.isInteger(piece?.verseCount) && piece.verseCount! > 0 ? piece.verseCount : 0;
  const anyTimed = blocks.some(b => b.timed), count = set || (anyTimed ? tCount : textCount);
  const blockOfLine = new Map(); blocks.forEach(b => b.lines.forEach((l: any) => blockOfLine.set(l, b)));
  return { blocks, count, textCount, auto: anyTimed ? tCount : textCount, set: !!set, blockOfLine };
}
function verseMap(md: any, vi: any, v: number) {
  const fwd = new Map(), inv = new Map();
  for (const b of vi.blocks) {
    if (!b.timed) continue;
    const tgt = v > 0 ? b.alts[v - 1] : null; if (!tgt) continue;
    b.lines.forEach((bl: string | number, j: string | number) => {
      const al = tgt.lines[j]; if (al == null) return;
      const bs = md.lineSegs[bl], as = md.lineSegs[al];
      bs.forEach((sg: Seg, k: any) => { const t = as[Math.min(k, as.length - 1)]; fwd.set(sg.index, t.index); if (!inv.has(t.index)) inv.set(t.index, sg.index); });
      as.forEach((sg: Seg, k: any) => { if (!inv.has(sg.index)) inv.set(sg.index, bs[Math.min(k, bs.length - 1)].index); });
    });
  }
  return { fwd, inv };
}
let vCache: any = null;
function altModel() {
  const sc = piece?.alt?.score; if (sc?.kind !== 'lyrics') return null;
  const k = sc.text + '|' + JSON.stringify(sc.breaks || []) + ls.get('expandRepeats', true);
  if (!altMd || altMd.src !== sc || altMd.k !== k) altMd = Object.assign(lyricModel(sc), { src: sc, k });
  return altMd;
}
function verses() {
  let md: TextModel | undefined, an: Anchor[] | undefined, sc: Score | undefined;
  if (piece?.score?.kind === 'lyrics') { md = model; an = piece.anchors; sc = piece.score; }
  else if (piece?.alt?.score?.kind === 'lyrics') { md = altModel(); an = piece.alt.anchors || []; sc = piece.alt.score; }
  if (!md) return null;
  const tr = piece.tracks?.find(t => t.id === activeTrack);
  if (tr?.oneVerse && tr.durationMs) an = an!.filter(a => a.t <= (trackLen(tr) ?? joinedMs(tr.segments, tr.durationMs))! + 500);
  const key = (tr?.oneVerse ? 'one|' : '') + md.lines.length + '|' + an!.length + '|' + (piece.verse || 0) + '|' + sc!.text!.length + '|' + (an![0]?.t ?? '') + '|' + (piece.verseCount || '');
  if (vCache?.key === key && vCache.md === md) return vCache;
  const vi = verseInfo(md, an!); const v = Math.min(piece.verse || 0, vi.count - 1);
  vCache = { key, md, vi, v, map: verseMap(md, vi, v) };
  return vCache;
}
// Which verses the choir sings (piece.verses, a list of 0-based verse numbers; none = all). Saved with the
// piece, so it travels in exports and playlists. "In a row" repeats the track once per chosen verse.
function chosenVerses(vn: number) { const l = (piece.verses || []).filter(v => v < vn).sort((a, b) => a - b); return l.length ? l : Array.from({ length: vn }, (_, k) => k); }
function versesCtl(vn: number, label: string, note?: string | undefined) {
  const box = h('div', { class: 'segctl wrap', role: 'group', 'aria-label': label });
  const paint = () => {
    const sel = chosenVerses(vn), all = sel.length === vn; box.textContent = '';
    for (let k = 0; k < vn; k++) {
      const on = sel.includes(k), cur = k === (piece.verse || 0) % vn;
      box.append(h('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-selected': on ? 'true' : 'false', class: cur ? 'curverse' : '', title: cur ? tx('Showing this verse') : '', onclick: () => {
        let next = on ? sel.filter(x => x !== k) : [...sel, k];
        if (!next.length) return;
        piece.verses = next.length === vn ? undefined : next.sort((a, b) => a - b);
        if (!on) setVerse(k); else if (cur) setVerse(chosenVerses(vn)[0]); else { savePiece(); renderTracks(); }
        paint();
      } }, String(k + 1)));
    }
    box.append(h('button', { type: 'button', 'aria-pressed': all ? 'true' : 'false', 'aria-selected': all ? 'true' : 'false', onclick: () => { piece.verses = undefined; savePiece(); renderTracks(); paint(); } }, tx('All')));
  };
  paint();
  const row = h('input', { type: 'checkbox' }); row.checked = !!piece.verseRow;
  row.onchange = () => { piece.verseRow = row.checked; savePiece(); renderTracks(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, label), box,
    h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center' }, row, tx('Play the chosen verses in a row (the track repeats for each one)')),
    note ? h('span', { class: 'muted small' }, note) : null);
}
function setVerse(v: number) { navSoon(); piece.verse = v; vCache = null; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); }
