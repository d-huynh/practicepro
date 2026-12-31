/* ---------- The song as it was before linked lines and points became one timestamp (2026-12-22) ----------
   The first time this version opens a song with timings, it first keeps the stored record as it is (text, points, links,
   timings; not the audio and score files) next to the media, under "old:<song id>". Info > Edit details can bring it
   back as a separate copy. tl: 1 marks a song that has been through this. It goes when the song is deleted. */
const oldId = (id: string) => 'old:' + id;
async function keepOld(p: Piece) {
  if (p.tl) return;
  try {
    const timed = p.anchors?.length || p.alt?.anchors?.length || p.loose?.length || p.tracks?.some(t => t.times);
    if (timed && !p.demo && !(await idb.get('media', oldId(p.id)))) await idb.put('media', { id: oldId(p.id), name: 'earlier version', type: 'application/json', record: cloneJ(p), added: Date.now() });
    p.tl = 1; await idb.put('pieces', p);
  } catch (e: any) { console.warn(e); toast(tx('Could not keep a copy of the earlier version: {message}', { message: e.message }), 6000); }
}
async function restoreOld(id: string) {
  const m = await idb.get('media', oldId(id)); if (!m?.record) return null;
  const c = cloneJ(m.record); PPF.splitVerses(c); c.id = uid(); c.title = tx('{title} (before 22 Dec 2026)', { title: c.title || tx('Untitled') }); c.tl = 1;
  delete c.pub; delete c.sync; delete c.demo; delete c.fresh; c.created = c.updated = Date.now();
  await idb.put('pieces', c); return c;
}

/* ---------- Opening a piece ---------- */
// Times given to a section's copied lines while it still counted as a repeat (see ownRows): kept as unlinked times,
// unless a point has that time already.
function freeUnused(p: Piece) {
  const { lv, sv } = viewsOf(p); if (!lv) return false;
  const { unused } = lyricModel(lv.score), an = viewAnchors(p, lv), old = an.filter(a => unused.has(a.line!)); if (!old.length && !lv.score.links?.some(l => unused.has(l.line))) return false;
  const has = new Set([...(sv ? viewAnchors(p, sv) : []), ...(p.loose || [])].map(a => a.t));
  setViewAnchors(p, lv, an.filter(a => !unused.has(a.line!)));
  for (const a of old) if (!has.has(a.t)) { has.add(a.t); (p.loose = p.loose || []).push({ t: a.t }); }
  p.loose?.sort((a, b) => a.t - b.t);
  if (lv.score.links) lv.score.links = lv.score.links.filter(l => !unused.has(l.line));
  return true;
}
async function openPiece(id: string) {
  const p = await idb.get('pieces', id); if (!p) return toast(tx('That piece is gone.'));
  await keepOld(p);
  if (viewPos.piece !== p.id) viewPos = { piece: '', top: 0 };
  stopAudio(); if (activeTrack === SILENT) activeTrack = null;   // the clock starts again at 0
  piece = p; piece.anchors = (piece.anchors || []).sort((a, b) => a.t - b.t);
  if (piece.video) { piece.videos = getVideos(piece); delete piece.video; }
  if (autoTidy(() => PPF.splitVerses(piece) | (migrateSegs(piece) as any) | (migrateStaves(piece) as any) | (freeUnused(piece) as any))) idb.put('pieces', piece);
  rerec = null; editFor = recFor = ''; undoStack = []; takeActive = false; loopA = loopB = null; curIdx = -2; zoom = savedZoom(); selPoint = null; pointsUndo = []; pointsRedo = [];
  $('#libView').hidden = true; $('#pieceView').hidden = false;
  if (!history.state?.piece) { if (history.state?.pp === 'sheet') history.replaceState({ pp: 'piece', ppd: navD(), piece: true }, ''); else navPush('piece'); }
  dropLearnEntry();   // left over from before the page was loaded again
  $('#pTitle').textContent = piece.title || tx('Untitled'); noteCue();
  viewBusy = true;   // the track is loaded below, not by setMode
  setMode('practice', true);
  await checkMissing();
  renderTracks();
  applySegs();
  const first = initialTrack();
  manSeg = -1; manPt = -1;
  await clockLoad;   // setMode may just have started the clock of a song without audio (see ensureClock); it stays
  if (first) await loadTrack(first.id); else if (activeTrack !== SILENT) { activeTrack = null; audio.removeAttribute('src'); audio.load(); }
  viewBusy = false;
  autoTidy(() => deriveLinked());
  await renderScore();
  await ensureClock();
  applyVideoMode();
  updateLoopBtn(); updateTimes(); highlight(true);
  main.scrollTop = 0; main.scrollLeft = 0; toTop(main); standHome(main); standHome(compMain);
  restoreVState();
  // Score and lyrics both there: let the singer choose the layout the first time (or use their saved choice).
  if (piece.alt?.score && !piece.layoutChosen) { const d = ls.get('layoutDefault'); if (d) applyLayout(d); else layoutSheet(); }
}
const LAYOUTS = [
  ['row', tx('Side by side'), '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4v16" stroke="currentColor" stroke-width="2"/>'],
  ['col', tx('Top and bottom'), '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18" stroke="currentColor" stroke-width="2"/>'],
  ['score', tx('Score only'), '<rect x="5" y="3" width="14" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 8h8M8 11h8M8 14h8" stroke="currentColor" stroke-width="1.6"/>'],
  ['lyrics', tx('Text only'), '<path d="M5 6h14M5 10h10M5 14h14M5 18h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
];
async function applyLayout(k: string) {
  const lyricsMain = piece.score?.kind === 'lyrics';
  if ((k === 'lyrics') !== lyricsMain && piece.alt?.score) switchView(true);   // score is the main view unless lyrics only
  piece.split = k === 'row' || k === 'col'; piece.noViews = false; piece.layoutChosen = true;
  if (piece.split) ls.set('splitDir', k);
  savePiece(); applySplitDir();
  await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode, true); renderTracks(); toTop(main); letFollow(); tick(); highlight(true);
}
function layoutSheet() { showSheet(tx('How do you want to see it?'), UI.Layout); }
// Zoom and scroll position of the score, remembered per song, separately for portrait and landscape.
const orient = () => innerWidth > innerHeight ? 'land' : 'port';
// A score shown as one long line (25c) or in a row (25e) has a zoom and a place of its own.
const vsKey = () => (lineOn(piece?.score) ? 'line-' : rowKey(rowKind(piece?.score))) + orient();
const savedZoom = (): number => piece.vstate?.[vsKey()]?.z || (!lineOn(piece.score) && !rowKind(piece.score) && piece.zoom) || 1;
let vsT: number | undefined, vsOrient: any = null, vsRestoring = false;
function saveVState() {
  if (!piece || !isPages() || vsRestoring || main.hidden) return;
  const key = vsKey(); clearTimeout(vsT); vsT = setTimeout(() => {
    if (!piece || !isPages() || vsRestoring || vsKey() !== key || rowKind(piece.score) !== rowOf(scoreEl)) return;
    const sw = main.scrollWidth, sh = main.scrollHeight, m = main.getBoundingClientRect(), s = lineIn(main) ? null : rowSpot(main, m.left, m.top);
    piece.vstate = piece.vstate || {};
    piece.vstate[key] = { ...piece.vstate[key], z: zoom, x: sw ? main.scrollLeft / sw : 0, y: sh ? main.scrollTop / sh : 0, ...(s && { s: [+s.pg.dataset.p!, s.fx, s.fy] }) };   // s: the page and the spot of it at the corner of the view, whatever room is around it
    savePiece();
  }, 500);
}
function restoreVState() {
  vsOrient = orient();
  if (!piece || !isPages()) return;
  const line = lineIn(main), v = piece.vstate?.[vsKey()]; if (line) { line.y = savedLineY(main); placeLine(line); }
  if (!v) return;
  vsRestoring = true;
  if (v.z && v.z !== zoom) { zoom = v.z; scoreEl.style.setProperty('--zoom', zoom); updateZoomLbl(); if (pdfDoc) drawPdfPages(++renderToken); }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    // Continuous view follows to the system being sung; up and down it has a place of its own (sizeLine).
    if (!lineOn(piece?.score) || ls.get('follow') === 'off') main.scrollLeft = v.x * main.scrollWidth;
    if (!lineOn(piece?.score)) {
      const on = v.s && scoreEl.querySelector(`.page[data-p="${v.s[0]}"]`) as HTMLElement | null, room = isFree(main) ? main.clientHeight * 0.9 : 0; lastUserScroll = Date.now();
      if (on) putRowSpot(main, { pg: on, fx: v.s[1], fy: v.s[2], x: 0, y: 0 });
      else {   // saved before 2026-12-31, or before there was room above the pages
        main.scrollTop = rowKind(piece.score) || !room ? v.y * main.scrollHeight : v.y * (main.scrollHeight - 2 * room + 6 + innerHeight * 0.4) + room - 6;
        const pg = !('at' in v) && rowTall(main) && rowSpot(main)?.pg; if (pg) showRowPage(main, pg);
      }
      standHome(main);
    }
    setTimeout(() => { vsRestoring = false; }, 300);
  }));
}
main.addEventListener('scroll', saveVState, { passive: true });
let streamed = new Set();
const hasOnline = () => !!(piece?.src?.files && window.PPX?.offlineSheet && piece.tracks.length);
const remoteUrl = (id: string) => { const k = piece?.src?.files?.[id]; return k && window.PPX?.mediaUrl ? window.PPX.mediaUrl(k) : null; };
// A file is gone under the name this device knows: the song's files may have been renamed online. True when they were.
async function movedOnline() {
  const p = piece, src = p?.src?.files && await window.PPX?.refreshSrc?.(p.id);
  if (!src || piece !== p) return false;
  p.src = src; return true;
}
// Parts of a password-protected playlist are encrypted on the server: fetched whole and decrypted, not streamed.
async function sealedBlob(id: string) {
  if (!piece?.src?.k || !remoteUrl(id) || !window.PPX?.streamBlob) return null;
  try { return await window.PPX.streamBlob(piece.src, id).catch(async (e: any) => { if (await movedOnline()) return window.PPX.streamBlob(piece.src, id); throw e; }); }
  catch (e: any) { toast(navigator.onLine === false ? tx('You’re offline and this part isn’t saved on this device. Turn on “Available offline” for it next time.') : tx('Could not load this part from the server.'), 5000); return null; }
}
async function checkMissing() {
  missing = [];
  const ids = [...piece.tracks.map(t => t.id), ...allScoreIds(piece)];
  for (const id of ids) if (!(await idb.get('media', id!))) missing.push(id!);
  // Pieces from a shared playlist: parts that aren't saved on the device stream from the server.
  streamed = new Set([...piece.tracks.map(t => t.id), ...extraIds(piece)].filter(id => missing.includes(id) && remoteUrl(id)));
  missing = missing.filter(id => !streamed.has(id));
  const b = $('#banner'); b.textContent = '';
  const rows = [];
  if (!piece.tracks.length && !getVideos(piece).length) rows.push([tx('No practice track yet. You can still step through the text, or time it with a clock in Edit.'), tx('Add track'), () => pickFile('audio/*,.mp3,.m4a,.wav', (f: File) => addTrackFile(f)), 'notrack']);
  // A singer may keep only their own part: other missing tracks are simply left out of the track list. Ask for audio only when none can play.
  if (!viewOn() && piece.tracks.length && piece.tracks.every(t => missing.includes(t.id))) for (const t of piece.tracks) rows.push([tx('Needs the audio file “{name}”.', { name: t.name }), tx('Add file'), () => pickFile('audio/*,.mp3,.m4a,.wav', (f: File) => fillTrack(t, f))]);
  for (const sc of [piece.score, piece.alt?.score]) {
    if (sc?.kind === 'pdf' && missing.includes(sc.id!)) rows.push([tx('Needs the score “{name}”.', { name: sc.name }), tx('Add file'), () => pickFile('application/pdf,.pdf', (f: File) => fillScore(sc, f))]);
    if (sc?.kind === 'images') sc.items!.forEach((it, i) => { if (missing.includes(it.id)) rows.push([isPdfFile(it) ? tx('Needs the score “{name}”.', { name: it.name }) : tx('Needs page image {page}, “{name}”.', { page: i + 1, name: it.name }), tx('Add file'), () => pickFile('image/*', (f: File) => fillScore(it, f))]); });
  }
  for (const [text, label, fn, cls] of rows) b.append(h('div', { class: 'miss' + (cls ? ' ' + cls : '') }, h('span', { text }), h('button', { class: 'btn', onclick: fn }, label)));
  b.hidden = !rows.length;
}
function pickFile(accept: string, cb: any, multiple?: boolean) {
  const fi = $('#fileIn'); fi.value = ''; fi.accept = accept; fi.multiple = !!multiple;
  fi.onchange = () => { const fs = [...fi.files]; if (fs.length) cb(multiple ? fs : fs[0]); };
  fi.click();
}
// A song that came from someone else: the singer's own copy of a missing file is kept on this device under the name the song
// knows, so the song itself stays as it was. (In a song made here, another file is a change of the song.) own: not the original.
const fromOthers = () => !!piece.sync?.fp && !piece.pub;
async function fillOwn(id: string, got: string) {
  if (got === id) return;
  await idb.put('media', { ...(await idb.get('media', got)), id, own: 1 }); await gcMedia([got]);
}
async function fillTrack(t: Track, f: File) {
  const m = await addMedia(f);
  if (fromOthers()) {
    await fillOwn(t.id, m.id); await checkMissing(); renderTracks(); await loadTrack(t.id);
    return toast(m.id === t.id ? tx('Audio matched.') : tx('This file is not exactly the one the timings were made with. Check that they still line up.'), m.id === t.id ? undefined : 5000);
  }
  if (m.id !== t.id) { toast(tx('This file is not exactly the one the timings were made with. Check that they still line up.'), 5000); renameTrack(t, m.id); }
  else toast(tx('Audio matched.'));
  t.name = m.name; t.type = m.type; savePiece(true);
  await checkMissing(); renderTracks(); await loadTrack(t.id);
}
// A track's id is its audio file's id: a new file means a new id, and everything that points at the track follows.
function renameTrack(t: Track, id: string) {
  const old = t.id; if (old === id) return;
  t.id = id;
  for (const x of piece.tracks) if (x.timingOf === old) x.timingOf = id;
  for (const v of getVideos(piece)) if (v.track === old) v.track = id;
  for (const k of ['mapTrack', 'userTrack', 'activeTrack'] as const) if (piece[k] === old) piece[k] = id;
  if (timingOwner() === old) hideProp(piece, '_tOn', id);
  if (activeTrack === old) activeTrack = id;
}
// Track settings › Audio › Replace audio: another file becomes the track's own audio. Voice parts, name, play order,
// trims, verses, YouTube link and timing stay; a different length gets a note to check the timings (Stretch).
async function replaceTrackAudio(t: any, f: File) {
  const m = await addMedia(f);
  if (m.id === t!.id) return toast(tx('That is the same audio file.'));
  if (piece.tracks.some(x => x.id === m.id)) return toast(tx('That audio is already another track.'));
  const old = t!.id, oldMs = t!.durationMs, d: any = await audioDur(f), wasOn = activeTrack === old;
  renameTrack(t, m.id); t!.name = m.name; t!.type = m.type; if (d) t!.durationMs = d; else delete t!.durationMs;
  // A copy made by Duplicate track takes its voice part and name from the new file, if the file name has one.
  const pc = nameParts(stripExt(m.name!)), base = (t!.label || '').replace(/\s*\([^)]*\)$/, '');
  if (pc.length && t!.label && t!.label !== base && t!.label === tx('{name} (copy)', { name: base })) { t!.parts = storeParts(pc); t!.label = partsName(pc); }
  // Another length: the track gets its own copy of the timing to retime, so the tracks it shared with keep theirs.
  const own = d && oldMs && Math.abs(d - oldMs) > 1500 && piece.tracks.some(x => x !== t && ownerOf(x) === ownerOf(t));
  if (own) { const copy = cloneJ(setsOf(ownerOf(t))); releaseOwner(t!); delete t!.timingOf; t!.times = copy; }
  // Trims past the end of the new file go back to "end of the file".
  if (d && t!.segments) for (const s of t!.segments) if (!s.file && s.to != null && s.to > d) delete s.to;
  vCache = null; opCache = {};
  await savePiece(true); await gcMedia([old]); await checkMissing(); renderTracks();
  if (wasOn) await loadTrack(t!.id);
  toast(d && oldMs && Math.abs(d - oldMs) > 1500 ? tx('Audio replaced. The new file is {time} {dir}, so check the timings (Stretch can fix them).', { time: fmt(Math.abs(d - oldMs)), dir: d > oldMs ? tx('longer') : tx('shorter') }) + (own ? ' ' + tx('This track now has its own copy of the timings; the other tracks keep theirs.') : '') : tx('Audio replaced. Settings and timings are kept.'), 6000);
  editToolsSheet();
}
// Track settings › Duplicate track: a copy of the track right away, with the same audio (stored again under a new
// id, since a track's id is its file's id) and the same voice parts, verses, play order, trims and appended files.
// It shares the original's timing. Replace audio swaps in the other recording later.
async function duplicateTrack(t: Track | null | undefined) {
  let m = await idb.get('media', t!.id), blob = m?.blob;
  if (!blob && piece.src?.k) blob = await sealedBlob(t!.id);
  for (let go = !blob && !!remoteUrl(t!.id); go; go = !blob && await movedOnline()) try { const r = await fetch(remoteUrl(t!.id)); if (r.ok) blob = await r.blob(); } catch {}
  if (!blob) return toast(tx('The audio of this track isn’t on this device. Turn on “Available offline” for it first.'), 5000);
  const id = 'c' + uid().slice(1), type = m?.type || t!.type || blob.type;
  await idb.put('media', { id, name: t!.name, type, size: blob.size, added: Date.now(), blob: blob.type === type ? blob : new Blob([blob], { type }) });
  const c: any = cloneJ({ ...t, times: undefined, timingOf: undefined }); c.id = id;
  const o = ownerOf(t); if (o) c.timingOf = o;
  c.label = tx('{name} (copy)', { name: trackLabel(t!) });
  piece.tracks.splice(piece.tracks.indexOf(t!) + 1, 0, c);
  openTr.delete(t!.id); openTr.add(c.id);
  await savePiece(true); await checkMissing(); renderTracks();
  toast(tx('Made “{trackLabel}”. Replace its audio when you have the other recording.', { trackLabel: trackLabel(c) }), 4000);
  editToolsSheet();
}
async function fillScore(ref: Score | FileRef, f: File) {
  const m = await addMedia(f);
  if (fromOthers()) {
    await fillOwn(ref.id!, m.id); await checkMissing(); await renderScore(); highlight(true);
    return toast(m.id === ref.id ? tx('Score matched.') : tx('This file is different from the one the timings were made with. Points may be in the wrong place.'), m.id === ref.id ? undefined : 5000);
  }
  if (m.id !== ref.id) toast(tx('This file is different from the one the timings were made with. Points may be in the wrong place.'), 5000); else toast(tx('Score matched.'));
  ref.id = m.id; ref.name = m.name; ref.type = m.type; savePiece(true);
  await checkMissing(); await renderScore(); highlight(true);
}
// A track can be several files played one after another (one timeline, one timing).
async function appendAudio(t: Track | null | undefined, f: File) {
  const m = await addMedia(f);
  const d = await audioDur(f); if (!d) return toast(tx('Could not read the length of that audio file.'));
  await appendRef(t, { id: m.id, name: m.name, type: m.type, durationMs: d });
}
async function appendRef(t: Track | null | undefined, ref: any) {
  const l = trackList(t).map(x => ({ ...x }));
  if (ref.id === t!.id) l.push({ from: 0 });
  else {
    if (!(t!.more || []).some((x) => x.id === ref.id)) {
      let d = ref.durationMs;
      if (!d) { const md = await idb.get('media', ref.id); d = md ? await audioDur(md.blob) : 0; }
      (t!.more = t!.more || []).push({ id: ref.id, name: ref.name, type: ref.type, durationMs: d || undefined });
    }
    l.push({ from: 0, file: ref.id });
  }
  t!.segments = l;
  await savePiece(true); await checkMissing();
  if (t!.id === activeTrack) { await prepExtras(t); applySegs(); updateTimes(); navSoon(); }
  openTr.add(t!.id); editToolsSheet(); toast(tx('“{stripExt}” now plays after {trackLabel}’s audio.', { stripExt: stripExt(ref.name), trackLabel: trackLabel(t!) }));
}
async function removeExtra(t: Track | null | undefined, id: string, quiet: boolean) {
  t!.more = (t!.more || []).filter((x) => x.id !== id); if (!t!.more.length) delete t!.more;
  if (t!.segments) { t!.segments = t!.segments.filter((s) => s.file !== id); if (!t!.segments.length || !t!.more && !realSegs(t!.segments)) delete t!.segments; }
  await savePiece(true); await gcMedia([id]); await checkMissing();
  if (t!.id === activeTrack) { await prepExtras(t); applySegs(); updateTimes(); navSoon(); }
  if (!quiet) editToolsSheet();
}
function audioDur(blob: Blob | MediaSource) {
  return new Promise(res => {
    const a = new Audio(), u = URL.createObjectURL(blob); let done = false;
    const fin = (v: number) => { if (done) return; done = true; URL.revokeObjectURL(u); res(v); };
    a.preload = 'metadata'; a.onloadedmetadata = () => fin(isFinite(a.duration) ? Math.round(a.duration * 1000) : 0); a.onerror = () => fin(0); setTimeout(() => fin(0), 5000); a.src = u;
  });
}
async function addTrackFile(f: File, quiet?: boolean) {
  const m = await addMedia(f);
  if (piece.tracks.some(t => t.id === m.id)) { if (!quiet) toast(tx('That track is already here.')); return false; }
  const t: any = { id: m.id, name: m.name, type: m.type }, pc = nameParts(stripExt(f.name));
  // "Tenor pronunciation" keeps its whole name, so it can be told from the other voices' pronunciation tracks.
  if (pc[0] === 'P' && partOf(stripExt(f.name).replace(PRON_RE, ' '))) t.parts = pc;
  else if (pc.length && !piece.tracks.some(x => partsName(trackParts(x)) === partsName(pc))) { t.parts = storeParts(pc); t.label = partsName(pc); }
  // Timing: a recording as long as one already here (within 1.5 s) shares its timing; any other starts with none.
  const d: any = await audioDur(f); if (d) t.durationMs = d;
  if (piece.tracks.length) {
    const twin: any = d && piece.tracks.find(x => x.durationMs && Math.abs(x.durationMs - d) <= 1500);
    if (twin) { const o = ownerOf(twin); if (o) t.timingOf = o; } else t.times = {};
  }
  piece.tracks.push(t); if (!piece.mapTrack) piece.mapTrack = m.id;
  savePiece(true); await checkMissing(); renderTracks();
  if (!quiet) { await loadTrack(m.id); toast(tx('Added “{trackLabel}”. {timingState}', { trackLabel: trackLabel(t), timingState: timingState(t) })); }
  return true;
}
// Sung tracks first: they set the shared timing, and a pronunciation track of another length gets its own.
const pronLast = (fs: any[]) => { const p: any = (f: File) => nameParts(stripExt(f.name)).includes('P'); return [...fs].sort((a, b) => p(a) - p(b)); };
// Add one or more audio files to the open piece, then show the Info sheet again so more can be added.
async function addTrackFiles(fs: any) {
  let n = 0; for (const f of pronLast(fs)) if (await addTrackFile(f, true)) n++;
  if (n && (!activeTrack || activeTrack === SILENT)) await loadTrack(firstTrack(piece).id);
  toast(n ? txn('Added {n} tracks. They use the same timings.', n) : tx('Those tracks are already here.'));
  editToolsSheet();
}

function applyVideoMode() {
  const v = videoOnly();
  $('#ytBar').hidden = !v && !videoShown(); $('#ytBar').classList.toggle('compact', !v);
  if (!v && videoShown()) { ytMs = -1; compTick(nowMs()); }
  $('#dock .prog').hidden = v;
  if (v) { $('#syncRow').hidden = true; setYtLink(0); }
  renderTracks();
  for (const b of $('#modeCtl').children) b.hidden = (b.dataset.mode !== 'points' && v) || (b.dataset.mode === 'breaks' && piece.score?.kind !== 'lyrics') || (b.dataset.mode === 'points' && !isPages());
  if (v && (mode === 'sync' || mode === 'breaks')) setMode(isPages() ? 'points' : 'practice', true);
}

/* ---------- Text without audio ---------- */
// A piece with text and no audio: in practice the singer steps through lines and sections by hand. A silent
// "clock" stands in for the audio, so Edit can still record timings (press play, then Next at each line) and
// practice can then follow those timings on its own.
const SILENT = 'silent';
let manSeg = -1, manPt: any = -1, clockURL: string | null = null, clockLen = 0, clockLoad: Promise<void> | null = null;
const noAudio = () => !!piece && !piece.tracks.length && !videoOnly();
const manualOn = () => (noAudio() || viewOn()) && mode === 'practice' && manSeg >= 0 && audio.paused;
function silentWav(sec: number) {
  const rate = 8000, n = Math.round(sec * rate), b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);
  return new Blob([b], { type: 'audio/wav' });
}
// Long enough to record in Edit; in practice just past the last timing, so the bar shows the song's length.
// One clock loads at a time: Safari's engine can freeze the page when a file is swapped while it still loads (Edit, Done tapped quickly).
async function ensureClock() {
  if (!piece) return;
  if (!noAudio()) { if (activeTrack === SILENT) activeTrack = null; return; }
  const last = piece.anchors.reduce((m, a) => Math.max(m, a.t), 0);
  const sec = mode === 'practice' && last ? Math.ceil(last / 1000) + 10 : Math.max(600, Math.ceil(last / 1000) + 300);
  if (activeTrack === SILENT && clockLen === sec && audio.src) return renderStepRow();
  if (clockLoad) { await clockLoad; return ensureClock(); }
  const pos = activeTrack === SILENT ? audio.currentTime || 0 : 0, old = clockURL;
  clockURL = URL.createObjectURL(silentWav(sec)); clockLen = sec; activeTrack = SILENT;
  audio.src = clockURL;
  clockLoad = new Promise<void>(r => { const done = () => { audio.removeEventListener('loadedmetadata', done); audio.removeEventListener('error', done); clearTimeout(late); r(); }, late = setTimeout(done, 3000); audio.addEventListener('loadedmetadata', done); audio.addEventListener('error', done); });
  await clockLoad; clockLoad = null;
  if (old) URL.revokeObjectURL(old);
  if (activeTrack !== SILENT) return;
  applySpeed();
  if (pos) try { audio.currentTime = Math.min(pos, sec - 1); } catch {}
  updateTimes(); renderStepRow(); navSoon();
}
function renderStepRow() {
  const on = noAudio() && mode === 'practice' && piece.score?.kind === 'lyrics' && !!model?.segs.length;
  $('#stepRow').hidden = !on;
  // No timings yet: the position bar and play button have nothing to do.
  $('#dock .prog').classList.toggle('noclock', on && !piece.anchors.length);
  if (!on) return;
  const cur = curSeg(), nx = model.segs.find(x => x.index > cur && x.index < model.fin && x.with == null && !(x.mark && !segEls[x.index]));
  $('#lineNextLbl').textContent = cur < 0 ? (nx?.text || '') : nx ? nx.text : tx('End of the text');
  $('#lineNext b').textContent = cur < 0 ? tx('Start') : tx('Next line');
}
function curSeg() { return manSeg >= 0 ? manSeg : lastCs; }
function setManual(i: number, t?: number | null | undefined) {
  if (!model) return;
  i = timeSeg(model, Math.max(0, Math.min(i, model.fin - 1)));
  if (!audio.paused) audio.pause();
  manSeg = i; lastUserScroll = 0; if (viewOn()) clearSys();
  if (t != null && (activeTrack === SILENT || viewSrc)) { try { audio.currentTime = t / 1000; } catch {} updateTimes(); }
  highlight(true); renderStepRow();
  const k = navSecs.findIndex((x: any) => x.segs.includes(i)); navCur = k; document.querySelectorAll<HTMLElement>('.navtab, .navmap-b').forEach(b => b.classList.toggle('on', +(b as HTMLElement).dataset.k! === k));
}
function segTime(i: number) { const k = piece.anchors.findIndex(a => segOf(a) === i); return k >= 0 ? piece.anchors[k].t + 5 : null; }
function stepLine(d: number) { const c = curSeg(); let i = c < 0 ? 0 : c + d; const mk = (j: number) => (model.segs[j]?.mark && !segEls[j]) || model.segs[j]?.with != null; while (mk(i)) i += d < 0 ? -1 : 1; if (i < 0 || i >= model.fin) return toast(d > 0 ? tx('That was the last line.') : tx('This is the first line.')); setManual(i, segTime(i)); }
function stepSection(d: number) {
  const c = Math.max(0, curSeg());
  if (!navSecs.length) return d > 0 ? setManual(model.fin - 1, segTime(model.fin - 1)) : setManual(0, segTime(0));
  const starts = navSecs.filter((x: any) => x.segs.length).map((x: any) => Math.min(...x.segs)).sort((a: any, b: any) => a - b);
  const to = d > 0 ? starts.find((s: any) => s > c) : [...starts].reverse().find(s => s < c);
  if (to == null) return d > 0 ? toast(tx('That was the last section.')) : setManual(0, segTime(0));
  setManual(to, segTime(to));
}
$('#lineNext').onclick = () => stepLine(1);
$('#linePrev').onclick = () => stepLine(-1);
$('#secNext').onclick = () => stepSection(1);
$('#secPrev').onclick = () => stepSection(-1);

/* ---------- View only (Dan 2026-12-22) ---------- */
// Practice without the audio: no player, just the pages and text with the section buttons, Previous / Next (point or
// line) and Up / Down (system on the score, screen in a text). Kept on this device for every piece until turned off.
// The position is still a time: a silent file as long as the track stands in for the recording (viewSrc), so the
// marker, both views and the sections work as in practice, and no audio file is needed or loaded.
const viewOn = () => !!piece && mode === 'practice' && ls.get('viewOnly', false) && !videoOnly();
const viewLen = (t: Track | null | undefined) => { const last = [...(piece.anchors || []), ...(piece.alt?.anchors || [])].reduce((m, a) => Math.max(m, a.t), 0); return Math.ceil(Math.max((trackLen(t) || 0), last + 10000) / 1000); };
let viewLock: WakeLockSentinel | null = null, viewLockWant = false;
function viewAwake(on: boolean) {   // nothing plays, so the screen would go dark while singing
  viewLockWant = on;
  if (!on) { try { viewLock?.release(); } catch {} viewLock = null; return; }
  if (viewLock && !viewLock.released) return;
  try { navigator.wakeLock?.request('screen').then(w => { if (viewLockWant) viewLock = w; else w.release(); }).catch(() => {}); } catch {}
}
async function setViewOnly(on: boolean) {
  ls.set('viewOnly', on); audio.pause(); loopA = loopB = null; updateLoopBtn(); clearSys();
  await checkMissing(); await syncViewOnly(); renderStepRow(); highlight(true);
}
// Shows the right row and loads the silent stand-in or the recording, whichever the mode needs now.
let viewBusy = false;
async function syncViewOnly() {
  const on = viewOn(), dock = $('#dock');
  if (dock.classList.contains('viewonly') !== on) { dock.classList.toggle('viewonly', on); $('#viewRow').hidden = !on; applyBarSkin(); }
  viewAwake(on); if (!on) clearSys();
  if (viewBusy) return; viewBusy = true;
  try {
    while (piece && activeTrack && activeTrack !== SILENT && viewSrc !== viewOn()) {
      const p = piece, want = viewOn(), t = p.tracks.find(x => x.id === activeTrack && (want || !missing.includes(x.id))) || initialTrack();
      if (t && await loadTrack(t.id)) continue;
      if (piece !== p) break;
      audio.removeAttribute('src'); audio.load(); activeTrack = null; viewSrc = false; updateTimes(); renderTracks();
    }
    if (piece && !activeTrack && viewOn() && piece.tracks.length) await loadTrack(initialTrack().id);   // the audio was missing; View only doesn't need it
  } finally { viewBusy = false; }
}
// Past the last timing of a verse (one recorded verse, several to sing): on to the next chosen verse, from its start.
function viewVerse(dir: number) {
  const vc = verses(); if (!vc || vc.vi.count < 2) return false;
  const sel = chosenVerses(vc.vi.count), v = (piece.verse || 0) % vc.vi.count, to = dir > 0 ? sel.find(x => x > v) : [...sel].reverse().find(x => x < v);
  if (to == null) return false;
  setVerse(to);
  const an = viewSteps(); if (!an.length) return true;
  seekTo(an[dir > 0 ? 0 : an.length - 1] + 5); return true;
}
// Times Previous / Next stop at: the points of the score when it is shown, else the lines of the text.
function viewSteps() {
  const sets: [Anchor[], TextModel | null][] = [[piece.anchors, isPages() ? null : model]];
  if (splitOn()) sets.push([compAnchors(), compPages() ? null : compModel]);
  for (const [a, md] of sets) { const p = partIn(md), l = a!.filter((x: Anchor) => forPart(x, p, md)).map((x) => x.t); if (l.length) return l; }
  return [];
}
function viewStep(dir: number) {
  clearSys(); lastUserScroll = 0; compUserScroll = 0;
  if (isPages()) manSeg = -1;   // left over from the text on its own
  if (manualOn() || (noAudio() && !isPages())) return stepLine(dir);
  if (manPtOn()) return stepPoint(dir);
  const ts = viewSteps(), t = nowMs(), to = dir > 0 ? ts.find((x: number) => x > t + 30) : [...ts].reverse().find(x => x < t - 30);
  if (to != null) {
    seekTo(to + 5);
    if (isPages()) { const a = piece.anchors.find(x => x.t === to && x.pid), k = a ? points().findIndex(q => q.id === a.pid) : -1; if (k >= 0) { selPoint = k; updatePointCtx(); } }
    return highlight(true);
  }
  if (ts.length && viewVerse(dir)) return;
  if (isPages() && points().length) return stepPoint(dir);
  if (!isPages() && model && (dir > 0 || !ts.length)) return stepLine(dir);
  if (!ts.length) return viewSystem(dir);
  if (dir < 0) return seekTo(0);
  toast(tx('That was the last timing.'));
}
// The score pane on screen, and its systems from top to bottom. Pages with no detected systems use the rows their
// points make; a page with neither counts as one.
function sysPane() {
  if (piece.noViews) return null;
  if (isPages()) return { root: scoreEl, box: main, sc: piece.score, an: piece.anchors, cur: () => manPtOn() ? points()[manPt] : piece.anchors[curIdx] };
  if (splitOn() && compPages()) return { root: compEl, box: compMain, sc: piece.alt!.score, an: compAnchors(), cur: () => compAnchors()[compIdx] };
  return null;
}
function sysRows(P: any) {
  const out = []; let any = false;
  if (isLine(P.root)) return lines.get(P.root)!.strips.filter(s => !s.whole).map(s => ({ top: s.t, bot: s.b, pg: s.pg, n: s.n, l: s.l }));
  for (const pg of P.root.querySelectorAll('.page[data-p]')) {
    const n = +pg.dataset.p, c = pg.closest('.pclip')?.dataset, l = +(c?.cl ?? 0);
    let rows: { top: number; bot: number; y?: number }[] = pageSystems(P.sc, n).filter((sy: StaffSystem) => sy.staves?.length).map((sy: StaffSystem) => { const e = Math.abs(sy.staves[0].sk?.[1] || 0) / 2; return { top: sysTop(sy) - e, bot: sysBot(sy) + e }; });   // e: a tilted system reaches higher at one side and lower at the other
    if (!rows.length) {
      for (const y of (P.sc.points || []).filter((q: Point) => q.page === n && q.pt).map((q: Point) => q.pt[1]).sort((a: number, b: number) => a - b)) {
        const r: any = rows[rows.length - 1]; if (r && y - r.y < 0.05) r.bot = y + 0.055; else rows.push({ y, top: Math.max(0, y - 0.055), bot: y + 0.055 });
      }
    }
    if (rows.length) any = true; else rows = [{ top: +(c?.ct ?? 0), bot: +(c?.cb ?? 1) }];
    rows.sort((a: any, b: any) => a.top - b.top); for (const r of rows) out.push({ ...r, pg, n, l });
  }
  return any ? out : [];
}
let sysAt: any = null, sysBar: HTMLDivElement | null = null, viewScrolled = 0;   // sysAt: the system Up / Down went to last { pg, top, key }
for (const box of [main, compMain]) for (const ev of ['touchmove', 'wheel', 'handmove']) box.addEventListener(ev, () => { viewScrolled = Date.now(); }, { passive: true });
const posKey = () => Math.round(nowMs()) + '|' + manPt + '|' + manSeg;
function clearSys() { sysAt = null; sysBar?.remove(); viewScrolled = 0; }
function viewSystem(dir: number) {
  const P = sysPane();
  const rows = P ? sysRows(P) : [];
  if (!rows.length) { const box = P?.box || main; if (rowIn(box)) { flipPage(box, dir); return; } if (box === main) lastUserScroll = Date.now(); glide(box, pageStopTop(box, box.scrollTop + dir * box.clientHeight * 0.8), box.scrollLeft); return; }
  const br = P!.box.getBoundingClientRect(), yOf = (r: any) => { const q = r.pg.getBoundingClientRect(); return q.top + r.top * q.height - br.top; };
  // Where we are: the system reached last, else the one with the marker, else (after scrolling by hand) the one at the top.
  let k = -1;
  if (!viewScrolled) {
    if (sysAt && sysAt.key === posKey()) k = rows.findIndex(r => r.pg === sysAt.pg && r.top === sysAt.top);
    const c = k < 0 ? P!.cur() : null;
    if (c?.pt) { const on = rows.map((r, i) => ({ i, d: r.n !== c.page ? 9 : Math.max(r.top - c.pt![1], c.pt![1] - r.bot, 0) })).sort((a, b) => a.d - b.d)[0]; if (on.d < 9) k = on.i; }
  }
  const row = rowIn(P!.box) ? rowSpot(P!.box)?.pg : null, line = lineIn(P!.box), xOf = (r: any) => { const q = r.pg.getBoundingClientRect(); return q.left + r.l * q.width - br.left; };
  if (k < 0) rows.forEach((r, i) => { if (line ? xOf(r) <= br.width * 0.5 : row ? r.n < +row.dataset.p! || (r.pg === row && yOf(r) <= br.height * 0.12) : yOf(r) <= br.height * 0.12) k = i; });
  k += dir;
  if (k < 0) return toast(tx('This is the first system.'));
  if (k >= rows.length) return toast(tx('That was the last system.'));
  const r = rows[k], inRow = (q: Anchor | Point) => q.page === r.n && q.pt && q.pt[1] >= r.top - 0.01 && q.pt[1] <= r.bot + 0.01, t = nowMs(), p = curPart();
  // Move the position there too, so the text and the section buttons come along. Music sung more than once has several
  // times: the nearest one in the direction of travel.
  const here = P!.an.filter(a => inRow(a) && forPart(a, p, null)), x0 = Math.min(...here.map(a => a.pt![0]));
  const ts = here.filter(a => a.pt![0] < x0 + 0.02).map(a => a.t).sort((a, b) => a - b);
  const to = dir > 0 ? ts.find(x => x > t) ?? ts[0] : [...ts].reverse().find(x => x < t) ?? ts[0];
  if (to != null) { compUserScroll = lastUserScroll = 0; seekTo(to + 5); }
  else if (isPages()) { const q = points().map((q, i) => ({ q, i })).filter(o => inRow(o.q)).sort((a, b) => a.q.pt[0] - b.q.pt[0])[0]; if (q) setManPt(q.i); }
  if (P!.box === main) lastUserScroll = Date.now(); else compUserScroll = Date.now();   // this scroll, not follow-along's
  sysBar = sysBar || h('div', { class: 'sysbar', 'aria-hidden': 'true' });
  Object.assign(sysBar.style, { left: r.l * 100 + '%', top: r.top * 100 + '%', height: (r.bot - r.top) * 100 + '%' }); r.pg.append(sysBar);
  const q = r.pg.getBoundingClientRect();
  if (line) { line.on = line.strips.find(s => s.pg === r.pg) || null; glide(P!.box, P!.box.scrollTop, lineX(line, line.on!)); }
  else if (row) { const to = followSpot(P!.box, r.pg, true, [r.l + 0.02, (r.top + r.bot) / 2], restOf(P!.box), null, null); aimAt(P!.box, r.pg); glide(P!.box, to.top, to.left); }
  else glide(P!.box, P!.box.scrollTop + yOf(r) - Math.min(40, br.height * 0.08), slimPage(P!.box) ? homeLeft(P!.box, clipOf(r.pg)) : P!.box.scrollWidth > P!.box.clientWidth + 4 ? Math.max(0, P!.box.scrollLeft + q.left + r.l * q.width - br.left - 6) : 0);
  sysAt = { pg: r.pg, top: r.top, key: posKey() }; viewScrolled = 0;
}
$('#vPrev').onclick = () => viewStep(-1);
$('#vNext').onclick = () => viewStep(1);
$('#vUp').onclick = () => viewSystem(-1);
$('#vDown').onclick = () => viewSystem(1);
$('#vAudio').onclick = () => setViewOnly(false);

