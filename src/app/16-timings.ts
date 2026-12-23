/* ---------- Sync: out-of-order lyric timings ---------- */
// A timing is out of order when a later line has an earlier time. Per part, keep the longest run in order; flag the rest.
let badKey = '', badVal: Set<Anchor> & { md?: TextModel } = new Set();
function badTimes(): Set<Anchor> {
  if (!model || !isLyrics()) return new Set();
  const an = piece.anchors; let key = an.length + '|' + editFor + '|';
  for (const a of an) key += a.t + ':' + a.line + ':' + a.ch + ':' + (a.parts || '') + ',';
  if (key === badKey && badVal.md === model) return badVal;
  const bad: typeof badVal = new Set(), pos = timingPos();
  const parts = editFor ? [editFor] : an.some(a => a.parts) || model.lineParts.some(Boolean) ? ['S', 'A', 'T', 'B'] : [''];
  for (const p of parts) {
    const list = an.filter(a => a.line != null && forPart(a, p, model)).map(a => ({ a, s: pos.get(a) ?? -1, t: a.t })).filter(x => x.s >= 0).sort((x, y) => x.s - y.s || x.t - y.t);
    // Longest run of times in order (patience sorting, from the end, so a tie keeps the earlier lines and flags the later ones).
    const tails: number[] = [], tailIdx: number[] = [], prev: number[] = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const v = -list[i].t;
      let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] <= v) lo = m + 1; else hi = m; }
      tails[lo] = v; tailIdx[lo] = i; prev[i] = lo ? tailIdx[lo - 1] : -1;
    }
    const keep = new Set(); for (let i = tailIdx[tails.length - 1] ?? -1; i >= 0; i = prev[i]) keep.add(i);
    list.forEach((x, i) => { if (!keep.has(i)) bad.add(x.a); });
  }
  badKey = key; badVal = bad; bad.md = model; return bad;
}
// Where each timing sits in reading order (repeats and verse copies routed to the copy being sung).
function timingPos() {
  const rank = new Map<number, number>(); let k = 0;
  for (const li of model.order) for (const sg of model.lineSegs[li] || []) rank.set(sg.index, k++);
  rank.set(model.fin, k++);   // the end line comes last
  // Position follows the line a timing is on. Only a repeated section shown again ("expand repeats") sends a later timing
  // to its copy; verses sung to the same music are not used here, so a wrong time never moves a line into another verse.
  const m = new Map<Anchor, number>(); let prev = -1;
  for (const a of [...piece.anchors].sort((x, y) => x.t - y.t)) {
    const k = segOf(a); if (k < 0) continue;
    const g = model.virt.has(a.line!) ? null : model.alts?.get(k); let r: number = rank.get(k) ?? -1;
    if (g) { const rs = g.map(x => rank.get(x) ?? -1).sort((x, y) => x - y); r = rs.find(x => x > prev) ?? rs[0]; }
    m.set(a, r); if (r > prev && !g) prev = r; else if (g) prev = Math.max(prev, r);
  }
  return m;
}
// Timings that belong to the part being edited (explicit part timings, or line timings on lines of that part).
function editsTiming(a: Anchor) { return a.parts ? a.parts === editFor : !editFor || (model?.timeParts[a.line!] || '') === editFor; }
let edSegC: { an: Anchor[]; sig: number; md: TextModel; m: Map<Anchor, number> } | null = null;
function edSeg(a: Anchor): number {
  const an = piece.anchors; let sig = an.length; for (const x of an) sig += x.t * 1e-6 + (x.line || 0) + x.ch! * 1e-3;
  if (!edSegC || edSegC.an !== an || edSegC.sig !== sig || edSegC.md !== model) {
    const m = new Map<Anchor, number>(), rank = new Map<number, number>(), prev = new Map<Parts, number>(); let k = 0;
    for (const li of model.order) for (const sg of model.lineSegs[li] || []) rank.set(sg.index, k++);
    rank.set(model.fin, k++);
    for (const x of [...an].sort(byT)) {
      if (x.line == null) continue; let sgi = segOf(x); const g = model.virt.has(x.line) ? null : model.alts?.get(sgi);
      if (g) { const key = x.parts || '', pv = prev.get(key) ?? -1; sgi = g.find(y => (rank.get(y) ?? -1) > pv) ?? g[0]; }
      m.set(x, sgi); prev.set(x.parts || '', Math.max(prev.get(x.parts || '') ?? -1, rank.get(sgi) ?? -1));
    }
    edSegC = { an, sig, md: model, m };
  }
  return edSegC.m.get(a) ?? segOf(a);
}
function lineTimings(seg: number) { return piece.anchors.filter(x => x.line != null && edSeg(x) === seg); }
function lineTiming(seg: number) { const c = lineTimings(seg); return c.find(x => forPart(x, editFor, model) && editsTiming(x)) || c.find(x => forPart(x, editFor, model)) || c[0]; }
/* ---------- Repeated sections ---------- */
// A label with no words of its own ("[Chorus]" again) shows the earlier section's lines as copies. Each copy has its own
// times, kept on its copied lines. A copy that gets a time on its first line and has none on the others takes the gaps of
// the section it copies, shifted to that start. "[Chorus] [=]" keeps those gaps for good: its later lines follow along.
function copyPairs(md: TextModel, li: number): [Seg, Seg][] {
  const rs = md.repSec?.get(li); if (!rs) return [];
  const out: [Seg, Seg][] = [];
  for (const vl of rs.lines) {
    const sl = md.repOf.get(vl)?.src, a = md.lineSegs[vl] || [], b = md.lineSegs[sl!] || [];
    a.forEach((sg, i) => { if (b[i]) out.push([b[i], sg]); });
  }
  return out;
}
function sameCopySeg(seg: number) {
  const sg = model?.segs[seg], rp = sg && model.repOf?.get(sg.line); if (!rp || !model.sameSec?.has(rp.sec)) return null;
  const pr = copyPairs(model, rp.sec); if (!pr.length || pr[0][1] === sg) return null;
  return { name: labelDisp(model.labels[model.repSec.get(rp.sec)!.src]) };
}
function copyTimes() {
  const v = piece?.score && viewsOf(piece).lv; if (!v) return false;
  const md: TextModel = lyricModel(v.score); tidyGroups(md); if (!md.repSec?.size) return false;
  let an = viewAnchors(piece, v), changed = false;
  const key = (a: Anchor) => a.parts || '', lim = v.active && model ? onePassEnd() : Infinity;
  for (const [li, rs] of md.repSec) {
    const pr = copyPairs(md, li); if (!pr.length) continue;
    if (pr[0][1].index >= lim) continue;   // one-verse track: later passes reuse the first pass's times
    // "0:45 [Chorus]": a time typed on a repeat's label goes to its first copied line
    if (an.some(a => a.line === li)) { const f = pr[0][1]; an = an.map(a => a.line === li ? { ...a, line: f.line, ch: f.ch } : a); changed = true; }
    const on = (sg: Seg) => an.filter(a => a.line != null && segOf(a, md) === sg.index);
    const keys = new Set(on(pr[0][1]).map(key));
    for (const P of keys) {
      const srcT = (sg: Seg) => on(sg).filter(a => key(a) === P).sort(byT)[0]?.t;
      const c0 = on(pr[0][1]).find(a => key(a) === P && !a.via), t0 = srcT(pr[0][0]); if (!c0 || t0 == null) continue;
      const same = md.sameSec.has(li), rest = pr.slice(1);
      if (!same && rest.some(([, c]) => on(c).some(a => key(a) === P))) continue;   // the copy already has its own times
      for (const [s_, c] of rest) {
        const ts = srcT(s_), want = ts == null ? null : Math.max(0, c0.t + ts - t0), have = on(c).filter(a => key(a) === P);
        if (have.length === (want == null ? 0 : 1) && (want == null || have[0].t === want)) continue;
        an = an.filter(a => !have.includes(a));
        if (want != null) an.push({ t: want, line: c.line, ch: c.ch, ...(P ? { parts: P } : {}) });
        changed = true;
      }
    }
  }
  if (!changed) return false;
  setViewAnchors(piece, v, an.sort(byT));
  if (typeof curIdx !== 'undefined') curIdx = -2;
  requestAnimationFrame(() => refreshGutter());
  return true;
}
// Inferred times (shown grey in the gutter, not editable there): an untimed line takes the time practice gives it.
// One-verse tracks: a line after the first pass gets its time from the matching line of the first pass. An untimed
// verse sung to an earlier timed one (verseInfo base) takes that verse's times. A repeated section's copied lines
// ("[Chorus]" again) take the times of the lines they copy, after the first pass or once an earlier verse reuses times.
function autoTiming(seg: number) {
  const late = lateSeg(seg);
  let sg = model.segs[seg]; if (!sg) return null;
  const vi = verseInfo(model, piece.anchors);
  const afterAlt = (li: number) => { const bi = vi.blocks.indexOf(vi.blockOfLine.get(li)); return bi > 0 && vi.blocks.slice(0, bi).some(b => b.base); };
  let from: number | null = null;
  for (let n = 0; n < 8; n++) {
    const li = sg.line, k = Math.max(0, (model.lineSegs[li] || []).indexOf(sg));
    let tl: number | null | undefined = null;
    if (model.virt.has(li)) { if (!late && !afterAlt(li)) return null; tl = model.repOf.get(li)?.src; }
    else { const b = vi.blockOfLine.get(li); if (!b?.base) return null; tl = b.base.lines[b.lines.indexOf(li)]; }
    const ts = (tl != null && model.lineSegs[tl]) as Seg[]; if (!ts?.length) return null;
    sg = ts[Math.min(k, ts.length - 1)]; from = from ?? tl!;
    const a = lineTiming(sg.index); if (a) return { t: a.t, from, copy: model.virt.has(model.segs[seg].line) };
  }
  return null;
}
// ▶ left of a time in the gutter: play from that moment (the time itself opens its menu).
function playBtn(t: number) {
  const b = h('button', { type: 'button', class: 'gplay', 'aria-label': tx('Play from {time}', { time: fmt(t) }), onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); lastUserScroll = 0; playFrom(Math.max(0, t - 300)); } });
  b.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>'; return b;
}
function refreshGutter() {
  // raw text view: timings set with Next, Undo or the panel show up in it while it holds no typed changes
  if (rawTa?.isConnected) { if (rawTa.value.replace(/\s+$/, '') === rawBase) { const st = rawTa.selectionStart; rawBase = rawTextNow(); if (rawTa.value !== rawBase) { rawTa.value = rawBase; rawTa.setSelectionRange(st, st); } } return; }
  if (!lyricEditable() || !model) return;
  const bad = badTimes(), lim = onePassEnd();
  scoreEl.querySelectorAll('.gtimes').forEach((box: HTMLElement) => {
    const seg = +box.dataset.seg!, hd = model.segs[seg]?.with;
    if (hd != null) {   // "[+]": the time of the line it goes with; a tap opens that one's menu
      const src = scoreEl.querySelector(`.gtimes[data-seg="${hd}"] .gtime`); box.textContent = '';
      const b = h('button', { type: 'button', class: 'gtime auto', title: tx('Same time as the line above'), 'aria-label': tx('Same time as the line above') }, src?.firstChild?.textContent || '–');
      b.onclick = (e: Event) => { e.preventDefault(); e.stopPropagation(); scoreEl.querySelector(`.gtimes[data-seg="${hd}"] .gtime`)?.click(); };
      box.append(h('span', { class: 'grow' }, h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b)); return;
    }
    const cs = sameCopySeg(seg);
    if (cs) {   // "[Chorus] [=]": the copy's lines after its first follow the section it copies
      const a = lineTiming(seg); box.textContent = '';
      const b = h('button', { type: 'button', class: 'gtime auto', 'data-seg': seg, title: tx('Same times as “{name}”, from this section’s first line', { name: cs.name }) }, a ? fmt(a.t) : '–');
      b.onclick = (e: Event) => { e.preventDefault(); e.stopPropagation(); toast(tx('This section keeps the times of “{name}” ([=] on its label). Set its first line, or remove [=] to time each line.', { name: cs.name }), 4200); };
      box.append(h('span', { class: 'grow' }, a ? playBtn(a.t) : h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b)); return;
    }
    const all = lineTimings(seg), au = all.length ? null : autoTiming(seg);
    const multi = all.length > 1 && all.some(x => x.parts);
    const list = multi ? [...all].sort((x, y) => x.t - y.t) : [lineTiming(seg)].filter(Boolean);
    box.textContent = ''; box.classList.toggle('multi', multi);
    const late = lateSeg(seg);
    if (!list.length) {
      const b = h('button', { type: 'button', class: 'gtime' + (au ? ' auto' : ' none'), 'data-seg': seg, title: au ? (au.copy ? tx('Automatic: same as the line this repeat copies') : tx('Automatic: same as the matching line in the first verse')) : '',
        'aria-label': au ? tx('Automatic {time}, from the first verse. Hear it', { time: fmt(au.t) }) : late ? tx('No timing: this track has one verse') : tx('No timing yet. Options') }, au ? fmt(au.t) : '–');
      b.onclick = (e: Event) => { e.preventDefault(); e.stopPropagation(); commitLyricEdits();
        if (au?.copy && !late) return toast(tx('This repeat uses the times of the section it copies. Change them there, or tap ▶ to hear it.'), 4200);
        if (au) return toast(tx('This verse uses the first verse’s timings. Change them there.'));
        if (late) return toast(tx('This track has one verse. Later verses reuse its timings.'));
        timePop(seg, null); };
      box.append(h('span', { class: 'grow' }, au ? playBtn(au.t) : h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b));
    } else for (const a of list) {
      const pl = a.parts ? partsLabel(a.parts) : multi ? tx('All') : '';
      const cf = lineConflicts(a), pn = a.via ? tx('Time of point {n}', { n: linkedPoint(seg) }) : cf.length ? tx('Point {n} has another time ({time})', { n: cf[0].n, time: fmt(cf[0].t, true) }) : '';
      const b = h('button', { type: 'button', title: pn || null, class: 'gtime' + (a.via ? ' auto' : '') + (cf.length ? ' conf' : '') + (a === stretchFrom ? ' sfrom' : '') + (isJust(a) ? ' just' : '') + (bad.has(a) ? ' bad' : '') + (multi && editFor && !forPart(a, editFor, model) ? ' dim' : ''), 'data-seg': seg,
        'aria-label': (bad.has(a) ? tx('Out of order:') + ' ' : '') + (pl ? tx('{time} for {parts}. Hear it and fix it', { time: fmt(a.t), parts: pl }) : tx('{time}. Hear it and fix it', { time: fmt(a.t) })) + (pn ? '. ' + pn : '') }, fmt(a.t), multi ? h('small', null, pl) : null);
      b.onclick = (e: Event) => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); timePop(seg, a); };
      box.append(h('span', { class: 'grow' }, playBtn(a.t), b));
    }
    const ln = box.closest<HTMLElement>('.line'); if (ln) ln.style.minHeight = multi ? (list.length * 2.1) + 'rem' : '';
  });
}
function stretchTo(a: Anchor, l2: number) {
  const f = stretchFrom?.t, l = a.t;
  if (f == null || !(l > f) || !(l2 > f + 100)) return toast(tx('Play past the start of the stretch first.'));
  const m = (x: number) => x <= f ? x : x <= l ? Math.round(f + (x - f) * (l2 - f) / (l - f)) : Math.round(x + l2 - l);
  pushUndoAll(); takeActive = false;
  for (const host of [piece, piece.alt]) if (host?.anchors) { for (const x of host.anchors) x.t = m(x.t); host.anchors.sort(byT); }
  stretchFrom = a;   // the next stretch can go on from here
  deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
  toast(tx('Stretched: {time} is now {time2}, the lines between scaled and the ones after moved with it. The next stretch starts here. Undo brings back the times before.', { time: fmt(l, true), time2: fmt(l2, true) }), 6000);
}
/* ---------- Copy timings from one section to another ---------- */
// Sections are the [Verse 1] / [Chorus] blocks (or blank-line blocks in older pieces). A section's timings can be copied
// to any other section: same gaps between lines, a new start time. Lines are matched in order (line 1 to line 1 …).
function copySections(): TextSection[] {
  if (!model?.lineSegs) return [];
  const blocks = verseInfo(model, piece.anchors).blocks.filter(b => !b.virtual && b.lines.length);
  return blocks.map((b, i) => {
    const name = labelDisp(b.name) || tx('Section {n}', { n: i + 1 });
    // Each line's segments with the time the edited part follows there. A section that repeats can hold two times on a
    // line (one per pass): take them in order, so a later pass doesn't mix into the first one.
    let prev = -Infinity; const src: TextSection['src'] = [];
    b.lines.forEach((li: number, j: number) => (model.lineSegs[li] || []).forEach((sg, k) => {
      const c = lineTimings(sg.index).filter(a => forPart(a, editFor, model)).map(a => a.t).sort((x, y) => x - y);
      if (!c.length) return; const t = c.find(x => x >= prev) ?? c[0]; prev = t; src.push({ j, k, t });
    }));
    return { ...b, name, src };
  });
}
function copyTimingsSheet(tgt: TextSection) {
  const all = copySections(); tgt = all.find(b => b.lines[0] === tgt.lines[0]) || tgt;
  const srcs = all.filter(b => b !== tgt && b.src.length); if (!srcs.length) return toast(tx('No other section has timings to copy yet.'));
  const nm = (b: TextSection) => { const same = all.filter(x => x.name === b.name); return same.length > 1 ? b.name + ' (' + (same.indexOf(b) + 1) + ')' : b.name; };
  const snip = (b: TextSection) => { const t = model.lines[b.lines[0]] || ''; return t.slice(model.prefixEnd[b.lines[0]] || 0).trim().slice(0, 40); };
  // Prefer a section with the same name (Verse 1 → Verse 2, Chorus → Chorus), then one with as many lines, then the one just before.
  const stem = (b: TextSection) => b.name ? secStem(b.name) : '';
  const ti = all.indexOf(tgt), before = srcs.filter(b => all.indexOf(b) < ti).reverse();
  let src = [(x: TextSection) => stem(x) === stem(tgt) && x.lines.length === tgt.lines.length, (x: TextSection) => stem(x) === stem(tgt), (x: TextSection) => x.lines.length === tgt.lines.length, () => true]
    .reduce((r: TextSection | null, ok) => r || before.find(ok) || null, null) || srcs[0];
  const own = tgt.src.length ? tgt.src[0].t : null;
  const startIn = h('input', { type: 'text', id: 'cpStart', autocomplete: 'off', value: fmtTs(own ?? nowMs()), style: 'width:7em' });
  const nowB = h('button', { type: 'button', class: 'btn' }, tx('Now'));
  nowB.onclick = () => { startIn.value = fmtTs(nowMs()); };
  const ownB = own != null ? h('button', { type: 'button', class: 'btn', onclick: () => { startIn.value = fmtTs(own); } }, tx('Its own ({time})', { time: fmt(own, true) })) : null;
  const note = h('span', { class: 'muted small' });
  const list = h('div', { class: 'col', style: 'display:flex;flex-direction:column;gap:6px' });
  const fill = () => {
    list.textContent = '';
    for (const b of srcs) list.append(h('button', { type: 'button', class: 'opt' + (b === src ? ' sel' : ''), style: 'text-align:left;background:var(--surface);width:100%', onclick: () => { src = b; fill(); } },
      h('span', { class: 'check' }), h('div', null, h('b', null, nm(b)), h('span', { class: 'muted small', style: 'display:block' }, fmt(b.src[0].t, true) + ' · ' + txn('{n} lines', b.lines.length) + (snip(b) ? ' · ' + snip(b) : '')))));
    const dl = src.lines.length - tgt.lines.length;
    note.textContent = tx('Keeps the gaps between the lines of {name} and moves them to start at this time. Line 1 goes to line 1, line 2 to line 2, and so on.', { name: nm(src) })
      + (dl > 0 ? ' ' + txn('{name} has {n} more lines; those are left out.', dl, { name: nm(src) }) : dl < 0 ? ' ' + txn('{name} has {n} more lines; they stay without a time.', -dl, { name: nm(tgt) }) : '')
      + (tgt.src.length ? ' ' + (editFor ? tx('The times {name} has now for {parts} are replaced.', { name: nm(tgt), parts: partsLabel(editFor) }) : tx('The times {name} has now are replaced.', { name: nm(tgt) })) : '');
  };
  fill();
  openSheet(tx('Copy timings to {nm}', { nm: nm(tgt) }),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Copy from')), list),
    h('div', { class: 'field' }, h('label', { for: 'cpStart' }, tx('Start {nm} at', { nm: nm(tgt) })), h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, startIn, nowB, ownB), note),
    h('button', { class: 'btn primary', onclick: () => {
      const v = startIn.value.trim();
      const ms = typedMs(v); if (ms == null) return toast(tx('Type a start time like 1:23 or 1:23.4.'));
      if (copyTimings(src, tgt, ms)) closeSheet();
    } }, tx('Copy timings')));
}
function copyTimings(src: TextSection, tgt: TextSection, start: number) {
  commitLyricEdits();
  const segsOf = (b: TextSection) => b.lines.flatMap(li => model.lineSegs[li] || []);
  if (segsOf(tgt).some(sg => lateSeg(sg.index))) { toast(tx('This track has one verse. Later verses reuse its timings.')); return false; }
  const off = start - src.src[0].t;
  const add: LineAnchor[] = [];
  for (const { j, k, t } of src.src) {
    const li = tgt.lines[j], sg = li != null && model.lineSegs[li]?.[k]; if (!sg || sg.with != null) continue;
    const lp = model.timeParts[li] || '';
    add.push({ t: Math.max(0, Math.round(t + off)), line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined });
  }
  if (!add.length) { toast(tx('No lines to copy to.')); return false; }
  const tset = new Set(segsOf(tgt).map(sg => sg.index));
  pushUndo(); takeActive = false; stretchFrom = null;
  piece.anchors = [...piece.anchors.filter(a => !(a.line != null && tset.has(segOf(a)) && editsTiming(a))), ...add].sort(byT);
  deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
  const bad = badTimes(), nb = add.filter(a => bad.has(piece.anchors.find(x => x.line === a.line && x.ch === a.ch && x.t === a.t)!)).length;
  toast(txn('Copied {n} timings to {name}, starting at {time}.', add.length, { name: tgt.name, time: fmt(add[0].t, true) }) + (nb ? ' ' + txn('{n} are out of order with the lines around them (shown red).', nb) : '') + ' ' + tx('Undo brings back the times before.'), 5000);
  return true;
}
// A repeated section ("[Chorus]" again, words copied): its segs, and the matching segs of the section it copies.
function copyOfSeg(seg: number) {
  const li = model.segs[seg]?.line; if (li == null || !model.virt.has(li)) return null;
  const cp = (model.copies || []).find(c => c.lines.includes(li)); if (!cp) return null;
  const segs: number[] = [], srcSegs: number[] = [];
  for (const vl of cp.lines) { const sl = model.srcOf.get(vl); (model.lineSegs[vl] || []).forEach(sg => { const k = model.byKey.get(sl + ':' + sg.ch); if (k == null) return; segs.push(sg.index); srcSegs.push(k); }); }
  return { ...cp, segs, srcSegs };
}
// Once the first line of a repeat has a time, its other lines take the gaps of the section it copies: only lines
// without a time of their own, or all of them for "[=]" (same times). Called right after a time is set.
function fillCopy(seg: number) {
  const cp = copyOfSeg(seg); if (!cp || cp.segs[0] !== +seg) return 0;
  const first = lineTimings(seg).find(x => editsTiming(x)), s0 = lineTimings(cp.srcSegs[0]).find(x => forPart(x, editFor, model));
  if (!first || !s0) return 0;
  const add: LineAnchor[] = [];
  cp.segs.forEach((sg, j) => {
    if (j === 0) return;
    const own = lineTimings(sg).filter(x => editsTiming(x)); if (own.length && !cp.same) return;
    const st = lineTimings(cp.srcSegs[j]).find(x => forPart(x, editFor, model)); if (!st) return;
    const g = model.segs[sg], lp = model.timeParts[g.line] || '';
    piece.anchors = piece.anchors.filter(x => !own.includes(x));
    add.push({ t: Math.max(0, Math.round(first.t + st.t - s0.t)), line: g.line, ch: g.ch, parts: editFor && editFor !== lp ? editFor : undefined });
  });
  if (add.length) { piece.anchors = [...piece.anchors, ...add].sort(byT); edSegC = null; }
  return add.length;
}
function closeTimePop() { document.querySelector<HTMLElement>('.tpop')?.remove(); }
function timePop(seg: number, anchor: Anchor | null) {
  closeTimePop();
  const pop = h('div', { class: 'tpop', role: 'dialog', 'aria-label': tx('Timing') });
  const lbl = h('span', { class: 'tpop-t' });
  // Edits go to this exact time. Undo swaps the list, so check it is still there.
  const cur = () => anchor && piece.anchors.includes(anchor) ? anchor : null;
  const show = () => { const a = cur(); lbl.textContent = a ? fmt(a.t, true) + (a.parts ? ' · ' + partsLabel(a.parts) : '') + (badTimes().has(a) ? ' ' + tx('(out of order)') : '') : tx('No timing'); minus.disabled = plus.disabled = rm.disabled = sep.disabled = shf.disabled = !a; rm.hidden = !!a?.via; if (a?.via) lbl.textContent += ' · ' + tx('Time of point {n}', { n: linkedPoint(+seg) }); drawConf(); };
  const done = () => { deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter(); };
  // The line's point has, or had, another time: pick one of the two.
  const conf = h('div', { class: 'tpconf' });
  const drawConf = () => {
    conf.textContent = ''; const a = cur(); if (!a) return;
    for (const c of lineConflicts(a)) {
      const settle = (use: boolean) => { const x = cur(); if (!x) return; pushUndo(); takeActive = false;
        if (c.lo) piece.loose = piece.loose!.filter(l => l !== c.lo); else if (!use) c.s!.t = x.t;
        if (use) { x.t = c.t; delete x.auto; }
        piece.anchors.sort(byT); done(); renderDots(); timePop(seg, x); };
      conf.append(h('div', { class: 'tpconf-row' }, h('span', null, c.lo ? tx('Point {n} was at {time}.', { n: c.n, time: fmt(c.t, true) }) : tx('Point {n} is at {time}.', { n: c.n, time: fmt(c.t, true) })),
        h('button', { type: 'button', class: 'btn', onclick: () => settle(true) }, tx('Use {time}', { time: fmt(c.t, true) })), h('button', { type: 'button', class: 'btn', onclick: () => settle(false) }, tx('Keep {time}', { time: fmt(a.t, true) }))));
    }
  };
  // Nudging moves the time and cues the audio just before it, but never starts playback.
  const nudge = (d: number) => { const a = cur(); if (!a) return; pushUndo(); takeActive = false; a.t = Math.max(0, a.t + d); delete a.auto; piece.anchors.sort((x, y) => x.t - y.t);
    // The text and the popup stay where they are: hold follow-along as if the user had just scrolled.
    lastUserScroll = Date.now(); done(); show(); seekTo(Math.max(0, a.t - 500), true); };
  const minus = h('button', { type: 'button', class: 'btn', 'aria-label': tx('Earlier by a tenth of a second'), onclick: () => nudge(-100) }, '−0.1s');
  const plus = h('button', { type: 'button', class: 'btn', 'aria-label': tx('Later by a tenth of a second'), onclick: () => nudge(100) }, '+0.1s');
  const rm = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (!a) return; closeTimePop(); pushUndo(); takeActive = false; piece.anchors = piece.anchors.filter(x => x !== a); if (+seg === firstSeg()?.index && !lineTimings(+seg).length) piece.noAutoStart = firstKey(); done(); toast(tx('Removed this time. Undo brings it back.')); } }, tx('Remove'));
  const sep = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (a) { closeTimePop(); splitTimeSheet(seg, a); } } }, tx('Time per part…'));
  const rr = !lateSeg(+seg) ? h('button', { type: 'button', class: 'btn', onclick: () => { closeTimePop(); startRerec(+seg); } }, tx('Re-record from here')) : null;
  const clr = h('button', { type: 'button', class: 'btn danger', onclick: () => { closeTimePop(); clearSheet(+seg); } }, tx('Clear times…'));
  const shf = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (a) { closeTimePop(); shiftSheet(a); } } }, tx('Shift later times…'));
  // Now: sets this line's time (for the part being edited) to the playing position. While playing, the tap delay
  // correction applies as with Next; while paused, the exact position is used.
  const setNow = () => {
    if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
    if (lateSeg(+seg)) return toast(tx('This track has one verse. Later verses reuse its timings.'));
    const sg = model.segs[seg]; if (!sg) return;
    const t = Math.max(0, Math.round(nowMs() - (audio.paused ? 0 : offsetMs * (speed / 100))));
    const lp = linePartsOf(sg.line), old = lineTimings(seg).find(x => editsTiming(x));
    pushUndo(); takeActive = false;
    const a = { t, line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined };
    piece.anchors = [...piece.anchors.filter(x => x !== old), a].sort(byT);
    if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
    const nf = fillCopy(seg);
    done(); renderDots(); timePop(seg, a);
    if (nf) toast(txn('The other {n} lines of this repeat took the gaps of the section it copies.', nf));
    if (badTimes().has(a)) toast(tx('This time is out of order with the lines around it (shown red).'));
  };
  const nowB = h('button', { type: 'button', class: 'btn tnum' + (cur() ? '' : ' primary'), 'aria-label': tx('Set this line’s time to the playing position'), onclick: setNow }, tx('Now'));
  const updNow = () => { if (!nowB.isConnected) return; nowB.textContent = tx('Now ({time})', { time: fmt(nowMs(), true) }); requestAnimationFrame(updNow); }; requestAnimationFrame(updNow);
  // Stretch: this time is the fixed start; play on, tap a later time, and "Stretch to now" moves that one to the
  // playing position. The times between scale evenly; later times move by the same amount.
  const sf = stretchFrom && piece.anchors.includes(stretchFrom) ? stretchFrom : null, a0 = cur();
  let st: HTMLButtonElement | null = null;
  if (a0 && sf && sf !== a0 && a0.t > sf.t) {
    st = h('button', { type: 'button', class: 'btn primary tnum', onclick: () => { const a = cur(); if (!a) return; closeTimePop(); stretchTo(a, nowMs()); } }, tx('Stretch to now'));
    const upd = () => { if (!st!.isConnected) return; const n = nowMs(); st!.textContent = tx('Stretch to now ({time})', { time: fmt(n, true) }); st!.disabled = n <= sf.t + 100; requestAnimationFrame(upd); }; requestAnimationFrame(upd);
  }
  const sfBtn = a0 && sf !== a0 ? h('button', { type: 'button', class: 'btn', onclick: () => { stretchFrom = cur(); closeTimePop(); refreshGutter(); toast(tx('Stretch starts here. Play, then tap a later time and choose “Stretch to now” when the music reaches it.'), 5000); } }, sf ? tx('Stretch from here instead') : tx('Stretch from here'))
    : a0 && sf === a0 ? h('button', { type: 'button', class: 'btn', onclick: () => { stretchFrom = null; closeTimePop(); refreshGutter(); } }, tx('Cancel stretch')) : null;
  const cps = copySections(), cpBlk = cps.find(b => b.lines.includes(model.segs[seg]?.line));
  const cp = cpBlk && cps.some(b => b !== cpBlk && b.src.length) ? h('button', { type: 'button', class: 'btn', onclick: () => { closeTimePop(); copyTimingsSheet(cpBlk); } }, tx('Copy timings…')) : null;
  pop.append(...[lbl, nowB, minus, plus, rm, sep, shf, st, sfBtn, cp, rr, clr].filter(Boolean) as HTMLElement[], conf); show();
  pop.addEventListener('pointerdown', (e: Event) => e.preventDefault());
  pop.dataset.seg = seg as any; document.body.append(pop);
  // Running times: each button keeps the width of its widest time, so the buttons after it never shift.
  for (const [b, k] of [[nowB, 'Now ({time})'], [st, 'Stretch to now ({time})']] as [HTMLButtonElement | null, string][]) if (b) {
    const tx0 = b.textContent; b.textContent = tx(k, { time: fmt(Math.max(nowMs(), (audio.duration || 0) * 1000), true).replace(/\d/g, '0') });
    b.style.minWidth = b.offsetWidth + 'px'; b.textContent = tx0;
  }
  placePop(pop);
}
document.addEventListener('pointerdown', e => { if (!(e.target as Element).closest<HTMLElement>('.tpop, .gtime')) closeTimePop(); }, true);
document.addEventListener('scroll', () => { const pop = document.querySelector<HTMLElement>('.tpop'); if (pop) placePop(pop); }, { capture: true, passive: true });
function placePop(pop: HTMLElement) {
  const q = `[data-seg="${pop.dataset.seg}"]`, btn = (pop.classList.contains('ppop') && scoreEl.querySelector('.gpt' + q)) || scoreEl.querySelector('.gtime' + q) || scoreEl.querySelector('.gpt' + q); if (!btn) return closeTimePop();
  // Below the whole line (or above it near the bottom), so the words of the line stay visible. A line that takes
  // several rows would put it far from the tapped time: then right below (above) the button.
  const b = btn.getBoundingClientRect(), l = (btn.closest('.line') || btn).getBoundingClientRect(), r = { top: b.top - l.top > 50 ? b.top : l.top, bottom: l.bottom - b.bottom > 50 ? b.bottom : l.bottom }, w = pop.offsetWidth, hgt = pop.offsetHeight, vw = document.documentElement.clientWidth;
  if (r.bottom < 0 || r.top > window.innerHeight) { pop.style.visibility = 'hidden'; return; }
  pop.style.visibility = '';
  pop.style.left = Math.max(8, Math.min(vw - w - 8, b.left)) + 'px';
  const bot = main.getBoundingClientRect().bottom || window.innerHeight;
  pop.style.top = (r.bottom + 4 + hgt > bot - 8 ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
}
// Give one or more parts their own time on this line (a copy of this time to start with; nudge it after).
function splitTimeSheet(seg: number, a: Anchor) {
  let cur = editFor;
  openSheet(tx('Separate time for a part'), partsToggles(cur, (v: Parts) => { cur = v; }),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Pick the part that comes in at a slightly different moment on this line. It gets its own copy of this time, which you can then nudge. The others keep the shared time.')),
    h('button', { class: 'btn primary', onclick: () => {
      if (!cur) return toast(tx('Pick a part, for example T+B.'));
      if (lineTimings(seg).some(x => x.parts === cur)) { closeSheet(); return toast(tx('{partsLabel} already has its own time on this line.', { partsLabel: partsLabel(cur) })); }
      closeSheet(); pushUndo(); takeActive = false;
      const n = { t: a.t, line: a.line, ch: a.ch, parts: cur };
      piece.anchors = [...piece.anchors, n].sort((x, y) => x.t - y.t);
      deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
      timePop(seg, n);
      toast(tx('{partsLabel} has its own time on this line now. Nudge it to fit.', { partsLabel: partsLabel(cur) }));
    } }, tx('Add')));
}
// Clear the timings of the part being edited: this line, its section, this line and the lines below (text order), or all.
// Shift: this time and every later one (same part rule as clearing; score points only when editing All) move
// by the same amount. Lines without a time stay untimed.
function shiftSheet(a0: Anchor) {
  commitLyricEdits();
  const hits = () => piece.anchors.filter(a => a.t >= a0.t && (a.line != null ? editsTiming(a) : !editFor));
  const n = hits().length;
  const go = (d: number) => {
    if (!piece.anchors.includes(a0)) return closeSheet();
    const l = hits(); if (!l.length || !d) return closeSheet();
    if (rerec) stopRerec();
    pushUndo(); takeActive = false;
    for (const a of l) a.t = Math.max(0, Math.round(a.t + d));
    piece.anchors.sort(byT); closeSheet();
    deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
    const nb = l.filter(a => badTimes().has(a)).length;
    toast(txn('Moved {n} timings by {s} s.', l.length, { s: (d > 0 ? '+' : '−') + (Math.abs(d) / 1000).toFixed(1) }) + (nb ? ' ' + txn('{n} are out of order with the lines around them (shown red).', nb) : '') + ' ' + tx('Undo brings back the times before.'), 4200);
  };
  const amt = h('input', { type: 'text', id: 'shAmt', autocomplete: 'off', placeholder: '-1.5', style: 'width:6em' });
  const q = (d: number) => h('button', { type: 'button', class: 'btn', onclick: () => go(d) }, (d > 0 ? '+' : '−') + Math.abs(d) / 1000 + ' s');
  const typed = () => { const m = amt.value.trim().replace(',', '.').replace(/^[−–]/, '-').match(/^([+-]?)(.+)$/), ms = m ? typedMs(m[2]) : null; if (ms == null) return toast(tx('Type seconds like -1 or +0.5.')); go(m![1] === '-' ? -ms : ms); };
  amt.onkeydown = (e: KeyboardEvent) => { if (e.key === 'Enter') typed(); };
  openSheet(editFor ? tx('Shift times for {parts}', { parts: partsLabel(editFor) }) : tx('Shift times'),
    h('p', { class: 'muted small', style: 'margin:0' }, txn('Moves {n} timings, from this one ({time}) on, by the same amount. Untimed lines stay untimed.', n, { time: fmt(a0.t, true) })),
    h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap' }, q(-1000), q(-500), q(-100), q(100), q(500), q(1000)),
    h('div', { class: 'field' }, h('label', { for: 'shAmt' }, tx('Other amount (seconds)')), h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center' }, amt, h('button', { type: 'button', class: 'btn primary', onclick: typed }, tx('Shift')))));
}
function clearSheet(seg: number) {
  commitLyricEdits();
  const blk = verseInfo(model, piece.anchors).blocks.find(b => !b.virtual && b.lines.includes(model.segs[seg]?.line));
  const name = blk ? labelDisp(blk.name) || tx('this section') : '';
  const b = (label: string, scope: ClearScope) => h('button', { class: 'btn' + (scope === 'all' ? ' danger' : ''), onclick: () => { closeSheet(); clearTimes(seg, scope, blk); } }, label);
  openSheet(editFor ? tx('Clear times for {parts}', { parts: partsLabel(editFor) }) : tx('Clear times'),
    b(tx('This line'), 'line'), blk ? b(tx('Section: {name}', { name }), 'section') : null, b(tx('From here down'), 'from'), b(tx('All lines'), 'all'),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Undo brings cleared times back.')));
}
function clearTimes(seg: number, scope: ClearScope, blk?: { lines: number[] }) {
  commitLyricEdits();
  let hit: (a: Anchor) => boolean;
  if (scope === 'from') {
    let r0 = 0; for (const li of model.order) { if ((model.lineSegs[li] || []).some(sg => sg.index === seg)) break; r0 += (model.lineSegs[li] || []).length; }
    const pos = timingPos(); hit = a => (pos.get(a) ?? -1) >= r0;
  } else if (scope === 'section' && blk) {
    const segs = new Set(blk.lines.flatMap(li => (model.lineSegs[li] || []).map(sg => sg.index))); hit = a => segs.has(segOf(a));
  } else if (scope === 'line') hit = a => segOf(a) === seg;
  else hit = () => true;
  const sel = (a: Anchor) => a.line != null && hit(a);
  const keep = piece.anchors.filter(a => !(sel(a) && editsTiming(a)));
  const n = piece.anchors.length - keep.length;
  if (!n) return toast(editFor && piece.anchors.some(a => sel(a) && forPart(a, editFor, model)) ? tx('These timings are shared with other parts. Set “Timings for” to All to clear them.') : tx('No timings to clear here.'));
  if (rerec) stopRerec();
  pushUndo(); takeActive = false; piece.anchors = keep;
  deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
  autoFirstTime();   // the first line keeps its 0:00 start
  toast((editFor ? txn('Cleared {n} timings for {parts}. Undo brings them back.', n, { parts: partsLabel(editFor) }) : txn('Cleared {n} timings. Undo brings them back.', n)), 4200);
}
// Next timing after index i that the current part follows.
function nextFor(a: Anchor[], i: number, md: TextModel | null) { const p = partIn(md!); let k = i + 1; while (k < a.length && !forPart(a[k], p, md!)) k++; return k; }
// After a section without words ([Intro]): where the words start. The singer's next timing, or an earlier line
// that another part sings (S+A start the verse, T+B join later): the section ends there for everyone.
function wordsAt(a: Anchor[], i: number, md: TextModel | null) {
  const k = nextFor(a, i, md); if (!md || i < 0 || !a[i]) return k;
  const s = segOf(a[i], md), off = offTrackLines(md);
  for (let j = i + 1; j < k; j++) {
    const x = a[j]; if (x.line == null || x.t <= a[i].t) continue;
    const g = segOf(x, md), sg = md.segs[g];
    if (g >= 0 && g !== s && sg && !sg.empty && !off.has(sg.line)) return j;
  }
  return k;
}
// Practice: once another part's words have started after a section without words, that section is over for this
// singer too. Nothing of theirs is current (the other part's line has the soft highlight) until their own line comes.
function introOver(a: Anchor[], i: number, t: number, md: TextModel | null) {
  if (!pracLook() || !md || i < 0 || !md.segs[segOf(a[i], md)]?.empty) return false;
  const w = wordsAt(a, i, md); return w < a.length && a[w].t <= t;
}
function tick() {
  if (!piece) return;
  const t = nowMs();
  updateTimes();
  let i = findIdx(t); if (introOver(piece.anchors, i, t, isLyrics() ? model : null)) i = -1;
  if (i !== curIdx) { curIdx = i; highlight(); }
  const o = othIdxAt(t); if (o !== othIdx) { othIdx = o; markOther(); }
  if (!isLyrics() && piece.score) { const op = othPtAt(piece.anchors, curIdx, t); if (op !== othPt) { othPt = op; highlight(); } }
  tpFollow();
  compTick(t);
  scrollAhead(t);
  navTick(t);
  cdTick(t);
}
// A section without words ([Intro], [Interlude]): count down the seconds to the next line while it plays,
// shown beside its dash; the last five seconds are big. Main pane and the second pane, practice only.
let cdEls: HTMLElement[] = [];
function cdTick(t: number) {
  const want: [ParentNode, number][] = [];
  if (piece && pracLook()) {
    const rate = audio.playbackRate || 1;
    const add = (md: TextModel, els: HTMLElement[], idx: number, cs: number, a: Anchor[]) => {
      if (!md || cs < 0 || idx < 0 || !md.segs[cs]?.empty || md.segs[cs].mark) return;
      const k = wordsAt(a, idx, md); if (k >= a.length) return;
      const left = (a[k].t - t) / 1000 / rate; if (!(left > 0)) return;
      const row = els[cs]?.parentNode; if (row) want.push([row, Math.ceil(left)]);
    };
    if (model && !manualOn()) add(model, segEls, curIdx, lastCs, piece.anchors);
    if (compModel && splitOn() && !compMain.hidden && compIdx >= 0) add(compModel, compSegEls, compIdx, compCs, compAnchors());
  }
  cdEls = cdEls.filter(el => { if (want.some(w => w[0] === el.parentNode)) return true; el.remove(); return false; });
  for (const [row, n] of want) {
    let el = cdEls.find(e => e.parentNode === row)!;
    if (!el) { el = h('span', { class: 'cd', 'aria-live': 'off' }); row.append(el); cdEls.push(el); }
    const txt = n > 5 ? fmt(n * 1000) : String(n);
    if (el.textContent !== txt) { el.textContent = txt; el.title = tx('Words start in {n} s', { n }); }
    el.classList.toggle('soon', n <= 5);
  }
}
function updateTimes() {
  const d = (audio.duration || 0) * 1000;
  $('#tCur').textContent = fmt(nowMs()); $('#tDur').textContent = fmt(d);
  if (!seeking) { const sk = $('#seek'); sk.value = d ? Math.round(nowMs() / d * 1000) : 0; sk.style.setProperty('--p', sk.value / 1000); }
}
// still: the seek is part of an edit (nudging a time), so the views stay.
function seekTo(ms: number, still?: boolean) { if (!audio.src) return; if (still) followOk.clear(); else letFollow(); if (rerec?.auto) { rerec = null; updateRerecUi(); } if (viewSrc) { manSeg = -1; clearSys(); } if (manPt >= 0) { manPt = -1; highlight(true); } audio.currentTime = Math.max(0, ms) / 1000; tick(); }
// Tapping a line, a dot or a section: go there and play, even when the player was paused, unless the singer
// chose "Tap moves only" (to-do 65): then a tap while paused only moves the position. Practice mode only.
const tapMovesOnly = () => viewOn() || pracLook() && ls.get('tapMove', false);
function seekPlay(ms: number) { if (!audio.src) return; seekTo(ms); if (audio.paused && !tapMovesOnly()) audio.play().catch(() => {}); else if (audio.paused) highlight(true); }
// Buttons that mean "play" (▶ in the gutter, Re-record) always play.
function playFrom(ms: number) { if (!audio.src) return; seekTo(ms); if (audio.paused) audio.play().catch(() => {}); }
function skip(s: number) { seekTo(nowMs() + s * 1000); }

