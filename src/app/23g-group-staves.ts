/* ---------- Separate staves put together as one system (PDF-32) ----------
   On a bad scan the line that joins the staves of a system can be missing, and detection finds each staff as a system of its
   own. Put together by hand (sy.jn = 1), the page is read again with those staves as one system, so the words between them and
   the bars come out as in any other; the kinds and voices come from the song's first system with as many staves. */
const clefSaid = (s: Staff) => { if (s.q) s.q = 0; };
// Five-line staves in a system: a piano band holds two.
const staffCount = (sy: StaffSystem) => sy.staves.reduce((n, s) => n + (isPf(s) ? 2 : 1), 0);
const sysEnds = (l: StaffSystem[]) => [staffLines(l[0].staves[0], 0.5)[0], staffLines(l.at(-1)!.staves.at(-1)!, 0.5)[1]];
const handGroups = (n: number) => pageSystems(piece.score, n).filter(sy => sy.jn).map(sy => sysEnds([sy]));
// Whether two found staves (pixels) both lie in one of the groups.
const grouped = (A: any, B: any, groups: number[][], H: number) => groups.some(([t, b]) => A.t > t * H - A.sp * 1.5 && B.b < b * H + B.sp * 1.5);

type StaffGroup = { n: number; list: StaffSystem[] };
// The song's first system with this many staves, not counting those about to be put together.
function modelSystem(count: number, not: StaffSystem[] = []) {
  const all = piece.score!.systems || {};
  return Object.keys(all).map(Number).sort((a, b) => a - b).flatMap(n => all[n]).find(sy => staffCount(sy) === count && !not.includes(sy));
}
// Places in the song like systems a to b of page n: as many systems in a row, with as many staves each. Where all have the
// same number, a row of them counts only when it divides evenly; the row picked in is divided from the picked ones on.
function likeGroups(n: number, a: number, b: number): StaffGroup[] {
  const all = piece.score!.systems || {}, want = all[n].slice(a, b + 1).map(staffCount), size = want.length, out: StaffGroup[] = [], even = want.every(c => c === want[0]);
  for (const m of Object.keys(all).map(Number).sort((x, y) => x - y)) {
    const l = all[m], fits = (i: number) => i + size <= l.length && want.every((c, j) => staffCount(l[i + j]) === c && !l[i + j].jn);
    if (!even) { for (let i = 0; i < l.length;) if (m === n && i < a && i + size > a) i++; else if (fits(i)) { out.push({ n: m, list: l.slice(i, i + size) }); i += size; } else i++; continue; }
    for (let i = 0; i < l.length;) {
      let e = i; while (e < l.length && staffCount(l[e]) === want[0] && !l[e].jn) e++;
      if (e === i) { i++; continue; }
      const mine = m === n && a >= i && b < e, from = mine ? i + (a - i) % size : i;
      if (mine || (e - i) % size === 0) for (let j = from; j + size <= e; j += size) out.push({ n: m, list: l.slice(j, j + size) });
      i = e;
    }
  }
  return out;
}
// What the picked system can be put together with: up to a full system like another one of the song, else just the next one.
// any: also when that makes more staves than any system has (all of the song's systems were found in parts).
function groupChoices(n: number, si: number, any = false): { a: number; b: number; n: number; below: boolean }[] {
  const l = pageSystems(piece.score, n), own = l[si]; if (!own) return [];
  const most = Math.max(...Object.values(piece.score!.systems || {}).flat().map(staffCount)), c = staffCount(own);
  if (!any && c > 1 && c >= most) return [];   // a full system already
  const out: { a: number; b: number; n: number; below: boolean }[] = [];
  for (const d of [1, -1]) {
    if (!l[si + d]) continue;
    let end = si + d;
    for (let i = si + d, sum = c; l[i] && sum < most; i += d) { sum += staffCount(l[i]); if (modelSystem(sum, l.slice(Math.min(si, i), Math.max(si, i) + 1))) { end = i; break; } }
    if (!any && most > 1 && c + staffCount(l[si + d]) > most) continue;
    const others = l.slice(Math.min(si + d, end), Math.max(si + d, end) + 1);
    out.push({ a: Math.min(si, end), b: Math.max(si, end), n: others.reduce((s, sy) => s + staffCount(sy), 0), below: d > 0 });
  }
  return out;
}
function groupMenu(btn: HTMLButtonElement, n: number, si: number, any = false) {
  const items: any[] = [];
  for (const c of groupChoices(n, si, any)) {
    const sys = piece.score!.systems![n].slice(c.a, c.b + 1), like = likeGroups(n, c.a, c.b);
    items.push([c.below ? txn('With the {n} staves below', c.n) : txn('With the {n} staves above', c.n), () => groupStaves([{ n, list: sys }])]);
    if (like.length > 1) items.push([c.below ? txn('With the {n} staves below, in all {m} places like this', c.n, { m: like.length }) : txn('With the {n} staves above, in all {m} places like this', c.n, { m: like.length }), () => groupStaves(like)]);
  }
  toolMenu(btn, items, tx('Staves that belong to one system but were found separately. They take their clefs and voices from the first system with as many staves.'));
}
// The staves as they stand, in one system.
function joinedAsIs(list: StaffSystem[], model: StaffSystem | undefined): StaffSystem {
  const sy: StaffSystem = structuredClone(list[0]), rest = structuredClone(list.slice(1));
  for (const x of rest) sy.staves.push(...x.staves);
  const ly = byY([...(sy.ly || []), ...rest.flatMap(x => x.ly || [])]); if (ly.length) sy.ly = ly;
  if (!sy.bars) { const o = rest.find(x => x.bars); if (o) for (const k of ['bars', 'nc', 'be', 'mt'] as const) if (o[k]) (sy as any)[k] = o[k]; }
  // Two staves that are a piano in the model become one here too.
  if (model && sy.staves.length > model.staves.length && !sy.staves.some(isPf)) model.staves.forEach((s, i) => { if (isPf(s)) mergeStaves(sy, i); });
  delete sy.ok; return sy;
}
async function groupStaves(groups: StaffGroup[]) {
  if (!$('#sheet').hidden) closeSheet();
  const sc = piece.score, picked = groups.flatMap(g => g.list), pages = [...new Set(groups.map(g => g.n))], made: { g: StaffGroup; sy: StaffSystem }[] = [];
  const model = modelSystem(groups[0].list.reduce((s, sy) => s + staffCount(sy), 0), picked);
  for (const n of pages) {
    const mine = groups.filter(g => g.n === n); let r: any = null;
    try { r = await systemsOf(n, detectTry.get(piece.id + ':' + n) || 0, [...handGroups(n), ...mine.map(g => sysEnds(g.list))]); } catch { /* no picture of the page: joined as they stand */ }
    for (const g of mine) {
      const [t, b] = sysEnds(g.list), count = g.list.reduce((s, sy) => s + staffCount(sy), 0);
      const found = g.list.some(sy => sy.gr) ? null : r?.systems.find((s: any[]) => s.length === count && Math.abs(s[0].t / r.H - t) < 0.012 && Math.abs(s.at(-1).b / r.H - b) < 0.012);
      let sy: StaffSystem;
      if (found) {
        const sys: any = found.slice(); if (model) sys.kinds = model.staves.map(s => [staffKind(s), s.p || '']);
        sy = systemLayout(sys, r.H, r.W);
        // What was set by hand on the words and bars of the parts stays.
        const parts = g.list.map(o => structuredClone(o)), first = (k: 'be' | 'nc' | 'mt') => parts.find(o => o[k]);
        for (const o of parts) keepLines(sy, o);
        if (first('be')) keepBarEdits(sy, first('be')); if (first('nc')) keepUncounted(sy, first('nc')!.bars, first('nc')!.nc!); if (first('mt')) keepBarMarks(sy, first('mt')!.bars, first('mt')!.mt);
      } else sy = joinedAsIs(g.list, model);
      if (model && model.staves.length === sy.staves.length) sy.staves.forEach((s, i) => {
        const o = model.staves[i]; s.c = staffKind(o); s.p = o.p; delete s.dv; delete s.vs; if (o.dv) s.dv = o.dv; if (o.vs) s.vs = [...o.vs]; if (!isPf(s)) s.q = 0;
      });
      sy.jn = 1; made.push({ g, sy });
    }
  }
  if (piece.score !== sc || made.some(({ g }) => g.list.some(sy => !sc!.systems?.[g.n]?.includes(sy)))) return;   // changed meanwhile
  editSystems((all: Systems) => {
    for (const { g, sy } of made) all[g.n] = [...all[g.n].filter(x => !g.list.includes(x)), sy];
    for (const n of pages) dropInStaff(all[n]);
    for (const { g, sy } of made) barEnds(sy, g.n);
    stSel = null;
  });
  toast(txn('{n} systems put together. Undo takes it back.', made.length), 4500);
}
