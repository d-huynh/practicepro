/* ---------- Bars: section, key, meter, tempo and estimated times ----------
   sy.mt = [{ i, m, q, u, k, s, len }]: from bar i of the system on, the meter m ("3/4"), the tempo: q beats per minute, each u
   quarter notes long (0.5 eighth, 1 quarter, 1.5 dotted quarter, 2 half), and the key k ("D minor", or only its signs, "2#",
   "3b", "0", when major or minor isn't known). Each holds until a later bar has its own. len: this bar alone is that many
   quarter notes long, such as a pickup (Dan 2026-12-28). s: a section or rehearsal letter starts at the bar ("Verse 2", "#B"), see barSections.

   Bars tapped along with the music (piece.bars, 27a-record-bars.ts) are the firmest times; the others follow from them.

   Estimated times (Bar or Systems › Show, off by default; Dan 2026-12-23) are worked out from the bars Detect found and
   the points that have a time. They are shown in Edit, and a section marked on a bar without a point starts at one (Dan
   2026-12-25): never stored, never used as timings of points or lines. */
const METERS = ['2/4', '3/4', '4/4', '2/2', '6/8', '9/8', '12/8'], BEATS = [0.5, 1, 1.5, 2];
const parseMeter = (s: unknown) => { const m = /^\s*(\d{1,2})\s*\/\s*(1|2|4|8|16)\s*$/.exec(String(s ?? '')); return m && +m[1] > 0 ? { n: +m[1], d: +m[2], q: +m[1] * 4 / +m[2] } : null; };
// The note a tempo usually counts in: the dotted quarter in 6/8, the half in 2/2, else the quarter (the eighth in 3/8).
function beatOf(m: string) { const x = parseMeter(m); return !x ? 1 : x.d === 8 ? (x.n >= 6 && x.n % 3 === 0 ? 1.5 : 0.5) : x.d === 2 ? 2 : 1; }
const beatName = (u: number) => u === 0.5 ? '♪' : u === 1 ? '♩' : u === 1.5 ? '♩.' : tx('Half note');
const tempoText = (q: number, u: number) => `${beatName(u)} = ${q}`;

// Detection can read the staves of one system as systems of their own (no line joins them, as in Jingle Bells). Counting their
// bars each would halve every time. Neighbours with the same barlines, whose points (if any) sit in one row, are taken for
// one system. Returns, per system of a page, the index of the one that stands for it: the first with points.
function sameSystems(sc: Score, n: number) {
  const list = pageSystems(sc, n), ys: number[][] = list.map(() => []), out = list.map((_, i) => i);
  for (const q of sc.points || []) if (q.page === n) ys[list.indexOf(systemAt(sc, n, q.pt[1], q.pt[0])!)]?.push(q.pt[1]);
  // The left edge doesn't count: an indent or a brace moves it.
  const same = (a: number[] = [], b: number[] = []) => a.length > 2 && a.length === b.length && a.every((x, i) => !i || Math.abs(x - b[i]) < 0.009);
  // Two with the same clefs, treble to bass, are two systems, even if their barlines happen to stand alike.
  const clefs = (sy: StaffSystem) => sy.staves.map(staffKind).join(), twice = (x: StaffSystem, y: StaffSystem) => x.staves.length > 1 && clefs(x) === clefs(y) && staffKind(x.staves[0]) !== staffKind(x.staves.at(-1)!);
  for (let a = 0, b; a < list.length; a = b) {
    let row = ys[a]; b = a + 1;
    while (b < list.length && !twice(list[b - 1], list[b]) && same(list[b - 1].bars, list[b].bars)) { const r = [...row, ...ys[b]]; if (row.length && ys[b].length && Math.max(...r) - Math.min(...r) > 0.04) break; row = r; b++; }
    const at = ys.findIndex((y, i) => i >= a && i < b && y.length); if (at >= 0) for (let i = a; i < b; i++) out[i] = at;
  }
  return out;
}
const barFull = (m: string) => parseMeter(m)?.q || 4;   // in quarter notes
// Every bar in reading order. at = where it starts, in quarter notes; len = its length; mq = ms per quarter note from the
// tempo set for it (null = none). blk: bars whose count runs on; a system without bars, or a page without systems, starts a new one.
function barLine(sc: Score | null | undefined): BarSpot[] {
  const out: BarSpot[] = [], nums = barNums(sc);
  let blk = 0, last: number | null = null, m = '', q = 0, u = 1, key = '';
  for (const n of Object.keys(sc?.systems || {}).map(Number).sort((a, b) => a - b)) {
    if (last != null && n > last + 1) blk++;
    last = n;
    const as = sameSystems(sc!, n);
    sc!.systems![n].forEach((sy, si) => {
      if (as[si] !== si) return;
      const b = sy.bars; if (!(b?.length! > 1)) { blk++; return; }
      for (let i = 0; i + 1 < b!.length; i++) {
        const own = sy.mt?.find(x => x.i === i);
        if (own?.m) m = own.m;
        if (own?.k) key = own.k;
        if (own?.q) { q = own.q; u = own.u || beatOf(m); }
        // Where the notes start: after the clef and key at the start of a system, else just after the barline.
        const w = b![i + 1] - b![i], x0 = b![i] + (i ? Math.min(0.025, w * 0.2) : Math.min(0.07, w * 0.4));
        out.push({ n, si, i, num: nums.get(sy)[i], off: !!sy.nc?.includes(i), blk, x0, x1: b![i + 1], at: 0, len: own?.len || barFull(m), own: own?.len, m, q, u, mq: q ? 60000 / (q * u) : null, key });
      }
    });
  }
  // Bars that don't count: the rest of a split bar shares the length of the bar before it, a pickup is a part of a bar; by width.
  // A length set by hand stays; the other parts of a split bar share what it leaves.
  const wide = (x: BarSpot) => x.x1 - x.x0, mid = out.map(wide).sort((a, b) => a - b)[out.length >> 1], pickup = (x: BarSpot) => Math.min(1, Math.max(0.1, wide(x) / mid));
  for (let k = 0; k < out.length; k++) {
    if (!out[k].off) {
      let e = k + 1; while (e < out.length && out[e].off && out[e].blk === out[k].blk) e++;
      const part = out.slice(k, e), free = part.filter(x => !x.own), sum = free.reduce((s, x) => s + wide(x), 0), left = part.reduce((s, x) => s - (x.own || 0), barFull(out[k].m));
      if (left > 0) { if (part.length > 1) for (const x of free) x.len = left * wide(x) / sum; } else for (const x of free) if (x.off) x.len *= pickup(x);
      k = e - 1;
    } else if (!out[k].own) out[k].len *= pickup(out[k]);
  }
  let at = 0; for (const x of out) { x.at = at; at += x.len; }
  return out;
}
const median = (l: number[][]) => {   // [value, weight]
  if (!l.length) return null;
  const s = l.slice().sort((a, b) => a[0] - b[0]), half = s.reduce((t, x) => t + x[1], 0) / 2; let t = 0;
  for (const x of s) { t += x[1]; if (t >= half) return x[0]; }
  return s.at(-1)![0];
};
// The estimates: est = per bar (index in bars) the times it starts at, one for each time through (repeats), with the tempo there
// (mq); pt = that time is a point's own. pts = the timed points, with how far (ms) each is from where the bars before it lead.
// Between two points the time is shared out over the bars between them; before the first and after the last one, bars go on
// at the nearest tempo. A point further back on the page than the one before it starts another time through.
// again: also the later times of a point used more than once (verse 2 under the same notes); else only its first one.
// taps: the bars' own tapped times. A point that disagrees with a tap right beside it is left out.
// Where in its bar a point stands: on the beat set for it, or at the start. Elsewhere in the bar it is only a guess (Dan 2026-12-30):
// such a point keeps its own time but doesn't bend the bars around it, unless there is nothing better to go by (dropGuesses).
function barTimes(sc: Score, anchors: Anchor[], durMs = Infinity, again = false, taps = piece?.bars || []) {
  const bars = barLine(sc), est: BarEst[][] = bars.map(() => []), of = new Map(bars.map((x, k): [string, number] => [`${x.n}:${x.si}:${x.i}`, k]));
  const byId = new Map((sc.points || []).map((q): [string, Point] => [q.id, q])), when = new Map<string, Anchor>(), more: [string, Anchor][] = [];
  for (const a of anchors) { if (!a.pid || !byId.has(a.pid)) continue; const o = when.get(a.pid); if (!o || (o.parts && !a.parts) || (!o.parts === !a.parts && a.t < o.t)) when.set(a.pid, a); }
  if (again) for (const a of [...anchors].sort((x, y) => x.t - y.t)) if (a.pid && when.has(a.pid) && [when.get(a.pid)!, ...more.filter(m => m[0] === a.pid).map(m => m[1])].every(o => Math.abs(o.t - a.t) > 2000)) more.push([a.pid, a]);   // closer: another voice's time
  const same = new Map<number, number[]>();
  const pts: BarPoint[] = [...when, ...more].map(([id, a]) => {
    const q = byId.get(id)!, at = pointPlace(sc, bars, q, of, same);
    return { q, t: a.t, k: at?.k ?? -1, f: at?.f ?? 0, w: 0, off: 0, n: 0, ...(at?.auto && { auto: true }) };
  });
  const pos = (p: BarPoint) => bars[p.k].at + p.f * bars[p.k].len, tapped = tapBars(sc, bars, taps).flatMap((k, i): BarPoint[] => k < 0 ? [] : [{ q: { id: '', page: taps[i].page, pt: taps[i].pt }, t: taps[i].t, k, f: 0, w: 0, off: 0, n: 0, tap: true }]);
  if (tapped.length) for (const p of pts) if (p.k >= 0 && tapped.some(x => { const d = pos(p) - pos(x); return Math.abs(p.t - x.t) < 4000 && Math.abs(d) <= 1.5 * bars[x.k].len && d * (p.t - x.t) <= 0; })) p.k = -1;
  pts.push(...tapped); pts.sort((a, b) => a.t - b.t);
  dropGuesses(pts, bars, pos);
  const runs: BarPoint[][] = [];
  for (const p of pts) {
    if (p.k < 0 || p.soft) continue;
    const run = runs.at(-1), l = run?.at(-1);
    if (l && bars[l.k].blk === bars[p.k].blk) {
      const d = (pos(p) - pos(l)) / bars[p.k].len;
      if (d > 0.02) { run!.push(p); continue; }
      if (d > -0.25 && p.t - l.t < 1000) continue;   // the same spot again, such as another voice's point
    }
    runs.push([p]);
  }
  const gaps = runs.flatMap(r => r.slice(1).map((b, i): BarGap => ({ a: r[i], b, dt: b.t - r[i].t, q: pos(b) - pos(r[i]), w: 0, known: bars.slice(r[i].k, b.k + 1).every(x => x.mq), s: 1 })));
  // Bars without a tempo: the usual one between the points.
  const mq0 = median(gaps.map(g => [g.dt / g.q, g.q])) ?? bars.find(x => x.mq)?.mq ?? null;
  if (mq0 == null) { for (const p of tapped) est[p.k].push({ t: p.t, mq: 60000 / 120, pt: true, tap: true }); return { bars, est, pts }; }   // one bar, no tempo: only that bar is known
  let w = 0; const cw = bars.map(x => { const c = w; w += x.len * (x.mq || mq0); return c; });
  for (const p of pts) if (p.k >= 0) p.w = cw[p.k] + p.f * bars[p.k].len * (bars[p.k].mq || mq0);
  for (const g of gaps) { g.w = g.b.w - g.a.w; g.s = g.dt / g.w; }
  // Far off: three quarters of a bar or more from where the tempo (the one set, else that of the points around) leads.
  // One vote per stretch between two points, so a single long wrong one doesn't outvote the rest; that takes three of them.
  // A stretch shorter than a bar counts less: a point can stand on any beat, and which one is only read from its place in the bar.
  const refOf = (g: BarGap, i: number) => { const near = gaps.slice(Math.max(0, i - 3), i + 4); return g.known ? 1 : near.length < 3 ? null : median(near.map(o => [o.s, Math.min(1, o.w / (bars[o.a.k].len * (bars[o.a.k].mq || mq0)))])); };
  gaps.forEach((g, i) => {
    if (g.a.tap && g.b.tap && g.b.k - g.a.k === 1) return;   // two bars tapped one after the other: that long it was
    const ref = refOf(g, i); if (ref == null) return;
    const off = g.dt - g.w * ref, one = g.w * ref / Math.max(0.01, g.b.k + g.b.f - g.a.k - g.a.f);
    if (Math.abs(off) > 0.75 * one && Math.abs(off) > 0.08 * g.dt) { g.b.off = off; g.b.n = off / one; }
  });
  const put = (k: number, t: number, s: number, o: Partial<BarEst> = {}) => est[k].push({ t: Math.max(0, Math.round(t)), mq: (bars[k].mq || mq0) * s, ...o });
  // The tempo at one end of a run (list: its stretches from there on). Bars tapped one by one: about eight of them together, as
  // a tap is a little early or late.
  const pace = (list: BarGap[]) => { let n = 0, dt = 0, w = 0; for (const g of list) { if (n && (n >= 8 || !g.a.tap || !g.b.tap)) break; n += g.b.k - g.a.k; dt += g.dt; w += g.w; if (!g.a.tap || !g.b.tap) break; } return w > 0 ? dt / w : null; };
  runs.forEach((r, ri) => {
    const mine = gaps.filter(g => r.includes(g.a)), good = mine.filter(g => !g.b.off), all = median(gaps.filter(g => !g.b.off).map(g => [g.s, g.w])) ?? 1;
    const first = r[0], last = r.at(-1)!, blk = bars[first.k].blk, prev = runs[ri - 1]?.at(-1), next = runs[ri + 1]?.[0];
    const s0 = pace(good) ?? all, s1 = pace([...good].reverse()) ?? all;
    for (const p of r) if (!p.f) put(p.k, p.t, (mine.find(g => g.a === p) || mine.find(g => g.b === p))?.s ?? all, { pt: true, off: !!p.off, ...(p.tap ? { tap: true } : {}) });
    for (const g of mine) for (let k = g.a.k + 1; k <= g.b.k; k++) if (cw[k] < g.b.w - 1e-6) put(k, g.a.t + (cw[k] - g.a.w) * g.s, g.s, { off: !!g.b.off });
    // Before the first point; not after a jump back, where it isn't known which bar the repeat starts in.
    if (!prev || bars[prev.k].blk !== blk) for (let k = first.f ? first.k : first.k - 1; k >= 0 && bars[k].blk === blk; k--) {
      const t = first.t - (first.w - cw[k]) * s0; if (t < (prev ? prev.t : -250)) break;
      put(k, t, s0);
    }
    for (let k = last.k + 1; k < bars.length && bars[k].blk === blk; k++) {
      const t = last.t + (cw[k] - last.w) * s1; if (t >= durMs || (next && t > next.t - (cw[k] - cw[k - 1]) * s1 / 2)) break;
      put(k, t, s1);
    }
  });
  for (const l of est) l.sort((a, b) => a.t - b.t);
  return { bars, est, pts };
}

// Marks the guessed points (auto) the estimates do without: those between two firm ones, and those within 8 bars of one, unless the music jumps back between them. Further
// out a guess is better than nothing. All stay in when there would be no tempo at all without them.
function dropGuesses(pts: BarPoint[], bars: BarSpot[], pos: (p: BarPoint) => number) {
  const on = pts.filter(p => p.k >= 0), firm = on.filter(p => !p.auto); if (firm.length === on.length) return;
  if (!bars.some(x => x.mq) && !firm.some((p, i) => i && bars[p.k].blk === bars[firm[i - 1].k].blk && pos(p) > pos(firm[i - 1]))) return;
  for (const p of on) if (p.auto) {
    const mine = firm.filter(o => bars[o.k].blk === bars[p.k].blk), a = mine.findLast(o => o.t <= p.t), b = mine.find(o => o.t > p.t);
    p.soft = [a, b].some(o => o && Math.abs(o.k - p.k) <= 8 && (o === a ? o.k - p.k : p.k - o.k) <= 1) || !!(a && b && pos(a) < pos(p) && pos(p) < pos(b));
  }
}

// The bar (index in bars) each tapped time stands on; -1 = no bar found there any more.
function tapBars(sc: Score, bars: BarSpot[], taps: BarTime[]) {
  if (!taps.length) return [];
  const of = new Map(bars.map((x, k): [string, number] => [`${x.n}:${x.si}:${x.i}`, k])), same = new Map<number, number[]>();
  return taps.map(o => { if (!same.has(o.page)) same.set(o.page, sameSystems(sc, o.page)); return of.get(barKeyAt(sc, o.page, o.pt[0], o.pt[1], same.get(o.page)!) || '') ?? -1; });
}
// "page:system:bar" of the bar at a spot on a page.
function barKeyAt(sc: Score, n: number, x: number, y: number, as = sameSystems(sc, n)) {
  const sy = systemAt(sc, n, y, x), i = sy?.bars?.findIndex((v, j, b) => j + 1 < b.length && x >= v && x < b[j + 1]) ?? -1;
  return i < 0 ? null : `${n}:${as[pageSystems(sc, n).indexOf(sy!)]}:${i}`;
}

/* Shown on the pages in Edit (Dan 2026-12-23): above each system the time every bar starts at, ending just
   left of its barline to keep clear of the number scores print there (Dan 2026-12-30) ("~", dashed = estimated; solid = a point stands there), and under the system
   the times of its points (dark). Red = far off. +1 = one more time through. A tap plays from there. */
const barTimesOn = () => !!ls.get('barTimes');
const liveBarTimes = () => { const sv = viewsOf(piece).sv; return sv ? barTimes(sv.score, viewAnchors(piece, sv), trackLen(piece.tracks.find(t => t.id === activeTrack)) || Infinity) : null; };
// How far left a page's labels may go: its margin or crop, or where a strip of Continuous view begins (page fraction).
function lblLeft(pg: HTMLElement) {
  const clip = pg.closest('.pclip'), r = pg.getBoundingClientRect();
  return Math.max(0, cropOf(piece.score, +pg.dataset.p!).l, clip && r.width ? (clip.getBoundingClientRect().left - r.left) / r.width : 0);
}
// The style that puts a label w px left of a barline (x), but not past the edge (l); more = px further right.
const LBL_GAP = 6, lblAt = (x: number, l: number, w: number, more = 0) => `calc(max(${l * 100}% + 2px, ${x * 100}% - ${w}px) + ${more}px)`;
// The bar numbers, left of their barlines. first = the first of its system, with the margin to itself. The labels inside a
// system can be long (section, key…): they move no further than the printed number is wide, or they would cover the bar before.
type BarChip = { el: HTMLElement; w: number; x: number; l: number; first: boolean };
function placeBarChips() {
  const out = new Map<string, BarChip>(), left = new Map<HTMLElement, number>();
  for (const el of [...scoreEl.querySelectorAll('.sybars:not(.open)')] as HTMLElement[]) {
    const w = el.offsetWidth, pg = el.closest('.page') as HTMLElement, { s, b } = el.dataset, x = piece.score!.systems?.[+pg.dataset.p!]?.[+s!]?.bars?.[+b!]; if (!w || x == null) continue;
    if (!left.has(pg)) left.set(pg, lblLeft(pg));
    out.set([pg.dataset.p, s, b].join(':'), { el, w, x, l: left.get(pg)!, first: b === '0' });
  }
  for (const c of out.values()) c.el.style.left = lblAt(c.x, c.l, chipShift(c));
  return out;
}
const chipShift = (c: BarChip, time = 0) => c.first ? c.w + time + LBL_GAP : Math.min(c.w + LBL_GAP, 48);
function renderBarTimes() {
  const chips = placeBarChips();
  recTick(nowMs(), true);   // the page was drawn again, or other tools opened
  if (mode !== 'practice') barTick(nowMs(), true);
  scoreEl.querySelectorAll('.btime').forEach((e: any) => e.remove());
  const barsToo = barTimesOn() || recBars(), ptsToo = barsView() ? stShow('pts') : barTimesOn();
  if (!(barsToo || ptsToo) || !isPages() || (mode !== 'sync' && mode !== 'points') || lyricsTab()) return;
  const r = liveBarTimes(); if (!r) return;
  const sc = piece.score!, all = sc.points || [];
  // Everything is measured first, then added at once: many bars, one layout.
  const pages = new Map<HTMLElement, { pg: HTMLElement; small: boolean; els: HTMLElement[] }>([...scoreEl.querySelectorAll('.page')].map((pg: HTMLElement) => [pg, { pg, small: pg.offsetWidth < 620, els: [] }]));
  const pageOf = (n: number, sy?: StaffSystem | null, pt?: number[]) => { const pg = sy ? sysPage(n, sy) : pageAt(scoreEl, n, pt); return pg ? pages.get(pg) : undefined; };
  const beside: { el: HTMLElement; pg: HTMLElement; x: number; chip?: BarChip }[] = [];
  const pill = (p: ReturnType<typeof pageOf>, pos: string, cls: string, ts: { t: number; off?: any }[], label: string, note?: string, before = '', rec?: () => void) => {
    if (!p) return;
    const small = p.small, most = small ? 1 : 3;   // a page on a phone
    const el = h('button', { type: 'button', class: 'btime ' + cls + (small ? ' small' : '') + (note ? ' far' : ''), 'aria-label': label + (note ? '. ' + note : ''), title: note || label,
      style: pos,
      onclick: (e: UiEvent) => { e.stopPropagation(); if (rec && recBars()) return rec(); lastUserScroll = 0; (barTab() ? seekPlay : seekTo)(ts[0].t); holdView(); highlight(true); if (note) toast(note, 5000); } },
      before + (cls === 'est' ? '~' : '') + ts.slice(0, most).map(o => fmt(o.t, true)).join(' · ') + (ts.length > most ? ' +' + (ts.length - most) : ''));
    p.els.push(el); return el;
  };
  const under = (n: number, y: number, x: number) => { const st = systemAt(sc, n, y, x)?.staves; return st?.length ? staffLines(st[st.length - 1], x)[1] : y + 0.012; };
  if (barsToo) r.bars.forEach((b, k) => {
    const ts = r.est[k]; if (!ts.length) return;
    const sy = sc.systems![b.n][b.si], x = sy.bars![b.i], known = !!ts[0].pt, far = !known && ts.some(o => o.off);   // a time of its own is no guess (Dan 2026-12-28): only the estimates around it can be off
    // The first bar of a system has its number too: its label when the systems are shown, else as part of this one.
    const first = b.i === barNums(sc).get(sy).findIndex((_: any, i: number) => !sy.nc?.includes(i));
    const chip = chips.get(`${b.n}:${b.si}:${b.i}`);
    const on = pageOf(b.n, sy), el = pill(on, `left:${x * 100}%;bottom:${barLblY(sy, x) * 100}%`, known ? 'known' + (ts[0].tap ? ' tap' : '') : 'est', ts, known ? tx('Bar {n}: start', { n: b.num }) : tx('Bar {n}: estimated start', { n: b.num }), far ? tx('This estimate may be wrong: the points around it don’t fit the number of bars.') : undefined,
    first && !staffOn() && stShow('bars') && !(ts[0].tap && pageOf(b.n, sy)?.small) ? tx('Bar {n}', { n: b.num }) + ' ' : '', () => tapRecTime(k, ts));
    if (el) beside.push({ el, pg: on!.pg, x, chip });
  });
  // Points on the same spot (repeats) share one label.
  const spots: BarPoint[][] = [];
  for (const p of r.pts) { if (p.tap || !ptsToo || (!barTimesOn() && pageOf(p.q.page, null, p.q.pt)?.small)) continue;   // a small page: only their numbers, or they would cover the bars' times
    const s = spots.find(([o]) => o.q.page === p.q.page && Math.abs(o.q.pt[0] - p.q.pt[0]) < 0.01 && systemAt(sc, o.q.page, o.q.pt[1], o.q.pt[0]) === systemAt(sc, p.q.page, p.q.pt[1], p.q.pt[0]) && Math.abs(o.q.pt[1] - p.q.pt[1]) < 0.2); if (s) s.push(p); else spots.push([p]); }
  for (const s of spots) {
    const { q } = s[0], far = s.find(p => p.off), num = (p: BarPoint) => all.indexOf(p.q) + 1;
    pill(pageOf(q.page, null, q.pt), `left:${q.pt[0] * 100}%;top:calc(${under(q.page, q.pt[1], q.pt[0]) * 100}% + 3px)`, 'set', s, s.map(p => tx('Point {n}', { n: num(p) })).join(', '), far && tx(far.off > 0 ? 'Point {n} comes {s} s (about {b} bars) later than the bars suggest. A repeat, a change of tempo or meter, or a bar that wasn’t found?' : 'Point {n} comes {s} s (about {b} bars) earlier than the bars suggest. A skipped ending, a change of tempo or meter, or a barline too many?',
      { n: num(far), s: (Math.abs(far.off) / 1000).toFixed(1), b: Math.abs(far.n).toFixed(1) }), '', () => tapRecTime(-1, s, true));
  }
  // Points without a time of their own, on a beat set by hand: worked out from the bars.
  if (ptsToo && barTimesOn()) for (const [i, q] of all.entries()) {
    const t = q.beat != null && !ptTimes(q).length ? pointEst(q) : null; if (t == null) continue;
    pill(pageOf(q.page, null, q.pt), `left:${q.pt[0] * 100}%;top:calc(${under(q.page, q.pt[1], q.pt[0]) * 100}% + 3px)`, 'set calc', [{ t }], tx('Point {n}: worked out from its beat', { n: i + 1 }), undefined, '~');
  }
  for (const { pg, els } of pages.values()) pg.append(...els);
  const edge = new Map<HTMLElement, number>(), at = beside.map(o => { if (!edge.has(o.pg)) edge.set(o.pg, lblLeft(o.pg)); return { ...o, w: o.el.offsetWidth, l: edge.get(o.pg)! }; });
  for (const { el, x, chip: c, w, l } of at) {
    if (!c) { el.style.left = lblAt(x, l, w + LBL_GAP); continue; }
    const by = chipShift(c, w + 3); c.el.style.left = lblAt(x, l, by); el.style.left = lblAt(x, l, by, c.w + 3);
  }
  // On a small page the bars can be narrower than their times: a time that would cover the one before it is left out
  // (zoomed in, they are all there), unless it is a tapped one and that isn't. A point's time gives way to those of the system below it.
  const far = new Map(at.filter(o => !o.chip).map((o): [HTMLElement, number] => [o.el, (o.x + 0.02) * o.pg.offsetWidth]));
  const drop: HTMLElement[] = [], move: [HTMLElement, number][] = [];
  for (const { els } of pages.values()) {
    const box = els.map(el => ({ el, l: el.offsetLeft, t: el.offsetTop, r: el.offsetLeft + el.offsetWidth, b: el.offsetTop + el.offsetHeight })), top: typeof box = [];
    for (const o of box) if (!o.el.classList.contains('set')) { const p = top.at(-1), hits = () => !!p && o.l < p.r && o.r > p.l && o.t < p.b && o.b > p.t, max = far.get(o.el);
      // Little room left of its barline: it moves right just enough, at most to where it starts right of the barline.
      if (max != null && hits() && p!.r + 1 <= max) { const d = p!.r + 1 - o.l; o.el.style.marginLeft = d + 'px'; o.l += d; o.r += d; }
      if (p && o.l < p.r && o.r > p.l && o.t < p.b && o.b > p.t) { const tap = (x: typeof o) => x.el.classList.contains('tap'); if (tap(o) && !tap(p)) { drop.push(p.el); top[top.length - 1] = o; } else drop.push(o.el); } else top.push(o); }
    for (const o of box) if (o.el.classList.contains('set')) { const hit = top.find(p => o.l < p.r && o.r > p.l && o.t < p.b && o.b > p.t); if (hit) move.push([o.el, Math.min(o.b - hit.t + 1, o.b - o.t)]); }
  }
  drop.forEach(el => el.remove()); move.forEach(([el, d]) => { el.style.marginTop = -d + 'px'; });
}

/* One bar picked in the Bar tab: its number, section, key, meter and tempo in a tool bar under its system. */
let barPick: any = null;   // { n, si, i }
const pickedSys = () => barPick ? piece.score?.systems?.[barPick.n]?.[barPick.si] : null;
// home = the system its meter and tempo are kept on (see sameSystems); num and off are as shown on the page.
function pickedBar() {
  const sy = pickedSys(); if (!sy || !(barPick.i + 1 < (sy.bars?.length || 0))) return null;
  const { n, si, i } = barPick, home = sameSystems(piece.score!, n)[si], x = barLine(piece.score).find(o => o.n === n && o.si === home && o.i === i);
  return x ? { ...x, si, home, num: barNums(piece.score).get(sy)[i], off: !!sy.nc?.includes(i), sec: pageSystems(piece.score, n)[home].mt?.find(o => o.i === i)?.s || '' } : null;
}
function pickBar(n: number, si: number, i: number) { staffTab = 'bar'; stSel = barSel = null; stDraw = barCut = false; barPick = { n, si, i }; renderStaves(); }
// A tap on the page in the Bar tab: the bar there; next to the bars, or on the picked one: nothing picked. It never plays: a tap
// on a time does (Dan 2026-12-29).
function tapBar(e: UiEvent) {
  const pg = e.target.closest<HTMLElement>('.page'), was = barPick; barPick = stSel = barless = null;
  if (pg && recBars()) return tapRecBar(pg, e);
  if (barCut) { if (pg) cutTap(pg, e); return; }
  if (pg) {
    const r = pg.getBoundingClientRect(), n = +pg.dataset.p!, x = (e.clientX - r.left) / r.width, sy = systemAt(piece.score, n, (e.clientY - r.top) / r.height, x), b = sy?.bars || [];
    const i = b.findIndex((v, j) => j + 1 < b.length && x >= v && x < b[j + 1]), si = pageSystems(piece.score, n).indexOf(sy!);
    if (i >= 0 && !(was && was.n === n && was.si === si && was.i === i)) return pickBar(n, si, i);
    if (sy && b.length < 2) barless = { n, si };
  }
  renderStaves();
}
// A bar's own length in the beats of its meter: "1 of 2 beats"; '' = a whole bar.
const barBeats = (m: string, len: number) => Math.round(len * (parseMeter(m)?.d || 4) / 4 * 100) / 100;
const barLenText = (m: string, len: number | undefined) => !len || len === barFull(m) ? '' : tx('{n} of {all} beats', { n: barBeats(m, len), all: parseMeter(m)?.n || 4 });
const barSigns = (sy: StaffSystem, i: number) => { const o = sy.mt?.find(x => x.i === i); return !o ? '' : [o.s && labelDisp(o.s), o.k && '♪' + keyShort(keyLabel(o.k)), o.m, o.len && barLenText(barLine(piece.score).find(x => x.i === i && piece.score!.systems![x.n][x.si] === sy)?.m || '', o.len), o.q && tempoText(o.q, o.u || 1)].filter(Boolean).join(' · '); };
function renderBarCtx() {
  const x = pickedBar(); if (!x) { barPick = null; return renderBarless(); }
  const sy = pickedSys()!, pg = sysPage(x.n, sy); if (!pg) return;
  const A = sy.staves[0], B = sy.staves[sy.staves.length - 1], b = sy.bars!, top = staffLines(A, b[x.i])[0], bot = staffLines(B, b[x.i])[1];
  pg.append(h('div', { class: 'sybarpick', 'aria-hidden': 'true', style: `left:${b[x.i] * 100}%;width:${(b[x.i + 1] - b[x.i]) * 100}%;top:${top * 100}%;height:${(bot - top) * 100}%` }), ...barHandles(sy, x.i, top, bot));
  const btn = (label: string, fn: () => void, more = {}) => h('button', { type: 'button', class: 'btn', ...more, onclick: (e: UiEvent) => { e.stopPropagation(); fn(); } }, label);
  const meter = [x.m, barLenText(x.m, x.own)].filter(Boolean).join(' · ');
  // Clear of the times under the system, and of the labels above it.
  const gap = barTimesOn() ? 26 : 6, up = (barLblUp(sy, b[x.i]) * pg.offsetHeight) + 24;
  placeStCtx(h('div', { class: 'stctx barctx', role: 'toolbar', 'aria-label': tx('Bar tools') },
    h('b', { class: 'barnum' }, x.off ? tx('Bar not counted') : tx('Bar {n}', { n: x.num })),
    btn(x.sec ? labelDisp(x.sec) : tx('Section'), () => barSheet('section'), { 'aria-label': tx('Section') + (x.sec ? ': ' + labelDisp(x.sec) : '') }),
    btn(x.key ? keyLabel(x.key) : tx('Key'), () => barSheet('key'), { 'aria-label': tx('Key') + (x.key ? ': ' + keyLabel(x.key) : '') }),
    btn(meter || tx('Meter'), () => barSheet(), { 'aria-label': tx('Meter') + (meter ? ': ' + meter : '') }),
    btn(x.q ? tempoText(x.q, x.u) : tx('Tempo'), () => barSheet(), { 'aria-label': tx('Tempo') + (x.q ? ': ' + tempoText(x.q, x.u) : '') }),
    btn(barTimeText(x) || tx('Start time'), () => barSheet('start'), { 'aria-label': tx('Start time') + (barTimeText(x) ? ': ' + barTimeText(x) : '') }),
    btn(tx('Split'), splitBar, { title: tx('Add a barline where you tapped the bar') }),
    b.length > 2 ? btn(x.i + 2 < b.length ? tx('Join with next') : tx('Join with previous'), joinBar, { title: tx('Remove the barline between the two bars') }) : null,
    btn(tx('Not counted'), () => toggleBar(x.n, x.si, x.i), { class: 'btn tog', 'aria-pressed': String(x.off) }),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Close'), onclick: (e: UiEvent) => { e.stopPropagation(); barPick = null; renderStaves(); } }, '✕')), pg, x.n, top, bot, up, gap, (b[x.i] + b[x.i + 1]) / 2);
}
// A tapped system without bars: they can be set by hand.
function renderBarless() {
  if (!barless) return;
  const { n, si } = barless, sy = pageSystems(piece.score, n)[si], pg = sysPage(n, sy); if (!sy || !pg) { barless = null; return; }
  const c = cropOf(piece.score, n), b = (label: string, cls: string, fn: () => void, more = {}) => h('button', { type: 'button', class: 'btn' + cls, ...more, onclick: (e: UiEvent) => { e.stopPropagation(); fn(); } }, label);
  placeStCtx(h('div', { class: 'stctx barctx', role: 'toolbar', 'aria-label': tx('Bar tools') }, h('span', { class: 'small', style: 'align-self:center;padding:0 6px' }, tx('No bars found here.')),
    b(tx('Add bars by hand'), '', () => addBars(n, si)), b('✕', ' icon', () => { barless = null; renderStaves(); }, { 'aria-label': tx('Close') })), pg, n, sysTop(sy), sysBot(sy), 6, 6, (c.l + c.r) / 2);
}
// Changes the picked bar's own section, key, meter, tempo or length; undefined takes that part off again (one step for Undo).
function setBarMark(ch: Partial<BarMark>) {
  const x = pickedBar(); if (!x) return;
  const { n, i } = x;
  editStaff(n, x.home, (st: Staff[], sy: StaffSystem) => {
    const o: BarMark = { ...(sy.mt?.find(x => x.i === i) || { i }), ...ch, i }, l = (sy.mt || []).filter(x => x.i !== i);
    if (!o.m) delete o.m;
    if (!o.q) { delete o.q; delete o.u; }
    if (!o.k) delete o.k;
    if (!o.s) delete o.s;
    if (!o.len) delete o.len;
    if (o.m || o.q || o.k || o.s || o.len) l.push(o);
    if (l.length) sy.mt = l.sort((a, b) => a.i - b.i); else delete sy.mt;
  });
}
function barSheet(what = 'time') { if (pickedBar()) showSheet(() => { const x = pickedBar(); return !x || x.off ? tx('Bar not counted') : tx('Bar {n}', { n: x.num }); }, UI.Bar, { what }); }
// Bars found again keep their sections, keys, meters and tempos, like the ones that don't count (keepUncounted): matched by place.
function keepBarMarks(sy: StaffSystem, bars: number[] | undefined, mt: BarMark[] | undefined) {
  delete sy.mt; const b = sy.bars; if (!mt?.length || !(b?.length! > 1) || !bars) return;
  const out: BarMark[] = [];
  for (const o of mt) { const mid = (bars[o.i] + bars[o.i + 1]) / 2, i = b!.findIndex((v, j) => mid >= v && mid < b![j + 1]); if (i >= 0 && !out.some(x => x.i === i)) out.push({ ...o, i }); }
  if (out.length) sy.mt = out;
}

/* ---------- Key and section of a bar (Dan 2026-12-24) ---------- */
// Stored by its English name, shown in the reader's language; one known only by its signs ("2#") shows those.
const signsLabel = (n: number) => n ? Math.abs(n) + (n > 0 ? '♯' : '♭') : '♮', signsOf = (k: string) => k === '0' ? 0 : /^[1-7][#b]$/.test(k) ? keySigns(k) : null;
const keyLabel = (k: string) => signsOf(k) != null ? signsLabel(signsOf(k)!) : keyName(KEY_TABLE.flat().find(x => x.en === k)?.name || k);
// The bars marked as the start of a section, in reading order. Staves taken for systems of their own count as one.
function barSections(sc: Score | null | undefined): BarSection[] {
  const out: BarSection[] = [];
  for (const n of Object.keys(sc?.systems || {}).map(Number).sort((a, b) => a - b)) {
    const as = sameSystems(sc!, n), here: BarSection[] = [];
    sc!.systems![n].forEach((sy, si) => { for (const o of sy.mt || []) if (o.s && o.i + 1 < (sy.bars?.length || 0) && !here.some(x => x.si === as[si] && x.i === o.i)) here.push({ n, si: as[si], i: o.i, s: o.s }); });
    out.push(...here.sort((a, b) => a.si - b.si || a.i - b.i));
  }
  return out;
}
// When they start in the recording: at the first timed point in the bar, once for each time through. Without a point there
// it is the bar's estimated time (est; Dan 2026-12-25). Without that either (a single point and no tempo, say) t stays empty
// and near is the time of the last point before the bar.
function barSectionTimes(sv: View, part: Parts) {
  const sc = sv.score, secs = barSections(sc); if (!secs.length) return [];
  const same = new Map<number, number[]>(), pos = (x: { n: number; si: number; i: number }) => x.n * 1e6 + x.si * 1e3 + x.i;
  const at = viewAnchors(piece, sv).flatMap(a => {
    if (a.page == null || !a.pt || !forPart(a, part, null)) return [];
    const n = a.page, sy = systemAt(sc, n, a.pt[1], a.pt[0]), b = sy?.bars; if (!(b?.length! > 1)) return [];
    if (!same.has(n)) same.set(n, sameSystems(sc, n));
    let i = 0; while (i + 2 < b!.length && a.pt[0] >= b![i + 1] - 0.15 * (b![i + 2] - b![i + 1])) i++;   // as barAtPoint
    return [{ t: a.t, x: a.pt[0], p: pos({ n, si: same.get(n)![pageSystems(sc, n).indexOf(sy!)], i }) }];
  }).sort((a, b) => a.t - b.t);
  let bt: ReturnType<typeof barTimes> | null = null;
  const tapped = new Set(piece.bars?.length ? piece.bars.map(o => barKeyAt(sc, o.page, o.pt[0], o.pt[1])) : []);   // a tapped bar starts at its own time
  return secs.flatMap((s): (BarSection & { t?: number; est?: boolean; near?: number })[] => {
    const p = pos(s), t = at.filter((a, k) => { const o = at[k - 1]; return a.p === p && !(o?.p === p && (a.x > o.x + 0.005 || a.t - o.t < 2000)); }).map(a => a.t);
    if (t.length && !tapped.has(`${s.n}:${s.si}:${s.i}`)) return t.map(t => ({ ...s, t }));
    bt ??= barTimes(sc, viewAnchors(piece, sv).filter(a => forPart(a, part, null)), trackLen(piece.tracks.find(x => x.id === activeTrack)) || Infinity);
    const est = bt.est[bt.bars.findIndex(o => o.n === s.n && o.si === s.si && o.i === s.i)] || [];
    if (est.length) return est.map(e => ({ ...s, t: e.t, est: !e.tap }));
    const before = at.reduce<typeof at[0] | null>((m, a) => a.p < p && (!m || a.p > m.p || (a.p === m.p && a.x > m.x)) ? a : m, null);
    return [{ ...s, near: before?.t }];
  });
}
// The names offered for a section at the picked bar: the next rehearsal letter, then those of the Section menu for points.
function barSectionNames(x: { n: number; home: number; i: number }) {
  const all = barSections(piece.score).filter(o => !(o.n === x.n && o.si === x.home && o.i === x.i)), at = all.filter(o => o.n < x.n || (o.n === x.n && (o.si < x.home || (o.si === x.home && o.i < x.i)))).length;
  const letter = (l: BarSection[]) => l.map(o => /^#([A-Y])$/.exec(o.s)?.[1]).filter(Boolean).at(-1), was = letter(all.slice(0, at)), next = was ? String.fromCharCode(was.charCodeAt(0) + 1) : 'A';
  return ['#' + next, ...seriesNames(all.slice(0, at).map(o => o.s), all.slice(at).map(o => o.s))];
}
// A typed name: brackets aren't needed, and letters alone ("B", "AA") are a rehearsal letter.
const barSectionName = (v: string) => { const s = v.replace(/[\[\]]/g, '').trim(); return /^[A-Z]{1,2}\d{0,2}$/.test(s) ? '#' + s : s; };
