/* ---------- Import timings from a file (TIME-2) ----------
   Info › Timings › Import timings… reads a file saved with Share ("Timings only", or a whole piece) and puts its times on the
   lines, points and bars of the open song. Only times are taken; the text, the points and the bars here stay as they are.
   - Lines: matched by their words, as when the text is edited (lineMap).
   - Points: the same point (id); else the nearest one on the same score file; else one by one when both have as many.
   - Bars: the same place on the same score file, else the bar with the same number.
   The file comes from outside: everything used from it is checked first, and it never becomes part of the page. */
interface FileTiming { label: string; sets: TimingSets; n: number; len: number }
interface TimesFile { title: string; lyrics: Score | null; sheet: Score | null; timings: FileTiming[] }
interface TimesPlan { sets: TimingSets; rows: { what: string; fit: number; n: number }[]; fit: number; late: number }

const DAY_MS = 86400000, MAX_TIMES = 20000, MAX_LINES = 3000;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isIx = (v: unknown, min = 0): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) < 1e5;
const isSpot = (v: any) => Array.isArray(v) && v.length === 2 && v.every(x => isNum(x) && x >= 0 && x <= 1);
const listOf = (v: unknown): any[] => Array.isArray(v) ? v.slice(0, MAX_TIMES).filter(x => x && typeof x === 'object') : [];
const strOf = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';
function fileScore(sc: any): Score | null {
  if (!sc || typeof sc !== 'object') return null;
  if (sc.kind === 'lyrics') {
    const text = typeof sc.text === 'string' ? sc.text : '';
    if (text.length > 3e5 || text.split('\n').length > MAX_LINES) throw new Error(tx('this file is too big'));
    return { kind: 'lyrics', text, breaks: listOf(sc.breaks).filter(b => isIx(b[0]) && isIx(b[1])).map(b => [b[0], b[1]]) };
  }
  if (sc.kind !== 'pdf' && sc.kind !== 'images') return null;
  const systems: Systems = {};
  for (const [n, l] of Object.entries(sc.systems && typeof sc.systems === 'object' ? sc.systems : {}).slice(0, 2000)) {
    if (!isIx(+n)) continue;
    const ok = listOf(l).slice(0, 100).flatMap((sy): StaffSystem[] => {
      const staves = listOf(sy.staves).filter(s => isNum(s.y) && isNum(s.h)).map(s => ({ y: s.y, h: s.h, ...(Array.isArray(s.sk) && s.sk.length === 2 && s.sk.every(isNum) ? { sk: s.sk } : {}) })) as Staff[];
      const bars = Array.isArray(sy.bars) && sy.bars.length < 200 && sy.bars.every(isNum) ? sy.bars : undefined;
      return staves.length ? [{ staves, bars, nc: Array.isArray(sy.nc) ? sy.nc.filter((i: unknown) => isIx(i)) : undefined } as StaffSystem] : [];
    });
    if (ok.length) systems[+n] = ok;
  }
  return { kind: sc.kind, id: strOf(sc.id, 100), name: strOf(sc.name, 300), items: listOf(sc.items).map(i => ({ id: strOf(i.id, 100), name: strOf(i.name, 300) })),
    points: listOf(sc.points).filter(q => typeof q.id === 'string' && isIx(q.page) && isSpot(q.pt)).map(q => ({ id: q.id, page: q.page, pt: q.pt })), systems };
}
const okTime = (a: any) => isNum(a.t) && a.t >= 0 && a.t < DAY_MS;
const fileTimes = (l: unknown, kind: ViewKind) => cleanAnchors(listOf(l).filter(a => okTime(a) && (kind === 'lyrics' ? a.page == null && isIx(a.line, END_LINE) && isIx(a.ch) : isIx(a.page) && isSpot(a.pt)))) as Anchor[];
const fileBars = (l: unknown) => cleanBars(listOf(l).filter(b => okTime(b) && isIx(b.page) && isSpot(b.pt)));
function readTimes(j: any): TimesFile {
  const views = [j.score, j.alt?.score].map(fileScore), of = (k: ViewKind) => views.find(sc => sc && tKind(sc) === k) || null;
  const shared: TimingSets = { bars: fileBars(j.bars) };
  [j.anchors, j.alt?.anchors].forEach((l, i) => { const sc = views[i]; if (sc) shared[tKind(sc)] = fileTimes(l, tKind(sc)); });
  // One entry per timing: the shared one, and each track's own with the tracks that follow it.
  const tracks = listOf(j.tracks).slice(0, 200), own = (t: any) => t.times && typeof t.times === 'object' ? t : tracks.find(x => typeof t.timingOf === 'string' && x.id === t.timingOf && x.times && typeof x.times === 'object') || null;
  const timings: FileTiming[] = [];
  for (const o of new Set([null, ...tracks.map(own)])) {
    const sets: TimingSets = o ? { lyrics: fileTimes(o.times.lyrics, 'lyrics'), sheet: fileTimes(o.times.sheet, 'sheet'), bars: fileBars(o.times.bars) } : shared, n = setsCount(sets); if (!n) continue;
    const ts = tracks.filter(t => own(t) === o), lens = ts.map(t => trackLen({ id: strOf(t.id, 100), durationMs: isNum(t.durationMs) ? t.durationMs : undefined, segments: cleanSegments(t.segments), more: listOf(t.more).filter(m => typeof m.id === 'string').map(m => ({ id: m.id, durationMs: isNum(m.durationMs) ? m.durationMs : undefined })) } as Track)).filter(isNum);
    timings.push({ label: ts.map(t => strOf(t.label, 60) || stripExt(strOf(t.name, 60))).filter(Boolean).join(', '), sets, n, len: lens[0] || 0 });
  }
  return { title: strOf(j.title, 200), lyrics: of('lyrics'), sheet: of('sheet'), timings };
}
const scoreKey = (sc: Score) => scoreFiles(sc).map((f: FileRef) => f.name || f.id).join('\n');
const sameFile = (a: Score, b: Score) => { const x = scoreFiles(a), y = scoreFiles(b); return x.length > 0 && x.length === y.length && (x.every((f: FileRef, i: number) => !!f.id && f.id === y[i].id) || (!!scoreKey(a).trim() && scoreKey(a) === scoreKey(b))); };

// Where each of the file's lines is in this text: gives a time its line here, or null.
function linesTo(from: Score, to: Score) {
  const om = lyricModel(from), nm = lyricModel(to);
  // Tags don't count: a version may have more of them. A line of tags only is compared as it is.
  const words = (md: TextModel) => md.lines.slice(0, md.realCount).map(l => (stripMarks(l).trim() || l.trim()).toLowerCase()), lm = lineMap(words(om), words(nm));
  const segTo = (a: Anchor): Seg | null | undefined => {
    if (a.line === END_LINE) return nm.segs[nm.fin];
    if (a.line! >= om.realCount) { const m = moveVirt(a, om, nm, lm); return m && nm.segs[segOf(m, nm)]; }
    const k = segOf(a, om), sg = om.segs[k], j = sg ? lm[sg.line] : -1; if (!sg || !(j >= 0)) return null;
    const list = nm.lineSegs[j] || [], i = (om.lineSegs[sg.line] || []).indexOf(sg);
    if (!list.length) return sg.empty ? nm.segs[nm.byKey.get(j + ':0')!] : null;   // the first bar line of a section without words is on its dash
    return !sg.empty === !list[0].empty ? list[i] : null;
  };
  return (a: Anchor): Anchor | null => {
    const x = segTo(a), sg = x && nm.segs[timeSeg(nm, x.index)]; if (!sg) return null;
    const p = a.parts && a.parts !== (nm.timeParts[sg.line] || '') ? a.parts : undefined;
    return { t: a.t, line: sg.line, ch: sg.ch, ...(p ? { parts: p } : {}) };
  };
}
function pointsTo(from: Score, to: Score) {
  const old = from.points || [], pts = to.points || [], same = sameFile(from, to), byId = new Map(pts.map((q): [string, Point] => [q.id, q])), known = old.some(q => byId.has(q.id)), map = new Map<string, Point>();
  old.forEach((o, i) => {
    let q = byId.get(o.id);
    if (!q && same) q = pts.filter(x => x.page === o.page).map((x): [Point, number] => [x, Math.hypot(x.pt[0] - o.pt[0], x.pt[1] - o.pt[1])]).filter(x => x[1] < 0.03).sort((a, b) => a[1] - b[1])[0]?.[0];
    if (!q && !known && !same && old.length === pts.length) q = pts[i];
    if (q) map.set(o.id, q);
  });
  return (a: Anchor): Anchor | null => {
    const parts = a.parts ? { parts: a.parts } : {};
    if (!a.pid) return same ? { t: a.t, page: a.page, pt: a.pt, ...parts } : null;
    const q = map.get(a.pid); return q ? { t: a.t, page: q.page, pt: q.pt.slice(), pid: q.id, ...parts } : null;
  };
}
function barsTo(from: Score, to: Score, list: BarTime[]) {
  if (sameFile(from, to)) return list;
  // Bars that don't count have the number of the bar before them: "8", "8+1".
  const names = (bars: BarSpot[]) => { let k = 0; return bars.map(b => `${b.num}+${k = b.off ? k + 1 : 0}`); };
  const fb = barLine(from), fn = names(fb), nb = barLine(to), at = new Map(names(nb).map((x, i): [string, BarSpot] => [x, nb[i]]));
  return tapBars(from, fb, list).flatMap((k, i): BarTime[] => { const b = k >= 0 && at.get(fn[k]); return b ? [barTimeAt(to, b, list[i].t)] : []; });
}
// What the times of one of the file's timings become in this song. len: how long the track here is; later times are left out.
function planTimes(f: TimesFile, ft: FileTiming, len: number): TimesPlan {
  const { lv, sv } = viewsOf(piece), sets: TimingSets = {}, rows: TimesPlan['rows'] = [], end = len ? len + 1500 : Infinity; let late = 0;
  const inTime = <T extends { t: number }>(l: T[]) => l.filter(a => a.t <= end || (late++, false));
  const put = (kind: ViewKind, what: string, view: View | null, from: Score | null, to: typeof linesTo) => {
    const all = ft.sets[kind] || []; if (!all.length) return;
    const move = view && from ? to(from, view.score) : () => null, seen = new Set<string>();
    const out = inTime(all).map(move).filter((a): a is Anchor => { const k = a && [a.t, a.line, a.ch, a.pid, a.page, a.pt, a.parts].join(); return !!k && !seen.has(k) && !!seen.add(k); }).sort(byT);
    rows.push({ what, fit: out.length, n: all.length }); if (out.length) sets[kind] = out;
  };
  put('lyrics', tx('Text lines'), lv, f.lyrics, linesTo);
  put('sheet', tx('Points'), sv, f.sheet, pointsTo);
  const bars = ft.sets.bars || [];
  if (bars.length) { const out = sv && f.sheet ? barsTo(f.sheet, sv.score, inTime(bars)) : []; rows.push({ what: tx('Bars'), fit: out.length, n: bars.length }); if (out.length) sets.bars = out; }
  return { sets, rows, fit: rows.reduce((s, r) => s + r.fit, 0), late };
}
async function importTimesSheet(file: File) {
  try {
    const f = readTimes((await readSongFile(file, true)).j);
    if (!f.timings.length) return toast(tx('There are no timings in this file.'), 4000);
    for (const ft of f.timings) planTimes(f, ft, 0);   // a file that can't be matched says so now
    showSheet(tx('Import timings'), UI.ImportTimes, { f, name: file.name });
  } catch (e: any) { toast(tx('Could not open that file: {error}', { error: e.message || e }), 5000); }
}
// Puts the times on track t's timing. Lines and points change together (they share their times); bars only when the file has some.
async function importTimes(t: Track, plan: TimesPlan) {
  const id = t.id;
  if (ownerOf(t) !== timingOwner() || !audio.src) { if (await loadTrack(id) === false && ownerOf(t) !== timingOwner()) return toast(tx('This track can’t be opened right now, so its timing stays as it is.'), 4500); piece.userTrack = id; }
  commitLyricEdits(); stopRerec(); pushUndoAll(); takeActive = false; stretchFrom = null; barRun = barGoal = null;
  const was = liveSets(piece), s = plan.sets, views = !!(s.lyrics || s.sheet);
  setLive(piece, { lyrics: views ? s.lyrics : was.lyrics, sheet: views ? s.sheet : was.sheet, bars: s.bars || was.bars });
  if (!piece.mapTrack) piece.mapTrack = id;
  syncPointTimes(); forgetTimes(); deriveLinked();
  vCache = null; opCache = {}; curIdx = -2; compIdx = -2; syncUndoIco(); savePiece(); renderDots(); renderComp(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow();
  closeSheet();
  if (!dropLateVerseTimings()) toast(txn('Imported {n} times.', plan.fit) + ' ' + tx('Undo in Edit brings back the times before.'), 5000);
}
