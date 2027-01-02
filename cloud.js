/* PracticePro: shared playlists for singers (anyone with the code). Publishing lives on its own page (admin.html, admin.js).
   Bucket layout, names are a short slug of the title plus random letters: pl/<code>.json = a playlist, s/<key>.json = a piece map, m/<key>.<ext> = audio part, PDF or image. */
(() => {
'use strict';
const CFG = window.PP_CONFIG || {};
// Codes: 10 random letters (older playlists) or a readable name plus a random tail, e.g. advent-choir-k7f3qm.
const PL_RE = /^[a-z0-9][a-z0-9-]{4,58}[a-z0-9]$/;
let P; // window.PP, set in start()
const C = window.PPF.crypt;

const stored = () => P.ls.get('r2', null);
const isAdmin = () => !!stored() || P.ls.get('admin', false);
// The admin's own copy of a playlist song was changed on this device since it was last uploaded or downloaded.
// Only on a device that has the R2 keys, so the change can be uploaded from here.
const canUpload = () => !!stored()?.enc;
function changedHere(lp, s) {
  if (!lp || !canUpload() || !/\.json$/.test(s.key || '')) return false;
  if (lp.pub?.key !== s.key && lp.src?.key !== s.key) return false;
  const ed = PPF.edited(lp, P.mapJSON(lp));
  return ed === true || (ed === null && lp.pub?.key === s.key && (lp.updated || 0) > (lp.pub.up || 0));
}
// Upload runs on the Publishing page (it holds the keys); it comes back here when done.
const uploadHere = (ids, force) => { location.href = 'admin.html#upload=' + ids.map(encodeURIComponent).join(',') + (force ? '&force=1' : ''); };
// The admin's own song: this device may replace the online version with its copy, on purpose.
const ownCopy = (lp, s) => !!lp && canUpload() && /\.json$/.test(s.key || '') && (lp.pub?.key === s.key || lp.src?.key === s.key);
function uploadMine(s, title) {
  if (!confirm(tx('Replace the online version of “{title}” with the one on this device? Singers get this device’s version as an update.', { title: title || s.title || tx('Untitled') }))) return false;
  uploadHere([s.id], true); return true;
}
// One sync button per song (and per playlist), Dan 2026-12-13: what each action means is in src/ui/SyncIcon.svelte.
// The saved list may be behind the one online: not fetched within CHECK_AFTER (or only the offline copy).
const staleList = code => { const j = P.ls.get('plCache.' + code, null); return !j?._at || !!j.offline || Date.now() - j._at >= CHECK_AFTER; };
// What a song row's sync button does: 'update', 'upload', 'conflict' or null (none, or not on this device).
async function syncAction(s, state, stale) {
  if (state === 'new') return null;
  const lp = await P.idb.get('pieces', s.id);
  const mine = changedHere(lp, s);
  if (state === 'update') return mine || (lp && PPF.edited(lp, P.mapJSON(lp)) !== false) ? 'conflict' : 'update';
  return mine || noAudioOnline(lp, s) ? (stale ? 'unknown' : 'upload') : null;
}
// The admin's own song lists audio with no file online (its entry gives that track no size): the sync
// button opens Online storage, which uploads this device's audio or asks for the files.
const noAudioOnline = (lp, s) => ownCopy(lp, s) && (s.tracks || []).some(t => t.size === 0);
const songActions = async (songs, stale) => { const states = await Promise.all(songs.map(songState)); return { states, acts: await Promise.all(songs.map((s, i) => syncAction(s, states[i], stale))) }; };
// This device's copy of a playlist song has changes of its own.
const editedHere = async s => { const lp = await P.idb.get('pieces', s.id); return !!lp && PPF.edited(lp, P.mapJSON(lp)) === true; };
// Downloads the playlist's version; for a conflict the two-versions sheet asks first (Keep mine / Use other / Keep both).
// ask: one song at a time. On a device that can upload, an unchanged copy asks too: mine can replace the playlist's version.
async function pullSong(s, onProgress, ask) {
  if (!navigator.onLine) throw new Error(tx('You are offline.'));
  const lp = await P.idb.get('pieces', s.id), own = ownCopy(lp, s);
  try { await getSong(s, 'update', dlCodes(), onProgress, { offerUpload: own, choose: ask && own }); return true; }
  catch (e) { if (e.uploadMine) { uploadMine(s, lp?.title); return false; } if (e.kept) return false; throw e; }
}
function base() {
  const k = stored();
  return ((k && k.publicUrl) || P.ls.get('mediaBase', '') || CFG.mediaBase || '').trim().replace(/\/+$/, '');
}
const cleanCode = s => String(s || '').trim().toLowerCase().replace(/^.*[#&?]pl=/, '').replace(/[&#].*$/, '').replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

/* ---------------- Listener side: saved playlists ---------------- */
const saved = () => P.ls.get('playlists', []);
const songVers = () => P.ls.get('plSongs', {});   // song key -> version that is on this device

/* Password-protected playlists. The key made from the password (never the password) is kept per playlist in PPF.keys (format.js):
   for this visit only, or on this device when the singer ticks "Remember". Scripts can use it there, but not read it. */
const K = window.PPF.keys;
const lockedErr = (code, env) => Object.assign(new Error(tx('This playlist needs a password.')), { locked: env, code });

async function fetchPlaylist(code, hops = 0, first = code) {
  const b = base(); if (!b) throw new Error('this copy of the app does not know where playlists are stored yet');
  try {
    let r = await fetch(`${b}/pl/${code}.json?t=${Date.now()}`, { cache: 'no-store' });
    // Older codes are written "abcde-fghij"; the file name has no dash.
    if ((r.status === 404 || r.status === 403) && /^[a-z2-9]{5}-[a-z2-9]{5}$/.test(code)) { const c2 = code.replace('-', ''); const r2 = await fetch(`${b}/pl/${c2}.json?t=${Date.now()}`, { cache: 'no-store' }); if (r2.ok) { r = r2; code = c2; } }
    if (r.status === 404 || r.status === 403) throw Object.assign(new Error('no playlist has that code'), { gone: true });
    if (!r.ok) throw new Error('the server answered ' + r.status);
    let j = await r.json();
    if (j.format !== 'practicepro-playlist') throw new Error(tx('that is not a PracticePro playlist'));
    // The admin changed the code: the old file points to the new one.
    if (j.movedTo && hops < 3 && PL_RE.test(j.movedTo)) return fetchPlaylist(j.movedTo, hops + 1, first);
    if (C.isLocked(j)) {
      // The key saved under the old code still fits after a code change (same password, same salt).
      const k = await K.get(code, j.lock.salt) || (first !== code ? await K.get(first, j.lock.salt) : null);
      if (!k) throw lockedErr(code, j);
      const salt = j.lock.salt;
      try { j = await C.openPlaylist(j, k.key); } catch { if (!k.salt) await K.forget(k.code); throw lockedErr(code, j); }   // a link's key that doesn't fit; one with this salt did fit before, so the file is at fault
      if (k.code !== code || !k.salt) await K.set(code, { salt, key: k.key }, k.keep);
      j._lock = true;
    }
    j = await K.hideList(j);   // from here on the songs' keys are names of keys in PPF.keys
    j._code = code; j._at = Date.now();   // when the list was last fetched (the check button shows after CHECK_AFTER)
    P.ls.set('plCache.' + code, j);
    return j;
  } catch (e) {
    const c = P.ls.get('plCache.' + code, null);
    if (c && !e.gone && !e.locked) { c.offline = true; return c; }
    throw e;
  }
}
// Asks for a playlist's password. then(j) runs with the opened playlist; closing the sheet cancels.
function askPassword(code, env, then) {
  P.showSheet(tx('Password needed'), P.UI.Password, { code, open: async (password, keep) => {
    const key = await C.passKey(password, env.lock.salt, env.lock.iter), j = await K.hideList(await C.openPlaylist(env, key));
    await K.set(code, { salt: env.lock.salt, key }, keep);
    await PPF.pw.store(code, password, j.title ? j.title + ' · ' + code : code);   // one entry per playlist in the password manager
    j._code = code; j._lock = true; j._at = Date.now(); P.ls.set('plCache.' + code, j); fresh.add(code); locked.delete(code);
    P.closeSheet(); then?.(j);
  } });
}
// Playlists whose password is needed (locked.get(code) = the file from the server).
const locked = new Map();

function remember(code, j) {
  const list = saved().filter(x => x.code !== code);
  list.unshift({ code, title: j.title || tx('Playlist'), used: Date.now() });
  P.ls.set('playlists', list);
}
// Songs this playlist downloaded and nothing else needs: not in another saved playlist, and not
// a piece made on this device (the owner's own copy, which has pub).
async function ownSongs(code, j) {
  j = j || P.ls.get('plCache.' + code, null);
  const others = new Set([...saved().filter(x => x.code !== code).flatMap(x => (P.ls.get('plCache.' + x.code, null)?.songs || []).map(s => s.id)), ...localPls().flatMap(x => x.songs)]);
  const out = [];
  for (const s of j?.songs || []) { if (!s.id || others.has(s.id)) continue; const p = await P.idb.get('pieces', s.id); if (p && p.src && !p.pub && !p.demo) out.push(p); }
  return out;
}
async function forget(code, j) {
  const songs = await ownSongs(code, j), names = K.inSongs((P.ls.get('plCache.' + code, null) || j)?.songs);
  await P.removePieces(songs.map(p => p.id));
  P.ls.set('playlists', saved().filter(x => x.code !== code));
  try { localStorage.removeItem('pp.plCache.' + code); } catch {}
  await K.forget(code); await K.tidySongs(await P.idb.all('pieces'), names); locked.delete(code);
  P.closeSheet(); P.renderLibrary();
  P.toast(songs.length ? txn('Removed the playlist and its {n} songs from this device.', songs.length) : tx('Removed the playlist from this device.'));
}
async function forgetAsk(code, title) {
  const j = P.ls.get('plCache.' + code, null), songs = await ownSongs(code, j);
  P.showSheet(title, P.UI.Confirm, { title: tx('Remove this playlist?'), danger: true, yes: tx('Remove'), go: () => forget(code, j),
    sub: songs.length ? txn('Its {n} songs ({titles}) are also removed from this device, with audio and scores. You can open the playlist again with its code.', songs.length, { titles: songs.map(p => p.title).join(', ') }) : tx('You can open it again with its code.') });
}

// 'new': not on this device. 'ok': this device has that version, or a newer one. 'update': the playlist's is newer.
async function songState(s) {
  const have = await P.idb.get('pieces', s.id);
  if (!have) return 'new';
  if (songVers()[s.key] === s.v) return 'ok';
  // The playlist entry changed (or this device lost its note). Only a version newer than the one this copy
  // started from is an update: not this device's own upload, and not an older version.
  if (isZip(s) || !navigator.onLine) return 'update';
  try {
    const j = await fetchMap(s.key, s.v, s.k, s.next);
    if (j.id === have.id && !PPF.newer(have, j)) {
      const v = songVers(); v[s.key] = s.v; P.ls.set('plSongs', v);
      // Same version, but its files may have moved (e.g. the playlist got a password): stream from the new ones.
      if (have.src?.key === s.key && j.files && (JSON.stringify(have.src.files) !== JSON.stringify(j.files) || have.src.k !== j.k)) { have.src = { ...have.src, files: j.files, sizes: j.sizes, k: j.k }; await P.idb.put('pieces', have); }
      return 'ok';
    }
  } catch {}
  return 'update';
}
const scoreIds = j => [j.score, j.alt?.score].flatMap(sc => !sc ? [] : sc.kind === 'pdf' ? [sc.id] : sc.kind === 'images' ? sc.items.map(i => i.id) : []);
function refOf(j, id) {
  for (const t of j.tracks || []) { if (t.id === id) return t; for (const m of t.more || []) if (m.id === id) return m; }
  for (const sc of [j.score, j.alt?.score]) { if (sc?.kind === 'pdf' && sc.id === id) return sc; if (sc?.kind === 'images') for (const i of sc.items) if (i.id === id) return i; }
  return {};
}
// next: a run in Online storage is changing the song's key (admin.js, runRekey): either key may be the current one. j.k = the one that is.
async function fetchMap(key, v, k, next) {
  const r = await fetch(`${base()}/${key}?v=${encodeURIComponent(v || Date.now())}`, v ? {} : { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? tx('the piece is gone from the server') : tx('download failed ({status})', { status: r.status }));
  const raw = await r.json(); let j = raw;
  if (C.isSealed(raw)) {
    const ks = [k, next?.k].filter(Boolean); if (!ks.length) await C.readMap(raw);   // says that it is locked
    for (const [i, x] of ks.entries()) try { j = await C.readMap(raw, x); j.k = x; break; } catch (e) { if (i === ks.length - 1) throw e; }
  }
  seen(key, j);
  return j;
}
// The map is the song's source of truth; a playlist entry is only a copy and can be behind. Each map this
// device fetches anyway (update checks, Download songs, downloads) leaves its date here, and playlist rows
// show the later of the two. (No extra fetching for this.)
const seenMaps = () => P.ls.get('plMaps', {}) || {};
function seen(key, j) { const at = Date.parse(j.updated) || 0; if (!at) return; const m = seenMaps(); if (m[key]?.at === at && m[key]?.rev === j.rev) return; m[key] = { at, rev: j.rev || undefined }; P.ls.set('plMaps', m); }
// A file from the bucket, decrypted when its piece is sealed (k = the piece key).
async function getFile(key, k) {
  const r = await fetch(`${base()}/${key}`);
  if (!r.ok) throw new Error(r.status === 404 ? tx('a file is gone from the server') : tx('download failed ({status})', { status: r.status }));
  return k ? new Blob([await C.openBytes(k, await r.arrayBuffer())]) : r.blob();
}
// Audio of a sealed piece can't stream: it is fetched whole and decrypted in memory (kept for this visit).
const plain = new Map();
async function streamBlob(src, id) {
  const key = src?.files?.[id]; if (!key) return null;
  if (plain.has(key)) { const b = plain.get(key); plain.delete(key); plain.set(key, b); return b; }
  const b = await getFile(key, src.k);
  plain.set(key, b); while (plain.size > 6) plain.delete(plain.keys().next().value);
  return b;
}
// The files of a song on this device may have new names online (renamed or encrypted in Online storage) before this device
// fetched the playlist again. Called when a file is gone under the name it knows: reads the song's small map once more.
// Returns the updated src, or null when nothing changed there.
async function refreshSrc(pid) {
  const p = await P.idb.get('pieces', pid), s = p?.src;
  if (!s?.files || !/\.json$/.test(s.key || '') || !navigator.onLine) return null;
  const entry = saved().flatMap(x => P.ls.get('plCache.' + x.code, null)?.songs || []).find(x => x.key === s.key);   // it may have a new key by now
  const j = await fetchMap(s.key, null, s.k, entry).catch(() => null);
  if (!j?.files || !Object.keys(s.files).some(id => j.files[id] && j.files[id] !== s.files[id])) return null;
  const now = await P.idb.get('pieces', pid); if (!now) return null;
  now.src = { ...now.src, files: { ...s.files, ...j.files }, sizes: { ...s.sizes, ...j.sizes }, k: j.k };
  await P.idb.put('pieces', now);
  return now.src;
}
// Saves one audio file of a song on this device (p: its record, whose src is brought up to date when the file moved).
async function fetchOwn(p, id) {
  const get = () => fetchMedia({ files: p.src.files, tracks: p.tracks, k: p.src.k }, id);
  try { await get(); } catch (e) { const src = await refreshSrc(p.id); if (!src) throw e; p.src = src; const cur = P.current(); if (cur?.id === p.id) cur.src = src; await get(); }
}
// Media files have random names and never change (a new version gets a new name), so the browser may cache them.
async function fetchMedia(j, id) {
  if (await P.idb.get('media', id)) return;
  const key = j.files?.[id]; if (!key) throw new Error('a file is missing on the server');
  const ref = refOf(j, id), blob = plain.get(key) || await getFile(key, j.k), type = ref.type || blob.type || 'application/octet-stream';
  await P.idb.put('media', { id, name: ref.name || id, type, size: blob.size, added: Date.now(), blob: new Blob([blob], { type }) });
}
async function download(s, onProgress, opt) {
  let id;
  if (/\.zip$/.test(s.key)) {   // older uploads: one bundle per piece
    const r = await fetch(`${base()}/${s.key}?v=${encodeURIComponent(s.v || '')}`);
    if (!r.ok) throw new Error(r.status === 404 ? tx('the file is gone from the server') : tx('download failed ({status})', { status: r.status }));
    id = await P.importFile(new File([await r.blob()], (s.title || 'piece') + '.zip', { type: 'application/zip' }), false, true);
  } else {
    const j = await fetchMap(s.key, s.v, s.k, s.next);
    // Score now; audio streams when played. Parts saved offline before are refreshed if they changed.
    const prev = j.id ? await P.idb.get('pieces', j.id) : null, had = new Set();
    if (prev) for (const t of prev.tracks || []) if (await P.idb.get('media', t.id)) had.add(P.trackLabel(t));
    const ids = [...scoreIds(j), ...(j.tracks || []).filter(t => had.has(P.trackLabel(t))).flatMap(t => [t.id, ...(t.more || []).map(m => m.id)])];
    for (const [k, mid] of ids.entries()) { onProgress?.(k, ids.length); await fetchMedia(j, mid); }
    const { k, ...map } = j;
    id = await P.importFile(new File([JSON.stringify(map)], 'piece.json', { type: 'application/json' }), false, true, opt);
    const p = await P.idb.get('pieces', id); if (p) {
      // A copy that was kept may still use files the new version no longer lists.
      const was = (p.src?.k && await K.hide(p.src.k)) === k ? p.src : null;
      p.src = { key: s.key, files: { ...was?.files, ...j.files }, sizes: { ...was?.sizes, ...j.sizes }, k }; await P.idb.put('pieces', p); }
  }
  if (/\.zip$/.test(s.key)) { const p = await P.idb.get('pieces', id); if (p) { p.src = { key: s.key }; await P.idb.put('pieces', p); } }
  const v = songVers(); v[s.key] = s.v; P.ls.set('plSongs', v);
  return id;
}
// Per voice part: keep a copy on the device (for rehearsals without internet), or stream it when played.
async function offlineSheet(pid) {
  const p = await P.idb.get('pieces', pid); if (!p?.src?.files) return;
  const usedElsewhere = async id => (await P.idb.all('pieces')).some(x => x.id !== pid && [...(x.tracks || []).map(t => t.id), ...P.allScoreIds(x)].includes(id));
  const filesOf = t => [t.id, ...(t.more || []).map(m => m.id)];
  const tracks = await Promise.all(P.byVoice(p.tracks).filter(t => p.src.files[t.id]).map(async t => ({ t, size: p.src.sizes?.[t.id], saved: !!(await P.idb.get('media', t.id)) })));
  P.showSheet(tx('Available offline'), P.UI.Offline, { tracks, keep: async (t, on) => { for (const id of filesOf(t)) if (on) await fetchOwn(p, id); else if (!(await usedElsewhere(id))) await P.idb.del('media', id); } });
}

const scoreBytes = s => { const a = (s.tracks || []).reduce((x, t) => x + (t.size || 0), 0); return Math.max(0, (s.size || 0) - a); };

/* Audio saved with a download: the files of the parts the singer picks. Default: their part from Settings
   (with divisi) plus Tutti, the full mix. Each song's files can also be picked one by one. */
const isZip = s => /\.zip$/.test(s.key || '');
function dlCodes() {
  const d = P.ls.get('dlParts', null); if (Array.isArray(d)) return d;
  const old = P.ls.get('dlAudio', null);   // older choice: one part and "also the full mix"
  if (old) return [...(old.part ? [old.part] : []), ...(old.full ? ['F'] : [])];
  return P.sortParts([...P.myParts(), 'F']);
}
const wants = (codes, sel) => !!codes.length && (codes.some(c => sel.includes(c)) || P.partScore(codes, sel.filter(c => c !== 'F')) > 0);
// Audio files of a piece (a saved piece or a piece map): one entry per track, with all its files.
const trackFiles = (tracks, sizes) => P.byVoice(tracks || []).map(t => { const ids = [t.id, ...(t.more || []).map(m => m.id)]; return { id: t.id, label: P.trackLabel(t), codes: P.trackParts(t), ids, bytes: ids.reduce((a, id) => a + (sizes?.[id] || 0), 0) }; });
// A song's manifest (its piece map): tracks with voice parts and file sizes. Falls back to the playlist row.
async function songManifest(s) {
  if (isZip(s)) return null;
  try {
    const j = await fetchMap(s.key, s.v, s.k, s.next);
    return { tracks: trackFiles(j.tracks, j.sizes), score: scoreIds(j).reduce((a, id) => a + (j.sizes?.[id] || 0), 0) };
  } catch {
    const tracks = P.byVoice((s.tracks || []).map(t => ({ id: t.id, label: t.label ? P.trackLabel(t) : '', codes: P.trackParts({ parts: t.parts, label: t.label, name: '' }), ids: [t.id], bytes: t.size || 0 })), x => x.codes);
    return { tracks, score: scoreBytes(s) };
  }
}
// Fetches the chosen tracks (by track id) of a piece on this device.
async function saveAudio(pid, trackIds, onProgress) {
  const p = await P.idb.get('pieces', pid); if (!p?.src?.files) return;
  const ids = p.tracks.filter(t => trackIds.has(t.id)).flatMap(t => [t.id, ...(t.more || []).map(m => m.id)]).filter(id => p.src.files[id]);
  for (const [k, id] of ids.entries()) { onProgress?.(k, ids.length); await fetchOwn(p, id); }
}
// Downloads a song (score and map when new or changed) and the chosen tracks. pick: Set of track ids, or a voice part list.
async function getSong(s, st, pick, onProgress, opt) {
  const id = st === 'ok' ? s.id : await download(s, onProgress, opt);
  if (isZip(s)) return id;
  let ids = pick;
  if (Array.isArray(pick)) { const p = await P.idb.get('pieces', id); ids = new Set((p?.tracks || []).filter(t => wants(P.trackParts(t), pick)).map(t => t.id)); }
  await saveAudio(id, ids, onProgress);
  return id;
}

// Choose songs, voice parts and single files before downloading a playlist.
async function dlSheet(code, j) {
  const songs = j.songs || [], states = await Promise.all(songs.map(songState));
  P.showSheet(tx('Download songs'), P.UI.Download, { songs, states, cloud: { manifest: songManifest, editedHere, wants, parts: dlCodes, get: getSong, done: () => { P.renderLibrary(); P.checkMissing(); } } });
}

// Opens a playlist from a code or link: saves it in the library and unfolds it there.
async function openPlaylist(code) {
  P.toast(tx('Loading playlist…'), 1500);
  let j;
  try { j = await fetchPlaylist(code); }
  catch (e) {
    if (!e.locked) { P.toast(tx('Could not load the playlist: {message}', { message: e.message }), 5000); return; }
    j = await new Promise(res => askPassword(e.code, e.locked, res));
  }
  if (j._code && j._code !== code) { P.ls.set('playlists', saved().filter(x => x.code !== code)); try { localStorage.removeItem('pp.plCache.' + code); } catch {} code = j._code; }
  remember(code, j); setOpen(code, true);
  P.closeSheet();
  if (P.isOpen()) P.goLibrary();
  await P.renderLibrary();
  P.$('#pl-' + code)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return { code, j };
}
// Which playlists are unfolded in the library (kept per device).
const openSet = () => new Set(P.ls.get('plOpen', []));
function setOpen(code, on) { const s = openSet(); on ? s.add(code) : s.delete(code); P.ls.set('plOpen', [...s]); }
// Fresh lists are fetched once per visit; the cached copy shows meanwhile (and when offline).
const fresh = new Set();
// A playlist checked more than 15 minutes ago gets a ↻ button on its title row to check again by hand.
const CHECK_AFTER = 15 * 60e3;
// Settings › Advanced › "Check playlists for updates" (ls pp.plCheck). A check fetches only the small playlist
// file and shows the sync buttons; it never downloads or uploads songs (Dan: no automatic song transfers).
//   'never' – only by hand: ↻ button (always shown) and ⋮ Check for updates. A playlist never loaded is still fetched once.
//   'auto'  – default: every saved playlist when the app opens, then again every CHECK_AFTER while the app is
//             open and showing (also right away when coming back to the app after that long).
const checkMode = () => { const m = P.ls.get('plCheck'); return m === 'never' || m === 'tap' ? 'never' : 'auto'; };
function paintChecks() {
  const always = checkMode() === 'never';
  for (const [code, row] of rows) row.canCheck = always || Date.now() - (P.ls.get('plCache.' + code, null)?._at || 0) >= CHECK_AFTER;
}
// "Every 15 minutes": check the saved playlists whose last check is that old (not while the app is in the background).
function autoCheck() {
  if (!P || document.hidden || checkMode() !== 'auto' || !navigator.onLine) return;
  for (const { code } of saved()) {
    const at = P.ls.get('plCache.' + code, null)?._at || 0;
    if (Date.now() - at >= CHECK_AFTER && !locked.has(code)) { fresh.delete(code); refreshList(code).then(paintChecks); }
  }
}
setInterval(() => { paintChecks(); autoCheck(); }, 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { paintChecks(); autoCheck(); } });
// Fetches the list again now and says what came of it (up to date / N songs to update / offline).
// spin(on): the tapped button turns meanwhile.
async function checkNow(code, spin) {
  if (locked.has(code)) return unlockList(code);
  spin?.(true); fresh.delete(code);
  const r = await refreshList(code, 'check');
  spin?.(false);
  paintChecks();
  if (r !== 'ok') return;
  const { acts } = await songActions(P.ls.get('plCache.' + code, null)?.songs || []);
  const n = acts.filter(a => a === 'update' || a === 'conflict').length;
  P.toast(n ? txn('{n} songs have a newer version.', n) : tx('The playlist is up to date.'));
}

// ⋮ menu of a playlist.
const listMenu = (code, title) => [
  { text: tx('Download songs…'), go: async () => {
    if (locked.has(code)) return unlockList(code);
    const j = P.ls.get('plCache.' + code, null) || await fetchPlaylist(code).catch(e => { P.toast(tx('Could not load the playlist: {message}', { message: e.message }), 5000); });
    if (!j) return; if (j.offline) return P.toast(tx('You are offline.'));
    dlSheet(code, j);
  } },
  { text: tx('Check for updates'), go: () => checkRow(code) },
  ...(canUpload() ? [{ text: tx('Sync with the cloud…'), go: () => { location.href = 'admin.html#pl=' + encodeURIComponent(P.ls.get('plCache.' + code, null)?._code || code); } }] : []),
  ...(P.advancedUI() ? [{ text: tx('View JSON'), go: () => P.inspectSheet('k:pp.plCache.' + code) }] : []),
  { text: tx('Copy code'), go: async () => { try { await navigator.clipboard.writeText(code); P.toast(tx('Copied “{code}”.', { code })); } catch { P.toast(tx('Code: {code}', { code }), 6000); } } },
  { text: tx('Remove from this device'), danger: true, go: () => forgetAsk(code, title) }];
const checkRow = code => checkNow(code, on => { const row = rows.get(code); if (row) row.checking = on; });

// Song titles of an unfolded playlist, under its title. Tap: open, or download (score + your part) when not on the device.
// Two fills of the same list can overlap (start, a check, a sync finishing): only the latest one shows.
const fillGen = new WeakMap();
async function fillSongs(code) {
  const row = rows.get(code); if (!row) return;
  const gen = (fillGen.get(row) || 0) + 1; fillGen.set(row, gen);
  const j = P.ls.get('plCache.' + code, null), songs = j?.songs || [], stale = staleList(code);
  const { states, acts } = await songActions(songs, stale), upd = await Promise.all(songs.map(songDate));
  if (fillGen.get(row) !== gen) return;
  row.locked = locked.has(code); row.note = j?.note || ''; row.empty = !j ? tx('Loading…') : songs.length ? '' : tx('This playlist is empty for now.');
  row.songs = songs.map((s, i) => {
    const x = new P.UI.ListedSong({ title: s.title || tx('Untitled'), note: s.note, updated: P.updText(upd[i]) });
    x.missing = states[i] === 'new'; x.action = acts[i];
    const get = async () => {
      if (j.offline || !navigator.onLine) return P.toast(tx('You are offline.'));
      x.progress = tx('Loading…');
      const prog = (k, n) => { x.progress = tx('{k} of {n}…', { k: k + 1, n }); };
      try { if (x.missing ? await getSong(s, 'new', dlCodes(), prog) : await pullSong(s, prog, true)) P.toast(tx('“{title}” is ready.', { title: s.title })); }
      catch (e) { P.toast(tx('Could not download: {message}', { message: e.message }), 5000); }
      const state = await songState(s); x.action = await syncAction(s, state, staleList(code)); x.missing = state === 'new'; x.progress = null;
      paintHead(code); P.checkMissing(); P.renderPieceList();
    };
    x.open = () => x.missing ? get() : P.openPiece(s.id);
    // One sync button: download a newer version, upload changes made here, or choose when both changed.
    x.sync = () => x.action === 'upload' ? uploadHere([s.id]) : x.action === 'unknown' ? checkNow(code, on => { x.checking = on; }) : get();
    return x;
  });
  if (songs.length) paintHead(code, { states, acts });
}
// Entries from older uploads have no date: use the one of this device's copy of that version, when it has one.
// The date shown is the playlist version's, except when this device's copy of it was changed since: then the copy's,
// which is what opens on a tap (it was showing the older online date after an edit here).
async function songDate(s) {
  const lp = await P.idb.get('pieces', s.id).catch(() => null);
  const mine = lp && (lp.src?.key === s.key || lp.pub?.key === s.key) ? lp : null;
  const on = Math.max(typeof s.updated === 'number' ? s.updated : Date.parse(s.updated) || 0, seenMaps()[s.key]?.at || 0);
  if (mine && (PPF.edited(mine, P.mapJSON(mine)) === true || changedHere(mine, s)) && (mine.updated || 0) > on) return mine.updated;
  return on || (mine ? (lp.src?.key === s.key ? lp.sync?.at : lp.pub.up) : null);
}
// The playlist title's sync button: one action for all songs that need the same one; mixed -> a sheet listing them.
async function paintHead(code, known) {
  const row = rows.get(code); if (!row) return;
  const songs = P.ls.get('plCache.' + code, null)?.songs || [], { acts } = known || await songActions(songs, staleList(code));
  const todo = songs.map((s, i) => ({ s, a: acts[i] })).filter(x => x.a), n = todo.length, kinds = [...new Set(todo.map(x => x.a))];
  if (!n) { row.sync = null; return; }
  const a = kinds.length === 1 ? kinds[0] : 'mixed';
  const label = a === 'update' ? txn('Update {n} songs', n) : a === 'upload' ? txn('Upload {n} changed songs', n)
    : a === 'conflict' ? txn('{n} songs changed here and in the playlist', n) : a === 'unknown' ? txn('{n} songs changed here. Check online first', n) : txn('{n} songs to sync', n);
  row.sync = { action: a, label, n, go: () => runAll(code, todo, a, row) };
}
async function runAll(code, todo, a, row) {
  if (todo.some(x => x.a === 'unknown')) return checkNow(code, on => { row.syncChecking = on; });   // first find out what changed online
  if (a === 'mixed') return syncSheet(code, todo);
  if (a === 'upload') return uploadHere(todo.map(x => x.s.id));
  row.syncing = true;
  let ok = 0;
  for (const x of todo) {
    try { if (await pullSong(x.s)) ok++; }
    catch (e) { P.toast(tx('Could not download: {message}', { message: e.message }), 5000); if (!navigator.onLine) break; }
  }
  row.syncing = false;
  if (ok) P.toast(txn('{n} songs are up to date.', ok));
  await afterSync(code);
}
async function afterSync(code) {
  if (rows.get(code)?.open) await fillSongs(code); else await paintHead(code);
  P.checkMissing(); P.renderPieceList();
}
// Mixed actions: each song with its own button; uploads can go together.
function syncSheet(code, songs) {
  P.showSheet(tx('Sync songs'), P.UI.SyncSongs, { songs, upload: uploadHere, pull: async s => {
    let ok = false;
    try { ok = await pullSong(s, null, true); if (ok) P.toast(tx('“{title}” is ready.', { title: s.title })); }
    catch (e) { P.toast(tx('Could not download: {message}', { message: e.message }), 5000); }
    await afterSync(code); return ok;
  } });
}
function unlockList(code) {
  const env = locked.get(code); if (!env) return refreshList(code, true);
  askPassword(code, env, () => { fresh.delete(code); refreshList(code); P.renderLibrary(); });
}
async function refreshList(code, loud) {
  let res;
  // "Never": automatic calls (start, unfold) use the saved copy; a playlist never fetched is still loaded once.
  if (!loud && checkMode() === 'never' && P.ls.get('plCache.' + code, null)) fresh.add(code);
  if (!fresh.has(code)) {
    fresh.add(code);
    if (!P.ls.get('plCache.' + code, null)) await fillSongs(code);
    try {
      const was = P.ls.get('plCache.' + code, null)?._lock, j = await fetchPlaylist(code);
      if (!j.offline && !!was !== !!j._lock) setTimeout(() => P.renderLibrary(), 0);   // the password was added or removed: redraw the 🔒
      if (j.title) { const l = saved(), x = l.find(y => y.code === code); if (x && x.title !== j.title) { x.title = j.title; P.ls.set('playlists', l); const row = rows.get(code); if (row) row.title = j.title; } }
      if (j.offline) fresh.delete(code);   // try again on the next unfold or check
      if (loud && loud !== 'edit' && (j.offline || loud !== 'check')) P.toast(j.offline ? tx('You are offline. This is the list from your last visit.') : tx('The playlist is up to date.'));
      res = j.offline ? 'offline' : 'ok';
    } catch (e) {
      if (e.locked) { locked.set(code, e.locked); if (loud && loud !== 'edit') { unlockList(code); return 'locked'; } }
      else { fresh.delete(code); if (loud && loud !== 'edit') P.toast(tx('Could not load the playlist: {message}', { message: e.message }), 5000); }
      res = 'error';
    }
  }
  await fillSongs(code);
  return res;
}

function codeSheet() {
  P.showSheet(tx('Playlists'), P.UI.OpenPlaylist, { create: () => newLocalSheet(), open: async raw => {
    const c = cleanCode(raw), src = (raw.match(/[#&]src=([^&#\s]+)/) || [])[1];
    if (src) P.ls.set('mediaBase', decodeURIComponent(src));
    const k = raw.match(/[#&]k=([A-Za-z0-9_-]{43})(?:[&\s]|$)/);
    if (k && PL_RE.test(c)) await K.set(c, { key: k[1].replace(/-/g, '+').replace(/_/g, '/') + '=' }, true);
    if (!PL_RE.test(c)) return tx('That code doesn’t look right. Check it with the person who gave it to you.');
    await openPlaylist(c);
  } });
}

// Marks a playlist as worked on now, so it moves up in the library.
function touch(code) { const l = saved(), x = l.find(y => y.code === code); if (x) { x.used = Date.now(); P.ls.set('playlists', l); } }
// The rows of the library's playlists (src/ui/rows.svelte.ts): saved ones by code, the ones made here by LOPEN(id).
const rows = new Map(), localRows = new Map();
// The library is one list, newest work on top (Dan 2026-12-16). A playlist counts as worked on when it was
// added or unfolded, or when one of its songs was.
function placePlaylists() {
  const tOf = new Map((P.UI.library.songs || []).map(x => [x.p.id, x.t])), last = ids => Math.max(0, ...ids.map(id => tOf.get(id) || 0));
  const of = new Map((P.UI.library.songs || []).map(x => [x.p.id, x])), held = (row, ids) => { row.size = (ids || []).reduce((n, id) => n + (of.get(id)?.size || 0), 0); row.stored = !!ids && ids.every(id => of.get(id)?.stored); };   // for the library's order and filter
  for (const x of saved()) { const row = rows.get(x.code); if (row) { const l = P.ls.get('plCache.' + x.code, null)?.songs, ids = (l || []).map(s => s.id); row.t = Math.max(x.used || 0, last(ids)); held(row, l && ids); } }
  for (const x of localPls()) { const row = localRows.get(LOPEN(x.id)); if (row) { row.t = Math.max(x.used || x.updated || 0, last(x.songs)); held(row, x.songs.filter(id => of.has(id))); } }
  P.UI.library.lists = [...rows.values(), ...localRows.values()].sort((a, b) => b.t - a.t);
}
// The rows of a kind, in the order of the stored playlists; a row stays the same one while its playlist is there.
function keepRows(map, keys, make) { const was = new Map(map); map.clear(); for (const k of keys) map.set(k, was.get(k) || make(k)); }
async function renderPlaylists() {
  if (!P.$('#plBtn')) {
    const btn = P.h('button', { class: 'btn', id: 'plBtn' }, tx('Playlists'));
    P.$('.lib-actions').append(btn); btn.onclick = codeSheet; P.$('#importBtn').textContent = tx('Open file');
  }
  const list = saved(), locals = localPls();
  const pieces = locals.length ? new Map((await listable()).map(p => [p.id, p])) : new Map();
  const open = openSet();
  keepRows(rows, list.map(x => x.code), code => Object.assign(new P.UI.Playlist('pl-' + code), {
    toggle() { this.open = !this.open; setOpen(code, this.open); if (this.open) { touch(code); refreshList(code).then(paintChecks); } },
    menu() { return listMenu(code, this.title); }, check: () => checkRow(code), unlock: () => unlockList(code) }));
  for (const x of list) {
    const row = rows.get(x.code), c = P.ls.get('plCache.' + x.code, null), n = c?.songs?.length;
    row.title = x.title; row.open = open.has(x.code); row.meta = n != null ? (c._lock ? '🔒 ' : '') + txn('{n} songs', n) : '';
  }
  keepRows(localRows, locals.map(x => LOPEN(x.id)), key => new P.UI.Playlist('lpl-' + key.slice(6), true));
  for (const pl of locals) paintLocal(localRows.get(LOPEN(pl.id)), pl, pieces, open.has(LOPEN(pl.id)));
  placePlaylists(); P.UI.flushSync();
  // "Every 15 minutes" also checks folded playlists once on start. Open playlists paint the head when their songs are listed.
  for (const x of list) open.has(x.code) || (checkMode() === 'auto' && !fresh.has(x.code)) ? refreshList(x.code).then(paintChecks) : paintHead(x.code);
  paintChecks();
}

/* ---------------- Playlists made on this device (Dan 2026-12-16) ----------------
   pp.localPls = [{ id, title, songs: [piece ids], notes?: { pieceId: text }, updated }]. Nothing is uploaded and there is no code.
   Online storage (admin.html#localpl=<id>) can upload one: it then becomes a playlist with a code. */
const localPls = () => P.ls.get('localPls', []);
const localPl = id => localPls().find(x => x.id === id);
function putLocal(pl) {
  const l = localPls(), i = l.findIndex(x => x.id === pl.id);
  pl.updated = Date.now(); i < 0 ? l.push(pl) : (l[i] = pl); P.ls.set('localPls', l);
}
const LOPEN = id => 'local:' + id;   // its unfolded state, in pp.plOpen next to the codes
// Pieces that can go in a playlist (not the example piece, which can't be uploaded).
const listable = async () => (await P.idb.all('pieces')).filter(p => !p.demo);
function newLocalSheet(addId) {
  P.showSheet(tx('New playlist'), P.UI.NewPlaylist, { create: async title => {
    const pl = { id: 'lp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, songs: addId ? [addId] : [] };
    putLocal(pl); setOpen(LOPEN(pl.id), true);
    P.closeSheet(); await P.renderLibrary();
    if (addId) P.toast(tx('Added to “{title}”.', { title })); else localSongsSheet(pl.id);
  } });
}
async function localSongsSheet(id) {
  const all = await listable(), pl = localPl(id); if (!pl) return;
  P.showSheet(pl.title || tx('Playlist'), P.UI.PlaylistSongs, { ids: pl.songs, all, notes: pl.notes, edit: (pid, title) => localNoteSheet(id, pid, title), save: ids => {
    const pl = localPl(id); if (!pl) return P.closeSheet();
    pl.songs = ids; for (const k of Object.keys(pl.notes || {})) if (!ids.includes(k)) delete pl.notes[k];
    if (pl.notes && !Object.keys(pl.notes).length) delete pl.notes; putLocal(pl); P.renderLibrary();
  } });
}
// A note for one song in a playlist made here (pl.notes[pieceId]).
function localNoteSheet(id, pid, title) {
  const back = () => localSongsSheet(id), was = localPl(id);
  P.showSheet(title, P.UI.PlaylistNote, { list: was?.title || '', note: was?.notes?.[pid] || '', back, save: v => {
    const pl = localPl(id); if (!pl) return P.closeSheet();
    pl.notes = { ...(pl.notes || {}) };
    if (v) pl.notes[pid] = v.slice(0, 4000); else delete pl.notes[pid];
    if (!Object.keys(pl.notes).length) delete pl.notes;
    putLocal(pl); P.renderLibrary(); back();
  } });
}
// Notes other playlists on this device give a song: [{ from: playlist title, text }].
function songNotes(p) {
  if (!p || !P) return [];
  const keys = [p.src?.key, p.pub?.key].filter(Boolean), out = [];
  for (const { code } of saved()) {
    const j = P.ls.get('plCache.' + code, null), s = (j?.songs || []).find(x => x.id === p.id || keys.includes(x.key));
    if (s?.note) out.push({ from: j.title || code, text: s.note });
  }
  for (const pl of localPls()) if (pl.songs.includes(p.id) && pl.notes?.[p.id]) out.push({ from: pl.title, text: pl.notes[p.id] });
  return out;
}
// Piece ⋮ menu › Add to playlist….
function addToPlaylist(p) {
  if (!localPls().length) return newLocalSheet(p.id);
  P.showSheet(tx('Add to playlist'), P.UI.AddToPlaylist, { title: p.title || tx('Untitled'), create: () => newLocalSheet(p.id), lists: localPls().map(x => ({ id: x.id, title: x.title, n: x.songs.length, on: x.songs.includes(p.id) })), toggle: (id, on) => {
    const pl = localPl(id); if (!pl) return;
    pl.songs = on ? [...pl.songs, p.id] : pl.songs.filter(x => x !== p.id); putLocal(pl); P.renderLibrary();
  } });
}
const localMenu = pl => [
  { text: tx('Songs…'), go: () => localSongsSheet(pl.id) },
  { text: tx('Rename'), go: () => { const t = (prompt(tx('Playlist name'), pl.title) || '').trim(); if (!t || t === pl.title) return; pl.title = t; putLocal(pl); P.renderLibrary(); } },
  ...(isAdmin() ? [{ text: tx('Upload to online storage…'), go: () => uploadLocal(pl.id) }] : []),
  ...(P.advancedUI() ? [{ text: tx('View JSON'), go: () => P.inspectSheet('k:pp.localPls') }] : []),
  { text: tx('Delete playlist'), danger: true, go: () => P.showSheet(pl.title, P.UI.Confirm, { title: tx('Delete this playlist?'), sub: tx('Its songs stay on this device.'), yes: tx('Delete'), danger: true, go: () => {
    P.ls.set('localPls', localPls().filter(x => x.id !== pl.id)); setOpen(LOPEN(pl.id), false); P.closeSheet(); P.renderLibrary(); P.toast(tx('Playlist deleted.'));
  } }) }];
const uploadLocal = id => { location.href = 'admin.html#localpl=' + encodeURIComponent(id); };
// Library row of a playlist made here: same look as a shared one, with "On this device" instead of a code.
function paintLocal(row, pl, pieces, open) {
  const songs = pl.songs.map(x => pieces.get(x)).filter(Boolean);
  row.title = pl.title; row.open = open; row.meta = tx('On this device') + ' · ' + txn('{n} songs', songs.length);
  row.empty = songs.length ? '' : tx('No songs yet. Tap to add songs.');
  row.songs = songs.map(p => new P.UI.ListedSong({ title: p.title || tx('Untitled'), note: pl.notes?.[p.id], updated: P.updText(p.updated), open: () => P.openPiece(p.id) }));
  row.add = () => localSongsSheet(pl.id); row.menu = () => localMenu(localPl(pl.id) || pl); row.upload = isAdmin() ? () => uploadLocal(pl.id) : undefined;
  row.toggle = () => {
    row.open = !row.open; setOpen(LOPEN(pl.id), row.open);
    if (row.open) { const l = localPls(), y = l.find(z => z.id === pl.id); if (y) { y.used = Date.now(); P.ls.set('localPls', l); } }
  };
}

/* ---------------- Wiring ---------------- */
function fromHash() {
  const m = location.hash.match(/[#&]pl=([a-z0-9-]+)/); const src = location.hash.match(/[#&]src=([^&]+)/);
  if (src) try { P.ls.set('mediaBase', decodeURIComponent(src[1])); } catch {}
  if (/[#&]admin\b/.test(location.hash)) { location.replace('admin.html'); return; }
  const dl = /[#&]dl=1\b/.test(location.hash);   // from the Publishing page: open the Download songs sheet too
  // A link with the password in it (#…&k=): the key made from the password, kept on this device. Never sent to the server.
  const k = location.hash.match(/[#&]k=([A-Za-z0-9_-]{43})(?:&|$)/);
  if (m && k) K.set(m[1], { key: k[1].replace(/-/g, '+').replace(/_/g, '/') + '=' }, true);
  if (m) { history.replaceState(null, '', location.pathname); openPlaylist(m[1]).then(r => { if (dl && r?.j && !r.j.offline) dlSheet(r.code, r.j); }); }
}

// "View JSON" (Inspect data): the version online, fetched only when asked. Nothing is saved.
async function onlineMap(key, k) {
  const r = await fetch(`${base()}/${key}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? tx('the piece is gone from the server') : tx('download failed ({status})', { status: r.status }));
  const raw = await r.json();
  return C.isSealed(raw) && !k ? raw : C.readMap(raw, k);   // sealed and no key here: the encrypted file as it is
}
async function onlinePlaylist(code) {
  const r = await fetch(`${base()}/pl/${code}.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 || r.status === 403 ? tx('no playlist has that code') : tx('the server answered {status}', { status: r.status }));
  const raw = await r.json();
  if (!C.isLocked(raw)) return raw;
  const k = await K.get(code, raw.lock.salt); if (!k) return raw;   // no password here: the encrypted file as it is
  return { ...await C.openPlaylist(raw, k.key), _note: tx('Encrypted online; shown opened with the password saved on this device.') };
}

// Dan 2026-12-13: after editing a playlist song, check its playlists online when going back to the library,
// so the button can say upload (only changed here), sync (changed online too) or download. Only the small
// playlist files are fetched (and song maps whose version changed); no song is downloaded or uploaded.
function recheck(keys) {
  if (!navigator.onLine || !keys.length) return;
  for (const { code } of saved()) {
    if (locked.has(code) || !(P.ls.get('plCache.' + code, null)?.songs || []).some(s => keys.includes(s.key))) continue;
    fresh.delete(code); refreshList(code, 'edit').then(paintChecks);   // quiet: no toast when offline (the ⚠ shows instead)
  }
}

window.PPX = {
  settingsChanged() { paintChecks(); autoCheck(); },
  recheck, offlineSheet, saveAudio, addToPlaylist, songNotes, onlineMap, onlinePlaylist, isAdmin: () => isAdmin(),
  mediaUrl: k => base() + '/' + k, streamBlob, refreshSrc,
  // Settings › Advanced: the link to Online storage, and how often to check playlists.
  settings: { isAdmin, checkMode, setCheckMode: m => { P.ls.set('plCheck', m); paintChecks(); autoCheck(); } },
  start() {
    P = window.PP;
    const orig = P.renderLibrary;
    P.renderLibrary = async () => { if (await orig() !== false) await renderPlaylists(); };
    P.onLibrary = placePlaylists;   // a songs-only redraw (renderPieceList, or app.js itself) keeps the playlist rows
    K.tidy();
    renderPlaylists();
    fromHash();
    window.addEventListener('hashchange', fromHash);
    // Opening .ppro / .zip / .msf files with the installed app (desktop Chrome and Edge).
    if ('launchQueue' in window) launchQueue.setConsumer(async lp => { if (lp.files?.length) dispatchEvent(new Event('pp-file-opened')); P.openFiles(await Promise.all((lp.files || []).map(fh => fh.getFile()))); });
  },
};
})();
