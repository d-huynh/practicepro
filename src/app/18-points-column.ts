/* ---------- Points column: the PDF's numbered points beside the text editor (Edit, both views shown) ---------- */
// Lines take the points 1, 2, 3 … in order; "@N" (a jump) and "@-" (no point) are set from the column's menu.
let gptMap: any = null;
const ptsColOn = () => { if (!lyricEditable() || !splitOn() || !isLinked(piece)) return false; const v = viewsOf(piece); return !!(v.sv && !v.sv.active); };
function ptCell(segs: any[], vl: boolean) {
  const box = h('span', { class: 'gpts' });
  const sv = viewsOf(piece).sv, pts = sv!.score.points || [], timed = new Set((piece.alt!.anchors || []).map(a => a.pid).filter(Boolean));
  for (const s_ of segs) {
    if (s_.with != null) continue;
    const k = gptMap!.segPt[s_.index], j = gptMap!.jumps.get(s_.index), start = k >= 0 && gptMap!.isStart(s_.index);
    const nb = gptMap!.noBar?.get(s_.index);
    const b = h('button', { type: 'button', class: 'gpt' + (nb != null ? ' nobar' : '') + (start ? '' : ' none') + (j != null ? ' set' : '') + (start && timed.has(pts[k].id) ? ' timed' : ''), 'data-seg': s_.index,
      'aria-label': start ? tx('Point {n}. Show it and change', { n: k + 1 }) : tx('No score point. Change'), title: nb != null ? txn('No point in the PDF for bar {list}.', 1, { list: nb }) : null }, start ? String(k + 1) : '–');
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); ptPop(s_.index); };
    box.append(b);
  }
  return box;
}
// Brings point k into view in the PDF beside the text and marks it for a moment.
function showCompPoint(k: number) {
  const el = compEl.querySelector(`.pnum[data-q="${k}"]`); if (!el) return;
  compEl.querySelectorAll('.pnum.pick').forEach((e: any) => e.classList.remove('pick'));
  el.classList.add('pick'); compUserScroll = Date.now();
  const br = compMain.getBoundingClientRect(), er = el.getBoundingClientRect();
  glide(compMain, compMain.scrollTop + er.top - br.top - br.height * 0.35, compMain.scrollLeft + er.left - br.left - br.width / 2);
}
function renderCompPoints() {
  compEl.querySelectorAll('.pnum').forEach((d: any) => d.remove());
  if (mode === 'practice' || !piece.alt?.score || !isSheet(piece.alt.score)) return;
  const pts = piece.alt.score.points || [], timed = new Set((piece.alt.anchors || []).map(a => a.pid).filter(Boolean));
  pts.forEach((q, i) => {
    const pg = compEl.querySelector(`.page[data-p="${q.page}"]`); if (!pg) return;
    pg.append(h('span', { class: 'pnum' + (timed.has(q.id) ? ' timed' : ''), 'data-q': i, 'aria-hidden': 'true', style: `left:${q.pt[0] * 100}%;top:${q.pt[1] * 100}%` }, String(i + 1)));
  });
}
function ptPop(seg: number) {
  closeTimePop();
  const sv = viewsOf(piece).sv, pts = sv!.score.points || [], sg = model.segs[seg]; if (!sg) return;
  const k = gptMap?.segPt[seg] ?? -1, start = k >= 0 && gptMap!.isStart(seg), j = gptMap?.jumps.get(seg);
  if (start) showCompPoint(k);
  // What the line would get "in order": the point after the one before it.
  let prev = -1; for (let i = seg - 1; i >= 0; i--) { const p = gptMap!.segPt[i]; if (p >= 0) { prev = p; break; } }
  const auto = prev + 1 < pts.length ? prev + 1 : -1;
  const mv = h('input', { type: 'checkbox', checked: ls.get('ptShift'), onchange: () => ls.set('ptShift', mv.checked) });
  const cur = j == null ? 'auto' : String(j < 0 ? 0 : j + 1);
  const pick = (v: string) => setPtLink(seg, v, mv.checked);
  const sel = h('select', { 'aria-label': tx('Pick a point'), onchange: () => pick(sel.value) },
    // A section without words or a line of marks takes the next point in order too, same as a line with words,
    // unless "No point" was chosen for it.
    h('option', { value: 'auto' }, tx('In order')),
    pts.map((q, i) => h('option', { value: String(i + 1) }, tx('Point {n} · p.{page}', { n: i + 1, page: q.page + 1 }))),
    h('option', { value: '0' }, tx('No point')));
  sel.value = cur;
  // Reuse points: copy an earlier section's points onto this section, or fill a section/run of lines in order.
  const secs = textSections(), mySec = secs.find(x => x.segs.includes(seg));
  const from = mySec ? secs.filter(x => x !== mySec && x.li >= 0 && x.li < mySec.li && x.segs.some((i: number) => gptMap!.segPt[i] >= 0)) : [];
  const stem = mySec?.li >= 0 ? secStem(model.labels[mySec.li]) : null;
  from.sort((a, b) => ((secStem(model.labels[b.li]) === stem) as any) - ((secStem(model.labels[a.li]) === stem) as any));
  const copyFrom = (src: any) => { const ch = new Map(); mySec.segs.forEach((d: any, i: number) => { if (i < src.segs.length) { const p = gptMap!.segPt[src.segs[i]]; ch.set(d, p >= 0 ? p + 1 : 0); } }); applyPtLinks(ch, seg); toast(tx('Copied the points of {name}.', { name: src.name })); };
  // Give the next few lines from here the next points in order, without opening each one.
  const nextN = h('input', { type: 'number', min: 1, max: Math.max(1, pts.length), value: '1', inputmode: 'numeric', 'aria-label': tx('How many lines') });
  const fillNext = () => {
    const n = Math.round(+nextN.value); if (!(n >= 1)) return;
    const ch = new Map(); let p = Math.max(0, auto), count = 0;
    for (let i = seg; i < model.segs.length && count < n; i++) {
      if (model.segs[i].line >= model.realCount || model.segs[i].with != null) continue;
      if (p >= pts.length) break;
      ch.set(i, p + 1); p++; count++;
    }
    if (!ch.size) return toast(tx('No points left to give.'));
    applyPtLinks(ch, seg); toast(txn('Given the next point to {n} lines from here.', ch.size));
  };
  const pop: any = h('div', { class: 'tpop ppop', role: 'dialog', 'aria-label': tx('Score point') },
    h('span', { class: 'tpop-t' }, start ? tx('Point {n} · page {page}', { n: k + 1, page: pts[k].page + 1 }) : tx('No score point')),
    gptMap?.noBar?.has(seg) ? h('span', { class: 'muted small' }, txn('No point in the PDF for bar {list}.', 1, { list: gptMap.noBar.get(seg) })) : null,
    h('div', { class: 'pp-row' },
      h('button', { type: 'button', class: 'btn' + (cur === 'auto' ? ' primary' : ''), onclick: () => pick('auto') }, auto >= 0 ? tx('Auto (point {n})', { n: auto + 1 }) : tx('Auto (none left)')),
      h('button', { type: 'button', class: 'btn' + (cur === '0' ? ' primary' : ''), onclick: () => pick('0') }, tx('No point')),
      start ? h('button', { type: 'button', class: 'btn', onclick: () => showCompPoint(k) }, tx('Show')) : null),
    h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Next in line:')), nextN, h('span', { class: 'muted small' }, tx('lines')),
      h('button', { type: 'button', class: 'btn', onclick: fillNext }, tx('Fill'))),
    ...(mySec ? fillRows(mySec, secs[secs.indexOf(mySec) + 1] || null, pts) : []),
    h('label', { class: 'pp-row muted small' }, mv, tx('Later lines move along')),
    from.length ? h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Reuse points:')),
      ...from.slice(0, 4).map(src => h('button', { type: 'button', class: 'btn', onclick: () => copyFrom(src) }, tx('Copy from {name}', { name: src.name || tx('the start') })))) : null,
    h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Pick a point:')), sel));
  pop.dataset.seg = seg; document.body.append(pop); placePop(pop);
}
// Line links: 'auto' = next point in order, 0 = no point, N = point N. The line after the changed ones keeps the
// point it had (pinned with its own link), so the rest of the text does not shift.
// shift: the later lines move along instead (lines after it that are linked to a later point are renumbered by the same step).
function applyPtLinks(changes: any, focus: number, shift?: undefined) {
  closeTimePop(); commitLyricEdits();
  const { lv, sv } = viewsOf(piece); if (!lv || !sv || !changes.size) return;
  const before = linkMaps(sv, lv.score, model), key = (sg: Seg) => sg.line + ':' + sg.ch;
  const links = new Map((lv.score.links || [...before.jumps].map(([k, p]) => ({ point: p + 1, line: model.segs[k].line, ch: model.segs[k].ch }))).map(l => [l.line + ':' + l.ch, l]));
  let last = -1;
  for (const [k, v] of changes) { const sg = model.segs[k]; if (!sg) continue; last = Math.max(last, k); if (v === 'auto') links.delete(key(sg)); else links.set(key(sg), { point: +v, line: sg.line, ch: sg.ch }); }
  const real = (k: number) => model.segs[k] && model.segs[k].line < model.realCount && model.segs[k].with == null;
  let nx = last + 1; while (nx < model.segs.length && (!real(nx) || changes.has(nx))) nx++;
  const pin = () => { if (nx >= model.segs.length || links.has(key(model.segs[nx]))) return; const mp = linkMaps(sv, { links: [...links.values()] }, model); if (mp.segPt[nx] !== before.segPt[nx]) links.set(key(model.segs[nx]), { point: before.segPt[nx] + 1, line: model.segs[nx].line, ch: model.segs[nx].ch }); };
  if (shift) {
    // Point the chain would give the line after the change, before and after it.
    const nextOf = (mp: LinkMaps, k: number) => { for (let i = k; i >= 0; i--) if (mp.segPt[i] >= 0) return mp.segPt[i] + 1; return 0; };
    const after = linkMaps(sv, { links: [...links.values()] }, model);
    const o = nextOf(before, last), d = nextOf(after, last) - o, n = (sv.score.points || []).length;
    if (d) for (const [kk, l] of [...links]) {
      const k = segOf({ line: l.line, ch: l.ch }, model);
      if (k <= last || !(l.point >= 1) || l.point - 1 < Math.min(o, o + d)) continue;
      const np = l.point + d;
      if (np < 1) links.delete(kk); else links.set(kk, { ...l, point: Math.min(np, n) });
    }
  } else pin();
  undoStack.push(timesSnap({ s: { links: piece.score!.links || null }, now: piece.score!.text })); takeActive = false;
  piece.score = { ...piece.score!, links: [...links.values()] };
  // Dan (2026-12-22): a line that moves to a point with another time brings its own time along, and the conflict is shown.
  const now = linkMaps(sv, piece.score!, model);
  syncTimes({ from: 'lyrics', relink: new Set(model.segs.map(sg => sg.index).filter(k => now.segPt[k] !== before.segPt[k] || changes.has(k))) });
  vCache = null; savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick();
  const k = gptMap?.segPt[focus];
  if (k! >= 0) requestAnimationFrame(() => setTimeout(() => showCompPoint(k!), 300));
}
function setPtLink(seg: number, v: string, shift: any) { applyPtLinks(new Map([[seg, v]]), seg, shift); }
// Sections of the text (real lines only): label line → its segments in order.
function textSections() {
  const out: any[] = []; let cur: any = null;
  model.segs.forEach((sg, k) => {
    if (sg.fin || sg.line >= model.realCount || sg.with != null) return;
    let L = sg.line; while (L >= 0 && !model.labels[L]) L--;
    if (!cur || cur.li !== L) { cur = { li: L, name: L >= 0 ? labelDisp(model.labels[L]) : '', segs: [] }; out.push(cur); }
    cur.segs.push(k);
  });
  return out;
}
// The bar number a section opens with: on its label ("[Verse 1] [#17]") or before its first words ("[#17]" on its own line).
function sectionBarNum(li: number) {
  if (li < 0) return null;
  for (let l = li; l < model.realCount && (l === li || !model.labels[l]); l++) {
    const line = model.lines[l];
    for (const x of line.matchAll(MARK_RE)) {
      if (l !== li && line.slice(0, x.index).replace(MARK_RE, '').trim()) break;
      const d = markOf(x[1]); if (d?.k === 'bar') { const n = parseInt(d.text, 10); if (!isNaN(n)) return n; }
    }
    if (l !== li && line.replace(MARK_RE, '').trim()) return null;
  }
  return null;
}
// The bar of the score a point stands in, from the bars found in Edit › Systems, counted across the whole piece.
// A point just left of a barline counts to the bar after it. Null when the bars of its system are not known.
function barAtPoint(sc: Score | null | undefined, q: Point) {
  const sy = systemAt(sc, q.page, q.pt[1], q.pt[0]), b = sy?.bars; if (!(b?.length! > 1)) return null;
  let i = 0; while (i + 2 < b!.length && q.pt[0] >= b![i + 1] - 0.15 * (b![i + 2] - b![i + 1])) i++;
  return barNums(sc).get(sy)[i];
}
/* ---------- Fill a section with points: one line per point of the PDF up to where the next section starts ---------- */
// The point (index) at which the next section starts: the first one after k0 in or after its bar. Bars that don't match
// this section's own number are not trusted. Else the point the next section is linked to; null = the user picks it.
function sectionStartPoint(sec: any, next: any, k0: number, pts: Point[]) {
  if (!next) return pts.length;
  const sc = viewsOf(piece).sv!.score, my = sectionBarNum(sec.li), nb = sectionBarNum(next.li), b0 = barAtPoint(sc, pts[k0]);
  if (nb != null && b0 != null && b0 < nb && (my == null || Math.abs(b0 - my) <= 1)) {
    const p = pts.findIndex((q: Point, i) => i > k0 && barAtPoint(sc, q) >= nb);
    return p < 0 ? pts.length : p;
  }
  const j = gptMap!.jumps.get(next.segs[0]);
  return j! > k0 ? j : null;
}
function fillRows(sec: any, next: any, pts: Point[]) {
  let k0 = gptMap!.segPt[sec.segs[0]] ?? -1;
  if (k0 < 0) { for (let i = sec.segs[0] - 1; i >= 0 && k0 < 0; i--) k0 = gptMap!.segPt[i]; k0++; }
  if (k0 >= pts.length) return [];
  let end = sectionStartPoint(sec, next, k0, pts);
  const name = next ? next.name || tx('the next section') : tx('the end');
  const b = h('button', { type: 'button', class: 'btn primary', onclick: () => fillToPoint(sec, next, k0, end) });
  const show = () => { b.disabled = end == null; b.textContent = end == null ? tx('Fill points up to {name}', { name }) : txn('Fill {n} points up to {name}', end - k0, { name }); };
  show();
  if (!next) return [h('div', { class: 'pp-row' }, b)];
  const sel = h('select', { 'aria-label': tx('{name} starts at:', { name }), onchange: () => { end = +sel.value; show(); if (end < pts.length) showCompPoint(end); } },
    end == null ? h('option', { value: '', disabled: true }, tx('Pick a point')) : null,
    pts.slice(k0 + 1).map((q: Point, i) => h('option', { value: String(k0 + 1 + i) }, tx('Point {n} · p.{page}', { n: k0 + 2 + i, page: q.page + 1 }))),
    h('option', { value: String(pts.length) }, tx('After the last point')));
  sel.value = end == null ? '' : String(end);
  return [h('div', { class: 'pp-row' }, b), h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('{name} starts at:', { name })), sel)];
}
// Gives points k0 … end-1 to the section, one line each. Missing lines are added as bar numbers ("[m.5]"), or "[·]" when
// no bar numbers are known; lines left over get no point. The next section then starts at point end.
function fillToPoint(sec: any, next: any, k0: number | undefined, end: number | null | undefined) {
  closeTimePop(); commitLyricEdits();
  const { lv, sv } = viewsOf(piece); if (!lv?.active || !sv || end == null) return;
  const sc = sv.score, pts = sc.points, want = end - k0!, old = model, before = { text: piece.score!.text, breaks: piece.score!.breaks, links: piece.score!.links };
  const lines = (piece.score!.text || '').replace(/\r\n?/g, '\n').split('\n');
  let at = next ? next.li : lines.length; while (at > sec.li + 1 && !lines[at - 1].trim()) at--;
  // Bar numbers of the new lines: where each point stands in the score, else spread evenly up to the next section.
  const my = sectionBarNum(sec.li), nb = next ? sectionBarNum(next.li) : null, seen = pts!.slice(k0, end).map(q => barAtPoint(sc, q));
  const fits = seen.every((x, i) => x != null && (i === 0 || (x >= seen[i - 1] && (my == null || x >= my) && (nb == null || x < nb)))) && (my == null || Math.abs(seen[0] - my) <= 1);
  const numOf = (i: number) => fits ? seen[i] : my != null && nb! > my ? Math.min(nb! - 1, my + Math.round(i * (nb! - my) / want)) : null;
  const row = (i: number) => { const n = numOf(i); return n == null ? '[·]' : '[m.' + n + ']'; };
  const have = sec.segs.length, rows: string[] = []; for (let i = have; i < want; i++) rows.push(row(i));
  const build = () => lyricModel({ text: [...lines.slice(0, at), ...rows, ...lines.slice(at)].join('\n'), breaks: (piece.score!.breaks || []).map(([l, c]) => [l >= at ? l + rows.length : l, c]) });
  const inSec = (md: TextModel) => md.segs.filter((sg: Seg) => sg.line >= sec.li && sg.line < at + rows.length && sg.line < md.realCount && sg.line !== END_LINE && sg.with == null);
  let md = build();
  // The first bar number of a section without words shows on the section's own row, not as a line: put the section's bar there.
  if (rows.length && inSec(md).length < want) { rows.unshift(row(0)); md = build(); }
  const n = rows.length, lm = lines.map((_, i) => i >= at ? i + n : i);
  const mv: any = (a: Anchor) => a.line == null || a.line === END_LINE ? a : a.line >= old.realCount ? moveVirt(a, old, md, lm) : a.line >= at ? { ...a, line: a.line + n } : a;
  const links = new Map((before.links || [...gptMap!.jumps].map(([k, p]) => ({ point: p + 1, line: old.segs[k].line, ch: old.segs[k].ch }))).map(mv).filter(Boolean).map((l: any) => [l!.line + ':' + l!.ch, l]));
  const key = (sg: Seg) => sg.line + ':' + sg.ch, target = new Map(), mine = inSec(md);
  mine.forEach((sg: Seg, i) => target.set(sg, i < want ? k0! + i : -1));
  if (next) {
    const nx = md.segs.filter(sg => sg.line >= next.li + n && sg.line < md.realCount && sg.with == null), stop = nx.findIndex(sg => sg.line > next.li + n && md.labels.slice(next.li + n + 1, sg.line + 1).some(Boolean));
    // Later lines of the next section count on from its start; old links to points before it go.
    (stop < 0 ? nx : nx.slice(0, stop)).forEach((sg, i) => { const l: any = links.get(key(sg)); if (i === 0) { if (end < pts!.length) target.set(sg, end); else links.delete(key(sg)); } else if (l && l.point > 0 && l.point - 1 < end) links.delete(key(sg)); });
  }
  // Lines stay on Auto wherever that already gives the right point, so the text keeps no "@N" it doesn't need.
  for (const sg of target.keys()) links.delete(key(sg));
  for (const [sg, p] of target) if (linkMaps(sv, { links: [...links.values()] }, md).segPt[sg.index] !== p) links.set(key(sg), { point: p + 1, line: sg.line, ch: sg.ch });
  const text = [...lines.slice(0, at), ...rows, ...lines.slice(at)].join('\n');
  undoStack.push(timesSnap({ s: before, now: text }));
  const was = new Map(ownOnly(piece.anchors).map(a => [a, pts![gptMap!.segPt[segOf(a, old)]]?.id])), moved = new Map();
  takeActive = false;
  piece.anchors = ownOnly(piece.anchors).map(a => { const b = mv(a); if (b) moved.set(b, was.get(a)); return b; }).filter(Boolean);
  for (const st of storedSets()) if (st.lyrics) st.lyrics = st.lyrics.map(mv).filter(Boolean) as Anchor[];
  piece.score = { ...piece.score!, text, breaks: (piece.score!.breaks || []).map(([l, c]) => [l >= at ? l + n : l, c]), links: [...links.values()] };
  vCache = null; altMd = null; opCache = {}; model = lyricModel(piece.score!);
  // A timed line that now stands on another point brings its time along (as in applyPtLinks); the conflict is shown.
  const np = linkMaps(sv, piece.score!, model).segPt;
  syncTimes({ from: 'lyrics', relink: new Set([...moved].filter(([a, id]) => pts![np[segOf(a)]]?.id !== id).map(([a]) => segOf(a))) });
  vCache = null; savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick(); navSoon();
  toast(txn('Filled {name} with {n} points.', Math.min(want, mine.length), { name: sec.name || tx('this section') }));
}
/* ---------- A new section of the text from a point of the PDF (Point › Section, Dan 2026-12-23) ---------- */
// Where a section that starts at point k goes in the text, so the text stays in song order:
//   seg   the first line, in text order, that stands on point k or a later one (null: the section goes to the end)
//   at    the text line the new label goes above
//   inside  the label goes between lines of a section, which then belong to the new one; else it goes between sections
function sectionPlace(k: number, md: TextModel, mp: LinkMaps) {
  const label = (li: number) => { while (li >= 0 && !md.labels[li]) li--; return li; };
  let sg = null;
  for (const x of md.segs) {
    if (x.fin || x.with != null || !(mp.segPt[x.index] >= k)) continue;
    if (x.line < md.realCount) { sg = x; break; }
    // A repeated section whose copied lines have points of their own counts too: the label goes above it.
    if (mp.jumps.has(x.index)) return { seg: null, at: md.repOf.get(x.line)!.sec, inside: false };
  }
  if (!sg) { let at = md.realCount; while (at > 0 && !md.lines[at - 1].trim()) at--; return { seg: null, at, inside: false }; }
  const L = label(sg.line), first = md.segs.find(x => x.line < md.realCount && !x.fin && x.with == null && label(x.line) === L);
  if (L >= 0 && first === sg) return { seg: sg, at: L, inside: false };
  // Notes, marks and voice labels right above the line stay with it.
  let at = sg.line; if (sg === md.lineSegs[at][0]) while (at - 1 > L && md.lines[at - 1].trim() && !md.lineSegs[at - 1]?.length && !md.ebarOf.has(at - 1)) at--;
  return { seg: sg, at, inside: true };
}
/* The next names of a series (Dan 2026-12-30): after "Verse I" comes "Verse II", after "Chorus 1" "Chorus 2", after "Verse 1A"
   "Verse 1B" or "Verse 2A". Numbers that are taken already are skipped. */
interface SeriesName { key: string; base: string; n: number; roman: boolean; letter: string }
const ROMAN = /^(?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})$/;
const romanNo = (s: string) => [...s].reduce((sum, c, i) => { const v: Record<string, number> = { I: 1, V: 5, X: 10 }; return sum + (v[c] < (v[s[i + 1]] || 0) ? -v[c] : v[c]); }, 0);
const toRoman = (n: number) => 'X'.repeat(Math.floor(n / 10)) + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10];
// A name taken apart, in the reader's language: "Verse 1A" = Verse, 1, A. n 0 = no number. null = not part of a series.
function seriesName(label: string): SeriesName | null {
  const { id, disp } = secInfo(label); if (!disp || id === 'rehearsal' || id === 'pitch' || id === 'pitches') return null;
  const key = (base: string) => id || base.toLowerCase(), plain = { key: key(disp), base: disp, n: 0, roman: false, letter: '' };
  const m = /^(.*[^\s\d.:#-])(?:[\s.:#-]*(\d{1,3})([A-Ha-h])?|[\s.:#-]+([IVX]+)([A-Ha-h])?|\s+([A-H]))$/.exec(disp); if (!m || (m[4] && !ROMAN.test(m[4]))) return plain;
  return { key: key(m[1]), base: m[1], n: m[2] ? +m[2] : m[4] ? romanNo(m[4]) : 0, roman: !!m[4], letter: m[3] || m[5] || m[6] || '' };
}
const seriesText = (x: SeriesName) => x.base + ' ' + (x.n ? x.roman ? toRoman(x.n) : x.n : '') + x.letter;
// before, after: the series' names above and below the new section.
function nextInSeries(before: SeriesName[], after: SeriesName[]): string[] {
  const like = before.at(-1) || after[0], taken = new Set([...before, ...after].map(x => (x.n || (x.letter ? 0 : 1)) + x.letter.toUpperCase()));
  const num = (n: number, letter: string) => { while (taken.has(n + letter.toUpperCase())) n++; return seriesText({ ...like, n, letter }); };
  // Without numbers so far, the names before count: after "Verse" comes "Verse 2".
  const n = like.n || before.length; if (!like.letter) return [num(before.length ? n + 1 : 1, '')];
  const up = like.letter === like.letter.toUpperCase(), next = (l: string) => String.fromCharCode(l.charCodeAt(0) + 1);
  let l = before.length ? next(like.letter) : up ? 'A' : 'a'; while (taken.has(like.n + l.toUpperCase())) l = next(l);
  const out = l.toUpperCase() <= 'H' ? [seriesText({ ...like, letter: l })] : [];
  if (!like.n) return out;
  // "1A 1B 2A 2B": where an earlier number ended with this letter, the next number comes first.
  const ends = before.some(x => x.n && x.n !== like.n && x.letter.toUpperCase() === like.letter.toUpperCase() && !taken.has(x.n + next(x.letter.toUpperCase())));
  const other = num(before.length ? like.n + 1 : 1, up ? 'A' : 'a'); return ends ? [other, ...out] : [...out, other];
}
// The names offered for a new section between those above and below it, in the reader's language. Verses always have a number,
// other sections once one of them has.
function seriesNames(above: (string | null | undefined)[], below: (string | null | undefined)[]) {
  const parts = (l: (string | null | undefined)[]) => l.map(x => x ? seriesName(x) : null).filter(x => !!x), up = parts(above), down = parts(below), all = [...up, ...down];
  const nm = (id: string) => { const x = PPI.sections.find((y: any) => y.id === id); return x ? x[PPI.lang] || x.en : id; };
  const numbered = new Set(all.filter(x => x.n || x.letter).map(x => x.key)), kinds = ['intro', 'verse', 'prechorus', 'chorus', 'bridge', 'outro'];
  const of = (key: string) => { const is = (x: SeriesName) => x.key === key && (key === 'verse' || !!(x.n || x.letter)); return nextInSeries(up.filter(is), down.filter(is)); };
  return [...kinds.flatMap(id => numbered.has(id) || (id === 'verse' && all.some(x => x.key === id)) ? of(id) : [nm(id) + (id === 'verse' ? ' 1' : '')]),
    ...[...numbered].filter(k => !kinds.includes(k)).flatMap(of)];
}
const sectionNames = (md: TextModel | null, at: number) => { const l = (md?.labels || []).slice(0, md?.realCount); return seriesNames(l.slice(0, at), l.slice(at)); };
// What Undo in the score toolbar needs to take a text change back. now: the text this state is restored from.
const textSnap = (now: string | null) => ({ score: viewsOf(piece).lv?.score || null, split: !!piece.split, sets: storedSets().map(s => s.lyrics || null), now });
function sectionFromPoint(k: number, name: string) {
  const { lv, sv } = viewsOf(piece); if (!sv?.active || !points()[k]) return;
  const pts = points(), snap: any = { pts, sel: selPoint, links: lv?.score.links, an: piece.anchors, aa: piece.alt?.anchors, loose: piece.loose };
  const save = (now: string) => { pointsRedo = []; pointsUndo.push(JSON.stringify({ ...snap, ly: textSnap(now) })); if (pointsUndo.length > 100) pointsUndo.shift(); };
  const tag = '[' + name + ']'; let row = 0;
  if (!lv) {   // no text yet: the section is its first line, and the text shows beside the PDF
    save(tag); clearStored('lyrics');
    piece.alt = { score: { kind: 'lyrics', text: tag, breaks: [], links: [{ point: k + 1, line: 0, ch: 0 }] }, anchors: [] }; piece.split = true;
  } else {
    const sc = lv.score, src = (sc.text || '').replace(/\r\n?/g, '\n'), old = lyricModel(sc), was = linkMaps(sv, sc, old), lines = src.split('\n');
    const { seg: sg, at, inside } = sectionPlace(k, old, was), li = sg?.line ?? -1;
    // A line joined to the one before by a soft break inside it is cut there; its voice tag is written on both parts.
    const cut = inside && sg !== old.lineSegs[li][0] ? sg!.ch : 0, pre = cut ? lines[li].slice(0, old.lineSegs[li][0].ch) : '';
    const top = lines.slice(0, cut ? li + 1 : at), rest = lines.slice(at);
    if (cut) { top[li] = lines[li].slice(0, cut).trimEnd(); rest[0] = pre + lines[li].slice(cut); }
    if (inside && old.joinPrev[at] && !cut) top[at - 1] = top[at - 1].replace(/\s*\|\s*$/, '');
    // The voice label that held for the lines below goes on with them.
    const vp = inside && old.lineParts[li] && !old.prefixEnd[li] && !old.tagAt[li] && !old.inhPart[li] && !old.partLbl.slice(at, li).some(p => p != null) ? ' [' + (old.voiceLbl[li] || partsLabel(old.lineParts[li])) + ']' : '';
    const add = [tag + vp];
    // The line below stands on a later point: the start of the section is a row of its own, as when points are filled in.
    const own = inside && was.segPt[sg!.index] > k, bar = own ? scoreBars(sv.score).of[k] : null;
    if (own) add.push(bar == null ? '[·]' : '[m.' + bar + ']');
    if (top.length && top.at(-1)!.trim()) add.unshift('');
    if (!inside && rest.some(l => l.trim())) add.push('');
    if (!rest.some(l => l.trim())) rest.length = 0;
    const all = top.some(l => l.trim()) ? [...top, ...add, ...rest] : [...add, ...rest];
    const shift = all.length - rest.length - at, base = all.length - rest.length;
    row = all.indexOf(tag + vp, all.length - rest.length - add.length);
    const lm = lines.map((_, i) => i < at ? i : i + shift);
    const move = (l: number, c: number): [number, number] => cut && l === li ? (c >= cut ? [base, c - cut + pre.length] : [li, c]) : [lm[l], c];
    const score: any = { ...sc, text: all.join('\n'), breaks: (sc.breaks || []).filter(([l, c]) => !(cut && l === li && c === cut)).map(([l, c]) => move(l, c)) };
    const md = lyricModel(score);
    const mv = (a: any) => { if (a.line == null || a.line === END_LINE) return { ...a }; if (a.line >= old.realCount) return moveVirt(a, old, md, lm); const [line, ch] = move(a.line, a.ch); return { ...a, line, ch }; };
    const key = (x: Seg) => x.line + ':' + x.ch, links = new Map<string, any>();
    for (const l of sc.links || [...was.jumps].map(([x, p]) => ({ point: p + 1, line: old.segs[x].line, ch: old.segs[x].ch }))) { const n = mv(l); if (n) links.set(n.line + ':' + n.ch, n); }
    const set = (x: Seg, p: number) => links.set(key(x), { point: p + 1, line: x.line, ch: x.ch }), maps = () => linkMaps(sv, { links: [...links.values()] }, md);
    // The new section's own row, or the copied lines of a section it repeats, get the points from k on.
    if (!inside || own) {
      const mine = md.repSec.get(row)?.lines.flatMap(l => md.lineSegs[l]).filter(x => x.with == null) || [md.lineSegs[own ? row + 1 : row][0]];
      // Copied lines past the last point wait for points still to come (a link to a number that isn't there yet); with a
      // section after it on the next points, they get no point, so the score doesn't go back to the section they copy.
      const stop = sg ? Math.max(k + 1, was.segPt[sg.index]) : Infinity;
      mine.forEach((x, i) => { if (x) set(x, k + i < stop ? k + i : -1); });
    }
    // The lines below keep the points they had. Only lines that nothing is timed on yet, and that merely followed in order, move
    // along to the next points when the section takes the point of the first of them.
    const an = [...ownOnly(viewAnchors(piece, lv)).filter(a => a.line !== END_LINE && sg && segOf(a, old) >= sg.index && !a.auto), ...ownOnly(piece.anchors).filter(a => a.pid && pts.findIndex(q => q.id === a.pid) >= k)];
    const along = !inside && sg && was.segPt[sg.index] === k && !was.jumps.has(sg.index) && !an.length;
    if (!along) for (const x of old.segs) {
      if (x.fin || x.with != null || !(was.segPt[x.index] >= 0)) continue;
      const n = mv({ line: x.line, ch: x.ch }), y = n ? segOf(n, md) : -1;
      if (y >= 0 && maps().segPt[y] !== was.segPt[x.index]) set(md.segs[y], was.segPt[x.index]);
    }
    score.links = [...links.values()];
    save(score.text);
    setViewAnchors(piece, lv, viewAnchors(piece, lv).map(mv).filter(Boolean));
    for (const st of storedSets()) if (st.lyrics) st.lyrics = st.lyrics.map(mv).filter(Boolean) as Anchor[];
    piece.alt!.score = score;
  }
  textBesideChanged(); renderDots(); updatePointsHint();
  // Bring the section's first line into view in the text beside the PDF, and mark it for a moment.
  const x = compModel && (compModel.lineSegs[compModel.repSec.get(row)?.lines[0] ?? -9]?.[0] || compModel.segs.find(y => y.line >= row && y.line < compModel!.realCount)), el = x && splitOn() ? compSegEls[x.index] : null;
  if (el) { el.classList.add('pick'); compUserScroll = Date.now(); tpBring(compMain, el); setTimeout(() => el.classList.remove('pick'), 2500); }
  toast(tx('{name} starts at point {n}.', { name, n: k + 1 }) + (splitOn() ? '' : ' ' + tx('It is in the text.')), 4000);
}
// The text beside the PDF was changed from the PDF's side.
function textBesideChanged() {
  vCache = null; altMd = null; opCache = {}; compIdx = -2; deriveLinked('sheet'); savePiece(); renderViewCtl(); renderComp(); curIdx = -2; tick(); navSoon();
}
// Bar tab › Section (Dan 2026-12-25: moved from the Point tab). The section of the text starts at the first point in the
// picked bar, or with no bar picked at the selected point. A bar without a point gets the section itself (setBarMark).
function pointInPickedBar(x: NonNullable<ReturnType<typeof pickedBar>>) {
  const sc = piece.score, sys = sameSystems(sc!, x.n);
  return points().findIndex((q: Point) => { const sy = q.page === x.n && systemAt(sc, x.n, q.pt[1], q.pt[0]); return !!sy && sys[pageSystems(sc, x.n).indexOf(sy)] === x.home && barAtPoint(sc, q) === x.num; });
}
$('#ptSecBtn').onclick = (e: UiEvent) => {
  const x = pickedBar(), k = x ? x.off ? -1 : pointInPickedBar(x) : selPoint;
  if (x && k === -1) return toolMenu(e.currentTarget as HTMLButtonElement, barSectionNames(x).map(s => [labelDisp(s), () => {
    setBarMark({ s }); toast(x.off ? tx('Section set.') : tx('{name} starts at bar {n}.', { name: labelDisp(s), n: x.num }));
  }]), tx('Start a new section at the picked bar') + '.');
  if (k == null || !points()[k]) return;
  const { lv, sv } = viewsOf(piece), md = lv ? lyricModel(lv.score) : null;
  const names = sectionNames(md, md ? sectionPlace(k, md, linkMaps(sv!, lv!.score, md)).at : 0);
  toolMenu(e.currentTarget as HTMLButtonElement, names.map(n => [n, () => sectionFromPoint(k, n)]), tx('Start a new section of the text at point {n}', { n: k + 1 }) + '.');
};
/* ---------- Bar numbers typed in the text: the line goes to the PDF point in that bar ---------- */
// The bar each point stands in (null = not known) and the last bar known. Counting stops at the first system whose bars
// were not detected (or a page with points but no systems): every number after it would be wrong.
function scoreBars(sc: Score | null | undefined) {
  const pts = sc!.points || [], nums = barNums(sc), good = new Set(); let max = 0, all = true;
  const pages = [...new Set([...Object.keys(sc!.systems || {}).map(Number), ...pts.map((q: Point) => q.page)])].sort((a, b) => a - b);
  for (const n of pages) {
    const sys = pageSystems(sc, n); if (!sys.length && pts.some((q: Point) => q.page === n)) all = false;
    for (const sy of sys) { if (!(sy.bars?.length! > 1)) all = false; if (!all) break; good.add(sy); max = nums.get(sy).at(-1); }
    if (!all) break;
  }
  return { of: pts.map((q: Point) => good.has(systemAt(sc, q.page, q.pt[1], q.pt[0])) ? barAtPoint(sc, q) : null), max, all };
}
// The bar numbers that name where a line starts: {n, li: the line the number is written on, seg}. "[#17] words", "[#17]" on
// its own line, or on a section's label ("[Verse 1] [#17]": its first line). Without one of these, the first number inside the
// line counts: "The [#18] first Noel" starts just before bar 18 (Dan 2026-12-30).
function lineBarNums(md: TextModel) {
  const out = []; let lab: any = null;
  const lead = (s: string) => { for (const x of s.matchAll(MARK_RE)) { if (s.slice(0, x.index).replace(MARK_RE, '').trim()) return null; const d = markOf(x[1]); if (d?.k === 'bar') return parseInt(d.text, 10); } return null; };
  const inside = (s: string) => { for (const x of s.matchAll(MARK_RE)) { const d = markOf(x[1]); if (d?.k === 'bar') return parseInt(d.text, 10); } return null; };
  for (let li = 0; li < md.realCount; li++) {
    const line = md.lines[li];
    if (md.labels[li]) { const n = lead(md.lblMarks[li] || ''); lab = n == null ? null : { n, li }; if (lab && md.lineSegs[li]?.[0] && !md.lineSegs[li][0].mark) { out.push({ ...lab, seg: md.lineSegs[li][0].index }); lab = null; } continue; }
    if (md.marks[li]) { const n = lead(line), k = md.byKey.get(li + ':0'); if (n != null && k != null) { out.push({ n, li, seg: k }); lab = null; } continue; }
    (md.lineSegs[li] || []).forEach((sg: Seg, i) => { if (sg.with != null) return; const s = line.slice(sg.ch, sg.end), n = lead(s) ?? (i === 0 && lab ? null : inside(s)); if (n != null) out.push({ n, li, seg: sg.index }); else if (i === 0 && lab) out.push({ ...lab, seg: sg.index }); lab = null; });
  }
  return out;
}
// The detected bar a written number stands for. Detection can be off (a pickup counts as a bar), so the nearest numbered line
// with a point picked for it (jumps) tells by how much; a line whose own bar has no point tells nothing.
function detectedBar(b: any, nums: any[], jumps: Map<number, number>, bars: any) {
  let off = 0, best = Infinity;
  for (const x of nums) { const j = jumps.get(x.seg), at = j! >= 0 ? bars.of[j!] : null, d = Math.abs(x.n - b.n); if (x.seg === b.seg || at == null || !bars.of.includes(x.n) || d >= best) continue; best = d; off = at - x.n; }
  return b.n + off;
}
// Lines whose bar is known but has no point in the PDF: seg → bar number (marked in the points column).
// Once the bars have estimated times, such a line follows its bar and needs no point.
function barsWithoutPoint(sc: Score | null | undefined, md: TextModel, mp: LinkMaps) {
  const out = new Map(), nums = lineBarNums(md); if (!nums.length || (md === model && editBarTimes().size)) return out;
  const bars = scoreBars(sc);
  for (const b of nums) { const n = detectedBar(b, nums, mp.jumps, bars); if (n <= bars.max && mp.jumps.get(b.seg) == null && !bars.of.includes(n)) out.set(b.seg, b.n); }
  return out;
}
let barHintFor: string | null = null;
// After a text edit (piece.score is the new text, oldSc/oldMd the one before, lm = lineMap of their lines): lines whose bar
// number is new or changed are linked to the first point in that bar. A line that already gets a point there in order stays
// on Auto. A point the user picked, or "No point", is kept. One step of Undo of its own.
function linkTypedBars(oldSc: Score | null | undefined, oldMd: TextModel, lm: any[]) {
  if (!isLinked(piece)) return;
  const { lv, sv } = viewsOf(piece), sc = sv!.score, md = lyricModel(lv!.score), nums = lineBarNums(md); if (!nums.length) return;
  const oldNums = lineBarNums(oldMd), inv = new Map(); lm.forEach((j: number, i) => { if (j >= 0) inv.set(j, i); });
  // A number that was only moved with its line is not a typed one.
  const gone = oldNums.filter(x => !(lm[x.li] >= 0)).map(x => x.n);
  const typed = nums.filter(b => { const i = inv.get(b.li); if (i != null) return !oldNums.some(x => x.li === i && x.n === b.n); const g = gone.indexOf(b.n); if (g >= 0) gone.splice(g, 1); return g < 0; });
  if (!typed.length) return;
  const bars = scoreBars(sc), key = (k: number) => md.segs[k].line + ':' + md.segs[k].ch;
  const was = linkMaps(sv!, oldSc!, oldMd), before = linkMaps(sv!, lv!.score, md);
  const links = new Map((lv!.score.links || [...before.jumps].map(([k, p]) => ({ point: p + 1, line: md.segs[k].line, ch: md.segs[k].ch }))).map(l => [l.line + ':' + l.ch, l]));
  const maps = () => linkMaps(sv!, { links: [...links.values()] }, md), set = (k: number, p: number) => links.set(key(k), { point: p + 1, line: md.segs[k].line, ch: md.segs[k].ch });
  const done = [], none = [], kept = []; let unknown = 0, changed = false;
  for (const b of typed) {
    const mp = maps(), n = detectedBar(b, nums, mp.jumps, bars), cur = mp.segPt[b.seg], j = mp.jumps.get(b.seg);
    if (j === -1) continue;
    if (cur >= 0 && bars.of[cur] === n) { done.push([b.n, cur]); continue; }
    if (j != null && !oldNums.some(x => x.li === inv.get(b.li))) { kept.push([b.n, j]); continue; }
    if (n > bars.max && !bars.all) { unknown++; continue; }
    const p = bars.of.indexOf(n); if (p < 0) { none.push(b.n); continue; }
    set(b.seg, p); done.push([b.n, p]); changed = true;
    // "Later lines move along" off: the next line keeps its point.
    if (!ls.get('ptShift')) { const nx = md.segs.find(sg => sg.index > b.seg && !sg.fin && sg.with == null && sg.line < md.realCount); if (nx && !links.has(key(nx.index)) && mp.segPt[nx.index] >= 0) set(nx.index, mp.segPt[nx.index]); }
  }
  // Other numbered lines that stood on a point in their own bar stay there.
  for (const b of nums) {
    if (typed.includes(b)) continue;
    const i = inv.get(b.li), o = i == null ? null : oldNums.find(x => x.li === i && x.n === b.n), p = o ? was.segPt[o.seg] : -1; if (!(p >= 0)) continue;
    const mp = maps(); if (mp.segPt[b.seg] === p || mp.jumps.has(b.seg) || bars.of[p] !== detectedBar(b, nums, mp.jumps, bars)) continue;
    set(b.seg, p); changed = true;
  }
  if (changed) {
    undoStack.push(timesSnap({ s: { links: piece.score!.links || null }, now: piece.score!.text })); takeActive = false;
    piece.score = { ...piece.score!, links: [...links.values()] }; model = md;
    // As when a point is picked by hand (applyPtLinks): a line with a time of its own brings it along, and the conflict is shown.
    // A line without one just follows its new point's time; nothing is written on it.
    const now = linkMaps(sv!, piece.score!, md), own = new Set(ownOnly(viewAnchors(piece, lv!)).map(x => segOf(x, md)));
    syncTimes({ from: 'lyrics', relink: new Set([...own].filter(k => k >= 0 && now.segPt[k] !== before.segPt[k])) });
  }
  if (done.length) { const p = done[done.length - 1][1]; requestAnimationFrame(() => setTimeout(() => showCompPoint(p), 300)); }
  if (none.length) toast(txn('No point in the PDF for bar {list}.', none.length, { list: none.join(', ') }), 5000);
  else if (unknown) { if (barHintFor !== piece.id) { barHintFor = piece.id; toast(tx('To link bar numbers to points, first use Bar › Detect above the PDF.'), 6000); } }
  else if (kept.length) toast(tx('Bar {bar}: the line keeps point {n}, which was picked for it.', { bar: kept[0][0], n: kept[0][1] + 1 }), 4200);
  else if (done.length > 1) toast(changed ? txn('Linked {n} bar numbers to their points. Undo takes the links away.', done.length) : txn('{n} bar numbers match their points.', done.length), 4200);
  else if (done.length) toast(changed ? tx('Bar {bar} linked to point {n}. Undo takes the link away.', { bar: done[0][0], n: done[0][1] + 1 }) : tx('Bar {bar} is at point {n}.', { bar: done[0][0], n: done[0][1] + 1 }), 4200);
}
/* ---------- "#17" typed in the text becomes "[#17]" ---------- */
const HASH_BAR = /(^|\s)#(\d{1,4}[a-z]?)(\s*)$/i;
// Before the caret, once a space or Enter ends the number. Written with insertText, so Ctrl+Z gives the plain "#17" back.
let hashBusy = false;
function hashToBar(needSpace: boolean) {
  const c: any = caretLine(); if (!c || !HASH_BAR.test(c.before)) return false;
  const d = (c.node as Text).data.slice(0, c.off), m = d.match(HASH_BAR); if (!m || (needSpace ? m[3].length !== 1 : m[3].length > 0)) return false;
  // Two single inserts, never a replacement: replacing a whole line's words makes Chrome drop the line's hidden "@N" and its time.
  const at = (n: number) => { const r = document.createRange(); r.setStart(c.node, n); r.collapse(true); const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r); };
  const tail = (c.node as Text).data.length - c.off;
  hashBusy = true;
  at(c.off - m[3].length); document.execCommand('insertText', false, ']');
  at(m.index! + m[1].length); document.execCommand('insertText', false, '[');
  hashBusy = false;
  at((c.node as Text).data.length - tail); return true;
}
// Left at the end of an edited line without a space after it: written when the text is read.
function hashEnds() {
  const had = new Set(model.lines.map(l => l.trim()));
  for (const el of edLines()) {
    const t = edText(el); if (!HASH_BAR.test(t) || had.has(t.trim())) continue;
    const tn: any[] = []; const walk = (n: any) => { for (const c of n.childNodes) { if (c.nodeType === 3) { if (/\S/.test(c.data)) tn.push(c); } else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } }; walk(el);
    const l = tn.pop(); if (l) l.data = l.data.replace(HASH_BAR, '$1[#$2]$3');
  }
}
// The same in a plain text box (the </> view, the whole piece as text).
function hashInBox(ta: HTMLTextAreaElement) {
  ta.addEventListener('input', (e) => {
    if (e.isComposing || !/^insert(Text|LineBreak|Paragraph)$/.test(e.inputType || '') || ta.selectionStart !== ta.selectionEnd) return;
    const i = ta.selectionStart, ls0 = ta.value.lastIndexOf('\n', i - 2) + 1, m = ta.value.slice(ls0, i).match(HASH_BAR); if (!m || m[3].length !== 1) return;
    ta.setRangeText('[#' + m[2] + ']' + m[3], ls0 + m.index! + m[1].length, i, 'end');
  });
}
function lineTagSheet(li: number, g: HTMLSpanElement, lp: Parts, own: boolean) {
  const inh = own ? null : lp;
  showSheet(tx('Who sings this line?'), UI.PickParts, { value: lp,
    note: tx('Pick the parts that sing this line, or All. It is saved in the text as “[TB] ” at the start of the line.'),
    done: (cur: Parts) => {
      closeSheet(); if (own && cur === lp) return;
      // Inside a [T+B] … block an untagged line already belongs to the block; "[All] " overrides it.
      const blk = own ? (() => { for (let k = li - 1; k >= 0; k--) { if (model.partLbl[k] != null) return model.partLbl[k]; if (model.labels[k] || !/\S/.test(model.lines[k])) return model.secVoice[k] || ''; } return ''; })() : (inh || '');
      const mid = model.tagAt[li] && g.parentNode?.querySelector<HTMLElement>('.mk-e-voice');   // "[#17] [TB] words": changed where it stands
      if (mid) { if (cur !== blk) mid.textContent = '[' + partsLabel(cur) + ']'; else { const nx = mid.nextSibling; if (nx?.nodeType === 3) nx.data = nx.data.replace(/^\s+/, ''); mid.remove(); } }
      else g.dataset.prefix = cur === blk ? '' : '[' + partsLabel(cur) + '] ';
      lyrDirty = true; commitLyricEdits();
    } });
}
function renderLyrics() {
  if (rawTa?.isConnected) applyRaw();   // pending raw text edits first
  const ed = lyricEditable(), keepY = !compRender && scoreEl.childNodes.length && viewHeld() ? main.scrollTop : null;
  scoreEl.className = 'gut lyrics' + (ed ? ' editing' : ''); scoreEl.textContent = ''; segEls = [];
  if (ed && trackRowEl) { trackRowEl.classList.add('virt'); trackRowEl.contentEditable = 'false'; scoreEl.append(trackRowEl); renderTrackRow(); }
  scoreEl.contentEditable = ed ? 'true' : 'false'; scoreEl.spellcheck = false; lyrDirty = false;
  if (ed) scoreEl.setAttribute('aria-label', tx('Text editor')); else scoreEl.removeAttribute('aria-label');
  model = lyricModel(piece.score!);
  if (!compRender) syncTextBtns(); rawTa = null;
  if (ed && rawOn) { if (!compRender) syncMergeBtn(mergeGroups(model)); renderRaw(); closeTimePop(); if (keepY != null) main.scrollTop = keepY; return; }
  scoreEl.classList.toggle('hasparts', model.lineParts.some(Boolean));
  let prevLp: string | null = null;   // practice view: a small part label above the first line of each run of tagged lines
  const mp = ed && isLinked(piece) ? linkMaps(viewsOf(piece).sv!, piece.score!, model) : null;
  gptMap = mp && ptsColOn() ? mp : null; if (gptMap) gptMap.noBar = barsWithoutPoint(viewsOf(piece).sv!.score, model, mp!); scoreEl.classList.toggle('haspts', !!gptMap);
  const off = ed ? new Set() : offTrackLines(model), many = piece.tracks.length > 1;
  let row: HTMLDivElement | null = null;   // practice: the line that a "|"-joined next line goes on in
  model.order.forEach((li, oi) => {
    if (off.has(li)) return;
    if (!model.joinPrev[li]) row = null;
    const line = model.lines[li], vl = model.virt.has(li);
    if (model.labels[li]) {
      prevLp = model.secVoice[li] != null ? model.secVoice[li] + model.voiceLbl[li] : null;
      if (!ed) { scoreEl.append(...sectRows(model, li, segEls, piece.anchors)); return; }
      const own = model.lineSegs[li]?.[0]?.mark ? model.lineSegs[li][0] : null;   // "[Pitch: D]" above words: a time of its own
      const d = own ? markRow(line, true, vl, own, segEls)! : h('div', { class: 'sect' + (vl ? ' virt' : '') }); if (!own) fillText(d, line.trim(), true, li, 0, false);
      if (!vl && (many || model.secTracks[li])) d.append(h('span', { class: 'stk', contenteditable: 'false', role: 'button', tabindex: '0', title: tx('Which tracks have this section'), 'data-li': li, 'data-raw': line.trim() }, model.secTracks[li] ? '♪ ' + model.secTracks[li].join(', ') : tx('♪ All tracks')));
      scoreEl.append(d); const er = own || model.ebar.has(li) ? null : emptyRow(model, li, true, segEls); if (er) scoreEl.append(er); return;
    }
    if (model.marks[li]) { const r = ed ? (model.ebarOf.has(li) ? ebarRow(model, li, segEls) : markRow(line, ed, vl, model.lineSegs[li]?.[0], segEls)) : practiceMarkLine(model, li, oi, segEls, piece.anchors); if (r) scoreEl.append(r); return; }
    if (model.partLbl[li] != null) { const pl = model.partLbl[li]; prevLp = pl + (model.voiceLbl[li] || ''); const d = h('div', { class: 'sect plabel' + (vl ? ' virt' : ''), 'data-p': pl || 'all' }); if (!ed) { scoreEl.append(partHead(model, li)); return; } d.textContent = line.trim(); if (vl) d.contentEditable = 'false'; scoreEl.append(d); return; }
    const segs = model.lineSegs[li];
    if (!segs.length) { prevLp = null; const g = h('div', { class: 'gap' + (vl ? ' virt' : '') }); if (ed && !vl) g.append(h('br')); if (vl) g.contentEditable = 'false'; scoreEl.append(g); return; }
    const lp = model.lineParts[li] || '';
    if (!ed && row) { row.append(' '); const host = joinPiece(row, lp, model.voiceLbl[li]); fillSegs(host, li, segs); return; }
    const chain = ed ? null : joinChain(model, oi, off);
    const div = h('div', { class: 'line' + (vl ? ' virt' : '') + (lp ? ' tagged' : '') + (ed && model.joinPrev[li] ? ' cont' : ''), 'data-parts': lp, 'data-p': lp || 'all' }); if (vl && ed) div.contentEditable = 'false';
    if (chain?.mixed) { delete div.dataset.parts; div.dataset.p = 'mix'; div.classList.add('mixed'); div.classList.toggle('tagged', chain.tagged); }
    if (ed) div.append(gutterFor(li, segs, lp, vl));
    else if (chain?.mixed) prevLp = null;
    else { const pk = lp + (model.voiceLbl[li] || ''); if (lp && pk !== prevLp) scoreEl.append(h('div', { class: 'plabel mini' + (vl ? ' virt' : ''), 'data-p': lp, 'aria-hidden': 'true' }, partChip(lp, model.voiceLbl[li]))); prevLp = pk; }
    if (chain) row = div;
    if (chain?.mixed) { fillSegs(joinPiece(div, lp, model.voiceLbl[li]), li, segs); scoreEl.append(marginBars(div)); return; }
    fillSegs(div, li, segs);
    scoreEl.append(ed ? div : marginBars(div));
  });
  // Edit: the end of the piece, a line of its own after the last, to time when the last words end. Practice hides it.
  const fs = model.segs[model.fin];
  if (ed && fs) {
    const sp = h('span', { class: 'seg eseg', 'data-i': fs.index, title: tx('End of the piece: give it the time the last words end. Practice doesn’t show it.') }, tx('End'));
    const div = h('div', { class: 'line endrow virt', 'data-p': 'all', 'data-seg': fs.index, contenteditable: 'false' });
    div.append(gutterFor(END_LINE, [fs], '', false, true), sp); segEls[fs.index] = sp; scoreEl.append(div);
  }
  scoreEl.classList.toggle('hasbars', !ed && !!scoreEl.querySelector('.barm'));
  applyPartDim(); if (ed) showMerges();
  if (compRender) { refreshGutter(); return; }
  closeTimePop(); refreshGutter();
  if (keepY != null) main.scrollTop = keepY;
  highlight(true);
  function fillSegs(div: HTMLElement, li: number, segs: any[]) {
    const line = model.lines[li], vl = model.virt.has(li);
    if (segs[0].ch > 0) { if (!ed && model.prefixEnd[li]) { /* the part shows as the margin bar and the label above */ } else if (!(ed && model.prefixEnd[li])) div.append(line.slice(0, segs[0].ch)); }
    segs.forEach((s_: any, k: number) => {
      const raw = line.slice(s_.ch, s_.end), body = raw.replace(/\s+$/, ''), trail = raw.slice(body.length);
      const sp = h('span', { class: 'seg' + (s_.brk ? ' brk' : ''), 'data-i': s_.index });
      if (ed) {
        if (k > 0 && !vl) sp.append(h('span', { class: 'bk' }, '| '));
        const j_ = vl ? null : mp?.jumps.get(s_.index); if (j_ != null) sp.append(h('span', { class: 'lk' }, (j_ < 0 ? '@-' : '@' + (j_ + 1)) + ' '));
        fillText(sp, body, true, li, s_.ch, false, model.tagAt[li]);
      } else fillText(sp, body, false, li, s_.ch, true, model.tagAt[li], noteOffAt(model, li));
      div.append(sp); if (trail) div.append(trail);
      segEls[s_.index] = sp;
    });
    // Edit: the "|" that joins the next line stays in the text but is hidden; CSS shows ↵ here and ↳ on the next line
    // (Dan 2026-12-16). Not editable, so Backspace at the line end removes the soft break in one go.
    const je = joinEnd(line); if (ed && je != null) { const rest = line.slice(je), bar = rest.indexOf('|'); div.append(rest.slice(0, bar), h('span', { class: 'bk jn', contenteditable: 'false', title: tx('Soft break: the next line goes on from this one') }, h('span', { class: 'jbar' }, rest.slice(bar)))); }
  }
}
// Practice: a line ending in "|" and the lines it joins show as one line. When their voice parts differ, each part
// gets its own chip and dims on its own, so the line itself carries no part.
function joinChain(md: TextModel, oi: number, off: any) {
  const li = md.order[oi], ps = [md.lineParts[li] || '']; let n = 0;
  for (let k = oi + 1; k < md.order.length && md.joinPrev[md.order[k]]; k++) { if (off?.has(md.order[k])) continue; n++; ps.push(md.lineParts[md.order[k]] || ''); }
  if (!n) return null;
  return { mixed: ps.some(p => p !== ps[0]), tagged: ps.some(Boolean) };
}
function joinPiece(div: HTMLDivElement, lp: Parts, label: string) {
  if (!div.classList.contains('mixed')) return div;
  const sp = h('span', { class: 'jpart', 'data-parts': lp, 'data-p': lp || 'all' }); if (lp) sp.append(partChip(lp, label), ' ');
  div.append(sp); return sp;
}
// Edit: the chip on a section label picks the tracks that have this section ("[Pitches | Bass, Tenor]").
scoreEl.addEventListener('click', (e: UiEvent) => { const c = e.target.closest<HTMLElement>('.stk[data-li]'); if (c && scoreEl.contains(c)) { e.preventDefault(); e.stopPropagation(); sectionTracksSheet(+(c as HTMLElement).dataset.li!, (c as HTMLElement).dataset.raw!); } }, true);
scoreEl.addEventListener('keydown', (e: UiEvent) => { const c = e.target.closest?.('.stk[data-li]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sectionTracksSheet(+(c as HTMLElement).dataset.li!, (c as HTMLElement).dataset.raw!); } });
function sectionTracksSheet(li: number, raw: string) {
  commitLyricEdits();
  const lines = (piece.score!.text || '').replace(/\r\n?/g, '\n').split('\n');
  if ((lines[li] || '').trim() !== raw) { const k = lines.findIndex(l => l.trim() === raw); if (k < 0) return toast(tx('Could not find that section. Try again.')); li = k; }
  const md = lyricModel(piece.score!), name = md.labels[li] || tx('Section'), cur = md.secTracks[li] || null;
  const tracks = byVoice(piece.tracks).map(t => ({ t, name: trackName(t).replace(/[,|\]\[]/g, ' ').trim(), on: !!cur && trackInList(cur, t) }));
  const write = (list: any[]) => {
    pushUndo();
    // "[Tracks: …]" beside the name is changed where it stands (one on a line below is dropped); else "[Name | tracks]".
    const isTr = (x: string) => markOf(x)?.k === 'tracks', noTr = (l: string) => l.replace(MARK_RE, (a, x: any) => isTr(x) ? '' : a).replace(/\s{2,}/g, ' ').trim();
    const here = [...lines[li].matchAll(MARK_RE)].find(m => isTr(m[1]));
    for (let k = li + 1; k < lines.length && !md.labels[k]; k++) if (md.marks[k]) lines[k] = noTr(lines[k]);
    if (here && list.length) lines[li] = lines[li].replace(here[0], () => '[' + dirWord('tracks') + ': ' + list.join(', ') + ']');
    else { lines[li] = noTr(lines[li]); const raw0 = lineKind(lines[li]).raw, nm0 = raw0.slice(1, -1).split('|')[0].trim(); lines[li] = lines[li].replace(raw0, () => '[' + nm0 + (list.length ? ' | ' + list.join(', ') : '') + ']'); }
    piece.score = { ...piece.score!, text: lines.join('\n') }; vCache = null;
    savePiece(); closeSheet(); renderLyrics(); renderComp(); navSoon();
    toast(list.length ? tx('“{name}” is now only for {join}.', { name, join: list.join(', ') }) : tx('“{name}” is for all tracks.', { name }));
  };
  showSheet(tx('Tracks for “{name}”', { name }), UI.SectionTracks, { tracks, now: cur?.join(', '), save: write });
}
// Reads the edited lyrics pane back: text, soft breaks ("|"), @N / @- marks, and keeps each line's timings.
let lyrDirty = false;
scoreEl.addEventListener('input', (e: UiEvent) => { if (scoreEl.isContentEditable && !hashBusy) { lyrDirty = true; if (!e.isComposing && e.inputType === 'insertText' && /^\s$/.test(e.data || '')) hashToBar(true); bracketCheck(e); dropFilledDashes(); } });
scoreEl.addEventListener('beforeinput', (e: UiEvent) => {
  if (e.inputType !== 'insertParagraph' || !scoreEl.isContentEditable || e.isComposing || document.querySelector<HTMLElement>('.bpop')) return;
  if (hashToBar(false)) { e.preventDefault(); document.execCommand('insertParagraph'); }
});
// Lines without words show a dash (roDash). It goes as soon as words are typed after it. When the words of a section are
// typed on another line, its whole dash row goes (hidden, so the text read on commit still knows the section had it:
// its time and point then move to the first new line).
const dashKeep = new WeakMap(), keepDash = (r: HTMLElement) => { dashKeep.set(r, { dash: r.querySelector('.rodash'), gut: r.querySelector('.gtag') }); return r; };
const DASH_ROWS = ':scope > .erow, :scope > .ebar, :scope > .dashed';
const rowWords = (r: any) => { const t = edText(r).trim(); return r.classList.contains('erow') ? !!t : !!t && lineKind(t)?.type !== 'marks'; };
function dropFilledDashes() {
  for (const r of scoreEl.querySelectorAll(DASH_ROWS)) {
    if (r.querySelector('.rodash')) continue;
    const k = dashKeep.get(r), t = edText(r).trim();
    if (!k) { r.className = 'line'; delete r.dataset.seg; }   // Enter splits a dash row: the new part is an ordinary line
    else if (r.classList.contains('erow') ? !t : lineKind(t)?.type === 'marks') {   // deleting the last typed letter took the dash (and the time) with it
      const c = caretSpot()?.el === r; r.querySelectorAll('br').forEach((b: HTMLElement) => b.remove());
      if (k.gut && !r.querySelector('.gtag')) r.prepend(k.gut);
      r.append(k.dash, CARET); if (c) caretAfterDash(r);
    }
  }
  const rows = scoreEl.querySelectorAll(DASH_ROWS); if (!rows.length) return;
  const lines = readEditedLines(), md = lyricModel({ text: parseLyricLines(lines.map(l => l.raw)).text, breaks: [] }), full = new Set();
  lines.forEach((L, i) => {
    if (L.emark == null) return;
    let k = i; while (k >= 0 && !md.labels[k]) k--;
    const s0 = k >= 0 ? md.lineSegs[k]?.[0] : null; if (!s0?.empty || s0.mark) full.add(L.emark);
  });
  rows.forEach((r: any) => { const own = rowWords(r); r.classList.toggle('typed', own); r.classList.toggle('filled', !own && !r.classList.contains('dashed') && full.has(+r.dataset.seg)); });
}
// The dash row the caret is in, while it has no words. after: the caret stands behind the dash.
function caretDash() {
  const sel = getSelection(); if (!scoreEl.isContentEditable || !sel!.rangeCount || !sel!.isCollapsed || !scoreEl.contains(sel!.anchorNode)) return null;
  const n = sel!.anchorNode, row = ((n!.nodeType === 1 ? n : n!.parentNode) as HTMLElement)?.closest?.('.erow, .ebar, .dashed'); if (!row || row.parentNode !== scoreEl) return null;
  const dash = row.querySelector<HTMLElement>('.rodash'); if (!dash || rowWords(row)) return null;
  const r = document.createRange(); r.setStartAfter(dash); r.collapse(true);
  return { row, dash, after: sel!.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, r) >= 0 };
}
function caretAt(r: Range) { r.collapse(true); const sel = getSelection(); sel!.removeAllRanges(); sel!.addRange(r); }
function caretAfterDash(row: HTMLElement) {
  const dash = row.querySelector<HTMLElement>('.rodash'); if (!dash) return;
  let t = row.lastChild; if (t?.nodeType !== 3 || !(dash.compareDocumentPosition(t) & 4)) row.append(t = document.createTextNode(CARET));
  const r = document.createRange(); r.setStart(t, (t as Text).data.length); caretAt(r);
}
// A tap on the dash (or beside it) puts the caret after it.
document.addEventListener('click', e => {
  if (mode !== 'sync' || !scoreEl.isContentEditable || !scoreEl.contains(e.target) || (e.target as HTMLElement).closest<HTMLElement>('.gtag') || !getSelection()!.isCollapsed) return;
  const row = (e.target as HTMLElement).closest<HTMLElement>('.erow, .ebar, .dashed'); if (!row || rowWords(row)) return;
  if (!(e.target as HTMLElement).closest<HTMLElement>('.rodash') && !row.classList.contains('erow') && !caretDash()?.after) return;
  scoreEl.focus({ preventScroll: true }); caretAfterDash(row); if (!lyrDirty) edCaretEl = row;
});
// Backspace after a dash steps back before it, Delete never pulls a dash up into the line above, Enter goes on below the dash.
let dashEnter = false;
scoreEl.addEventListener('beforeinput', (e: UiEvent) => {
  if (e.isComposing || dashEnter || document.querySelector<HTMLElement>('.bpop')) return;
  // Deleting the last typed words brings the dash back. Done here: Chrome would take the whole row away with them.
  if (/^delete/.test(e.inputType)) {
    const t = e.getTargetRanges()[0], n = t?.startContainer, row: any = ((n?.nodeType === 1 ? n : n?.parentNode) as HTMLElement)?.closest?.('.erow.typed, .ebar.typed, .dashed.typed'), dash = row?.querySelector('.rodash');
    if (dash && row!.contains(t.endContainer)) {
      const all = document.createRange(); all.setStartAfter(dash); all.setEnd(row!, row!.childNodes.length);
      const cut = document.createRange(); cut.setStart(t.startContainer, t.startOffset); cut.setEnd(t.endContainer, t.endOffset);
      const left = all.toString().replace(/\ufeff/g, '').length - cut.toString().replace(/\ufeff/g, '').length;
      if (left <= 0 && all.comparePoint(t.startContainer, t.startOffset) >= 0) { e.preventDefault(); all.deleteContents(); caretAfterDash(row); lyrDirty = true; dropFilledDashes(); return; }
    }
  }
  if (e.inputType === 'deleteContentBackward') {
    const c = caretDash(); if (!c) return;
    if (c.row.classList.contains('erow')) {
      e.preventDefault(); let p: any = c.row.previousElementSibling; while (p && p.classList.contains('virt')) p = p.previousElementSibling;
      if (p) placeCaret(edLines().indexOf(p), edText(p).length);
    } else if (c.after) { e.preventDefault(); const r = document.createRange(); r.setStartBefore(c.dash); caretAt(r); }
  } else if (e.inputType === 'deleteContentForward') {
    const c: any = caretSpot(); if (!c || c.off < edText(c.el).length) return;
    if ((c.el as HTMLElement).querySelector<HTMLElement>('.rodash') || (c.el as HTMLElement).nextElementSibling?.classList.contains('erow')) e.preventDefault();
  } else if (e.inputType === 'insertParagraph') {
    const c: any = caretDash(); if (!c || !(c.after || caretSpot()?.off! >= edText(c.row).length)) return;
    e.preventDefault(); caretAfterDash(c.row); dashEnter = true; document.execCommand('insertParagraph'); dashEnter = false;
  }
});
