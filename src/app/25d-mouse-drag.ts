/* ---------- Dragging the score with the mouse (Dan 2026-12-25) ----------
   Press and drag moves the pages, or the one long line, like a finger does. In Edit, whatever has a drag of its own
   (points, handles, boxes, drawing) keeps it. A click that hardly moves stays a click; a drag never ends as one.
   Each move sends 'handmove' to the pane, which counts as scrolling by hand (as touchmove and wheel do). */
const PAN_FROM = 5;   // px the mouse moves before a click becomes a drag
let pan: { box: HTMLElement; id: number; x: number; y: number; left: number; top: number; on: boolean } | null = null, panned = false;
// Moves on from where the pane is now if something else moved it (the wheel, its own end).
const panTo = (want: number, now: number, by: number) => (Math.abs(want - now) > 1 ? now : want) - by;
function panEnd() {
  if (!pan) return;
  const { box, id, on } = pan; pan = null; if (!on) return;
  fingers = 0; box.classList.remove('panning'); box.dispatchEvent(new Event('handmove'));
  try { box.releasePointerCapture(id); } catch {}
}
window.addEventListener('pointerdown', () => { panned = false; }, true);
window.addEventListener('click', e => { if (!panned || !e.detail) return; panned = false; e.preventDefault(); e.stopImmediatePropagation(); }, true);
for (const [box, root] of [[main, scoreEl], [compMain, compEl]] as [HTMLElement, HTMLElement][]) {
  // The drags of Edit begin on the score inside, so they are known by the time the press gets here.
  box.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !root.classList.contains('pages') || ptDrag || lxDrag || mgDrag || stDrag || stJoin || lyHx || lyDraw) return;
    if ((e.target as HTMLElement).isContentEditable || (e.target as Element).closest('input, textarea, select, .stctx')) return;
    const r = box.getBoundingClientRect(); if (e.clientX - r.left >= box.clientWidth || e.clientY - r.top >= box.clientHeight) return;   // its scroll bar
    pan = { box, id: e.pointerId, x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop, on: false };
  });
  box.addEventListener('pointermove', e => {
    const p = pan; if (!p || p.box !== box || e.pointerId !== p.id) return;
    if (!(e.buttons & 1)) return panEnd();   // let go outside the window
    if (!p.on) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < PAN_FROM) return;
      p.on = panned = true; fingers = 1; p.left = box.scrollLeft; p.top = box.scrollTop;
      box.classList.add('panning'); try { box.setPointerCapture(p.id); } catch {}
    }
    box.dispatchEvent(new Event('handmove'));   // first: it stops a scroll of follow-along that is under way
    p.left = panTo(p.left, box.scrollLeft, e.clientX - p.x); p.top = panTo(p.top, box.scrollTop, e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY; box.scrollLeft = p.left; box.scrollTop = p.top;
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) box.addEventListener(ev, e => { if (pan?.box === box && pan.id === e.pointerId) panEnd(); });
  // No picture dragged out of the page, no text marked.
  for (const ev of ['dragstart', 'selectstart']) box.addEventListener(ev, e => { if (pan?.box === box) e.preventDefault(); });
}
