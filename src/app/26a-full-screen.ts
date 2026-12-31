/* ---------- Full screen in practice (Dan 2026-12-25) ----------
   For learning a passage: only the music, with four round buttons on it: sections, play / pause, the controls (header
   and player), and leave, always one tap away (Dan 2026-12-26). The buttons can be dragged off the notes.
   Those are away from the start (Dan); called back, they lie over the music and fade out after a few seconds.
   The sections show as chosen in the settings (Dan): the row of buttons at the bottom, the list on the right, or both.
   A tap on the music only does what it always does (go there), so it never brings the controls back. Only the app's own panels are hidden, as in Edit
   (syncPdfFull): the browser's full screen breaks zooming on Samsung DeX. */
const LEARN_FADE = 4000;   // ms without a touch on the controls
let learnOn = false, learnT: number | undefined;
const learnCtls = () => $('#pieceView').classList.contains('ctls');
const learnBox = () => [$('#pieceView > header.bar'), $('#dock')] as HTMLElement[];
function setLearn(on: boolean) {
  if (on === learnOn || (on && (mode !== 'practice' || !piece?.score || videoOnly()))) return;
  for (const box of [main, compMain]) if (likeT.has(box)) noteLiking(box, true);   // just moved: that was still the other screen
  learnOn = on; applyFullClass('learn', on);
  if (on) navPush('learn'); else dropLearnEntry();
  $('#learnBar').hidden = !on; placeLearn(); showLearnCtls(false);   // starts with only the music and the buttons on it
  navSoon(); syncLearn(); requestAnimationFrame(() => { for (const box of [main, compMain]) if (box.clientHeight) standAgain(box); });
}
// Back leaves full screen first. Left in another way, its entry goes too (at once, or when a sheet above it has closed).
function dropLearnEntry() { if (!learnOn && piece && !histSkip && history.state?.pp === 'learn') navBackTo(navD() - 1); }
function showLearnCtls(on: boolean) {
  const pv = $('#pieceView'); clearTimeout(learnT);
  if (on) { pv.style.setProperty('--head-h', learnBox()[0].offsetHeight + 'px'); pv.classList.add('ctls'); fadeLearn(); }
  else { const f = document.activeElement as HTMLElement | null; if (learnOn && learnBox().some(b => b.contains(f))) f!.blur(); pv.classList.remove('ctls'); }
  if (pv.classList.contains('lntabs')) layTabs();
  const l = tx(on ? 'Hide controls' : 'Show controls'), b = $('#lnCtl');
  b.setAttribute('aria-expanded', String(on)); b.setAttribute('aria-label', l); b.title = l;
}
// The section buttons line up with the position bar while the player shows, and fill the row while they stand alone.
function layTabs() { navMarks(); navLayout(); navCur = -2; navTick(nowMs()); }
function fadeLearn() {
  clearTimeout(learnT); if (!learnOn || !learnCtls()) return;
  learnT = setTimeout(() => {
    if (learnBusy()) return fadeLearn();
    showLearnCtls(false);
  }, LEARN_FADE);
}
function learnBusy() {
  if (!$('#sheet').hidden || seeking) return true;
  try { return $('#speedSel').matches(':open'); } catch { return false; }   // its list of speeds is showing
}
// The buttons that make sense now: play, steps when there is nothing to play, sections when the song has them.
function syncLearn() {
  $('#learnBtn').hidden = !piece?.score || videoOnly();
  // Text without audio or times has no player, only the row that steps through the lines.
  const btn = $('#learnBtn'), row = $('#stepRow'), noPlayer = !row.hidden && $('#dock .prog').classList.contains('noclock');
  if (noPlayer) row.append(btn); else if (btn.parentNode === row) $('#skinBtn').after(btn);
  const pv = $('#pieceView'), tabs = learnOn && navSecs.length > 0 && navOn('tabs') && !!ls.get('learnMap');
  if (pv.classList.contains('lntabs') !== tabs) { pv.classList.toggle('lntabs', tabs); layTabs(); }
  if (!learnOn) return;
  const still = viewOn() || noAudio(), clock = !viewOn() && (!noAudio() || piece.anchors.length > 0);
  $('#lnPlay').hidden = !clock; $('#lnPrev').hidden = $('#lnNext').hidden = !still;
  const m = $('#lnMap'); m.hidden = !navSecs.length || !(navOn('tabs') || navOn('map')); m.setAttribute('aria-pressed', String(!!ls.get('learnMap')));
}
const learnStep = (dir: number) => $(viewOn() ? (dir < 0 ? '#vPrev' : '#vNext') : !$('#stepRow').hidden ? (dir < 0 ? '#linePrev' : '#lineNext') : dir < 0 ? '#prevBtn' : '#fwdBtn').click();
// Where the singer dragged the buttons, as a share of the free space, apart for upright and sideways. Null = the usual place.
const learnSideways = matchMedia('(orientation: landscape)'), learnPosKey = () => learnSideways.matches ? 'learnPos.l' : 'learnPos.p';
function placeLearn(at: number[] | null = ls.get(learnPosKey())) {
  const b = $('#learnBar'); b.classList.toggle('moved', !!at); if (!at) return;
  b.style.setProperty('--lnh', b.offsetHeight + 'px'); b.style.setProperty('--lnx', String(at[0])); b.style.setProperty('--lny', String(at[1]));
}
learnSideways.addEventListener('change', () => { if (learnOn) placeLearn(); });
new ResizeObserver(() => $('#learnBar').style.setProperty('--lnh', $('#learnBar').offsetHeight + 'px')).observe($('#learnBar'));
{ // Drag from anywhere on it, also from a button: a short move is still a tap.
  const bar = $('#learnBar'); let from: { id: number; x: number; y: number; left: number; top: number } | null = null, at: number[] | null = null;
  bar.addEventListener('pointerdown', (e: PointerEvent) => {
    if (!e.isPrimary || e.button) return;
    const r = bar.getBoundingClientRect(), o = $('#pieceView').getBoundingClientRect();
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left - o.left, top: r.top - o.top }; at = null;
  });
  // On the window, since a quick move leaves the buttons before they hold the pointer.
  addEventListener('pointermove', e => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!at) { if (Math.hypot(dx, dy) < 8) return; bar.setPointerCapture(e.pointerId); bar.classList.add('dragging'); }
    const pv = $('#pieceView'), m = getComputedStyle(bar), px = (v: string) => parseFloat(v) || 0, share = (v: number, room: number) => room > 0 ? Math.min(1, Math.max(0, v / room)) : 0;
    const l = px(m.scrollMarginLeft), t = px(m.scrollMarginTop);
    at = [share(from.left + dx - l, pv.clientWidth - l - px(m.scrollMarginRight) - bar.offsetWidth), share(from.top + dy - t, pv.clientHeight - t - px(m.scrollMarginBottom) - bar.offsetHeight)];
    placeLearn(at);
  });
  for (const ev of ['pointerup', 'pointercancel'] as const) addEventListener(ev, e => {
    if (!from || e.pointerId !== from.id) return;
    from = null; bar.classList.remove('dragging'); if (at) ls.set(learnPosKey(), at);
  });
  bar.addEventListener('touchmove', (e: TouchEvent) => { if (from && e.cancelable) e.preventDefault(); }, { passive: false });   // or Chrome coasts after a quick drag and swallows the next tap
  bar.addEventListener('click', (e: MouseEvent) => { if (at && e.detail) { e.stopPropagation(); e.preventDefault(); } at = null; }, true);   // the end of a drag is no tap
}
$('#learnBtn').onclick = () => setLearn(true);
$('#lnExit').onclick = () => setLearn(false);
$('#lnCtl').onclick = () => showLearnCtls(!learnCtls());
$('#lnMap').onclick = () => { ls.set('learnMap', !ls.get('learnMap')); navRender(); };
$('#lnPlay').onclick = togglePlay;
$('#lnPrev').onclick = () => learnStep(-1); $('#lnNext').onclick = () => learnStep(1);
for (const b of learnBox()) for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'input', 'change', 'keydown']) b.addEventListener(ev, fadeLearn, { passive: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && learnOn && $('#sheet').hidden && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) setLearn(false); });
// Full screen: how high the section buttons are while they stand alone at the bottom.
function tabsRoom() { const pv = $('#pieceView').classList; if (pv.contains('lntabs') && !pv.contains('ctls')) $('#pieceView').style.setProperty('--tabs-h', $('#dock').offsetHeight + 'px'); }
