/* ---------- Practice by estimated bars (Dan 2026-12-25) ---------- */
// Two settings, both on by default since 2026-12-29 (Settings › Scrolling; barScroll is an advanced one), for scores whose bars were found in Edit:
// - barLit: the bar being played lights up.
// - barScroll: the score follows bar by bar instead of point by point, in the way "Follow the music" says.
// With either one on, a tap on a bar in practice plays from its start. Both also count in Edit on the Bar tab (Dan 2026-12-28), except while
// bar times are recorded: a tap times the bar then. The times are those of barTimes: worked out, never stored.
const barsOn = () => (mode === 'practice' || (barTab() && !recBars())) && (ls.get('barLit') || ls.get('barScroll')) && !!audio.src && !viewOn() && !videoOnly();
// seq: the bars in the order they are played. a: the same as if each were a point, for the scrolling code.
interface BarPlay { t: number; end: number; k: number; pass: number }
let barPlan: { key: unknown[]; sc: Score; bars: BarSpot[]; seq: BarPlay[]; a: Anchor[] } | null = null;
// any: also where the bars don't light up (the times shown in the text editor).
function barsPlayed(any = false) {
  const sv = any || barsOn() ? viewsOf(piece).sv : null; if (!sv) return barPlan = null;
  const an = viewAnchors(piece, sv), len = trackLen(piece.tracks.find(t => t.id === activeTrack)) || Infinity;
  const key = [piece, sv.score, sv.score.systems, an, an.length, piece.bars, activeTrack, len, practicePart(), ls.get('staffFollow'), an.reduce((s, a) => s + a.t, 0)];
  if (barPlan && key.every((x, i) => x === barPlan!.key[i])) return barPlan;
  const { bars, est, pts } = barTimes(sv.score, an, len, true), all: { t: number; k: number; mq: number }[] = [];
  est.forEach((l, k) => l.forEach(e => all.push({ t: e.t, k, mq: e.mq })));
  // A timed point is in its bar for sure, also where a repeat starts in the middle of one (no estimate for that bar).
  for (const p of pts) if (p.k >= 0) all.push({ t: p.t, k: p.k, mq: est[p.k][0]?.mq ?? est[p.k + 1]?.[0]?.mq ?? 600 });
  all.sort((a, b) => a.t - b.t || a.k - b.k);
  const seq: BarPlay[] = []; let pass = 0;
  for (const x of all) {
    const l = seq.at(-1); if (l?.k === x.k) continue;
    if (l && x.k < l.k) pass++;
    seq.push({ t: x.t, end: x.t + 1.5 * x.mq * bars[x.k].len, k: x.k, pass });   // nothing is known for longer than that: no bar then
  }
  seq.forEach((x, i) => { if (seq[i + 1]) x.end = Math.min(x.end, seq[i + 1].t); });
  const spot = new Map<number, number[]>();
  const spotOf = (k: number) => { if (!spot.has(k)) spot.set(k, barSpotPt(sv.score, bars[k])); return spot.get(k)!; };
  return barPlan = { key, sc: sv.score, bars, seq, a: seq.map(x => ({ t: x.t, page: bars[x.k].n, pt: spotOf(x.k) })) };
}
// The systems of a bar: more than one when the staves were taken for systems of their own (sameSystems).
const barSystems = (sc: Score, b: BarSpot) => { const as = sameSystems(sc, b.n); return pageSystems(sc, b.n).filter((_: StaffSystem, i: number) => as[i] === b.si); };
// The style that puts a mark over a bar, from its top staff to its bottom one; pad = room above and below.
function barBox(sc: Score, b: BarSpot, pg: HTMLElement, pad: number) {
  const l = barSystems(sc, b), x0 = l[0].bars![b.i], x1 = l[0].bars![b.i + 1], A = l[0].staves[0], Z = l.at(-1)!.staves.at(-1)!, mid = A.sk?.[0] ?? (x0 + x1) / 2;
  const top = staffLines(A, mid)[0] - pad, bot = staffLines(Z, mid)[1] + pad;
  return `left:${x0 * 100}%;width:${(x1 - x0) * 100}%;top:${top * 100}%;height:${(bot - top) * 100}%` + lySkew(A, pg, x0, x1);
}
// Where the view goes for a bar: its start, on the singer's staff if it is known, else in the middle of the system.
function barSpotPt(sc: Score, b: BarSpot) {
  const x = b.i ? sc.systems![b.n][b.si].bars![b.i] : b.x0, list = barSystems(sc, b).map((sy: StaffSystem) => [x, (sysTop(sy) + sysBot(sy)) / 2 + lyRise(sy.staves[0], x)]);
  return list.find((pt: number[]) => curStaff({ t: 0, page: b.n, pt }, sc)) || list[0];
}
// The bar at time t, as an index into seq; -1 = none.
function barAt(p: { seq: BarPlay[] }, t: number) {
  let lo = 0, hi = p.seq.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (p.seq[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r >= 0 && t < p.seq[r].end ? r : -1;
}
const barPane = (): [HTMLElement, HTMLElement] | null => isPages() ? [main, scoreEl] : splitOn() && compPages() ? [compMain, compEl] : null;
// While a bar is known, the score follows the bars, not its points.
const barLeads = (box: HTMLElement) => { if (!barsOn() || !ls.get('barScroll') || barPane()?.[0] !== box) return null; const p = barsPlayed(), i = p ? barAt(p, nowMs()) : -1; return i < 0 ? null : { p: p!, i }; };
// Practice: the bars go on after the last timed point, into systems without one (Dan 2026-12-29). What lights up there (words, staff,
// marker) then goes by the bar, as if its start were a point; end = where the bar ends. null: the point leads, as it is on the same
// system or the later of the two. The last bar stays lit when nothing is known after it, as a point does.
function barSpot(cur: Anchor | null, box: HTMLElement, t: number): { cur: Anchor; end: number } | null {
  const p = mode === 'practice' && barsOn() && !manPtOn() && barPane()?.[0] === box ? barsPlayed() : null, i = p ? p.seq.findLastIndex(s => s.t <= t) : -1;
  if (i < 0 || (cur && cur.t >= p!.seq[i].t)) return null;
  const b = p!.bars[p!.seq[i].k];
  if (cur?.pt && cur.page === b.n && barSystems(p!.sc, b).includes(systemAt(p!.sc, b.n, cur.pt[1], cur.pt[0])!)) return null;
  return { cur: p!.a[i], end: b.x1 };
}
// Practice: a line of the text without a time lights up at the estimated time of its bar (Dan 2026-12-29). Its bar is the one of the
// PDF point it stands on, or the one whose number is written on it ("[#17]"); a line with neither stays dark. Bars sung more than
// once go to their lines in the order of the text: a line comes after the lines above it that share a voice, and before the next
// one with a time. Returns list (the times of the text) with these added, only for lighting up: never stored. list itself = none.
let lineTimes: { key: unknown[]; l: Anchor[] } | null = null;
function textTimes(list: Anchor[], md: TextModel | null): Anchor[] {
  const p = md && mode === 'practice' && barsOn() ? barsPlayed() : null; if (!p?.seq.length) return list;
  const { lv, sv } = viewsOf(piece); if (!lv || !sv) return list;
  const vc = verses(), key = [p, md, list, list.length, list.reduce((s, a) => s + a.t, 0), lv.score, lv.score.links, piece.linked, vc?.v, vc?.vi.blockOfLine];
  if (lineTimes && key.every((x, i) => x === lineTimes!.key[i])) return lineTimes.l;
  const est = lineEstimates(p, list, md!, lv, sv, vc), l = est.length ? [...list, ...est].sort(byT) : list;
  lineTimes = { key, l }; return l;
}
function lineEstimates(p: NonNullable<typeof barPlan>, list: Anchor[], md: TextModel, lv: View, sv: View, vc: any) {
  const pts = sv.score.points || [], mp = isLinked(piece) ? linkMaps(sv, lv.score, md) : null, nums = lineBarNums(md), found = scoreBars(sv.score), typed = new Map(nums.map((b): [number, typeof b] => [b.seg, b]));
  // A line of a repeated section stands in the bar of the line it copies.
  const copied = (k: number) => { const sg = md.segs[k], r = md.repOf.get(sg.line); return r && typed.get(md.lineSegs[r.src]?.[md.lineSegs[sg.line].indexOf(sg)]?.index ?? -1); };
  // Where a line starts: its bar (index in p.bars) and how far into it.
  const spot = (k: number): { k: number; f: number } | null => {
    const b = typed.get(k) || copied(k), q = mp ? mp.segPt[k] : -1, n = b ? detectedBar(b, nums, mp?.jumps || new Map(), found) : null;
    if (q >= 0 && !(mp && weakSeg(md, mp, k)) && (n == null || mp!.jumps.has(k) || found.of[q] === n)) return pointSpot(p, pts[q]);
    const i = n != null && n <= found.max ? p.bars.findIndex(x => x.num === n) : -1; return i < 0 ? null : { k: i, f: 0 };
  };
  const times = new Map<number, number[]>(), off = offTrackLines(md), out: Anchor[] = [];
  for (const a of list) { const k = segOf(a, md); if (k >= 0) times.set(k, [...(times.get(k) || []), a.t]); }
  // With a later verse picked, the times of the first one are shown on its lines already.
  const rows = md.order.flatMap(li => off.has(li) || (vc?.v > 0 && vc.vi.blockOfLine.get(li)?.base) ? [] : md.lineSegs[li] || []).filter(sg => !sg.fin && sg.with == null && !(md === model && lateSeg(sg.index)));
  const who = (sg: Seg) => [...(md.timeParts[sg.line] || 'SATB')], last: Record<string, number> = {}, after = (sg: Seg) => Math.max(...who(sg).map(c => last[c] ?? -1));
  rows.forEach((sg, r) => {
    const own = times.get(sg.index), from = after(sg); let t = own?.find(x => x > from);
    if (!own) {
      const s = spot(sg.index); if (!s) return;
      t = p.seq.flatMap((x, i) => { if (x.k !== s.k) return []; const n = p.seq[i + 1], len = n?.k === x.k + 1 ? n.t - x.t : (x.end - x.t) / 1.5; return [Math.round(x.t + s.f * len)]; }).find(x => x > from);
      const next = t == null ? null : rows.slice(r + 1).find(o => times.has(o.index) && overlaps(who(o), who(sg).join('')) && times.get(o.index)!.some(x => x > from));
      if (t == null || (next && t >= times.get(next.index)!.find(x => x > from)!)) return;
      out.push({ t, line: sg.line, ch: sg.ch });
    }
    if (t != null) for (const c of who(sg)) last[c] = t;
  });
  return out;
}
// Text editor: the estimated times of the lines that have a bar number and no time, by seg (23l-fill-text).
function editBarTimes(): Map<number, number> {
  const { lv, sv } = viewsOf(piece), out = new Map<number, number>(); if (!lv?.active || !sv || !model) return out;
  const p = lineBarNums(model).length ? barsPlayed(true) : null; if (!p?.seq.length) return out;
  const nums = new Set(lineBarNums(model).map(b => b.seg)), own = new Set(piece.anchors.map(a => segOf(a)));
  for (const a of lineEstimates(p, piece.anchors, model, lv, sv, null)) { const k = segOf(a), r = model.repOf.get(a.line!); if (!own.has(k) && (nums.has(k) || r)) out.set(k, a.t); }
  return out;
}
// Practice: the estimated time of a line that has none of its own; null = not known.
function lineBarTime(k: number, list: Anchor[], md: TextModel): number | null {
  if (list.some(a => segOf(a, md) === k)) return null;
  const l = textTimes(list, md); return l === list ? null : l.find(a => segOf(a, md) === k)?.t ?? null;
}
// The bar a point of the PDF stands in, as barTimes places the points that have a time.
function pointSpot(p: NonNullable<typeof barPlan>, q: Point) {
  const sy = systemAt(p.sc, q.page, q.pt[1], q.pt[0]), b = sy?.bars; if (!(b?.length! > 1)) return null;
  let i = 0; while (i + 2 < b!.length && q.pt[0] >= b![i + 1] - 0.15 * (b![i + 2] - b![i + 1])) i++;
  const si = sameSystems(p.sc, q.page)[pageSystems(p.sc, q.page).indexOf(sy!)], k = p.bars.findIndex(x => x.n === q.page && x.si === si && x.i === i); if (k < 0) return null;
  return { k, f: Math.min(0.98, Math.max(0, (q.pt[0] - p.bars[k].x0) / (p.bars[k].x1 - p.bars[k].x0))) };
}
// The text in the main view: its times and which of them is current at t (curIdx, unless lines light up by their bars).
function textNow(t: number): [Anchor[], number] {
  const l = isLyrics() ? textTimes(piece.anchors, model) : piece.anchors; if (l === piece.anchors) return [l, curIdx];
  const i = findIdx(t, l); return [l, introOver(l, i, t, model) ? -1 : i];
}
let litIdx = -2;
let barHlEl: HTMLElement | null = null, barNow = -1;
function barTick(t: number, force?: boolean) {
  const p = piece ? barsPlayed() : null, pane = p && barPane(), i = pane && !manPtOn() ? barAt(p!, t) : -1;
  if (i < 0) { barNow = -1; barHlEl?.remove(); return; }
  if (i === barNow && !force) return;
  const moved = i !== barNow;
  const b = p!.bars[p!.seq[i].k], pg = pageAt(pane![1], b.n, p!.a[i].pt); if (!pg) { barNow = -1; barHlEl?.remove(); return; }
  barNow = i;
  if (ls.get('barLit')) {
    barHlEl ??= h('div', { class: 'barhl', 'aria-hidden': 'true' });
    barHlEl!.setAttribute('style', barBox(p!.sc, b, pg, 0.006));
    if (barHlEl!.parentNode !== pg) pg.append(barHlEl!);
  } else barHlEl?.remove();
  if (ls.get('barScroll')) { const c = p!.a[i]; requestAnimationFrame(() => { if (barsOn() && pg.isConnected) follow(pg, true, c.pt, pane![0], b.x1, curStaff(c, p!.sc) as Band | null, true); }); }
  if (moved && !force && mode === 'practice') { if (pane![0] === main) highlight(); else compTick(t, true); }   // words and staff (barSpot); forced: the caller draws them
}
// A tap on a page: plays from the start of the bar there, in the time through the song that is playing now. False = no bar
// with a time there, so the tap goes to the nearest point as usual.
function tapToBar(pg: HTMLElement | null, e: UiEvent) {
  const p = pg && barsOn() ? barsPlayed() : null; if (!p) return false;
  const r = pg!.getBoundingClientRect(), n = +pg!.dataset.p!, x = (e.clientX - r.left) / r.width, sy = systemAt(p.sc, n, (e.clientY - r.top) / r.height, x); if (!sy) return false;
  const i = (sy.bars || []).findIndex((v, j) => j + 1 < sy.bars!.length && x >= v && x < sy.bars![j + 1]), si = sameSystems(p.sc, n)[pageSystems(p.sc, n).indexOf(sy)];
  const k = i < 0 ? -1 : p.bars.findIndex(b => b.n === n && b.si === si && b.i === i), now = nowMs(), pass = p.seq.findLast(s => s.t <= now)?.pass ?? 0;
  const to = p.seq.filter(s => s.k === k).sort((a, b) => Math.abs(a.pass - pass) - Math.abs(b.pass - pass))[0]; if (!to) return false;
  // The bar is on the screen already. Unless the score follows the bars, it stays where it is: the point before the bar may be out of view.
  const inMain = barPane()?.[0] === main, hold = ls.get('barScroll') ? 0 : Date.now();
  lastUserScroll = inMain ? hold : 0; compUserScroll = inMain ? 0 : hold;
  seekPlay(to.t + 5); barTick(to.t + 5, true);
  return true;
}
