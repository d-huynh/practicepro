/* ---------- Fading to the next system (experimental, Dan 2026-12-24 and 25) ---------- */
// newSystem: how follow-along gets to another system in practice. The page is the normal one, so scrolling by hand and zooming stay as they are.
// - 'scroll' (default): it scrolls.
// - 'smart': a short way back to the left scrolls, one longer than fadeFrom (percent of the view's width) fades, and so
//   does a way up or down of more than a screen, unless the two systems are close together (systemGap).
// - 'fade': it always fades. A move within a system stays a scroll, unless it is a long one (after scrolling by hand).
// Continuous view (25c-line.ts) has the same choices and settings of its own, under names that start with 'line.'.
// The fade itself, all settings to experiment with: fadeOutAt / fadeInAt = when the old system starts to fade out and the
// new one to fade in, in ms from the moment the new system starts in the music (below 0 = before it); fadeOutMs / fadeInMs
// = how long each takes; fadeOutDir / fadeInDir = where the old one goes and where the new one comes from; fadeMove = how
// far, in percent of the view; fadeOutEase / fadeInEase.
const FADE_KEYS = ['fadeFrom', 'fadeOutAt', 'fadeInAt', 'fadeOutMs', 'fadeInMs', 'fadeOutDir', 'fadeInDir', 'fadeMove', 'fadeOutEase', 'fadeInEase'];
const fadeOpt = (box: HTMLElement, k: string) => ls.get((lineIn(box) ? 'line.' : '') + k);
const fadesOn = (box: HTMLElement) => !!lineIn(box) || rowIn(box) || ['smart', 'fade'].includes(ls.get('newSystem'));
// A way of the view: whether it fades, why, and what counted, in percent of the view's size (Settings › Show debugging info,
// 25d-debug.ts). left: how far back to the left (in continuous view, below 0: how far the next system is out of view on the right); down; gap: between the two systems, where that counts; from: the limit; seen: how much of
// the page's width (inside its margins) the view shows.
interface Way { fade: boolean; why: 'back' | 'wide' | 'far' | 'near' | 'short' | 'scroll' | 'fade' | 'same' | 'over' | 'jump'; left: number; down: number; gap: number | null; from: number | null; seen: number }
const newSystem = (box: HTMLElement, el: HTMLElement, pt: number[], v: any, to: { top: number; left: number }) => wayTo(box, el, pt, v, to).fade;
function wayTo(box: HTMLElement, el: HTMLElement, pt: number[], v: any, to: { top: number; left: number }): Way {
  // Measured from where the view is now: it may have moved along with the music.
  const area = pageArea(el, el.getBoundingClientRect()), w = box.clientWidth, H = box.clientHeight;
  const way = { left: (box.scrollLeft - to.left) / w * 100, down: (to.top - box.scrollTop) / H * 100, gap: null, from: null, seen: w / (area.right - area.left) * 100 };
  const line = lineIn(box), how = fadeOpt(box, 'newSystem'), from = how === 'smart' ? fadeOpt(box, 'fadeFrom') : null; if (line) return { ...way, from, ...lineFades(line, box, el, to) };
  if (rowIn(box) && Math.abs(to.left - box.scrollLeft) > w * 1.5) return { ...way, from, fade: true, why: 'jump' };   // past several pages
  if (how === 'smart') {
    const gap = Math.abs(to.top - box.scrollTop) > H ? systemGap(box, el, pt, v) : null, far = Math.abs(to.top - box.scrollTop) > H && !(gap != null && gap <= 150);
    // Zoomed out, with half of the page's width or more in view, one still sees where the music goes: that way scrolls however
    // far it is. Closer up the limit counts (Dan 2026-12-26: "the zoom level should also contribute").
    const over = box.scrollLeft - to.left > w * from / 100, back = over && way.seen < 50;
    return { ...way, gap, from, fade: back || far, why: back ? 'back' : far ? 'far' : over ? 'wide' : gap != null ? 'near' : 'short' };
  }
  if (how !== 'fade') return { ...way, fade: false, why: 'scroll' };
  const fade = Math.abs(to.top - v.top) > H * 0.25 || v.left - to.left > w * 0.25 || (v.pk != null && !sameSystem(box, el, pt, v));
  return { ...way, fade, why: fade ? 'fade' : 'same' };
}
// Whether the point pt is on the system the view v rests at.
function sameSystem(box: HTMLElement, el: HTMLElement, pt: number[], v: any) {
  if (v.pk == null) return false;
  const [page, at] = v.pk.split(':'), was: any = { page: +page, pt: at.split(',').map(Number) }, now: any = { page: +el.dataset.p!, pt };
  const sc = box === main ? piece.score : piece.alt?.score;
  return (was.pt[0] < pt[0] ? laterOnSystem(was, now, sc) : laterOnSystem(now, was, sc)) || (was.page === now.page && Math.abs(was.pt[1] - pt[1]) < 0.04);
}
// Up and down, the way between two systems counts, not only the view's: from the end of one page to the start of the next
// the view goes a whole screen or more (it keeps to the pages' margins), but the systems stand close together.
function systemGap(box: HTMLElement, el: HTMLElement, pt: number[], v: any) {
  if (v.pk == null) return null;
  const [n, at] = v.pk.split(':'), was = at.split(',').map(Number), pg = pageAt(box === main ? scoreEl : compEl, n, was); if (!pg) return null;
  const y = (p: HTMLElement, q: number[]) => { const r = p.getBoundingClientRect(); return r.top + q[1] * r.height; };
  return Math.abs(y(el, pt) - y(pg, was)) / box.clientHeight * 100;
}
const fadeEase = (how: string, p: number) => how === 'in' ? p * p : how === 'out' ? 1 - (1 - p) ** 2 : how === 'both' ? p * p * (3 - 2 * p) : p;
// How far a system is moved at the far end of its fade.
function fadeShift(box: HTMLElement, dir: string, back: boolean) {
  const f = stillMotion() ? 0 : fadeOpt(box, 'fadeMove') / 100, x = f * box.clientWidth * (back && lineIn(box) ? -1 : 1), y = f * box.clientHeight * (back ? -1 : 1);   // going back in the song: the other way round
  return dir === 'left' ? [-x, 0] : dir === 'right' ? [x, 0] : dir === 'up' ? [0, -y] : dir === 'down' ? [0, y] : [0, 0];
}
function fadeLook(pages: HTMLElement[], o: number, [x, y]: number[], k: number) {
  for (const p of pages) { p.classList.toggle('turning', !!(x || y)); p.style.opacity = String(o); p.style.setProperty('--turn', x * k + 'px'); p.style.setProperty('--turn-y', y * k + 'px'); }
}
function fadeClear(pages: HTMLElement[]) { for (const p of pages) { p.classList.remove('turning'); p.style.opacity = ''; p.style.removeProperty('--turn'); p.style.removeProperty('--turn-y'); } }
function pagesInView(box: HTMLElement) {
  const m = box.getBoundingClientRect(); return [...box.querySelectorAll<HTMLElement>('.page')].filter(p => { const r = p.getBoundingClientRect(); return r.bottom > m.top && r.top < m.bottom; });
}
// How long before its due time a fade starts, and how long after it is over, in ms.
function fadeSpan(box: HTMLElement) {
  const get = (k: string) => fadeOpt(box, k), o = get('fadeOutAt'), i = get('fadeInAt'); return [Math.max(0, -Math.min(o, i)), Math.max(0, o + get('fadeOutMs'), i + get('fadeInMs'))];
}
// due: when the new system starts in the music, on the clock of performance.now().
function turnTo(box: HTMLElement, top: number, left: number, due = performance.now()) {
  const v = restOf(box); stopView(v); v.top = top; v.left = left; rests.set(box, v);
  if (document.hidden || landing) return putView(box, v, top, left);
  const back = lineIn(box) || rowIn(box) && Math.abs(left - box.scrollLeft) > 4 ? left < box.scrollLeft : top < box.scrollTop - 4, outBy = fadeShift(box, fadeOpt(box, 'fadeOutDir'), back), inBy = fadeShift(box, fadeOpt(box, 'fadeInDir'), back);
  const outEase = fadeOpt(box, 'fadeOutEase'), inEase = fadeOpt(box, 'fadeInEase'), msOut = fadeOpt(box, 'fadeOutMs'), msIn = fadeOpt(box, 'fadeInMs');
  // Too late for the start (a jump, or two systems close together): both move, so they keep their distance.
  const at = [fadeOpt(box, 'fadeOutAt'), fadeOpt(box, 'fadeInAt')], late = Math.max(0, performance.now() - due - Math.min(...at)), out0 = due + at[0] + late, in0 = due + at[1] + late;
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
    const src = p.querySelector<HTMLCanvasElement | HTMLImageElement>('canvas, img'), r = p.getBoundingClientRect(), c = (p.closest('.pclip') || p).getBoundingClientRect(); if (!src || ('dataset' in src && src.tagName === 'CANVAS' && !src.dataset.done)) continue;
    const turn = src.tagName === 'IMG' ? +(p.dataset.turn || 0) : 0, g = turn ? r : src.getBoundingClientRect(), x0 = Math.max(g.left, c.left, m.left), y0 = Math.max(g.top, c.top, m.top), w = Math.min(g.right, c.right, m.left + box.clientWidth) - x0, t = Math.min(g.bottom, c.bottom, m.top + box.clientHeight) - y0;
    if (!(w > 0 && t > 0)) continue;
    const k = ('naturalWidth' in src ? src.naturalWidth : src.width) / g.width, cv = h('canvas', { style: `position:absolute;left:${x0 - r.left}px;top:${y0 - r.top}px;width:${w}px;height:${t}px` });
    cv.width = Math.round(w * dpr); cv.height = Math.round(t * dpr);
    const cx = cv.getContext('2d')!;
    if (turn) { cx.scale(cv.width / w, cv.height / t); cx.translate(g.left - x0, g.top - y0); cx.transform(...turnMatrix(turn, g.width / 2, g.height / 2)!); cx.drawImage(src, 0, 0, g.width, g.height); }   // a photo turned to stand straight
    else cx.drawImage(src, (x0 - g.left) * k, (y0 - g.top) * k, w * k, t * k, 0, 0, cv.width, cv.height);
    el.append(h('div', { class: 'page', style: `left:${r.left - m.left}px;top:${r.top - m.top}px;width:${r.width}px;height:${r.height}px` }, cv));
  }
  host.append(el); return el;
}
