/* ---------- The menu of a point, and the beat it stands on (Dan 2026-12-30) ----------
   A tap on a number in the Point tools (or a right click or long press in Edit) opens a small menu on the page. "Beat" says where in
   its bar the point stands: q.beat, quarter notes after beat 1, counted in the whole bar (beat 4 of a pickup is beat 4). A beat that is
   set is exact: a point with a time then steers the estimated bar times, one without gets its time from them (never stored).
   Auto (no q.beat): the app guesses the beat, but a guess in the middle of a bar doesn't steer anything, see dropGuesses. */
const beatUnit = (m: string) => 4 / (parseMeter(m)?.d || 4);   // the length of one counted beat, in quarter notes
// How much of its whole bar comes before a bar that is only a part of one: the rest of a split bar, or a pickup.
function barLead(bars: BarSpot[], k: number) {
  const x = bars[k], r = (v: number) => Math.max(0, Math.round(v / beatUnit(x.m) * 2) / 2 * beatUnit(x.m)), first = !k || bars[k - 1].blk !== x.blk;
  if (!x.off) return first && x.own && x.own < barFull(x.m) ? r(barFull(x.m) - x.own) : 0;
  let j = k, sum = 0; while (j > 0 && bars[j].off && bars[j - 1].blk === x.blk) sum += bars[--j].len;
  if (!bars[j].off) return r(sum);
  let e = k, rest = 0; while (e < bars.length && bars[e].off && bars[e].blk === x.blk) rest += bars[e++].len;
  return r(barFull(x.m) - rest);
}
// Where a point stands: its bar (index in bars), how far into it (0–1), and auto when that is only guessed from its place.
// A point on Auto close to the first note stands at the start of the bar. null: no bars there.
function pointPlace(sc: Score, bars: BarSpot[], q: Pick<Point, 'page' | 'pt' | 'beat'>, of?: Map<string, number>, same = new Map<number, number[]>()): { k: number; f: number; auto?: boolean } | null {
  const sy = systemAt(sc, q.page, q.pt[1], q.pt[0]), b = sy?.bars; if (!(b?.length! > 1)) return null;
  let i = 0; while (i + 2 < b!.length && q.pt[0] >= b![i + 1] - 0.15 * (b![i + 2] - b![i + 1])) i++;   // as barAtPoint
  if (!same.has(q.page)) same.set(q.page, sameSystems(sc, q.page));
  const si = same.get(q.page)![pageSystems(sc, q.page).indexOf(sy!)], k = of ? of.get(`${q.page}:${si}:${i}`) ?? -1 : bars.findIndex(x => x.n === q.page && x.si === si && x.i === i); if (k < 0) return null;
  const x = bars[k], lead = barLead(bars, k);
  if (q.beat != null && q.beat < lead + x.len) return { k, f: Math.min(0.98, Math.max(0, (q.beat - lead) / x.len)) };
  const f = Math.min(0.98, Math.max(0, (q.pt[0] - x.x0) / (x.x1 - x.x0)));
  // The first note of a system can stand further in: what comes before it (clef, key, meter) differs in width.
  return f * x.len / beatUnit(x.m) < (x.i ? 0.4 : 0.6) ? { k, f: 0 } : { k, f, auto: true };
}
// Changes when a point is moved or gets another beat: the estimates kept from before are out of date then.
const placeKey = (sc: Score | null | undefined) => (sc?.points || []).reduce((s, q) => (s * 31 + q.pt[0] * 1e4 + (q.beat ?? -1) * 97) % 1e9, 0);
// "3", "3&", "3¼" …; b = quarter notes after beat 1.
function beatText(b: number, m: string) {
  const v = b / beatUnit(m) + 1, n = Math.floor(v + 0.01), r = v - n, part = ([[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, tx('&')], [2 / 3, '⅔'], [0.75, '¾']] as [number, string][]).find(([x]) => Math.abs(x - r) < 0.02);
  return part ? n + part[1] : String(Math.round(v * 100) / 100);
}

/* The guess. The place alone is only roughly right: engraving gives words and close notes more room. Where the PDF holds the notes
   themselves, those of all staves in the bar are fitted to a rhythm first (a longer note gets more room, but less than twice as
   much for twice the length), and the point takes the beat of the note it stands at. A recorded time is compared with the bars around it. */
interface NoteInk extends VBox { kind: string }   // 1 whole, 2 half, 4 black, f a flag, r4 / r8 … a rest, '' = a shape that may be a note
const NOTE_SIGNS: Record<string, string> = { '\ue0a2': '1', '\ue0a3': '2', '\ue0a4': '4', 'œ': '4', '˙': '2', 'w': '1', '\uf0cf': '4', '\uf0fa': '2', '\uf077': '1', '\ue240': 'f', '\ue241': 'f', '\ue242': 'f', '\ue243': 'f', 'j': 'f', 'J': 'f', '\uf06a': 'f', '\uf04a': 'f',
  'Ó': 'r2', 'Œ': 'r4', '‰': 'r8', '≈': 'r16', '\ue4e4': 'r2', '\ue4e5': 'r4', '\ue4e6': 'r8', '\ue4e7': 'r16' };
// The longest it can last (quarter notes, dotted): the next note of any voice comes no later.
const NOTE_MAX: Record<string, number> = { 2: 3, 4: 1.5, f: 0.75, r2: 2, r4: 1, r8: 0.5, r16: 0.25 };
function noteInk(p: VPage): NoteInk[] {
  const at = ({ l, r, t, b }: VBox, kind: string) => ({ l, r, t, b, kind });
  return [...p.glyphs.filter(g => g.music && g.ch !== ' ').map(g => at(g, NOTE_SIGNS[g.ch] || '')), ...p.boxes.filter(b => b.curve).map(b => at(b, ''))];
}
interface NoteCol { x: number; max: number }   // x: page fraction; max: the next one comes this soon
function noteCols(v: VectorFound, sc: Score, bars: BarSpot[], k: number): NoteCol[] {
  const b = bars[k], list = barSystems(sc, b), at = staffLines(list[0].staves[0], b.x0), pf = staffKind(list[0].staves[0]) === 'pf';
  const spOf = (at[1] - at[0]) * v.H / 4, sp = pf ? spOf / 3.5 : spOf; if (!(sp > 2)) return [];
  const y0 = Math.min(...list.map(sysTop)) * v.H, y1 = Math.max(...list.map(sysBot)) * v.H, from = sc.systems![b.n][b.si].bars![b.i] * v.W, to = b.x1 * v.W;
  const inBar = (v.heads || []).filter(g => g.t > y0 && g.b < y1 && (g.l + g.r) / 2 > from && (g.l + g.r) / 2 < to);
  let notes = inBar.filter(g => g.kind && g.kind !== 'f' && (g.kind[0] === 'r' || g.r - g.l > sp * 0.95));   // smaller: grace notes
  if (!notes.some(g => g.kind[0] !== 'r')) {
    // Notes drawn as shapes: of those as big as a notehead, the size there is most of on the page.
    const like = (g: NoteInk) => { const w = (g.r - g.l) / sp, h = (g.b - g.t) / sp; return w > 1.05 && w < 2.1 && h > 0.8 && h < 2; }, count = new Map<string, number>(), size = (g: NoteInk) => Math.round(g.r - g.l) + 'x' + Math.round(g.b - g.t);
    for (const g of v.heads!) if (like(g)) count.set(size(g), (count.get(size(g)) || 0) + 1);
    const [w, h] = ([...count].sort((a, b) => b[1] - a[1])[0]?.[0] || '0x0').split('x').map(Number);
    notes = inBar.filter(g => like(g) && Math.abs(g.r - g.l - w) < sp * 0.2 && Math.abs(g.b - g.t - h) < sp * 0.2);
  }
  const out: (NoteCol & { px: number })[] = [];
  for (const g of notes.sort((a, b) => a.l - b.l)) {
    const px = (g.l + g.r) / 2, l = out.at(-1), max = NOTE_MAX[g.kind] ?? Infinity;
    if (l && px - l.px < sp * 1.6) { l.max = Math.min(l.max, max); continue; }   // one chord, also with notes set side by side
    out.push({ px, x: px / v.W, max });
  }
  // A flag hangs on the stem, at the left or right edge of its note.
  for (const g of inBar) if (g.kind === 'f') { const c = out.findLast(c => c.px <= g.l + sp && g.l - c.px < sp * 1.1); if (c) c.max = Math.min(c.max, NOTE_MAX.f); }
  return out;
}
// The beats (quarter notes from the start of the bar) the notes most likely start on; null = too many for the bar to tell.
const rhythms = new Map<string, number[] | null>();
function fitRhythm(xs: number[], end: number, len: number, max: number[] = []): number[] | null {
  const key = [xs.map(x => x.toFixed(4)), end.toFixed(4), len, max].join('|'), old = rhythms.get(key); if (old !== undefined) return old;
  const n = xs.length, gaps = xs.map((x, i) => (xs[i + 1] ?? end) - x), all = gaps.reduce((s, x) => s + x * x, 0); let best: number[] | null = null, bd = Infinity;
  for (const g of [0.5, 0.25]) {
    const m = Math.round(len / g), one = 1 / g; if (!n || n > m || Math.abs(m * g - len) > 0.01 || m > 24) continue;
    const at = [0]; let left = 20000;
    const rate = () => {
      const w = at.map((a, i) => ((at[i + 1] ?? m) - a) ** 0.6), wt = (i: number) => i === n - 1 ? 0.5 : 1;   // the room before the barline varies
      const s = gaps.reduce((t, x, i) => t + x * w[i] * wt(i), 0) / w.reduce((t, x, i) => t + x * x * wt(i), 0);
      let c = gaps.reduce((t, x, i) => t + (x - s * w[i]) ** 2 * wt(i), 0) / all;
      at.forEach((a, i) => {
        const d = ((at[i + 1] ?? m) - a) * g, off = a % one * g;
        if (d > (max[i] ?? Infinity) + 0.01) c += 0.06;
        if (off && d > 1 - off) c += off === 0.5 ? 0.012 * (d / 0.5) ** 1.5 / 2 : 0.05;   // off the beat, a note seldom lasts longer than the rest of that beat
        if (max[i] === 0.75 && d > 0.5) c += 0.015;   // a flag with a dot
        if (off % 0.5) c += 0.025;   // sixteenths are rarer
      });
      if (c < bd) { bd = c; best = at.map(a => a * g); }
    };
    const go = (i: number) => { if (i === n) return rate(); for (let a = at[i - 1] + 1; a <= m - (n - i) && left-- > 0; a++) { at[i] = a; go(i + 1); at.length = i; } };
    go(1);
  }
  if (rhythms.size > 400) rhythms.clear();
  rhythms.set(key, best); return best;
}
const pageNotes = new Map<number, VectorFound>(); let notesOf = '';   // the pages read so far, of this song
// Reads the notes of a page; true when they are new, so the guess may change.
async function readNotes(n: number) {
  const id = piece.id, v = await vectorOf(n).catch(() => null); if (!v || piece?.id !== id) return false;
  if (notesOf !== id) { pageNotes.clear(); notesOf = id; }
  const is = pageNotes.get(n) !== v; pageNotes.set(n, v); return is;
}
// What the menu needs to know about a point: its bar, the beats there are in it, the beat set or guessed, and its time.
function pointBeat(q: Point) {
  const sc = piece.score!, bars = barLine(sc), at = pointPlace(sc, bars, q); if (!at) return null;
  const x = bars[at.k], lead = barLead(bars, at.k), u = beatUnit(x.m), set = q.beat != null && q.beat < lead + x.len ? q.beat : null;
  let p = lead + Math.min(0.98, Math.max(0, (q.pt[0] - x.x0) / (x.x1 - x.x0))) * x.len, sure = 0.7;
  const v = notesOf === piece.id ? pageNotes.get(q.page) : null, cols = v?.heads?.length ? noteCols(v, sc, bars, at.k) : [], fit = fitRhythm(cols.map(c => c.x), x.x1, x.len, cols.map(c => c.max));
  if (fit) { const i = cols.reduce((m, c, i) => Math.abs(c.x - q.pt[0]) < Math.abs(cols[m].x - q.pt[0]) ? i : m, 0); p = lead + fit[i]; sure = 0.3; }
  const steps = (parts: number[]) => { const out: number[] = []; for (let n = 0; n * u < lead + x.len - 0.01; n++) for (const r of parts) { const b = Math.round((n + r) * u * 1e4) / 1e4; if (b >= lead - 0.01 && b < lead + x.len - 0.01) out.push(b); } return out; };
  const small = u < 1, row = steps(small ? [0] : [0, 0.5]), fine = steps(small ? [0, 0.5] : [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75]);
  const t = timeGuess(q, at.k, bars, lead), cost = (c: number) => ((c - p) / sure) ** 2 + (t ? ((c - t.b) / t.sure) ** 2 : 0) + (c / u % 1 ? 0.15 : 0);
  const guess = [...row, ...(fit && fine.includes(p) ? [p] : [])].reduce((m, c) => cost(c) < cost(m) ? c : m, row[0] ?? 0);
  return { m: x.m || '4/4', known: !!x.m, set, guess, row, fine };
}
// The beat a point's recorded time falls on, worked out from the bars around it without the point itself; null where those are
// too far from any recorded time to tell.
function timeGuess(q: Point, k: number, bars: BarSpot[], lead: number) {
  const sv = viewsOf(piece).sv, ts = sv ? ptTimes(q) : []; if (!ts.length) return null;
  const { est } = barTimes(sv!.score, viewAnchors(piece, sv!).filter(a => a.pid !== q.id), Infinity, true), len = bars[k].len;
  const near = (d: number) => [k - d, k + d].some(i => est[i]?.some(e => e.pt)), sure = near(0) || near(1) ? 0.3 : near(2) || near(3) || near(4) ? 0.6 : 0; if (!sure) return null;
  for (const e of est[k]) {
    const next = est[k + 1]?.find(o => o.t > e.t && o.t - e.t < 2 * len * e.mq), ms = next ? next.t - e.t : len * e.mq, t = ts.find(a => a.t > e.t - ms * 0.15 && a.t < e.t + ms * 1.1);
    if (t) return { b: lead + (t.t - e.t) / ms * len, sure };
  }
  return null;
}
// The times of a spot in a bar, once for each time through, from the bars as they are played.
const spotTimes = (p: { seq: BarPlay[] }, s: { k: number; f: number }) => p.seq.flatMap((x, i) => { if (x.k !== s.k) return []; const n = p.seq[i + 1], len = n?.k === x.k + 1 ? n.t - x.t : (x.end - x.t) / 1.5; return [Math.round(x.t + s.f * len)]; });
// The time of a point that has none of its own, from its beat (or the start of its bar) and the bars; null = not known.
function pointEst(q: Point): number | null {
  const p = barsPlayed(true), s = p && pointPlace(p.sc, p.bars, q); return s && !s.auto ? spotTimes(p!, s)[0] ?? null : null;
}

function setPointBeat(q: Point, b: number | null) {
  editPoints((list: Point[]) => { const o = list.find(x => x.id === q.id); if (!o) return; if (b == null) delete o.beat; else o.beat = b; });
}
// A point moved to another note no longer stands on the beat set for it.
function keepsBeat(q: Point, page: number, pt: number[]) {
  if (q.page !== page || Math.abs(q.pt[0] - pt[0]) > 0.015) return false;
  const sc = piece.score!, bars = barLine(sc); return pointPlace(sc, bars, q)?.k === pointPlace(sc, bars, { page, pt })?.k;
}

/* The menu itself: open while ptMenu names the selected point. beats: its row of beats is open; fine: with quarters and thirds. */
let ptMenu: { id: string; beats?: boolean; fine?: boolean } | null = null;
function openPtMenu(i: number) { selPoint = i; ptMenu = { id: points()[i].id }; renderDots(); updatePointsHint(); }
function closePtMenu() { ptMenu = null; scoreEl.querySelector('.ptctx')?.remove(); }
function renderPtMenu() {
  scoreEl.querySelectorAll('.ptctx').forEach((e: any) => e.remove());
  const q = ptMenu && ptOn() && selPoint != null ? points()[selPoint] : null; if (!q || q.id !== ptMenu!.id) { ptMenu = null; return; }
  const pg = pageAt(scoreEl, q.page, q.pt); if (!pg) return;
  const st = ptMenu!, x = pointBeat(q), n = selPoint! + 1, own = ptTimes(q)[0]?.t, est = own == null ? pointEst(q) : null, t = own ?? est;
  const btn = (label: string, title: string, fn: () => void, more: any = {}) => h('button', { type: 'button', class: 'btn', title, onclick: (e: UiEvent) => { e.stopPropagation(); fn(); }, ...more }, label);
  const show = (ch: Partial<typeof st>) => { ptMenu = { ...st, ...ch }; renderPtMenu(); }, close = btn('✕', tx('Close'), () => st.beats ? show({ beats: false, fine: false }) : closePtMenu(), { class: 'btn icon', 'aria-label': tx('Close') });
  let items: any[];
  if (st.beats && x) {
    const pick = (b: number | null) => { ptMenu = { id: q.id }; setPointBeat(q, b); };
    const one = (b: number) => btn(beatText(b, x.m), x.set == null && b === x.guess ? tx('Beat {b}: the app’s guess', { b: beatText(b, x.m) }) : tx('Beat {b}', { b: beatText(b, x.m) }), () => pick(b), { class: 'btn tog' + (x.set == null && b === x.guess ? ' guess' : ''), 'aria-pressed': String(x.set === b) });
    items = [btn(tx('Auto') + (x.set == null ? '' : ` (${beatText(x.guess, x.m)})`), tx('The app guesses the beat. In the middle of a bar the guess doesn’t change the times of the bars around it.'), () => pick(null), { class: 'btn tog', 'aria-pressed': String(x.set == null) }),
      h('div', { class: 'beats' + (st.fine ? ' fine' : '') }, ...(st.fine ? x.fine : x.row).map(one)),
      st.fine ? null : btn('…', tx('Smaller parts of the beat'), () => show({ fine: true }), { class: 'btn icon', 'aria-label': tx('Smaller parts of the beat') }),
      btn(x.m + (x.known ? '' : '?'), tx('The meter here'), () => toast(x.known ? tx('This bar is in {m}. You can change that on the Bar tab.', { m: x.m }) : tx('No meter is set here, so the bar is counted in 4/4. You can set it on the Bar tab.'), 5000), { class: 'btn meter' }), close];
  } else items = [
    h('b', { class: 'barnum' }, tx('Point {n}', { n })),
    t == null ? null : btn((own == null ? '~' : '') + fmt(t, true), own == null ? tx('Worked out from its beat and the bars. Go there.') : tx('Go to this time'), () => { lastUserScroll = 0; seekTo(t + 5); holdView(); highlight(true); }),
    btn(tx('Beat') + (x ? ' ' + (x.set == null ? '~' : '') + beatText(x.set ?? x.guess, x.m) : ''), tx('Set the beat this point stands on'), () => x ? show({ beats: true }) : toast(tx('Find the bars first: Detect on the Bar tab.')), { 'aria-haspopup': 'true' }),
    btn(tx('Section'), tx('Start a new section at this point'), () => {}, { 'aria-haspopup': 'true', onclick: (e: UiEvent) => { e.stopPropagation(); ($('#ptSecBtn') as any).onclick(e); } }),
    btn(tx('Remove'), tx('Remove this point'), () => $('#ptDelBtn').click(), { class: 'btn danger' }), close];
  stTap = null;   // opens at the point, not at the last tap on a staff
  placeStCtx(h('div', { class: 'stctx ptctx' + (st.beats ? ' beatbar' : ''), role: 'toolbar', 'aria-label': st.beats ? tx('Beat of point {n}', { n }) : tx('Point {n}', { n }) }, ...items), pg, q.page, q.pt[1], q.pt[1], 22, 22, q.pt[0]);
  // The notes are read in the background; the guess is shown again if they change it.
  readNotes(q.page).then(now => { if (now && ptMenu?.id === q.id) renderPtMenu(); });
}
// A right click or a long press on a number: its menu, also while the Point tools are closed. ptHeld: the click that ends the press doesn't count.
let ptHeld = false;
scoreEl.addEventListener('pointerdown', () => { ptHeld = false; }, true);
scoreEl.addEventListener('contextmenu', (e: UiEvent) => {
  const pn = e.target.closest<HTMLElement>('.pnum'); if (!pn || staffOn() || recBars() || recOn || !(ptOn() || mode === 'sync') || ptDrag?.moved) return;
  e.preventDefault(); ptHeld = true; ptDrag = null;
  const i = +pn.dataset.q!; if (!ptOn()) setTab('point'); openPtMenu(i);
});
