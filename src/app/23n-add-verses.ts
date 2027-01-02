/* Several verses added at once (Dan 2027-01-02: "if I want to manually draw them, I have to draw them one by one … we know how many
   verses there were"). Lyrics › Draw, Add text lines and Add lines below ask how many lines. How many verses there usually are, and how
   far apart, comes from the lines found elsewhere on the page or in the song. Rows that have a box already are left out. */
let lyDrawN = 1;   // lines that Draw adds
const MOST_LINES = 6, midOf = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];
// The stacks of two or more lines: of this system, else of this page, else of the whole song.
function verseStacks(n: number, si?: number): { n: number; rows: StackLine[] }[] {
  const all = Object.entries(piece.score?.systems || {}).flatMap(([key, list]) => list.flatMap((sy, i) => {
    const seen = new Set<WordLine>(), out: { n: number; si: number; rows: StackLine[] }[] = [];
    for (const o of lyAll(sy) as StackLine[]) { if (seen.has(o.l)) continue; const { rows } = lyStack(+key, i, o.k, o.j); rows.forEach(r => seen.add(r.l)); if (rows.length > 1) out.push({ n: +key, si: i, rows }); }
    return out;
  }));
  return [all.filter(s => s.n === n && s.si === si), all.filter(s => s.n === n), all].find(l => l.length) || [];
}
// The number of verses most stacks have; of two that are as frequent, the larger one (detection misses lines rather than making them up).
function usualVerses(n: number) {
  const c = new Map<number, number>(); for (const s of verseStacks(n)) c.set(s.rows.length, (c.get(s.rows.length) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}
// From one verse to the next. A missed line between two others leaves a gap of two: not counted.
function verseStep(n: number, si: number, hh: number) {
  const d = verseStacks(n, si).flatMap(s => s.rows.slice(1).map((o, i) => lyMid(o.l) - lyMid(s.rows[i].l))).filter(x => x > hh * 0.6);
  const least = Math.min(...d); return d.length ? midOf(d.filter(x => x < least * 1.6)) : hh + 0.002;
}
// The usual height of a line: of the system, else of the page, else of the song.
function usualHeight(n: number, sy: StaffSystem) {
  const known = [[sy], pageSystems(piece.score, n), Object.values(piece.score!.systems || {}).flat()].map(l => l.flatMap(s => lyAll(s)).map(o => o.l.h)).find(l => l.length);
  const [t, b] = staffLines(sy.staves[0]); return known ? midOf(known) : r3(Math.max(0.008, (b - t) * 0.55));
}
type Row = { y: number; has: StackLine | null; l: number; r: number };   // y: its middle at x; has: the box that is there; l, r: room beside it
function rowAt(sy: StaffSystem, c: Crop, x: number, y: number, near: number): Row {
  const row: Row = { y, has: null, l: c.l, r: c.r };
  for (const o of lyAll(sy) as StackLine[]) {
    const m = lyMid(o.l) + lyRise(o.l, x); if (Math.abs(m - y) > near) continue;
    const [p, q] = lyWordSpan(o.l, c);
    if (x >= p && x <= q) { if (!row.has || Math.abs(m - y) < Math.abs(row.y - y)) { row.has = o; row.y = m; } } else if (q < x) row.l = Math.max(row.l, q + 0.004); else row.r = Math.min(row.r, p - 0.004);
  }
  return row;
}
// Rows from y (the middle of the first one, at x) down, until `enough` of them; they close up rather than run into the next staff.
function rowsDown(n: number, si: number, x: number, y: number, hh: number, enough: (rows: Row[]) => boolean) {
  const sy = piece.score!.systems![n][si], c = cropOf(piece.score, n), step = verseStep(n, si, hh), rows: Row[] = [];
  const floor = Math.min(0.995, ...pageSystems(piece.score, n).flatMap(s => s.staves).map(s => staffLines(s, x)[0]).filter(t => t > y));
  for (let at = y; !enough(rows) && rows.length < 20; ) { const r = rowAt(sy, c, x, at, step * (rows.length ? 0.45 : 0.6)); rows.push(r); at = r.y + step; }
  const last = rows.at(-1)!, over = last.y + hh / 2 - floor;
  if (over > 0 && rows.length > 1 && !rows.some(r => r.has && r !== rows[0])) { const s = Math.max(hh * 0.8, (last.y - over - rows[0].y) / (rows.length - 1)); rows.forEach((r, i) => { r.y = rows[0].y + i * s; }); }
  return rows;
}
// Puts a box in every free row, in one undo step, and picks the first; then looks for the words in all of them.
function addRows(n: number, si: number, rows: Row[], hh: number, x: number, like?: StackLine, all = false) {
  const free = rows.filter(r => !r.has), c = cropOf(piece.score, n), sy = piece.score!.systems![n][si], st = sy.staves;
  const same = like || rows.find(r => r.has)?.has, tilt = same ? same.l.sk : st.find(s => s.sk)?.sk;
  // Verses under each other belong together: to the staff only if all of them are in its band.
  const own = free.map(r => st.findIndex(s => { const m = r.y - lyRise({ sk: tilt }, x); return m >= s.y && m <= s.y + s.h; }));
  const k: LineOwner = same ? same.k : own[0] >= 0 && own.every(o => o === own[0]) ? own[0] : '';
  const made: WordLine[] = free.map(r => {
    const l: WordLine = { y: r3(Math.min(0.995 - hh, Math.max(0, r.y - hh / 2 - lyRise({ sk: tilt }, x)))), h: r3(hh), hand: 1, ...(tilt && { sk: tilt }) };
    if (same) { const o = same.l; if (o.own) l.own = o.own; if (o.ps != null) l.ps = o.ps; if (o.vs) l.vs = [...o.vs]; }
    if (all && like) { const o = like.l; if (o.sp) l.sp = o.sp.map(s => ({ ...s })); if (o.x0 != null) l.x0 = o.x0; if (o.x1 != null) l.x1 = o.x1; }
    else { if (r.l > c.l + 0.006) l.x0 = r3(r.l); if (r.r < c.r - 0.006) l.x1 = r3(r.r); }
    return l;
  });
  stDraw = false;
  editStaff(n, si, (list: Staff[], s2: StaffSystem) => {
    const o = k === '' ? s2 : list[k as number]; o.ly = [...(o.ly || []), ...made].sort((a, b) => a.y - b.y);
    stSel = { n, si, k, j: o.ly.indexOf(made[0]) }; barEnds(s2, n, true);
  });
  suggestWords(made.slice(1));
  toast(txn('{n} lines of text added. Drag an end and they all follow.', made.length), 4000);
}
// Draw, then a tap on the first verse. Verses that have a box already stay, so a tap on one adds the missing ones below it.
function addTappedVerses(n: number, x: number, y: number, count: number) {
  const sy = systemAt(piece.score, n, y, x); if (!sy) return noStaves();
  const si = pageSystems(piece.score, n).indexOf(sy), hh = usualHeight(n, sy), rows = rowsDown(n, si, x, y, hh, l => l.length >= count);
  if (rows.some(r => !r.has)) return addRows(n, si, rows, hh, x);
  const { k, j } = rows[0].has!; stDraw = false; stSel = { n, si, k, j, tx: r3(x) }; renderStaves();
  toast(tx('These lines all have a box already.'));
}
// Draw, then a drag over all the verses: as many rows of the same height.
function addDrawnVerses(n: number, y: number, hh: number, xs: number[], count: number) {
  const x = (xs[0] + xs[1]) / 2, sy = systemAt(piece.score, n, y + hh / 2, x); if (!sy) return noStaves();
  const step = hh / count, c = cropOf(piece.score, n);
  const rows = Array.from({ length: count }, (_, i): Row => ({ ...rowAt(sy, c, x, y + (i + 0.5) * step, step * 0.45), l: xs[0], r: xs[1] }));
  if (rows.every(r => r.has)) { stDraw = false; renderStaves(); return toast(tx('These lines all have a box already.')); }
  addRows(n, pageSystems(piece.score, n).indexOf(sy), rows, r3(step - Math.min(0.002, step * 0.15)), x);
}
const noStaves = () => toast(tx('No staves near this line. Detect or add staves first, then draw the box.'), 4000);
// New lines under the picked one, with its voices, splits and width.
function addLinesBelow(n: number, si: number, k: LineOwner, j: number, count: number) {
  const l = lyLine(n, si, k, j)[1]; if (!l) return;
  const [a, b] = lySpan(l, cropOf(piece.score, n)), x = (a + b) / 2;
  const rows = rowsDown(n, si, x, lyMid(l) + lyRise(l, x), l.h, r => r.filter(o => !o.has).length >= count); rows[0].has = { l, k, j };
  if (rows.some(r => !r.has)) addRows(n, si, rows, l.h, x, { l, k, j }, true);
}
// New lines under a staff, below its last one.
function addStaffLines(n: number, si: number, k: number, count: number) {
  if (count < 2) return addLyricLine(n, si, k);
  const sy = piece.score!.systems![n][si], s = sy.staves[k], c = cropOf(piece.score, n), x = (c.l + c.r) / 2, hh = usualHeight(n, sy), last = s.ly?.at(-1);
  const y = last ? lyMid(last) + lyRise(last, x) + verseStep(n, si, hh) : staffLines(s, x)[1] + hh * 1.1;
  addRows(n, si, rowsDown(n, si, x, y, hh, r => r.filter(o => !o.has).length >= count), hh, x, last && { l: last, k, j: s.ly!.length - 1 });
}
// How many lines: the number that makes the usual count of verses says so. have: lines that are there already.
function linesMenu(btn: HTMLButtonElement, n: number, have: number, desc: string, run: (count: number) => void) {
  const usual = usualVerses(n), want = usual - have;
  toolMenu(btn, Array.from({ length: Math.max(MOST_LINES, want) }, (_, i) => [txn('{n} lines', i + 1) + (i + 1 !== want ? '' : ' · ' + (have ? tx('makes {n}, as elsewhere', { n: usual }) : tx('as elsewhere'))), () => run(i + 1)]), desc);
}
function drawMenu(btn: HTMLButtonElement) {
  const v = pageInView(); if (!v) return;
  linesMenu(btn, v.n, 0, tx('How many lines of words to add at once, such as the verses under each other.'), count => { lyDrawN = count; stDraw = true; stSel = null; renderStaves(); });
}
