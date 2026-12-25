/* ---------- Full screen in practice (Dan 2026-12-25) ----------
   For learning a passage: only the music, with three round buttons on it: sections, play / pause, and the controls (header
   and player). Those are away from the start (Dan); called back, they lie over the music and fade out after a few seconds.
   The sections show as chosen in the settings (Dan): the row of buttons at the bottom, the list on the right, or both.
   A tap on the music only does what it always does (go there), so it never brings the controls back. Only the app's own panels are hidden, as in Edit
   (syncPdfFull): the browser's full screen breaks zooming on Samsung DeX. */
const LEARN_FADE = 4000;   // ms without a touch on the controls
let learnOn = false, learnT: number | undefined;
const learnCtls = () => $('#pieceView').classList.contains('ctls');
const learnBox = () => [$('#pieceView > header.bar'), $('#dock')] as HTMLElement[];
function setLearn(on: boolean) {
  if (on === learnOn || (on && (mode !== 'practice' || !piece?.score || videoOnly()))) return;
  learnOn = on; applyFullClass('learn', on);
  if (on) navPush('learn'); else dropLearnEntry();
  $('#learnBar').hidden = !on; showLearnCtls(false);   // starts with only the music and the buttons on it
  navSoon(); syncLearn();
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
$('#learnBtn').onclick = () => setLearn(true);
$('#lnExit').onclick = () => setLearn(false);
$('#lnCtl').onclick = () => showLearnCtls(!learnCtls());
$('#lnMap').onclick = () => { ls.set('learnMap', !ls.get('learnMap')); navRender(); };
$('#lnPlay').onclick = togglePlay;
$('#lnPrev').onclick = () => learnStep(-1); $('#lnNext').onclick = () => learnStep(1);
for (const b of learnBox()) for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'input', 'change', 'keydown']) b.addEventListener(ev, fadeLearn, { passive: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && learnOn && $('#sheet').hidden && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) setLearn(false); });
