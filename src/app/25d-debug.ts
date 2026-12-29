/* ---------- Debugging info: the way to the next system, and memory (Dan 2026-12-26) ---------- */
// Settings › Advanced › Show debugging info: while practicing, a small box on the score says how far the last way to
// another system was, which limits counted, and why the view scrolled or faded. The numbers are the ones wayTo() (25b)
// decided with. It only shows; nothing here changes a decision. The last lines are the memory in use, paused too.
const debugEl = new Map<HTMLElement, HTMLElement>();
let debugOf: string | null = null;   // the song it is about
const debugWhy = (why: Way['why']) => ({
  back: tx('the way back to the left is over the limit'), wide: tx('half of the page’s width or more is in view'), far: tx('the way up or down is over one screen'), near: tx('the two systems are close together'), short: tx('the way is within the limits'),
  scroll: tx('“Scroll” is chosen'), fade: tx('“Always fade” is chosen'), same: tx('it stays in the same system'), over: tx('the way is over the limit'), jump: tx('the way is over three screens'),
})[why];
// Twice a second, paused too, and when the setting changes: the box is there from the start, so one sees that it is on.
setInterval(() => { if (!document.hidden && (debugEl.size || ls.get('debugInfo'))) syncDebug(); }, 500);
function syncDebug() {
  if (debugOf !== (piece?.id ?? null)) { for (const e of debugEl.values()) e.remove(); debugEl.clear(); debugOf = piece?.id ?? null; }
  for (const box of [main, compMain] as HTMLElement[]) {
    const on = ls.get('debugInfo') && !!piece && mode === 'practice' && (box === main ? isPages() : splitOn() && compPages()), e = debugEl.get(box);
    if (!on) { e?.remove(); debugEl.delete(box); } else if (!e) debugShow(box, [tx('The next way to another system shows here.')]); else debugPlace(box, e);
  }
  const e = [...debugEl.values()][0]; if (!e) return;
  const m = memoryUse(), sum = (l: number[]) => fmtSize(l.reduce((a, b) => a + b, 0)), rows = [
    tx('Drawn pages: {n}, {size}', { n: m.shown.length, size: sum(m.shown) }) + (m.kept.length ? ' ' + tx('(kept besides: {n}, {size})', { n: m.kept.length, size: sum(m.kept) }) : ''),
    m.script == null ? tx('Script memory: this browser doesn’t tell.') : tx('Script memory: {size}', { size: fmtSize(m.script) })];
  for (const d of debugEl.values()) d.querySelector('.mem')!.replaceChildren(...(d === e ? rows.map(r => h('div', {}, r)) : []));
}
// Bytes of each picture of a page: 4 for every pixel, whatever the browser. shown: in the score or the second view, kept:
// held to be used again (pageCvs). script: what the browser says the scripts use (Chrome only, without the pictures).
function memoryUse() {
  const all: HTMLElement[] = [...scoreEl.querySelectorAll('.page canvas, .page img'), ...compEl.querySelectorAll('.page canvas, .page img')], shown: number[] = [];
  const size = (e: any) => e.tagName === 'IMG' ? (e.complete ? e.naturalWidth * e.naturalHeight * 4 : 0) : e.dataset.done ? e.width * e.height * 4 : 0;
  for (const e of all) if (size(e)) shown.push(size(e));
  return { shown, kept: [...pageCvs.values()].filter(c => !all.includes(c) && size(c)).map(size), script: (performance as any).memory?.usedJSHeapSize ?? null as number | null };
}
// The bar along the bottom is the way back in the size it has on the screen, the dashed line across the score the limit:
// a bar that ends beyond the line is over the limit.
function debugShow(box: HTMLElement, rows: string[], w: Way | null = null) {
  let e = debugEl.get(box); if (!e) { e = h('div', { class: 'dbginfo', 'aria-hidden': 'true' }) as HTMLElement; debugEl.set(box, e); }
  if (e.parentNode !== box.parentNode) box.parentNode!.append(e);
  const mem = e.querySelector('.mem') || h('div', { class: 'mem' });
  e.replaceChildren(h('div', { class: 'box' }, ...rows.map((r, i) => h('div', { class: i || rows.length < 2 ? '' : 'head' }, r)), mem),
    ...(w ? [h('div', { class: 'way', style: `width:${Math.max(0, Math.min(100, w.left))}%` })] : []), ...(w?.from != null ? [h('div', { class: 'limit', style: `left:${w.from}%` })] : []));
  debugPlace(box, e);
}
function debugPlace(box: HTMLElement, e: HTMLElement) {
  Object.assign(e.style, { left: box.offsetLeft + 'px', top: box.offsetTop + 'px', width: box.clientWidth + 'px', height: box.clientHeight + 'px' });
}
// Just before the view sets off from v to the place `to`.
function debugMove(box: HTMLElement, el: HTMLElement, pt: number[], v: any, to: { top: number; left: number }) {
  if (!ls.get('debugInfo') || mode !== 'practice') return;
  const w = wayTo(box, el, pt, v, to); if (!w.fade && sameSystem(box, el, pt, v)) return;
  syncDebug();
  const pc = (n: number) => tx('{n}%', { n: Math.abs(n).toLocaleString(PPI.locale, { maximumFractionDigits: 1 }) }), row = (label: string, n: number, most?: number | null) => label + ' ' + pc(n) + (most != null ? ' (' + tx('limit {n}', { n: pc(most) }) + ')' : '');
  debugShow(box, [(w.fade ? tx('Faded') : tx('Scrolled')) + ': ' + debugWhy(w.why),
    w.left >= 0 ? row(tx('Back to the left:'), w.left, w.from) : row(lineIn(box) ? tx('Out of view on the right:') : tx('To the right:'), w.left, lineIn(box) ? w.from : null),
    ...(lineIn(box) ? [] : [row(w.down >= 0 ? tx('Down:') : tx('Up:'), w.down, w.from != null ? 100 : null)]),
    ...(lineIn(box) || w.from == null ? [] : [tx('In view:') + ' ' + tx('{n} of the page’s width', { n: pc(Math.min(100, w.seen)) })]),
    ...(w.gap != null ? [row(tx('Between the systems:'), w.gap, 150)] : []),
    tx('100% = this view, {w} × {h} pixels. Zoom {n}%.', { w: box.clientWidth, h: box.clientHeight, n: Math.round((box === main ? zoom : compZoom) * 100) })], w.left > 0 || !lineIn(box) ? w : null);
}
