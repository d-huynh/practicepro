// Move per-point layouts (older pieces) onto their pages; points on the same system share one.
function migrateStaves(p: Piece) {
  let ch = false;
  for (const sc of [p?.score, p?.alt?.score]) {
    if (!sc || sc.kind === 'lyrics' || !sc.points?.some((q: Point) => q.staves)) continue;
    for (const q of sc.points) {
      if (!q.staves) continue;
      const st = q.staves.filter((s: Staff) => s && typeof s.y === 'number' && typeof s.h === 'number').map((s: Staff) => ({ c: staffKind(s), p: s.p || '', y: r3(q.pt[1] + s.y), h: r3(s.h) }));
      if (st.length) {
        const t = Math.min(...st.map((s: Staff) => s.y)), b = Math.max(...st.map((s: Staff) => s.y + s.h));
        const list = pageSystems(sc, q.page);
        const same = list.some(sy => Math.min(b, sysBot(sy)) - Math.max(t, sysTop(sy)) > (b - t) * 0.5);
        if (!same) { sc.systems = sc.systems || {}; sc.systems[q.page] = [...list, { staves: st }].sort((x, y) => sysTop(x) - sysTop(y)); }
      }
      delete q.staves; ch = true;
    }
  }
  return ch;
}
// Where a singer's staff is at a point (or any { page, pt }): { page, top, bottom } or null.
// The singer's division of a part ('1' '2' '3', 'M' mezzo, 'R' baritone, or ''): from the track's part code (S1…), else
// from Settings › My voices. A track for several divisions: the singer's own one, if it has it.
function practiceDiv(part: Parts) {
  const codes = piece ? trackParts(piece.tracks.find(x => x.id === activeTrack)) : [];
  const own = (l: string[]) => l.filter(x => x[0] === part && x.length > 1), tr = own(codes), my = own(myParts());
  return (tr.length ? my.find(c => tr.includes(c)) || tr[0] : my[0] || '').slice(1);
}
// Of the staves for the part, the one for the singer's divisi, else one for the whole part, else the first.
// Staves whose own voices hold the part first: one that took a voice only for its words (s.px) comes after.
function partStaff(l: Staff[], part: Parts, div: string): Staff | undefined {
  const o = l.filter(x => overlaps(ownP(x), part)), m = o.length ? o : l.filter(x => x.p && overlaps(x.p, part));
  return m.find(x => div && staffCodes(x).includes(part + div)) || m.find(x => staffCodes(x).includes(part)) || m[0];
}
function staffBand(q: Point, part: Parts, sc = piece?.score, div = '') {
  if (!q?.pt || q.page == null || !part) return null;
  const sy = systemAt(sc, q.page, q.pt[1], q.pt[0]);
  if (sy) { const s = partStaff(sy.staves, part, div); return s ? { page: q.page, top: r3(s.y), bottom: r3(s.y + s.h), sk: s.sk, lines: staffLines(s, q.pt[0]), lit: clearOfWords(s, sy, q.pt[0]) } : null; }
  const s = q.staves?.find(x => x.p && overlaps(x.p, part)); if (!s) return null;
  const s2 = { ...s, y: q.pt[1] + s.y };
  return { page: q.page, top: r3(s2.y), bottom: r3(s2.y + s.h), lines: staffLines(s2, q.pt[0]) };
}
// The part of a staff's band that practice lights up: it stops at the lines of words above and under the staff, which
// have a lighter highlight of their own, so the notes draw the eye first (Dan 2026-12-24). Never less than the five lines.
function clearOfWords(s: Staff, sy: StaffSystem, x: number): [number, number] {
  const at = s.sk?.[0] ?? x, [a, b] = staffLines(s, at), end = s.y + s.h; let top = s.y, bottom = end;
  for (const { l } of lyAll(sy)) {
    const y = l.y + lyRise(l, at); if (y >= end || y + l.h <= s.y) continue;
    if (y + l.h / 2 > (a + b) / 2) bottom = Math.min(bottom, Math.max(y, b)); else top = Math.max(top, Math.min(y + l.h, a));
  }
  return [r3(Math.max(s.y, top)), r3(Math.min(end, bottom))];
}
// Where a staff's five lines are (page fractions [top, bottom]): stored by Detect (s.l), else a guess: detected bands
// leave about 3.5 staff spaces above and below the 4 spaces between the lines.
// Stored lines count only while their middle is inside the band (as edited by hand); otherwise the band's middle is
// used. On a tilted scan (s.sk = [page x where the stored lines are, rise per page width]) the lines at x are shifted.
const linesOk = (s: Staff) => Array.isArray(s.l) && s.l[1] > 0 && s.l[0] + s.l[1] / 2 >= 0 && s.l[0] + s.l[1] / 2 <= s.h;
function staffLines(s: Staff, x?: number | null | undefined) {
  const l = linesOk(s) ? [s.y + s.l![0], s.y + s.l![0] + s.l![1]] : [s.y + s.h * 0.32, s.y + s.h * 0.68];
  const d = x != null && Array.isArray(s.sk) ? (x - s.sk[0]) * s.sk[1] : 0;
  return [l[0] + d, l[1] + d];
}
// After a staff is added, moved or resized by hand: look for its five lines on the page (the same reading as
// Detect) inside the band, so previews and the practice dot sit on the lines of every staff alike. A piano band
// takes both of its staves. Bands with no lines found keep valid stored lines, else use their middle.
const fillTried = new Set();
async function fillLines(n: number) {
  const list = piece?.score?.systems?.[n]; if (!list?.length || !isPages()) return;
  fillTried.add(piece.id + ':' + n);
  let r = null;
  try { r = await systemsOf(n, detectTry.get(piece.id + ':' + n) || 0); } catch { return; }
  if (!r?.systems.length || piece.score!.systems?.[n] !== list) return;
  let ch = false;
  for (const sy of list) for (const s of sy.staves) {
    // Compared at the x where the band's own place is true (s.sk), so a tilted band stays where it is drawn.
    const found = r.systems.flat().map((st: any) => { const d = s.sk && st.sk ? (s.sk[0] - st.sk[0]) * st.sk[1] : 0; return { t: st.t / r.H + d, b: st.b / r.H + d, sk: st.sk && [s.sk?.[0] ?? st.sk[0], st.sk[1]] }; });
    const inn = found.filter((f: any) => (f.t + f.b) / 2 >= s.y && (f.t + f.b) / 2 <= s.y + s.h); if (!inn.length) continue;
    const mid = s.y + s.h / 2;
    const near = inn.slice().sort((a: any, b: any) => Math.abs((a.t + a.b) / 2 - mid) - Math.abs((b.t + b.b) / 2 - mid))[0];
    const sk: Slant | undefined = near.sk || undefined;
    if (JSON.stringify(s.sk) !== JSON.stringify(sk)) { if (sk) s.sk = sk; else delete s.sk; ch = true; }
    const [A, B] = staffKind(s) === 'pf' && inn.length > 1 ? [inn[0], inn[inn.length - 1]] : [near, near];
    const l = [r3(A.t - s.y), r3(B.b - A.t)];
    if (!Array.isArray(s.l) || s.l[0] !== l[0] || s.l[1] !== l[1]) { s.l = l; ch = true; }
  }
  if (ch) { savePiece(); if (!ptDrag) renderDots(); }
}
// The current point stays a dot, but it stands for a vertical line across its system: in practice it sits on a staff
// rather than at the tapped spot (often between the staves): the middle of the singer's own staff lines, else of the
// staff nearest the tapped spot. Edit, or no staves set: the tapped spot.
function placeMarker(el: HTMLElement, cur: Anchor, sc: Score | null | undefined, band: any) {
  el.style.left = cur.pt![0] * 100 + '%'; el.style.top = markerY(cur, sc, band) * 100 + '%';
}
function markerY(cur: Anchor, sc: Score | null | undefined, band?: any) {
  let y = cur.pt![1];
  if (mode === 'practice') {
    const b = band || singerStaff(cur, sc);
    if (b?.lines) y = (b.lines[0] + b.lines[1]) / 2;
    else if (cur.pt) {
      const sy = systemAt(sc, cur.page!, y, cur.pt[0]);
      if (sy?.staves.length) y = sy.staves.map(s => staffLines(s, cur.pt![0])).map(l => [(l[0] + l[1]) / 2, Math.max(0, l[0] - y, y - l[1])]).sort((p, q) => p[1] - q[1])[0][0];
    }
  }
  return y;
}
// Edit points: the selected point also shows where practice will put it on the other staves of its system (the
// middle of each staff's lines at the same x), so a point tapped between staves can be checked for every voice.
// All staves of that system get a light highlight, so it is clear which system the point belongs to.
// Preview › Light up the lyrics (Dan 2026-12-23, remembered on this device): the words practice lights up at the point,
// by the same rules. Whose words: the voices of the track; the full mix, a track without voices, or no track = everyone's.
const ptLit = () => ls.get('ptLit');
function lightPtLyrics(pg: HTMLElement, i: number, page: number, pt: number[]) {
  const id = points()[i]?.id, a = piece.anchors, now = nowMs();
  let k = -1; a.forEach((x, j) => { if (x.pid === id && (k < 0 || Math.abs(x.t - now) < Math.abs(a[k].t - now))) k = j; });
  const cur = { page, pt, pid: id } as Anchor, part = fullMix() ? '' : normParts(playingParts().map(c => c[0]).filter(c => 'SATB'.includes(c)).join(''));
  for (const b of lyricBands(cur, piece.score, k < 0 ? now : a[k].t, k < 0 ? ptPhraseEnd(i) : phraseEnd(a, k, piece.score), { mix: !part, part }))
    showLyHl(h('div', { class: 'lyhl ptlit', 'aria-hidden': 'true' }), pg, b, b.ahead ? null : b.x ?? pt[0]);
}
function showPtGhosts(pg: any, i?: number, page?: number, pt?: number[]) {
  scoreEl.querySelectorAll(`.ptghost:not(.pall), .ptsys, .ptly, .ptlit, .pall[data-q="${i}"]`).forEach((g: HTMLElement) => g.remove());
  if (!pg || !pt) return;
  const sy = systemAt(piece.score, page!, pt[1], pt[0]); if (!sy) return;
  const c = shownCrop(page!, pg);
  for (const s of sy.staves) pg.append(h('div', { class: 'ptsys', 'data-q': i, 'data-p': s.p || 'acc', 'aria-hidden': 'true', style: `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;top:${s.y * 100}%;height:${s.h * 100}%` + lySkew(s, pg, c.l, c.r) }));
  if (ptOn() && ptLit()) lightPtLyrics(pg, i!, page!, pt);
  if (!ls.get('ptPreview')) return;
  if (ptOn()) showPtLyrics(pg, i, sy, c);
  ghostsFor(pg, i!, page!, pt, sy, '');
}
// Its lines of text too, boxed and labelled with who sings them like in Edit › Systems, but only to look at. The
// labels go to the right of the words when there is room: points at the start of a system would cover them on the left.
function showPtLyrics(pg: HTMLElement, i: number | undefined, sy: StaffSystem, c: Crop) {
  for (const { l, k } of lyAll(sy)) {
    const [x0, x1] = lySpan(l, c), secs = lySecs(sy, k, l, c), w = Math.max(0.001, x1 - x0), at = (x: number) => ((x - x0) / w * 100).toFixed(2) + '%';
    pg.append(h('div', { class: 'ptly' + (k === '' ? ' all' : '') + (secs.some(x => !x.ps) ? ' noparts' : ''), 'data-q': i, 'aria-hidden': 'true', style: lyBox(l, pg, x0, x1) },
      ...secs.map(x => h('span', { class: 'lyps' + (x.auto ? ' auto' : '') + (x.ps ? '' : ' none') + (x.ps && x.ps !== 'SATB' ? ' p' + x.ps : ''), style: secs.length === 1 && x1 < c.r - 0.06 ? 'left:calc(100% + 3px)' : x.i || x0 < c.l + 0.06 ? `left:calc(${at(x.a)} + 3px)` : 'right:calc(100% + 3px)' }, secPN(x) + (l.v?.length && !x.i ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : ''))),
      ...secs.slice(1).map(x => h('span', { class: 'lydiv', style: `left:${at(x.a)}` }))));
  }
}
// Where a point sits in the words can be moved by hand (Dan 2026-12-26, PDF-10): q.lx = [[y, x], …], one for each line
// moved. y = the middle of that line, x = the new spot (page fractions). It counts for the box it was set in, so it
// outlives a new detection, but not a point moved further than to the next word or to another system.
const lxHolds = (q: Point, page: number, pt: number[], sc = piece?.score) => q.page === page && Math.abs(q.pt[0] - pt[0]) <= 0.04 && systemAt(sc, page, q.pt[1], q.pt[0]) === systemAt(sc, page, pt[1], pt[0]);
function lxLine(sy: StaffSystem, c: Crop, [y, x]: number[]) {
  let best = null, bd = Infinity;
  for (const { l } of lyAll(sy)) {
    const dy = Math.abs(lyMid(l) - y); if (dy > l.h * 0.6) continue;
    const [a, b] = lySpan(l, c), d = Math.max(0, a - x, x - b) + dy; if (d < bd) { bd = d; best = l; }
  }
  return best;
}
const lxOf = (q: Point | undefined, sy: StaffSystem, l: WordLine, c: Crop) => q?.lx?.find(e => lxLine(sy, c, e) === l)?.[1];
// The spot on a line of words for a point at x: set by hand, else the start of the word there; none = the point's own x.
const lyricX = (q: Point | undefined, sy: StaffSystem, l: WordLine, c: Crop, x: number): number | null => lxOf(q, sy, l, c) ?? wordAt(l.w, x)?.[0] ?? null;
// A handle that would sit under the point's number stands left of it, with a line to its triangle.
function clearOfNumber(pg: HTMLElement, x: number, l: WordLine, pt: number[]) {
  const dx = (x - pt[0]) * pg.offsetWidth, dy = (lyMid(l) + lyRise(l, x) - pt[1]) * pg.offsetHeight;
  return Math.abs(dy) < 30 && dx > -17 && dx < 48 ? `;--far:max(0px, ${((x - pt[0]) * 100).toFixed(2)}% + 19px)` : '';
}
// The preview markers of one point: the middle of each sung staff's lines at its x, and the triangle on each line of text.
function ghostsFor(pg: HTMLElement, i: number, page: number, pt: number[], sy: StaffSystem, cls: string) {
  const sung = sy.staves.filter((s: Staff) => s.p), list = sung.length ? sung : sy.staves;
  // Staves set before the lines were stored (or edited since): look them up once per page.
  if (!ptDrag && sy.staves.some((s: Staff) => !linesOk(s) || !s.sk) && !fillTried.has(piece.id + ':' + page)) fillLines(page);
  for (const s of list) {
    const l = staffLines(s, pt[0]), y = (l[0] + l[1]) / 2;
    pg.append(h('span', { class: 'ptghost' + cls, 'data-q': i, 'data-p': s.p || 'acc', 'data-v': s.p && !cls ? staffVoices(s) : '', title: tx('Where point {n} sits on each staff in practice', { n: i + 1 }), style: `left:${pt[0] * 100}%;top:${y * 100}%` }));
  }
  const c = cropOf(piece.score, page), q = points()[i], held = q && lxHolds(q, page, pt) ? q : undefined;
  for (const [j, { l }] of lyAll(sy).entries()) {
    const [a, b] = lyReach(l, c); if (pt[0] < a - 0.02 || pt[0] > b + 0.01) continue;
    const x = lyricX(held, sy, l, c, pt[0]) ?? pt[0], place = `left:${x * 100}%;top:${(l.y + l.h / 2 + lyRise(l, x)) * 100}%`;
    // The selected point's triangles have a handle, to move them sideways.
    pg.append(cls ? h('span', { class: 'ptghost lytri' + cls, 'data-q': i, 'aria-hidden': 'true', style: place })
      : h('button', { type: 'button', class: 'ptghost lytri lxgrip', 'data-q': i, 'data-l': j, 'aria-label': tx('Lyrics position of point {n}', { n: i + 1 }), title: tx('Drag left or right to move the lyrics position'), style: place + clearOfNumber(pg, x, l, pt) }));
  }
}
// Edit points, "All points" on (remembered on this device): every point shows its preview, fainter than the selected one's.
const ptPrevAll = () => ls.get('ptPrevAll');
function showAllGhosts(pts: Point[]) {
  scoreEl.querySelectorAll('.pall').forEach((g: HTMLElement) => g.remove());
  if (!ptOn() || !ptPrevAll()) return;
  pts.forEach((q: Point, i) => {
    if (i === selPoint && ls.get('ptPreview')) return;
    const pg = pageAt(scoreEl, q.page, q.pt); if (!pg || !q.pt) return;
    const sy = systemAt(piece.score, q.page, q.pt[1], q.pt[0]); if (sy) ghostsFor(pg, i, q.page, q.pt, sy, ' pall');
  });
}
// Experiment (Settings › Advanced, on by default): in practice, follow scrolls so the singer's own staff at the
// current point is in view and gets a thin highlight. Spots with no staves, or no staff for the part, follow as before.
const staffFollowOn = () => ls.get('staffFollow') && mode === 'practice';
function curStaff(cur: Anchor, sc: Score | null | undefined) { return staffFollowOn() ? singerStaff(cur, sc) : null; }
// The point an anchor belongs to: by its id, else the one at its spot.
const pointOf = (a: Anchor, pts: Point[]) => (a.pid && pts.find(x => x.id === a.pid)) || pts.find(x => x.page === a.page && Math.abs(x.pt[0] - a.pt![0]) < 0.005 && Math.abs(x.pt[1] - a.pt![1]) < 0.005);
function singerStaff(cur: Anchor, sc: Score | null | undefined) {
  if (!cur?.pt || cur.page == null || !sc || sc.kind === 'lyrics') return null;
  const pts = sc.points || [];
  const q: any = pointOf(cur, pts) || cur;
  const part = practicePart(); return staffBand(q, part, sc, practiceDiv(part));
}
// The verse's line of words: its band, and a small triangle pointing at the current point's spot on it.
function showLyHl(el: HTMLElement, pg: HTMLElement, band: any, x: number | null) {
  showStaffHl(el, pg, band);
  if (band) { el.style.left = band.l != null ? band.l * 100 + '%' : ''; el.style.right = band.r != null ? (1 - band.r) * 100 + '%' : ''; }
  if (band && x != null) el.style.setProperty('--tx', (band.l != null ? (x - band.l) / Math.max(0.01, band.r - band.l) : x) * 100 + '%');
  el.classList.toggle('tri', !!band && x != null); el.classList.toggle('bare', !!band?.bare);
}
// One band per line of words being sung; els = the pane's band elements, reused.
function showLyHls(els: HTMLElement[], pg: HTMLElement, bands: any[], x: number | undefined) {
  while (els.length < bands.length) els.push(h('div', { class: 'lyhl' }));
  els.forEach((el: HTMLElement, i) => showLyHl(el, pg, bands[i] || null, bands[i]?.ahead ? null : bands[i]?.x ?? x));
}
function showStaffHl(el: HTMLElement, pg: HTMLElement, band: any) {
  if (!band || !pg) { el.remove(); return; }
  if (el.parentNode !== pg) pg.append(el);
  const [top, bottom] = band.lit || [band.top, band.bottom];
  el.style.top = top * 100 + '%'; el.style.height = (bottom - top) * 100 + '%';
  const v = lyTilt(band, pg, band.l ?? 0, band.r ?? 1); el.style.transform = v?.t || ''; el.style.transformOrigin = v?.o || '';
}
let staffHlEl: any = null, compStaffHlEl: any = null; const lyHlEls: any = [], compLyHlEls: any = [];
// The verse being sung (0 = first): the verse picked for a one-verse track, else, when the audio holds every verse,
// the place of the current lyric line's section among the sections of that name ([Verse 1], [Verse 2] …).
function verseNow(t: number) {
  const vc = verses(); if (!vc) return piece?.verse || 0;
  if (vc.vi.count > 1) return vc.v;
  const an = piece.score?.kind === 'lyrics' ? piece.anchors : piece.alt?.anchors || [];
  let line = null; for (const a of an) { if (a.t > t) break; if (a.line != null) line = a.line; }
  const b = line != null ? vc.vi.blockOfLine.get(line) : null; if (!b) return 0;
  const stem = (x: any) => x.name ? secStem(x.name) : '';
  return Math.max(0, vc.vi.blocks.filter((x: any) => !x.virtual && stem(x) === stem(b)).indexOf(b));
}
// Practice: the printed line of words for the current verse on the singer's staff (or the system's shared
// lines), from Detect (staff.ly / system.ly). One line only: it is every verse's. More lines than verses sung: none.
// The word (syllable) of a detected line of text that a point at x belongs to: the one under it, else the first that
// starts a little after it (points often sit just before the note), else the nearest. w = [[left, right], …].
// A line of text on a tilted scan (l.sk = [page x where l.y is true, rise per page width], as on staves):
// how far it is lower at x, and the CSS that tilts its box (the page's shape turns the rise into an angle).
const lyRise = (l: { sk?: Slant }, x: number | null) => Array.isArray(l?.sk) && x != null ? (x - l.sk[0]) * l.sk[1] : 0;
function lyTilt(l: { sk?: Slant }, pg: HTMLElement, x0: number, x1: number) {
  if (!Array.isArray(l?.sk) || !l.sk[1]) return null;
  const r = pg?.offsetWidth ? pg.offsetHeight / pg.offsetWidth : 1.414;
  return { t: `skewY(${(Math.atan(l.sk[1] * r) * 180 / Math.PI).toFixed(3)}deg)`, o: `${((l.sk[0] - x0) / (x1 - x0) * 100).toFixed(2)}% 50%` };
}
const lySkew = (l: { sk?: Slant }, pg: HTMLElement, x0: number, x1: number) => { const v = lyTilt(l, pg, x0, x1); return v ? `;transform:${v.t};transform-origin:${v.o}` : ''; };
function wordAt(w: number[][] | undefined, x: number) {
  if (!w?.length) return null;
  return w.find(([p, q]) => x >= p - 0.003 && x <= q + 0.003) || w.find(([p]) => p > x && p - x < 0.04)
    || w.filter(([p, q]) => Math.abs((p + q) / 2 - x) < 0.05).sort((A, B) => Math.abs((A[0] + A[1]) / 2 - x) - Math.abs((B[0] + B[1]) / 2 - x))[0] || null;
}
/* Voice parts of a line of text (Dan 2026-12-21): the words under or between staves can be for any mix of parts, and
   the parts can change along the line. l.ps = parts ('SATB' = All); absent = automatic: the parts of the staff it
   belongs to, the system's line = every part of the system. l.sp = [{ x, ps }]: from page x on (to the next split)
   the line is sung by ps. l.x0 / l.x1: the box covers only that part of the width (page fractions; absent = the
   margins). l.v = [verse numbers] the line holds; absent = by order (top line = verse 1). */
const sysParts = (sy: StaffSystem) => normParts(sy.staves.map((s: Staff) => ownP(s)).join(''));
// Old data (v2026.12.21-1918 only): voices a staff took from its words (s.px). ownP = the staff's own voices.
const ownP = (s: Staff) => s?.px ? normParts([...(s.p || '')].filter(c => !s.px!.includes(c)).join('')) : (s?.p || '');
// Automatic parts. A staff's line: that staff's voices. The system's line: every voice of the system, unless words sit
// in more than one gap (e.g. words between S+A and T+B and words under T+B, Dan's "Friend Like Me"): then each line
// is guessed to be for the staves above it, back to the previous gap with words (the line under S+A and T+B → T+B).
const lyGap = (sy: StaffSystem, l: WordLine) => { const mid = l.y + l.h / 2; let a = -1; sy.staves.forEach((s: Staff, i) => { if (s.y + s.h / 2 < mid) a = i; }); return a; };
// Dan 2026-12-21: a staff two voices share (S+A, T+B …) with words both above and below its lines: the upper voice
// sings the words above, the lower voice the words below. A line counts for the staff that owns it (inside its band,
// or found under it), for a staff whose band it sits in, and a system's line for the first staff (above it) or the
// last (below it). Follows ownership, so it sorts again when staves are moved or resized. Not for lines whose owner
// was picked by hand (l.own): those keep the owner's parts.
const lyMid = (l: WordLine) => l.y + l.h / 2;
const staffMid = (s: Staff, x?: undefined) => { const [a, b] = staffLines(s, x); return (a + b) / 2; };
function lyStaffOf(sy: StaffSystem, o: any) {
  const m = lyMid(o.l), st = sy.staves;
  if (o.k !== '') return o.k;
  const k = st.findIndex((s: Staff) => m >= s.y && m <= s.y + s.h); if (k >= 0) return k;
  if (m < staffMid(st[0])) return 0;
  return m > staffMid(st[st.length - 1]) ? st.length - 1 : -1;
}
function splitPart(sy: StaffSystem, l: WordLine) {
  if (!l || l.own || !sy?.staves?.length) return null;
  const all = lyAll(sy), me = all.find(o => o.l === l); if (!me) return null;
  const k = lyStaffOf(sy, me), s = sy.staves[k], p = normParts(ownP(s)); if (p.length !== 2) return null;
  const side = (x: any) => lyMid(x) < staffMid(s, x.sk?.[0]) ? 0 : 1;
  const sides = new Set(all.filter(o => !o.l.own && lyStaffOf(sy, o) === k).map(o => side(o.l)));
  // Never at the same time (an echo above the staff, then more words below it): for both voices.
  if (sides.size === 2 && !all.some(o => o.l !== l && !o.l.own && lyStaffOf(sy, o) === k && side(o.l) !== side(l) && beside(o.l, l))) return null;
  return sides.size === 2 ? p[side(l)] : null;
}
// Words above their own staff's lines leave the line beside them in the gap to everyone, unless both are sung at once.
const beside = (x: WordLine, l: WordLine) => { const a = (o: WordLine) => o.x0 ?? o.w?.[0]?.[0] ?? 0, b = (o: WordLine) => o.x1 ?? o.w?.at(-1)?.[1] ?? 1; return a(x) < b(l) && a(l) < b(x); };
// Verses between two staves stay everyone's when the lower staff has words of its own only for a part of the way: an echo, or
// a bass that goes on alone (Dan 2026-12-28). How much of line l those words (own) cover.
const isEcho = (own: WordLine[], l: WordLine) => {
  const s = (o: WordLine) => [o.w?.[0]?.[0] ?? o.x0 ?? 0, o.w?.at(-1)?.[1] ?? o.x1 ?? 1], [a, b] = s(l);
  return own.length > 0 && own.reduce((n, o) => { const [p, q] = s(o); return n + Math.max(0, Math.min(b, q) - Math.max(a, p)); }, 0) < (b - a) * 0.6;
};
function autoParts(sy: StaffSystem, k: LineOwner, l: WordLine) {
  const one = splitPart(sy, l); if (one) return one;
  if (k !== '') return ownP(sy.staves[k]) || sysParts(sy);
  const all = sysParts(sy); if (!l || sy.staves.filter((s: Staff) => ownP(s)).length < 2) return all;
  const at = lyGap(sy, l), verses = sy.ly!.filter(x => lyGap(sy, x) === at).length > 1, echo = (s: Staff, i: number) => verses && i === at + 1 && isEcho(s.ly || [], l);
  const gaps = [...new Set([...(sy.ly || []).map(x => lyGap(sy, x)), ...sy.staves.flatMap((s: Staff, i) => !echo(s, i) && s.ly?.some(x => lyMid(x) > staffMid(s) || beside(x, l)) ? [i] : [])])].sort((a, b) => a - b);
  if (gaps.length < 2) return all;
  const g = Math.max(0, at), prev = gaps.filter(x => x < g).pop() ?? -1;
  return normParts(sy.staves.slice(prev + 1, g + 1).map((s: Staff) => ownP(s)).join('')) || all;
}
const lyBase = (sy: StaffSystem, k: LineOwner, l: any) => l.ps != null ? l.ps : autoParts(sy, k, l);
// Who sings words, as part codes (Dan 2026-12-26: S1, S2 …). As on staves, vs is there only when ps, its letters (all that older
// versions read), can't say it, and counts only while it fits ps.
const lineCodes = (o: { ps?: Parts; vs?: string[] }): string[] => o.vs?.length && normParts(o.vs.map(c => c[0])) === normParts(o.ps || '') ? o.vs : [...(o.ps || '')];
function setLineCodes(o: { ps?: Parts; vs?: string[] }, codes: string[]) { const l = sortParts(codes); o.ps = normParts(l.map(c => c[0])); if (l.some(c => c.length > 1)) o.vs = l; else delete o.vs; }
// Automatic words of a divided staff (S1) are for that division.
function autoCodes(sy: StaffSystem, k: LineOwner, ps: Parts) { const l = k === '' ? [] : staffCodes(sy.staves[k]).filter(c => ps.includes(c[0])); return l.some(c => c.length > 1) ? l : undefined; }
// Their name on the page: S+A, S1, All.
const secPN = (s: { ps?: Parts; vs?: string[] }) => { const l = lineCodes(s); return l.some(c => c.length > 1) ? l.map(partShort).join('+') : lyPN(s.ps || ''); };
const autoPN = (sy: StaffSystem, k: LineOwner, l: WordLine) => { const ps = autoParts(sy, k, l); return secPN({ ps, vs: autoCodes(sy, k, ps) }); };
// The box's ends: set by hand (x0 / x1), else on the right the end of the last word's bar (l.be, 23i), else hugging the detected words (Dan 2026-12-21: handles close to the
// actual text), else the margins. lyReach: how far a point may sit and still use the line: only ends set by hand
// limit it (a melisma often runs past the last syllable).
const LY_PAD = 0.008;
// A held note's line after the last word, or before the first (held from the system above), is part of the box (l.ext).
const lySpan = (l: any, c: Crop) => [l.x0 ?? (l.w?.length ? Math.max(c.l, Math.min(l.w[0][0], l.ext?.[0] ?? 1) - LY_PAD) : c.l), l.x1 ?? (l.w?.length ? Math.min(c.r, l.be || Math.max(l.w[l.w.length - 1][1], l.ext?.[1] ?? 0) + LY_PAD) : c.r)];
const lyReach = (l: WordLine, c: Crop) => [l.x0 ?? c.l, l.x1 ?? c.r];
// The line's sections, left to right: { i, a, b, ps, vs, auto } (i 0 = from the start of the box; i ≥ 1 = l.sp[i - 1]).
function lySecs(sy: StaffSystem, k: any, l: WordLine, c: Crop) {
  const [a, b] = lySpan(l, c), ps = lyBase(sy, k, l), out = [{ i: 0, a, b, ps, vs: l.ps == null ? autoCodes(sy, k, ps) : l.vs, auto: l.ps == null }];
  (l.sp || []).forEach((s: any, i: number) => { if (s.x <= a || s.x >= b) return; out[out.length - 1].b = s.x; out.push({ i: i + 1, a: s.x, b, ps: s.ps || '', vs: s.vs, auto: false }); });
  return out;
}
const lyAll = (sy: StaffSystem) => [...(sy.ly || []).map((l: WordLine, j: number) => ({ l, k: '', j })), ...sy.staves.flatMap((s: Staff, k: LineOwner) => (s.ly || []).map((l: WordLine, j: number) => ({ l, k, j })))].sort((a, b) => a.l.y - b.l.y);
// Show › Color all lyrics: one stripe per voice that sings a section, the highest voice on top;
// words for everyone have one color of their own (four stripes on most lines would be too busy).
const lyStripes = (p: Parts) => { const v = normParts(p) === 'SATB' ? ['All'] : [...normParts(p)]; return `linear-gradient(${v.map((c, i) => `var(--ly${c}) ${(i / v.length * 100).toFixed(2)}% ${((i + 1) / v.length * 100).toFixed(2)}%`).join(',')})`; };
const lyPN = (p: Parts) => p === 'SATB' ? tx('All') : p ? partsLabel(p) : '?';
// Every line of words the singer sings at the current point (Dan 2026-12-22): one per place in the system (above, between
// or under the staves) and voices, so a line for S+A and one for S alone both light up; of several verses, the current one.
// With the full mix or All parts, every part's lines, but only their triangles in practice.
// endX = where the next point sits on this system (1 = none, up to the system's end): boxes (or sections of a split box)
// that start between the current point and that one light up too (Dan 2026-12-23), without the triangle.
// Setting lyrSystem (Dan 2026-12-25, on by default): in practice, all the singer's words of the system at once instead.
// who: whose lines, when not the singer's: { mix: everyone's, part: voices } (Edit).
function lyricBands(cur: Anchor, sc: Score | null | undefined, t: number, endX: number | null = null, who?: { mix: boolean; part: Parts }) {
  if (!cur?.pt || cur.page == null || !sc || sc.kind === 'lyrics' || (mode !== 'practice' && !who)) return [];
  const sy = systemAt(sc, cur.page, cur.pt[1], cur.pt[0]); if (!sy) return [];
  const x0 = cur.pt[0], c = cropOf(sc, cur.page), mix = who ? who.mix : fullMix(), part = who ? who.part : mix ? '' : practicePart(), div = practiceDiv(part), full = sysParts(sy) || 'SATB';
  const own = pointOf(cur, sc.points || []), held = own && lxHolds(own, cur.page, cur.pt, sc) ? own : undefined;
  const all = lyAll(sy), sings = (s: { ps: Parts; vs?: string[]; auto?: boolean }) => overlaps(s.ps || full, part || full) && !otherHalf(s);
  // Words set by hand for the other half of a divided voice (S2, for a Soprano 1).
  const otherHalf = (s: { ps: Parts; vs?: string[]; auto?: boolean }) => { if (s.auto || !part || !/^[12]$/.test(div)) return false; const l = lineCodes(s).filter(c => c[0] === part); return l.length > 0 && l.every(c => /^.[12]$/.test(c) && c[1] !== div); };
  // The section of a line sung at page x. One that starts right after a point has begun there, like a box (points sit
  // just before the note), unless only the section before it is the singer's. slack = 0: exactly at x.
  const secAt = (o: any, x: number, slack: number) => {
    const ss = lySecs(sy, o.k, o.l, c), i = ss.findIndex(s => x < s.b), s = ss[i < 0 ? ss.length - 1 : i], n = i < 0 ? null : ss[i + 1];
    return n && n.a - x <= slack && (sings(n) || !sings(s)) ? n : s;
  };
  // Box o is over at x: its words have ended and box q, further right in the same row, has begun.
  const over = (o: any, q: any, x: number) => {
    const a = lySpan(q.l, c)[0], [oa, ob] = lyWordSpan(o.l, c);
    return a > oa && a >= ob - 0.01 && x >= a - 0.02 && Math.abs(lyMid(o.l) + lyRise(o.l, a) - lyMid(q.l) - lyRise(q.l, a)) < Math.min(o.l.h, q.l.h) / 2;
  };
  // The lines sung at page x: those whose box reaches it (a little slack: points sit just before the note).
  const linesAt = (x: number, slack = 0.02, any = mix): any[] => {
    const here = all.filter(o => { const [a, b] = lyReach(o.l, c); return x >= a - 0.02 && x <= b + 0.01; });
    const pt = (o: any) => secAt(o, x, slack).ps, codes = (o: any) => lineCodes(secAt(o, x, slack));
    let mine: any[];
    if (any) mine = here;   // every part's words
    else if (part) {
      mine = here.filter(o => { const s = secAt(o, x, slack); return overlaps(s.ps, part) && !otherHalf(s); });
      // Words for everyone and words of the singer's own staff: its own where it has some, else everyone's.
      const auto = (o: any) => o.l.ps == null && !o.l.sp, common = mine.filter(o => o.k === '' && auto(o)), own = mine.filter(o => o.k !== '' && auto(o));
      if (common.length && own.length) { const on = own.filter(o => { const [a, b] = lyWordSpan(o.l, c); return x >= a - 0.02 && x <= b + 0.01; }), off = on.length ? common : own; mine = mine.filter(o => !off.includes(o) && (!own.includes(o) || on.includes(o))); }
      // Old layouts: words detected under one staff only were everyone's.
      if (!mine.length && all.every(o => o.l.ps == null && !o.l.sp) && new Set(all.map(o => o.k)).size === 1) mine = here;
      // Of divisi staves and words, the singer's.
      const dvOf = (o: any) => codes(o).filter(c => c[0] === part && c.length > 1).map(c => c[1]).join('');
      if (mine.some(o => dvOf(o))) { const m = mine.filter(o => !dvOf(o) || !!div && dvOf(o).includes(div)); mine = m.length ? m : mine.filter(o => dvOf(o) === dvOf(mine[0])); }
    } else {
      const shared = here.filter(o => [...full].every(ch => pt(o).includes(ch)));
      mine = shared.length ? shared : new Set(here.map(o => o.k)).size === 1 ? here : [];
    }
    mine = mine.filter(o => !mine.some(q => q !== o && over(o, q, x)));
    // Two voices on one staff with words of their own only here and there ("dat dat" above the alto's words): where the
    // singer's own have none, the staff's other words are for both.
    const on = (o: any) => { const [a, b] = lyWordSpan(o.l, c); return x >= a - 0.02 && x <= b + 0.01; };
    if (!mix && part.length === 1 && mine.length && !mine.some(on)) {
      const both = here.filter(o => { if (o.l.ps != null || o.l.sp || !on(o) || !splitPart(sy, o.l)) return false; const k = lyStaffOf(sy, o); return ownP(sy.staves[k]).includes(part); });
      if (both.length) mine = both;
    }
    // The verse: a line numbered for it, else the unnumbered lines by order (one line = every verse).
    const v = verseNow(t) + 1, places = new Map();
    for (const o of mine) { const g = lyGap(sy, o.l) + codes(o).join(''); places.set(g, [...(places.get(g) || []), o]); }
    return [...places.values()].map(ls_ => {
      const rest = ls_.filter((o: any) => !o.l.v?.length);
      return ls_.find((o: any) => o.l.v?.includes(v)) || (rest.length === 1 && ls_.length === 1 ? rest[0] : rest[v - 1 - ls_.filter((o: any) => o.l.v?.length && Math.min(...o.l.v) < v).length]);
    }).filter(Boolean);
  };
  const band = (hit: any, x: number, ahead: boolean) => {
    const l = hit.l, at = secAt(hit, x, ahead ? 0 : 0.02), sec = sings(at) ? at : { a: lySpan(l, c)[0], b: lySpan(l, c)[1] };
    // Generously taller than the detected line (its soft edges fade out), so tall letters and descenders sit inside.
    // The triangle points at the spot set by hand, else at the word the point sits over (detected words), else at the point itself.
    const near = ahead ? null : lyricX(held, sy, l, c, x), [a, b] = lySpan(l, c), part1 = l.sp?.length || l.x0 != null || l.x1 != null;
    const pad = l.h * 0.55; return { top: l.y - pad, bottom: l.y + l.h + pad, x: near, ahead, sk: l.sk, ...(part1 && { l: Math.max(a, sec.a), r: Math.min(b, sec.b) }) };
  };
  // Everyone's words at once (the full mix, All parts, or no voice picked): lighting them all up distracts, so only the triangles
  // show where each line of words is (Dan 2026-12-29).
  if (!who && (mix || !part)) return linesAt(x0, 0.02, true).map(o => ({ ...band(o, x0, false), bare: true }));
  const now = linesAt(x0), out = now.map(o => band(o, x0, false));
  if (!who && ls.get('lyrSystem')) {
    // Where the upper voice's own words sit in the middle of the words it shares, the shared ones count by any of their words.
    const shared = (o: any) => o.l.ps == null && !o.l.sp && (o.k === '' || !!splitPart(sy, o.l)) && (o.l.w || []).some(([p, q]: number[]) => linesAt((p + q) / 2, 0).includes(o));
    for (const o of all) {
      const cur = now.includes(o) ? secAt(o, x0, 0.02) : null; if (cur && !sings(cur)) continue;   // lit as a whole already
      for (const s of lySecs(sy, o.k, o.l, c)) {
        if (cur?.i === s.i) continue;
        const mid = (s.a + s.b) / 2;
        if (sings(s) && linesAt(mid, 0).includes(o) || shared(o)) out.push(band(o, mid, true));
      }
    }
    return out;
  }
  if (endX == null) return out;
  // Judged at the middle of each box, so that side by side they don't count as verses of each other. One that starts
  // right at the next point (same slack as above) waits for it.
  for (const o of all) lySecs(sy, o.k, o.l, c).forEach((s, i) => {
    const a = i ? s.a : lyReach(o.l, c)[0], mid = (Math.max(a, s.a) + s.b) / 2;
    if (a - 0.02 <= x0 || a >= endX - 0.02 || !sings(s)) return;
    if (linesAt(mid, 0).includes(o)) out.push(band(o, mid, true));
  });
  return out;
}
let staffEdit = false;
const staffOn = () => staffEdit && (mode === 'points' || mode === 'sync') && isPages();
function setPtEdit(on: boolean) { ptEdit = on; if (on) staffEdit = false; setMode(mode, true); }
// What shows of a page: a cropped page itself reaches past it, under its neighbours.
const clipOf = (pg: HTMLElement) => pg.closest<HTMLElement>('.pclip') || pg;
// The page most in view, and the spot (fraction of its height) in the middle of the view.
function pageInView() {
  const box = main.getBoundingClientRect(), mid = (box.top + box.bottom) / 2;
  const line = lineIn(main);   // the system in the middle
  if (line) { const s = line.strips.find(s => line.x <= s.at + s.w + LINE_GAP / 2) || line.strips.at(-1)!; return { n: s.n, y: (s.t0 + s.b0) / 2 }; }
  let best = null, bv = -1;
  for (const pg of scoreEl.querySelectorAll('.page')) {
    const r = pg.getBoundingClientRect(), q = clipOf(pg).getBoundingClientRect(), v = sideOn() || isRow(scoreEl) ? Math.round((Math.min(q.right, box.right) - Math.max(q.left, box.left)) / q.width * 50) : Math.min(q.bottom, box.bottom) - Math.max(q.top, box.top);   // side by side: the first one that shows whole
    if (v > bv) { bv = v; best = { n: +pg.dataset.p, y: Math.min(0.9, Math.max(0.1, (mid - r.top) / r.height)) }; }
  }
  return best;
}
// A new system: a treble staff (S A) and a bass staff (T B) around y; add more with the + buttons.
function defaultSystem(y: number) {
  const h = 0.035, gap = 0.05, tot = 2 * h + gap, top = Math.min(Math.max(y - tot / 2, 0.01), 0.99 - tot);
  return { staves: [{ c: 'tr', p: 'SA', y: r3(top), h }, { c: 'ba', p: 'TB', y: r3(top + h + gap), h }] };
}
// Full screen while editing points or staves: the PDF pane gets the whole window (header, text pane, player bar hidden).
// Only the app's own panels; the view keeps its spot. Crop keeps it (Dan 2026-12-28); leaving Edit ends it.
let pdfFull = false, fullDock = false;
// Toggles `cls` on #pieceView, keeping the same part of the page at the pane's top left as it grows or shrinks.
function applyFullClass(cls: string, on: boolean) {
  const pv = $('#pieceView'); if (pv.classList.contains(cls) === on) return false;
  // Continuous view keeps its own place when the pane changes (sizeLine).
  const at = () => { if (lineIn(main)) return; const r = main.getBoundingClientRect(); for (const pg of main.querySelectorAll('.page[data-p]') as NodeListOf<HTMLElement>) { const e = pg.getBoundingClientRect(); if (showsIn(pg, r)) return { pg, r, e }; } };
  const a = at(), fy = a && (a.r.top - a.e.top) / a.e.height, fx = a && (a.r.left - a.e.left) / a.e.width;
  pv.classList.toggle(cls, on);
  if (a) { const r = main.getBoundingClientRect(), e = a.pg.getBoundingClientRect(); main.scrollTop += e.top + fy! * e.height - r.top; main.scrollLeft += e.left + fx! * e.width - r.left; }
  if (pdfDoc) drawPdfPages(++renderToken);   // the page is wider or narrower now: sharp canvases at the new size
  return true;
}
// While timing the dock with playback and timing controls stays, since timing needs it: with no tab open, or while recording
// (Dan 2026-12-28). It then stays until full screen ends, so that the record button can be tapped again.
function syncPdfFull() {
  const edit = !!activeTab() && mode === 'sync' || staffOn() || mode === 'crop';
  if (!ctxOn() && mode !== 'crop') pdfFull = false;
  fullDock = pdfFull && (fullDock || recording());
  const bare = edit && (mode === 'crop' || !fullDock);
  const ch = [applyFullClass('pdffull', pdfFull && bare), applyFullClass('pdffull-pr', pdfFull && !bare)];
  if (!ch.some(Boolean)) return;
  const l = tx(pdfFull ? 'Leave full screen' : 'Full screen');
  for (const el of [$('#ptFullBtn'), $('#crFullBtn')]) { el.setAttribute('aria-pressed', String(pdfFull)); el.setAttribute('aria-label', l); el.title = l; }
}
function syncPdfBar() {
  const st = staffOn();
  syncPdfFull();
  main.classList.toggle('ptedit', ptOn()); if (!ptOn()) { ptAdd = false; main.classList.remove('ptadd'); }
  syncCropRow();
  $('#pdfBar').hidden = !(ctxOn() || mode === 'crop');
  main.classList.toggle('stedit', st);
  // Show: what is switched off in this tab. Of the lyrics boxes the picked one stays (Dan 2026-12-28).
  for (const k of ['clef', 'lyr', 'bars', 'staff', 'lybox']) main.classList.toggle('sthide-' + k, st && !stShow(k));
  main.classList.toggle('lyrfill', st && stShow('fill'));
  // Dan 2026-12-23: the staves are only a faint background while something else is edited.
  main.classList.toggle('stfaint', st && staffTab !== 'systems');
  main.classList.toggle('barsview', barsView()); main.classList.toggle('timedpts', timedPts());
  main.classList.toggle('lyronly', lyricsTab());   // Lyrics: only the boxes of words can be picked
  main.classList.toggle('stdraw', st && stDraw); main.classList.toggle('barcut', st && barCut);
  updatePointCtx();
}
// Systems › Detect reads the page in view; pressed again on that page it tries looser settings.
function syncDetectBtn() {
  const b = $('#stDetectBtn');
  // With a staff picked, the button re-detects that staff's system.
  if (stSel && stSel.j == null && stSelEl()) { setTool(b, tx('Re-detect'), 'wand', tx('Re-detect system')); b.title = tx('Detect the picked system again'); return; }
  const v = pageInView(); if (!v) return;
  const again = detectTry.has(piece.id + ':' + v.n);
  // Several pages: a menu asks which ones.
  const many = pageNums().length > 1;
  setTool(b, many ? tx('Detect') + ' ▾' : again ? tx('Retry') : tx('Detect'), 'wand', again && !many ? tx('Try again') : tx('Detect systems'));
  b.title = pageLocked(v.n) ? tx('Unlock the page to detect it again') : again ? tx('Detect the staves on this page again, with looser settings') : tx('Find the staves on this page');
}
let ctxRaf = 0;
main.addEventListener('scroll', () => { if (ctxRaf || !ctxOn()) return; ctxRaf = requestAnimationFrame(() => { ctxRaf = 0; if (piece) { updatePointCtx(); placeLySel(); } }); }, { passive: true });
// Show, remembered for each tab (Dan 2027-01-02; SHOW in settings.js has the defaults): 'clef' (staff labels), 'lyr' (labels of the
// lines of text), 'bars' (bar numbers), 'allbars' (the number of every bar), 'staff' (the staves' colored boxes), 'lybox', 'fill'
// (lyrics colored by voice), 'odd', 'pts' (points with times), 'times' (estimated bar times), 'handles' (on every staff).
const showKey = (k: string) => `show.${staffOn() ? staffTab : recBars() ? 'bar' : 'point'}.${k}`;
const stShow = (k: string) => !!ls.get(showKey(k));
// Pages locked against detection (Dan): Detect, Detect all and Re-detect system leave their staves alone.
const pageLocked = (n: number) => !!piece?.score?.lockedPages?.[n];
function toggleLock(n: number) {
  const sc: any = piece.score, on = !pageLocked(n);
  if (on) sc!.lockedPages = { ...(sc!.lockedPages || {}), [n]: 1 };
  else { delete sc!.lockedPages![n]; if (!Object.keys(sc!.lockedPages).length) delete sc!.lockedPages; }
  savePiece(); renderStaves();
  toast(on ? tx('Page {n} locked: detection leaves its staves as they are.', { n: n + 1 }) : tx('Page {n} unlocked.', { n: n + 1 }));
}
// Locks or unlocks every page from page index `from` down.
function lockFrom(from: number, on: boolean) {
  const sc = piece.score, lk = { ...(sc!.lockedPages || {}) };
  for (const pg of scoreEl.querySelectorAll('.page')) { const n = +pg.dataset.p; if (n >= from) { if (on) lk[n] = 1; else delete lk[n]; } }
  if (Object.keys(lk).length) sc!.lockedPages = lk; else delete sc!.lockedPages;
  savePiece(); renderStaves();
  toast(from ? (on ? tx('Pages from {n} down locked.', { n: from + 1 }) : tx('Pages from {n} down unlocked.', { n: from + 1 })) : on ? tx('All pages locked.') : tx('All pages unlocked.'));
}
// The staff or line of text tapped in Edit › Systems: { n, si, k } (k '' = the system's own line) plus j for a line.
// A staff's band on the page. On a tilted scan its frame leans with the staff (drawn by .staff::before, so the label and
// the handles stay above the boxes of text); --rl moves those, at the left end, along with it.
function staffBox(s: Staff, pg: HTMLElement, c: Crop) {
  const v = lyTilt(s, pg, c.l, c.r);
  return `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;top:${s.y * 100}%;height:${s.h * 100}%` + (v ? `;--lean:${v.t};--at:${v.o};--rl:${(lyRise(s, c.l + 0.06) / s.h * 100).toFixed(2)}%` : '');
}
const placeStaff = (el: HTMLElement, s: Staff, pg: HTMLElement) => { el.style.cssText = staffBox(s, pg, cropOf(piece.score, +pg.dataset.p!)); };
let stSel: any = null, stDraw = false;
// The system whose bars show their numbers, to pick the ones that don't count: { n, si }.
let barSel: any = null;
let barCut = false;   // Bar › Split is on: every tap puts a barline (23e)
const stSelEl = () => !stSel ? null : stSel.j == null ? piece.score!.systems?.[stSel.n]?.[stSel.si]?.staves?.[stSel.k] : lyLine(stSel.n, stSel.si, stSel.k, stSel.j)[1];
const isSelStaff = (n: number, si: number, k: LineOwner) => stSel && stSel.j == null && stSel.n === n && stSel.si === si && stSel.k === k;
// A line of text's box: where it is on the page, leaning on a tilted scan.
const lyBox = (l: WordLine, pg: HTMLElement, x0: number, x1: number) => `left:${x0 * 100}%;right:${(1 - x1) * 100}%;top:${l.y * 100}%;height:${l.h * 100}%` + lySkew(l, pg, x0, x1);
/* The picked box's label and handles stay in view (Dan 2026-12-23), also when the page is scrolled or zoomed: the label
   left of the box, else above it (below, when that is out of view too); the top and bottom handles in the middle of what
   can be seen of the box, clear of its splits and their chips. .tiny: a low box has its handles just outside, off the words. */
function placeLySel() {
  const el = scoreEl.querySelector('.lyline.sel') as HTMLElement | null, pg = el?.closest('.page') as HTMLElement | null; if (!el || !pg) return;
  const v = visibleBox(pg), b = el.getBoundingClientRect(), L = Math.max(b.left, v.left), R = Math.min(b.right, v.right);
  el.classList.toggle('tiny', el.offsetHeight < 32);
  if (R - L < 8) return;   // scrolled out of sight
  const mid = (e: Element) => { const r = e.getBoundingClientRect(); return (r.left + r.right) / 2; }, cuts = [...el.querySelectorAll('.lysplit')].map(mid), tops = [...el.querySelectorAll('.lyps')].map((e: Element) => e.getBoundingClientRect());
  const at = [0.5, 0.62, 0.38, 0.75, 0.25, 0.87, 0.13].map(f => L + (R - L) * f), clear = (x: number) => cuts.every(c => Math.abs(x - c) > 38) && tops.every(r => x < r.left - 24 || x > r.right + 24), x = at.find(clear) ?? at[0];
  el.querySelectorAll('.lygrip:not(.side)').forEach((g: any) => { g.style.left = x - b.left + 'px'; });
  const lb = el.querySelector('.lylbl') as HTMLElement | null; if (!lb) return;
  const w = lb.offsetWidth, out = b.left - 22 - w < v.left + 2, below = out && b.top - 26 < v.top, lx = Math.max(v.left + 4, Math.min(L, v.right - 4 - w));
  const hits = (l: number, r: number) => lx < r + 4 && lx + w > l - 4;
  lb.classList.toggle('up', out && !below); lb.classList.toggle('dn', below);
  lb.classList.toggle('far', out && (hits(x - 22, x + 22) || (!below && tops.some(r => hits(r.left, r.right)))));
  lb.style.left = out ? lx - b.left + 'px' : '';
}
function renderStaves() {
  if (mode === 'practice') staffEdit = ptEdit = false;
  if (!syncStrips()) return;
  // Let go of a box with a suggestion for where its words are: use it (it redraws).
  if (lySug && (!staffOn() || stSelEl() !== lySug.l)) { const sg = lySug; lySug = null; if (applySug(sg)) return; }
  scoreEl.querySelectorAll('.staff, .sybar, .sybars, .sybaroff, .sybarpick, .barhx, .lyline, .stjoin, .stctx:not(.ptctx), .lydraft, .stlock, .syodd, .syoddlbl').forEach((e: any) => e.remove());
  if (!staffOn()) { stSel = null; stDraw = false; }
  if (stSel && (!stSelEl() || (lyricsTab() && stSel.j == null))) stSel = null;
  if (!staffOn() || stSel || stDraw || !(piece.score!.systems?.[barSel?.n]?.[barSel?.si]?.bars?.length! > 1)) barSel = null;
  if (!staffOn() || staffTab !== 'bar' || stSel || stDraw || barSel) barCut = false;
  if (!staffOn() || staffTab !== 'bar' || stSel || stDraw || barSel || barCut || !pickedBar()) barPick = null;
  if (!staffOn() || staffTab !== 'bar' || stSel || barSel || barPick) barless = null;
  syncPdfBar(); renderCompare(); renderRead();
  { const e = stSel && staffOn() ? stSelEl() : null; if (e) lastPick = { n: stSel.n, y: e.y + e.h / 2, t: Date.now() }; }
  if (!staffOn()) return renderBarTimes();
  const sc = piece.score, any = Object.values(sc!.systems || {}).some(l => l.length);
  $('#hint').textContent = stDraw && lyDrawN > 1 ? txn('Tap the first of the {n} lines of words, or drag over all of them.', lyDrawN)
    : stDraw ? tx('Tap the words that were missed, or drag over them to draw a box.')
    : barSel ? tx('Tap the number of a bar that should not count, such as a pickup bar. Tap it again to count it. Tap the page when done.')
    : barCut ? tx('Tap where a barline is missing. Drag a line to move it.')
    : any && staffTab === 'bar' ? tx('Tap a bar to set its section, key, meter and tempo.')
    : any && lyricsTab() ? tx('Tap a line of words for its tools, then drag it to move it. Draw adds a line that was missed.')
    : any ? tx('Tap a staff or a dashed line of text for its tools; tap it again for all its settings. Drag a label to move it. A missed line of words: Lyrics › Draw.')
    : tx('No staves yet. Tap Systems › Detect, or Systems › Add staves for a treble and bass staff.');
  // Lines of text nobody sings yet (no voices on their staves or picked): flagged red with '?'.
  const noP = Object.entries(sc!.systems || {}).reduce((m, [key, list]) => m + list.reduce((m2, sy) => m2 + lyAll(sy).filter((o) => lySecs(sy, o.k, o.l, cropOf(sc, +key)).some(x => !x.ps)).length, 0), 0);
  if (noP && !stDraw && !barSel && !barCut) $('#hint').textContent = txn('{n} lines of text have no voices yet (red ?): tap one, then its chip.', noP) + ' ' + $('#hint').textContent;
  // Each page: a lock that keeps it out of detection.
  if (!isLine(scoreEl)) for (const pg of scoreEl.querySelectorAll('.page')) {
    const n = +pg.dataset.p, on = pageLocked(n);
    // At the top and the bottom of the page, with its number, so it is at hand wherever the view is.
    for (const at of ['', ' bot']) pg.append(h('button', { type: 'button', class: 'stlock' + at + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
      'aria-label': on ? tx('Page {n} is locked against detection. Tap to unlock.', { n: n + 1 }) : tx('Lock page {n} against detection', { n: n + 1 }),
      title: on ? tx('Locked: Detect leaves this page alone') : tx('Lock this page so Detect leaves it alone'),
      onclick: (e: UiEvent) => { e.stopPropagation(); toggleLock(n); } }, h('span', { class: 'stlk-ic', 'aria-hidden': 'true' }, on ? '🔒' : '🔓'), ' ' + tx('Page {n}', { n: n + 1 })));
  }
  const allH = staffTab === 'systems' && stShow('handles');
  // Bars are numbered across the whole piece, reading order (page, then system top to bottom).
  const nums = barNums(sc);
  for (const [key, list] of Object.entries(sc!.systems || {})) {
    const n = +key; if (!sysPage(n)) continue;
    const mates = stSel?.n === n ? lyMatesOfSel().map(o => o.l) : [];
    list.forEach((sy, si) => {
      const st = sy.staves, pg = sysPage(n, sy)!, c = shownCrop(n, pg);
      st.forEach((s, k) => {
        const a = { 'data-n': n, 'data-s': si, 'data-k': k }, sel = isSelStaff(n, si, k), grips = sel || allH;
        // Handles only on the staff that is picked, so the page stays readable.
        pg.append(h('div', { class: 'staff' + (sel ? ' sel' : ''), ...a, 'data-p': s.p || 'acc', style: staffBox(s, pg, c) },
          h('button', { type: 'button', class: 'stlbl', ...a, 'aria-label': tx('Staff {n}: {part}. Drag to move, tap to change it.', { n: k + 1, part: staffLabel(s) }) }, staffShort(s)),
          grips ? h('button', { type: 'button', class: 'stgrip top', ...a, 'aria-label': tx('Top of staff {n}', { n: k + 1 }) }) : null,
          grips ? h('button', { type: 'button', class: 'stgrip', ...a, 'aria-label': tx('Height of staff {n}', { n: k + 1 }) }) : null));
      });
      pg.append(...barMarks(sy, pg, nums.get(sy), n, si), ...(barCut ? cutLines(sy, pg, n, si) : []));
      // Lines of words: the system's own (read by all its staves) and each staff's.
      const lyEl = (l: WordLine, k: LineOwner, j: number, who: string) => {
        const a = { 'data-n': n, 'data-s': si, 'data-k': k, 'data-j': j }, lbl = tx('Text {n}', { n: j + 1 }) + ' · ' + (who || tx('All staves'));
        const sel = stSel && stSel.j === j && stSel.n === n && stSel.si === si && stSel.k === k;
        const [x0, x1] = lySpan(l, c), secs = lySecs(sy, k, l, c), w = Math.max(0.001, x1 - x0), at = (x: number) => ((x - x0) / w * 100).toFixed(2) + '%';
        // The ends suggested for a new box: its side handles stand there (PDF-23).
        const sug = sel && lySug?.l === l && lySug.w ? lySug : lySug?.more?.find((o: LineSug) => o.l === l);
        // Unpicked lines are thin frames only (tap one to pick it); the picked one gets its label and its handles,
        // which sit outside the box (top and bottom, apart sideways) so they don't crowd the lines next to it.
        // Each section shows who sings it (chips at its left end); the picked line's chips open its parts.
        pg.append(h('div', { class: 'lyline' + (k === '' ? ' all' : '') + (sel ? ' sel' : mates.includes(l) ? ' with' : '') + (secs.some(x => !x.ps) ? ' noparts' : ''), ...a, 'aria-label': sel ? null : lbl + ' · ' + secs.map(secPN).join(' | '), style: lyBox(l, pg, x0, x1) },
          ...secs.filter(x => normParts(x.ps)).map(x => h('div', { class: 'lyfill', 'aria-hidden': 'true', style: `left:${at(x.a)};width:${((x.b - x.a) / w * 100).toFixed(2)}%;background:${lyStripes(x.ps)}` })),
          ...secs.filter(x => !sel || x.i).map(x => h('button', { class: 'lyps' + (x.auto ? ' auto' : '') + (x.ps ? '' : ' none') + (x.ps && x.ps !== 'SATB' ? ' p' + x.ps : ''), type: 'button', ...a, 'data-sec': x.i, 'aria-label': tx('Sung by {parts}. Tap to change.', { parts: secPN(x) }), style: sel ? `left:${at(x.a)}` : x.i || x0 < c.l + 0.06 ? `left:calc(${at(x.a)} + 3px)` : 'right:calc(100% + 3px)' }, secPN(x) + (l.v?.length && !x.i ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : ''))),
          ...secs.slice(1).map(x => sel ? h('button', { type: 'button', class: 'lysplit', ...a, 'data-sp': x.i - 1, style: `left:${at(x.a)}`, 'aria-label': tx('Where the parts change: drag sideways') }) : h('span', { class: 'lydiv', style: `left:${at(x.a)}` })),
          // Split: the part whose voices are being picked.
          ...secs.filter((_, i) => sel && secs.length > 1 && lyBar?.l === l && i === Math.min(lyBar.sec, secs.length - 1)).map(x => h('div', { class: 'lysec', 'aria-hidden': 'true', style: `left:${at(x.a)};width:${((x.b - x.a) / w * 100).toFixed(2)}%` })),
          sug ? h('div', { class: 'lysug', 'aria-hidden': 'true', style: `left:${at(sug.a)};width:${((sug.b - sug.a) / w * 100).toFixed(2)}%` }) : null,
          // The picked line's label: outside, left of the words (or above, see placeLySel), with who sings it. Tap = pick
          // the voices, drag = move the box, like a drag on the box itself.
          sel ? h('button', { type: 'button', class: 'lylbl' + (secs[0].auto ? ' auto' : '') + (secs[0].ps ? '' : ' none') + (secs[0].ps && secs[0].ps !== 'SATB' ? ' p' + secs[0].ps : ''), ...a,
            'aria-label': tx('Line of text {n} ({who}), sung by {parts}. Tap to change who sings it, drag to move it.', { n: j + 1, who: who || tx('Whole system'), parts: secPN(secs[0]) }) },
            tx('Text {n}', { n: j + 1 }) + ' · ' + secPN(secs[0]) + (l.v?.length ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : '')) : null,
          sel ? h('button', { type: 'button', class: 'lygrip top', ...a, 'aria-label': tx('Top of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip', ...a, 'aria-label': tx('Height of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip side l', ...a, style: sug ? `left:calc(${at(sug.a)} - 20px)` : null, 'aria-label': tx('Left end of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip side r', ...a, style: sug ? `right:calc(100% - ${at(sug.b)} - 20px)` : null, 'aria-label': tx('Right end of line of text {n}', { n: j + 1 }) }) : null));
      };
      (sy.ly || []).forEach((l, j) => lyEl(l, '', j, ''));
      st.forEach((s, k) => (s.ly || []).forEach((l, j) => lyEl(l, k, j, s.p ? staffVoices(s) : kindName(staffKind(s)))));
    });
    // Where one band ends close to where the next begins, a shared handle in the middle moves both edges together.
    const all = list.flatMap((sy, si) => sy.staves.map((s, k) => ({ s, id: si + ':' + k }))).sort((x, y) => x.s.y - y.s.y);
    for (let i = 0; i + 1 < all.length; i++) {
      const A = all[i].s, B = all[i + 1].s, end = A.y + A.h;
      if (Math.abs(B.y - end) > 0.012) continue;
      if (!allH && (!stSel || stSel.j != null || stSel.n !== n || ![all[i].id, all[i + 1].id].includes(stSel.si + ':' + stSel.k))) continue;
      const pg = sysPage(n, list[+all[i].id.split(':')[0]])!, c = shownCrop(n, pg);
      pg.append(h('button', { type: 'button', class: 'stjoin', 'data-n': n, 'data-a': all[i].id, 'data-b': all[i + 1].id, 'data-y': (end + B.y) / 2, style: `top:${((end + B.y) / 2 + lyRise(A, (c.l + c.r) / 2)) * 100}%;left:${(c.l + c.r) / 2 * 100}%`, 'aria-label': tx('Border between two staves: drag to move both edges') }));
    }
  }
  placeLySel();
  renderBarTimes();   // after the bar numbers: they stand beside them
  renderOdd(); renderStCtx(); renderBarCtx();
}
// Bar labels sit a little above the top staff, like printed bar numbers (Dan 2026-12-23), not on its lines: how far above,
// and where that is from the bottom of the page (page fractions).
const barLblUp = (sy: StaffSystem, x: number) => { const [a, b] = staffLines(sy.staves[0], x); return (b - a) * 0.4; };
const barLblY = (sy: StaffSystem, x: number) => 1 - staffLines(sy.staves[0], x)[0] + barLblUp(sy, x);
// The barlines Detect found in a system, as faint lines from its first staff to its last, and a chip with the
// number of its first bar (Dan, 2026-12-21: easier to find a bar from than a count), counted in reading order
// across the whole piece (barNums). Bars that don't count are shaded and show "–"; bars with a section, key, meter or tempo of their own
// show it; Show › Every bar number: all of them, to see where one is missing. A tap on a chip picks the bar. Skip bars numbers every bar of a system; there a tap on a bar's chip takes it out
// of the count or puts it back.
// A tilted scan: the barlines lean as much as the staves rise.
function barLean(s: Staff, pg: HTMLElement) { const k = Array.isArray(s.sk) ? s.sk[1] : 0; return k && pg.offsetWidth ? `skewX(${(-Math.atan(k * pg.offsetHeight / pg.offsetWidth) * 180 / Math.PI).toFixed(2)}deg)` : ''; }
function barMarks(sy: StaffSystem, pg: HTMLElement, nums: any, n: number, si: number) {
  if (!(sy.bars?.length! > 1) || !sy.staves.length) return [];
  const A = sy.staves[0], B = sy.staves[sy.staves.length - 1], skew = barLean(A, pg), lean = skew && ';transform:' + skew;
  const open = barSel?.n === n && barSel.si === si, off = (i: number) => !!sy.nc?.includes(i), first = nums.findIndex((_: any, i: number) => !off(i));
  const span = (x: number) => { const t = staffLines(A, x)[0], b = staffLines(B, x)[1]; return `top:${t * 100}%;height:${(b - t) * 100}%${lean}`; };
  // At the bar's own left end (Dan, 2026-12-21: easier to read where a system starts than where it ends).
  const chip = (i: number) => h('button', { type: 'button', class: 'sybars' + (off(i) ? ' off' : '') + (open ? ' open' : ''), 'data-s': si, 'data-b': i, style: `left:${sy.bars![i] * 100}%;bottom:${barLblY(sy, sy.bars![i]) * 100}%`,
    ...(open && { 'aria-pressed': String(!off(i)) }),
    'aria-label': off(i) ? tx('Bar not counted') : open ? tx('Bar {n}: counted. Tap to leave it out of the count.', { n: nums[i] }) : tx('Bar {n}. Tap for its section, key, meter and tempo.', { n: nums[i] }) + (barSigns(sy, i) && ' ' + barSigns(sy, i)),
    title: off(i) ? tx('Bar not counted') : null,
    onclick: (e: UiEvent) => { e.stopPropagation(); if (barCut) return; if (open) toggleBar(n, si, i); else pickBar(n, si, i); } }, (off(i) ? '–' : open || (stShow('allbars') && i !== first && !barSigns(sy, i)) ? String(nums[i]) : tx('Bar {n}', { n: nums[i] })) + (!open && barSigns(sy, i) ? ' · ' + barSigns(sy, i) : ''));
  return [...sy.bars!.slice(1).map((x: any) => h('div', { class: 'sybar', 'aria-hidden': 'true', style: `left:${x * 100}%;` + span(x) })),
    ...(sy.nc || []).map((i: number) => h('div', { class: 'sybaroff', 'aria-hidden': 'true', style: `left:${sy.bars![i] * 100}%;width:${(sy.bars![i + 1] - sy.bars![i]) * 100}%;` + span((sy.bars![i] + sy.bars![i + 1]) / 2) })),
    ...nums.map((_: any, i: number) => i).filter((i: number) => open || off(i) || i === first || stShow('allbars') || barSigns(sy, i) || (barPick?.n === n && barPick.si === si && barPick.i === i)).map(chip)];
}
function pickBars(n: number, si: number) { staffTab = 'bar'; stSel = null; stDraw = false; barSel = { n, si }; renderStaves(); }
function toggleBar(n: number, si: number, i: number) {
  editStaff(n, si, (st: Staff[], sy: StaffSystem) => { const nc = sy.nc?.includes(i) ? sy.nc.filter(x => x !== i) : [...(sy.nc || []), i].sort((a, b) => a - b); if (nc.length) sy.nc = nc; else delete sy.nc; });
}
// Bar › Bars that don't count: numbers the bars of the system in the middle of the view (else the page's first with bars).
function uncountedBars() {
  const v = pageInView(); if (!v) return;
  const list = pageSystems(piece.score, v.n), has = (sy: StaffSystem) => sy?.bars?.length! > 1, at = systemAt(piece.score, v.n, v.y), sy = has(at!) ? at : list.find(has);
  if (!sy) return toast(tx('No bars found on this page yet. Use Bar › Detect first.'), 4000);
  pickBars(v.n, list.indexOf(sy));
}
// Small tool bar next to the picked staff or line of text.
function renderStCtx() {
  const el = stSelEl(); if (!el || stDraw) return;
  const { n, si, k, j } = stSel, pg = sysPage(n, piece.score!.systems?.[n]?.[si]); if (!pg) return;
  // On a tilted scan: clear of the leaning box where the tool bar is (a staff: along all of it).
  const c = cropOf(piece.score, n), lean = j == null ? [c.l, c.r].map(x => lyRise(el, x)) : [lyRise(el, stSel.tx ?? c.l)];
  // The lines that change with a picked one stay in sight too.
  const stack = [el, ...lyMatesOfSel().map(o => o.l)], top = Math.min(...stack.map(l => l.y)) + Math.min(...lean), bot = Math.max(...stack.map(l => l.y + l.h)) + Math.max(...lean), up = j == null ? 8 : pg.querySelector('.lylbl.far') ? 54 : 32, down = j == null ? 8 : 20;   // clear of a text line's handles and label
  const b = (label: string, fn: any, cls?: string, title?: string) => h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), ...(title && { title }), onclick: (e: UiEvent) => { e.stopPropagation(); fn(e.currentTarget); } }, label);
  if (lyBar && lyBar.l !== el) lyBar = null;
  if (lyTune !== el) lyTune = null;
  const splits = j == null ? [] : lySecs(piece.score!.systems![n][si], k, el, c).slice(1);
  const items = lyBar ? partsBarItems(piece.score!.systems![n][si], el, c) : j != null && lyTune === el ? tuneItems(n, si, k, j) : j == null ? [
    b(tx('Add text lines') + ' ▾', (t: HTMLButtonElement) => linesMenu(t, n, (el as Staff).ly?.length || 0, tx('How many lines of words to add under this staff.'), x => addStaffLines(n, si, k, x)), '', tx('Add boxes for words under this staff, several verses at once')),
    b(tx('Voices…'), () => staffSheet(n, si, k)),
    bigStaff(el as Staff) ? b(tx('Split in two'), (t: HTMLButtonElement) => askArrange(t, 'split', n, si, k)) : null,
    pianoMate(piece.score!.systems![n][si].staves, k) >= 0 ? b(tx('Piano staff'), (t: HTMLButtonElement) => askArrange(t, 'merge', n, si, k)) : null,
    b(tx('Detect bars'), () => detectBars([n], false, si), '', tx('Find the bars of this system again. Each tap looks less strictly.')),
    groupChoices(n, si).length ? b(tx('Group'), (t: HTMLButtonElement) => groupMenu(t, n, si), '', tx('Put staves found separately together as one system')) : null,
    b(tx('Remove'), () => { stSel = null; delStaff(n, si, k); }, 'danger')
  ] : [
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Previous line of text'), title: tx('Previous line of text'), disabled: !lyStep(-1, true), onclick: (e: UiEvent) => { e.stopPropagation(); lyStep(-1); } }, '‹'),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Next line of text'), title: tx('Next line of text'), disabled: !lyStep(1, true), onclick: (e: UiEvent) => { e.stopPropagation(); lyStep(1); } }, '›'),
    b(tx('Sung by: {parts}', { parts: lySecs(piece.score!.systems![n][si], k, el, c).map(secPN).join(' | ') }), () => partsBar(n, si, k, j)),
    lyStack(n, si, k, j).rows.length > 1 ? b(stackLabel(n, si, k, j) + ' ▾', (t: HTMLButtonElement) => stackMenu(t, n, si, k, j), '', tx('Choose which lines change together')) : null,
    b(tx('Nudge'), () => { lyTune = el as WordLine; renderStaves(); }, '', tx('Move in small steps, or set the height')),
    b(tx('Split'), () => splitHere(n, si, k, j), '', tx('Cut the line in two where you tapped, for example when the voices change')),
    // Of several splits, the one nearest to where the box was tapped.
    splits.length ? b(tx('Remove split'), () => lyUnsplit(n, si, k, j, splits.reduce((m, x) => Math.abs(x.a - (stSel.tx ?? 0)) < Math.abs(m.a - (stSel.tx ?? 0)) ? x : m).i, true), '', tx('Take the nearest split out again')) : null,
    b(tx('Add lines below') + ' ▾', (t: HTMLButtonElement) => linesMenu(t, n, lyStack(n, si, k, j).rows.length, tx('The new lines get the voices, splits and ends of this one.'), x => addLinesBelow(n, si, k, j, x)), '', tx('Add more verses under this line, several at once')),
    b(tx('Remove'), () => { stSel = null; editStaff(n, si, (st: Staff[], s2: any) => { const own = k === '' ? s2 : st[k]; if (!own?.ly) return; own.ly.splice(j, 1); if (!own.ly.length) delete own.ly; }); }, 'danger')
  ];
  const bar = h('div', { class: 'stctx' + (lyBar ? ' lybar' : ''), role: 'toolbar', 'aria-label': lyBar ? tx('Sung by') : j == null ? tx('Staff tools') : tx('Text line tools') },
    ...items, lyBar ? null : h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Close'), onclick: (e: UiEvent) => { e.stopPropagation(); stSel = null; renderStaves(); } }, '✕'));
  placeStCtx(bar, pg, n, top, bot, up, down, stSel.tx ?? c.l);
}
/* The tool bar of a picked staff, line of text or bar opens at the finger (Dan 2026-12-23): centred on the tap, right
   under the picked thing, or above it when that is nearer or there is no room below. Something tall (a bar through all
   the staves of a system) would put it far away: then it opens just under the finger.
   top, bot: the picked thing on page n, as page fractions; x: where to open when it was not picked by a tap. */
let stTap: any = null;   // the last tap on a page: { n, x, y } as page fractions
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const pg = e.target.closest<HTMLElement>('.page[data-p]'); if (!pg || !staffOn() || e.target.closest<HTMLElement>('.stctx')) return;
  const r = pg.getBoundingClientRect(); stTap = { n: +pg.dataset.p!, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}, true);
function placeStCtx(bar: HTMLElement, pg: HTMLElement, n: number, top: number, bot: number, gapUp: number, gapDown: number, x: number) {
  pg.append(bar);
  const r = pg.getBoundingClientRect(), v = visibleBox(pg), W = r.width, H = r.height, FAR = 90, EDGE = 4;
  // What can be seen of the page, in page pixels. Scrolled out of sight: the whole page.
  let L = v.left - r.left, R = v.right - r.left, T = v.top - r.top, B = v.bottom - r.top;
  if (R - L < 120) { L = 0; R = W; }
  if (B - T < 120 || bot * H < T || top * H > B) { T = 0; B = H; }
  bar.style.maxWidth = R - L - 2 * EDGE + 'px';
  const w = bar.offsetWidth, hgt = bar.offsetHeight, tap = stTap?.n === n ? stTap : null, onIt = tap && tap.y * H > top * H - 24 && tap.y * H < bot * H + 24;
  const up = top * H - gapUp - hgt, down = bot * H + gapDown, fits = (y: number) => y >= T + EDGE && y + hgt <= B - EDGE;
  const ty = onIt ? tap.y * H : bot * H, dUp = ty - up - hgt, dDown = down - ty;
  let y = fits(down) && (dDown <= dUp + 20 || !fits(up)) ? down : fits(up) ? up : null;
  if (onIt && (y == null || (y === down ? dDown : dUp) > FAR)) y = fits(ty + 28) ? ty + 28 : fits(ty - 28 - hgt) ? ty - 28 - hgt : y;
  y ??= Math.max(T + EDGE, Math.min(B - EDGE - hgt, down));
  bar.style.top = y + 'px';
  bar.style.left = Math.max(L + EDGE, Math.min(R - EDGE - w, (tap ? tap.x : x) * W - w / 2)) + 'px';
}
/* Dan 2026-12-21: a text box added or moved by hand: where its words start and end is looked for (the same reading of
   the page as Detect) and shown dashed while the box stays picked. Letting go of the box uses it (the box hugs those
   words, which also feed the lyric triangle); dragging an end by hand first drops the suggestion. */
type LineSug = { l: WordLine; w?: number[][]; a: number; b: number };
let lySug: any = null;   // { l: the line, w: words [[left, right]] page fractions, a, b: suggested ends, more: LineSug of the lines added with it }
async function suggestWords(more: WordLine[] = []) {
  const sel = stSel, l = sel?.j != null ? stSelEl() as WordLine | null : null; if (!l || !isPages()) return;
  lySug = { l };
  const c = cropOf(piece.score, sel.n), sy = piece.score!.systems?.[sel.n]?.[sel.si], found: LineSug[] = [];
  for (const o of [l, ...more]) {
    let w = null; try { w = await boxWords(sel.n, o); } catch {}
    if (lySug?.l !== l) return;
    if (!w?.length) continue;
    const [ra, rb] = lyReach(o, c);
    // An end that sits on a barline was put there: it stays. The right one goes to the end of the last word's bar, unless the box was
    // drawn shorter than the words.
    const bars = lySnapOn() && sy?.bars || [], on = (x: number | undefined) => x != null && bars.some(v => Math.abs(v - x) < 0.0015);
    found.push({ l: o, w, a: on(o.x0) ? o.x0! : r3(Math.max(ra, w[0][0] - LY_PAD)), b: on(o.x1) ? o.x1! : (sy && w.at(-1)![1] < rb - 0.004 ? barEnd(sy, o, c, w, undefined) : null) ?? r3(Math.min(rb, w[w.length - 1][1] + LY_PAD)) });
  }
  if (!found.length || stSelEl() !== l) { lySug = null; return; }
  lySug = { ...(found.find(o => o.l === l) || { l }), more: found.filter(o => o.l !== l) };
  renderStaves();
  toast(tx('Dashed: where the words seem to start and end. Used when you let go of the box; drag an end to set it yourself.'), 4500);
}
function applySug(sg: any) {
  const list: LineSug[] = [...(sg.w ? [sg] : []), ...(sg.more || [])]; if (!list.length) return false;
  for (const [key, all] of Object.entries(piece.score!.systems || {})) for (const [si, sy] of all.entries()) {
    const has = lyAll(sy).map(o => o.l), mine = list.filter(o => has.includes(o.l)); if (!mine.length) continue;
    editStaff(+key, si, () => {
      for (const { l, w, a, b } of mine) { l.w = w; delete l.ext; if (l.x0 != null) l.x0 = a; if (l.x1 != null) l.x1 = b; else if (l.be !== 0) l.be = barEnd(sy, l, cropOf(piece.score, +key)); if (l.be == null) delete l.be; }
      barEnds(sy, +key, true);
    });
    return true;
  }
  return false;
}
// The page in grey as Detect reads it, with g.straight: the same page straightened. X0, X1: its margins in pixels.
async function straightGray(n: number) {
  const c = cropOf(piece.score, n), pk = grayKey(n, c);
  const g = grayKeep?.k === pk ? grayKeep.g : await pageGray(n); if (!g) return null;
  grayKeep = { k: pk, g };
  const X0 = Math.round(c.l * g.w), X1 = Math.round(c.r * g.w);
  if (!g.straight) g.straight = straighten(g, X0, X1);
  return { g, c, X0, X1 };
}
// The words inside a text box: rows of the box with the most ink are the letters; in their middle, ink columns joined
// over small gaps are words (as Detect reads them). Columns inked all the way down (barlines, stems) don't count.
async function boxWords(n: number, l: WordLine) {
  const r = await straightGray(n); if (!r) return null;
  const { g, c, X0, X1 } = r;
  // The straightened page is level where the page's middle is; the box is level where l.sk says. A system can lean
  // more or less than its page: then the page is straightened for this box.
  const cx = (X0 + X1) / 2, own = Array.isArray(l.sk) ? l.sk[1] * g.h / g.w : 0, near = !own || Math.abs(own - (g.straight.t || 0)) < 0.001, t = near ? g.straight.t || 0 : own;
  const { gray, w: W, h: H } = near ? g.straight.g : sheared(g, cx, own), [ra, rb] = lyReach(l, c);
  const off = Array.isArray(l.sk) ? Math.round((l.sk[0] * W - cx) * t) : 0;
  const xa = Math.max(0, Math.round(ra * W)), xb = Math.min(W - 1, Math.round(rb * W));
  const ya = Math.max(0, Math.round(l.y * H) + off), ye = Math.min(H - 1, Math.round((l.y + l.h) * H) + off), n2 = ye - ya + 1;
  if (n2 < 4 || xb - xa < 10) return null;
  const ink = (x: number, y: number) => gray[y * W + x] < 150;
  const thru: any = new Uint8Array(xb - xa + 1);
  for (let x = xa; x <= xb; x++) { let k = 0; for (let y = ya; y <= ye; y++) k += ink(x, y) as any; thru[x - xa] = k > n2 * 0.75; }
  const row = new Float32Array(n2);
  for (let y = ya; y <= ye; y++) { let k = 0; for (let x = xa; x <= xb; x++) if (!thru[x - xa] && ink(x, y)) k++; row[y - ya] = k; }
  const mx = Math.max(...row); if (!mx) return null;
  // The letters' band: the rows around the fullest one with at least a third of its ink.
  let top = row.indexOf(mx), bot = top;
  while (top > 0 && row[top - 1] >= mx / 3) top--;
  while (bot < n2 - 1 && row[bot + 1] >= mx / 3) bot++;
  const lh = bot - top + 1, y0 = ya + top + Math.round(lh * 0.2), y1 = ya + bot - Math.round(lh * 0.2), gap = Math.max(3, Math.round(lh * 0.6));
  const ws = []; let cur = null;
  for (let x = xa; x <= xb; x++) {
    if (thru[x - xa]) continue;
    let k = 0; for (let y = y0; y <= y1; y++) k += ink(x, y) as any;
    if (!k) continue;
    if (cur && x - cur[1] <= gap) cur[1] = x; else { cur = [x, x]; ws.push(cur); }
  }
  // Specks (scan dust, a dot) left out: a word is at least a little wide or tall.
  const out = ws.filter(([p, q]) => q - p >= 2 || lh < 6).map(([p, q]) => [r3(p / W), r3(q / W)]);
  return out.length ? out : null;
}
// Every line of text on the pages, top to bottom (page by page), as picks { n, si, k, j }.
function allLyLines() {
  const out: any[] = [];
  for (const [key, list] of Object.entries(piece.score!.systems || {})) list.forEach((sy, si) => {
    (sy.ly || []).forEach((l, j) => out.push({ n: +key, si, k: '', j, y: l.y }));
    sy.staves.forEach((s, k) => (s.ly || []).forEach((l, j) => out.push({ n: +key, si, k, j, y: l.y })));
  });
  return out.sort((a, b) => a.n - b.n || a.y - b.y);
}
// ‹ › on the text line tools: pick the line above or below (on to the next page), and bring it into view.
function lyStep(d: number, test?: boolean) {
  if (!stSel || stSel.j == null) return false;
  const all = allLyLines(), i = all.findIndex(x => x.n === stSel.n && x.si === stSel.si && x.k === stSel.k && x.j === stSel.j), t = all[i + d];
  if (i < 0 || !t) return false;
  if (test) return true;
  stSel = { n: t.n, si: t.si, k: t.k, j: t.j }; renderStaves();
  scoreEl.querySelector('.lyline.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
// The new line takes the parts, splits and width of the one above (the next verse of the same words, usually).
const addLineBelow = (n: number, si: number, k: LineOwner, j: number) => { addBelow(n, si, k, j); suggestWords(); };
const addBelow = (n: number, si: number, k: LineOwner, j: number) => editStaff(n, si, (st: Staff[], s2: any) => { const list = k === '' ? s2.ly : st[k]?.ly, l = list?.[j]; if (!l) return; list.splice(j + 1, 0, { y: r3(Math.min(0.995 - l.h, l.y + l.h + 0.002)), h: l.h, hand: 1, ...(l.sk && { sk: l.sk }), ...(l.ps != null && { ps: l.ps }), ...(l.vs && { vs: [...l.vs] }), ...(l.sp && { sp: l.sp.map((x: any) => ({ ...x })) }), ...(l.x0 != null && { x0: l.x0 }), ...(l.x1 != null && { x1: l.x1 }) }); stSel = { n, si, k, j: j + 1 }; });
// Split a line where the parts change; the new section starts with the same parts. all: the lines that go along too (23h). Returns which one it is (0 = not split).
function lySplit(n: number, si: number, k: LineOwner, j: number, all = false) {
  const c = cropOf(piece.score, n), sy = piece.score!.systems?.[n]?.[si], [, l] = lyLine(n, si, k, j); if (!sy || !l) return 0;
  const secs = lySecs(sy, k, l, c), tx0 = stSel?.tx, at = tx0 != null && secs.find(x => tx0 > x.a + 0.02 && tx0 < x.b - 0.02);
  // Where the box was tapped (Dan 2026-12-21), else the middle of its widest section.
  const w = at || secs.reduce((m, x) => x.b - x.a > m.b - m.a ? x : m, secs[0]);
  if (w.b - w.a < 0.04) { toast(tx('This box is too narrow to split.')); return 0; }
  const nw = { x: at ? r3(tx0) : r3((w.a + w.b) / 2), ps: w.ps, ...(w.vs && { vs: [...w.vs] }) };
  const mates = all ? lyMates(n, si, k, j) : []; let more = 0;
  editStaff(n, si, () => { more = splitMates(sy, mates, nw.x, c); l.sp = [...(l.sp || []), nw].sort((a, b) => a.x - b.x); });
  toast(more ? txn('{n} lines split. Pick who sings the right part; drag the handle to where the parts change.', more + 1) : tx('Line split. Pick who sings the right part; drag the handle to where the parts change.'), 4500);
  return l.sp!.indexOf(nw) + 1;
}
// Split in the tool bar: the voices of the right part open at once (Dan 2026-12-23), since a split means they change.
function splitHere(n: number, si: number, k: LineOwner, j: number) { const sec = lySplit(n, si, k, j, true); if (sec) partsBar(n, si, k, j, sec); }
// Takes split i (1 = the first) out again; the words right of it go back to the part before it.
function lyUnsplit(n: number, si: number, k: LineOwner, j: number, i: number, all = false) {
  const mates = all ? lyMates(n, si, k, j) : [];
  editStaff(n, si, () => {
    const l = lyLine(n, si, k, j)[1], x = l?.sp?.[i - 1]?.x; if (!l || x == null) return;
    for (const o of [l, ...mates.map(m => m.l)]) { const at = splitAt(o, x); if (at < 0) continue; o.sp!.splice(at, 1); if (!o.sp!.length) delete o.sp; }
  });
}
// Who sings a section of a line: its part codes, or null = automatic (only the first section). all: also in the lines split with it.
function setLyParts(n: number, si: number, k: LineOwner, j: number, sec: number, v: string | string[] | null, all = false) {
  const codes = v == null ? null : [...v], mine = lyLine(n, si, k, j)[1], mates = all && mine ? splitLike(mine, lyMates(n, si, k, j)) : [];
  let msg = '';
  editStaff(n, si, (st: Staff[], sy: StaffSystem) => {
    const [, l] = lyLine(n, si, k, j); if (!l) return;
    const c = cropOf(piece.score, n), was = sec === 0 && !l.sp ? lyBase(sy, k, l) : null;
    if (sec === 0) { if (!codes) { delete l.ps; delete l.vs; } else setLineCodes(l, codes); }
    else if (l.sp?.[sec - 1]) setLineCodes(l.sp[sec - 1], codes || []);
    // Half of a voice takes nothing away: the other half may still sing the other line.
    const took = was != null && l.ps && !l.vs ? lyTakeVoices(sy, l, was, l.ps, c) : '';
    for (const o of mates) {
      const to = sec ? o.l.sp![sec - 1] : o.l;
      if (codes) setLineCodes(to, codes); else if (!sec) { delete o.l.ps; delete o.l.vs; }
      lyBandFit(sy, o.k, o.l);
    }
    msg = [lyBandFit(sy, k, l), took].filter(Boolean).join(' ');
  });
  if (msg) toast(msg, 4000);
}
/* Dan 2026-12-21: a line given voices it didn't have (S+A → S+A+T) takes them away from the other line of the same
   verse in the system that had them (the T+B line under the bass staff → B), when the two lines overlap sideways.
   Same verse: the numbers set on the lines (l.v), else the same place among the lines of its gap; a gap with one line
   only holds every verse. A line would be left with no voices, or is split: left alone. Same undo step. */
function lyTakeVoices(sy: StaffSystem, l: WordLine, was: any[], now: string, c: Crop) {
  const add = [...now].filter(v => !was.includes(v)); if (!add.length || now === 'SATB') return '';
  const all: any = lyAll(sy), gapOf = (x: WordLine) => lyGap(sy, x), group = (x: WordLine) => all.filter((o: any) => gapOf(o.l) === gapOf(x)).map((o: any) => o.l);
  const verses = (x: WordLine) => x.v?.length ? x.v : [group(x).indexOf(x) + 1];
  const [a, b] = lyWordSpan(l, c), mine = verses(l), out = [];
  for (const o of all) {
    const x = o.l; if (x === l || x.sp || gapOf(x) === gapOf(l)) continue;
    const [p, q] = lyWordSpan(x, c); if (q <= a || p >= b) continue;
    if (group(x).length > 1 && !verses(x).some((v: any) => mine.includes(v))) continue;
    const cur = lyBase(sy, o.k, x); if (!cur || !add.some(v => cur.includes(v))) continue;
    const left = normParts([...cur].filter(v => !add.includes(v)).join('')); if (!left) continue;
    setLineCodes(x, lineCodes(lySecs(sy, o.k, x, c)[0]).filter(v => left.includes(v[0]))); out.push([cur, left]);
  }
  return out.map(([f, t]) => tx('The line for {from} below or above is now for {to}.', { from: lyPN(f), to: lyPN(t) })).join(' ');
}
/* Dan 2026-12-21: a line of text inside a staff's band is that staff's (sung by its voices). Set it to voices the staff
   doesn't have (S+A band, words for S+A+T): the band's edge moves to leave the box out (bottom edge for words below the
   staff's lines, top edge for words above), so the words count for the system or the staff they now sit in (lyResort,
   same undo step). l.cut = [staff index, its y, its h before]: when the line is set back to the staff's voices (or
   Automatic) while that edge is still where it was put, the band gets its old size back. Lines placed by hand (l.own)
   keep their staff. */
function lyBandFit(sy: StaffSystem, k: LineOwner, l: any) {
  const parts = normParts([l.ps ?? '', ...(l.sp || []).map((x: any) => x.ps || '')].join('')), mid = lyMid(l), GAP = 0.002;
  if (l.cut) {
    const [i, y0, h0] = l.cut, s = sy.staves[i];
    if (s && (l.ps == null && !l.sp || [...parts].every(c => ownP(s).includes(c)))) {
      if (Math.abs(s.y + s.h - (l.y - GAP)) < 0.003 || Math.abs(s.y - (l.y + l.h + GAP)) < 0.003) {
        if (Array.isArray(s.l)) s.l = [r3(s.l[0] + s.y - y0), s.l[1]];
        s.y = y0; s.h = h0; delete l.cut;
        return tx('Staff band back to its size: the words are its own again.');
      }
      delete l.cut;
    }
    return '';
  }
  if (k === '' || l.own || !parts) return '';
  const s = sy.staves[k]; if (!s || mid < s.y || mid > s.y + s.h) return '';
  const own = ownP(s); if (!own || [...parts].every(c => own.includes(c))) return '';
  const [a, b] = staffLines(s, l.sk?.[0]), was = [k, s.y, s.h];
  if (mid > b && l.y - GAP > b + 0.004) s.h = r3(l.y - GAP - s.y);
  else if (mid < a && l.y + l.h + GAP < a - 0.004) { const bot = s.y + s.h, ny = r3(l.y + l.h + GAP); if (Array.isArray(s.l)) s.l = [r3(s.l[0] + s.y - ny), s.l[1]]; s.y = ny; s.h = r3(bot - ny); }
  else return '';
  l.cut = was;
  return tx('The band of staff {n} now ends at these words, so they count for {parts}, not only for the staff.', { n: k + 1, parts: lyPN(parts) });
}
function insertStaff(st: Staff[], k: number) {
  const nb = st[k - 1] || st[k], hh = nb.h, gap = 0.02;
  let y;
  if (k === 0) y = st[0].y - hh - gap;
  else if (k === st.length) y = st[k - 1].y + st[k - 1].h + gap;
  else y = (st[k - 1].y + st[k - 1].h + st[k].y) / 2 - hh / 2;
  y = Math.min(0.995 - hh, Math.max(0.005, y));
  st.splice(k, 0, { c: staffKind(nb) === 'pf' ? 'tr' : staffKind(nb), p: '', y: r3(y), h: hh });
}
// Every change to the layout goes through here: one undo step, saved, redrawn. fn gets the systems by page.
// more: what else the undo step has to know, worked out after the change.
function editSystems(fn: any, more?: () => object) {
  const sc = piece.score;
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, sys: sc!.systems || null })); if (pointsUndo.length > 100) pointsUndo.shift();
  const all: any = sc!.systems || {}, before = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.stringify(v)]));
  const geo = (sy: any) => sy.staves.map((s: Staff) => s.y + ':' + s.h).join(), was = new Map(Object.values(all).flat().map((sy: any) => [sy, geo(sy)]));
  fn(all);
  if (more) pointsUndo.push(JSON.stringify({ ...JSON.parse(pointsUndo.pop()!), ...more() }));
  // A staff moved or resized: lines of text sort themselves again (same undo step), see lyResort.
  let moved = 0;
  for (const sy of Object.values(all).flat()) if (was.has(sy) && was.get(sy) !== geo(sy)) moved += lyResort(sy);
  if (moved) setTimeout(() => toast(txn('{n} lines of text now belong to another staff or the whole system.', moved), 3500), 0);
  for (const sy of Object.values(all).flat()) for (const x of (sy as StaffSystem).staves) if (x.px) { x.p = ownP(x); delete x.px; }
  for (const k of Object.keys(all)) { all[k] = all[k].filter((sy: StaffSystem) => sy.staves?.length).sort((a: StaffSystem, b: StaffSystem) => sysTop(a) - sysTop(b)); if (!all[k].length) delete all[k]; }
  if (Object.keys(all).length) sc!.systems = all; else delete sc!.systems;
  savePiece(); renderStaves(); setMode(mode, true);
  for (const k of Object.keys(all)) if (before[k] !== JSON.stringify(all[k])) fillLines(+k);
}
/* Dan 2026-12-21: a line of text inside a staff's band belongs to that staff, a line outside every band to the whole
   system. Lines whose owner was picked by hand (Words for…, l.own) stay where they are. Returns how many moved. */
function lyResort(sy: any) {
  const sel = stSel?.j != null ? stSelEl() : null; let n = 0;
  for (const o of lyAll(sy)) {
    if (o.l.own) continue;
    const mid = o.l.y + o.l.h / 2, k = sy.staves.findIndex((s: Staff) => mid >= s.y && mid <= s.y + s.h), to = k < 0 ? '' : k;
    if (to === o.k) continue;
    const from = o.k === '' ? sy : sy.staves[o.k], dst = to === '' ? sy : sy.staves[to];
    from.ly.splice(from.ly.indexOf(o.l), 1); if (!from.ly.length) delete from.ly;
    dst.ly = [...(dst.ly || []), o.l].sort((a, b) => a.y - b.y); n++;
  }
  if (sel && n) for (const o of lyAll(sy)) if (o.l === sel) { const own = o.k === '' ? sy : sy.staves[o.k]; stSel = { ...stSel, k: o.k, j: own.ly.indexOf(sel) }; }
  return n;
}
const editStaff = (n: number, si: number, fn: any) => editSystems((all: any[]) => { const sy = all[n]?.[si]; if (sy) fn(sy.staves, sy, all); });
const delStaff = (n: number, si: number, k: number) => editStaff(n, si, (st: Staff[]) => st.splice(k, 1));
// Tap on a staff label: its kind (treble, bass, piano) and the voices that sing from it.
function staffSheet(n: number, si: number, k: number) { if (piece.score!.systems?.[n]?.[si]?.staves?.[k]) showSheet(tx('Staff {n}', { n: k + 1 }), UI.Staff, { n, si, k }); }
// A new line of text under a staff (below its last one), about as tall as detected lyrics.
function addLyricLine(n: number, si: number, k: LineOwner) {
  editStaff(n, si, (st: any) => {
    const s = st[k]; if (!s) return;
    const [, bot] = staffLines(s), lh = r3(Math.max(0.008, (bot - staffLines(s)[0]) * 0.55)), last = s.ly?.[s.ly.length - 1];
    const y = r3(Math.min(0.995 - lh, last ? last.y + last.h + 0.002 : bot + lh * 0.6));
    const nl = { y, h: lh, hand: 1, ...(s.sk && { sk: s.sk }) };
    s.ly = [...(s.ly || []), nl].sort((a, b) => a.y - b.y); stSel = { n, si, k, j: s.ly.indexOf(nl) };
  });
  suggestWords();
}
// Tap on a line of text: who sings it (per section, when the parts change along it), which verse it holds, its width,
// whose words they are (the whole system, or one staff), add another, or remove it.
function lyricLineSheet(n: number, si: number, k: any, j: number, sec: any = 0) { if (lyLine(n, si, k, j)[1]) showSheet(tx('Line of text {n}', { n: j + 1 }), UI.WordLine, { n, si, k, j, start: sec }); }
const stIdx = (b: Element) => [+(b as HTMLElement).dataset.n!, +(b as HTMLElement).dataset.s!, +(b as HTMLElement).dataset.k!];
let stDrag: any = null, stMoved = 0;
// Shared handle between two touching bands: the lower edge of one and the upper edge of the next move as one.
let stJoin: any = null;
const stBand = (n: number, id: string) => { const [si, k] = id.split(':').map(Number); return { si, k, s: piece.score!.systems?.[n]?.[si]?.staves?.[k], el: scoreEl.querySelector(`.staff[data-n="${n}"][data-s="${si}"][data-k="${k}"]`) }; };
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const b = e.target.closest<HTMLElement>('.stjoin'); if (!b || !staffOn() || e.button > 0) return;
  const n = +(b as HTMLElement).dataset.n!, A = stBand(n, (b as HTMLElement).dataset.a!), B = stBand(n, (b as HTMLElement).dataset.b!); if (!A.s || !B.s) return;
  stJoin = { b, n, A, B, pg: b.closest<HTMLElement>('.page'), y0: e.clientY, m0: +b.dataset.y!, top0: parseFloat(b.style.top) / 100, id: e.pointerId, moved: false };
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
const joinAt = (d: any, e: UiEvent) => Math.min(d.B.s.y + d.B.s.h - 0.008, Math.max(d.A.s.y + 0.008, d.m0 + (e.clientY - d.y0) / d.pg.getBoundingClientRect().height));
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = stJoin; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientY - d.y0) < 5) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const m = joinAt(d, e), bot = d.B.s.y + d.B.s.h;
  d.b.style.top = (d.top0 + m - d.m0) * 100 + '%';
  if (d.A.el) { placeStaff(d.A.el, { ...d.A.s, h: m - d.A.s.y }, d.pg); d.A.el.classList.add('dragging'); }
  if (d.B.el) { placeStaff(d.B.el, { ...d.B.s, y: m, h: bot - m }, d.pg); d.B.el.classList.add('dragging'); }
}, true);
const stJoinDrop = (e: UiEvent) => {
  const d = stJoin; if (!d || e.pointerId !== d.id) return;
  stJoin = null; ptDragEnd = Date.now(); e.stopPropagation();
  if (!d.moved) return;
  const m = r3(joinAt(d, e));
  editSystems((all: Systems) => {
    const A = all[d.n]?.[d.A.si]?.staves?.[d.A.k], B = all[d.n]?.[d.B.si]?.staves?.[d.B.k]; if (!A || !B) return;
    A.h = r3(m - A.y);
    const bot = B.y + B.h; if (Array.isArray(B.l)) B.l = [r3(B.l[0] + B.y - m), B.l[1]];
    B.y = m; B.h = r3(bot - m);
  });
};
scoreEl.addEventListener('pointerup', stJoinDrop, true); scoreEl.addEventListener('pointercancel', stJoinDrop, true);
// A line of text on the layout: the system's (k '') or a staff's, its index j. Returns [list, line].
function lyLine(n: number, si: number, k: any, j: number): [WordLine[], WordLine] | [] {
  const sy = piece.score!.systems?.[n]?.[si]; if (!sy) return [];
  const list = k === '' ? sy.ly : sy.staves[k]?.ly; return list?.[j] ? [list, list[j]] : [];
}
const lyIdx = (b: Element): [number, number, LineOwner, number] => [+(b as HTMLElement).dataset.n!, +(b as HTMLElement).dataset.s!, (b as HTMLElement).dataset.k === '' ? '' : +(b as HTMLElement).dataset.k!, +(b as HTMLElement).dataset.j!];
// Sideways handles of the picked line of text: its two ends (x0 / x1) and the splits where the parts change.
let lyHx: any = null;
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  const b = e.target.closest<HTMLElement>('.lygrip.side, .lysplit'); if (!b || !staffOn() || e.button > 0) return;
  const [n, si, k, j] = lyIdx(b), [, l] = lyLine(n, si, k, j); if (!l) return;
  // With ends suggested, a drag starts from those: the other end takes its own.
  const pg = b.closest<HTMLElement>('.page'), c = cropOf(piece.score, n), sug = b.classList.contains('side') && lySug?.l === l && lySug.w ? lySug : null, [a, z] = sug ? [sug.a, sug.b] : lySpan(l, c);
  lyHx = { sug, sy: piece.score!.systems![n][si], b, box: b.closest<HTMLElement>('.lyline'), pg, n, si, k, j, c, a, z, x0: e.clientX, id: e.pointerId, moved: false,
    what: b.classList.contains('l') ? 'l' : b.classList.contains('r') ? 'r' : +(b as HTMLElement).dataset.sp!, sp: (l.sp || []).map((x) => ({ ...x })) };
  lyHx.mates = dragMates(lyHx, l);
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = lyHx; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
  if (!d.moved) { main.classList.toggle('lysnapping', lySnapOn()); if (d.sug) { d.box.querySelector('.lysug')?.remove(); d.box.querySelectorAll('.lygrip.side').forEach((g: HTMLElement) => g.removeAttribute('style')); } }
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const r = d.pg.getBoundingClientRect(), x = r3(snapBar(d.sy, Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), r.width));
  const xs = d.sp.map((s: any) => s.x).filter((v: number) => v > d.a && v < d.z);
  if (d.what === 'l') d.a = Math.min(x, (xs[0] ?? d.z) - 0.02);
  else if (d.what === 'r') d.z = Math.max(x, (xs[xs.length - 1] ?? d.a) + 0.02);
  else { const i = d.what, lo = i ? d.sp[i - 1].x : d.a, hi = d.sp[i + 1]?.x ?? d.z; d.sp[i].x = r3(Math.min(hi - 0.02, Math.max(lo + 0.02, x))); }
  if (typeof d.what === 'number') d.b.style.left = ((d.sp[d.what].x - d.a) / (d.z - d.a) * 100) + '%';
  else { d.box.style.left = d.a * 100 + '%'; d.box.style.right = (1 - d.z) * 100 + '%'; }
  moveMates(d); d.box.classList.add('dragging');
}, true);
const lyHxDrop = (e: UiEvent) => {
  const d = lyHx; if (!d || e.pointerId !== d.id) return;
  lyHx = null; main.classList.remove('lysnapping'); ptDragEnd = Date.now(); e.stopPropagation();
  if (!d.moved) return;
  let more: LineSug[] = [];
  if ((d.what === 'l' || d.what === 'r') && lySug?.l === lyLine(d.n, d.si, d.k, d.j)[1]) { more = lySug.more || []; lySug = null; }   // ends set by hand: no suggestion; the lines added with it keep their words
  editStaff(d.n, d.si, () => {
    for (const o of more) { o.l.w = o.w; if (o.l.x0 != null) o.l.x0 = o.a; if (o.l.x1 != null) o.l.x1 = o.b; }
    const [, l] = lyLine(d.n, d.si, d.k, d.j); if (!l) return;
    if (d.sug) { l.w = d.sug.w; delete l.ext; if (l.x0 != null) l.x0 = d.sug.a; if (l.x1 != null) l.x1 = d.sug.b; }
    // Only the dragged end is set, here and in the lines that go along.
    if (d.what === 'l') setLyEnd(l, 'l', d.a, d.c);
    if (d.what === 'r') setLyEnd(l, 'r', d.z, d.c);
    dropMates(d);
    if (d.sp.length) l.sp = d.sp.sort((p: any, q: any) => p.x - q.x); else delete l.sp;
  });
};
scoreEl.addEventListener('pointerup', lyHxDrop, true); scoreEl.addEventListener('pointercancel', lyHxDrop, true);
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  // The picked box of words moves by a drag anywhere on it (Dan 2026-12-23); drags elsewhere scroll.
  const b = e.target.closest<HTMLElement>('.stlbl, .stgrip, .lylbl, .lygrip:not(.side)') || (stDraw || e.target.closest<HTMLElement>('button') ? null : e.target.closest<HTMLElement>('.lyline.sel')); if (!b || !staffOn() || e.button > 0) return;
  const ly = b.matches('.lylbl, .lygrip, .lyline'), [n, si, k, j]: any[] = ly ? lyIdx(b) : stIdx(b);
  const s = ly ? lyLine(n, si, k, j)[1] : piece.score!.systems?.[n]?.[si]?.staves?.[k]; if (!s) return;
  stDrag = { b, band: b.closest<HTMLElement>(ly ? '.lyline' : '.staff'), pg: b.closest<HTMLElement>('.page'), n, si, k, j, ly, grip: b.matches('.stgrip, .lygrip'), top: b.classList.contains('top'), y0: e.clientY, x0: e.clientX, dx: 0, span: ly && lySpan(s, cropOf(piece.score, n)), s0: { ...s }, s: { ...s }, id: e.pointerId, moved: false };
  if (ly) stDrag.mates = dragMates({ n, si, k, j, pg: stDrag.pg, c: cropOf(piece.score, n) }, s as WordLine);
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = stDrag; if (!d || e.pointerId !== d.id) return;
  // A second finger: zooming, not moving. The elements stay until the fingers are up, or the zoom would lose them.
  if (pinch || ppinch) { d.off = true; if (d.ly) { d.band.style.cssText = lyBox(d.s0, d.pg, d.span[0], d.span[1]); placeLySel(); } else placeStaff(d.band, d.s0, d.pg); }
  if (d.off) return;
  const px = e.clientX - d.x0, move = d.ly && !d.grip, SIDE = 12;
  if (!d.moved && Math.abs(e.clientY - d.y0) < 5 && !(move && Math.abs(px) > SIDE)) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const pr = d.pg.getBoundingClientRect(), dy = (e.clientY - d.y0) / pr.height, s0 = d.s0;
  // Sideways too, but only after a clear move, so that moving a box up or down doesn't shift it off its words.
  if (move) {
    d.pg.querySelector('.stctx')?.remove();   // back when the box is let go
    if (Math.abs(px) > SIDE) d.side = true;
    const c = cropOf(piece.score, d.n), [a, z] = d.span;
    d.dx = d.side ? Math.max(Math.min(0, c.l - a), Math.min(Math.max(0, c.r - z), (px - Math.sign(px) * Math.min(SIDE, Math.abs(px))) / pr.width)) : 0;
  }
  // Top handle: the top edge moves, the bottom stays put (and the five lines stay where they are on the page).
  if (d.top) { const bot = s0.y + s0.h, y = Math.min(bot - 0.008, Math.max(0, bot - 0.3, s0.y + dy)); d.s.y = r3(y); d.s.h = r3(bot - y); if (Array.isArray(s0.l)) d.s.l = [r3(s0.l[0] + s0.y - d.s.y), s0.l[1]]; }
  else if (d.grip) d.s.h = r3(Math.min(0.3, Math.max(0.008, s0.h + dy)));
  else d.s.y = r3(Math.min(1 - s0.h, Math.max(0, d.ly ? snapRow(d, s0.y + dy, pr.height) : s0.y + dy)));
  if (d.ly && d.grip) for (const m of d.mates) if (m.el) m.el.style.cssText = lyBox({ ...m.l, y: m.l.y + d.s.y - s0.y, h: d.s.h }, d.pg, m.a, m.z);   // the same height for all
  if (d.ly) { d.band.style.cssText = lyBox(d.s, d.pg, d.span[0] + d.dx, d.span[1] + d.dx); placeLySel(); } else placeStaff(d.band, d.s, d.pg);
  d.band.classList.add('dragging');
}, true);
const stDrop = (e: UiEvent) => {
  const d = stDrag; if (!d || e.pointerId !== d.id) return;
  stDrag = null; ptDragEnd = Date.now(); e.stopPropagation();
  if (d.off) { setTimeout(() => { if (piece) renderStaves(); }, 0); return; }
  if (d.moved) { stMoved = Date.now(); const r = d.pg.getBoundingClientRect(); stTap = { n: d.n, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
  if (d.ly) {
    if (d.moved) {
      editStaff(d.n, d.si, (st: Staff[], sy: StaffSystem) => {
        const list = d.k === '' ? sy.ly : st[d.k]?.ly; if (!list?.[d.j]) return;
        const nl = { ...list[d.j], y: d.s.y, h: d.s.h };
        if (d.grip) for (const m of d.mates as DragMate[]) setRow(m.l, m.l.y + d.s.y - d.s0.y, d.s.h);
        if (d.dx) { nl.x0 = r3(d.span[0] + d.dx); nl.x1 = r3(d.span[1] + d.dx); if (nl.sp) nl.sp = nl.sp.map(s => ({ ...s, x: r3(s.x + d.dx) })); }
        if (Math.abs(d.dx) > 0.01 || Math.abs(d.s.y + d.s.h / 2 - d.s0.y - d.s0.h / 2) > d.s0.h * 0.4) { delete nl.w; delete nl.ext; delete nl.be; }   // moved to other words
        list[d.j] = nl; list.sort((a, b) => a.y - b.y); stSel = { n: d.n, si: d.si, k: d.k, j: list.indexOf(nl) };
      });
      suggestWords();
    }
    else if (!d.grip && d.b !== d.band) {
      // The label of the picked line: who sings it, from the menu (a split line: its sheet, which has every section).
      const sy = piece.score!.systems?.[d.n]?.[d.si], [, l] = lyLine(d.n, d.si, d.k, d.j);
      if (sy && l) partsBar(d.n, d.si, d.k, d.j);
    }
    return;
  }
  // A staff moved by its label takes its lines of text along.
  if (d.moved) { editStaff(d.n, d.si, (st: Staff[]) => { const dy = d.grip ? 0 : d.s.y - st[d.k].y, ns = st[d.k] = { ...st[d.k], y: d.s.y, h: d.s.h }; if (d.s.l) ns.l = d.s.l; if (!d.grip) delete ns.l; if (dy && ns.ly) ns.ly = ns.ly.map((l: WordLine) => ({ ...l, y: r3(Math.min(1 - l.h, Math.max(0, l.y + dy))) })); st.sort((a, b) => a.y - b.y); stSel = { n: d.n, si: d.si, k: st.indexOf(ns) }; }); return; }
  if (!d.grip) pickSt({ n: d.n, si: d.si, k: d.k });
};
// First tap picks a staff or line (handles + its tool bar); a tap on the picked one opens all its settings.
function pickSt(sel: any) {
  if (stSel && ['n', 'si', 'k', 'j'].every(x => stSel[x] === sel[x])) return (sel.tx != null && (stSel.tx = sel.tx)), sel.j == null ? staffSheet(sel.n, sel.si, sel.k) : lyricLineSheet(sel.n, sel.si, sel.k, sel.j);
  stSel = sel; barSel = null; renderStaves();
}
scoreEl.addEventListener('pointerup', stDrop, true); scoreEl.addEventListener('pointercancel', stDrop, true);
scoreEl.addEventListener('click', (e: UiEvent) => {
  if (!staffOn()) return;
  if (e.target.closest<HTMLElement>('.stctx, .stlock, .sybars, .btime')) return;
  if (Date.now() - stMoved < 400) { e.stopPropagation(); return; }   // the end of a drag, not a tap
  if (e.target.closest<HTMLElement>('.stlbl, .stgrip, .stjoin, .lylbl, .lygrip, .lysplit')) { e.stopPropagation(); return; }
  const chip = e.target.closest<HTMLElement>('.lyps[data-sec]');
  if (chip) { e.stopPropagation(); const [n, si, k, j] = lyIdx(chip); partsBar(n, si, k, j, +(chip as HTMLElement).dataset.sec!); return; }
  if (Date.now() - drawEnd < 400 || Date.now() - pinchEnd < 450) return;
  // In the Bar tab a tap picks the bar; while bars are being skipped it ends that.
  if (staffTab === 'bar') { if (barSel) { barSel = null; renderStaves(); } else tapBar(e); return; }
  // A tap on a band or a dashed box picks it; a tap on the bare page lets go.
  const ly = e.target.closest<HTMLElement>('.lyline'), sf = e.target.closest<HTMLElement>('.staff');
  // Where on the box it was tapped (page x): its tool bar opens there and Split splits there (Dan 2026-12-21).
  if (ly) { const [n, si, k, j] = lyIdx(ly), r = ly.closest<HTMLElement>('.page')!.getBoundingClientRect(); pickSt({ n, si, k, j, tx: r3((e.clientX - r.left) / r.width) }); }
  else if (sf) { const [n, si, k] = stIdx(sf); pickSt({ n, si, k }); }
  else if (stSel || barSel) { stSel = barSel = null; renderStaves(); }
}, true);
// The background beside the pages lets go as well (Dan 2026-12-28), when the press began there: not the end of a drag off the page.
let pressBeside = false; const lineGap = (el: Element) => el === scoreEl && isLine(scoreEl);   // continuous view has its background inside
main.addEventListener('pointerdown', (e: UiEvent) => { pressBeside = e.target === main || lineGap(e.target); });
main.addEventListener('click', (e: UiEvent) => {
  if (!pressBeside || !(e.target === main || lineGap(e.target)) || !staffOn() || Date.now() - pinchEnd < 450) return;
  if (stSel || barSel || barPick || barless) { stSel = barSel = barPick = barless = null; renderStaves(); }
});
/* Draw a text box (for a line of words detection missed): armed with Lyrics › Draw, or with a mouse just drag on the page (Systems and Lyrics tabs).
   The box goes to the staff it sits in (lyrics under a staff are inside its band), else the staff above it. */
let lyDraw: any = null, drawEnd = 0;
scoreEl.addEventListener('pointerdown', (e: UiEvent) => {
  if (!staffOn() || e.button > 0 || e.target.closest<HTMLElement>('button, .stctx')) return;
  if (!stDraw && (e.pointerType !== 'mouse' || !/systems|lyrics/.test(staffTab))) return;   // on the other tabs the mouse moves the page
  const pg = e.target.closest<HTMLElement>('.page'); if (!pg) return;
  const r = pg.getBoundingClientRect();
  lyDraw = { pg, n: +(pg as HTMLElement).dataset.p!, y0: (e.clientY - r.top) / r.height, x0: (e.clientX - r.left) / r.width, cy: e.clientY, id: e.pointerId, el: null, armed: stDraw, count: stDraw ? lyDrawN : 1 };
  e.preventDefault();
});
scoreEl.addEventListener('pointermove', (e: UiEvent) => {
  const d = lyDraw; if (!d || e.pointerId !== d.id) return;
  if (!d.el && Math.abs(e.clientY - d.cy) < 6) return;
  e.preventDefault();
  const r = d.pg.getBoundingClientRect(), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), c = cropOf(piece.score, d.n);
  if (!d.el) { d.el = h('div', { class: 'lydraft' }, ...Array.from({ length: d.count - 1 }, (_, i) => h('i', { style: `top:${(i + 1) / d.count * 100}%` }))); d.pg.append(d.el); try { d.pg.setPointerCapture(e.pointerId); } catch {} }
  d.y1 = y; d.x1 = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  // Narrower than most of the width: the box covers only that stretch (words for some voices later in the system).
  const [xa, xb] = lyDrawX(d, c);
  main.classList.toggle('lysnapping', lySnapOn());
  Object.assign(d.el.style, { left: xa * 100 + '%', right: (1 - xb) * 100 + '%', top: Math.min(d.y0, y) * 100 + '%', height: Math.abs(y - d.y0) * 100 + '%' });
});
const lyDrawDrop = (e: UiEvent) => {
  const d = lyDraw; if (!d || e.pointerId !== d.id) return;
  lyDraw = null; d.el?.remove(); main.classList.remove('lysnapping');
  // In draw mode a tap without a drag adds a box of the usual size (PDF-26).
  if (!d.el && d.armed && e.type === 'pointerup') { drawEnd = Date.now(); if (d.count > 1) addTappedVerses(d.n, d.x0, d.y0, d.count); else addTappedLine(d.n, d.x0, d.y0); return; }
  if (!d.el || e.type === 'pointercancel') return;
  drawEnd = Date.now();
  const y = r3(Math.min(d.y0, d.y1)), hh = r3(Math.abs(d.y1 - d.y0));
  const xs = lyDrawX(d, cropOf(piece.score, d.n));
  if (d.count > 1) { if (hh >= 0.005 * d.count) addDrawnVerses(d.n, y, hh, xs, d.count); else toast(tx('Drag over all {n} lines, from the top of the first to the bottom of the last.', { n: d.count }), 4000); }
  else if (hh >= 0.005) addDrawnLine(d.n, y, hh, xs);
};
function lyDrawX(d: any, c: Crop) {
  const a = Math.max(c.l, Math.min(d.x0, d.x1 ?? d.x0)), b = Math.min(c.r, Math.max(d.x0, d.x1 ?? d.x0));
  if (b - a >= (c.r - c.l) * 0.8 || b - a <= 0.03) return [c.l, c.r];
  const sy = systemAt(piece.score, d.n, (d.y0 + (d.y1 ?? d.y0)) / 2, (a + b) / 2), w = d.pg.offsetWidth, [p, q] = [snapBar(sy, a, w), snapBar(sy, b, w)];
  return q - p > 0.03 ? [r3(p), r3(q)] : [r3(a), r3(b)];
}
/* Snap (Lyrics tab, on by default; PDF-23, Dan 2026-12-26): an end of a text box, drawn or dragged close to a barline or to where the
   system starts or ends, goes right there. */
const lySnapOn = () => !!ls.get('lySnap'), SNAP_PX = 16;
function snapBar(sy: StaffSystem | null | undefined, x: number, width: number) {
  if (!lySnapOn() || !(sy?.bars?.length! > 1)) return x;
  const b = sy!.bars!.reduce((m, v) => Math.abs(v - x) < Math.abs(m - x) ? v : m);
  return Math.abs(b - x) * width <= SNAP_PX ? b : x;
}
$('#lySnapBtn').onclick = () => { ls.set('lySnap', !lySnapOn()); updatePointCtx(); toast(lySnapOn() ? tx('The ends of text boxes snap to the barlines.') : tx('Text boxes no longer snap to the barlines.')); };
// Draw, then a tap: a box where it was tapped, as high as the others of the system, else of the page, else of the song. It reaches
// to the boxes beside it; suggestWords then finds where its words are. A tap on a box picks that one.
function addTappedLine(n: number, x: number, y: number) {
  const sc = piece.score, sy = systemAt(sc, n, y, x), c = cropOf(sc, n);
  if (!sy) return addDrawnLine(n, y, 0.012, [c.l, c.r]);   // says that there are no staves
  const at = (o: { l: WordLine }) => o.l.y + lyRise(o.l, x), all = lyAll(sy);
  const hit = all.find(o => { const [a, b] = lyWordSpan(o.l, c); return y >= at(o) && y <= at(o) + o.l.h && x >= a && x <= b; });
  if (hit) { stDraw = false; stSel = { n, si: pageSystems(sc, n).indexOf(sy), k: hit.k, j: hit.j, tx: r3(x) }; return renderStaves(); }
  const hh = usualHeight(n, sy);
  let l = c.l, r = c.r;
  for (const o of all) { if (Math.abs(at(o) + o.l.h / 2 - y) > hh * 0.7) continue; const [p, q] = lyWordSpan(o.l, c); if (q <= x) l = Math.max(l, q + 0.004); if (p >= x) r = Math.min(r, p - 0.004); }
  addDrawnLine(n, r3(Math.min(0.995 - hh, Math.max(0, y - hh / 2))), hh, [l, r], x);
}
scoreEl.addEventListener('pointerup', lyDrawDrop); scoreEl.addEventListener('pointercancel', lyDrawDrop);
// at: the page x where y is meant (a tilted scan), else the middle of the box.
function addDrawnLine(n: number, y: number, hh: number, xs: number[], at = (xs[0] + xs[1]) / 2) {
  const sy = systemAt(piece.score, n, y + hh / 2, at);
  if (!sy) return noStaves();
  const si = pageSystems(piece.score, n).indexOf(sy), st = sy.staves;
  // On a tilted scan the box takes the system's tilt: its middle stays where it was drawn.
  const tilt = st.find(s => s.sk)?.sk; if (tilt) y = r3(y - lyRise({ sk: tilt }, at));
  const mid = y + hh / 2;
  // Inside a staff's band: that staff's words; outside all of them: the whole system's (same rule as lyResort).
  const k = st.findIndex(s => mid >= s.y && mid <= s.y + s.h);
  stDraw = false;
  const c = cropOf(piece.score, n), line: any = { y, h: hh, hand: 1, ...(xs && xs[0] > c.l + 0.006 && { x0: xs[0] }), ...(xs && xs[1] < c.r - 0.006 && { x1: xs[1] }) };
  if (tilt) line.sk = tilt;
  const to = k < 0 ? '' : k;
  editStaff(n, si, (list: any[], sy: StaffSystem) => { const s = to === '' ? sy : list[k]; s.ly = [...(s.ly || []), line].sort((a, b) => a.y - b.y); stSel = { n, si, k: to, j: s.ly.indexOf(line) }; barEnds(sy, n, true); });
  suggestWords();
  toast(to === '' ? tx('Line of text added for the whole system. Tap it again to set who sings it.') : tx('Line of text added to staff {n}. Tap it again to set who sings it and whose words they are.', { n: k + 1 }), 4000);
}
$('#tabRow').addEventListener('click', (e: UiEvent) => { const b = e.target.closest<HTMLElement>('.tab'); if (b) setTab((b as HTMLElement).dataset.tab === activeTab() ? null : (b as HTMLElement).dataset.tab); });
$('#ctxLockBtn').onclick = (e: UiEvent) => {
  const v = pageInView(); if (!v) return;
  const all = pageNums(), last = v.n === Math.max(...all);
  if (all.length < 2) return toggleLock(v.n);
  const set = (on: boolean) => [
    [tx(on ? 'Lock page {n}' : 'Unlock page {n}', { n: v.n + 1 }), () => { if (pageLocked(v.n) !== on) toggleLock(v.n); }],
    ...(v.n > 0 && !last ? [[tx(on ? 'Lock from here down' : 'Unlock from here down'), () => lockFrom(v.n, on)]] : []),
    [tx(on ? 'Lock all pages' : 'Unlock all pages'), () => lockFrom(0, on)]];
  // The other way round for all pages too, when some of them are in that state.
  const on = !pageLocked(v.n), other = all.some(n => pageLocked(n) === on) ? [set(!on).at(-1)] : [];
  toolMenu(e.currentTarget as HTMLButtonElement, [...set(on), ...other], tx('Lock a page to protect its systems, bars and lyrics lines from changes.'));
};
// Finding bar numbers changes little (staves, voices and text lines stay), so a locked page only asks for a second tap.
let barArm: any = null;   // { pages, timer } while waiting for it
function disarmBars() { clearTimeout(barArm?.timer); barArm = null; const b = $('#barDetectBtn'); b.classList.remove('armed'); updatePointCtx(); }
function runBars(n: number) {
  if (!withSystems(n) || !pageLocked(n)) return detectBars([n]);
  barArm = { pages: [n], timer: setTimeout(disarmBars, 6000) };
  const b = $('#barDetectBtn'); b.classList.add('armed'); setTool(b, tx('Locked: tap again'), 'lock', tx('Locked: tap again'));
  toast(tx('Page {n} is locked. Tap again to find its bar numbers anyway; staves and text lines stay as they are.', { n: n + 1 }), 5500);
}
$('#barDetectBtn').onclick = (e: UiEvent) => {
  if (barArm) { const { pages } = barArm; disarmBars(); return detectBars(pages, true); }
  const v = pageInView(); if (!v) return;
  if (pageNums().length < 2 && pickedSystem(v.n) == null) return runBars(v.n);
  barDetectMenu(e.currentTarget as HTMLButtonElement, v.n);
};
$('#ctxClearBtn').onclick = (e: UiEvent) => { const v = pageInView(); if (v) (ptOn() ? pointClearMenu : clearMenu)(e.currentTarget as HTMLButtonElement, v.n); };
$('#stAddBtn').onclick = () => addStaves();
$('#lyDetectBtn').onclick = (e: UiEvent) => { const v = pageInView(); if (v) lyDetectMenu(e.currentTarget as HTMLButtonElement, v.n); };
$('#barCutBtn').onclick = () => { barCut = !barCut; stSel = barSel = barPick = barless = null; renderStaves(); };
$('#lyDrawBtn').onclick = (e: UiEvent) => { if (!stDraw) return drawMenu(e.currentTarget as HTMLButtonElement); stDraw = false; stSel = null; renderStaves(); };
$('#barOffBtn').onclick = () => { if (barSel) { barSel = null; renderStaves(); } else uncountedBars(); };
// Point preview (dashed markers on each staff): of the selected point, of every point, or off; remembered on this
// device. The system highlight stays.
$('#ptPrevBtn').onclick = (e: UiEvent) => {
  const all = ptPrevAll(), one = !all && ls.get('ptPreview');
  const set = (o: boolean, al: boolean) => () => { ls.set('ptPreview', o); ls.set('ptPrevAll', al); syncPtPrev(); if (piece) renderDots(); };
  toolMenu(e.currentTarget as HTMLButtonElement, [[tx('Selected point'), set(true, false), one], [tx('All points'), set(true, true), all], [tx('Off'), set(false, false), !all && !one],
    [tx('Light up the lyrics as in practice'), () => { ls.set('ptLit', !ptLit()); if (piece) renderDots(); }, ptLit(), true], null, showItem('times')], tx('Show where a point will be highlighted on the staves and in the lyrics.'));
};
function syncPtPrev() {
  setTool($('#ptPrevBtn'), tx('Preview') + ' ▾');
}
syncPtPrev();
$('#ptAddBtn').onclick = () => { ptAdd = !ptAdd; updatePointsHint(); };
$('#ptFullBtn').onclick = $('#crFullBtn').onclick = () => { pdfFull = !pdfFull; syncPdfBar(); };
$('#stDetectBtn').onclick = (e: UiEvent) => {
  if (stSel && stSel.j == null && stSelEl()) return redetectSystem(stSel.n, stSel.si);
  const v = pageInView(); if (!v) return;
  if (pageNums().length < 2) return detectStaves([v.n], true);
  toolMenu(e.currentTarget as HTMLButtonElement, pageChoices(v.n, { ok: n => !pageLocked(n), run: detectStaves, again: triedAgain('', v.n) }), tx('Find systems, bars and lyrics automatically. Locked pages are skipped.'));
};
const SHOW_NAMES: Record<string, () => string> = { clef: () => tx('Staff labels'), lyr: () => tx('Lyrics labels'), bars: () => tx('Bar numbers'), allbars: () => tx('Every bar number'), staff: () => tx('Staff highlights'), lybox: () => tx('Lyrics boxes'),
  fill: () => tx('Color all lyrics by voice'), odd: () => tx('Unusual systems'), pts: () => tx('Points with times'), times: () => tx('Estimated bar times'), handles: () => tx('System handles') };
const showItem = (k: string, sub = false) => [SHOW_NAMES[k](), () => { ls.set(showKey(k), !stShow(k)); if (staffOn()) renderStaves(); else renderDots(); }, stShow(k), true, sub];
// The choices of each tab, in groups (Dan 2027-01-02). '#' = the name of a group; '>' = a part of the one above it, gray while that one is off.
const SHOW_TABS: Record<string, string> = { page: '#Bars bars >allbars times #Lyrics lybox >lyr >fill #Systems staff clef', bar: '#Bars allbars times pts #Lyrics lybox >lyr >fill #Systems staff clef', systems: '#Systems staff clef handles odd #Bars bars >allbars times #Lyrics lybox >lyr >fill', lyrics: '#Lyrics lybox >fill #Systems staff odd', rec: 'pts' };
$('#stShowBtn').onclick = (e: UiEvent) => toolMenu(e.currentTarget as HTMLButtonElement, SHOW_TABS[staffOn() ? staffTab : 'rec'].split(' ').map(k => k[0] === '#' ? tx(k.slice(1)) : k[0] === '>' ? showItem(k.slice(1), true) : showItem(k)), tx('Choose what to show on the pages. Each tab remembers its own.'));
// Page › the list of pages with their locks; a tap jumps there.
function jumpPage(n: number) {
  const pg = pageAt(scoreEl, n); if (!pg) return;
  if (lineIn(main)) { lineTo(pg); lastUserScroll = Date.now(); return updatePointCtx(); }
  lastUserScroll = Date.now(); if (isRow(scoreEl)) showRowPage(main, pg); else main.scrollTop += clipOf(pg).getBoundingClientRect().top - main.getBoundingClientRect().top - 4; updatePointCtx();
}
$('#ctxPagesBtn').onclick = (e: UiEvent) => {
  const v = pageInView(); if (!v) return;
  const nums = pageNums(), free = nums.filter(n => !pageLocked(n) && n !== v.n), next = free.find(n => n > v.n) ?? free[0];
  const row = (n: number) => { const s = h('span', { class: 'pgrow' + (pageLocked(n) ? ' lk' : '') }); s.innerHTML = `<svg class="ti" aria-hidden="true"><use href="#i-${pageLocked(n) ? 'lock' : 'unlock'}"/></svg>`; s.append(tx('Page {n}', { n: n + 1 }), h('small', {}, pageLocked(n) ? tx('locked') : tx('unlocked'))); return s; };
  toolMenu(e.currentTarget as HTMLButtonElement, [...(next != null ? [[tx('Next unlocked: page {n}', { n: next + 1 }), () => jumpPage(next)]] : []), ...nums.map(n => [row(n), () => jumpPage(n), n === v.n])], tx('Tap a page to go to it.'));
};
// This page / From this page on / All pages, for tools that can work on a range: fn(pages).
function pageRanges(v: any, fn: any, one?: string | null | undefined, all = tx('All pages')) {
  const nums = pageNums(), on = nums.filter(n => n >= v.n);
  return [[one || tx('This page ({n})', { n: v.n + 1 }), () => fn([v.n])],
    ...(v.n > 0 && on.length > 1 ? [[tx('From this page on'), () => fn(on)]] : []), [all, () => fn(nums)]];
}
// ⋮ menu of the score toolbar: the tools needed now and then; the others are on their tabs (Dan 2026-12-25).
$('#ptMoreBtn').onclick = (e: UiEvent) => {
  const items: any[] = [];
  const sel = stSel && stSel.j == null && piece.score!.systems?.[stSel.n]?.[stSel.si];
  if (sel) {
    const cnt = sel.staves.length, others = Object.values(piece.score!.systems!).flat().filter(sy => sy.staves.length === cnt).length - 1;
    if (others > 0) { const { n, si } = stSel; items.push([txn('Same voices on {n} other systems like this one', others), () => copyVoices(n, si)]); }
  }
  items.push([tx('Fill the text from the PDF…'), fillSheet]);
  items.push([tx('Save the score as a PDF…'), savePdfSheet]);
  items.push([tx('Compare detection (experimental)'), openCompare]);
  items.push([tx('Read lyrics (experimental)'), openRead]);
  toolMenu(e.currentTarget as HTMLButtonElement, items);
};
// desc: one or two sentences above the choices that say what the tool does (Dan).
// at: opens there (a right click) instead of below the button.
function toolMenu(btn: HTMLElement, items: any[], desc = '', at?: { x: number; y: number }) {
  if ($('#toolMenu')) return closeToolMenu();
  const m = h('div', { class: 'pl-menu', role: 'menu', id: 'toolMenu', ...(desc && { 'aria-describedby': 'toolDesc' }) },
    desc ? h('p', { class: 'pl-desc', id: 'toolDesc' }, desc) : null,
    // null = a line between groups. [label, fn, on, multi, sub]: on true/false = a choice of several (ticked when on); multi = each ticked by itself, the menu stays open;
    // sub = part of the one above that isn't: indented, and gray while that one is off.
    // A text = the name of a group.
    ...items.map(it => { if (!it) return h('hr', { class: 'pl-sep' }); if (typeof it === 'string') return h('div', { class: 'pl-head', role: 'presentation' }, it); const [label, fn, on, multi, sub] = it; return h('button', { class: 'pl-mi' + (on ? ' on' : '') + (sub ? ' sub' : ''), role: on == null ? 'menuitem' : multi ? 'menuitemcheckbox' : 'menuitemradio', ...(on != null && { 'aria-checked': String(!!on) }),
      onclick: (e: UiEvent) => { if (multi) { const b = e.currentTarget; (b as HTMLElement).setAttribute('aria-checked', String((b as HTMLElement).classList.toggle('on'))); subs(); } else closeToolMenu(); fn(); } }, label); }));
  const subs = () => { let on = true; for (const b of m.querySelectorAll<HTMLButtonElement>('.pl-mi')) if (b.classList.contains('sub')) b.disabled = !on; else on = b.classList.contains('on'); };
  subs();
  if (items.length > 8) m.style.maxHeight = '60vh';
  document.body.append(m);
  const w = m.offsetWidth, r = at ? { right: at.x + w, top: at.y, bottom: at.y } : btn.getBoundingClientRect(), mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + 4 + mh > innerHeight - 8 && r.top - 4 - mh >= 8 ? r.top - 4 - mh : Math.max(8, Math.min(r.bottom + 4, innerHeight - mh - 8))) + 'px';
  btn.setAttribute('aria-expanded', 'true'); (toolMenu as any).btn = btn;
  setTimeout(() => { document.addEventListener('pointerdown', toolOutside, true); document.addEventListener('keydown', toolEsc); }, 0);
  ((m.querySelector<HTMLElement>('button.on') || m.querySelector('button')) as HTMLElement).focus({ preventScroll: true });
}
/* Dan 2026-12-21: who sings a line of text (or a section of a split line), set right on the page: tapping the box's
   label (or a section's chip, or Sung by) turns its tool bar into the choices of the voice picker. A choice (S, S+A, All, a
   mix used in this piece) closes it; after "+" (2026-12-23) S A T B add or take away one voice and it stays open. */
let lyBar: any = null;   // { l: the line, sec, more }: kept while the line moves to another owner (band trimmed)
function partsBar(n: number, si: number, k: LineOwner, j: number, sec = 0) { stSel = { n, si, k, j }; lyBar = { l: lyLine(n, si, k, j)[1], sec }; renderStaves(); }
// Mixes of voices used in this piece: on its lines of text (boxes) and as part tags in the text ([S+A+T] …).
function usedMixes() {
  const set = new Set(['SA', 'TB']); if (!piece) return [...set];
  for (const list of Object.values((viewsOf(piece).sv?.score.systems || {}) as Systems)) for (const sy of list) for (const o of lyAll(sy)) for (const p of [o.l.ps, ...(o.l.sp || []).map(x => x.ps)]) if (p && p.length > 1 && p !== 'SATB') set.add(p);
  try { const lv = viewsOf(piece).lv; if (lv) for (const p of lyricModel(lv.score).lineParts || []) if (p && p.length > 1 && p !== 'SATB') set.add(normParts(p)); } catch {}
  return [...set].sort((a, b) => a.length - b.length || 'SATB'.indexOf(a[0]) - 'SATB'.indexOf(b[0]));
}
function partsBarItems(sy: StaffSystem, el: any, c: Crop) {
  const { n, si, k, j } = stSel, secs = lySecs(sy, k, el, c), S = secs[Math.min(lyBar.sec, secs.length - 1)], cur = S.auto ? null : S.ps || '';
  const now = S.ps || '', half = lineCodes(S).some(v => v.length > 1), everyone = now === 'SATB' && !half, pick: VoicePick = { value: everyone && !lyBar.more ? [] : [...lineCodes(S)], all: tx('All'), mixes: usedMixes(), onChange: () => {} }; pick.more = lyBar.more ?? (!everyone && needsMore(pick));
  const along = splitLike(el, lyMates(n, si, k, j)).length;   // split together: they get the voices too
  // Dan: once a voice is picked, everything open for the box closes (the box is let go too).
  const close = () => { lyBar = null; stSel = null; };
  const tg = (label: string, on: boolean, fn: () => void, aria?: string) => h('button', { type: 'button', class: 'btn tog', 'aria-pressed': String(!!on), ...(aria && { 'aria-label': aria, title: aria }), onclick: (e: UiEvent) => { e.stopPropagation(); fn(); } }, label);
  const set = (v: string[], done: boolean) => { if (done) close(); setLyParts(n, si, k, j, S.i, v.length ? v : done ? 'SATB' : '', true); }, all = voiceChoices(pick, set);
  // S1, S2, A1 … in one tap (Dan 2026-12-26); third voices, mezzo and baritone are in the line's settings.
  const halves = [...'SATB'].flatMap(b => divChoices(pick, b, v => set(v, !pick.more)).filter(x => /[12]$/.test(x.k)).map(x => tg(b + x.label, x.on, x.pick, x.name))); const bar = (row2: boolean) => all.filter(x => !!x.row2 === row2).map(x => tg(x.label, x.k ? x.on && (x.k.length > 1 || pick.value.includes(x.k)) : everyone && !pick.more, x.pick, x.name));
  // Rows, so nothing has to be scrolled into view (Dan 2026-12-23): All and single voices on top, then their halves, combinations below.
  const row = (...l: any[]) => h('div', { class: 'lyrow' }, ...l.filter(Boolean));
  return [row(
    secs.length > 1 ? h('span', { class: 'small muted lysecname', style: 'align-self:center;padding:0 4px' }, (S.i ? tx('After split {n}', { n: S.i }) : tx('Start')) + (along ? ' · ' + txn('{n} lines', along + 1) : '')) : null,
    // The voices singing it now (Automatic ones too) are pressed.
    ...bar(false),
    tg('+', pick.more!, () => { lyBar.more = !pick.more; renderStaves(); }, tx('Pick several voices')),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Done'), title: tx('Done'), onclick: (e: UiEvent) => { e.stopPropagation(); close(); renderStaves(); } }, '✓')),
  row(...halves),
  row(
    S.i === 0 ? tg(tx('Auto'), cur == null, () => { close(); setLyParts(n, si, k, j, 0, null, true); }, k === '' ? tx('Automatic: {parts}', { parts: autoPN(sy, k, el) }) : tx('Like its staff: {parts}', { parts: autoPN(sy, k, el) })) : null,
    ...bar(true),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('All settings of this line'), title: tx('All settings of this line'), onclick: (e: UiEvent) => { e.stopPropagation(); close(); lyricLineSheet(n, si, k, j, S.i); } }, '⋯'),
    S.i ? h('button', { type: 'button', class: 'btn', onclick: (e: UiEvent) => { e.stopPropagation(); lyBar = null; lyUnsplit(n, si, k, j, S.i, true); } }, tx('Remove split')) : null)];
}
function toolOutside(e: UiEvent) { if (!e.target.closest<HTMLElement>('#toolMenu') && !(toolMenu as any).btn?.contains(e.target)) closeToolMenu(); }
function toolEsc(e: UiEvent) { if (e.key === 'Escape') closeToolMenu(); }
function closeToolMenu() {
  $('#toolMenu')?.remove(); (toolMenu as any).btn?.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', toolOutside, true); document.removeEventListener('keydown', toolEsc);
}
