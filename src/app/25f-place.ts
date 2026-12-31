/* ---------- The place a singer gives the score by hand (Dan 2026-12-31) ---------- */
// Whatever way the score shows, following the music goes by where the singer moved it. Kept per song (piece.vstate.stands), apart for
// every display, upright and sideways, beside the text or not, and for full screen, which starts from the place outside it.
// All are parts of the view's height or width; null or missing = nobody moved it:
// - at: the height of the singer's staff. A system that fits still shows whole.
// - ax: where a system starts (its left edge).
// - px: with "Center each point", where the point being sung stands from left to right.
// - ox, oy: how far something smaller than the view (a page, or a system in continuous view) stands from the middle.
interface Stand { at?: number | null; ax?: number | null; px?: number | null; ox?: number | null; oy?: number | null }
const STAND_MIN = 16;   // px; a hand that moved it less meant something else
const LEAN = 0.25;      // how far past the edge of the view a page that fits can be moved, as a part of the view
const standKey = (box: HTMLElement, kind = isLine(rootOf(box)) ? 'line-' : rowKey(rowOf(rootOf(box)))) => (kind || 'scroll-') + orient() + (splitOn() ? '-split' : '');
function standOf(box: HTMLElement, kind?: string): Stand {
  const k = standKey(box, kind), v = piece?.vstate, l = v?.stands; if (!v) return {};
  const old = () => /^(line|row)/.test(k) ? box === main ? v[k.replace('-split', '')] : v[k.startsWith('line') ? 'compLine' : 'compRow'] : null;   // kept beside the zoom until 2026-12-31
  const s = (learnOn && l?.[k + '-full']) || l?.[k] || old() || {}; return { at: s.at, ax: s.ax, px: s.px, ox: s.ox, oy: s.oy };
}
// null: back to where it stands when nobody moved it.
function setStand(box: HTMLElement, s: Stand | null) {
  if (!piece) return;
  const l = (piece.vstate ||= {}).stands ||= {}, k = standKey(box) + (learnOn ? '-full' : ''), next = s ? { ...standOf(box), ...s } : {};
  if (JSON.stringify(l[k]) === JSON.stringify(next)) return;
  l[k] = next; savePiece();
}
const standAt = (box: HTMLElement) => { const at = standOf(box).at; return typeof at === 'number' && at > 0.05 && at < 0.95 ? at : null; };
// Where the start of a system wider than the view stands, in px; d = when nobody moved it.
const standStart = (box: HTMLElement, d: number) => { const ax = standOf(box).ax; return typeof ax === 'number' && ax >= 0 ? Math.min(ax, 0.5) * box.clientWidth : d; };
const standPoint = (box: HTMLElement) => standOf(box).px ?? 0.5;
// How far from the middle something of this size stands, in px.
const lean = (o: number | null | undefined, size: number, view: number) => { const most = Math.max(0, (view - size) / 2) + LEAN * view; return Math.max(-most, Math.min(most, (o || 0) * view)); };

/* Room around the pages in practice, so any of them can stand anywhere (class 'free', --room; app.css). Continuous view has its own. */
const isFree = (box: HTMLElement) => rootOf(box).classList.contains('free');
function roomLook(root: HTMLElement) {
  const box = root === scoreEl ? main : compMain, on = mode === 'practice' && root.classList.contains('pages') && !isLine(root) && !!box.clientHeight;
  root.classList.toggle('free', on); if (on) root.style.setProperty('--room', Math.round(box.clientHeight * 0.9) + 'px');
}
// The same, without moving what is in view.
function syncRoom(box: HTMLElement) {
  const root = rootOf(box); if (!root.classList.contains('pages') || isLine(root) || box.hidden) return;
  const was = root.className + root.style.getPropertyValue('--room'), s = rowSpot(box); roomLook(root);
  if (root.className + root.style.getPropertyValue('--room') !== was) { dropView(box); putRowSpot(box, s); }
}
// The first page at the top of the view.
function toTop(box: HTMLElement) {
  const pg = rootOf(box).querySelector<HTMLElement>('.page[data-p]'); if (!pg || !isFree(box)) { box.scrollTop = 0; return; }
  if (rowIn(box)) return showRowPage(box, pg);
  const c = clipOf(pg); box.scrollTop += c.getBoundingClientRect().top - box.getBoundingClientRect().top - 6;
}

/* Smaller than the view: a page below the others only sideways; in a row up and down too. */
const fitsX = (box: HTMLElement, c: HTMLElement) => c.getBoundingClientRect().width <= box.clientWidth + 1;
const fitsY = (box: HTMLElement, c: HTMLElement) => rowOf(rootOf(box)) === 'pages' ? !rowTall(box) : c.getBoundingClientRect().height <= box.clientHeight + 1;
const slimPage = (box: HTMLElement) => {
  const root = rootOf(box), of = (k: string) => +root.style.getPropertyValue(k) || 1; return isFree(box) && !rowIn(box) && of('--zoom') * of('--fit') < 0.9985 ? root.querySelector<HTMLElement>('.pclip') : null;
};
function homeLeft(box: HTMLElement, c: HTMLElement) {
  const r = c.getBoundingClientRect(), w = box.clientWidth; return box.scrollLeft + r.left - box.getBoundingClientRect().left - (w - r.width) / 2 - lean(standOf(box).ox, r.width, w);
}
function homeTop(box: HTMLElement, c: HTMLElement) {
  const r = c.getBoundingClientRect(), H = box.clientHeight; return box.scrollTop + r.top - box.getBoundingClientRect().top - (H - r.height) / 2 - lean(standOf(box).oy, r.height, H);
}
// Puts it there at once (after a zoom, or a view of another size).
function standHome(box: HTMLElement) {
  if (!isFree(box)) return;
  const n = slimPage(box), k = rowOf(rootOf(box)); if (n) box.scrollLeft = homeLeft(box, n);
  if (!k) return;
  const pg = rowSpot(box)?.pg; if (!pg) return;
  const c = clipOf(pg); if (k === 'page') box.scrollLeft = rowLeft(box, box.scrollLeft); if (fitsY(box, c)) box.scrollTop = homeTop(box, c);
}
// Two fingers move the page along while they zoom, also one that one finger would turn.
function moveAlong(box: HTMLElement, dx: number, dy: number) {
  const k = rowOf(rootOf(box)), pg = k === 'page' ? rowSpot(box)?.pg : null, c = slimPage(box) || (pg && fitsX(box, clipOf(pg)) ? clipOf(pg) : null);
  if (c && isFree(box) && piece) { const s = standOf(box), l = (piece.vstate ||= {}).stands ||= {}; l[standKey(box) + (learnOn ? '-full' : '')] = { ...s, ox: lean((s.ox || 0) + dx / box.clientWidth, c.getBoundingClientRect().width, box.clientWidth) / box.clientWidth }; box.scrollLeft = homeLeft(box, c); }
  else box.scrollLeft -= dx;
  box.scrollTop -= dy;
}

// Fingers that only meant to zoom don't stay in one spot: a page close to the middle goes back there.
function pinchDone(box: HTMLElement) {
  if (!isFree(box) || !piece) return;
  const o = standOf(box).ox; if (o && Math.abs(o) * box.clientWidth < 2 * STAND_MIN) { setStand(box, { ox: null }); standHome(box); } else savePiece();
}

/* By hand: what was moved, once it is still (noteLiking, 25-follow) */
const handFrom = new Map<HTMLElement, { y: number; x: number; zoom: boolean }>();
// zoomed: just now; from here on it counts how far it is moved.
function handStarts(box: HTMLElement, zoomed = false) { if (zoomed || !handFrom.has(box)) handFrom.set(box, { y: box.scrollTop, x: box.scrollLeft, zoom: zoomed }); }
function noteHand(box: HTMLElement) {
  const from = handFrom.get(box); handFrom.delete(box);
  if (!from || !piece || mode !== 'practice' || rests.has(box) || !rootOf(box).classList.contains('pages')) return;   // rests: the music has moved it since
  const dy = Math.abs(box.scrollTop - from.y) >= STAND_MIN, dx = Math.abs(box.scrollLeft - from.x) >= STAND_MIN, l = lineIn(box);
  if (l) return noteLineHand(box, l, dx);
  if (!isFree(box)) return;
  const k = rowOf(rootOf(box)), W = box.clientWidth, H = box.clientHeight, m = box.getBoundingClientRect(), pg = k ? rowSpot(box)?.pg : null, c = slimPage(box) || (pg && clipOf(pg)), was = standOf(box);
  // Smaller than the view: its distance from the middle. Less than a finger's width off is the middle, or where it was.
  const off = (mid: number, view: number, size: number, old: number | null | undefined) => { const px = lean(mid / view, size, view); return Math.abs(px - (old || 0) * view) < STAND_MIN ? old ?? null : Math.abs(px) < STAND_MIN ? null : px / view; };
  if (c && (dx || dy)) {
    const r = c.getBoundingClientRect(), s: Stand = {};
    if (k !== 'pages' && fitsX(box, c) && (dx || k)) s.ox = off((r.left + r.right) / 2 - m.left - W / 2, W, r.width, was.ox);
    if (k && fitsY(box, c)) s.oy = off((r.top + r.bottom) / 2 - m.top - H / 2, H, r.height, was.oy);
    if (Object.keys(s).length) setStand(box, s);
  }
  if (k === 'pages' && rowStaff(box, 0.2)) noteRow(box);
  else if (from.zoom || dy) noteHeight(box);
  noteAcross(box, dx);
  // What stands by itself goes to its place: back from past the edge, or from a slip of the finger.
  if (!c || fingers) return;
  const x = k === 'page' ? rowLeft(box, box.scrollLeft) : k ? box.scrollLeft : homeLeft(box, c), y = k && fitsY(box, c) ? homeTop(box, c) : box.scrollTop;
  if (Math.abs(x - box.scrollLeft) > 1 || Math.abs(y - box.scrollTop) > 1) glide(box, y, x, 0.6);
}
// The height of the singer's staff, or of the point, when that is in view.
function noteHeight(box: HTMLElement) {
  const c = spotNow(box), sc = rowScore(box), pg = c?.pt && isSheet(sc) && pageAt(rootOf(box), c.page, c.pt); if (!pg || rowIn(box) && fitsY(box, clipOf(pg))) return;
  const band = curStaff({ t: 0, ...c! }, sc), ly = band ? lyRise(band as any, c!.pt[0]) : 0, b = pg.getBoundingClientRect(), y = band ? (band.top + band.bottom) / 2 + ly : c!.pt[1];
  const at = (b.top + y * b.height - box.getBoundingClientRect().top) / box.clientHeight;
  if (at > 0.05 && at < 0.95 && b.right > box.getBoundingClientRect().left && b.left < box.getBoundingClientRect().right) setStand(box, { at });
}
// Sideways: with "Center each point" where the point stands; else where a system, or its page, starts when that is in view.
function noteAcross(box: HTMLElement, moved: boolean) {
  const c = spotNow(box), pg = c?.pt && pageAt(rootOf(box), c.page, c.pt); if (!moved || !pg) return;
  const r = pg.getBoundingClientRect(), m = box.getBoundingClientRect(), W = box.clientWidth, center = ls.get('follow') === 'center', k = rowOf(rootOf(box)), clip = clipOf(pg), sys = rowSys(box, pg, c.pt), area = pageArea(pg, r);
  const a = (sys?.l == null ? area.left : r.left + sys.l * r.width) - m.left, b = (sys?.r == null ? area.right : r.left + sys.r * r.width) - m.left;
  if (slimPage(box) || (k === 'page' && fitsX(box, clip))) return;
  if (center && b - a <= W && k === 'pages') { if (a > -1 && b < W + 1) { const o = (a + b - W) / 2; setStand(box, { ox: Math.abs(o) < STAND_MIN ? null : o / W }); } }
  else if (center) { const x = (r.left + c.pt[0] * r.width - m.left) / W; if (x > 0.05 && x < 0.95) setStand(box, { px: x }); }
  else if (a >= -1 && a <= W * 0.5) setStand(box, { ax: Math.max(0, a / W) });
}
function noteLineHand(box: HTMLElement, l: Line, dx: boolean) {
  const c = spotNow(box), pg = c?.pt ? pageAt(rootOf(box), c.page, c.pt) : null, s = (pg && l.strips.find(s => s.pg === pg)) || l.on, was: Stand = { at: l.y };
  if (dx && s) {
    const a = l.px + s.at * lineK(l) - box.scrollLeft, w = s.w * lineK(l), o = a + w / 2 - l.cw / 2, r = pg?.getBoundingClientRect();
    if (lineFits(l, s)) { if (a >= -l.cw * 0.1 && a + w <= l.cw * 1.1) was.ox = Math.abs(o) < STAND_MIN ? null : o / l.cw; }
    else if (ls.get('follow') === 'center' && r) { const x = (r.left + c!.pt[0] * r.width - box.getBoundingClientRect().left) / l.cw; if (x > 0.05 && x < 0.95) was.px = x; }
    else if (a >= -1 && a <= l.cw / 2) was.ax = Math.abs(a - lineEdge(l)) < STAND_MIN ? null : Math.max(0, a / l.cw);
  }
  setStand(box, was);
}
// The percent buttons: back to where it stands by itself.
function standReset(box: HTMLElement) {
  handFrom.delete(box); clearTimeout(likeT.get(box)); likeT.delete(box); setStand(box, null);
  if (isLine(rootOf(box))) lineReset(box); else standHome(box);
}
// The view changed its size, turned, or went to full screen or back: the place kept for that.
function standAgain(box: HTMLElement) {
  if (!piece || box.hidden || mode !== 'practice') return;
  handFrom.delete(box); const l = lineIn(box);
  if (l) { l.y = savedLineY(box); placeLine(l); } else if (isFree(box) && !rests.get(box)?.anim) {
    const s = rowTall(box) ? rowStaff(box) : null; standHome(box); if (s) box.scrollTop += s.y - rowGoalY(box, s.pg, s.x);
  }
  if (!audio.paused && !byHand(box)) refollow(nowMs());
}
// Thrown past the first or the last page (a quick swipe, one that rolls on far, or to the very end of the room): back to the edge of
// the page. A page moved there with the finger stays.
for (const box of [main, compMain] as HTMLElement[]) {
  let t = 0, from: number | null = null, down = { y: 0, t: 0 };   // from: where the last finger let go, or came down if it was quick
  for (const ev of ['touchend', 'touchcancel'] as const) box.addEventListener(ev, e => { if (!e.touches?.length) from = e.timeStamp - down.t < 250 ? down.y : box.scrollTop; }, { passive: true });
  box.addEventListener('touchstart', e => { from = null; down = { y: box.scrollTop, t: e.timeStamp }; }, { passive: true });
  box.addEventListener('wheel', () => { from ??= box.scrollTop; }, { passive: true });
  box.addEventListener('scroll', () => {
    clearTimeout(t); if (!isFree(box)) return;
    t = window.setTimeout(function back() {
      if (!isFree(box)) return;
      if (fingers || pan?.on) { t = window.setTimeout(back, 120); return; }
      const y = box.scrollTop, far = from != null && Math.abs(y - from) > box.clientHeight * 0.35, pg = rowIn(box) ? rowSpot(box)?.pg : null; from = null;
      if (rests.has(box) || (pg && !far && fitsY(box, clipOf(pg))) || !(far || y < 1 || y > box.scrollHeight - box.clientHeight - 1)) return;   // rests: the music moved it
      const top = pageStopTop(box, y); if (Math.abs(top - y) > 2) { handFrom.delete(box); glide(box, top, box.scrollLeft, 0.6); }
    }, 120);
  }, { passive: true });
}
// The nearest place to `top` without empty room above the first page or below the last one; in a row, the page in view.
function pageStopTop(box: HTMLElement, top: number) {
  if (!isFree(box)) return top;
  const row = rowIn(box), pg = row ? rowSpot(box)?.pg : null, all = pg ? [clipOf(pg)] : [...rootOf(box).querySelectorAll<HTMLElement>('.pclip')]; if (!all.length) return top;
  if (row && fitsY(box, all[0])) return homeTop(box, all[0]);
  const off = box.scrollTop - box.getBoundingClientRect().top, a = all[0].getBoundingClientRect().top + off - 6, z = all.at(-1)!.getBoundingClientRect().bottom + off + 6 - box.clientHeight;
  return Math.max(a, Math.min(top, z));
}
