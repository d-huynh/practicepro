// Detection only guesses kinds and voices: fix one system, then give every system with as many staves the same.
function copyVoices(n: number, si: number) {
  const src = piece.score!.systems?.[n]?.[si]; if (!src) return;
  const kinds: any = src.staves.map(s => ({ c: staffKind(s), p: s.p, dv: s.dv, vs: s.vs && [...s.vs] })), sure = src.staves.map(s => s.q !== 1); let m = 0;
  editSystems((all: Systems) => { for (const sy of Object.values(all).flat()) if (sy !== src && sy.staves.length === kinds.length) { sy.staves.forEach((s, i: number) => { Object.assign(s, kinds[i]); if (!s.dv) delete s.dv; if (!s.vs) delete s.vs; else s.vs = [...s.vs]; if (sure[i]) clefSaid(s); }); m++; } });
  toast(txn('Kinds and voices copied to {n} systems.', m));
}
// Re-detect one system: what detection finds where it is replaces it (kinds and voices kept when the staff count
// matches). Looser settings are tried only when the strict ones find nothing there.
// Re-detecting keeps the kinds and voices a system had (set by hand, or copied), but only from a system laid out
// the same way: as many bands, piano bands in the same places. An old wrong detection (five staves read as five
// trebles) must not pass its labels on to the right one (S A T B + piano, also five bands).
function keepVoices(sy: StaffSystem, o: StaffSystem | undefined) {
  if (!o || o.staves.length !== sy.staves.length || sy.staves.some((s, i) => (s.c === 'pf') !== (staffKind(o.staves[i]) === 'pf'))) return false;
  if (o.staves.every((x: Staff) => !x.p && staffKind(x) === 'tr') && sy.staves.some(s => s.p)) return false;   // nothing set: the old guess for an odd count
  sy.staves.forEach((s, i) => { s.c = staffKind(o.staves[i]); s.p = o.staves[i].p; if (o.staves[i].dv) s.dv = o.staves[i].dv; if (o.staves[i].vs) s.vs = o.staves[i].vs; if (o.staves[i].q === 0) clefSaid(s); });
  return true;
}
// Detecting again also keeps what was set by hand on the lines of words (Dan 2026-12-25): who sings a line, its splits, verses,
// ends and staff go to the line found in the same place; a box drawn by hand stays when nothing was found there.
// stay: the staves are the same ones (only the lyrics are read again), so such a line keeps its staff too.
function keepLines(sy: StaffSystem, o: StaffSystem | undefined, stay = false) {
  if (!o) return;
  const same = o.staves.length === sy.staves.length, t = sysTop(sy), b = sysBot(sy), across = (x: WordLine, y: WordLine) => beside(x, y), put = (l: WordLine, k: LineOwner) => { const s = k === '' ? sy : sy.staves[k]; s.ly = [...(s.ly || []), l].sort((p, q) => p.y - q.y); };
  const found = lyAll(sy) as { l: WordLine; k: LineOwner }[], used = new Set<WordLine>();
  for (const { l, k } of lyAll(o) as { l: WordLine; k: LineOwner }[]) {
    if (!l.hand && l.ps == null && !l.sp && !l.v && !l.own && l.x0 == null && l.x1 == null && l.be !== 0) continue;
    const hit = found.filter(f => !used.has(f.l) && Math.abs(lyMid(f.l) - lyMid(l)) < Math.max(f.l.h, l.h) * 0.6 && across(f.l, l)).sort((p, q) => Math.abs(lyMid(p.l) - lyMid(l)) - Math.abs(lyMid(q.l) - lyMid(l)))[0], n = hit?.l || l;
    if (hit) {
      used.add(n); for (const f of ['ps', 'vs', 'sp', 'v', 'x0', 'x1', 'hand'] as const) if (l[f] != null) (n as any)[f] = structuredClone(l[f]); if (l.be === 0) n.be = 0;
      if (stay && (l as any).cut) (n as any).cut = structuredClone((l as any).cut);
      if ((l.own || stay) && same) { if (l.own) n.own = l.own; if (hit.k !== k) { const s = hit.k === '' ? sy : sy.staves[hit.k]; s.ly = s.ly!.filter(x => x !== n); if (!s.ly.length) delete s.ly; put(n, k); } }
    } else if (l.hand && lyMid(l) > t - l.h * 2 && lyMid(l) < b + l.h * 2) {
      const c: any = structuredClone(l); if (!stay) delete c.cut; const i = sy.staves.findIndex(s => lyMid(c) >= s.y && lyMid(c) <= s.y + s.h);
      if (!same) delete c.own;
      put(c, c.own || stay ? k : i < 0 ? '' : i);
    }
  }
}
// Words are almost never printed on the five lines of a staff (PDF-25, Dan 2026-12-26): a line found there is notes read as words,
// or belongs to a staff that was missed. What was set by hand stays. page: every system of the page.
function dropInStaff(page: StaffSystem[]) {
  const st = page.flatMap(sy => sy.staves.filter(linesOk)), by = (l: WordLine) => l.hand || l.ps != null || l.sp || l.v || l.own;
  const on = (l: WordLine) => { const x = l.w?.length ? (l.w[0][0] + l.w.at(-1)![1]) / 2 : l.sk?.[0] ?? 0.5, m = lyMid(l) + lyRise(l, x); return st.some(s => { const [a, b] = staffLines(s, x); return m > a && m < b && (staffKind(s) !== 'pf' || Math.min(m - a, b - m) < (b - a) * 0.3); }); };
  for (const sy of page) for (const o of [sy, ...sy.staves]) { if (!o.ly) continue; o.ly = o.ly.filter(l => by(l) || !on(l)); if (!o.ly.length) delete o.ly; }
}
async function redetectSystem(n: number, si: number) {
  const old = piece.score!.systems?.[n]?.[si]; if (!old) return;
  if (pageLocked(n)) return toast(tx('Page {n} is locked. Tap Page › Unlock first.', { n: n + 1 }));
  const btn = $('#stDetectBtn'); btn.disabled = true;
  try { await redetectIn(n, si, old); } finally { btn.disabled = false; }
}
async function redetectIn(n: number, si: number, old: StaffSystem | undefined) {
  const t = sysTop(old!), b = sysBot(old!), level = nextTry('sys', n, si);
  // Systems found mostly inside where this one is (bands of neighbours touch it, so a small overlap does not count).
  const here = (sy: StaffSystem) => Math.min(b, sysBot(sy)) - Math.max(t, sysTop(sy)) > 0.5 * Math.min(b - t, sysBot(sy) - sysTop(sy));
  let got = null, exact = false;
  try {
    for (let lv = 0; lv < DETECT_LEVELS.length && !got; lv++) {
      const r = await systemsOf(n, Math.max(lv, sysTry(n)), undefined, level); if (!r) break; exact = r.exact;
      const list = r.systems.map((sys: any) => systemLayout(sys, r.H, r.W)).filter(here);
      if (list.length) got = list;
    }
  } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); return; }
  if (!got) { toast(tx('No staves found here. Adjust this system by hand.'), 4000); return; }
  if (piece.score!.systems?.[n]?.[si] !== old) return;
  for (const sy of got) { keepGroups(sy, old); if (old!.ok) sy.ok = old!.ok; if (old!.jn) sy.jn = 1; keepVoices(sy, old); keepLines(sy, old); keepBarEdits(sy, old); keepUncounted(sy, old!.bars, old!.nc!); keepBarMarks(sy, old!.bars, old!.mt); }
  stSel = null;
  // The new systems replace the picked one and any other old system they now cover (a system that was split in two,
  // or a stray staff from an earlier detection), so no old staves are left lying under the new ones.
  const covered = (x: StaffSystem) => got.some((sy: StaffSystem) => Math.min(sysBot(x), sysBot(sy)) - Math.max(sysTop(x), sysTop(sy)) > 0.5 * (sysBot(x) - sysTop(x)));
  editSystems((all: any[]) => { const list = all[n] || [], i = list.indexOf(old); if (i >= 0) { list.splice(i, 1, ...got); all[n] = list.filter((x: any) => got.includes(x) || !covered(x)); dropInStaff(all[n]); for (const sy of got) barEnds(sy, n); } });
  const ni = pageSystems(piece.score, n).indexOf(got[0]);
  if (ni >= 0) { detectTry.set(tryKey('sys', n, ni), level); stSel = { n, si: ni, k: 0 }; renderStaves(); }
  toast((got.length === 1 ? tx('System detected again. Undo puts the old one back.') : txn('Found {n} systems here. Undo puts the old one back.', got.length)) + tryNote(level, exact), 4000);
}
// Add staves: a new system in the middle of the view, unless one is there already (then below the last one).
function addStaves() {
  const v = pageInView(); if (!v) return;
  const list = pageSystems(piece.score, v.n);
  let y = v.y;
  if (list.some(sy => y >= sysTop(sy) - 0.08 && y <= sysBot(sy) + 0.08)) y = list.length ? sysBot(list[list.length - 1]) + 0.1 : y;
  if (y > 0.92) return toast(tx('No room for more staves on this page. Move or remove one first.'));
  editSystems((all: any[]) => { (all[v.n] = all[v.n] || []).push({ ...defaultSystem(y), hand: 1 }); });
}

/* Staff detection (experimental): render the page in grey, find runs of five evenly spaced long horizontal lines
   (staves), group staves joined by a line at their left end (the system's barline or brace) into systems, and lay
   out each system's staves. Kinds and voices are guessed from the number of staves. */
async function pageGray(n: number) {
  let cv;
  const e = pdfPageOf(n);
  if (e) {
    const page = await e.doc.getPage(e.n), vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1600 / vp1.width });
    cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx!.fillStyle = '#fff'; cx!.fillRect(0, 0, cv.width, cv.height);
    await renderPage(page, cv, vp, cx).promise;
  } else {
    const img = scoreEl.querySelector(`.page[data-p="${n}"] img`); if (!img?.naturalWidth) return null;
    const sc = Math.min(1, 1600 / img.naturalWidth);
    cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx!.fillStyle = '#fff'; cx!.fillRect(0, 0, cv.width, cv.height); cx!.drawImage(img, 0, 0, cv.width, cv.height);
  }
  const w = cv.width, hh = cv.height, px = cv.getContext('2d')!.getImageData(0, 0, w, hh).data, gray = new Uint8Array(w * hh); freeCanvas(cv);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
  const g = { gray, w, h: hh }, turn = turnOf(piece.score, n); return turn ? turnedGray(g, turn) : g;
}
// Detection settings, strict to loose. "Try again" on a page steps through them: looser settings find faint,
// thin or slightly bent staff lines (scans), at the risk of taking other lines for staves. They only add systems.
const DETECT_LEVELS = [
  { ink: 150, row: 0.25, lo: 0.75, hi: 1.3, gap: 1 },
  { ink: 185, row: 0.16, lo: 0.65, hi: 1.45, gap: 2 },
  { ink: 215, row: 0.1, lo: 0.6, hi: 1.6, gap: 3 },
];
// How strict the search for barlines and words is, at each tap on Detect (Dan 2027-01-02): how much of a barline must be there, how much
// ink may stick to it (in staff spaces), how much of a line through all staves and the gaps between them, and how far across the page a line of words must reach (1 = as usual).
const LOOSE = [{ bar: 0.94, stuck: 0.3, whole: 0.88, words: 1 }, { bar: 0.88, stuck: 0.4, whole: 0.78, words: 0.8 }, { bar: 0.82, stuck: 0.5, whole: 0.66, words: 0.65 }];
// groups: [top line, bottom line] of systems whose staves were put together by hand (page fractions, see handGroups).
function findSystems(g: any, x0: number, x1: number, lv = DETECT_LEVELS[0], groups: number[][] = [], loose = LOOSE[0]) {
  const { w, h: H } = g, span = x1 - x0, dark = new Uint8Array(g.gray.length);
  for (let j = 0; j < dark.length; j++) dark[j] = g.gray[j] < lv.ink ? 1 : 0;
  const at = (x: number, y: number) => y >= 0 && y < H && dark[y * w + x];
  const lines: any[] = [];
  for (let y = 0; y < H; y++) {
    // count only ink in runs at least 1.5% of the width long: staff lines are long runs, while packed noteheads and
    // chords between two lines are short ones that would otherwise blur neighbouring lines into one
    let c = 0, run = 0; const R = Math.max(8, Math.round(span * 0.015));
    for (let x = x0; x <= x1; x++) { if (x < x1 && dark[y * w + x]) run++; else { if (run >= R) c += run; run = 0; } }
    if (c > span * lv.row) { const l = lines[lines.length - 1]; if (l && l.e >= y - lv.gap) { l.e = y; l.n = Math.max(l.n, c); } else lines.push({ a: y, e: y, n: c }); }
  }
  // A wavy or tilted line on a scan can dip below the count for a row or two and come back: one line, not two.
  const thick = Math.max(6, Math.round(w * 0.0045));
  for (let i = lines.length - 1; i > 0; i--) if (lines[i].a - lines[i - 1].e <= 3 && lines[i].e - lines[i - 1].a < thick) { lines[i - 1].e = lines[i].e; lines[i - 1].n = Math.max(lines[i - 1].n, lines[i].n); lines.splice(i, 1); }
  lines.forEach(l => { l.c = (l.a + l.e) / 2; });
  const staves: any[] = [];
  // Five lines from i: the next four in a row, or else, skipping a stray row between two lines (a run of notes
  // or a beam that passed the count), lines at even steps from i.
  const fiveAt = (i: number) => {
    const L5 = [0, 1, 2, 3, 4].map(k => lines[i + k]), d = [1, 2, 3, 4].map(k => L5[k].c - L5[k - 1].c), md = [...d].sort((a, b) => a - b)[2];
    if (md >= 3 && md < H * 0.03 && d.every(v => v > md * lv.lo && v < md * lv.hi)) return { L5, md, next: i + 5 };
    for (let k = 1; k <= 3 && i + k < lines.length; k++) {
      const step = lines[i + k].c - lines[i].c; if (step < 6 || step >= H * 0.03) continue;
      const pick = [lines[i]]; let j = i + 1;
      while (pick.length < 5 && j < lines.length) {
        const want = pick[pick.length - 1].c + step, c = lines[j].c;
        if (Math.abs(c - want) <= step * 0.2) pick.push(lines[j]);
        else if (c > want + step * 0.2) break;
        j++;
      }
      if (pick.length === 5 && j - i <= 7) return { L5: pick, md: step, next: j };
    }
    return null;
  };
  for (let i = 0; i + 4 < lines.length;) {
    const f = fiveAt(i);
    // The ledger lines of many low or high notes in a row can look like a sixth line above the staff. When one more
    // line follows at the same step and the first is much shorter than the others, the staff starts one line later.
    if (f && f.next < lines.length) {
      const l = lines[f.next], long = Math.max(...f.L5.map(o => o.n));
      if (Math.abs(l.c - f.L5[4].c - f.md) <= f.md * 0.2 && f.L5[0].n < long * 0.6 && l.n > long * 0.8) { i++; continue; }
    }
    if (f) {
      const { L5, md } = f;
      const st: any = { t: L5[0].a, b: L5[4].e, sp: md, rows: L5.map(l => Math.round(l.c)) };
      // left end: the first column where at least four of the five lines are dark
      // (and still at x + 3 and x + 6, so specks and dotted scan edges left of the staff don't count)
      const on = (x: number) => st.rows.filter((r: any) => at(x, r) || at(x, r - 1) || at(x, r + 1)).length >= 4;
      st.lx = x0; for (let x = x0; x < x1 - 6; x++) if (on(x) && on(x + 3) && on(x + 6)) { st.lx = x; break; }
      // cx: where the music starts after the clef, key and time signature (for "Point at each system start"): the
      // first column with ink between the lines (not the lines themselves) after a gap of at least one staff space.
      { const lineRow = new Uint8Array(st.b - st.t + 1); for (const l of L5) for (let y = l.a - 1; y <= l.e + 1; y++) if (y >= st.t && y <= st.b) lineRow[y - st.t] = 1;
        const inkAt = (x: number) => { let c = 0; for (let y = st.t; y <= st.b; y++) if (!lineRow[y - st.t] && dark[y * w + x]) c++; return c >= 2; };
        const from = Math.round(st.lx + md * 2.5), to = Math.min(x1 - 1, Math.round(st.lx + md * 18)), gap = Math.round(md * 0.7);
        st.cx = Math.min(x1 - 1, Math.round(st.lx + md * 4));
        for (let x = from, run = 0; x < to; x++) { if (!inkAt(x)) { run++; continue; } if (run >= gap) { st.cx = Math.max(x - run, x - Math.round(md * 0.8)); break; } run = 0; } }
      // barlines: thin columns dark over the whole height of the staff
      st.bars = []; for (let x = x0; x < x1; x++) {
        let c = 0; for (let y = st.t; y <= st.b; y++) c += dark[y * w + x];
        if (c >= (st.b - st.t + 1) * 0.95) { const l = st.bars[st.bars.length - 1]; if (l && l.e >= x - 1) l.e = x; else st.bars.push({ a: x, e: x }); }
      }
      st.bars = st.bars.filter((b: any) => b.e - b.a <= md * 0.8).map((b: any) => (b.a + b.e) / 2);
      staves.push(st); i = f.next;
    } else i++;
  }
  // Join staves into systems when a vertical line runs from one to the next: the system line at their left end,
  // or a barline drawn through both. (Barlines at the same places are no sign: pages often line up their bars.)
  // (On a page that was straightened, upright lines still lean by the tilt: see straighten.)
  const run = (A: any, B: any, x: number) => { let c = 0, n = 0; for (let y = A.b; y <= B.t; y++, n++) { const q = Math.round(x - (y - (A.b + B.t) / 2) * (g.tilt || 0)); if (at(q, y) || (q > 0 && at(q - 1, y)) || (q < w - 1 && at(q + 1, y))) c++; } return n ? c / n : 0; };
  const through = (A: any, B: any, x: number) => run(A, B, x) > 0.92;
  const joined = (A: any, B: any) => leftJoin(A, B) || A.bars.some((x: number) => B.bars.some((y: number) => Math.abs(x - y) <= 2) && through(A, B, Math.round(x)));
  const leftJoin = (A: any, B: any) => {
    if (Math.abs(A.lx - B.lx) > w * 0.03) return false;
    // the line can sit a little right of where the staff lines start (a bracket or brace drawn left of it)
    for (let x = Math.max(0, Math.min(A.lx, B.lx) - 6); x <= Math.min(w - 1, Math.max(A.lx, B.lx) + Math.max(8, Math.round(2 * Math.max(A.sp, B.sp)))); x++) {
      if (run(A, B, x) > 0.88) return true;
    }
    return false;
  };
  const systems: any[] = [];
  staves.forEach((st, i) => { if (i && (grouped(staves[i - 1], st, groups, H) || joined(staves[i - 1], st))) systems[systems.length - 1].push(st); else systems.push([st]); });
  // Where a staff's left end was missed, or lines of the facing page show at the edge of a scan, the system's other
  // staves tell where it starts.
  for (const sys of systems) { const lx = sys.map((st: any) => st.lx).sort((a: number, b: number) => a - b)[sys.length >> 1]; for (const st of sys) st.clef = clefOf(st, dark, w, H) || (Math.abs(st.lx - lx) > st.sp ? clefOf({ ...st, lx }, dark, w, H) : ''); }
  lyricCuts(systems, dark, w, H, x0, x1, loose.words);
  for (const sys of systems) sys[0].edges = findBars(sys, dark, w, H, x0, x1, g.tilt || 0, loose);
  return systems;
}
/* The clef at the start of a staff, told by its size and place in staff spaces: 'tr', 'ba', 'c' (alto, tenor), or '' when
   none can be made out (cut off, smudged): then the kind of the staff is only a guess (Staff.q). The staff lines are taken
   out first; what is left is looked at piece by piece. */
function clefOf(st: any, dark: Uint8Array, w: number, H: number): string {
  const sp = (st.b - st.t) / 4, xa = Math.max(0, Math.round(st.lx - sp * 0.5)), xb = Math.min(w, Math.round(st.lx + sp * 7)), ya = Math.max(0, Math.round(st.t - sp * 2.5)), yb = Math.min(H, Math.round(st.b + sp * 2.5));
  const W = xb - xa, h = yb - ya, m = new Uint8Array(W * h), thin = Math.max(3, Math.round(sp * 0.38));
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) m[y * W + x] = dark[(y + ya) * w + x + xa];
  // Bent lines stand a little higher or lower here than in the middle of the page.
  let off = 0, most = 0;
  for (let d = 0; d <= sp * 0.7; d++) for (const e of d ? [-d, d] : [0]) { let c = 0; for (const r of st.rows) { const y = r + e - ya; if (y >= 0 && y < h) for (let x = 0; x < W; x++) c += m[y * W + x]; } if (c > most * 1.05) { most = c; off = e; } }
  for (let x = 0; x < W; x++) for (const q of st.rows) for (let y = Math.max(0, q + off - ya - 3); y <= Math.min(h - 1, q + off - ya + 3); y++) {
    if (!m[y * W + x]) continue;
    let a = y, b = y; while (a > 0 && m[(a - 1) * W + x]) a--; while (b < h - 1 && m[(b + 1) * W + x]) b++;
    if (b - a + 1 <= thin) for (let q = a; q <= b; q++) m[q * W + x] = 0;
  }
  // Pieces of ink (cuts of up to two rows are bridged): left, width, top (from the staff's top line), height, ink.
  const parts: { l: number; w: number; t: number; h: number; n: number }[] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue;
    let l = W, r = 0, t = h, b = 0, n = 0; const todo = [i]; m[i] = 0;
    while (todo.length) {
      const q = todo.pop()!, x = q % W, y = (q - x) / W; n++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
      for (let Y = Math.max(0, y - 2); Y <= Math.min(h - 1, y + 2); Y++) for (let X = Math.max(0, x - 1); X <= Math.min(W - 1, x + 1); X++) if (m[Y * W + X]) { m[Y * W + X] = 0; todo.push(Y * W + X); }
    }
    if (n > sp * sp * 0.12) parts.push({ l: (l + xa - st.lx) / sp, w: (r - l + 1) / sp, t: (t + ya - off - st.t) / sp, h: (b - t + 1) / sp, n: n / sp / sp });
  }
  const within = (v: number, a: number, b: number) => v >= a && v <= b, first = parts.filter(p => p.l < 2.5);
  if (first.some(p => p.l > 0.3 && within(p.w, 1.8, 3.4) && p.h > 5.6 && p.t < -0.7 && p.n > 3.8)) return 'tr';
  // A bass clef falls apart where the staff lines were: its head, and the bow with its tail.
  if (first.some(p => within(p.w, 1.4, 2.8) && within(p.t, -0.5, 0.8) && within(p.h, 2.3, 3.5) && p.n > 1.4)) return 'ba';
  if (first.some(p => within(p.w, 0.6, 1.3) && within(p.t, -0.4, 0.9) && within(p.h, 0.8, 1.8) && parts.some(q => within(q.l - p.l, 0.4, 1.7) && within(q.w, 0.6, 1.5) && within(q.t, -0.5, 0.6) && within(q.h, 2.3, 3.5)))) return 'ba';
  if (first.some(p => within(p.w, 1.4, 3.2) && within(p.h, 3.5, 4.8) && p.n > 3)) return 'c';
  return '';
}
/* Barlines of one system: the page x (pixels, at the middle of the system's height) where each bar begins and ends:
   [start, end of bar 1, end of bar 2, …]. Choir scores mostly stop their barlines at each staff (the words are in
   between), so a barline is a thin upright line from a staff's top line to its bottom line, at the same x on the
   system's staves, or one that runs on through the gap to the next staff. A note's stem is told apart by the
   notehead, flag or beam stuck to it, or by sticking out of the staff without reaching the next one.
   Lines close together (double bar, repeat sign, final bar) count once; the line the system begins with is no bar end. */
function findBars(sys: any, dark: any, w: number, H: number, x0: number, x1: number, tilt: any, loose = LOOSE[0]) {
  const n = sys.length, F = sys[0], L = sys[n - 1], my = (F.t + L.b) / 2, sp = sys.reduce((s: any, A: any) => s + A.sp, 0) / n;
  // The page was straightened by moving columns up or down, so on a tilted scan upright lines still lean: X(x, y) is
  // where the line through x (at the system's middle) is at row y.
  const X = (x: number, y: number) => Math.round(x - (y - my) * tilt);
  const ink = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < H && dark[y * w + x];
  const near = (x: number, y: number) => ink(x, y) || ink(x - 1, y) || ink(x + 1, y);
  // How much of the way from row a to row b is inked along x.
  const cover = (x: number, a: number, b: number) => { let c = 0, m = 0; for (let y = a; y <= b; y++, m++) if (near(X(x, y), y)) c++; return m ? c / m : 1; };
  const marks: any[] = [];
  sys.forEach((A: any, k: number) => {
    const up = sys[k - 1], down = sys[k + 1], runs = [], half = Math.max(1, Math.round((A.b - A.t) / 4 * 0.2));
    for (let x = x0; x < x1; x++) if (cover(x, A.t, A.b) >= loose.bar) { const r = runs[runs.length - 1]; if (r && r.e >= x - 1) r.e = x; else runs.push({ a: x, e: x }); }
    for (const r of runs) {
      if (r.e - r.a > sp * 1.1) continue;   // a block of ink (beams, a clef), no line
      const x = Math.round((r.a + r.e) / 2);
      // Stuck to it, between the staff lines: a notehead, flag, accidental or beam.
      let stuck = 0;
      for (const [d, from] of [[-1, r.a], [1, r.e]]) {
        let c = 0;
        for (let y = A.t; y <= A.b; y++) {
          if (A.rows.some((q: any) => Math.abs(q - y) <= half)) continue;
          let on = 0; const m = Math.max(3, Math.round(sp * 0.45)); for (let i = 1; i <= m; i++) on += ink(X(from, y) + d * i, y);
          if (on >= m * 0.85) c++;
        }
        stuck = Math.max(stuck, c);
        // Digits of a time signature (4 over 4) make an upright line too, with ink beside it in most rows that is no
        // second line (as a double bar's is). Stricter near the start of the staff, where the time signature is.
        let busy = 0, rows = 0, second = false; const near1 = Math.round(sp * 0.9);
        for (let y = A.t; y <= A.b; y++) {
          if (A.rows.some((q: any) => Math.abs(q - y) <= half)) continue;
          rows++; for (let i = 3; i <= near1; i++) if (ink(X(from, y) + d * i, y)) { busy++; break; }
        }
        if (busy > rows * (x < A.lx + sp * 16 ? 0.25 : 0.5)) { for (let i = 3; i <= near1 + 2 && !second; i++) second = cover(from + d * i, A.t, A.b) >= 0.94; if (!second) stuck = Infinity; }
      }
      // Sticking out: past the top or bottom line without running all the way to the next staff.
      const thru = down ? cover(x, A.b, down.t) > 0.94 : false, thruUp = up ? cover(x, up.b, A.t) > 0.94 : false, out = Math.max(3, Math.round(sp * 0.7));
      const over = (!thruUp && cover(x, A.t - out, A.t) > 0.8) || (!thru && cover(x, A.b, A.b + out) > 0.8);
      marks.push({ x, a: r.a, e: r.e, k, thru, clean: stuck <= sp * loose.stuck && !over });
    }
  });
  // The same x on several staves is one line.
  marks.sort((p, q) => p.x - q.x);
  const groups = [];
  for (const m of marks) { const g = groups[groups.length - 1]; if (g && m.x - g.x <= Math.max(3, sp * 0.45)) { g.m.push(m); g.x = g.m.reduce((s, o) => s + o.x, 0) / g.m.length; } else groups.push({ x: m.x, m: [m] }); }
  const bars = groups.filter(g => {
    const on = new Set(g.m.map(m => m.k)), clean = new Set(g.m.filter(m => m.clean).map(m => m.k));
    if (n > 1 && g.m.some(m => m.thru && on.has(m.k + 1)) && clean.size) return true;
    return loose === LOOSE[0] ? on.size >= Math.ceil(n * 0.75) && clean.size >= Math.ceil(n / 2) : on.size === n && clean.size === n;
  });
  // A faint line with holes that runs from the first staff to the last, also between the staves: no stem does that.
  if (n > 1) for (let x = x0, a = -1; x <= x1; x++) {
    const on = x < x1 && cover(x, F.t, L.b) >= loose.whole && sys.every((A: any, k: number) => cover(x, A.t, A.b) >= loose.whole - 0.05 && (!k || cover(x, sys[k - 1].b, A.t) >= loose.whole - 0.05));
    if (on && a < 0) a = x; if (on || a < 0) continue;
    const m = (a + x - 1) / 2; if (x - a <= sp * 0.8 && !bars.some(g => Math.abs(g.x - m) <= sp)) bars.push({ x: m, m: [] }); a = -1;
  }
  bars.sort((p, q) => p.x - q.x);
  // Where the staff lines begin and end.
  const mid = (l: number[]) => l.sort((p, q) => p - q)[l.length >> 1];
  const lines5 = (A: any, x: any) => A.rows.filter((r: any) => ink(x, r) || ink(x, r - 1) || ink(x, r + 1)).length;
  const end = (A: any) => { let z = A.lx; for (let x = A.lx; x < x1 && x - z < sp * 3; x++) if (lines5(A, x) >= 4) z = x; return z; };   // specks past the staff's end don't count
  const begin = (A: any) => { let z = A.lx; for (let x = A.lx; x >= x0 && z - x < sp * 1.5; x--) if (lines5(A, x) >= 3) z = x; return A.lx - z > sp * 3 ? z : A.lx; };   // faint line ends
  const left = mid(sys.map(begin)), right = mid(sys.map(end));
  return barEdges(bars.map(g => g.x), left, right, sp, Math.min(...sys.map((A: any) => A.cx)));
}
// Barlines (their x, left to right) as the edges of the bars: [start, end of bar 1, …]. left, right = where the staves
// begin and end, sp = a staff space, cx = where the music starts after the clef, key and time signature.
function barEdges(xs: number[], left: number, right: number, sp: number, cx: number) {
  // Lines close together are one: a double bar, a repeat sign, the final bar.
  const merged: { a: number; b: number }[] = [];
  for (const x of xs) {
    if (x > right + sp * 1.2) continue;   // past the staff's end: the edge of the next page on a scan
    const p = merged[merged.length - 1];
    if (p && x - p.b <= sp * 1.6) p.b = x; else merged.push({ a: x, b: x });
  }
  // No bar ends at the system's own first line, nor in the clef, key and time signature (a repeat sign may follow them).
  const list = merged.filter(g => g.a > left + sp * 4 && g.a > cx + sp * 1.2).map(g => (g.a + g.b) / 2);
  // The last bar ends at the line at the end of the staff. Without a line there (a new key or time signature after
  // the last barline, or a page cut off) the staff's end closes it, if there is room for a bar.
  const z = list[list.length - 1];
  if (z != null && right - z < sp * 2) list[list.length - 1] = Math.max(z, Math.min(z, right));
  else if (z == null || right - z > sp * 7) list.push(right);
  return [left, ...list];
}
// The row that leaves the least ink on the wrong side: hA, hB = ink per row of the upper and the lower staff. Returns the
// widest stretch of rows that do so equally well.
function bestCut(hA: Float64Array, hB: Float64Array) {
  const n = hA.length;
  // cost(c): ink of the upper staff at rows >= c plus ink of the lower staff at rows < c
  let below = hA.reduce((s, v) => s + v, 0), above = 0, best = Infinity, run = [0, 0], cur = -1;
  for (let c = 0; c <= n; c++) {
    if (c) { below -= hA[c - 1]; above += hB[c - 1]; }
    const v = below + above;
    if (v < best) { best = v; run = [c, c]; cur = c; }
    else if (v === best) { if (cur < 0) cur = c; if (c - cur > run[1] - run[0]) run = [cur, c]; }
    else cur = -1;
  }
  return run;
}
// Where to split between two staves (of one system, or the last staff of a system and the next system's first).
// The ink in the gap is cut into connected pieces. A piece touching a staff belongs to it (notes, stems, ledger
// lines, the clef, which reaches above the top line); a thin piece touching both is a barline or the system line
// and belongs to neither. Loose pieces are grouped into rows at blank rows: a row running across the width like a
// line of text is lyrics and goes with the staff above (choir scores put words under their staff); anything else
// goes to the nearer staff. The split is the row that leaves the least ink on the wrong side, in the middle of the
// widest such stretch, so a band never takes the next staff's clef or the notes above it.
// Returns cut (row to split at), endA (lowest ink of the upper staff), startB (highest ink of the lower staff).
// words: the lowest row of the upper staff's words, when they were found: loose pieces below them (8va and its dashes, "cresc.")
// stand above the lower staff and are its own (PDF-8).
function gapCut(dark: any, w: number, x0: number, x1: number, A: any, B: any, words?: number) {
  const a = A.b + 1, n = B.t - a, span = x1 - x0, sp = (A.sp + B.sp) / 2;
  if (n < 2) return { cut: (A.b + B.t) / 2, endA: A.b, startB: B.t };
  const lab = new Int32Array(n * span), comps: any = [0], stack = [];
  const ink = (x: number, y: number) => dark[(a + y) * w + x0 + x];
  for (let y = 0; y < n; y++) for (let x = 0; x < span; x++) {
    const i = y * span + x; if (lab[i] || !ink(x, y)) continue;
    const c: any = { t: y, b: y, l: x, r: x, sy: 0, px: 0 }, id = comps.push(c) - 1;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const j: number = stack.pop()!, yy: number = (j / span) | 0, xx = j - yy * span;
      c.px++; c.sy += yy; if (yy < c.t) c.t = yy; if (yy > c.b) c.b = yy; if (xx < c.l) c.l = xx; if (xx > c.r) c.r = xx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny: number = yy + dy, nx = xx + dx; if (ny < 0 || ny >= n || nx < 0 || nx >= span) continue;
        const k: number = ny * span + nx; if (!lab[k] && ink(nx, ny)) { lab[k] = id; stack.push(k); }
      }
    }
  }
  // owner: 1 upper staff, 2 lower staff, 0 neither, -1 loose (decided by rows below)
  const reach = Math.max(2, sp * 0.6);
  for (let id = 1; id < comps.length; id++) {
    const c: any = comps[id], nearA = c.t <= reach, nearB = c.b >= n - 1 - reach;
    c.o = nearA && nearB ? (c.r - c.l <= sp * 1.5 ? 0 : (c.sy / c.px < n / 2 ? 1 : 2)) : nearA ? 1 : nearB ? 2 : words != null && a + c.t > words ? 2 : -1;
  }
  const BINS = 48, bw = span / BINS, hA = new Float64Array(n), hB = new Float64Array(n), loose = new Float64Array(n), bins = new Uint8Array(n * BINS);
  for (let y = 0; y < n; y++) for (let x = 0; x < span; x++) {
    const id = lab[y * span + x]; if (!id) continue;
    const o = comps[id].o;
    if (o === 1) hA[y]++; else if (o === 2) hB[y]++; else if (o === -1) { loose[y]++; bins[y * BINS + Math.min(BINS - 1, (x / bw) | 0)] = 1; }
  }
  for (let y = 0; y < n;) {   // lines of words sit close together: only a blank row splits
    if (!loose[y]) { y++; continue; }
    let e = y; while (e + 1 < n && loose[e + 1]) e++;
    const on = new Uint8Array(BINS); for (let k = y; k <= e; k++) for (let q = 0; q < BINS; q++) if (bins[k * BINS + q]) on[q] = 1;
    const text = on.reduce((s, v) => s + v, 0) / BINS > 0.3 && e - y <= sp * 3, up = text || y < n - 1 - e, h = up ? hA : hB;
    for (let k = y; k <= e; k++) h[k] += loose[k];
    y = e + 1;
  }
  const run = bestCut(hA, hB);
  let endA = -1, startB = n; for (let y = 0; y < n; y++) { if (hA[y]) endA = y; if (hB[y] && startB === n) startB = y; }
  return { cut: a + (run[0] + run[1]) / 2, endA: a + endA, startB: a + startB };
}
// Split points for a page: st.cut between staves of a system; between systems the last staff gets st.down (split)
// and st.low (bottom of its own ink), the next system's first staff st.up and st.high (top of its own ink).
// The page's last staff: st.low = bottom of its words below.
function lyricCuts(systems: any, dark: any, w: number, H: number, x0: number, x1: number, reach = 1) {
  const span = x1 - x0, BINS = 48, bw = span / BINS;
  const blocks: any = (a: number, e: any, sp: number) => {   // ink blocks in rows a..e; blank runs shorter than a quarter of a space don't split
    const out: any = [], quiet = Math.max(2, span * 0.002), join = Math.max(1, Math.round(sp / 4));
    // Lines running down through the whole gap (the system's barline or bracket, barlines between choir staves)
    // don't count as ink, or the gap would never be blank between its lines of words.
    const thru: any = new Uint8Array(x1 - x0), n = e - a + 1;
    if (n > 0) for (let x = x0; x < x1; x++) { let c = 0; for (let y = a; y <= e; y++) c += dark[y * w + x]; thru[x - x0] = c > n * 0.6; }
    const ink = (y: number) => { let c = 0; for (let x = x0; x < x1; x++) if (!thru[x - x0]) c += dark[y * w + x]; return c; };
    for (let y = a; y <= e; y++) {
      if (ink(y) <= quiet) continue;
      const l = out[out.length - 1]; if (l && y - l.e <= join) l.e = y; else out.push({ a: y, e: y });
    }
    for (const b of out) {   // text line: ink spread over many columns of the width
      const bins = new Uint8Array(BINS);
      for (let y = b.a; y <= b.e; y++) for (let x = x0; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1;
      b.text = bins.reduce((s, v) => s + v, 0) / BINS > 0.3 && b.e - b.a <= sp * 3;
    }
    return out;
  };
  // Lines of words in rows a..e: rows whose ink spreads over at least half the width (the letters' middle part;
  // notes, stems, beams and hairpins cover far less), joined into runs and grown by the parts of the letters that
  // reach up and down. Returns [{ a, e }] top to bottom (rows of the page as read).
  const textLines = (a: number, e: number, sp: number, lx: number, staffBelow: boolean, near?: any, nearCov = 0.3) => {
    const n = e - a + 1; if (n < 3) return [];
    const thru: any = new Uint8Array(x1 - x0);
    for (let x = x0; x < x1; x++) { let c = 0; for (let y = a; y <= e; y++) c += dark[y * w + x]; thru[x - x0] = c > n * 0.6; }
    const cov = new Float32Array(n);
    for (let y = a; y <= e; y++) { const bins = new Uint8Array(BINS); for (let x = x0; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1; cov[y - a] = bins.reduce((s, v) => s + v, 0) / BINS; }
    const runsAt = (lim: number) => {
      const runs = [];
      for (let i = 0; i < n; i++) {
        if (cov[i] < lim) continue;
        const l = runs[runs.length - 1]; if (l && i - l.e <= 2) l.e = i; else runs.push({ a: i, e: i });
      }
      return runs;
    };
    // near: where the other staves of the system have their words (rows below the staff). A line of words only partly
    // across (a phrase ends early, or starts after rests) is looked for there only: rows with ink over nearCov of the
    // width, as tall as letters, starting within a space of the others' line.
    nearCov *= reach; let runs = runsAt(0.5 * reach), minCore = sp * 0.4;
    if (near == null) {
      // Verses one under the other that reach less far across (short words, rests, an echo): two or more rows of one height at
      // even distances, over nearCov of the width, each with almost nothing just above and below it. Notes don't repeat like that.
      const rows: any[] = [];
      for (const q of runsAt(nearCov)) {
        let m = 0; for (let i = q.a; i <= q.e; i++) m = Math.max(m, cov[i]);
        let t = q.a, b = q.e; while (cov[t] < m * 0.6) t++; while (cov[b] < m * 0.6) b--;
        const hh = b - t + 1, low = (from: number, to: number) => { let v = 1; for (let i = Math.max(0, from); i <= Math.min(n - 1, to); i++) v = Math.min(v, cov[i]); return v; };
        if (hh >= sp * 0.6 && hh <= sp * 2 && t >= sp * 0.7 && low(t - hh, t - 1) < m * 0.5 && low(b + 1, b + hh) < m * 0.5) rows.push({ a: t, e: b });
      }
      const next = (p: any, q: any) => { const d = q.a - p.a, u = p.e - p.a + 1, v = q.e - q.a + 1; return d >= sp * 1.4 && d <= sp * 3.5 && Math.max(u, v) <= Math.min(u, v) * 1.4 ? d : 0; };
      const verses = rows.filter((q, i) => (i && next(rows[i - 1], q)) || (rows[i + 1] && next(q, rows[i + 1])));
      for (const q of verses) if (!runs.some(o => o.a <= q.e && o.e >= q.a && o.e - o.a + 1 >= minCore)) runs = [...runs.filter(o => o.a > q.e || o.e < q.a), q];
      runs.sort((p, q) => p.a - q.a);
    } else {
      runs = runsAt(nearCov).filter(r => near === 'any' || Math.abs(r.a - near!) <= sp); minCore = sp * 0.6;
      if (near === 'any') near = -1e9;   // no lone-word search without a place to look
      // Still nothing: a lone word or two ("Yes!") there, ink with blank rows above and below, as tall as letters.
      if (!runs.some(r => r.e - r.a + 1 >= minCore && r.e - r.a + 1 <= sp * 2.5)) {
        for (let i = 0; i < n; i++) {
          const inked = (k: number) => cov[k] > 1.5 / BINS;   // a speck in one column (scan dust) is still a blank row
          if (!inked(i) || (i && inked(i - 1))) continue;
          let j = i; while (j + 1 < n && inked(j + 1)) j++;
          const hh = j - i + 1;
          if (Math.abs(i - near) <= sp && i >= sp * 0.7 && hh >= sp * 0.6 && hh <= sp * 2.5 && n - 1 - j >= sp * 0.6) { runs = [{ a: i, e: j }]; minCore = 1; break; }
        }
      }
    }
    const out: any[] = [];
    for (const r of runs) {
      const core = r.e - r.a + 1; if (core < minCore || core > sp * 2.5 || r.a < sp * 0.7) continue;   // too near the staff: notes hanging below it
      if (staffBelow && n - 1 - r.e < sp * 0.6) continue;   // sitting on the next staff: its notes above the top line (chords)
      let t = r.a, b = r.e;
      while (t > 0 && r.a - t < core * 0.8 && cov[t - 1] >= 0.12 && !(out.length && t - 1 <= out[out.length - 1].e - a)) t--;
      while (b < n - 1 && b - r.e < core * 0.7 && cov[b + 1] >= 0.12) b++;
      let cv = 0; for (let i = r.a; i <= r.e; i++) cv = Math.max(cv, cov[i]);
      out.push({ a: a + t, e: a + b, cv });
    }
    // Sparse lines (long notes: a few words spread out, "Sta - la so - bi"): a strip of ink with blank rows above
    // and below, clear of both staves, as tall as text, made of at least three separate pieces across the width.
    // Notes hanging off a staff join it through their stems, so they never stand free like this. Columns left of
    // where the music starts (names, brackets, the next staff's clef reaching up) don't count.
    const xs = Math.min(x1 - 1, Math.max(x0, Math.round((lx ?? x0) + sp * 4)));
    const quiet = Math.max(2, (x1 - x0) * 0.002), inkRow = (y: number) => { let c = 0; for (let x = xs; x < x1; x++) if (!thru[x - x0]) c += dark[y * w + x]; return c; };
    const strips = [];
    for (let y = a; y <= e; y++) { if (inkRow(y) <= quiet) continue; const l = strips[strips.length - 1]; if (l && y - l.e <= 1) l.e = y; else strips.push({ a: y, e: y }); }
    for (const st of strips) {
      const hh = st.e - st.a + 1;
      if (hh < sp * 0.6 || hh > sp * 2.5 || st.a - a < sp * 0.7 || e - st.e < sp * 0.3) continue;
      if (out.some(o => o.a <= st.e && o.e >= st.a)) continue;
      const bins = new Uint8Array(BINS);
      for (let y = st.a; y <= st.e; y++) for (let x = xs; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1;
      let on = 0, pieces = 0; for (let q = 0; q < BINS; q++) if (bins[q]) { on++; if (!q || !bins[q - 1]) pieces++; }
      if (on / BINS >= 0.12 && pieces >= 3) { let cv = 0; for (let y = st.a; y <= st.e; y++) cv = Math.max(cv, cov[y - a]); out.push({ a: st.a, e: st.e, cv }); }
    }
    out.sort((p, q) => p.a - q.a);
    // A little room around each line (letters without ascenders or descenders sit tight), short of its neighbours.
    const pad = Math.max(1, Math.round(sp * 0.25));
    out.forEach((l, i) => { l.a = Math.max(a, i ? Math.max(out[i - 1].e + 1, l.a - pad) : l.a - pad); l.e = Math.min(e, out[i + 1] ? Math.min(out[i + 1].a - 1, l.e + pad) : l.e + pad); });
    for (let i = 1; i < out.length; i++) if (out[i].a <= out[i - 1].e) out[i].a = out[i - 1].e + 1;   // touching lines
    // Where the words (syllables) of each line are across the page: ink pieces split at gaps wider than a third of
    // half a staff space; thin flat pieces (hyphens, extender lines) and anything left of the music are left out.
    // w = [[left, right], …] in pixels.
    for (const l of out) {
      const lh = l.e - l.a + 1, gapPx = Math.max(3, Math.round(sp * 0.4)), col = new Uint16Array(x1 - x0);
      const ya = l.a + Math.round(lh * 0.3), ye = l.e - Math.round(lh * 0.3);   // the letters' middle: tails and accents don't bridge words
      for (let x = xs; x < x1; x++) if (!thru[x - x0]) { let c = 0; for (let y = ya; y <= ye; y++) c += dark[y * w + x]; col[x - x0] = c; }
      const ws = []; let cur = null;
      for (let i = 0; i < col.length; i++) { if (!col[i]) continue; if (cur && i - cur[1] <= gapPx) cur[1] = i; else { cur = [i, i]; ws.push(cur); } }
      l.w = ws.filter(([p, q]) => {
        let top = l.e, bot = l.a;
        for (let y = l.a; y <= l.e; y++) for (let x = x0 + p; x <= x0 + q; x++) if (dark[y * w + x]) { if (y < top) top = y; if (y > bot) bot = y; break; }
        return bot - top + 1 > lh * 0.3;
      }).map(([p, q]) => [x0 + p, x0 + q]);
      if (!l.w.length) continue;
      // Lines of held notes beside the words (heldLines): level, thin, at the foot of the letters, nothing just above them.
      const held: VLine[] = [], min = Math.round(sp * 1.2), up = Math.round(sp * 0.35), on = (x: number, y: number) => dark[y * w + x] || dark[(y - 1) * w + x] || dark[(y + 1) * w + x];
      for (let y = l.a + Math.round(lh * 0.45); y <= Math.min(e, l.e + Math.round(sp * 0.3)); y++) for (const [from, to] of [[xs, l.w[0][0]], [l.w[l.w.length - 1][1] + 1, x1]]) {
        for (let x = from, s = -1, miss = 0; x <= to; x++) {
          if (x < to && on(x, y)) { if (s < 0) s = x; miss = 0; continue; }
          if (s < 0 || (x < to && ++miss <= 2)) continue;
          const z = x - miss; let clear = 0; for (let k = s; k < z; k++) { let c = 0; for (let j = up; j <= up * 2; j++) c += dark[(y - j) * w + k]; if (!c) clear++; }
          if (z - s >= min && clear > (z - s) * 0.85) held.push({ at: y, a: s, b: z, th: 1 });
          s = -1; miss = 0;
        }
      }
      l.ext = heldLines(l.w[0][0], l.w[l.w.length - 1][1], held, sp, xs) || undefined;
    }
    // A staff that was missed: two or more long level lines run through the "words" (a held note's line is only one).
    const onStaff = (l: any) => {
      let rows = 0, last = -1e9;
      for (let y = l.a; y <= l.e; y++) {
        let sum = 0; for (let x = xs, s = -1; x <= x1; x++) { if (x < x1 && dark[y * w + x]) { if (s < 0) s = x; } else if (s >= 0) { if (x - s >= sp * 4) sum += x - s; s = -1; } }
        if (sum > (x1 - xs) * 0.25) { if (y - last > sp * 0.4) rows++; last = y; }
      }
      return rows > 1;
    };
    // An octave line, "8va - - - -" (PDF-8): next to no words and a long row of even dashes after them.
    const octave = (l: any) => {
      if (l.w.length > 2) return false;
      const from = l.w.length ? l.w[l.w.length - 1][1] + 1 : xs, runs: number[][] = [];
      for (let x = from, s = -1; x <= x1; x++) { let c = 0; if (x < x1) for (let y = l.a; y <= l.e; y++) c += dark[y * w + x]; if (c && c < (l.e - l.a + 1) * 0.5) { if (s < 0) s = x; } else if (s >= 0) { runs.push([s, x]); s = -1; } }
      const near = runs.filter(([a, b], i) => b - a < sp * 2.5 && i > 0 && a - runs[i - 1][1] < sp * 2); return near.length >= 9;
    };
    // Syllables are a few spaces wide; a row of beamed notes reads as "words" ten spaces wide. Drop such lines.
    return out.filter(l => { if (onStaff(l) || octave(l)) return false; const ws = l.w.map(([p, q]: number[]) => q - p).sort((p: number, q: any) => p - q); return ws.length < 3 || ws[ws.length >> 1] <= sp * 7; });
  };
  const touch = (b: any, row: any, sp: number) => Math.min(Math.abs(b.a - row), Math.abs(b.e - row)) <= sp * 0.6;
  const setLy = (A: any, B: any, ly: any[]) => { A.lyr = ly; const e = ly[ly.length - 1].e; A.cut = gapCut(dark, w, x0, x1, A, B, e).cut; if (!(A.cut > e)) A.cut = Math.min(B.t - 1, e + Math.max(1, Math.min(A.sp * 0.6, (B.t - e) / 2))); };
  systems.forEach((sys: any, si: number) => {
    sys.forEach((A: any, i: number) => {
      const B = sys[i + 1]; if (!B) return;
      // Its lyrics: lines of text under A (one per verse); the split stays below them.
      const ly = textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true, null, 0.35);
      if (ly.length) setLy(A, B, ly); else A.cut = gapCut(dark, w, x0, x1, A, B).cut;
    });
    // No words found anywhere in the system: they may start after some bars' rest, so they cross less than half the
    // width. Look again with 20%; lines at the same height under at least two staves are words.
    const pfGap = (i: number) => (sys.length === 3 || sys.length === 6) && i === sys.length - 2;   // inside the piano's grand staff (guessStaves)
    if (sys.length > 2 && !sys.some((A: any) => A.lyr)) {
      const cand = sys.map((A: any, i: number) => { const B = sys[i + 1]; return B && !pfGap(i) ? textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true, 'any', 0.2) : []; });
      const offs = cand.flatMap((ly: any[], i: string | number) => ly.length ? [ly[0].a - sys[i].b] : []).sort((p: number, q: any) => p - q), mid = offs[offs.length >> 1];
      const ok = (i: string | number) => cand[i].length && Math.abs(cand[i][0].a - sys[i].b - mid) <= sys[i].sp;
      if (cand.filter((_: any, i: number) => ok(i)).length >= 2) sys.forEach((A: any, i: number) => { if (ok(i)) setLy(A, sys[i + 1], cand[i]); });
    }
    // A staff with no words found while others of the system have some: look again, less strictly, where theirs are
    // (a voice whose line stops early, "year! ___  Oo ___", or a system whose words start after some bars' rest).
    const sib = sys.filter((A: any) => A.lyr?.[0].cv), at = sib.map((A: any) => A.lyr[0].a - A.b - 1 + Math.round(A.sp * 0.25)).sort((p: number, q: any) => p - q);
    const cvs = sib.map((A: any) => A.lyr[0].cv).sort((p: number, q: any) => p - q), nearCov = Math.max(0.03, Math.min(0.3, cvs[cvs.length >> 1] * 0.6));   // one short word ("Yes!") covers little
    if (sib.length) sys.forEach((A: any, i: number) => {
      const B = sys[i + 1]; if (!B || A.lyr || pfGap(i)) return;
      const ly = textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true, at[at.length >> 1], nearCov);
      if (ly.length) setLy(A, B, ly);
    });
    // A second line that no other staff of the system has, with a few words only and closer to the next staff: directions
    // above that staff ("(Shout:)", "div."), not words.
    sys.forEach((A: any, i: number) => {
      const B = sys[i + 1], n = A.lyr?.length; if (!B || !(n > 1) || sys.length < 3) return;
      const l = A.lyr[n - 1], p = A.lyr[n - 2];
      if (l.w.length <= 3 && l.w.length < p.w.length / 3 && B.t - l.e < l.a - A.b && !sys.some((o: any) => o !== A && o.lyr?.length >= n)) setLy(A, B, A.lyr.slice(0, -1));
    });
    const L = sys[sys.length - 1], N = systems[si + 1]?.[0];
    // Lyrics under a system's last staff: text lines that follow on from it (each within 5 spaces of the one above).
    const lastLy = (lim: number, stop: number, staffBelow?: boolean) => { const ly = []; let end = L.b; for (const t of textLines(L.b + 1, lim, L.sp, L.lx, staffBelow!, null, 0.2)) { if (t.a - end > L.sp * 5 || t.e >= stop) break; ly.push(t); end = t.e; } if (ly.length) { L.lyr = ly; L.lyrBelow = true; } return end; };
    if (N) {
      let g = gapCut(dark, w, x0, x1, L, N); lastLy(N.t - 1, g.cut, true);
      if (L.lyr) g = gapCut(dark, w, x0, x1, L, N, L.lyr[L.lyr.length - 1].e);
      L.down = g.cut; N.up = g.cut;
      if (g.endA > L.b) L.low = g.endA;
      if (g.startB < N.t) N.high = g.startB;
      return;
    }
    const lim = Math.min(H - 1, L.b + L.sp * 12);
    let low = L.b;
    for (const b of blocks(L.b + 1, lim, L.sp)) {
      if (touch(b, low, L.sp) || (b.text && b.a - low <= L.sp * 4)) low = b.e; else break;
    }
    low = Math.max(low, lastLy(lim, H));
    if (low > L.b) L.low = low;
  });
  evenLines(systems, dark, w);
}
/* A page's lyrics have one size of letters, so their boxes have one height (PDF-27, Dan 2026-12-24). On a scan a line can come out
   low: a line without tall letters, one whose words sit a little askew, or one read as two thin lines. Those thin ones
   become one again, and a low line grows to the height of the others around the feet of its letters. */
function evenLines(systems: any[], dark: any, w: number) {
  const staves = systems.flat().filter((A: any) => A.lyr), hOf = (l: any) => l.e - l.a + 1, mid = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1];
  const all = () => staves.flatMap((A: any) => A.lyr); if (all().length < 4) return;
  const usual = mid(all().map(hOf));
  for (const A of staves) for (let i = A.lyr.length - 1; i > 0; i--) {
    const p = A.lyr[i - 1], l = A.lyr[i]; if (Math.min(hOf(p), hOf(l)) > usual * 0.7 || l.a - p.e > A.sp * 0.3 || l.e - p.a + 1 > usual * 1.3) continue;
    const ws: number[][] = [];   // words of both, those above each other as one
    for (const [a, b] of [...p.w, ...l.w].sort((x: number[], y: number[]) => x[0] - y[0])) { const z = ws[ws.length - 1]; if (z && a <= z[1] + A.sp * 0.4) z[1] = Math.max(z[1], b); else ws.push([a, b]); }
    const ext = [p.ext, l.ext].filter(Boolean); A.lyr.splice(i - 1, 2, { ...p, e: l.e, w: ws, ext: ext.length ? [Math.min(...ext.map(x => x[0])), Math.max(...ext.map(x => x[1]))] : undefined });
  }
  // Where the letters stand: the lowest of the rows with much of the words' ink (tails reach below it).
  const foot = (l: any) => {
    const rows = []; for (let y = l.a; y <= l.e; y++) { let c = 0; for (const [a, b] of l.w) for (let x = a; x <= b; x++) c += dark[y * w + x]; rows.push(c); }
    const m = Math.max(...rows); let i = rows.length - 1; while (i > 0 && rows[i] < m / 2) i--; return l.a + i;
  };
  const good = all().filter(l => l.w.length && Math.abs(hOf(l) - usual) <= usual * 0.12); if (good.length < 3) return;
  const up = mid(good.map(l => foot(l) - l.a)), down = mid(good.map(l => l.e - foot(l)));
  systems.forEach((sys: any, si: number) => sys.forEach((A: any, k: number) => {
    const B = sys[k + 1] || systems[si + 1]?.[0], end = sys[k + 1] ? A.cut - 1 : A.down ?? Infinity;
    A.lyr?.forEach((l: any, i: number) => {
      if (!l.w.length || hOf(l) > usual * 0.85) return;
      const f = foot(l), above = A.lyr[i - 1]?.e ?? A.b, below = Math.min(A.lyr[i + 1]?.a ?? Infinity, end, B ? B.t : Infinity);
      l.a = Math.max(above + 1, Math.min(l.a, f - up)); l.e = Math.max(l.e, Math.min(below - 1, f + down));
    });
  }));
}
// Guess kind and voices from the number of staves in a system.
// Three staves, or the last two of six, each with words of its own are voices, not a piano (PDF-20).
// kinds: known already (a system put together by hand, like another one of the song).
function guessStaves(sys: any[] & { kinds?: string[][] }) {
  if (sys.kinds) return sys.kinds;
  const n = sys.length, sung = (A: any) => A.lyr?.some((l: any) => l.w.length > 2);
  if (n === 3 && sung(sys[1]) && sung(sys[2])) return [['tr', 'S'], ['tr', 'A'], ['ba', 'B']];
  if (n === 6 && sung(sys[4]) && sung(sys[5])) return sys.map((): string[] => ['tr', '']);
  const G: any = { 1: [['tr', 'SATB']], 2: [['tr', 'SA'], ['ba', 'TB']], 3: [['tr', 'SATB'], ['pf', '']], 4: [['tr', 'S'], ['tr', 'A'], ['tr', 'T'], ['ba', 'B']], 6: [['tr', 'S'], ['tr', 'A'], ['tr', 'T'], ['ba', 'B'], ['pf', '']] };
  return G[n] || Array.from({ length: n }, () => ['tr', '']);
}
// One detected system as staff bands (fractions of the page height).
function systemLayout(sys: any, H: number, W: number) {
  const sy: any = staffLayout(sys, H, W);
  if (W && sys[0].edges?.length > 1) sy.bars = sys[0].edges.map((x: number) => r3(x / W));
  return sy;
}
function staffLayout(sys: any, H: number, W: number) {
  const r = lowerWords(sys, H, W);
  // Words right above a staff that are its own (its upper voice's): they join it last, so that they don't change whose the others are.
  if (sys.some((x: any) => x.lyrUp)) guessStaves(sys).reduce((i: number, [c]: string[], k: number) => {
    const up = sys[i].lyrUp, s = r.staves[k];
    if (up && s) {
      const ly = up.map((l: any) => ({ y: r3(l.a / H), h: r3((l.e - l.a + 1) / H), w: l.w.map(([p, q]: number[]) => [r3(p / W), r3(q / W)]) })), y = Math.max(0, r3(ly[0].y - 0.002));
      if (s.y > y) { s.h = r3(s.h + s.y - y); if (s.l) s.l = [r3(s.l[0] + s.y - y), s.l[1]]; s.y = y; }
      s.ly = [...ly, ...(s.ly || [])];
    }
    return i + (c === 'pf' ? 2 : 1);
  }, 0);
  return r;
}
function lowerWords(sys: any, H: number, W: number): { staves: any[]; ly?: any[] } {
  const sk = sys[0].sk;   // the system's tilt: its bands and lines of text are stored level, at the page's middle, and drawn leaning
  // A line of text as stored: top and height (page height fractions), and its words' left and right edges (page width).
  // On a tilted scan the line keeps its true height and carries the tilt (sk, as on staves) instead of growing to cover it.
  const lyOut = (l: any) => ({ y: r3(l.a / H), h: r3((l.e - l.a + 1) / H), ...(W && l.w?.length && { w: l.w.map(([p, q]: number[]) => [r3(p / W), r3(q / W)]) }), ...(W && l.ext && { ext: l.ext.map((x: number) => r3(x / W)) }), ...(sk && { sk }) });
  // Two staves with no words under either: a piano part (grand staff), not S+A and T+B.
  const kinds = !sys.kinds && sys.length === 2 && !sys.some((x: any) => x.lyr?.length || x.lyrUp?.length) ? [['pf', '']] : guessStaves(sys), out = [];
  let i = 0;
  for (const [c, p] of kinds) {
    const parts = c === 'pf' ? sys.slice(i, i + 2) : [sys[i]]; i += parts.length;
    const A = parts[0], B = parts[parts.length - 1], prev = sys[sys.indexOf(A) - 1], next = sys[sys.indexOf(B) + 1];
    let t = A.t - A.sp * 3.5, b = B.b + B.sp * 3.5;   // room for notes and ledger lines above and below
    // Between staves: split where the words below the upper staff end (lyricCuts), else halfway.
    // Between systems: cover the staff's own notes and words, but never past the split (gapCut).
    if (prev) t = prev.cut ?? (prev.b + A.t) / 2;
    else { if (A.high != null) t = Math.min(t, A.high - A.sp * 0.5); if (A.up != null) t = Math.max(t, A.up); }
    if (next) b = B.cut ?? (B.b + next.t) / 2;
    else { if (B.low != null) b = Math.max(b, B.low + B.sp * 0.8); if (B.down != null) b = Math.min(b, B.down); }
    const y = Math.max(0, t / H);
    // l: where the staff lines are inside the band: [offset from y, height] (page fractions), for the point line.
    const ly = parts.flatMap((x: any) => x.lyrBelow ? [] : x.lyr || []).map(lyOut);
    out.push({ c, p, y: r3(y), h: r3((Math.min(H, b) - Math.max(0, t)) / H), l: [r3(A.t / H - y), r3((B.b - A.t) / H)], ...(sk && { sk }), ...(c !== 'pf' && A.clef === '' && { q: 1 }), ...(ly.length && { ly }) });
  }
  // Lines between staves belong to the staff above them, and lines under the last staff to that one when other staves
  // have words too: its band reaches down over them, as on the other staves (Dan 2026-12-24). When they are the
  // system's only words they are the whole system's (Dan), and so are lines in a system's only gap with words. Practice falls back to the system's lines, or to the one staff
  // that has lines, for a singer whose staff has none.
  const L = sys[sys.length - 1];
  const Z = out[out.length - 1];
  // Under a piano whose singers have their words under their own staves, nothing is sung: notes and accents read as words.
  const below = L.lyrBelow && !(Z.c === 'pf' && out.some(s => s.ly)) ? L.lyr.map(lyOut) : [];
  // Words of the lower staff alone here and there leave the verses between the staves to everyone.
  const echo = below.length > 0 && out.length === 2 && Z.c !== 'pf' && out[0].ly?.length > 1 && isEcho(below, out[0].ly[0]);
  if (below.length && Z.c !== 'pf' && !echo && (out.length === 1 || out.some(s => s.ly))) {
    const last = below[below.length - 1]; Z.ly = below; Z.h = r3(Math.min(1, Math.max(Z.y + Z.h, last.y + last.h + 0.002)) - Z.y);
    return { staves: out };
  }
  if (below.length && !echo) { const top = r3(below[0].y - 0.002); if (Z.y + Z.h > top && top > Z.y + 0.01) Z.h = r3(top - Z.y); return { staves: out, ly: below }; }
  // Words in one gap only (a hymn: verses between the treble and bass staff) are everyone's too.
  const withLy = out.filter(s => s.ly);
  if (withLy.length === 1 && out.length === 2) {
    const A = withLy[0], ly = A.ly, B = out[out.indexOf(A) + 1]; delete A.ly;
    // Shared words get their own space: the staff above stops above them, the staff below starts under them.
    const top = r3(ly[0].y - 0.002), bot = r3(ly[ly.length - 1].y + ly[ly.length - 1].h + 0.002);
    if (A.y + A.h > top && top > A.y + 0.01) A.h = r3(top - A.y);
    if (B && B.y < bot && bot < B.y + B.h - 0.01) { const e = B.y + B.h; if (B.l) B.l = [r3(B.l[0] + B.y - bot), B.l[1]]; B.y = bot; B.h = r3(e - bot); }
    if (echo) { const l = below[below.length - 1]; B.ly = below; B.h = r3(Math.min(1, Math.max(B.y + B.h, l.y + l.h + 0.002)) - B.y); }
    return { staves: out, ly };
  }
  return { staves: out };
}
// How tilted a page is: the angle (within ±3°) at which its dark pixels pile up into the sharpest rows, i.e. at
// which staff lines run level. Returns the page sheared level (same size; rows read along that slope) and t, the slope.
function straighten(g: any, x0: number, x1: number) {
  const { gray, w, h: H } = g, cx = (x0 + x1) / 2, xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < H; y += 1) for (let x = x0; x < x1; x += 3) if (gray[y * w + x] < 150) { xs.push(x - cx); ys.push(y); }
  if (xs.length < 500) return { g, t: 0 };
  const score = (t: number) => { const rows = new Float64Array(H + 400); for (let i = 0; i < xs.length; i++) { const r = Math.round(ys[i] - xs[i] * t) + 200; if (r >= 0 && r < rows.length) rows[r]++; } let s = 0; for (const v of rows) s += v * v; return s; };
  let best = 0, bs = score(0);
  for (let d = -3; d <= 3.0001; d += 0.1) { const t = Math.tan(d * Math.PI / 180), v = score(t); if (v > bs * 1.0001) { bs = v; best = t; } }
  for (let d = -0.08; d <= 0.0801; d += 0.02) { const t = best + Math.tan(d * Math.PI / 180), v = score(t); if (v > bs * 1.0001) { bs = v; best = t; } }
  if (Math.abs(best) < Math.tan(0.05 * Math.PI / 180)) return { g, t: 0 };
  return { g: sheared(g, cx, best), t: best };
}
// The page with its columns moved up or down so that lines with slope t run level; column cx stays.
function sheared(g: any, cx: number, t: number) {
  const { gray, w, h: H } = g, out = new Uint8Array(gray.length).fill(255);
  for (let x = 0; x < w; x++) { const dy = Math.round((x - cx) * t); for (let y = 0; y < H; y++) { const sy = y + dy; if (sy >= 0 && sy < H) out[y * w + x] = gray[sy * w + x]; } }
  return { gray: out, w, h: H, tilt: t };
}
// How much one system still leans on the straightened page (a photographed or curved page: not every system has the
// page's tilt). The five lines of each staff are followed from the middle to both sides in short stretches; the
// slope is the middle one of all those between stretches far apart. 0 when the lines can't be followed.
function leftover(g: any, sys: any, x0: number, x1: number) {
  const { gray, w, h: H } = g, slopes: number[] = [], N = 16;
  for (const A of sys) {
    const a = Math.max(x0, A.lx), len = (x1 - a) / N, max = Math.max(2, Math.round(A.sp * 0.4)), at: any[] = []; if (len < 10) continue;
    const place = (i: number, near: number) => {
      const xa = Math.round(a + i * len), xb = Math.round(a + (i + 1) * len);
      let best: number[] = [], bs = 0;
      for (let d = near - max; d <= near + max; d++) {
        let c = 0; for (const r of A.rows) { const y = r + d; if (y >= 0 && y < H) for (let x = xa; x < xb; x += 2) if (gray[y * w + x] < 170) c++; }
        if (c > bs) { bs = c; best = [d]; } else if (c === bs) best.push(d);
      }
      return bs > 5 * (xb - xa) / 2 * 0.6 ? (best[0] + best[best.length - 1]) / 2 : null;
    };
    for (const dir of [-1, 1]) for (let i = dir < 0 ? N / 2 - 1 : N / 2, near = 0; i >= 0 && i < N; i += dir) { const d = place(i, Math.round(near)); if (d != null) { near = d; at.push([(i + 0.5) * len, d]); } }
    for (const p of at) for (const q of at) if (q[0] - p[0] >= len * N / 3) slopes.push((q[1] - p[1]) / (q[0] - p[0]));
  }
  return slopes.length < 10 ? 0 : slopes.sort((p, q) => p - q)[slopes.length >> 1];
}
const likeStaff = (a: any, b: any) => Math.abs(a.t - b.t) < a.sp * 0.6 && Math.abs(a.b - b.b) < a.sp * 0.6;
// The systems with the barlines and lines of words that a looser look (more) finds on the same staves. Nothing is taken away.
function withMore(all: FinalSystem[], more: any[]) {
  const systems: any[] = all.map(f => f.sys);
  const out = systems.map(sys => Object.assign(sys.map((st: any) => ({ ...st })), sys.kinds && { kinds: sys.kinds }));
  // Lyrics have one size on a page: with a few lines known, a new one has to be about as high.
  // Ink right above the next staff is its notes.
  const highs = systems.flat().flatMap((A: any) => (A.lyr || []).map((l: any) => l.e - l.a + 1)).sort((p: number, q: number) => p - q), usual = highs.length > 3 ? highs[highs.length >> 1] : 0;
  out.forEach((sys, si) => {
    for (const M of more) {
      if (M.length !== sys.length || !sys.every((st: any, i: number) => likeStaff(st, M[i]))) continue;
      const sp = sys[0].sp, now: number[] = sys[0].edges || [];
      if (all[si].from.bars !== 'image') { /* exact */ } else if (now.length > 1) sys[0].edges = [...now, ...(M[0].edges || []).filter((x: number) => x > now[0] && x < now[now.length - 1] && !now.some(v => Math.abs(v - x) < sp * 4))].sort((p, q) => p - q);
      else if (M[0].edges?.length > 1) sys[0].edges = M[0].edges;
      if (all[si].from.words === 'image') sys.forEach((A: any, i: number) => {
        const B = M[i], was: any[] = A.lyr || [], add = (B.lyr || []).filter((l: any) => l.w.length && (!sys[i + 1] || sys[i + 1].t - l.e > sp) && (!usual || Math.abs(l.e - l.a + 1 - usual) <= usual * 0.25) && !was.some(o => l.a <= o.e && l.e >= o.a) && !sys[i + 1]?.lyrUp?.some((o: any) => l.a <= o.e && l.e >= o.a));
        if (!add.length) return;
        A.lyr = [...was, ...add].sort((p, q) => p.a - q.a);
        for (const k of ['cut', 'low', 'down'] as const) if (B[k] != null) A[k] = Math.max(A[k] ?? 0, B[k]);
        const last = i === sys.length - 1, N = out[si + 1]?.[0]; if (last) { A.lyrBelow = true; if (N && A.down != null) N.up = Math.max(N.up ?? 0, A.down); }
      });
    }
  });
  return out;
}
/* System sy as looser settings see it (list: what they found at its place; all: the page's systems): taken when it is one system with
   all of sy's staves and more, of the same size and clear of the other systems. With the same staves, only barlines are added. */
function fuller(sy: any, list: any[], all: any[]) {
  const M = list[0], like = likeStaff; if (list.length !== 1) return sy;
  if (!sy.every((st: any) => M.some((x: any) => like(st, x)))) return sy;
  if (M.length > sy.length) return M.every((x: any) => Math.abs(x.sp - sy[0].sp) < sy[0].sp * 0.12 && Math.abs(x.lx - sy[0].lx) < sy[0].sp * 3) && all.every(o => o === sy || M[M.length - 1].b < o[0].t || M[0].t > o[o.length - 1].b) ? M : sy;
  const was = sy[0].edges || [], now = M[0].edges || [], words = (s: any) => s.some((x: any) => x.lyr?.length || x.lyrUp?.length);
  if (M.length !== sy.length || now.length < was.length || !was.slice(1).every((x: number) => now.some((v: number) => Math.abs(v - x) < sy[0].sp))) return sy;
  if (!words(sy) && words(M)) return M;
  if (now.length > was.length) sy[0].edges = now;
  return sy;
}
const sysCache = new Map(), detectTry = new Map();
/* Each Detect button looks less strictly when it is tapped again for the same page or the same picked system (Dan 2027-01-02), and
   starts over after the loosest. Tries are counted per tool: 'bar', 'ly' or 'sys' (one system); Systems › Detect has the page's own count. */
const tryKey = (what: string, n: number, si?: number) => (what && what + ':') + piece.id + ':' + n + (si == null ? '' : ':' + si);
const sysTry = (n: number): number => detectTry.get(tryKey('', n)) || 0;
const triedAgain = (what: string, n: number, si?: number) => detectTry.has(tryKey(what, n, si));
function nextTry(what: string, n: number, si?: number): number {
  const k = tryKey(what, n, si), lv = detectTry.has(k) ? (detectTry.get(k) + 1) % DETECT_LEVELS.length : what ? sysTry(n) : 0;
  detectTry.set(k, lv); return lv;
}
// The page's systems are new: their bars, words and single systems start over.
function freshTries(n: number) { const k = tryKey('', n); for (const q of [...detectTry.keys()]) if (q !== k && (q.endsWith(':' + k) || q.includes(':' + k + ':'))) detectTry.delete(q); }
// Said after the result of a looser try. exact: the PDF itself says where everything is.
const tryNote = (level: number, exact?: boolean) => !level ? '' : ' ' + (exact ? tx('(read from the PDF’s own data, so another try finds the same)') : tx('(looser settings, try {n} of {m})', { n: level + 1, m: DETECT_LEVELS.length }));
// What Detect uses (Dan 2026-12-24): the PDF's own data first (23b-detect-vector), the picture of the page for what that
// lacks. Same shape as imageSystemsOf; a photo or a scan has only the picture.
// groups: staves put together by hand stay one system.
// loose: how hard to look for barlines and words (LOOSE); what that finds is added to what is there.
async function systemsOf(n: number, level = 0, groups = handGroups(n), loose = level) {
  const V = await vectorOf(n, groups), r = await imageSystemsOf(n, level, groups, !V.systems.length, loose); if (!r) return null;
  const all: FinalSystem[] = V.systems.length ? combineSystems(V, r.systems) : r.systems.map((sys: any) => ({ sys, from: { staves: 'image', bars: 'image', words: 'image' } }));
  // What the PDF's data says is exact: only what came from the picture is looked at again.
  return { ...r, systems: loose ? withMore(all, r.more) : all.map(f => f.sys), exact: all.every(f => f.from.bars !== 'image' && f.from.words !== 'image') };
}
let grayKeep: any = null;   // the last page read, for "Try again"
const grayKey = (n: number, c: Crop) => [piece.id, n, c.l, c.r, turnOf(piece.score, n)].join(':');
// full: there is only the picture, so looser settings complete what the strict ones found (fuller).
async function imageSystemsOf(n: number, level = 0, groups = handGroups(n), full = true, loose = 0) {
  const c = cropOf(piece.score, n), pk = grayKey(n, c), key = pk + ':' + level + full + loose + ':' + groups.join(';');
  if (sysCache.has(key)) return sysCache.get(key);
  const g = grayKeep?.k === pk ? grayKeep.g : await pageGray(n); if (!g) return null;
  grayKeep = { k: pk, g };
  const x0 = Math.round(c.l * g.w), x1 = Math.round(c.r * g.w);
  // A tilted scan: detect on the page straightened; each system keeps its slope (sk), so its boxes are drawn leaning.
  if (!g.straight) g.straight = straighten(g, x0, x1);
  const cx = (x0 + x1) / 2, t = g.straight.t, find = (lv: any, lo = LOOSE[0]) => findSystems(g.straight.g, x0, x1, lv, groups, lo).map(sy => ownTilt(sy, lv, lo));
  // A system that leans differently from the page by 0.1° or more is read again with the page straightened for it.
  const lean = (sy: any, k: number) => sy.map((st: any) => ({ ...st, ...(Math.abs(k) >= 0.0009 && { sk: [r3(cx / g.w), Math.round(k * g.w / g.h * 1e4) / 1e4] }) }));
  const ownTilt = (sy: any, lv: any, lo: any) => {
    const d = leftover(g.straight.g, sy, x0, x1); if (Math.abs(d) < 0.00175) return lean(sy, t);
    const own = findSystems(sheared(g, cx, t + d), x0, x1, lv, groups, lo).find((o: any) => o.length === sy.length && o.every((st: any, i: number) => Math.abs((st.t + st.b) - (sy[i].t + sy[i].b)) < 2 * st.sp));
    // Its lines may bend instead of lean: then the second reading can miss where a staff starts, and bars with it. It
    // counts only when it finds as much as the first.
    const asGood = own && own.every((st: any, i: number) => st.lx <= sy[i].lx + st.sp) && (own[0].edges?.length || 0) >= (sy[0].edges?.length || 0);
    return lean(asGood ? own : sy, t + d);
  };
  // Looser tries only add: systems found with stricter settings stay, looser ones fill the gaps between them. They also
  // complete a system that is there already (fuller), at the first try too: on a faint scan its second staff can be missed.
  let systems = find(DETECT_LEVELS[0]);
  for (let k = 1; k < DETECT_LEVELS.length && (full || k <= level); k++) {
    const more = find(DETECT_LEVELS[k]);
    if (full) systems = systems.map(sy => fuller(sy, more.filter((o: any) => o[o.length - 1].b > sy[0].t && o[0].t < sy[sy.length - 1].b), systems));
    if (k > level) continue;
    const free = (sy: any) => systems.every(o => sy[sy.length - 1].b < o[0].t || sy[0].t > o[o.length - 1].b);
    systems = [...systems, ...more.filter(free)].sort((x, y) => x[0].t - y[0].t);
  }
  const r = { systems, H: g.h, W: g.w, more: loose ? DETECT_LEVELS.flatMap(lv => find(lv, LOOSE[loose])) : [] };
  sysCache.set(key, r); return r;
}
// Systems just found on page n, with what was set by hand on the ones that were there before.
function layPage(list: StaffSystem[], old: StaffSystem[], n: number) {
  for (const sy of list) {
    const t = sysTop(sy), b = sysBot(sy);
    const was = old.find((x: StaffSystem) => Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0.5 * Math.min(b - t, sysBot(x) - sysTop(x))); keepGroups(sy, was); if (was?.ok) sy.ok = was.ok; if (was?.jn && was.staves.length === sy.staves.length) sy.jn = 1;
    keepVoices(sy, old.find((x: StaffSystem) => x.staves.length === sy.staves.length && Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0));
    for (const x of old) if (Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0.5 * Math.min(b - t, sysBot(x) - sysTop(x))) keepLines(sy, x);
    const same = old.find((x: StaffSystem) => (x.nc || x.mt || x.be) && Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0.5 * Math.min(b - t, sysBot(x) - sysTop(x)));
    if (same) { keepBarEdits(sy, same); keepUncounted(sy, same.bars, same.nc!); keepBarMarks(sy, same.bars, same.mt); }
  }
  dropInStaff(list); for (const sy of list) barEnds(sy, n);
}
// Detect all: every page. Each page's own button (Detect, then Try again with looser settings): that page only.
// A page's layout is replaced by what was found; a system that was there before with as many staves keeps its
// kinds and voices (set by hand, or copied). Pages where nothing is found keep their layout.
async function detectStaves(every: number[], one: boolean) {
  const all = !one, page = every[0];
  const pages = every.filter((n: number) => !pageLocked(n)), locked = every.length - pages.length;
  if (!pages.length) { if (locked) toast(all ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: page + 1 })); return; }
  const btn = $('#stDetectBtn'); btn.disabled = true;
  const level = all ? 0 : nextTry('', page); pages.forEach(freshTries);
  try {
    const found = new Map<number, StaffSystem[]>(); let exact = false;
    const id = piece.id;
    for (const [i, n] of pages.entries()) { if (!await detectStep(i, pages, id)) return; const r = await systemsOf(n, level); if (r?.systems.length) exact = r.exact, found.set(n, r.systems.map((sys: any) => systemLayout(sys, r.H, r.W))); }
    if (piece?.id !== id) return void $('#toast').classList.remove('show');
    const how = tryNote(level, exact);
    if (!found.size) { toast((all ? tx('No staves found on the pages.') : tx('No staves found on this page.')) + how, 4000); renderStaves(); return; }
    let ns = 0, nb = 0; stSel = null;
    editSystems((sys: any) => {
      for (const [n, list] of found) {
        layPage(list, sys[n] || [], n); sys[n] = list; ns += list.length; nb += list.reduce((s: number, sy: StaffSystem) => s + Math.max(0, (sy.bars?.length || 0) - 1), 0);
      }
    });
    toast(all ? tx('Staves found on {n} of {m} pages ({s} systems). Check them, then fix any by hand (Undo puts them back).', { n: found.size, m: pages.length, s: ns }) + (locked ? ' ' + txn('{n} locked pages left as they were.', locked) : '')
      : txn('Found {n} systems on this page.', ns) + (nb ? ' ' + txn('{n} bars', nb) + '.' : '') + how, 5000);
  } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { if (btn?.isConnected) btn.disabled = false; if (staffOn()) syncDetectBtn(); }
}
// Detect bars only (Dan, 2026-12-21): re-reads the page(s) and updates each existing system's bars, without
// touching its staff layout, kinds or voices (Detect / Re-detect system do that, and find bars too in passing).
// Useful after a staff was moved or resized by hand, or on pieces detected before bars existed.
// only: one system of the (single) page.
async function detectBars(range: number[], force?: boolean, only?: number) {
  const sc = piece.score, all = range.length > 1, page = range[0], every = range.filter((n: number) => pageSystems(sc, n).length);
  const pages = every.filter((n: number) => force || !pageLocked(n)), locked = every.length - pages.length;
  if (!pages.length) return toast((locked ? (all ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: page + 1 })) : tx('No systems found yet. Detect them first.')), 4000);
  const btn = $('#barDetectBtn'); btn.disabled = true;
  try {
    let ns = 0, nb = 0; const got: [number, any][] = [], id = piece.id, level = all ? 0 : nextTry('bar', page, only);
    for (const [i, n] of pages.entries()) {
      if (!await detectStep(i, pages, id)) return;
      try { const r = await systemsOf(n, sysTry(n), undefined, all ? sysTry(n) : level); if (r) got.push([n, r]); } catch { /* no picture of the page */ }
    }
    if (piece?.id !== id) return void $('#toast').classList.remove('show');
    if (got.length) editSystems((sysMap: any[]) => {   // one undo step
      for (const [n, r] of got) for (const [si, sy] of (sysMap[n] || []).entries()) {
        if (only != null && si !== only) continue;
        const t = sysTop(sy) * r.H, b = sysBot(sy) * r.H;
        const m = r.systems.find((sys: any) => Math.min(b, sys[sys.length - 1].b) - Math.max(t, sys[0].t) > 0.5 * Math.min(b - t, sys[sys.length - 1].b - sys[0].t));
        const bars = m?.[0].edges?.length > 1 ? m[0].edges.map((x: number) => r3(x / r.W)) : undefined;
        if (bars) { const was = sy.bars; sy.bars = bars; keepBarEdits(sy, { ...sy, bars: was }); keepUncounted(sy, was, sy.nc); keepBarMarks(sy, was, sy.mt); ns++; nb += sy.bars!.length - 1; } else if (!sy.be) { delete sy.bars; delete sy.nc; delete sy.mt; }
        barEnds(sy, n);
      }
    });
    toast((ns ? txn('Found the bars of {n} systems.', ns) + ' ' + txn('{n} bars', nb) + '.' : tx('No bars found.')) + tryNote(level, got[0]?.[1].exact) + (locked ? ' ' + txn('{n} locked pages left as they were.', locked) : ''), 4000);
  } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { if (btn) btn.disabled = false; }
}
// Timing for some parts: like in the text, only the points of lines tagged with exactly those parts are timed.
// null = every point (timing for All, or no text with part tags to go by).
function pointsForPart() {
  if (!editFor || !isLinked(piece)) return null;
  const { lv, sv } = viewsOf(piece), md = lyricModel(lv!.score), tag = (k: number) => { const x = md.timeParts[md.segs[k].line] || ''; return x === 'SATB' ? '' : x; };
  if (!md.segs.some((sg, k) => tag(k))) return null;
  return linkMaps(sv!, lv!.score, md).ptSegs.map(l => l.some(k => tag(k) === editFor));
}
function nextPointIndex(t: number) {
  const pts = points(), i = findIdx(t), ok = pointsForPart(); let n = 0;
  for (let k = i; k >= 0; k--) { const pid = piece.anchors[k].pid; if (pid) { const ix = pts.findIndex(p => p.id === pid); if (ix >= 0) { n = ix + 1; break; } } }
  if (ok) while (n < pts.length && !ok[n]) n++;
  return n;
}
function nextPoint() {
  stamp((t: number) => {
    const pts = points(), n = nextPointIndex(t);
    if (n >= pts.length && pointsForPart()?.every(x => !x)) { toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200); return null; }
    if (n >= pts.length) { toast(tx('That was the last point.')); return null; }
    return { t, page: pts[n].page, pt: pts[n].pt.slice(), pid: pts[n].id, parts: editFor || undefined };
  });
}
function renderDots() {
  if (!piece.score || piece.score.kind === 'lyrics') return;
  scoreEl.querySelectorAll('.dot, .pnum, .ptctx, .ptghost, .ptsys, .ptly, .ptlit').forEach((d: any) => d.remove());
  renderStaves();
  const pts = points();
  if ((mode === 'points' || mode === 'sync') && pts.length) {
    const timed = new Set(piece.anchors.map(a => a.pid).filter(Boolean));
    pts.forEach((q, i) => {
      const pg = pageAt(scoreEl, q.page, q.pt); if (!pg) return;
      if (ptOn() && i === selPoint) showPtGhosts(pg, i, q.page, q.pt);
      pg.append(h('button', { class: 'pnum' + (ptOn() && i === selPoint ? ' sel' : '') + (timed.has(q.id) ? ' timed' : ''), 'data-q': i, 'aria-label': tx('Point {n}', { n: i + 1 }), style: `left:${q.pt[0] * 100}%;top:${q.pt[1] * 100}%` }, String(i + 1)));
    });
    showAllGhosts(pts); renderPtMenu();
    if (mode === 'points') return;
  }
  piece.anchors.forEach((a, i) => {
    if (a.page == null) return;
    const pg = pageAt(scoreEl, a.page, a.pt); if (!pg) return;
    const mine = forPart(a, curPart(), null); if (!mine && mode === 'practice') return;
    pg.append(h('button', { class: 'dot' + (mine ? '' : ' other') + (a.parts ? ' tagged' : ''), 'data-a': i, 'data-parts': a.parts || '', 'aria-label': tx('Jump to {time}', { time: fmt(a.t) }) + (a.parts ? ' (' + partsLabel(a.parts) + ')' : ''), style: `left:${a.pt![0] * 100}%;top:${a.pt![1] * 100}%` }));
  });
}


