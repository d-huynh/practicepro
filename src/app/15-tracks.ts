/* ---------- Tracks and audio ---------- */
function initialTrack() {
  const avail = byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id)));
  return avail.find(t => t.id === piece.userTrack) || pickMine(avail, trackParts) || avail[0];
}
function sources() {
  if (videoOnly()) return byVoice(getVideos(piece), v => nameParts(v!.name!)).map(v => ({ id: v.id, label: v.name, parts: nameParts(v.name), cur: v.id === curVideo().id }));
  return byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id))).map(t => ({ id: t.id, label: trackLabel(t), parts: trackParts(t), cur: t.id === activeTrack, offline: !!piece.src && !streamed.has(t.id), own: ownerOf(t) !== null }));
}
function switchView(noRender?: boolean) {
  commitLyricEdits();
  if (!piece.alt?.score) return;
  prevOn = false;
  const cur = { score: piece.score, anchors: piece.anchors };
  piece.score = piece.alt.score; piece.anchors = (piece.alt.anchors || []).sort((a, b) => a.t - b.t); piece.alt = cur;
  rerec = null; undoStack = []; takeActive = false; loopA = loopB = null; curIdx = -2; compIdx = -2; selPoint = null; pointsUndo = []; pointsRedo = []; vCache = null;
  savePiece();
  if (noRender) return;
  setMode(mode); updateLoopBtn();
  (async () => { await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode, true); renderTracks(); main.scrollTop = 0; letFollow(); tick(); highlight(true); restoreVState(); navSoon(); })();
}
// The title sheet (verses, follow the music). With full = true it is Display options
// in the player bar, also for when the header is hidden (phone in landscape): it also has the views and the way out.
function sourceSheet(full = false) { showSheet(full ? tx('Display options') : tx('Playback'), UI.Playback, { full }); }
const trackSheet = () => showSheet(videoOnly() ? tx('Video') : tx('Track'), UI.TrackList, { always: true });
const HEADPHONES = '<path d="M4 17v-4a8 8 0 0 1 16 0v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3" y="14" width="4.5" height="7" rx="1.8" fill="currentColor"/><rect x="16.5" y="14" width="4.5" height="7" rx="1.8" fill="currentColor"/>';
const NO_AUDIO = HEADPHONES + '<path d="M4 3l17 18" stroke="var(--surface)" stroke-width="5"/><path d="M4 3l17 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
// The player bar's track button: one tap to the list of tracks. The short name (S, S+A, All) is for View only's row on a phone.
function renderTrackBtn() {
  const tb = $('#trackBtn'); if (!tb || !piece) return;
  const all = sources(), cur = all.find(x => x.cur), pc = cur?.parts || [];
  const name = cur ? (pc.length && pc[0] !== 'P' ? pc.map(c => c === 'F' ? tx('All') : partShort(c)).join('+').slice(0, 5) : cur.label.slice(0, 4)) : '♪';
  tb.hidden = videoOnly() || all.length < 2;
  tb.replaceChildren(h('span', { class: 'tb-long' }, '♪ ' + (cur?.label || name)), h('span', { class: 'tb-short' }, name));
  tb.setAttribute('aria-label', tx('Track: {track}. Change', { track: cur?.label || '' }));
}
function renderTracks() {
  renderTrackBtn();
  const btn = $('#ttlBtn'), sub = $('#pPart');
  btn.disabled = false;
  btn.setAttribute('aria-label', tx('{title}. Info, tracks and verses', { title: piece.title || tx('Untitled') }));
  // Neither the track nor the verse is shown here (Dan): both are in the player bar.
  sub.textContent = piece.part || '';
  sub.hidden = !sub.textContent;
}
/* ---------- Player bar skin: Comfortable (default, key 'large') or Compact ---------- */
// Both skins share the same buttons/select (same ids, same handlers); switching moves the real
// nodes between the compact row (#progCompact) and the large one (#progLarge), so no state or
// listener is duplicated. Large: speed left of the position bar, time stays right of it; track
// picker left of the transport row, transport centred, loop at the right end (Edit: record right of Play); bigger section buttons.
function setBarSkin(skin: string) { ls.set('barSkin', skin); applyBarSkin(); }
function applyBarSkin() {
  const large = ls.get('barSkin') === 'large';
  $('#dock')?.classList.toggle('skin-large', large);
  const pc = $('#progCompact'), pl = $('#progLarge'); if (!pc || !pl) return;
  pc.hidden = large; pl.hidden = !large;
  if (large) {
    $('#seekRowL').append($('#speedSel'), $('#navMarks'), $('#seek'), $('#timesBox'), $('#undoIco'), $('#skinBtn'), $('#learnBtn'));
    $('#trackGrpL').append($('#trackBtn'));
    $('#transportL').append($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#recBtn'), $('#ffBtn'), $('#fwdBtn'));
    $('#loopGrpL').append($('#loopBtn'));
  } else {
    const sr = pc.querySelector('.seekrow'), cr = pc.querySelector('.ctlrow');
    sr.prepend($('#navMarks'), $('#seek')); sr.append($('#timesBox'), $('#skinBtn'), $('#learnBtn'));
    cr.prepend($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#recBtn'), $('#ffBtn'), $('#fwdBtn'), cr.querySelector('.ctlgap'));
    cr.append($('#trackBtn'), $('#speedSel'), $('#undoIco'), $('#loopBtn'));
  }
  placeRecRow(true);
  if (viewOn()) { $('#vAudio').after($('#trackBtn')); $('#viewRow').append($('#skinBtn'), $('#learnBtn')); }   // View only has its own row; the track (whose part lights up) and the options go along
  navMarks(); navSoon();   // the section buttons have another size and another bar to line up with
}
// Compact, while recording (Dan 2026-12-28): Next and Undo stand on the line of the playback buttons, so there is no third
// line. Speed, track, “For” and Stop go beside the position bar to make room. The real buttons move, as with the two skins.
let recInline = false;
function placeRecRow(force?: boolean) {
  const on = recording() && canRec() && ls.get('barSkin') !== 'large';
  $('#syncRow').hidden = on || !recording() || !canRec();
  if (on === recInline && !force) return;
  recInline = on; $('#dock').classList.toggle('recinline', on);
  const row = $('#syncRow');
  if (on) {
    $('#seek').before($('#speedSel')); $('#timesBox').before($('#trackBtn'), $('#forBtn'), $('#rerecStop'));
    $('#progCompact .ctlrow').append($('#nextBtn'), $('#undoBtn'));
  } else {
    row.append($('#undoBtn'), $('#forBtn'), $('#nextBtn'), $('#rerecStop'));
    if (ls.get('barSkin') !== 'large') $('#undoIco').before($('#trackBtn'), $('#speedSel'));
  }
  if (!force) { navMarks(); navSoon(); }
}
function skinPreview(large: boolean) {
  const g = (x: number, y: number, w: number, h2: number, r: number, op?: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h2}" rx="${r}" fill="currentColor"${op ? ` opacity="${op}"` : ''}/>`;
  const circ = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor"/>`;
  const body = large
    ? g(2, 8, 7, 5, 2) + g(13, 8.5, 36, 4, 2, .3) + g(53, 8, 9, 5, 2, .5) + g(1, 30, 7, 5, 2, .5) + circ(16, 32.5, 4.5) + circ(32, 32.5, 9) + circ(48, 32.5, 4.5) + g(56, 30, 7, 5, 2, .5)
    : g(4, 6, 56, 4, 2, .3) + g(4, 20, 6, 6, 2) + g(13, 20, 6, 6, 2) + circ(26, 23, 6) + g(33, 20, 6, 6, 2) + g(42, 20, 6, 6, 2) + g(50, 21, 10, 4, 2, .5);
  return `<svg width="64" height="52" viewBox="0 0 64 52" aria-hidden="true">${body}</svg>`;
}
async function loadTrack(id: string) {
  navSoon();
  const view = viewOn(), vt = view && piece.tracks.find(x => x.id === id); if (view && !vt) return false;
  const m = view ? null : await idb.get('media', id), url = view || m ? null : remoteUrl(id); if (!view && !m && !url) return false;
  let blob = view ? silentWav(viewLen(vt)) : m?.blob;
  if (!view && !m && piece.src?.k) { toast(tx('Loading this part…'), 2500); blob = await sealedBlob(id); if (!blob) return false; }
  const pos = audio.currentTime || 0, wasPlaying = !audio.paused;
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = blob ? URL.createObjectURL(blob) : null; activeTrack = id; piece.activeTrack = id;
  // Different timing on the new track: start from the same line, not the same second.
  let posMs = pos * 1000; const fromA = piece.anchors[findIdx(posMs)];
  const swapped = useTiming(id);
  if (swapped) { const to = fromA && piece.anchors.find(a => timingKey(a) === timingKey(fromA)); posMs = to ? Math.max(0, to.t + posMs - fromA.t) : posMs; }
  viewSrc = view; if (view) audio.setSegments(null);
  const load = (u: string) => { audio.src = u; return new Promise<void>(r => { const done = () => { audio.removeEventListener('loadedmetadata', done); audio.removeEventListener('error', done); r(); }; audio.addEventListener('loadedmetadata', done); audio.addEventListener('error', done); }); };
  await load(audioURL || url);
  // Safari sometimes fails to open a file that is on the device; a second try works. Not at once: the player is still closing the
  // failed try then, and in the iPhone tests (Safari's engine on Linux) the whole page froze.
  if (blob && audio.error) await new Promise(r => setTimeout(r, 300));
  if (blob && audio.error && activeTrack === id) { URL.revokeObjectURL(audioURL!); audioURL = URL.createObjectURL(blob); await load(audioURL); }
  if (url && !blob && audio.error && await movedOnline() && activeTrack === id) await load(remoteUrl(id));
  if (!blob && audio.error) toast(navigator.onLine === false ? tx('You’re offline and this part isn’t saved on this device. Turn on “Available offline” for it next time.') : tx('Could not load this part from the server.'), 5000);
  applySpeed();
  const t = piece.tracks.find(x => x.id === id);
  // Safari can report a length of 0 for a moment while a file loads: that must not replace the saved length.
  if (!view && t && audio.fileDuration > 0 && isFinite(audio.fileDuration) && Math.round(audio.fileDuration * 1000) !== t.durationMs) { t.durationMs = Math.round(audio.fileDuration * 1000); savePiece(); }
  if (!view) await prepExtras(t);
  applySegs();
  if (posMs) try { audio.currentTime = posMs / 1000; } catch {}
  if (!view && t && isFinite(audio.fileDuration)) {
    const d = trackLen(t) || Math.round(audio.fileDuration * 1000);   // with its silence and repeats
    const ref = piece.tracks.find(x => x.id === piece.mapTrack), refMs = trackLen(ref) || ref?.durationMs;
    if (ref && ref.id !== id && ownerOf(t) === null && ownerOf(ref) === null && refMs && Math.abs(refMs - d) > 1000 && piece.anchors.length) toast((d > refMs ? tx('This track is {time} longer than the one the timings were made with, so they may drift.', { time: fmt(Math.abs(refMs - d)) }) : tx('This track is {time} shorter than the one the timings were made with, so they may drift.', { time: fmt(Math.abs(refMs - d)) })), 5000);
  }
  if (wasPlaying && !view) audio.play().catch(() => {});
  renderTracks(); updateTimes(); applyPartDim(); if (splitOn()) applyPartDim(compEl); renderDots(); lastAlso = null; curIdx = -2; compIdx = -2; tick();
  if (swapped) { refreshGutter(); highlight(true); navSoon(); if (tpOpen) renderTPanel(); if (mode !== 'practice') toast(timingState(t)); }
  renderTrackRow();
  if (pracLook() && (model?.secTracks?.some(Boolean) || (splitOn() && compModel?.secTracks?.some(Boolean)))) { if (piece.score?.kind === 'lyrics') renderLyrics(); if (compModel) renderComp(); navSoon(); }
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: piece.title, artist: [piece.part, stripExt(t?.name!)].filter(Boolean).join(' · ') }); } catch {}
  return true;
}
function applySpeed() { const r = speed / 100; audio.defaultPlaybackRate = r; audio.playbackRate = r; try { audio.preservesPitch = true; audio.webkitPreservesPitch = true; } catch {} }
function stopAudio() { audio.pause(); takeActive = false; }
function togglePlay() {
  if (viewOn()) return;
  if (!audio.src || !activeTrack) { toast(piece?.tracks.length ? tx('Add the missing audio file first.') : tx('Add a practice track first.')); return; }
  if (activeTrack === SILENT && mode === 'practice' && !piece.anchors.length) { toast(tx('No timings yet: use Next line, or time the text with the clock in Edit.')); return; }
  // The file could not be opened, or a streamed one was renamed online while the song was open: load it again, then play.
  if (audio.paused && audio.error && !viewSrc) { const pos = audio.currentTime || 0; loadTrack(activeTrack).then(ok => { if (!ok || audio.error) { if (audioURL) toast(tx('Could not play: {message}', { message: audio.error?.message || '' })); return; } if (pos) audio.currentTime = pos; audio.play().catch(() => {}); }); return; }
  if (audio.paused) recRewind();
  if (audio.paused) audio.play().catch((e: any) => toast(tx('Could not play: {message}', { message: e.message }))); else audio.pause();
}
// The screen stays on while the music plays. Browsers end this whenever the page is hidden, so it is asked for again on return (30-start).
let wakeLock: WakeLockSentinel | null = null;
function playAwake() {
  if (audio.paused || (wakeLock && !wakeLock.released)) return;
  try { navigator.wakeLock?.request('screen').then(w => { if (audio.paused || (wakeLock && !wakeLock.released)) w.release(); else wakeLock = w; }).catch(() => {}); } catch {}
}
// Play after a pause (Dan 2026-12-19): bring the current point/line (the one before the start time) back into view,
// even if the view was scrolled away while paused.
function resumeFollow() {
  if (!piece || !['practice', 'sync'].includes(mode)) return;
  lastUserScroll = 0; compUserScroll = 0;
  const t = nowMs(); highlight(true); compTick(t, true);
}
audio.addEventListener('play', () => { recRewind(); if (pv.el && !pv.el.paused) pv.el.pause(); if (manSeg >= 0) manSeg = -1; manPt = -1; resumeFollow(); setPlayIcons(); loopTick(); playAwake(); });
// A track without any timing plays, but nothing follows it: say so when it starts (Dan 2026-12-29), once per track until the song is
// opened again. The automatic 0:00 of the first line doesn't count.
let saidFor: { p: Piece; ids: Set<string | null> } | null = null;
function sayUntimed() {
  if (!piece?.score || mode !== 'practice' || noAudio() || viewOn() || videoOnly()) return;
  if (piece.bars?.length || [...piece.anchors, ...(piece.alt?.anchors || [])].some(a => !a.auto && !a.via)) return;
  if (saidFor?.p !== piece) saidFor = { p: piece, ids: new Set() };
  if (saidFor.ids.has(activeTrack)) return;
  saidFor.ids.add(activeTrack); toast(tx('This track has no timings, so the score and the lyrics don’t follow along.'), 5000);
}
audio.addEventListener('play', sayUntimed);
audio.addEventListener('pause', () => { setPlayIcons(); takeActive = false; cancelAnimationFrame(raf); recStop = recBars() ? nowMs() : null; tick(); try { wakeLock?.release(); } catch {} wakeLock = null; });
audio.addEventListener('ended', () => {
  setPlayIcons();
  const vc = piece && mode === 'practice' && (piece.myRow ?? piece.verseRow) ? verses() : null;
  if (vc && vc.vi.count > 1) { const sel = chosenVerses(vc.vi.count), nx = sel.find(v => v > (piece.verse || 0)); setVerse(nx ?? sel[0]); audio.currentTime = 0; if (nx != null) { audio.play().catch(() => {}); toast(tx('Verse {verse}', { verse: nx + 1 })); } else toast(tx('All verses done.')); }
});
audio.addEventListener('seeking', () => { takeActive = false; });
audio.addEventListener('seeked', () => tick());
audio.addEventListener('timeupdate', () => { if (audio.paused) tick(); });
audio.addEventListener('durationchange', () => { updateTimes(); navSoon(); });
function setPlayIcons() { const p = !audio.paused; for (const b of [$('#playBtn'), $('#lnPlay')]) { b.innerHTML = p ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', p ? tx('Pause') : tx('Play')); } }
function loopTick() { cancelAnimationFrame(raf); const f = () => { tick(); if (!audio.paused) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); }
try {
  navigator.mediaSession.setActionHandler('play', () => { if (!viewOn()) audio.play(); });
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('seekbackward', () => skip(-5));
  navigator.mediaSession.setActionHandler('seekforward', () => skip(5));
} catch {}

function nowMs() { return (audio.currentTime || 0) * 1000; }
// Practice with a voice part picked: the line another part is singing right now gets a soft highlight,
// so the singer can follow along while waiting for their turn.
let othIdx = -1;
function othIdxAt(t: number) {
  if (!pracLook() || !isLyrics() || !model || !textPart()) return -1;
  const [a, cur] = textNow(t); let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r > cur && !forPart(a[r], textPart(), model) ? r : -1;
}
// Practice with a voice part, score points (Dan 2026-12-20): while other parts sing and the singer waits, the
// score marker follows the other parts' points (a fainter marker on their staff) instead of standing still.
// The latest point at time t of any part, when it comes after the singer's own current point; else -1.
// (Dan 2026-12-20: the 2 s rule below; try it out.)
function othPtAt(a: any[], i: number, t: number) {
  if (mode !== 'practice' || !curPart()) return -1;
  let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  // Only points sung while the singer really waits: at least 2 s (of the track) after the singer's current point and
  // before the singer's next one. Parts singing together with different words then keep the singer's own points,
  // so the marker never flicks between nearly simultaneous points.
  const k = nextFor(a, i, null), from = i >= 0 ? a[i].t + OTH_GAP : -Infinity, to = k < a.length ? a[k].t - OTH_GAP : Infinity;
  while (r > i && (a[r].page == null || a[r].t < from || a[r].t > to)) r--;
  return r > i ? r : -1;
}
const OTH_GAP = 2000;
// Where the marker of another part's point sits: on a staff of that part, else the staff nearest the point.
function othBand(q: any, sc: Score | null | undefined) {
  const p = anchorParts(q, null) || '';
  return (p && staffBand(q, p, sc)) || { lines: null };
}
let othPt = -1, compOth = -1, grpOth: any[] = [];   // grpOth: lines of other voices in the group being sung ("[+]")
const softRow = (el: HTMLElement) => (el?.closest<HTMLElement>('.line') || el)?.querySelectorAll<HTMLElement>('.seg').forEach(e => e.classList.add('othcur'));   // a whole line, as lightRow does
function markOther() {
  scoreEl.querySelectorAll('.seg.othcur').forEach((e: any) => e.classList.remove('othcur'));
  if (!model) return;
  grpOth.forEach(k => softRow(segEls[k]));
  if (othIdx < 0) return;
  const vc = verses();
  const cs = routeSegs(textNow(nowMs())[0], model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null)[othIdx];
  if (cs >= 0) { for (const k of [cs, ...(model.mates.get(cs) || [])]) segEls[k]?.classList.add('othcur'); if (lastCs < 0 && segEls[cs]) follow(segEls[cs]); }   // nothing of the singer's own is current: follow the other part
}
function findIdx(t: number, a = piece.anchors) {
  let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  const md = isLyrics() ? model : null, p = partIn(md!), bad = mode === 'sync' && md ? badTimes() : null;
  while (r >= 0 && (!forPart(a[r], p, md!) || bad?.has(a[r]))) r--;
  return r;
}
