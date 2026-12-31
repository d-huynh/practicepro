/* ---------- Highlight and follow ---------- */
let markerEl: HTMLElement | null = null, lastCs = -1, lastNs = -1, lastAlso: any = '';
// The singer's next point (other parts' points are skipped; in practice they have no dot). In practice it sits on
// the singer's staff like the current marker; it goes back to its tapped spot when it is no longer next.
function markSoon(root: any, a: any, k: number, sc: Score | null | undefined) {
  // A dot that stops being next fades out where it is (on the staff); it goes back to its own spot once it is hidden.
  root.querySelectorAll('.dot.soon').forEach((d: any) => { if (+d.dataset.a !== k) { d.classList.remove('soon'); const q = a[+d.dataset.a]; if (q?.pt) setTimeout(() => { if (!d.classList.contains('soon')) d.style.top = q.pt[1] * 100 + '%'; }, mode === 'practice' ? 550 : 0); } });
  const d = root.querySelector(`.dot[data-a="${k}"]`); if (!d) return;
  d.classList.add('soon');
  if (mode === 'practice' && a[k]?.pt && sc) d.style.top = markerY(a[k], sc) * 100 + '%';
}
// Practice (Dan 2026-12-15): a line split by soft breaks still reads as one line, so the whole line lights up while
// any of its parts is current (parts for other voices excepted). Edit keeps one part at a time for syncing.
function lightRow(el: HTMLElement, whole: boolean) {
  if (!el) return; el.classList.add('cur');
  const row = el.closest<HTMLElement>('.line'); if (!row) return;
  row.querySelectorAll<HTMLElement>('.seg.jl, .seg.jr').forEach((sg) => sg.classList.remove('jl', 'jr'));
  if (!whole) return;
  const lit = [...row.querySelectorAll<HTMLElement>('.seg')].filter(sg => !sg.closest<HTMLElement>('.jpart.other'));
  lit.forEach((sg, i) => { sg.classList.add('cur'); if (i) sg.classList.add('jl'); if (i < lit.length - 1) sg.classList.add('jr'); });   // square inner corners: one band
}
// Practice (Dan 2026-12-22): lines for different voices can run at the same time ("[S+A] …" with "[S] Ah" above it).
// Every one that includes the singer's voice lights up, not only the last to start. Lines have a start but no end, so
// "at the same time" = the same start, or within a second of each other when the lines are for different voices (they
// are timed in separate passes). r = routeSegs(a, md); returns segment indexes besides a[i]'s own.
const TOGETHER = 1000;
// Every part at once (the full mix, or no voice picked): parts also come in one after the other ("[S+A] …", then
// "[T+B] …" three seconds later). A line then stays lit until one of its own voices starts another line, or until
// any voice has started two more lines (its singers are simply resting by then).
function litWith(a: Anchor[], i: number, md: TextModel, r: any) {
  const out: number[] = [], lead = md.segs[r[i]]; if (!lead || lead.fin) return out;
  const p = textPart(), off = offTrackLines(md), tag = (x: Anchor) => { const v = anchorParts(x, md); return v === 'SATB' ? '' : v; };
  const last = new Map([[tag(a[i]), a[i].t]]);   // per voice tag, only its latest line counts
  const later = new Map([[lead.line, { t: a[i].t, v: tag(a[i]) || 'SATB' }]]);   // the lines started since (one with several times counts once)
  for (let j = i - 1; j >= 0; j--) {
    const x = a[j], near = x.t >= a[i].t - TOGETHER; if (!near && (p || lead.empty)) break;
    const sg = md.segs[r[j]]; if (!sg || sg.fin || off.has(sg.line) || !forPart(x, p, md)) continue;
    const g = tag(x), v = g || 'SATB', since = [...later].filter(([li, y]) => li !== sg.line && y.t > x.t + TOGETHER).map(y => y[1]);
    if ([...'SATB'].some(c => since.filter(y => y.v.includes(c)).length > 1)) break;
    later.set(sg.line, { t: x.t, v: normParts(v + (later.get(sg.line)?.v || '')) });
    if (!last.has(g)) last.set(g, x.t);
    if (x.t !== last.get(g) || since.some(y => overlaps(y.v, v)) || ((sg.empty || lead.empty) && x.t !== a[i].t)) continue;
    if (sg.line !== lead.line && !out.includes(sg.index)) out.push(sg.index);
  }
  return out;
}
// The lit line the view follows: the topmost, unless that is so far above the newest one that both don't fit.
function litTop(els: any, cs: number, also: any[], box: HTMLElement) {
  const y = (k: string | number) => els[k]?.getBoundingClientRect().top ?? Infinity, y0 = y(cs);
  const near = also.filter((k: any) => { const d = y0 - y(k); return d > 0 && d < box.clientHeight * 0.4; });
  return els[near.length ? Math.min(cs, ...near) : cs];
}
function highlight(force?: boolean) {
  if (!piece || !piece.score) return;
  barTick(nowMs(), force); recTick(nowMs(), force);
  const a = piece.anchors; let cur = curIdx >= 0 ? a[curIdx] : null;
  if (piece.score.kind === 'lyrics') {
    if (!model) return;
    const [a, at] = textNow(nowMs()), cur = at >= 0 ? a[at] : null;
    const pl = pracLook(), vc = pl ? verses() : null;
    const route = cur ? routeSegs(a, model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null) : null;
    let cs = route ? route[at] : -1;
    if (manualOn()) cs = manSeg < model.segs.length ? manSeg : -1;
    if ((mode !== 'sync' || pl) && isFin(model, cs)) cs = -1;   // after the end of the last line nothing is lit
    const rr = mode === 'sync' && rerec;
    let ns = rr ? rerec.seg : recording() ? nextSegFor(cs) : -1;
    if (ns >= model.segs.length) ns = -1;
    if (mode === 'breaks') ns = -1;
    // Re-recording: the line to record next is the focus (marked and followed), not the line playing or the time just recorded.
    const hc = rr && !rerec.auto ? -1 : cs;
    const also = pl && hc >= 0 && !manualOn() && mode !== 'breaks' ? litWith(a, at, model, route) : [], alsoKey = also.join();
    if (force || hc !== lastCs || ns !== lastNs || alsoKey !== lastAlso) {
      scoreEl.querySelectorAll('.seg.cur, .seg.next, .seg.rrnext').forEach((e: any) => e.classList.remove('cur', 'next', 'rrnext'));
      const lit = groupLit(model, hc >= 0 && mode !== 'breaks' ? [hc, ...also] : []); grpOth = lit.oth;
      lit.cur.forEach((k: any) => lightRow(segEls[k], pl));
      if (ns >= 0 && ns !== hc && (!pl || rr)) for (const k of [ns, ...(model.mates.get(ns) || [])]) segEls[k]?.classList.add(rr ? 'rrnext' : 'next');
      const target = rr ? (ns >= 0 ? segEls[ns] : null) : (cs >= 0 && mode !== 'breaks') ? litTop(segEls, cs, also, main) : (mode === 'sync' && ns >= 0 ? segEls[ns] : null);
      if (target && (rr ? ns !== lastNs || force : cs !== lastCs || force) && mode !== 'breaks') follow(target);
      lastCs = hc; lastNs = ns; lastAlso = alsoKey; markOther();
    }
    $('#nextLbl').textContent = rr && !rerec.auto && ns >= 0 ? tx('Re-record: {text}', { text: model.segs[ns].text }) : ns >= 0 ? model.segs[ns].text : (model.segs.length ? (mode === 'sync' && onePassEnd() < model.segs.length ? tx('End of the verse') : tx('End of lyrics')) : '');
  } else {
    if (!markerEl) markerEl = h('div', { class: 'marker' });
    if (recBars()) {   // the bars are what is timed: only the next one is marked (recTick)
      scoreEl.querySelectorAll('.pnum.next').forEach((e: any) => e.classList.remove('next'));
      if (scoreEl.querySelector('.ptsys')) showPtGhosts(null);
      markerEl.remove(); staffHlEl?.remove(); lyHlEls.forEach((e: any) => e.remove()); return;
    }
    if (mode === 'sync' && !recOn) {
      scoreEl.querySelectorAll('.pnum.next').forEach((e: any) => e.classList.remove('next'));
      if (!ptOn() && scoreEl.querySelector('.ptsys')) showPtGhosts(null);
    } else if (mode === 'sync' && points().length) {
      const n = nextPointIndex(nowMs()), pts = points();
      scoreEl.querySelectorAll('.pnum.next').forEach((e: any) => e.classList.remove('next'));
      scoreEl.querySelector(`.pnum[data-q="${n}"]`)?.classList.add('next');
      // Outside Edit points, the next point (the one Next will time) shows its preview on each staff.
      if (!ptOn()) {
        const have = scoreEl.querySelector('.ptsys')?.dataset.q, q = pts[n];
        if (!q) { if (have != null) showPtGhosts(null); }
        else if (have !== String(n)) showPtGhosts(pageAt(scoreEl, q.page, q.pt), n, q.page, q.pt);
      }
      $('#nextLbl').textContent = n < pts.length ? tx('Point {n} · page {page}', { n: n + 1, page: pts[n].page + 1 }) : tx('End of points');
      if (!cur && pts[n]) { const pgEl = pageAt(scoreEl, pts[n].page, pts[n].pt); if (pgEl) requestAnimationFrame(() => follow(pgEl, true, pts[n].pt)); }
    }
    if (!staffHlEl) staffHlEl = h('div', { class: 'staffhl' });
    if (mode === 'points') { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach((e: any) => e.remove()); return; }
    // Stepping by hand through points that have no time (no audio, or not timed yet): the marker sits on that point.
    const mp = manPtOn() ? points()[manPt] : null;
    let oi = mode === 'practice' && !mp ? othPt : -1;
    if (oi >= 0) cur = a[oi];
    if (mp) cur = { page: mp.page, pt: mp.pt, pid: mp.id } as Anchor;
    const at = cur, endAt = !cur ? null : mp ? ptPhraseEnd(manPt) : phraseEnd(a, oi >= 0 ? oi : curIdx, piece.score), bs = mp ? null : barSpot(cur, main, nowMs());   // at: the timed point
    if (bs) { cur = bs.cur; oi = -1; }
    markerEl.classList.toggle('oth', oi >= 0);
    if (!cur || cur.page == null) { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach((e: any) => e.remove()); markSoon(scoreEl, a, nextFor(a, curIdx, null), piece.score); return; }
    const pg = pageAt(scoreEl, cur.page, cur.pt); if (!pg) return;
    if (markerEl.parentNode !== pg) pg.append(markerEl);
    markerEl.classList.toggle('pulse', !audio.paused);
    markSoon(scoreEl, a, mp ? -1 : nextFor(a, curIdx, null), piece.score);
    const end = bs ? bs.end : endAt, band: any = oi >= 0 ? null : curStaff(cur, piece.score);
    placeMarker(markerEl, cur, piece.score, oi >= 0 ? othBand(cur, piece.score) : band);
    showStaffHl(staffHlEl, pg, band);
    showLyHls(lyHlEls, pg, lyricBands(cur, piece.score, nowMs(), end), cur.pt?.[0]);
    if (!bs || ls.get('barScroll')) requestAnimationFrame(() => follow(pg, true, cur!.pt!, main, end, band));
    else followPoint(scoreEl, at, piece.score, main, endAt);
  }
}
// The bar lights up without the score following it: the view stays with the last timed point.
function followPoint(root: HTMLElement, at: Anchor | null, sc: Score | null | undefined, box: HTMLElement, end: number | null) {
  const pg = at?.pt && pageAt(root, at.page, at.pt); if (pg) requestAnimationFrame(() => follow(pg, true, at!.pt!, box, end, curStaff(at!, sc) as Band | null));
}
// Where the current phrase on the score ends: the next point when it is later on the same system,
// otherwise the end of the system (the right edge of the page).
function phraseEnd(a: any, i: number, sc: Score | null | undefined) {
  const c = a[i], n = a[nextFor(a, i, null)];
  if (!c?.pt) return null;
  return laterOnSystem(c, n, sc) ? n.pt[0] : 1;
}
function ptPhraseEnd(i: number) {
  const pts = points(), c = pts[i], n = pts[i + 1];
  if (!c) return null;
  return laterOnSystem(c, n, piece.score) ? n.pt![0] : 1;
}
// Whether point n comes later on the same system as c. With the staves known, the two may sit on different staves of
// it (one tapped on the soprano, the next on the bass); without them, only about the same height counts.
function laterOnSystem(c: Point, n: Point, sc: Score | null | undefined) {
  if (!c?.pt || !n?.pt || n.page !== c.page || !(n.pt[0] > c.pt[0])) return false;
  if (Math.abs(n.pt[1] - c.pt[1]) < 0.04) return true;
  // Both have to sit on it: systemAt also takes a point well above or below, which can belong to a system not detected.
  const sy = sc && systemAt(sc, c.page, c.pt[1], c.pt[0]), on = (pt: number[]) => { const y = pt[1] - lyRise(sy!.staves[0], pt[0]); return y > sysTop(sy!) - 0.02 && y < sysBot(sy!) + 0.02; };
  return !!sy && on(c.pt) && on(n.pt);
}
// Edit, paused (Dan 2026-12-22): no edit or redraw scrolls a view back to the playing position; both views stay where
// they were scrolled. Only going somewhere (a seek, Prev/Next, a section, a view just opened) calls letFollow, which
// allows it for a moment.
const followOk = new Map();
function letFollow(...boxes: undefined[]) { if (!boxes.length) { heldAt = null; endHold(); } for (const b of boxes.length ? boxes : [main, compMain, $('#tpList')]) followOk.set(b, Date.now() + 400); }
const viewHeld = (box = main) => !!piece && mode !== 'practice' && audio.paused && Date.now() > (followOk.get(box) || 0);
// A tap on a time on the page itself (Dan 2026-12-25): what was tapped is in view already, and the last timed point can be
// systems away from it. The score stays where it is until the music reaches another point, or someone goes elsewhere.
let heldAt: number | null = null;   // curIdx while held
function holdView() { dropView(main); heldAt = curIdx; }
// Between practice and Edit the score stays where it is (Dan 2026-12-28), as if it was just scrolled by hand (byHand) until
// the music plays or someone goes somewhere: that sets the time back to 0. Text goes to its current line in Edit.
function keepPlace(edit: boolean) {
  heldAt = null; if (edit) letFollow($('#tpList'));
  for (const [box, sc] of [[main, piece?.score], [compMain, piece?.alt?.score]] as [any, Score | undefined][]) {
    if (!isSheet(sc)) { if (edit) letFollow(box); continue; }
    if (!audio.paused) continue;
    followOk.delete(box); dropView(box); regrip.add(box);
    if (box === main) lastUserScroll = Infinity; else compUserScroll = Infinity;
  }
}
function endHold() { if (lastUserScroll === Infinity) lastUserScroll = 0; if (compUserScroll === Infinity) compUserScroll = 0; }
function follow(el: HTMLElement, horiz?: boolean, pt?: number[] | null, box = main, endX: number | null = null, band: Band | null = null, bar = false) {
  if (ls.get('follow') === 'off' || viewHeld(box)) return;
  if (pt && !bar && (barLeads(box) || (box === main && recBars()))) return;   // the score follows the bars (25a, 27a)
  if (box === main && !bar && heldAt != null && mode !== 'practice') { if (heldAt === curIdx) return; heldAt = null; }
  if (box === main && scoreEl.isContentEditable && scoreEl.contains(document.activeElement)) return;
  // Editing the page itself (Staves, Crop, Edit points): while paused the view stays where the editor put it
  // (a redraw on resize or focus change used to scroll it back to the current point, often the top of page 1).
  if (box === main && audio.paused && (staffOn() || mode === 'crop' || ptOn())) return;
  if (pt) followedAt.set(box, { el, pt });
  if (byHand(box) || !el.isConnected || box.hidden) return;
  const v = restOf(box), to = followSpot(box, el, horiz!, pt!, v, endX, band), pk = pt ? spotKey(el.dataset.p, pt) : null;
  const line = pk ? lineIn(box) : null, onto = () => { if (line) line.on = line.strips.find(s => s.pg === el) || null; };
  const same = pk != null && v.pk === pk, moved = Math.abs(to.top - v.top) > 4 || Math.abs(to.left - v.left) > 4;
  if (pk && v.early?.from === pk) return;   // the next point is on the screen (or coming) before its time
  v.early = v.goal = null;
  if (same && !moved) return;   // redrawn at the same point: a scroll on its way there, or ahead of it, goes on
  const ahead = v.ahead, turn = pt && moved && fadesOn(box) && mode === 'practice' && newSystem(box, el, pt, v, to); if (pt && moved) debugMove(box, el, pt, v, to); onto(); regrip.delete(box); v.pk = pk; v.ahead = false; rests.set(box, v);
  if (!moved && !ahead) return;
  if (moved && v.out) { v.top = to.top; v.left = to.left; return; }   // still fading out: it fades in at the newer point
  aimAt(box, el); if (turn) return turnTo(box, to.top, to.left);
  glide(box, to.top, to.left, ahead ? 0.6 : 1);
}
// Where follow-along puts a view for a point (or a text line), starting from where it rests now.
function followSpot(box: HTMLElement, el: HTMLElement, horiz: boolean, pt: number[], rest: any, endX: number | null, band: any) {
  const mr = box.getBoundingClientRect(), b = el.getBoundingClientRect(), dy = box.scrollTop - rest.top, dx = box.scrollLeft - rest.left;
  const r = { left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy, width: b.width, height: b.height };
  // The page's margins: follow-along keeps inside them (the page itself is shown whole).
  const cr = pt ? pageArea(el, r) : r;
  let { top, left } = rest; const line = pt ? lineIn(box) : null;
  // Continuous view: only sideways, the singer's staff stays at its height.
  if (line) left += lineSpot(line, el, r.left + pt[0] * r.width - mr.left, endX == null ? null : Math.min(r.left + endX * r.width, cr.right) - mr.left, cr.left - mr.left, cr.right - mr.left);
  else if (pt) {
    // A point on a score page: scroll up/down, and sideways too when the page is zoomed wider than the view.
    const fm = ls.get('follow'), stop = ls.get('pageStop');
    const y = r.top + pt[1] * r.height - mr.top;
    // Experiment: with the singer's staff known, keep that band in view instead of the point.
    const lean = band ? lyRise(band, pt[0]) : 0, yT = band ? r.top + (band.top + lean) * r.height - mr.top : y, yB = band ? r.top + (band.bottom + lean) * r.height - mr.top : y;
    const yM = (yT + yB) / 2, sys = rowSys(box, el, pt);
    const all = wholeScore(el), aT = all.top + dy - mr.top, aB = all.bottom + dy - mr.top;
    if (sys && rowTall(box)) top = rest.top + r.top + sys.foot * r.height - mr.top - rowGoalY(box, el, sys);   // pages side by side: the singer's staff at its height
    else if (rowIn(box) && isFree(box) && fitsY(box, clipOf(el))) top = homeTop(box, clipOf(el));   // a page smaller than the view: its place
    else if (aB - aT <= box.clientHeight) {   // all of the score fits: nothing to scroll up or down for (Dan 2026-12-24)
      const span = systemSpan(box, el, pt), shown = isFree(box) && (span ? r.top + span[0] * r.height - mr.top >= -1 && r.top + span[1] * r.height - mr.top <= box.clientHeight + 1 : yT >= 0 && yB <= box.clientHeight) && Math.min(aB, box.clientHeight) - Math.max(aT, 0) > (aB - aT) / 2;   // moved by hand, but what is sung shows
      if (!shown && (aT < -1 || aB > box.clientHeight + 1)) top = rest.top + aT - Math.min(6, (box.clientHeight - aB + aT) / 2);
    } else {
      // The whole system in view when it fits; otherwise the singer's part with as much of the rest as fits (Dan 2026-12-24).
      const H = box.clientHeight, span = systemSpan(box, el, pt), sT = span ? r.top + span[0] * r.height - mr.top : yT, sB = span ? r.top + span[1] * r.height - mr.top : yB;
      const pad = sB - sT <= H ? Math.min(8, (H - sB + sT) / 2) : 8, seen = Math.min(sB, H) - Math.max(sT, 0);
      const fine = !span ? yT >= mr.height * 0.12 && yB <= mr.height * 0.82 : sB - sT <= H ? sT >= -1 && sB <= H + 1 : yT >= 0 && yB <= H && seen >= H * 0.9;
      const turns = rowOf(rootOf(box)) === 'page' && (r.right <= mr.left + 2 || r.left >= mr.right - 2);   // another page: it comes with its music in place
      if (fm !== 'needed' || !fine || turns) {
        const chosen = standAt(box); let at = yM - H * (chosen ?? (fm === 'center' ? 0.5 : 0.3));   // how far the view moves; the singer's own height comes first
        if (span) { const a = sT - pad, b = sB - H + pad; at = Math.max(Math.min(a, b), Math.min(at, Math.max(a, b))); }
        top = rest.top + at;
        if (chosen == null && (stop || rowTall(box))) { const pTop = rest.top + cr.top - mr.top, pBot = rest.top + cr.bottom - mr.top; top = Math.max(Math.min(top, pBot - mr.height + 6), pTop - 6); }
      }
    }
    const by = sys ? rowGoalX(box, sys, r.left - mr.left, r.width, { left: cr.left - mr.left, right: cr.right - mr.left }) : null, row = by != null ? rest.left + by : rowGoal(box, el, rest.left, dx);
    if (row != null) left = row;
    else if (slimPage(box)) left = homeLeft(box, clipOf(el));
    else if (box.scrollWidth > box.clientWidth + 4) {
      const x = r.left + pt[0] * r.width - mr.left;
      // Music reads left to right: keep some room ahead of the point.
      // The phrase runs from the point to endX (next point on this system, or the end of the system).
      const ex = endX == null ? null : Math.min(r.left + endX * r.width, cr.right) - mr.left, pad = mr.width * 0.06;
      if (fm !== 'needed' || x < mr.width * 0.12 || x > mr.width * 0.8 || (ex != null && ex > mr.width - pad / 2 && ex - x < mr.width - 2 * pad)) {
        const px = fm === 'center' ? standOf(box).px : null, edge = standStart(box, 6);
        left = rest.left + x - mr.width * (px ?? (fm === 'center' ? 0.5 : 0.3));
        // Show the rest of the phrase when it fits, but never push the point itself out of view.
        if (ex != null && fm !== 'center') left = Math.min(Math.max(left, rest.left + ex - mr.width + pad), rest.left + x - pad);
        if (stop) { const pL = rest.left + cr.left - mr.left, pR = rest.left + cr.right - mr.left; left = Math.max(Math.min(left, pR - mr.width + 6), pL); if (left < pL + 1 && x - r.left < mr.width - edge - pad + (pL - rest.left)) left = pL - edge; }
        left = rowClamp(box, el, left);
      }
    }
  } else top = rest.top + (r.top - mr.top) - mr.height * 0.3;
  top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
  return { top, left };
}
// The system a point sits on, from its top to the bottom of the words under it (fractions of the page); null when the
// systems aren't known or the point isn't on one.
function systemSpan(box: HTMLElement, el: HTMLElement, pt: number[]) {
  const sc = box === main ? piece?.score : piece?.alt?.score, sy = isSheet(sc) ? systemAt(sc, +el.dataset.p!, pt[1], pt[0]) : null; if (!sy) return null;
  const lean = lyRise(sy.staves[0], pt[0]), a = sysTop(sy) + lean, b = Math.max(sysBot(sy), ...(sy.ly || []).map((l: any) => l.y + l.h)) + lean;
  return pt[1] > a - 0.03 && pt[1] < b + 0.03 ? [a, b] : null;
}
// Where singers stop zooming or moving the page is where they like their part: that place is kept for the next systems, as far as
// the system allows (Dan 2026-12-24 and 31): 25f-place.ts.
const likeT = new Map<HTMLElement, number>();
function zoomedByHand(box: HTMLElement) {
  const y = box.scrollTop, x = box.scrollLeft; clearTimeout(likeT.get(box));
  likeT.set(box, window.setTimeout(() => box.scrollTop === y && box.scrollLeft === x || rests.has(box) ? noteLiking(box) : zoomedByHand(box), 700));   // still rolling after a swipe: once it stops
}
function noteLiking(box: HTMLElement, done = false) {
  clearTimeout(likeT.get(box)); likeT.delete(box);
  if (!piece || mode !== 'practice') return;
  const inMain = box === main; if (!done && Date.now() - (inMain ? lastUserScroll : compUserScroll) < 600) return zoomedByHand(box);   // still moving
  noteHand(box);
}
// From the top of the first page to the bottom of the last one, inside their margins. In a row: of this page.
function wholeScore(el: HTMLElement) {
  const pages = el.closest('.pages:not(.row)')?.querySelectorAll<HTMLElement>('.page'), a = pages?.[0] || el, z = pages?.[pages.length - 1] || el;
  return { top: pageArea(a, a.getBoundingClientRect()).top, bottom: pageArea(z, z.getBoundingClientRect()).bottom };
}
// The part of a page inside its margins, for a page at rectangle r.
function pageArea(el: HTMLElement, r: any) {
  const cd = (el.closest<HTMLElement>('.pclip') as HTMLElement)?.dataset || {}, cf = (k: string, d: number) => cd[k] == null ? d : +cd[k];
  return { left: r.left + cf('cl', 0) * r.width, right: r.left + cf('cr', 1) * r.width, top: r.top + cf('ct', 0) * r.height, bottom: r.top + cf('cb', 1) * r.height };
}

/* ---------- Eased scrolling ---------- */
// Our own ease-in, ease-out, so scrolling feels the same in every browser and its speed can be set (Dan 2026-12-22),
// sideways and up/down separately (scrollMsX, scrollMsY). SCROLL_MS: what Slow, Normal and Fast stand for.
// rests: per scrolling box, where it rests (top, left: the goal of the last scroll), where we last put it (y, x), the
// scroll on its way (anim), the point it was brought to (pk), and whether it has moved ahead of its rest (ahead).
// Once anything else moves the box (a finger, the zoom, a redraw) the entry no longer matches and is dropped.
const rests = new Map(), SCROLL_MS: any = { slow: 700, normal: 380, fast: 200 };
const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const spotKey = (page: string | undefined, pt: number[]) => page + ':' + pt.join();
const ownView = (box: HTMLElement, v: any) => Math.abs(box.scrollTop - v.y) <= 2 && Math.abs(box.scrollLeft - v.x) <= 2;
function stopView(v: any) { if (v?.anim) cancelAnimationFrame(v.anim); if (v) { v.anim = 0; v.out = false; v.show?.(); v.show = null; } }
function dropView(box: HTMLElement) { stopView(rests.get(box)); rests.delete(box); }
function restOf(box: HTMLElement) {
  const v = rests.get(box); if (v && ownView(box, v)) return v;
  dropView(box);
  return { top: box.scrollTop, left: box.scrollLeft, y: box.scrollTop, x: box.scrollLeft, anim: 0, pk: null, ahead: false };
}
function putView(box: HTMLElement, v: any, y: number, x: number) { box.scrollTop = v.y = y; box.scrollLeft = v.x = x; }
// How long scrolling takes sideways and up or down. A long way takes a little longer than a short one, but not in proportion.
function glideMs(box: HTMLElement, dy: number, dx: number, k = 1) {
  const far = Math.max(Math.abs(dy) / (box.clientHeight || 1), Math.abs(dx) / (box.clientWidth || 1)), f = k * Math.min(1.3, 0.7 + 0.4 * far);
  const x = ls.get('scrollMsX') * f, y = ls.get('scrollMsY') * f; return { x, y, all: Math.max(dx ? x : 0, dy ? y : 0) || 1 };
}
// most: it takes no longer than this, in ms.
function glide(box: HTMLElement, top: number, left: number, k = 1, most = Infinity) {
  const v = restOf(box); stopView(v);
  v.top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight)); v.left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
  rests.set(box, v);
  const y0 = box.scrollTop, x0 = box.scrollLeft, dy = v.top - y0, dx = v.left - x0;
  if (stillMotion() || document.hidden || landing) return putView(box, v, v.top, v.left);
  const full = glideMs(box, dy, dx, k), q = Math.min(1, Math.max(120, most) / full.all), msX = full.x * q, msY = full.y * q, ms = full.all * q;
  const ease = (p: number) => p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
  let t0 = 0;
  const step = (now: number) => {
    v.anim = 0; if (rests.get(box) !== v) return;
    if (!ownView(box, v)) return dropView(box);
    if (!t0) t0 = now;
    const t = now - t0;
    putView(box, v, y0 + dy * ease(Math.min(1, t / msY)), x0 + dx * ease(Math.min(1, t / msX)));
    if (t < ms) v.anim = requestAnimationFrame(step);
  };
  v.anim = requestAnimationFrame(step);
}

/* ---------- Sideways scrolling between two points (experimental, Dan 2026-12-22) ---------- */
// Practice, while playing, a score zoomed wider than its view. Both are off by default (Follow the music):
// - scrollAlong: when the music up to the next point (or the end of the system) doesn't fit in the view, the view
//   moves along with it, on any system, however many points it has.
// - scrollDrift: when the next point on the same system will need a scroll, the view starts to drift there slowly
//   shortly before it, until some music past that point shows; at the point it goes the rest of the way quickly (see
//   follow). Two settings (Dan 2026-12-23), in percent: scrollDriftFrom = the time left when it starts, scrollDriftPast
//   = how much of the view shows music past the point when the point comes.
// Zooming while playing: once the view has been left alone for a moment, it goes on from the current point.
const regrip = new Set<HTMLElement>();
// The point shown after a[i]: the singer's next one, or one another part sings while the singer waits.
function nextShown(a: any, cur: number, oth: number) {
  let k = nextFor(a, cur, null); while (k < a.length && a[k].page == null) k = nextFor(a, k, null);
  if (mode === 'practice' && curPart()) for (let j = Math.max(cur, oth) + 1; j < k; j++) if (a[j].page != null && othPtAt(a, cur, a[j].t) === j) return j;
  return k;
}
// Where the music is on the page (x, 0–1) once part p of the time between two points has passed. Bars found on the
// system count as equally long; without them the music is taken to run evenly.
function musicX(bars: any, x0: number, x1: number, p: number) {
  const bs = (bars || []).filter((b: number) => b > x0 + 0.004 && b < x1 - 0.004), xs = [x0, ...bs, x1];
  if (!bs.length) return x0 + (x1 - x0) * p;
  const len = xs.slice(1).map((x, i) => {
    const n = bars.findIndex((b: number) => b >= x - 0.004), whole = n > 0 ? bars[n] - bars[n - 1] : 0, f = whole > 0 ? Math.min(1, (x - xs[i]) / whole) : 1;
    return n === 1 && f > 0.5 ? 1 : f;   // the first bar also holds the clef and key: a point after them is its start
  });
  let left = p * len.reduce((s, l) => s + l, 0);
  for (let i = 0; i < len.length; i++) { if (left <= len[i] || i === len.length - 1) return xs[i] + (xs[i + 1] - xs[i]) * Math.min(1, left / len[i]); left -= len[i]; }
  return x1;
}
let aheadAt = 0;
// Moved by hand (scrolled or zoomed), a view stays where it is until followAgain ms after the last touch. Then
// follow-along takes over, also in the middle of a point (Dan 2026-12-25: soon, and to be set). While nothing plays, a
// fixed time counts.
const holdMs = () => mode === 'practice' && !audio.paused ? ls.get('followAgain') : 2500;
let fingers = 0;   // on the screen; 1 while the mouse drags the score (25d-mouse-drag.ts)
for (const ev of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(ev, e => { fingers = (e as TouchEvent).touches?.length || 0; }, { passive: true, capture: true });
const byHand = (box: HTMLElement) => { const t = box === main ? lastUserScroll : compUserScroll; return (fingers > 0 && regrip.has(box)) || Date.now() - t < holdMs() || (t > 0 && regrip.has(box) && Date.now() - (movedAt.get(box)?.t || 0) < holdMs()); };   // the last: still rolling after a swipe
const movedAt = new Map<HTMLElement, { t: number; y: number; x: number }>();   // while in regrip: when it last moved
function takeOver(t: number) {
  let due = false;
  for (const box of [main, compMain]) {
    const v = rests.get(box), y = box.scrollTop, x = box.scrollLeft, now = Date.now();
    // Moved without a finger or the wheel (scroll bar, keys), or still rolling after a swipe: the same.
    if (v && !v.anim && !ownView(box, v)) { dropView(box); regrip.add(box); movedAt.set(box, { t: now, y, x }); }
    if (!regrip.has(box)) { movedAt.delete(box); continue; }
    const m = movedAt.get(box); if (!m) movedAt.set(box, { t: 0, y, x }); else if (fingers || m.y !== y || m.x !== x) { movedAt.set(box, { t: now, y, x }); continue; }
    if (!byHand(box) && now - (m?.t || 0) >= holdMs()) { if (likeT.has(box)) noteLiking(box, true); regrip.delete(box); movedAt.delete(box); due = true; }
  }
  if (due) refollow(t);
}
function refollow(t: number) { highlight(true); compTick(t, true); barTick(t, true); }

// Musicians read ahead (Dan 2026-12-25): the view starts on its way to the next point as long before its time as the way
// takes, so it is there when the point begins. Fades start when fadeOutAt and fadeInAt say.
const EARLY = 50;   // ms to spare
function early(t: number) {
  const b = barLeads(main) || barLeads(compMain);
  if (b) { const [box, root] = barPane()!; return earlyIn(box, root, b.p.a, b.p.sc, b.i, -1, t, j => b.p.bars[b.p.seq[j].k].x1); }
  if (isPages()) earlyIn(main, scoreEl, piece.anchors, piece.score, curIdx, othPt, t);
  if (splitOn() && compPages()) earlyIn(compMain, compEl, compAnchors(), piece.alt!.score, compIdx, compOth, t);
}
function earlyIn(box: HTMLElement, root: HTMLElement, a: Anchor[], sc: Score | null | undefined, cur: number, oth: number, t: number, endOf = (j: number) => phraseEnd(a, j, sc)) {
  const c = a[oth >= 0 ? oth : cur], n = a[nextShown(a, cur, oth)], had = rests.get(box); if (!c?.pt) return;
  const here = spotKey(String(c.page), c.pt);
  if (had?.early?.from === here) {
    // Gone back to before it started: the point being sung comes back.
    if (t < had.early.at - 300) { had.early = null; had.pk = null; had.goal = null; refollow(t); }
    return;
  }
  const wait = n?.pt && n.page != null ? (n.t - t) / (audio.playbackRate || 1) : -1, lead = fadesOn(box) ? fadeSpan(box)[0] : 0;
  if (!(wait > 0 && wait <= Math.max(lead, 1.3 * Math.max(ls.get('scrollMsX'), ls.get('scrollMsY')) + EARLY)) || (loopB != null && n.t >= loopB) || byHand(box)) return;
  const pg = pageAt(root, n.page, n.pt); if (!pg) return;
  const v = restOf(box); rests.set(box, v);
  if (v.goal?.t !== n.t) v.goal = { t: n.t, ...followSpot(box, pg, true, n.pt!, v, endOf(a.indexOf(n)), curStaff(n, sc)) };   // once per point
  const to = v.goal; if (Math.abs(to.top - v.top) <= 4 && Math.abs(to.left - v.left) <= 4) return;
  const turn = fadesOn(box) && newSystem(box, pg, n.pt!, v, to), k = v.ahead ? 0.6 : 1;
  if (v.show && !turn) return;   // a fade is on its way: it ends first, then the scroll is quicker
  if (wait > (turn ? lead : stillMotion() ? 0 : glideMs(box, to.top - box.scrollTop, to.left - box.scrollLeft, k).all + EARLY)) return;
  debugMove(box, pg, n.pt!, v, to); aimAt(box, pg); followedAt.set(box, { el: pg, pt: n.pt! });
  const l = lineIn(box); if (l) l.on = l.strips.find(s => s.pg === pg) || null;
  v.early = { from: here, t: n.t, at: t }; v.pk = spotKey(String(n.page), n.pt!); v.ahead = false;
  if (turn) turnTo(box, to.top, to.left, performance.now() + wait); else glide(box, to.top, to.left, k, wait - EARLY / 2);
}
function scrollAhead(t: number, land = false) {
  if (landing && !land) return;   // first to where the music is, then ahead of it (backInView)
  const now = performance.now(), dt = Math.min(100, now - aheadAt); aheadAt = now;
  if (mode !== 'practice' || audio.paused || document.hidden || ls.get('follow') === 'off') return;
  takeOver(t);
  const along = ls.get('scrollAlong'), drift = ls.get('scrollDrift'), b = barLeads(main) || barLeads(compMain);
  early(t);
  if (!along && !drift) return;
  if (b) { const [box, root] = barPane()!; return aheadIn(box, root, b.p.a, b.p.sc, b.i, -1, t, dt, along, drift); }
  if (isPages()) aheadIn(main, scoreEl, piece.anchors, piece.score, curIdx, othPt, t, dt, along, drift);
  if (splitOn() && compPages()) aheadIn(compMain, compEl, compAnchors(), piece.alt!.score, compIdx, compOth, t, dt, along, drift);
}
function aheadIn(box: HTMLElement, root: any, a: any, sc: Score | null | undefined, cur: number, oth: number, t: number, dt: number, along: any, drift: any) {
  const i = oth >= 0 ? oth : cur, c = a[i], v = rests.get(box);
  if (!c?.pt || box.scrollWidth <= box.clientWidth + 4 || slimPage(box)) return;
  const pg = pageAt(root, c.page, c.pt); if (!pg || rowFits(box, pg)) return;
  if (!v || v.anim || v.pk !== spotKey(c.page, c.pt)) return;
  if (!ownView(box, v)) return dropView(box);   // scrolled by hand: it stays there until the next point
  const n = a[nextShown(a, cur, oth)], t1 = n ? n.t : (audio.duration || 0) * 1000, p = (t - c.t) / (t1 - c.t);
  if (!(t1 - c.t > 800) || !(p >= 0 && p <= 1)) return;
  const mr = box.getBoundingClientRect(), b = pg.getBoundingClientRect(), w = box.clientWidth, sy = systemAt(sc, c.page, c.pt[1], c.pt[0]);
  const at = (x: number) => box.scrollLeft + b.left - mr.left + x * b.width;   // page x to scroll distance
  const area = pageArea(pg, b), onSys = laterOnSystem(c, n, sc);
  const sysEnd = Math.min(sy?.bars?.length! > 1 ? sy!.bars!.at(-1)! : 1, (area.right - b.left) / b.width);
  const x1 = onSys ? n.pt[0] : Math.max(c.pt[0], sysEnd), x = at(musicX(sy?.bars, c.pt[0], x1, p));
  const line = lineIn(box), last = line ? at((area.right - b.left) / b.width) + lineEdge(line) - w : 0;
  const most = box.scrollWidth - w, L = v.left, end = Math.min(most, at(x1) - w * 0.95, line ? last : rowIn(box) ? at(1) - w : Infinity);
  let want = L;
  if (along && end > L + 4) {
    // Hold until the music reaches 40% of the view, then keep pace with it until its end shows.
    const from = Math.max(at(c.pt[0]), L + w * 0.4), to = Math.min(at(x1), Math.max(end + w * 0.6, from + (end - L) * 0.7));
    const q = to > from ? Math.max(0, Math.min(1, (x - from) / (to - from))) : 1, k = 0.15;
    want = L + (end - L) * (q < k ? q * q / (2 * k) : q > 1 - k ? 1 - k - (1 - q) ** 2 / (2 * k) : q - k / 2) / (1 - k);   // soft start and stop
  }
  const left = Math.max(5, Math.min(95, ls.get('scrollDriftFrom'))) / 100, past = Math.max(0, Math.min(90, ls.get('scrollDriftPast'))) / 100;
  if (drift && onSys && p > 1 - left) {
    const j = a.indexOf(n), go = followSpot(box, pg, true, n.pt, v, phraseEnd(a, j, sc), null).left, d = (p - 1 + left) / left;
    // Never past where the view goes at the point, nor so far that the music being sung leaves the view on the left.
    if (go > L + 4) want += Math.max(0, Math.min((Math.min(go, at(n.pt[0]) - w * (1 - past)) - want) * d * d * (3 - 2 * d), x - want - w * 0.12));
  }
  // Continuous view: before the next system comes, it drifts to the end of this one.
  if (drift && line && !onSys && p > 1 - left && last > want) {
    const d = (p - 1 + left) / left; want += Math.max(0, Math.min((last - want) * d * d * (3 - 2 * d), x - want - w * 0.12));
  }
  if (Math.abs(want - v.x) < 0.2) return;
  v.ahead = true;
  putView(box, v, v.y, v.x + (want - v.x) * (landing ? 1 : 1 - Math.exp(-dt / 120)));   // smooths a jump in time (a loop, a seek)
}
/* ---------- Back from another tab, app or the lock screen (Dan 2026-12-31) ---------- */
// While the page is hidden the music plays on, but nothing is drawn. On return every view stands at once where following would
// have it by now, without a scroll or fade, as if it had never stopped. Following asks for the next picture (requestAnimationFrame),
// so all of it is done before anything shows. landing: until then, every move is a jump.
let landing = false;
function backInView() {
  if (!piece) return;
  landing = true;
  // A scroll or fade the page was hidden in the middle of: it is over by now.
  for (const [box, v] of [...rests]) if (v.anim) { const own = ownView(box, v); stopView(v); if (own) putView(box, v, v.top, v.left); else rests.delete(box); }
  tick();
  // Also at the same point as before: a view scrolled by hand would have been taken over since.
  if (!audio.paused && mode === 'practice') refollow(nowMs());
  requestAnimationFrame(() => {
    try { if (piece) scrollAhead(nowMs(), true); } finally { landing = false; }
    for (const box of [main, compMain]) { clearTimeout(nearT.get(box)); nearT.delete(box); drawNearSoon(box, 0); }
  });
}
['touchmove', 'wheel', 'handmove'].forEach(ev => main.addEventListener(ev, () => { lastUserScroll = Date.now(); dropView(main); regrip.add(main); handStarts(main); zoomedByHand(main); }, { passive: true }));

