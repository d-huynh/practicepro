/* ---------- Fading to the next system (experimental, Dan 2026-12-24 and 25) ---------- */
// newSystem: how follow-along gets to another system in practice. The page is the normal one (except in a
// line), so scrolling by hand and zooming stay as they are.
// - 'scroll' (default): it scrolls.
// - 'smart': a short way back to the left scrolls, one longer than fadeFrom (percent of the view's width) fades, and so
//   does a way up or down of more than a screen.
// - 'fade': it always fades. A move within a system stays a scroll, unless it is a long one (after scrolling by hand).
// - 'line': one long line without a next system to get to (25c-line.ts).
// The fade itself, all settings to experiment with: fadeOutAt / fadeInAt = when the old system starts to fade out and the
// new one to fade in, in ms from the moment the new system starts in the music (below 0 = before it); fadeOutMs / fadeInMs
// = how long each takes; fadeOutDir / fadeInDir = where the old one goes and where the new one comes from; fadeMove = how
// far, in percent of the view; fadeOutEase / fadeInEase.
const FADE_KEYS = ['fadeFrom', 'fadeOutAt', 'fadeInAt', 'fadeOutMs', 'fadeInMs', 'fadeOutDir', 'fadeInDir', 'fadeMove', 'fadeOutEase', 'fadeInEase'];
const fadesOn = () => ['smart', 'fade'].includes(ls.get('newSystem'));
function newSystem(box: HTMLElement, el: HTMLElement, pt: number[], v: any, to: { top: number; left: number }) {
  // Measured from where the view is now: it may have moved along with the music.
  if (ls.get('newSystem') === 'smart') return box.scrollLeft - to.left > box.clientWidth * ls.get('fadeFrom') / 100 || Math.abs(to.top - box.scrollTop) > box.clientHeight;
  if (Math.abs(to.top - v.top) > box.clientHeight * 0.25 || v.left - to.left > box.clientWidth * 0.25) return true;
  if (v.pk == null) return false;
  const [page, at] = v.pk.split(':'), was: any = { page: +page, pt: at.split(',').map(Number) }, now: any = { page: +el.dataset.p!, pt };
  const sc = box === main ? piece.score : piece.alt?.score;
  return !(was.pt[0] < pt[0] ? laterOnSystem(was, now, sc) : laterOnSystem(now, was, sc)) && !(was.page === now.page && Math.abs(was.pt[1] - pt[1]) < 0.04);
}
const fadeEase = (how: string, p: number) => how === 'in' ? p * p : how === 'out' ? 1 - (1 - p) ** 2 : how === 'both' ? p * p * (3 - 2 * p) : p;
// How far a system is moved at the far end of its fade.
function fadeShift(box: HTMLElement, dir: string, back: boolean) {
  const f = stillMotion() ? 0 : ls.get('fadeMove') / 100, x = f * box.clientWidth, y = f * box.clientHeight * (back ? -1 : 1);   // going back in the song: the other way up and down
  return dir === 'left' ? [-x, 0] : dir === 'right' ? [x, 0] : dir === 'up' ? [0, -y] : dir === 'down' ? [0, y] : [0, 0];
}
function fadeLook(pages: HTMLElement[], o: number, [x, y]: number[], k: number) {
  for (const p of pages) { p.classList.toggle('turning', !!(x || y)); p.style.opacity = String(o); p.style.setProperty('--turn', x * k + 'px'); p.style.setProperty('--turn-y', y * k + 'px'); }
}
function fadeClear(pages: HTMLElement[]) { for (const p of pages) { p.classList.remove('turning'); p.style.opacity = ''; p.style.removeProperty('--turn'); p.style.removeProperty('--turn-y'); } }
function pagesInView(box: HTMLElement) {
  const m = box.getBoundingClientRect(); return [...box.querySelectorAll<HTMLElement>('.page')].filter(p => { const r = p.getBoundingClientRect(); return r.bottom > m.top && r.top < m.bottom; });
}
// due: when the new system starts in the music, on the clock of performance.now().
function turnTo(box: HTMLElement, top: number, left: number, due = performance.now()) {
  const v = restOf(box); stopView(v); v.top = top; v.left = left; rests.set(box, v);
  if (document.hidden) return putView(box, v, top, left);
  const back = top < box.scrollTop - 4, outBy = fadeShift(box, ls.get('fadeOutDir'), back), inBy = fadeShift(box, ls.get('fadeInDir'), back);
  const outEase = ls.get('fadeOutEase'), inEase = ls.get('fadeInEase'), msOut = ls.get('fadeOutMs'), msIn = ls.get('fadeInMs');
  // Too late for the start (a jump, or two systems close together): both move, so they keep their distance.
  const at = [ls.get('fadeOutAt'), ls.get('fadeInAt')], late = Math.max(0, performance.now() - due - Math.min(...at)), out0 = due + at[0] + late, in0 = due + at[1] + late;
  // Only the pages in view: each fades on its white .pclip, so the paper itself doesn't flash.
  let pages = pagesInView(box), snap: HTMLElement | null = null;
  v.show = () => { fadeClear(pages); pages = []; snap?.remove(); snap = null; };
  v.out = true;   // until the view jumps
  const part = (now: number, from: number, ms: number) => Math.max(0, Math.min(1, (now - from) / (ms || 1)));
  const old = (list: HTMLElement[], p: number) => { const e = fadeEase(outEase, p); fadeLook(list, 1 - e, outBy, e); };
  const step = (now: number) => {
    v.anim = 0; if (rests.get(box) !== v) return;
    if (!ownView(box, v)) return dropView(box);
    const p = part(now, out0, msOut), q = part(now, in0, msIn);
    if (v.out && now >= in0) {
      // The old system is still there while the new one comes: a picture of it lies on top and fades on.
      fadeClear(pages); if (p < 1) snap = pictureOf(box, pages);
      putView(box, v, v.top, v.left); pages = pagesInView(box); v.out = false;
    }
    if (v.out) old(pages, p);
    else {
      if (snap) old([...snap.children] as HTMLElement[], p);
      const e = fadeEase(inEase, q); fadeLook(pages, e, inBy, 1 - e);
      if (p === 1 && q === 1) return stopView(v);
    }
    v.anim = requestAnimationFrame(step);
  };
  v.anim = requestAnimationFrame(step);
}
// The part of the pages that is in view, as a layer on top of the view. It darkens what is under it like ink on glass, so
// the new system shows through its white.
function pictureOf(box: HTMLElement, pages: HTMLElement[]) {
  const host = box.parentElement!, m = box.getBoundingClientRect(), o = host.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const el = h('div', { class: 'fadesnap', 'aria-hidden': 'true', style: `left:${m.left - o.left}px;top:${m.top - o.top}px;width:${box.clientWidth}px;height:${box.clientHeight}px` });
  for (const p of pages) {
    const src = p.querySelector<HTMLCanvasElement | HTMLImageElement>('canvas, img'), r = p.getBoundingClientRect(), c = (p.closest('.pclip') || p).getBoundingClientRect(); if (!src) continue;
    const g = src.getBoundingClientRect(), x0 = Math.max(g.left, c.left, m.left), y0 = Math.max(g.top, c.top, m.top), w = Math.min(g.right, c.right, m.left + box.clientWidth) - x0, t = Math.min(g.bottom, c.bottom, m.top + box.clientHeight) - y0;
    if (!(w > 0 && t > 0)) continue;
    const k = ('naturalWidth' in src ? src.naturalWidth : src.width) / g.width, cv = h('canvas', { style: `position:absolute;left:${x0 - r.left}px;top:${y0 - r.top}px;width:${w}px;height:${t}px` });
    cv.width = Math.round(w * dpr); cv.height = Math.round(t * dpr);
    cv.getContext('2d')!.drawImage(src, (x0 - g.left) * k, (y0 - g.top) * k, w * k, t * k, 0, 0, cv.width, cv.height);
    el.append(h('div', { class: 'page', style: `left:${r.left - m.left}px;top:${r.top - m.top}px;width:${r.width}px;height:${r.height}px` }, cv));
  }
  host.append(el); return el;
}
// Fades that start before the new system does: looks ahead for the next point, a little before its time.
function fadeAhead(t: number) {
  const lead = -Math.min(ls.get('fadeOutAt'), ls.get('fadeInAt')); if (!fadesOn() || lead <= 0) return;
  const b = barLeads(main) || barLeads(compMain);
  if (b) { const [box, root] = barPane()!; return fadeAheadIn(box, root, b.p.a, b.p.sc, b.i, -1, t, lead); }
  if (isPages()) fadeAheadIn(main, scoreEl, piece.anchors, piece.score, curIdx, othPt, t, lead);
  if (splitOn() && compPages()) fadeAheadIn(compMain, compEl, compAnchors(), piece.alt!.score, compIdx, compOth, t, lead);
}
function fadeAheadIn(box: HTMLElement, root: HTMLElement, a: Anchor[], sc: Score | null | undefined, cur: number, oth: number, t: number, lead: number) {
  const c = a[oth >= 0 ? oth : cur], n = a[nextShown(a, cur, oth)], had = rests.get(box), rate = audio.playbackRate || 1; if (!c?.pt) return;
  const here = spotKey(String(c.page), c.pt);
  if (had?.early?.from === here) {
    // Gone back to before the fade: the system being sung comes back.
    if (t < had.early.t - lead * rate - 300) { had.early = null; had.pk = null; had.asked = null; highlight(true); compTick(t, true); barTick(t, true); }
    return;
  }
  const wait = n?.pt && n.page != null ? (n.t - t) / rate : -1; if (!(wait > 0 && wait <= lead) || (loopB != null && n.t >= loopB)) return;
  if (Date.now() - (box === main ? lastUserScroll : compUserScroll) < 2500) return;
  const pg = root.querySelector<HTMLElement>(`.page[data-p="${n.page}"]`); if (!pg) return;
  const v = restOf(box); if (v.asked === n.t) return;
  v.asked = n.t; rests.set(box, v);   // once per point
  const to = followSpot(box, pg, true, n.pt!, v, phraseEnd(a, a.indexOf(n), sc), curStaff(n, sc));
  if ((Math.abs(to.top - v.top) <= 4 && Math.abs(to.left - v.left) <= 4) || !newSystem(box, pg, n.pt!, v, to)) return;
  v.early = { from: here, t: n.t }; v.pk = spotKey(String(n.page), n.pt!); v.ahead = false;
  turnTo(box, to.top, to.left, performance.now() + wait);
}
