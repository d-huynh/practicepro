/* ---------- Audio preview (Info sheet) ----------
   One preview player for the Info sheet, apart from the practice player: ▶ on a file or a track's audio row plays
   that file on its own. A trim row's bar shows the kept part with two handles; drag them, or play and tap
   "Start here" / "End here". Times are kept to the millisecond. */
const AUDIO_FILES = 'audio/*,.mp3,.m4a,.wav';
const pv: any = { el: null, id: null, url: null, stopAt: null, raf: 0 };
async function pvLoad(id: string, again = false): Promise<boolean> {
  if (pv.id === id && pv.el) return true;
  pvStop();
  const m = await idb.get('media', id); let u = null, online = false;
  if (m?.blob) u = URL.createObjectURL(m.blob);
  else if (piece?.src?.k) { const b = await sealedBlob(id); if (b) u = URL.createObjectURL(b); }
  else { u = remoteUrl(id); online = !!u; }
  if (!u) { toast(tx('This audio isn’t on this device.')); return false; }
  const el = new Audio(); el.preload = 'auto'; el.src = u;
  pv.el = el; pv.url = u; pv.id = id; pv.stopAt = null;
  for (const ev of ['play', 'pause', 'ended', 'loadedmetadata', 'seeked']) el.addEventListener(ev, pvPaint);
  if (el.readyState < 1) await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); setTimeout(r, 8000); });
  if (online && el.error && !again && await movedOnline()) { pvStop(); return pvLoad(id, true); }
  return true;
}
function pvStop() {
  cancelAnimationFrame(pv.raf);
  if (pv.el) { pv.el.pause(); pv.el.removeAttribute('src'); pv.el.load(); }
  if (pv.url?.startsWith('blob:')) URL.revokeObjectURL(pv.url);
  pv.el = pv.url = pv.id = pv.stopAt = null; pvPaint();
}
const pvMs = () => pv.el ? pv.el.currentTime * 1000 : 0;
async function pvSeek(id: string, ms: number) { if (!(await pvLoad(id))) return; pv.el!.currentTime = Math.max(0, ms) / 1000; pvPaint(); }
async function pvPlay(id: string, from: number | null, to?: number | null) {
  if (!(await pvLoad(id))) return;
  if (from != null) pv.el!.currentTime = Math.max(0, from) / 1000;
  pv.stopAt = to ?? null;
  if (!audio.paused) audio.pause();
  pv.el!.play().catch(() => {});
  const loop = () => {
    if (!pv.el || pv.el.paused) return;
    if (pv.stopAt != null && pvMs() >= pv.stopAt) { pv.el.pause(); pv.el.currentTime = pv.stopAt / 1000; }
    pvPaint(); pv.raf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(pv.raf); pv.raf = requestAnimationFrame(loop);
}
const pvPaint = () => UI.heard();   // everything that shows the preview player: PreviewBar and TrackCard
// ▶ / ⏸ for file id; plays from..to (a trim) and starts again at `from` once it reached the end.
async function pvToggle(id: string, from = 0, to?: any) {
  if (pv.id === id && pv.el && !pv.el.paused) { pv.el.pause(); return; }
  const at = pv.id === id && pv.el ? pvMs() : null, end = to ?? (pv.el?.duration * 1000 || Infinity);
  pvPlay(id, at == null || at < from - 1 || at >= end - 30 ? from : null, to);
}
const openTr = new Set();   // track settings (and folded sections) left open in the piece sheet
// All audio files of the piece, each once: track files and appended files.
function pieceAudio() {
  const out = new Map();
  for (const t of piece.tracks) for (const f of [t, ...(t.more || [])]) {
    const e = out.get(f.id) || { f, main: null, more: [] }; if (f === t) e.main = t; else e.more.push(t); out.set(f.id, e);
  }
  return [...out.values()];
}
// Info › Timings (Dan 2026-12-16): each timing with the tracks that use it. A track can move to another timing
// or get a new one. Tracks of about the same length on separate timings (at most one of them timed) get a
// "Use one timing" suggestion, mostly for a new piece; adding audio already shares within 1.5 s.
const SAME_LEN_MS = 3000;
function timingGroups() {
  const gs: any[] = [];
  for (const t of byVoice(piece.tracks)) { const o = ownerOf(t); let g: any = gs.find(x => x.o === o); if (!g) gs.push(g = { o, tracks: [] }); g.tracks.push(t); }
  gs.forEach((g: any, i) => { g.k = i + 1; g.n = setsCount(setsOf(g.o)); g.lens = g.tracks.map(trackLen).filter(Boolean); g.len = g.lens[0] || 0; });
  return gs;
}
// Moves tracks between timings with every timing parked in its group, then loads the selected track's timing again.
function regroup(fn: any, msg: string) {
  parkLive(); fn();
  if (piece.tracks.some(x => x.id === activeTrack)) useTiming(activeTrack);
  timingReset(); savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow();
  editToolsSheet(); if (msg) toast(msg, 4500);
}
const moveToTiming = (t: Track, o: string | null) => { releaseOwner(t); if (o) t.timingOf = o; else delete t.timingOf; };
function timingSuggestions(gs: any[]) {
  const out: any[] = [];
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i], b = gs[j], ls = [...a.lens, ...b.lens];
    if (!a.lens.length || !b.lens.length || (a.n && b.n) || Math.max(...ls) - Math.min(...ls) > SAME_LEN_MS) continue;
    if (out.some(s => s.from === a || s.from === b)) continue;
    out.push(b.n && !a.n ? { into: b, from: a } : { into: a, from: b });
  }
  return out;
}
function editToolsSheet(isNew = false) {
  commitLyricEdits(); isNew ||= !!piece.fresh;
  if (sheetShows(UI.Info)) return UI.refresh();
  const light = mode === 'practice' && !isNew;
  showSheet(() => isNew ? tx('New piece') : light ? piece.title || tx('Info') : tx('Info'), UI.Info, { isNew });
}
// Notes (Dan 2026-12-19): the piece's own note (piece.note, in map.json, shared with the piece) and a note per song
// in a playlist (playlist entry `note`, or pp.localPls[].notes[pieceId]), written by whoever runs the playlist.
// Shown on top of the Info sheet (title tap); the title's ⓘ turns accent-coloured while there is any.
function songNotes(p = piece) { return [...(p?.note ? [{ text: p.note }] : []), ...(window.PPX?.songNotes?.(p) || [])]; }
function noteCue() { const b = $('#ttlBtn'); if (!b) return; const on = !!(piece && (piece.myNote || songNotes().length)); b.classList.toggle('has-note', on); b.title = on ? tx('Info and notes') : ''; }
function setOneVerse(t: any, one: string | boolean) {
  if (!!t.oneVerse === one) return;
  if (one) t.oneVerse = true; else delete t.oneVerse;
  vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true);
  if (one && mode === 'sync') { pushUndo(); if (!dropLateVerseTimings()) undoStack.pop(); syncUndoIco(); }
  refreshGutter(); editToolsSheet();
}
function textSheet(preset?: string, name?: string) { showSheet(lyricsView(piece) ? (lyricsView(piece)!.score!.name || tx('Text')) : tx('Add text'), UI.TextFile, { preset, name }); }
function appendSheet(t: Track) { showSheet(tx('Append audio to “{trackLabel}”', { trackLabel: trackLabel(t) }), UI.Append, { t }); }
function ytSheet(trackId?: string, v?: Video) { showSheet(v ? tx('YouTube link') : tx('Add a YouTube link'), UI.Link, { trackId, v }); }
async function videosChanged() {
  if (!piece.videos?.length) delete piece.videos;
  savePiece(); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); highlight(true); renderTracks(); editToolsSheet();
}
// Files from the piece sheet: audio becomes tracks, PDF and photos the score, a text file the lyrics.
async function addPieceFiles(fs: any[]) {
  fs = [...fs]; const aud: any[] = [], sheet: any[] = [], txt: any[] = [];
  for (const f of fs) { const n = (f.name || '').toLowerCase(), ty = (await sniffFile(f)) || f.type || guessType(n); (ty.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac)$/.test(n) ? aud : /pdf/.test(ty) || ty.startsWith('image/') ? sheet : txt).push(f); }
  let msg = [];
  if (aud.length) {
    let n = 0; for (const f of pronLast(aud)) if (await addTrackFile(f, true)) n++;
    if (n && (!activeTrack || activeTrack === SILENT)) await loadTrack(firstTrack(piece).id);
    if (n) msg.push(txn('{n} tracks added', n));
    if (!piece.title && aud[0]) { piece.title = splitPartName(aud[0].name).title; $('#pTitle').textContent = piece.title; savePiece(); }
  }
  if (sheet.length) {
    if (viewsOf(piece).sv) await addScoreFiles(sheet);
    else {
      sheet.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const items = []; for (const f of sheet) { const m = await addMedia(f); items.push({ id: m.id, name: m.name, type: m.type }); }
      const sc = items.length === 1 && isPdfFile(items[0]) ? { kind: 'pdf', ...items[0] } : { kind: 'images', items };
      clearStored('sheet'); undoStack = [];
      if (!piece.score) { piece.score = sc; piece.anchors = []; } else { piece.alt = { score: sc, anchors: [] }; }
      if (isLinked(piece)) deriveLinked('lyrics');
      await savePiece(true); await checkMissing(); await renderScore(); setMode(mode); renderTracks(); curIdx = -2; tick();
    }
    msg.push(tx('score added'));
  }
  for (const f of txt) {
    const text = (await f.text()).replace(/^﻿/, '');
    if (!text.trim()) continue;
    if (!lyricsView(piece)) { if (await saveLyricsText(text) !== false) { lyricsView(piece)!.score!.name = f.name; savePiece(); msg.push(tx('text added')); } }
    else { textSheet(text, f.name); if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.'); return; }
    break;
  }
  editToolsSheet();
  if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.');
}
// Old lines → new lines: equal lines are matched in order; a run of changed lines between two matches is matched
// line by line when both sides have the same number of lines (fixed words).
function lineMap(a: any[], b: any[]) {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const map = new Array(n).fill(-1), pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  pairs.push([n, m]);
  let pi = -1, pj = -1;
  for (const [x, y] of pairs) {
    if (x - pi === y - pj) for (let k = 1; k < x - pi; k++) map[pi + k] = pj + k;
    if (x < n) map[x] = y;
    pi = x; pj = y;
  }
  return map;
}
// Saves new lyrics text. Every track's timings, the soft breaks and score links stay on their lines.
async function saveLyricsText(raw: string) {
  const lines = foldDashes(raw.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n'));
  const r = parseLyricLines(lines), lv: any = lyricsView(piece);
  if (!r.text.trim()) { toast(tx('To remove the lyrics, use ✕ next to Save text.')); return false; }
  if (!lv) {
    const score = { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links };
    clearStored('lyrics');
    if (!piece.score) { piece.score = score; piece.anchors = r.anchors; } else piece.alt = { score, anchors: r.anchors };
    if (piece.alt?.score && piece.score.kind !== 'lyrics' && !piece.split) piece.split = true;
  } else {
    const sc: any = lv.score, oldMd = lyricModel(sc!), oldL = sc!.text!.split('\n'), newL = r.text.split('\n'), map = lineMap(oldL, newL);
    const keepB = (sc!.breaks || []).filter(([l]: number[]) => map[l] >= 0 && oldL[l] === newL[map[l]]).map(([l, c]: number[]) => [map[l], c]);
    const breaks = [...keepB, ...r.breaks.filter(([l]: number[]) => !keepB.some((x: any) => x[0] === l))];
    const newMd = lyricModel({ text: r.text, breaks });
    const first = (md: TextModel, li: number) => md.lineSegs[li]?.[0]?.ch;
    const mvOne: any = (a: Anchor) => {
      if (a.line! >= oldMd.realCount) return moveVirt(a, oldMd, newMd, map);
      const nl = map[a.line!]; if (nl == null || nl < 0) return null;
      if (oldL[a.line!] === newL[nl]) return { ...a, line: nl };
      if (a.ch === first(oldMd, a.line!) && first(newMd, nl) != null) return { ...a, line: nl, ch: first(newMd, nl) };
      return null;
    };
    const mv = (list: Anchor[] | undefined) => ownOnly(list).map(mvOne).filter(Boolean);
    const typed = new Set(r.anchors.map((a: any) => a.line + ':' + a.ch));
    const host: any = lv === piece.alt ? piece.alt : piece;
    pushUndoAll();
    host.anchors = [...mv(host.anchors).filter((a: any) => !typed.has(a!.line + ':' + a!.ch)), ...r.anchors].sort(byT);
    for (const st of storedSets()) if (st.lyrics) st.lyrics = mv(st.lyrics) as Anchor[];
    const links = [...(sc!.links || []).map(mvOne).filter(Boolean), ...r.links];
    lv.score = Object.assign(sc, { text: r.text, breaks, links });
  }
  vCache = null; altMd = null; opCache = {};
  if (isLinked(piece) && viewsOf(piece).sv) deriveLinked(r.anchors.length ? 'lyrics' : 'sheet');
  await savePiece(true); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); renderComp(); dropLateVerseTimings();
  toast(r.anchors.length ? txn('Text saved, with {n} times from it.', r.anchors.length) : tx('Text saved.'));
  return true;
}
// Changes the list of score files and keeps points and timings on the same pages.
async function editScoreFiles(change: any) {
  const v = viewsOf(piece).sv; if (!v) return;
  pointsUndo = []; pointsRedo = [];   // their pages are others now
  const sc: any = v.score, before: any = scoreFiles(sc).slice();
  for (const it of before) if (isPdfFile(it) && !it!.pages) { const m = await idb.get('media', it!.id!); if (m) try { it!.pages = await pdfPageCount(m.blob); } catch {} }
  const after = before.slice(); change(after);
  const count = (it: any) => isPdfFile(it) ? (it!.pages || 1) : 1, startOf = (list: FileRef[] | (Score | null | undefined)[]) => { const m = new Map(); let p = 0; for (const it of list) { m.set(it, p); p += count(it); } return m; };
  const s0 = startOf(before), s1 = startOf(after), pmap = new Map();
  for (const it of before) for (let k = 0; k < count(it); k++) if (s1.has(it)) pmap.set(s0.get(it) + k, s1.get(it) + k);
  const removed = before.filter((it: any) => !after.includes(it)), cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems, cut0 = sc.cut;
  if (sc.kind === 'pdf') { const snap = { id: sc.id, name: sc.name, type: sc.type, pages: sc.pages, ...(sc.orig && { orig: sc.orig }) }, items = after.map((x: any) => x === sc ? snap : x), pts0 = sc.points; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items, points: pts0, crop: cr0, pageCrop: pc0, systems: sy0, cut: cut0 }); }
  else sc.items = after;
  if (sc.pageCrop) { const pc: any = {}; for (const [k, c] of Object.entries(sc.pageCrop)) { const np = pmap.get(+k); if (np > 0) pc[np] = c; } if (Object.keys(pc).length) sc.pageCrop = pc; else delete sc.pageCrop; }
  if (!sc.crop) delete sc.crop;
  if (sc.cut) sc.cut = Object.fromEntries(Object.entries(sc.cut).flatMap(([k, c]) => pmap.get(+k) == null ? [] : [[pmap.get(+k), c]]));
  if (!Object.keys(sc.cut || {}).length) delete sc.cut;
  if (sc.systems) { const sy: any = {}; for (const [k, l] of Object.entries(sc.systems)) { const np = pmap.get(+k); if (np != null) sy[np] = l; } if (Object.keys(sy).length) sc.systems = sy; else delete sc.systems; }
  const pts = sc.points || [], gone = new Set(), ids0 = pts.map((q: any) => q.id);
  sc.points = pts.filter((q: any) => { const np = pmap.get(q.page); if (np == null) { gone.add(q.id); return false; } q.page = np; return true; });
  const list = viewAnchors(piece, v).filter(a => !(a.page != null && pmap.get(a.page) == null)).map(a => a.page != null ? Object.assign(a, { page: pmap.get(a.page) }) : a);
  setViewAnchors(piece, v, list);
  piece.loose = [...(piece.loose || []), ...ownOnly(viewAnchors(piece, v)).filter(a => gone.has(a.pid)).map(a => ({ t: a.t }))];
  setViewAnchors(piece, v, viewAnchors(piece, v).filter(a => !gone.has(a.pid)));
  renumberLinks(ids0);
  vCache = null; await savePiece(true); closeSheet();
  if (removed.length) await gcMedia(removed.map((x: any) => x!.id));
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(removed.length ? tx('Removed “{name}”.', { name: removed[0]!.name }) + (gone.size ? ' ' + txn('{n} points on it were removed, their timings kept unlinked.', gone.size) : '') : tx('Order changed.'), 4500);
}
// Swaps one file of the score for another; its points and timings stay where they were on its pages.
async function replaceScoreFile(i: number, f: any) {
  const v = viewsOf(piece).sv; if (!v) return;
  pointsUndo = []; pointsRedo = [];
  const sc: any = v.score, m: any = await addMedia(f);
  if (sc.kind === 'pdf') { const pts0 = sc.points, cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems, cut0 = sc.cut; const old = sc.id; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items: [{ id: old }], points: pts0 }, cr0 ? { crop: cr0 } : {}, pc0 ? { pageCrop: pc0 } : {}, sy0 ? { systems: sy0 } : {}, cut0 ? { cut: cut0 } : {}); }
  const it: any = sc.items![i], oldId = it.id;
  // The crops of its pages fitted the old file only.
  if (sc.cut) { const n0 = pageCount({ ...sc, items: sc.items.slice(0, i) }), n1 = n0 + (isPdfFile(it) ? it.pages || 1 : 1); for (const k of Object.keys(sc.cut)) if (+k >= n0 && +k < n1) { const c = sc.cut[k]; if (c.rot) { turnPage(sc, +k, -c.rot, c.a); turnTimes(piece, +k, -c.rot, c.a); } delete sc.cut[k]; } if (!Object.keys(sc.cut).length) delete sc.cut; }
  Object.assign(it, { id: m.id, name: m.name, type: m.type }); delete it.pages; delete it.orig;
  if (isPdfFile(it)) try { it.pages = await pdfPageCount(m.blob); } catch {}
  vCache = null; await savePiece(true); closeSheet(); if (oldId !== m.id) await gcMedia([oldId]);
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(tx('Replaced with “{name}”. Points and timings were kept; move a point if it no longer fits.', { name: m.name }), 4500);
}
// Removes the lyrics or the score (and its timings) from the piece.
async function removeView(lyrics: boolean) {
  const { lv, sv } = viewsOf(piece), v = lyrics ? lv : sv; if (!v) return;
  const ids = scoreMediaIds(v.score);
  clearStored(lyrics ? 'lyrics' : 'sheet');
  if (v.active) { if (piece.alt?.score) switchView(true); else { piece.score = null; piece.anchors = []; } }
  if (piece.alt && (lyrics ? piece.alt.score?.kind === 'lyrics' : isSheet(piece.alt.score))) delete piece.alt;
  piece.split = false; undoStack = []; vCache = null; altMd = null;
  await savePiece(true); closeSheet(); await gcMedia(ids);
  await checkMissing(); await renderScore(); renderTracks(); setMode(mode); curIdx = -2; tick(); highlight(true);
  toast(lyrics ? tx('Text removed.') : tx('Score removed.'));
}
async function addScoreFiles(fl: any[]) {
  const files = [...(fl?.length != null ? fl : [fl])].filter(Boolean); if (!files.length) return;
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const add: any[] = []; for (const f of files) { const m = await addMedia(f); add.push({ id: m.id, name: m.name, type: m.type }); }
  await editScoreFiles((l: any[]) => l.push(...add));
}
function settingsSheet() { showSheet(tx('Settings'), UI.Settings); }
// Advanced user (off by default): shows the advanced UI (View JSON in ⋮ menus) and opens Settings › Advanced.
const advancedUI = () => !!ls.get('advancedUI');
async function inspectSheet(start?: string) {
  const pieces = (await idb.all('pieces')).sort((a: any, b: any) => (a.title || '').localeCompare(b.title || ''));
  showSheet(tx('Inspect data'), UI.Inspect, { pieces, start });
}
// "Updated …" under a title, when Settings › Advanced asks for it.
const updText = (ms: number | null | undefined) => ms && ls.get('showUpdated') ? tx('Updated {date}', { date: PPI.date(ms) }) : null;
async function removeTrack(id: string) {
  const rt = piece.tracks.find(t => t.id === id); if (rt) releaseOwner(rt);
  for (const v of getVideos(piece)) if (v.track === id) delete v.track;
  piece.tracks = piece.tracks.filter(t => t.id !== id); if (piece.userTrack === id) delete piece.userTrack;
  if (piece.mapTrack === id) piece.mapTrack = firstTrack(piece)?.id || null;
  await savePiece(true); closeSheet(); await gcMedia([id, ...(rt?.more || []).map(m => m.id)]); await checkMissing(); renderTracks();
  const nt = initialTrack(); if (nt) await loadTrack(nt.id); else { audio.removeAttribute('src'); activeTrack = null; delete piece.activeTrack; updateTimes(); renderTrackRow(); }
  if (mode !== 'practice') editToolsSheet();
}
const addScoreSheet = () => showSheet(tx('Add lyrics or score'), UI.AddScore);
/** Lyrics, a PDF or page images from that sheet. Gives what is wrong, or nothing. */
async function addScore(kind: string, text: string, files: File[]): Promise<string | undefined> {
  let sc: any;
  if (kind === 'lyrics') {
    text = text.replace(/\r\n?/g, '\n').replace(/\s+$/, ''); if (!text.trim()) return tx('Paste some lyrics, or pick a PDF or images.');
    const pl = parseLyricLines(foldDashes(text.split('\n'))); sc = { kind: 'lyrics', text: pl.text, breaks: pl.breaks, links: pl.links };
    Object.defineProperty(sc, 'found', { value: pl.anchors, enumerable: false });
  } else {
    if (!files.length) return kind === 'pdf' ? tx('Pick a PDF file.') : tx('Pick at least one image.');
    if (kind === 'pdf') { const m = await addMedia(files[0]); sc = { kind: 'pdf', id: m.id, name: m.name, type: m.type }; }
    else {
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const items = []; for (const f of files) { const m = await addMedia(f); items.push({ id: m.id, name: m.name, type: m.type }); }
      sc = { kind: 'images', items };
    }
  }
  undoStack = []; let old = null;
  if (!piece.score) { piece.score = sc; piece.anchors = []; clearStored(tKind(sc)); }
  else if (isSheet(piece.score) === isSheet(sc)) { old = piece.score; if (old.kind !== sc.kind || isSheet(sc)) { piece.anchors = []; clearStored(tKind(sc)); } piece.score = sc; }
  else { old = piece.alt?.score || null; const keep = old && old.kind === 'lyrics' && sc.kind === 'lyrics'; if (!keep) clearStored(tKind(sc)); piece.alt = { score: sc, anchors: keep ? piece.alt!.anchors : [] }; switchView(true); }
  if (sc.kind === 'lyrics') {
    const n = (sc.found || []).length, lvw = lyricsView(piece);
    if (n) { if (lvw === piece.alt) piece.alt.anchors = sc.found; else piece.anchors = sc.found; toast(tx('Found {n} timestamps in the lyrics. Timings set from them.', { n })); }
    if (isLinked(piece)) deriveLinked(n ? 'lyrics' : 'sheet');
  } else if (isLinked(piece)) deriveLinked('lyrics');
  await savePiece(true); closeSheet(); await gcMedia(scoreMediaIds(old)); renderTracks();
  setMode(mode === 'breaks' && sc.kind !== 'lyrics' ? 'practice' : mode); await checkMissing(); await renderScore(); curIdx = -2; tick();
}
async function deletePiece() {
  const p = piece; dead.add(p); stopAudio(); closeSheet();
  try { await removePieces([p.id]); } catch (e: any) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
  toast(tx('Deleted “{title}”.', { title: p.title })); goLibrary();
}
// Deletes pieces with everything only they use: their audio, score files and PDFs, and the
// "which version is on this device" note of a song from a playlist.
async function removePieces(ids: string[]) {
  const gone = [];
  for (const id of ids) { const p = await idb.get('pieces', id); if (piece?.id === id) dead.add(piece); if (!p) continue; gone.push(p); await idb.del('pieces', id); }
  await gcMedia(gone.flatMap(p => [...pieceMediaIds(p), oldId(p.id)]));
  const keys = gone.map(p => p.src?.key).filter(Boolean);
  if (keys.length) { const v = ls.get('plSongs', {}); keys.forEach(k => delete v[k]); ls.set('plSongs', v); }
  return gone;
}
const pieceMediaIds = (p: Piece) => [...(p.tracks || []).map(t => t.id), ...allScoreIds(p), ...origIds(p)];   // origIds: untouched scans; allScoreIds includes appended audio
// Clears what earlier deletes and replaced files left behind: media no piece uses, notes about
// playlists no longer in the library, and song versions of songs no longer on this device.
// Media added in the last hour is kept, in case another tab is still making a piece with it.
async function sweepOrphans() {
  const pieces = await idb.all('pieces'), used = new Set(pieces.flatMap((p: Piece) => [...pieceMediaIds(p), oldId(p.id)])), keys = new Set(pieces.flatMap((p: Piece) => [p.src?.key, p.pub?.key]).filter(Boolean));
  const recent = Date.now() - 3600e3; let n = 0;
  for (const id of await idb.keys('media')) if (!used.has(id)) { const m = await idb.get('media', id); if (!(m?.added > recent)) { await idb.del('media', id); n++; } }
  const v = ls.get('plSongs', null);
  if (v) { const k0 = Object.keys(v).length; for (const k of Object.keys(v)) if (!keys.has(k)) delete v[k]; if (Object.keys(v).length !== k0) ls.set('plSongs', v); }
  const mp = ls.get('plMaps', null);
  if (mp) { const k0 = Object.keys(mp).length, inPl = new Set(ls.get('playlists', []).flatMap((x: any) => (ls.get('plCache.' + x.code, null)?.songs || []).map((s: any) => s.key))); for (const k of Object.keys(mp)) if (!keys.has(k) && !inPl.has(k)) delete mp[k]; if (Object.keys(mp).length !== k0) ls.set('plMaps', mp); }
  const codes = new Set(ls.get('playlists', []).map((x: any) => x.code));
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('pp.plCache.') && !codes.has(k.slice(11))) localStorage.removeItem(k); } catch {}
  // Songs' keys: readable ones from older versions move into the key store, and those no song or playlist uses any more go.
  await PPF.keys.moveSongs(pieces, { idb, current: () => piece }); await PPF.keys.tidySongs(await idb.all('pieces'));
  return n;
}
async function gcMedia(ids: any[]) {
  if (!ids.length) return;
  const pieces = await idb.all('pieces'); const used = new Set();
  for (const p of pieces) pieceMediaIds(p).forEach(i => used.add(i));
  for (const id of ids) if (!used.has(id)) await idb.del('media', id);
}

