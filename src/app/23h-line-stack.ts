/* Verses under each other, edited together (Dan 2026-12-28: "at the moment I can only adjust them one by one"; "split multiple lyrics
   lines at the same point"). An end or a split of the picked line of text takes the same place in the lines above and below it.
   Which lines go along is picked on the tool bar and counts in every system: lyRowsOn = their places from the top; null = all of
   them (also when a song opens). A picked line that isn't one of them is changed alone. */
type StackLine = { l: WordLine; k: LineOwner; j: number };
let lyRowsOn: Set<number> | null = null, lyRowsFor = '';
// The picked line's stack, top to bottom, and the picked line's place in it: words in the same place between the staves, for the same
// voices, one box a row (of several, the one that shares most of its width).
function lyStack(n: number, si: number, k: LineOwner, j: number): { rows: StackLine[]; me: number } {
  const sy = piece.score?.systems?.[n]?.[si], [, l] = lyLine(n, si, k, j); if (!sy || !l) return { rows: [], me: -1 };
  const c = cropOf(piece.score, n), [a, b] = lySpan(l, c), x = (a + b) / 2, gap = lyGap(sy, l), who = normParts(lyBase(sy, k, l));
  const shared = (o: StackLine) => { const [p, q] = lySpan(o.l, c); return (Math.min(b, q) - Math.max(a, p)) / Math.max(0.001, Math.min(b - a, q - p)); };
  const mid = (o: StackLine) => lyMid(o.l) + lyRise(o.l, x), rows: StackLine[] = [];
  const list = (lyAll(sy) as StackLine[]).filter(o => o.l === l || lyGap(sy, o.l) === gap && normParts(lyBase(sy, o.k, o.l)) === who && shared(o) > 0.5).sort((p, q) => mid(p) - mid(q));
  for (const o of list) {
    const last = rows.at(-1);
    if (!last || mid(o) - mid(last) >= Math.min(o.l.h, last.l.h) / 2) rows.push(o);
    else if (last.l !== l && (o.l === l || shared(o) > shared(last))) rows[rows.length - 1] = o;
  }
  return { rows, me: rows.findIndex(o => o.l === l) };
}
const lyRowOn = (i: number) => { if (lyRowsFor !== piece.id) { lyRowsFor = piece.id; lyRowsOn = null; } return !lyRowsOn || lyRowsOn.has(i); };
// The other lines that change with this one.
function lyMates(n: number, si: number, k: LineOwner, j: number): StackLine[] {
  const { rows, me } = lyStack(n, si, k, j);
  return me >= 0 && lyRowOn(me) ? rows.filter((_, i) => i !== me && lyRowOn(i)) : [];
}
const lyMatesOfSel = () => stSel?.j != null ? lyMates(stSel.n, stSel.si, stSel.k, stSel.j) : [];
const SAME_X = 0.0015, splitAt = (l: WordLine, x: number) => (l.sp || []).findIndex((s: any) => Math.abs(s.x - x) < SAME_X);
// Of these lines, the ones that are split at the same places as l: they were split together.
const splitLike = (l: WordLine, list: StackLine[]) => list.filter(o => l.sp?.length && o.l.sp?.length === l.sp.length && l.sp.every((s: any) => splitAt(o.l, s.x) >= 0));
// The same split in the other lines, each new part with the voices it had there.
function splitMates(sy: StaffSystem, list: StackLine[], x: number, c: Crop) {
  let done = 0;
  for (const o of list) {
    const s = lySecs(sy, o.k, o.l, c).find(s => x > s.a + 0.02 && x < s.b - 0.02); if (!s) continue;
    o.l.sp = [...(o.l.sp || []), { x, ps: s.ps, ...(s.vs && { vs: [...s.vs] }) }].sort((p: any, q: any) => p.x - q.x); done++;
  }
  return done;
}
// An end of a line set by hand. Back at a margin = no limit on that side (kept as the margin when the box would otherwise hug the
// detected words).
function setLyEnd(l: WordLine, what: 'l' | 'r', x: number, c: Crop) {
  const key = what === 'l' ? 'x0' : 'x1', m = what === 'l' ? c.l : c.r, at = Math.abs(x - m) < 0.006;
  if (at && !l.w?.length) delete l[key]; else l[key] = r3(at ? m : x);
}
// While an end or a split is dragged: the others follow on the page. They keep clear of their own splits.
type DragMate = StackLine & { a: number; z: number; sp: any[]; at: number; el: HTMLElement | null };
function dragMates(d: any, l: WordLine): DragMate[] {
  return lyMates(d.n, d.si, d.k, d.j).map(o => {
    const [a, z] = lySpan(o.l, d.c), sp = (o.l.sp || []).map((s: any) => ({ ...s }));
    return { ...o, a, z, sp, at: typeof d.what === 'number' ? splitAt(o.l, l.sp![d.what].x) : -1, el: d.pg.querySelector(`.lyline[data-s="${d.si}"][data-k="${o.k}"][data-j="${o.j}"]`) };
  }).filter(m => typeof d.what !== 'number' || m.at >= 0);
}
function moveMates(d: any) {
  for (const m of d.mates as DragMate[]) {
    const xs = m.sp.map(s => s.x).filter((v: number) => v > m.a && v < m.z);
    if (d.what === 'l') m.a = Math.min(d.a, (xs[0] ?? m.z) - 0.02);
    else if (d.what === 'r') m.z = Math.max(d.z, (xs.at(-1) ?? m.a) + 0.02);
    else {
      const lo = m.at ? m.sp[m.at - 1].x : m.a, hi = m.sp[m.at + 1]?.x ?? m.z; m.sp[m.at].x = r3(Math.min(hi - 0.02, Math.max(lo + 0.02, d.sp[d.what].x)));
      const div = m.el?.querySelectorAll<HTMLElement>('.lydiv')[m.at]; if (div) div.style.left = (m.sp[m.at].x - m.a) / (m.z - m.a) * 100 + '%';
      continue;
    }
    if (m.el) { m.el.style.left = m.a * 100 + '%'; m.el.style.right = (1 - m.z) * 100 + '%'; }
  }
}
function dropMates(d: any) {
  for (const m of d.mates as DragMate[]) { if (typeof d.what === 'number') m.l.sp = m.sp; else setLyEnd(m.l, d.what, d.what === 'l' ? m.a : m.z, d.c); }
}
// Tool bar: which lines go along.
function stackLabel(n: number, si: number, k: LineOwner, j: number) {
  const all = lyStack(n, si, k, j).rows.length, on = lyMates(n, si, k, j).length + 1;
  return on === all ? txn('All {n} lines', all) : on === 1 ? tx('Only this line') : tx('{n} of {m} lines', { n: on, m: all });
}
function stackMenu(btn: HTMLButtonElement, n: number, si: number, k: LineOwner, j: number) {
  const { rows, me } = lyStack(n, si, k, j), pick = (s: Set<number> | null) => { lyRowsOn = s; renderStaves(); };
  const flip = (i: number) => {
    // Seen from a line that is changed alone, the others are off, whatever was picked before.
    const on = new Set(lyRowOn(me) ? rows.map((_, x) => x).filter(lyRowOn) : [me]); if (on.has(i)) on.delete(i); else on.add(i);
    pick(on.size === rows.length ? null : on);
  };
  const alone = !lyRowOn(me);
  toolMenu(btn, [[txn('All {n} lines', rows.length), () => pick(null)], [tx('Only this line'), () => pick(new Set())],
    ...rows.map((o, i) => [tx('Line {n}', { n: i + 1 }) + (o.l.v?.length ? ' · ' + tx('V{n}', { n: o.l.v.join(',') }) : ''), () => flip(i), !alone && lyRowOn(i), true]).filter((_, i) => i !== me)],
  tx('Lines that change together with this one when you drag an end, split, or move a split.'));
}
