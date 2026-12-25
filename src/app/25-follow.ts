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
    const pl = pracLook(), vc = pl ? verses() : null;
    const route = cur ? routeSegs(a, model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null) : null;
    let cs = route ? route[curIdx] : -1;
    if (manualOn()) cs = manSeg < model.segs.length ? manSeg : -1;
    if ((mode !== 'sync' || pl) && isFin(model, cs)) cs = -1;   // after the end of the last line nothing is lit
    const rr = mode === 'sync' && rerec;
    let ns = rr ? rerec.seg : recording() ? nextSegFor(cs) : -1;
    if (ns >= model.segs.length) ns = -1;
    if (mode === 'breaks') ns = -1;
    // Re-recording: the line to record next is the focus (marked and followed), not the line playing or the time just recorded.
    const hc = rr && !rerec.auto ? -1 : cs;
    const also = pl && hc >= 0 && !manualOn() && mode !== 'breaks' ? litWith(a, curIdx, model, route) : [], alsoKey = also.join();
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
        else if (have !== String(n)) showPtGhosts(scoreEl.querySelector(`.page[data-p="${q.page}"]`), n, q.page, q.pt);
      }
      $('#nextLbl').textContent = n < pts.length ? tx('Point {n} · page {page}', { n: n + 1, page: pts[n].page + 1 }) : tx('End of points');
      if (!cur && pts[n]) { const pgEl = scoreEl.querySelector(`.page[data-p="${pts[n].page}"]`); if (pgEl) requestAnimationFrame(() => follow(pgEl, true, pts[n].pt)); }
    }
    if (!staffHlEl) staffHlEl = h('div', { class: 'staffhl' });
    if (mode === 'points') { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach((e: any) => e.remove()); return; }
    // Stepping by hand through points that have no time (no audio, or not timed yet): the marker sits on that point.
    const mp = manPtOn() ? points()[manPt] : null;
    const oi = mode === 'practice' && !mp ? othPt : -1;
    if (oi >= 0) cur = a[oi];
    if (mp) cur = { page: mp.page, pt: mp.pt, pid: mp.id } as Anchor;
    markerEl.classList.toggle('oth', oi >= 0);
    if (!cur || cur.page == null) { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach((e: any) => e.remove()); markSoon(scoreEl, a, nextFor(a, curIdx, null), piece.score); return; }
    const pg = scoreEl.querySelector(`.page[data-p="${cur.page}"]`); if (!pg) return;
    if (markerEl.parentNode !== pg) pg.append(markerEl);
    markerEl.classList.toggle('pulse', !audio.paused);
    markSoon(scoreEl, a, mp ? -1 : nextFor(a, curIdx, null), piece.score);
    const end = mp ? ptPhraseEnd(manPt) : phraseEnd(a, oi >= 0 ? oi : curIdx, piece.score), band: any = oi >= 0 ? null : curStaff(cur, piece.score);
    placeMarker(markerEl, cur, piece.score, oi >= 0 ? othBand(cur, piece.score) : band);
    showStaffHl(staffHlEl, pg, band);
    showLyHls(lyHlEls, pg, lyricBands(cur, piece.score, nowMs(), end), cur.pt?.[0]);
    requestAnimationFrame(() => follow(pg, true, cur!.pt!, main, end, band));
  }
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
function letFollow(...boxes: undefined[]) { if (!boxes.length) heldAt = null; for (const b of boxes.length ? boxes : [main, compMain, $('#tpList')]) followOk.set(b, Date.now() + 400); }
const viewHeld = (box = main) => !!piece && mode !== 'practice' && audio.paused && Date.now() > (followOk.get(box) || 0);
// A tap on a time on the page itself (Dan 2026-12-25): what was tapped is in view already, and the last timed point can be
// systems away from it. The score stays where it is until the music reaches another point, or someone goes elsewhere.
let heldAt: number | null = null;   // curIdx while held
function holdView() { dropView(main); heldAt = curIdx; }
function follow(el: HTMLElement, horiz?: boolean, pt?: number[] | null, box = main, endX: number | null = null, band: Band | null = null, bar = false) {
  if (ls.get('follow') === 'off' || viewHeld(box)) return;
  if (pt && !bar && (barLeads(box) || (box === main && recBars()))) return;   // the score follows the bars (25a, 27a)
  if (box === main && !bar && heldAt != null && mode !== 'practice') { if (heldAt === curIdx) return; heldAt = null; }
  if (box === main && scoreEl.isContentEditable && scoreEl.contains(document.activeElement)) return;
  // Editing the page itself (Staves, Margins, Edit points): while paused the view stays where the editor put it
  // (a redraw on resize or focus change used to scroll it back to the current point, often the top of page 1).
  if (box === main && audio.paused && (staffOn() || mode === 'margins' || mode === 'crop' || ptOn())) return;
  if (Date.now() - (box === main ? lastUserScroll : compUserScroll) < 2500 || !el.isConnected || box.hidden) return;
  const v = restOf(box), to = followSpot(box, el, horiz!, pt!, v, endX, band), pk = pt ? spotKey(el.dataset.p, pt) : null;
  const same = pk != null && v.pk === pk, moved = Math.abs(to.top - v.top) > 4 || Math.abs(to.left - v.left) > 4;
  if (same && !moved) return;   // redrawn at the same point: a scroll on its way there, or ahead of it, goes on
  const ahead = v.ahead, turn = pt && moved && ls.get('newSystem') !== 'scroll' && mode === 'practice' && newSystem(box, el, pt, v, to); regrip.delete(box); v.pk = pk; v.ahead = false; rests.set(box, v);
  if (!moved && !ahead) return;
  if (moved && v.out) { v.top = to.top; v.left = to.left; return; }   // still fading out: it fades in at the newer point
  if (turn) return turnTo(box, to.top, to.left);
  glide(box, to.top, to.left, ahead ? 0.6 : 1);
}
// Where follow-along puts a view for a point (or a text line), starting from where it rests now.
function followSpot(box: HTMLElement, el: HTMLElement, horiz: boolean, pt: number[], rest: any, endX: number | null, band: any) {
  const mr = box.getBoundingClientRect(), b = el.getBoundingClientRect(), dy = box.scrollTop - rest.top, dx = box.scrollLeft - rest.left;
  const r = { left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy, width: b.width, height: b.height };
  // The page's margins: follow-along keeps inside them (the page itself is shown whole).
  const cr = pt ? pageArea(el, r) : r;
  let { top, left } = rest;
  if (pt) {
    // A point on a score page: scroll up/down, and sideways too when the page is zoomed wider than the view.
    const fm = ls.get('follow'), stop = ls.get('pageStop');
    const y = r.top + pt[1] * r.height - mr.top;
    // Experiment: with the singer's staff known, keep that band in view instead of the point.
    const lean = band ? lyRise(band, pt[0]) : 0, yT = band ? r.top + (band.top + lean) * r.height - mr.top : y, yB = band ? r.top + (band.bottom + lean) * r.height - mr.top : y;
    const yM = (yT + yB) / 2;
    const all = wholeScore(el), aT = all.top + dy - mr.top, aB = all.bottom + dy - mr.top;
    if (aB - aT <= box.clientHeight) {   // all of the score fits: nothing to scroll up or down for (Dan 2026-12-24)
      if (aT < -1 || aB > box.clientHeight + 1) top = rest.top + aT - Math.min(6, (box.clientHeight - aB + aT) / 2);
    } else {
      // The whole system in view when it fits; otherwise the singer's part with as much of the rest as fits (Dan 2026-12-24).
      const H = box.clientHeight, span = systemSpan(box, el, pt), sT = span ? r.top + span[0] * r.height - mr.top : yT, sB = span ? r.top + span[1] * r.height - mr.top : yB;
      const pad = sB - sT <= H ? Math.min(8, (H - sB + sT) / 2) : 8, seen = Math.min(sB, H) - Math.max(sT, 0);
      const fine = !span ? yT >= mr.height * 0.12 && yB <= mr.height * 0.82 : sB - sT <= H ? sT >= -1 && sB <= H + 1 : yT >= 0 && yB <= H && seen >= H * 0.9;
      if (fm !== 'needed' || !fine) {
        let at = yM - H * (fm === 'center' ? 0.5 : liking(box));   // how far the view moves
        if (span) { const a = sT - pad, b = sB - H + pad; at = Math.max(Math.min(a, b), Math.min(at, Math.max(a, b))); }
        top = rest.top + at;
        if (stop) { const pTop = rest.top + cr.top - mr.top, pBot = rest.top + cr.bottom - mr.top; top = Math.max(Math.min(top, pBot - mr.height + 6), pTop - 6); }
      }
    }
    if (box.scrollWidth > box.clientWidth + 4) {
      const x = r.left + pt[0] * r.width - mr.left;
      // Music reads left to right: keep some room ahead of the point.
      // The phrase runs from the point to endX (next point on this system, or the end of the system).
      const ex = endX == null ? null : Math.min(r.left + endX * r.width, cr.right) - mr.left, pad = mr.width * 0.06;
      if (fm !== 'needed' || x < mr.width * 0.12 || x > mr.width * 0.8 || (ex != null && ex > mr.width - pad / 2 && ex - x < mr.width - 2 * pad)) {
        left = rest.left + x - mr.width * (fm === 'center' ? 0.5 : 0.3);
        // Show the rest of the phrase when it fits, but never push the point itself out of view.
        if (ex != null) left = Math.min(Math.max(left, rest.left + ex - mr.width + pad), rest.left + x - pad);
        if (stop) { const pL = rest.left + cr.left - mr.left, pR = rest.left + cr.right - mr.left; left = Math.max(Math.min(left, pR - mr.width + 6), pL - 6); }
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
// Where singers stop zooming (and moving the page after it) is where they like their part: its height in the view (0 = top)
// is kept for the next systems, as far as the system allows (Dan 2026-12-24). Per view, until another song opens.
const liked = new Map<HTMLElement, { id: string; at: number }>(), likeT = new Map<HTMLElement, number>();
const liking = (box: HTMLElement) => { const l = liked.get(box); return l && l.id === piece?.id ? l.at : 0.3; };
function zoomedByHand(box: HTMLElement) { clearTimeout(likeT.get(box)); likeT.set(box, window.setTimeout(() => noteLiking(box), 700)); }
function noteLiking(box: HTMLElement) {
  if (!piece || mode !== 'practice') return;
  const inMain = box === main; if (Date.now() - (inMain ? lastUserScroll : compUserScroll) < 600) return zoomedByHand(box);   // still moving
  const a = inMain ? piece.anchors : compAnchors(), c = a[inMain ? curIdx : compIdx], sc = inMain ? piece.score : piece.alt?.score;
  const pg = c?.pt && isSheet(sc) && (inMain ? scoreEl : compEl).querySelector(`.page[data-p="${c.page}"]`); if (!pg) return;
  const band = curStaff(c, sc), lean = band ? lyRise(band as any, c.pt![0]) : 0, b = pg.getBoundingClientRect(), y = band ? (band.top + band.bottom) / 2 + lean : c.pt![1];
  const at = (b.top + y * b.height - box.getBoundingClientRect().top) / box.clientHeight;
  if (at > 0.05 && at < 0.95) liked.set(box, { id: piece.id, at });
}
// From the top of the first page to the bottom of the last one, inside their margins.
function wholeScore(el: HTMLElement) {
  const pages = el.closest('.pages')?.querySelectorAll<HTMLElement>('.page'), a = pages?.[0] || el, z = pages?.[pages.length - 1] || el;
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
function glide(box: HTMLElement, top: number, left: number, k = 1) {
  const v = restOf(box); stopView(v);
  v.top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight)); v.left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
  rests.set(box, v);
  const y0 = box.scrollTop, x0 = box.scrollLeft, dy = v.top - y0, dx = v.left - x0;
  if (stillMotion() || document.hidden) return putView(box, v, v.top, v.left);
  // A long way takes a little longer than a short one, but not in proportion.
  const far = Math.max(Math.abs(dy) / (box.clientHeight || 1), Math.abs(dx) / (box.clientWidth || 1));
  const f = k * Math.min(1.3, 0.7 + 0.4 * far), msX = ls.get('scrollMsX') * f, msY = ls.get('scrollMsY') * f;
  const ms = Math.max(dx ? msX : 0, dy ? msY : 0) || 1, ease = (p: number) => p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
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

/* ---------- Fading to the next system (experimental, Dan 2026-12-24) ---------- */
// newSystem: 'scroll' (default), 'fade' or 'slide'. In practice, when follow-along goes to another system, the music fades
// out, the view jumps there and the music fades in; with 'slide' the old system moves up and out while it fades, and the
// new one comes in from the left, where it starts. The page is the normal one,
// so scrolling by hand and zooming stay as they are. It takes as long as a vertical scroll (scrollMsY).
// A move within a system stays a scroll, unless it is a long one up, down or back (after scrolling by hand).
function newSystem(box: HTMLElement, el: HTMLElement, pt: number[], v: any, to: { top: number; left: number }) {
  if (Math.abs(to.top - v.top) > box.clientHeight * 0.25 || v.left - to.left > box.clientWidth * 0.25) return true;
  if (v.pk == null) return false;
  const [page, at] = v.pk.split(':'), was: any = { page: +page, pt: at.split(',').map(Number) }, now: any = { page: +el.dataset.p!, pt };
  const sc = box === main ? piece.score : piece.alt?.score;
  return !(was.pt[0] < pt[0] ? laterOnSystem(was, now, sc) : laterOnSystem(now, was, sc)) && !(was.page === now.page && Math.abs(was.pt[1] - pt[1]) < 0.04);
}
function turnTo(box: HTMLElement, top: number, left: number) {
  const v = restOf(box); stopView(v); v.top = top; v.left = left; rests.set(box, v);
  if (document.hidden) return putView(box, v, top, left);
  const way = ls.get('newSystem') === 'slide' && !stillMotion(), dx = way ? -Math.min(90, box.clientWidth * 0.12) : 0;
  const dy = way ? (top < box.scrollTop - 4 ? 1 : -1) * Math.min(160, box.clientHeight * 0.2) : 0;   // going back: down and out
  const ms = ls.get('scrollMsY'), msOut = ms * 0.4, msIn = ms * 0.6;
  let pages: HTMLElement[] = [], t0 = 0;
  // Only the pages in view: each fades on its white .pclip, so the paper itself doesn't flash.
  const inView = () => { const m = box.getBoundingClientRect(); return [...box.querySelectorAll<HTMLElement>('.page')].filter(p => { const r = p.getBoundingClientRect(); return r.bottom > m.top && r.top < m.bottom; }); };
  const look = (o: number, x: number, y: number) => pages.forEach(p => { p.classList.toggle('turning', way); p.style.opacity = String(o); p.style.setProperty('--turn', x + 'px'); p.style.setProperty('--turn-y', y + 'px'); });
  v.show = () => { pages.forEach(p => { p.classList.remove('turning'); p.style.opacity = ''; p.style.removeProperty('--turn'); p.style.removeProperty('--turn-y'); }); pages = []; };
  pages = inView(); v.out = true;
  const step = (now: number) => {
    v.anim = 0; if (rests.get(box) !== v) return;
    if (!ownView(box, v)) return dropView(box);
    if (!t0) t0 = now;
    const p = Math.min(1, (now - t0) / (v.out ? msOut : msIn));
    if (v.out) {
      look(1 - p, 0, dy * p * p);
      if (p === 1) { v.show(); putView(box, v, v.top, v.left); pages = inView(); v.out = false; t0 = now; look(0, dx, 0); }
    } else if (p === 1) return stopView(v);
    else look(p, dx * (1 - p) ** 2, 0);
    v.anim = requestAnimationFrame(step);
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
function scrollAhead(t: number) {
  const now = performance.now(), dt = Math.min(100, now - aheadAt); aheadAt = now;
  if (mode !== 'practice' || audio.paused || document.hidden || ls.get('follow') === 'off') return;
  const along = ls.get('scrollAlong'), drift = ls.get('scrollDrift'); if (!along && !drift) return;
  const b = barLeads(main) || barLeads(compMain);
  if (b) { const [box, root] = barPane()!; return aheadIn(box, root, b.p.a, b.p.sc, b.i, -1, t, dt, along, drift); }
  if (isPages()) aheadIn(main, scoreEl, piece.anchors, piece.score, curIdx, othPt, t, dt, along, drift);
  if (splitOn() && compPages()) aheadIn(compMain, compEl, compAnchors(), piece.alt!.score, compIdx, compOth, t, dt, along, drift);
}
function aheadIn(box: HTMLElement, root: any, a: any, sc: Score | null | undefined, cur: number, oth: number, t: number, dt: number, along: any, drift: any) {
  const i = oth >= 0 ? oth : cur, c = a[i]; let v = rests.get(box);
  if (!c?.pt || box.scrollWidth <= box.clientWidth + 4) return;
  const pg = root.querySelector(`.page[data-p="${c.page}"]`); if (!pg) return;
  if (!v && regrip.has(box) && Date.now() - (box === main ? lastUserScroll : compUserScroll) >= 2500) {
    regrip.delete(box);
    const y = pg.getBoundingClientRect().top + c.pt[1] * pg.offsetHeight - box.getBoundingClientRect().top; if (y < 0 || y > box.clientHeight) return;
    v = restOf(box); v.left = followSpot(box, pg, true, c.pt, v, phraseEnd(a, i, sc), null).left; v.pk = spotKey(c.page, c.pt); v.ahead = true; rests.set(box, v);
  }
  if (!v || v.anim || v.pk !== spotKey(c.page, c.pt)) return;
  if (!ownView(box, v)) return dropView(box);   // scrolled by hand: it stays there until the next point
  const n = a[nextShown(a, cur, oth)], t1 = n ? n.t : (audio.duration || 0) * 1000, p = (t - c.t) / (t1 - c.t);
  if (!(t1 - c.t > 800) || !(p >= 0 && p <= 1)) return;
  const mr = box.getBoundingClientRect(), b = pg.getBoundingClientRect(), w = box.clientWidth, sy = systemAt(sc, c.page, c.pt[1], c.pt[0]);
  const at = (x: number) => box.scrollLeft + b.left - mr.left + x * b.width;   // page x to scroll distance
  const area = pageArea(pg, b), onSys = laterOnSystem(c, n, sc);
  const sysEnd = Math.min(sy?.bars?.length! > 1 ? sy!.bars!.at(-1)! : 1, (area.right - b.left) / b.width);
  const x1 = onSys ? n.pt[0] : Math.max(c.pt[0], sysEnd), x = at(musicX(sy?.bars, c.pt[0], x1, p));
  const most = box.scrollWidth - w, L = v.left, end = Math.min(most, at(x1) - w * 0.95);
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
  if (Math.abs(want - v.x) < 0.2) return;
  v.ahead = true;
  putView(box, v, v.y, v.x + (want - v.x) * (1 - Math.exp(-dt / 120)));   // smooths a jump in time (a loop, a seek)
}
['touchmove', 'wheel'].forEach(ev => main.addEventListener(ev, () => { lastUserScroll = Date.now(); dropView(main); }, { passive: true }));

