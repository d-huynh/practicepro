/* ---------- Tracks and audio ---------- */
function initialTrack() {
  const avail = byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id)));
  return avail.find(t => t.id === piece.userTrack) || pickMine(avail, trackParts) || avail[0];
}
function sources() {
  if (videoOnly()) return byVoice(getVideos(piece), v => nameParts(v!.name!)).map(v => ({ id: v.id, label: v.name, parts: nameParts(v.name), cur: v.id === curVideo().id }));
  return byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id))).map(t => ({ id: t.id, label: trackLabel(t), parts: trackParts(t), cur: t.id === activeTrack, offline: !!piece.src && !streamed.has(t.id), own: ownerOf(t) !== null }));
}
function switchView(noRender?: boolean | undefined) {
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
// The title sheet (track, verse, offline). With full = true it is the playback sheet of the player bar's
// voice button, used when the header is hidden (phone in landscape): it also has the views and the way out.
function sourceSheet(full: string | boolean) {
  const only = full === 'track'; full = full === true;
  const { list, trackC, verseCtl, followC, tapC, navC } = playbackParts();
  if (only) return openSheet(videoOnly() ? tx('Video') : tx('Track'), list);
  const [showC, exitRow] = full ? fullExtras() : [null, null];
  // Order: track, verses, then the view (Show + follow the music), then the rest.
  openSheet(full ? tx('Viewing options') : tx('Playback'), ...trackC, verseCtl, showC, followC, full && !viewOn() ? skinCtl() : null, viewOn() ? null : tapC, navC, exitRow);
}
// Track list, verses, follow mode and offline: shared by the playback sheet and the piece's Info sheet.
function playbackParts(inInfo?: boolean | undefined) {
  const src: any = sources(), vc = verses(), vn = vc ? vc.vi.count : 1, onl = hasOnline();
  const list = h('div', { class: 'alist', role: 'group', 'aria-label': videoOnly() ? tx('Video') : tx('Track') });
  for (const s of src) {
    const note = s.own && mode !== 'practice' ? timingState(piece.tracks.find(x => x.id === s.id), true) : '';
    list.append(h('div', { class: 'opt trk' + (s.cur ? ' sel' : '') }, h('button', { class: 'trkpick', type: 'button', 'aria-pressed': s.cur ? 'true' : 'false', onclick: async () => {
      closeSheet();
      if (videoOnly()) { piece.activeVideo = s.id; savePiece(); renderTracks(); setYtLink(ytMs, ytLabel); }
      else { piece.userTrack = s.id; savePiece(); await loadTrack(s.id); }
    } }, h('span', { class: 'check', 'aria-hidden': 'true' }), h('b', { text: s.label }), note ? h('span', { class: 'muted' }, note) : null),
    onl && !videoOnly() && piece.src.files[s.id] ? offlineMark(s) : null));
  }
  let verseCtl = null;
  if (vn > 1) {
    verseCtl = versesCtl(vn, tx('Verses'), true);
  }
  const followC = piece.score ? followCtl(true) : null;
  const navC = mode === 'practice' ? navSettings() : null;
  const tapC = audio.src && !videoOnly() ? tapCtl() : null;
  const trackC = src.length > 1 || (onl && src.length) ? [list] : [];   // no title (Dan): the names say what it is
  return { list, trackC, verseCtl, followC, tapC, navC };
}
// Right end of a track's row, for songs from a playlist: "Offline" when the track is on this device (a tap opens the
// sheet where it can be removed again), else a button that downloads it.
const ICON_DL = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_OK = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function offlineMark(s: any) {
  const p = piece, b = h('button', { type: 'button', class: 'trkoff' });
  const paint = (saved: boolean | undefined) => {
    b.classList.toggle('saved', saved); b.disabled = false; b.innerHTML = saved ? ICON_OK : ICON_DL; if (saved) b.append(tx('Offline'));
    b.title = saved ? tx('Saved on this device') : tx('Download'); b.setAttribute('aria-label', saved ? tx('{track}: saved on this device. Change', { track: s.label }) : tx('Download {track} to this device', { track: s.label }));
    b.onclick = saved ? () => window.PPX.offlineSheet(p.id) : async () => {
      b.disabled = true; b.textContent = tx('Saving…');
      let ok = false;
      try { await window.PPX.saveAudio(p.id, new Set([s.id])); ok = true; } catch (e: any) { toast(tx('Could not save: {message}', { message: e.message }), 5000); }
      if (piece === p) await checkMissing();
      paint(ok);
    };
  };
  paint(s.offline); return b;
}
// Show: the four layouts (when the piece has a score and text), the video, and View only.
const HEADPHONES = '<path d="M4 17v-4a8 8 0 0 1 16 0v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3" y="14" width="4.5" height="7" rx="1.8" fill="currentColor"/><rect x="16.5" y="14" width="4.5" height="7" rx="1.8" fill="currentColor"/>';
const NO_AUDIO = HEADPHONES + '<path d="M4 3l17 18" stroke="var(--surface)" stroke-width="5"/><path d="M4 3l17 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
function showCtl() {
  const box = h('div', { class: 'showopts', role: 'group', 'aria-label': tx('Show') });
  const add = (label: string, svg: string, on: boolean, fn: any, cls = '') => {
    const b = h('button', { type: 'button', class: 'laybtn' + cls, 'aria-pressed': on ? 'true' : 'false', onclick: async () => { await fn(); paint(); } });
    b.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`; b.append(h('span', null, label)); box.append(b);
  };
  const paint = () => {
    if (!piece) return; box.textContent = '';
    const cur = piece.noViews ? '' : splitOn() ? (splitRow() ? 'row' : 'col') : piece.score?.kind === 'lyrics' ? 'lyrics' : 'score';
    if (piece.alt?.score) for (const [k, label, svg] of LAYOUTS) add(label, svg, k === cur, () => k === cur ? null : applyLayout(k));
    if (!videoOnly() && getVideos(piece).length) add(tx('Video'), '<rect x="2" y="5" width="20" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9v6l5-3z" fill="currentColor"/>', videoShown(), () => toggleView({ video: true }));
    if (mode === 'practice' && piece.score && !videoOnly()) add(tx('View only'), NO_AUDIO, viewOn(), () => { closeSheet(); return setViewOnly(!viewOn()); }, ' vonly');
  };
  paint();
  return box.children.length ? h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Show')), box) : null;
}
function fullExtras() {
  const show = showCtl();
  return [show, h('div', { class: 'row' },
    h('button', { class: 'btn', style: 'flex:1', onclick: () => { closeSheet(); goLibrary(); } }, tx('‹ Library')),
    h('button', { class: 'btn', style: 'flex:1', onclick: () => editToolsSheet() }, tx('Info')),
    mode === 'practice' ? h('button', { class: 'btn', style: 'flex:1', onclick: () => { closeSheet(); $('#editBtn').click(); } }, tx('Edit')) : null)];
}
// Short label for the player bar's voice button: the part letter (S, A, T, B) or the start of the track name, plus the verse.
function renderVoiceBtn() {
  const b = $('#voiceBtn'); if (!b || !piece) return;
  const cur = sources().find(x => x.cur), vc = verses(), vn = vc ? vc.vi.count : 1;
  const pc = cur?.parts || [];
  const name = cur ? (pc.length && pc[0] !== 'P' ? pc.map(c => c === 'F' ? tx('All') : partShort(c)).join('+').slice(0, 5) : cur.label.slice(0, 4)) : '♪';
  const tb = $('#trackBtn'), many = !videoOnly() && sources().length > 1;
  if (tb) {   // track button: one tap to the list of tracks
    tb.hidden = !many; tb.textContent = '♪ ' + (cur?.label || name);
    tb.setAttribute('aria-label', tx('Track: {track}. Change', { track: cur?.label || '' }));
  }
  // With the track button showing, the playback button shows the verse, or a settings icon.
  b.textContent = many ? (vn > 1 ? 'V' + ((piece.verse || 0) % vn + 1) : '☰') : name + (vn > 1 ? ' · V' + ((piece.verse || 0) % vn + 1) : '');
  b.setAttribute('aria-label', tx('Playback: {what}', { what: [cur?.label, vn > 1 ? tx('verse {verse}', { verse: (piece.verse || 0) % vn + 1 }) : ''].filter(Boolean).join(', ') }));
}
function renderTracks() {
  renderVoiceBtn();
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
function setBarSkin(skin: any) { ls.set('barSkin', skin); applyBarSkin(); }
function applyBarSkin() {
  const large = ls.get('barSkin') === 'large';
  $('#dock')?.classList.toggle('skin-large', large);
  const pc = $('#progCompact'), pl = $('#progLarge'); if (!pc || !pl) return;
  pc.hidden = large; pl.hidden = !large;
  if (large) {
    $('#seekRowL').append($('#speedSel'), $('#navMarks'), $('#seek'), $('#timesBox'), $('#undoIco'), $('#skinBtn'));
    $('#trackGrpL').append($('#trackBtn'), $('#voiceBtn'));
    $('#transportL').append($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#recBtn'), $('#ffBtn'), $('#fwdBtn'));
    $('#loopGrpL').append($('#loopBtn'));
  } else {
    const sr = pc.querySelector('.seekrow'), cr = pc.querySelector('.ctlrow');
    sr.prepend($('#navMarks'), $('#seek')); sr.append($('#timesBox'), $('#skinBtn'));
    cr.prepend($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#recBtn'), $('#ffBtn'), $('#fwdBtn'), cr.querySelector('.ctlgap'));
    cr.append($('#trackBtn'), $('#voiceBtn'), $('#speedSel'), $('#undoIco'), $('#loopBtn'));
  }
  if (viewOn()) $('#viewRow').append($('#skinBtn'));   // View only has its own row; the options button goes along
  navMarks(); navSoon();   // the section buttons have another size and another bar to line up with
}
function skinPreview(large: boolean) {
  const g = (x: number, y: number, w: number, h2: number, r: any, op?: number | undefined) => `<rect x="${x}" y="${y}" width="${w}" height="${h2}" rx="${r}" fill="currentColor"${op ? ` opacity="${op}"` : ''}/>`;
  const circ = (cx: number, cy: number, r: any) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor"/>`;
  const body = large
    ? g(2, 8, 7, 5, 2) + g(13, 8.5, 36, 4, 2, .3) + g(53, 8, 9, 5, 2, .5) + g(1, 30, 7, 5, 2, .5) + circ(16, 32.5, 4.5) + circ(32, 32.5, 9) + circ(48, 32.5, 4.5) + g(56, 30, 7, 5, 2, .5)
    : g(4, 6, 56, 4, 2, .3) + g(4, 20, 6, 6, 2) + g(13, 20, 6, 6, 2) + circ(26, 23, 6) + g(33, 20, 6, 6, 2) + g(42, 20, 6, 6, 2) + g(50, 21, 10, 4, 2, .5);
  return `<svg width="64" height="52" viewBox="0 0 64 52" aria-hidden="true">${body}</svg>`;
}
function skinCtl() {
  const cur = ls.get('barSkin');
  const seg = h('div', { class: 'segctl wrap skinpick', role: 'radiogroup', 'aria-label': tx('Playback control') });
  for (const [k, l] of [['large', tx('Comfortable')], ['compact', tx('Compact')]]) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', 'aria-label': l, title: l });
    b.innerHTML = skinPreview(k === 'large');
    b.onclick = e => { setBarSkin(k); [...seg.children].forEach(x => x.setAttribute('aria-selected', x === e.currentTarget ? 'true' : 'false')); };
    seg.append(b);
  }
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Playback control')), seg,
    h('span', { class: 'muted small' }, tx('Comfortable: bigger buttons, speed by the position bar.')));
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
    const d = Math.round(audio.fileDuration * 1000);
    const ref = piece.tracks.find(x => x.id === piece.mapTrack);
    if (ref && ref.id !== id && ownerOf(t) === null && ownerOf(ref) === null && ref.durationMs && Math.abs(ref.durationMs - d) > 1000 && piece.anchors.length) toast((d > ref.durationMs ? tx('This track is {time} longer than the one the timings were made with, so they may drift.', { time: fmt(Math.abs(ref.durationMs - d)) }) : tx('This track is {time} shorter than the one the timings were made with, so they may drift.', { time: fmt(Math.abs(ref.durationMs - d)) })), 5000);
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
  // A streamed file that was renamed online while the song was open: load it under its new name, then play.
  if (audio.paused && audio.error && !viewSrc && remoteUrl(activeTrack)) { const pos = audio.currentTime || 0; loadTrack(activeTrack).then(ok => { if (!ok || audio.error) return; if (pos) audio.currentTime = pos; audio.play().catch(() => {}); }); return; }
  if (audio.paused) audio.play().catch((e: any) => toast(tx('Could not play: {message}', { message: e.message }))); else audio.pause();
}
let wakeLock: WakeLockSentinel | null = null;
// Play after a pause (Dan 2026-12-19): bring the current point/line (the one before the start time) back into view,
// even if the view was scrolled away while paused.
function resumeFollow() {
  if (!piece || !['practice', 'sync'].includes(mode)) return;
  lastUserScroll = 0; compUserScroll = 0;
  const t = nowMs(); highlight(true); compTick(t, true);
}
audio.addEventListener('play', () => { if (pv.el && !pv.el.paused) pv.el.pause(); if (manSeg >= 0) manSeg = -1; manPt = -1; resumeFollow(); setPlayIcons(); loopTick(); try { navigator.wakeLock?.request('screen').then(w => wakeLock = w).catch(() => {}); } catch {} });
audio.addEventListener('pause', () => { setPlayIcons(); takeActive = false; cancelAnimationFrame(raf); tick(); try { wakeLock?.release(); } catch {} wakeLock = null; });
audio.addEventListener('ended', () => {
  setPlayIcons();
  const vc = piece && mode === 'practice' && (piece.myRow ?? piece.verseRow) ? verses() : null;
  if (vc && vc.vi.count > 1) { const sel = chosenVerses(vc.vi.count), nx = sel.find(v => v > (piece.verse || 0)); setVerse(nx ?? sel[0]); audio.currentTime = 0; if (nx != null) { audio.play().catch(() => {}); toast(tx('Verse {verse}', { verse: nx + 1 })); } else toast(tx('All verses done.')); }
});
audio.addEventListener('seeking', () => { takeActive = false; });
audio.addEventListener('seeked', () => tick());
audio.addEventListener('timeupdate', () => { if (audio.paused) tick(); });
audio.addEventListener('durationchange', () => { updateTimes(); navSoon(); });
function setPlayIcons() { const p = !audio.paused; for (const b of [$('#playBtn')]) { b.innerHTML = p ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', p ? tx('Pause') : tx('Play')); } }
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
  const a = piece.anchors; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r > curIdx && !forPart(a[r], textPart(), model) ? r : -1;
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
  const cs = routeSegs(piece.anchors, model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null)[othIdx];
  if (cs >= 0) { for (const k of [cs, ...(model.mates.get(cs) || [])]) segEls[k]?.classList.add('othcur'); if (lastCs < 0 && segEls[cs]) follow(segEls[cs]); }   // nothing of the singer's own is current: follow the other part
}
function findIdx(t: number) {
  const a = piece.anchors; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  const md = isLyrics() ? model : null, p = partIn(md!), bad = mode === 'sync' && md ? badTimes() : null;
  while (r >= 0 && (!forPart(a[r], p, md!) || bad?.has(a[r]))) r--;
  return r;
}
