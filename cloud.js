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
// One sync button per song (and per playlist), Dan 2026-12-13: newer online -> download arrow, changed here ->
// upload arrow, both -> sync arrows, changed here but the list wasn't checked lately -> ⚠ (tap: check online first).
const ICONS = {
  update: '<path d="M12 4v11M7 10l5 5 5-5M5 15v4h14v-4"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5M5 15v4h14v-4"/>',
  conflict: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8M20 3v5h-5M20 12a8 8 0 0 1-13.7 5.7L4 16M4 21v-5h5"/>',
  unknown: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  check: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
};
const syncIcon = a => { const d = document.createElement('span'); d.className = 'up-ic'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + ICONS[a] + '</svg>'; return d; };
const SYNC_LABEL = {
  update: t => tx('Update “{title}”', { title: t }),
  upload: t => tx('Upload changes to “{title}”', { title: t }),
  conflict: t => tx('“{title}” changed here and in the playlist: choose a version', { title: t }),
  unknown: t => tx('“{title}” changed here. Check online first', { title: t }),
};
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
// ask: one song at a time. On a device that can upload, the playlist's version can also be replaced with mine.
async function pullSong(s, onProgress, ask) {
  if (!navigator.onLine) throw new Error(tx('You are offline.'));
  const lp = await P.idb.get('pieces', s.id), own = ownCopy(lp, s);
  if (ask && own) {
    // An unchanged copy would just take the playlist's version: ask here (a changed one gets the Two versions sheet anyway).
    const ed = PPF.edited(lp, P.mapJSON(lp));
    if (ed === false) {
      const r = await PPF.twoVersions({ title: lp.title, intro: tx('The playlist has another version of this song.'),
        mine: { title: tx('Mine, on this device'), label: tx('Upload mine, replace online'), at: lp.updated },
        other: { title: tx('The playlist’s'), label: tx('Use the playlist’s'), at: s.updated }, primary: 'other' });
      if (!r) return false;
      if (r.pick === 'mine') { uploadMine(s, lp.title); return false; }
    }
  }
  try { await getSong(s, 'update', dlCodes(), onProgress, { offerUpload: own }); return true; }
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

/* Password-protected playlists. The key made from the password (never the password) is kept per playlist:
   for this visit only (sessionStorage), or on this device when the singer ticks "Remember". */
const keyStores = () => [localStorage, sessionStorage];
function plKey(code, salt) {
  for (const st of keyStores()) { try { const k = JSON.parse(st.getItem('pp.plKey.' + code)); if (k?.key && (!salt || !k.salt || k.salt === salt)) return k; } catch {} }
  return null;
}
function saveKey(code, k, keep) {
  forgetKey(code);
  try { (keep ? localStorage : sessionStorage).setItem('pp.plKey.' + code, JSON.stringify({ salt: k.salt, key: k.key })); } catch {}
}
function forgetKey(code) { for (const st of keyStores()) try { st.removeItem('pp.plKey.' + code); } catch {} }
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
      const k = plKey(code, j.lock.salt) || (first !== code ? plKey(first, j.lock.salt) : null);
      if (!k) throw lockedErr(code, j);
      const salt = j.lock.salt;
      try { j = await C.openPlaylist(j, k.key); } catch { forgetKey(code); if (first !== code) forgetKey(first); throw lockedErr(code, j); }
      if (!plKey(code, salt) || !k.salt) saveKey(code, { ...k, salt }, !!(localStorage.getItem('pp.plKey.' + first) || localStorage.getItem('pp.plKey.' + code)));
      j._lock = true;
    }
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
  const pw = P.h('input', { type: 'password', id: 'plPw', name: 'password', autocomplete: 'current-password', autocapitalize: 'off', spellcheck: 'false' });
  const keep = P.h('input', { type: 'checkbox', id: 'plPwKeep' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0', role: 'alert' });
  const go = P.h('button', { class: 'btn primary', type: 'submit' }, tx('Open'));
  const run = async () => {
    if (!pw.value) { pw.focus(); return; }
    go.disabled = true; go.textContent = tx('Checking…'); err.textContent = '';
    try {
      const key = await C.passKey(pw.value, env.lock.salt, env.lock.iter);
      const j = await C.openPlaylist(env, key);
      saveKey(code, { salt: env.lock.salt, key }, keep.checked);
      await PPF.pw.store(code, pw.value, j.title ? j.title + ' · ' + code : code);   // one entry per playlist in the password manager
      j._code = code; j._lock = true; j._at = Date.now(); P.ls.set('plCache.' + code, j); fresh.add(code); locked.delete(code);
      P.closeSheet(); then?.(j);
    } catch (e) {
      err.textContent = e.wrongKey ? tx('Wrong password. Check it with the person who gave you the code.') : e.message;
      go.disabled = false; go.textContent = tx('Open'); pw.select();
    }
  };
  P.openSheet(tx('Password needed'),
    P.h('p', { class: 'muted', style: 'margin:0' }, tx('This playlist is protected with a password. Your director or section leader gives it to you with the code.')),
    PPF.pw.form([PPF.pw.hiddenUser(code),
      P.h('div', { class: 'field' }, P.h('label', { for: 'plPw' }, tx('Password')), pw), err,
      P.h('label', { class: 'opt', for: 'plPwKeep', style: 'cursor:pointer' }, P.h('div', null, P.h('b', null, tx('Remember on this device')), P.h('span', { class: 'muted' }, tx('Otherwise the app asks again after you close it, before it checks for updates.'))), keep),
      go], run));
  setTimeout(() => pw.focus(), 50);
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
  const songs = await ownSongs(code, j);
  await P.removePieces(songs.map(p => p.id));
  P.ls.set('playlists', saved().filter(x => x.code !== code));
  try { localStorage.removeItem('pp.plCache.' + code); } catch {}
  forgetKey(code); locked.delete(code);
  P.closeSheet(); P.renderLibrary();
  P.toast(songs.length ? txn('Removed the playlist and its {n} songs from this device.', songs.length) : tx('Removed the playlist from this device.'));
}
async function forgetAsk(code, j, btn) {
  const songs = await ownSongs(code, j);
  btn.replaceWith(P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Remove this playlist?')),
    P.h('span', { class: 'muted' }, songs.length ? txn('Its {n} songs ({titles}) are also removed from this device, with audio and scores. You can open the playlist again with its code.', songs.length, { titles: songs.map(p => p.title).join(', ') }) : tx('You can open it again with its code.'))),
    P.h('button', { class: 'btn danger', onclick: () => forget(code, j) }, tx('Remove'))));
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
    const j = await fetchMap(s.key, s.v, s.k);
    if (j.id === have.id && !PPF.newer(have, j)) {
      const v = songVers(); v[s.key] = s.v; P.ls.set('plSongs', v);
      // Same version, but its files may have moved (e.g. the playlist got a password): stream from the new ones.
      if (have.src?.key === s.key && j.files && (JSON.stringify(have.src.files) !== JSON.stringify(j.files) || have.src.k !== s.k)) { have.src = { ...have.src, files: j.files, sizes: j.sizes, k: s.k }; await P.idb.put('pieces', have); }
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
async function fetchMap(key, v, k) {
  const r = await fetch(`${base()}/${key}?v=${encodeURIComponent(v || Date.now())}`, v ? {} : { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? tx('the piece is gone from the server') : tx('download failed ({status})', { status: r.status }));
  const j = await C.readMap(await r.json(), k);
  if (k) j.k = k;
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
  const j = await fetchMap(s.key, null, s.k).catch(() => null);
  if (!j?.files || !Object.keys(s.files).some(id => j.files[id] && j.files[id] !== s.files[id])) return null;
  const now = await P.idb.get('pieces', pid); if (!now) return null;
  now.src = { ...now.src, files: { ...s.files, ...j.files }, sizes: { ...s.sizes, ...j.sizes } };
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
    const j = await fetchMap(s.key, s.v, s.k);
    // Score now; audio streams when played. Parts saved offline before are refreshed if they changed.
    const prev = j.id ? await P.idb.get('pieces', j.id) : null, had = new Set();
    if (prev) for (const t of prev.tracks || []) if (await P.idb.get('media', t.id)) had.add(P.trackLabel(t));
    const ids = [...scoreIds(j), ...(j.tracks || []).filter(t => had.has(P.trackLabel(t))).flatMap(t => [t.id, ...(t.more || []).map(m => m.id)])];
    for (const [k, mid] of ids.entries()) { onProgress?.(k, ids.length); await fetchMedia(j, mid); }
    const { k, ...map } = j;
    id = await P.importFile(new File([JSON.stringify(map)], 'piece.json', { type: 'application/json' }), false, true, opt);
    const p = await P.idb.get('pieces', id); if (p) {
      // A copy that was kept may still use files the new version no longer lists.
      const was = p.src?.k === s.k ? p.src : null;
      p.src = { key: s.key, files: { ...was?.files, ...j.files }, sizes: { ...was?.sizes, ...j.sizes }, k: s.k }; await P.idb.put('pieces', p); }
  }
  if (/\.zip$/.test(s.key)) { const p = await P.idb.get('pieces', id); if (p) { p.src = { key: s.key }; await P.idb.put('pieces', p); } }
  const v = songVers(); v[s.key] = s.v; P.ls.set('plSongs', v);
  return id;
}
// Per voice part: keep a copy on the device (for rehearsals without internet), or stream it when played.
async function offlineSheet(pid) {
  const p = await P.idb.get('pieces', pid); if (!p?.src?.files) return;
  const list = P.h('div', { class: 'alist' });
  const usedElsewhere = async id => (await P.idb.all('pieces')).some(x => x.id !== pid && [...(x.tracks || []).map(t => t.id), ...P.allScoreIds(x)].includes(id));
  for (const t of P.byVoice(p.tracks)) {
    const key = p.src.files[t.id]; if (!key) continue;
    const cb = P.h('input', { type: 'checkbox', id: 'off-' + t.id });
    cb.checked = !!(await P.idb.get('media', t.id));
    const meta = P.h('span', { class: 'muted' });
    const paint = () => { meta.textContent = [p.src.sizes?.[t.id] ? P.fmtSize(p.src.sizes[t.id]) : null, cb.checked ? tx('Saved on this device') : tx('Plays from the internet')].filter(Boolean).join(' · '); };
    cb.onchange = async () => {
      cb.disabled = true;
      try {
        if (cb.checked) { meta.textContent = tx('Saving…'); for (const mid of [t.id, ...(t.more || []).map(m => m.id)]) await fetchOwn(p, mid); }
        else for (const mid of [t.id, ...(t.more || []).map(m => m.id)]) if (!(await usedElsewhere(mid))) await P.idb.del('media', mid);
      } catch (e) { cb.checked = !cb.checked; P.toast(tx('Could not save: {message}', { message: e.message }), 5000); }
      cb.disabled = false; paint(); P.checkMissing(); if (!P.isOpen()) P.renderPieceList?.();
    };
    paint();
    list.append(P.h('label', { class: 'opt', for: 'off-' + t.id, style: 'cursor:pointer' }, P.h('div', null, P.h('b', { text: P.trackLabel(t) }), meta), cb));
  }
  P.openSheet(tx('Available offline'), list,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Parts play from the internet when you start them. Tick a part to keep it on this device, so it also plays without a connection.')));
}

// Size of what a download fetches: the score (audio streams when played). Older zip uploads include everything.
function dlSize(s) {
  if (!s.size) return null;
  const audio = (s.tracks || []).reduce((a, t) => a + (t.size || 0), 0);
  return s.size - audio > 20000 ? P.fmtSize(s.size - audio) : null;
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
    const j = await fetchMap(s.key, s.v, s.k);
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
async function dlSheet(code, j, states) {
  const songs = j.songs || [];
  let sel = dlCodes(), busy = false;
  const chips = P.h('div');
  const list = P.h('div', { class: 'alist' }, P.h('p', { class: 'muted' }, tx('Reading the songs…')));
  const go = P.h('button', { class: 'btn primary' }), all = P.h('button', { class: 'btn' });
  P.openSheet(tx('Download songs'), P.h('div', { class: 'field' }, P.h('label', null, tx('Voice parts')), chips), list, go, all,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Saved audio plays without a connection. Other parts still play from the internet. Change this later per piece in ⓘ › Available offline.')));
  const man = await Promise.all(songs.map(songManifest));
  const onDev = await Promise.all(man.map(async m => new Set(m ? (await Promise.all(m.tracks.map(async t => (await P.idb.get('media', t.id)) ? t.id : null))).filter(Boolean) : [])));
  // Per song: null = follow the voice parts; per file: Map track id -> picked by hand.
  const songPick = songs.map(() => null), filePick = songs.map(() => new Map());
  const open = new Set(), edited = await Promise.all(songs.map(editedHere));
  const fileOn = (i, t) => onDev[i].has(t.id) || (filePick[i].has(t.id) ? filePick[i].get(t.id) : wants(t.codes, sel));
  const needs = i => {
    const s = songs[i], m = man[i], score = states[i] !== 'ok';
    if (!m) return { score, files: [], bytes: score ? s.size || 0 : 0 };
    const files = m.tracks.filter(t => fileOn(i, t) && !onDev[i].has(t.id));
    return { score, files, bytes: (score ? m.score : 0) + files.reduce((a, t) => a + t.bytes, 0) };
  };
  const songOn = i => songPick[i] ?? (() => { const n = needs(i); return n.score || n.files.length > 0; })();
  const size = b => b > 20000 ? P.fmtSize(b) : null;
  const paintChips = () => {
    const have = P.sortParts(man.flatMap(m => m ? m.tracks.flatMap(t => t.codes) : []));
    const codes = have.length ? have : ['S', 'A', 'T', 'B', 'F'];
    chips.replaceChildren(P.voicePicker({ value: sel, mode: 'many', div: true, have: codes, extra: ['F', 'P'].filter(c => codes.includes(c)), label: tx('Voice parts to download'), onChange: v => {
      if (busy) return paintChips(); sel = v; P.ls.set('dlParts', sel);
      filePick.forEach(f => f.clear()); songPick.fill(null); paint(false);
    } }));
  };
  const paint = (withChips = true) => {
    if (withChips) paintChips();
    list.replaceChildren(...songs.map((s, i) => {
      const m = man[i], n = needs(i), on = songOn(i);
      const cb = P.h('input', { type: 'checkbox', id: 'dl-' + i, disabled: busy || undefined }); cb.checked = on;
      cb.onchange = () => { songPick[i] = cb.checked; paint(); };
      const what = !m ? tx('Score and all audio') : [n.score ? tx('Score') : null, ...n.files.map(t => t.label)].filter(Boolean).join(' + ');
      const left = n.score || n.files.length;
      const meta = [left ? what : tx('On this device'), size(n.bytes), left && states[i] === 'update' ? tx('Update') : null, edited[i] ? tx('Changed on this device') : null].filter(Boolean).join(' · ');
      const row = P.h('div', { class: 'opt dl-song' },
        P.h('label', { for: 'dl-' + i, style: 'cursor:pointer;flex:1;min-width:0' }, P.h('b', { text: s.title || tx('Untitled') }), P.h('span', { class: 'muted' }, meta)),
        edited[i] && !isZip(s) ? P.h('button', { class: 'linkbtn', type: 'button', disabled: busy || undefined, onclick: () => choose(i) }, tx('Choose version…')) : null,
        m?.tracks.length ? P.h('button', { class: 'linkbtn', type: 'button', 'aria-expanded': String(open.has(i)), onclick: () => { open.has(i) ? open.delete(i) : open.add(i); paint(); } }, open.has(i) ? tx('Files ▴') : tx('Files ▾')) : null, cb);
      if (!open.has(i) || !m) return row;
      const files = P.h('div', { class: 'dl-files' },
        P.h('div', { class: 'dl-file muted small' }, P.h('span', null, tx('Score and timings') + (m.score > 20000 ? ' · ' + P.fmtSize(m.score) : '') + (states[i] === 'ok' ? ' · ' + tx('On this device') : ''))),
        ...m.tracks.map(t => {
          const dev = onDev[i].has(t.id), fc = P.h('input', { type: 'checkbox', id: `dl-${i}-${t.id}`, disabled: dev || busy || undefined }); fc.checked = fileOn(i, t);
          fc.onchange = () => { filePick[i].set(t.id, fc.checked); if (fc.checked) songPick[i] = true; paint(); };
          return P.h('label', { class: 'dl-file', for: `dl-${i}-${t.id}` }, P.h('span', null, P.h('span', { text: t.label }), P.h('span', { class: 'muted small' }, [t.codes.length && P.partsName(t.codes) !== t.label && tx(P.partsName(t.codes)) !== t.label ? tx(P.partsName(t.codes)) : null, size(t.bytes), dev ? tx('On this device') : null].filter(Boolean).map(x => ' · ' + x).join(''))), fc);
        }));
      return P.h('div', null, row, files);
    }));
    const picked = songs.map((s, i) => i).filter(songOn);
    const bytes = picked.reduce((a, i) => a + needs(i).bytes, 0);
    go.disabled = busy || !picked.length;
    go.textContent = picked.length ? txn('Download {n} songs', picked.length) + (size(bytes) ? ' · ' + size(bytes) : '') : tx('Pick songs to download');
    const allBytes = songs.reduce((a, s, i) => a + (states[i] !== 'ok' ? (man[i] ? man[i].score : s.size || 0) : 0) + (man[i] ? man[i].tracks.filter(t => !onDev[i].has(t.id)).reduce((x, t) => x + t.bytes, 0) : 0), 0);
    all.disabled = busy || !allBytes;
    all.textContent = allBytes ? tx('Download all: every song and part') + (size(allBytes) ? ' · ' + size(allBytes) : '') : tx('Everything is on this device');
  };
  // A song changed here: keep mine, use the playlist's, or keep both, also when the playlist has nothing newer.
  const choose = async i => {
    busy = true; paint();
    try {
      await getSong(songs[i], 'update', new Set(), null, { choose: true });
      states[i] = 'ok'; edited[i] = await editedHere(songs[i]); P.renderLibrary(); P.checkMissing();
    } catch (e) { if (!e.kept) P.toast(tx('Could not download: {message}', { message: e.message }), 5000); }
    busy = false; paint();
  };
  const run = async (idx, pickOf) => {
    busy = true; paint();
    let k = 0, bad = 0;
    for (const i of idx) {
      k++; go.textContent = tx('Downloading {k} of {n}…', { k, n: idx.length });
      try { await getSong(songs[i], states[i], pickOf(i), (a, b) => { go.textContent = tx('Downloading {k} of {n} (file {a} of {b})…', { k, n: idx.length, a: a + 1, b }); }); states[i] = 'ok'; }
      catch (e) { bad++; if (!e.kept) P.toast(`“${songs[i].title}”: ${e.message}`, 5000); }
    }
    busy = false; P.renderLibrary(); P.checkMissing();
    if (!bad) P.toast(idx.length > 1 ? txn('{n} songs are ready.', idx.length) : tx('“{title}” is ready.', { title: songs[idx[0]].title }));
    if (!P.$('#sheet').hidden) P.closeSheet();
  };
  go.onclick = () => run(songs.map((s, i) => i).filter(songOn), i => new Set(man[i] ? man[i].tracks.filter(t => fileOn(i, t)).map(t => t.id) : []));
  all.onclick = () => run(songs.map((s, i) => i), i => new Set(man[i] ? man[i].tracks.map(t => t.id) : []));
  paint();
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
  for (const b of document.querySelectorAll('.pl-check')) {
    const code = b.dataset.code, at = P.ls.get('plCache.' + code, null)?._at || 0;
    b.hidden = b.disabled || always ? false : Date.now() - at < CHECK_AFTER;
  }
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
function checkCtl() {
  const sel = P.h('select', { id: 'plCheckSel' },
    [['auto', tx('Every 15 minutes')], ['never', tx('Never (I check by hand)')]].map(([v, l]) => P.h('option', { value: v }, l)));
  sel.value = checkMode();
  sel.onchange = () => { P.ls.set('plCheck', sel.value); paintChecks(); autoCheck(); };
  return P.h('div', { class: 'field' }, P.h('label', { class: 'lbl2', for: 'plCheckSel' }, tx('Check playlists for updates')), sel,
    P.h('span', { class: 'muted small' }, tx('A check only loads the playlist’s song list and shows which songs have a newer version. Songs are downloaded only when you tap. ↻ and ⋮ › Check for updates always work.')));
}
// Fetches the list again now and says what came of it (up to date / N songs to update / offline).
async function checkNow(code, btn) {
  if (locked.has(code)) return unlockList(code);
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  fresh.delete(code);
  const r = await refreshList(code, 'check');
  if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  paintChecks();
  if (r !== 'ok') return;
  const { acts } = await songActions(P.ls.get('plCache.' + code, null)?.songs || []);
  const n = acts.filter(a => a === 'update' || a === 'conflict').length;
  P.toast(n ? txn('{n} songs have a newer version.', n) : tx('The playlist is up to date.'));
}

// ⋯ menu of a playlist: a small list under the button.
function plMenu(btn, code, title) {
  closeMenu();
  const j = () => P.ls.get('plCache.' + code, null);
  const item = (label, fn, cls) => P.h('button', { class: 'pl-mi' + (cls ? ' ' + cls : ''), role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, label);
  const m = P.h('div', { class: 'pl-menu', role: 'menu', id: 'plMenu' },
    item(tx('Download songs…'), async () => {
      if (locked.has(code)) return unlockList(code);
      const jj = j() || await fetchPlaylist(code).catch(e => { P.toast(tx('Could not load the playlist: {message}', { message: e.message }), 5000); });
      if (!jj) return; if (jj.offline) return P.toast(tx('You are offline.'));
      dlSheet(code, jj, await Promise.all((jj.songs || []).map(songState)));
    }),
    item(tx('Check for updates'), () => checkNow(code, P.$('#pl-' + code + ' .pl-check'))),
    canUpload() ? item(tx('Sync with the cloud…'), () => { location.href = 'admin.html#pl=' + encodeURIComponent(j()?._code || code); }) : null,
    P.advancedUI?.() ? item(tx('View JSON'), () => P.inspectSheet?.('k:pp.plCache.' + code)) : null,
    item(tx('Copy code'), async () => { try { await navigator.clipboard.writeText(code); P.toast(tx('Copied “{code}”.', { code })); } catch { P.toast(tx('Code: {code}', { code }), 6000); } }),
    item(tx('Remove from this device'), () => {
      const btn2 = P.h('button', { class: 'btn danger' }, tx('Remove…'));
      P.openSheet(title, btn2); forgetAsk(code, j(), btn2);
    }, 'danger'));
  placeMenu(m, btn);
}
function placeMenu(m, btn) {
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + hgt + 8 > innerHeight ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', esc); window.addEventListener('scroll', closeMenu, { once: true, capture: true }); }, 0);
  m.querySelector('button').focus({ preventScroll: true });
}
function outside(e) { if (!e.target.closest('#plMenu, .pl-more')) closeMenu(); }
function esc(e) { if (e.key === 'Escape') closeMenu(); }
function closeMenu() {
  P.$('#plMenu')?.remove(); document.querySelectorAll('.pl-more[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc);
}

// Song titles of an unfolded playlist, under its title. Tap: open, or download (score + your part) when not on the device.
// Two fills of the same list can overlap (start, a check, a sync finishing): each fill builds its rows apart and
// only the latest one goes on the page. (Both used to add their rows to the list, so songs showed twice.)
const fillGen = new WeakMap();
async function fillSongs(code, ul) {
  const gen = (fillGen.get(ul) || 0) + 1; fillGen.set(ul, gen);
  const out = P.h('ul');
  try { await fillRows(code, out); } finally { if (fillGen.get(ul) === gen) ul.replaceChildren(...out.childNodes); }
  if (fillGen.get(ul) === gen && out.dataset.head) paintHead(code, JSON.parse(out.dataset.head));
}
async function fillRows(code, ul) {
  const j = P.ls.get('plCache.' + code, null);
  if (locked.has(code)) ul.append(P.h('li', { class: 'pl-row' }, P.h('button', { class: 'pl-song', onclick: () => unlockList(code) }, P.h('span', { class: 'pl-st-t' }, '🔒 ' + tx('Enter the password to see what’s new')))));
  if (!j) { ul.append(P.h('li', { class: 'pl-empty muted small' }, tx('Loading…'))); return; }
  const songs = j.songs || [];
  if (j.note) ul.append(P.h('li', { class: 'pl-note muted small', text: j.note }));
  if (!songs.length) { ul.append(P.h('li', { class: 'pl-empty muted small' }, tx('This playlist is empty for now.'))); return; }
  const { states, acts } = await songActions(songs, staleList(code));
  // Entries from older uploads have no date: use the one of this device's copy of that version, when it has one.
  // The date shown is the playlist version's, except when this device's copy of it was changed since: then the copy's,
  // which is what opens on a tap (it was showing the older online date after an edit here).
  const upd = await Promise.all(songs.map(async s => {
    const lp = await P.idb.get('pieces', s.id).catch(() => null);
    const mine = lp && (lp.src?.key === s.key || lp.pub?.key === s.key) ? lp : null;
    const on = Math.max(typeof s.updated === 'number' ? s.updated : Date.parse(s.updated) || 0, seenMaps()[s.key]?.at || 0);
    if (mine && (PPF.edited(mine, P.mapJSON(mine)) === true || changedHere(mine, s)) && (mine.updated || 0) > on) return mine.updated;
    return on || (mine ? (lp.src?.key === s.key ? lp.sync?.at : lp.pub.up) : null);
  }));
  songs.forEach((s, i) => {
    const t = s.title || tx('Untitled');
    const st = P.h('span', { class: 'pl-st' });
    const btn = P.h('button', { class: 'pl-song' }, P.h('span', { class: 'pl-st-t' }, t, P.updLine(upd[i]), s.note ? P.h('span', { class: 'pl-snote', text: s.note }) : null), st);
    // One sync button: download a newer version, upload changes made here, or choose when both changed.
    // Tapping the title still just opens the song.
    const sync = P.h('button', { class: 'pl-ib pl-sync', type: 'button' });
    const paint = () => {
      st.textContent = states[i] === 'new' ? tx('Download') : ''; btn.classList.toggle('off', states[i] === 'new');
      const a = acts[i]; sync.hidden = !a; if (!a) return;
      sync.className = 'pl-ib pl-sync ' + a; sync.title = SYNC_LABEL[a](t); sync.setAttribute('aria-label', sync.title); sync.replaceChildren(syncIcon(a));
    };
    const get = async label => {
      if (j.offline || !navigator.onLine) return P.toast(tx('You are offline.'));
      btn.disabled = sync.disabled = true; label.textContent = tx('Loading…');
      const prog = (k, n) => { label.textContent = tx('{k} of {n}…', { k: k + 1, n }); };
      try { if (states[i] === 'new' ? await getSong(s, 'new', dlCodes(), prog) : await pullSong(s, prog, true)) P.toast(tx('“{title}” is ready.', { title: s.title })); }
      catch (e) { P.toast(tx('Could not download: {message}', { message: e.message }), 5000); }
      btn.disabled = sync.disabled = false; label.textContent = '';
      [states[i]] = (await songActions([s])).states; acts[i] = await syncAction(s, states[i], staleList(code)); paint(); paintHead(code); P.checkMissing(); P.renderPieceList?.();
    };
    btn.onclick = () => states[i] === 'new' ? get(st) : P.openPiece(s.id);
    sync.onclick = () => acts[i] === 'upload' ? uploadHere([s.id]) : acts[i] === 'unknown' ? checkNow(code, sync) : get(sync);
    paint();
    ul.append(P.h('li', { class: 'pl-row' }, btn, sync));
  });
  ul.dataset.head = JSON.stringify({ states, acts });
}
// The playlist title's sync button: one action for all songs that need the same one; mixed -> a sheet listing them.
async function paintHead(code, known) {
  const b = P.$('#pl-' + code + ' .pl-sync-all'); if (!b) return;
  const j = P.ls.get('plCache.' + code, null), songs = j?.songs || [];
  const { acts } = known || await songActions(songs, staleList(code));
  const todo = songs.map((s, i) => ({ s, a: acts[i] })).filter(x => x.a);
  const kinds = [...new Set(todo.map(x => x.a))];
  b.hidden = !todo.length; if (!todo.length) return;
  const a = kinds.length === 1 ? kinds[0] : 'mixed';
  const label = a === 'update' ? txn('Update {n} songs', todo.length) : a === 'upload' ? txn('Upload {n} changed songs', todo.length)
    : a === 'conflict' ? txn('{n} songs changed here and in the playlist', todo.length) : a === 'unknown' ? txn('{n} songs changed here. Check online first', todo.length) : txn('{n} songs to sync', todo.length);
  b.className = 'pl-ib pl-sync-all ' + a; b.title = label; b.setAttribute('aria-label', label);
  b.replaceChildren(a === 'mixed' ? P.h('span', { class: 'sync-n', 'aria-hidden': 'true' }, String(todo.length)) : syncIcon(a));
  b.onclick = () => runAll(code, todo, a, b);
}
async function runAll(code, todo, a, b) {
  if (a === 'mixed' && todo.some(x => x.a === 'unknown')) return checkNow(code, b);   // first find out what changed online
  if (a === 'unknown') return checkNow(code, b);
  if (a === 'mixed') return syncSheet(code, todo);
  if (a === 'upload') return uploadHere(todo.map(x => x.s.id));
  b.disabled = true;
  let ok = 0;
  for (const x of todo) {
    try { if (await pullSong(x.s)) ok++; }
    catch (e) { P.toast(tx('Could not download: {message}', { message: e.message }), 5000); if (!navigator.onLine) break; }
  }
  b.disabled = false;
  if (ok) P.toast(txn('{n} songs are up to date.', ok));
  await afterSync(code);
}
async function afterSync(code) {
  const ul = P.$('#pl-' + code + ' .pl-songs');
  if (ul && !ul.hidden) await fillSongs(code, ul); else await paintHead(code);
  P.checkMissing(); P.renderPieceList?.();
}
// Mixed actions: each song with its own button; uploads can go together.
function syncSheet(code, todo) {
  const list = P.h('div', { class: 'alist' });
  const ups = todo.filter(x => x.a === 'upload');
  const what = { update: tx('Newer version in the playlist'), upload: tx('Changed on this device'), conflict: tx('Changed here and in the playlist') };
  for (const x of todo) {
    const t = x.s.title || tx('Untitled');
    const b = P.h('button', { class: 'pl-ib pl-sync ' + x.a, type: 'button', title: SYNC_LABEL[x.a](t), 'aria-label': SYNC_LABEL[x.a](t) }, syncIcon(x.a));
    const row = P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: t }), P.h('span', { class: 'muted' }, what[x.a])), b);
    b.onclick = async () => {
      if (x.a === 'upload') return uploadHere([x.s.id]);
      b.disabled = true;
      try { if (await pullSong(x.s, null, true)) { row.remove(); P.toast(tx('“{title}” is ready.', { title: x.s.title })); } else b.disabled = false; }
      catch (e) { b.disabled = false; P.toast(tx('Could not download: {message}', { message: e.message }), 5000); }
      await afterSync(code);
      if (!list.querySelector('.opt')) P.closeSheet();
    };
    list.append(row);
  }
  P.openSheet(tx('Sync songs'), list,
    ups.length > 1 ? P.h('button', { class: 'btn primary', onclick: () => uploadHere(ups.map(x => x.s.id)) }, txn('Upload {n} changed songs', ups.length)) : null);
}
function unlockList(code) {
  const env = locked.get(code); if (!env) return refreshList(code, true);
  askPassword(code, env, () => { fresh.delete(code); refreshList(code); P.renderLibrary(); });
}
async function refreshList(code, loud) {
  const ul = () => P.$('#pl-' + code + ' .pl-songs');
  let res;
  // "Never": automatic calls (start, unfold) use the saved copy; a playlist never fetched is still loaded once.
  if (!loud && checkMode() === 'never' && P.ls.get('plCache.' + code, null)) fresh.add(code);
  if (!fresh.has(code)) {
    fresh.add(code);
    if (!P.ls.get('plCache.' + code, null) && ul()) await fillSongs(code, ul());
    try {
      const was = P.ls.get('plCache.' + code, null)?._lock, j = await fetchPlaylist(code);
      if (!j.offline && !!was !== !!j._lock) setTimeout(() => P.renderLibrary(), 0);   // the password was added or removed: redraw the 🔒
      if (j.title) { const l = saved(), x = l.find(y => y.code === code); if (x && x.title !== j.title) { x.title = j.title; P.ls.set('playlists', l); const t = P.$('#pl-' + code + ' .pi-title'); if (t) t.textContent = j.title; } }
      if (j.offline) fresh.delete(code);   // try again on the next unfold or check
      if (loud && loud !== 'edit' && (j.offline || loud !== 'check')) P.toast(j.offline ? tx('You are offline. This is the list from your last visit.') : tx('The playlist is up to date.'));
      res = j.offline ? 'offline' : 'ok';
    } catch (e) {
      if (e.locked) { locked.set(code, e.locked); if (loud && loud !== 'edit') { unlockList(code); return 'locked'; } }
      else { fresh.delete(code); if (loud && loud !== 'edit') P.toast(tx('Could not load the playlist: {message}', { message: e.message }), 5000); }
      res = 'error';
    }
  }
  if (ul()) await fillSongs(code, ul());
  return res;
}

function codeSheet() {
  const inp = P.h('input', { type: 'text', id: 'plCode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: tx('e.g. advent-choir-k7f3qm, or a link'), style: 'font-size:1.15rem;letter-spacing:.05em' });
  const err = P.h('span', { class: 'small', style: 'color:var(--danger)' });
  const go = async () => {
    const raw = inp.value; const c = cleanCode(raw);
    const src = (raw.match(/[#&]src=([^&#\s]+)/) || [])[1];
    if (src) P.ls.set('mediaBase', decodeURIComponent(src));
    const k = raw.match(/[#&]k=([A-Za-z0-9_-]{43})(?:[&\s]|$)/);
    if (k && PL_RE.test(c)) saveKey(c, { key: k[1].replace(/-/g, '+').replace(/_/g, '/') + '=' }, true);
    if (!PL_RE.test(c)) { err.textContent = tx('That code doesn’t look right. Check it with the person who gave it to you.'); return; }
    await openPlaylist(c);
  };
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  P.openSheet(tx('Playlists'),
    P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Your own playlist')), P.h('span', { class: 'muted' }, tx('Made from pieces on this device. Nothing is uploaded.'))),
      P.h('button', { class: 'btn', onclick: () => newLocalSheet() }, tx('New playlist…'))),
    P.h('span', { class: 'lbl2', style: 'margin-top:6px' }, tx('Open a playlist')),
    P.h('div', { class: 'field' }, P.h('label', { for: 'plCode' }, tx('Playlist code or link')), inp, err),
    P.h('button', { class: 'btn primary', onclick: go }, tx('Open')),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Your director or section leader gives you the code. Playlists are private: only people with the code can open them.')));
}

// Saved playlists, shown above the pieces in the library.
// Marks a playlist as worked on now, so it moves up in the library.
function touch(code) { const l = saved(), x = l.find(y => y.code === code); if (x) { x.used = Date.now(); P.ls.set('playlists', l); } }
// Playlist rows, built by renderPlaylists and slotted in among the songs by placePlaylists.
let plNodes = [];
// The library is one list, newest work on top (Dan 2026-12-16). A playlist counts as worked on when it was
// added or unfolded, or when one of its songs was (the song rows carry data-t).
function placePlaylists() {
  const list = P.$('#pieceList'); if (!list) return;
  list.querySelectorAll(':scope > .pl-item').forEach(li => li.remove());
  if (!plNodes.length) return;
  list.querySelector(':scope > .empty')?.remove();
  const rows = [...list.querySelectorAll(':scope > .lib-item')];
  const tOf = new Map(rows.map(li => [li.dataset.id, +li.dataset.t || 0])), usedOf = new Map(saved().map(x => [x.code, x.used || 0]));
  const items = plNodes.map(({ li, x, local }) => {
    if (local) return { li, t: Math.max(local.used || local.updated || 0, ...local.songs.map(id => tOf.get(id) || 0)) };
    const c = P.ls.get('plCache.' + x.code, null);
    return { li, t: Math.max(usedOf.get(x.code) || 0, ...(c?.songs || []).map(s => tOf.get(s.id) || 0)) };
  }).sort((a, b) => b.t - a.t);
  for (const it of items) {
    const before = [...list.children].find(el => el.classList.contains('lib-item') && (+el.dataset.t || 0) < it.t);
    list.insertBefore(it.li, before || null);
  }
}
async function renderPlaylists() {
  if (!P.$('#plBtn')) {
    const btn = P.h('button', { class: 'btn', id: 'plBtn' }, tx('Playlists'));
    P.$('.lib-actions').append(btn); btn.onclick = codeSheet; P.$('#importBtn').textContent = tx('Open file');
  }
  const list = saved(), locals = localPls();
  const pieces = locals.length ? new Map((await listable()).map(p => [p.id, p])) : new Map();
  const open = openSet();
  plNodes = list.map(x => {
      const c = P.ls.get('plCache.' + x.code, null), on = open.has(x.code), n = c?.songs?.length;
      const ul = P.h('ul', { class: 'pl-songs', hidden: !on });
      const head = P.h('button', { class: 'pl-title', 'aria-expanded': String(on), onclick: () => {
        const now = ul.hidden; ul.hidden = !now; head.setAttribute('aria-expanded', String(now)); setOpen(x.code, now);
        if (now) { touch(x.code); refreshList(x.code).then(paintChecks); }
      } },
        P.libIcon('playlist'),
        P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: x.title }), n != null ? P.h('div', { class: 'pi-meta' }, (c._lock ? '🔒 ' : '') + txn('{n} songs', n)) : null),
        P.h('span', { class: 'pl-chev', 'aria-hidden': 'true' }, '›'));
      const more = P.h('button', { class: 'pl-ib pl-more', type: 'button', title: tx('Playlist menu'), 'aria-label': tx('Playlist menu'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { if (P.$('#plMenu')) return closeMenu(); plMenu(e.currentTarget, x.code, x.title); } }, '⋮');
      // One sync button for the whole playlist (hidden when nothing needs syncing).
      const sync = P.h('button', { class: 'pl-ib pl-sync-all', type: 'button', hidden: true });
      const check = P.h('button', { class: 'pl-ib pl-check', type: 'button', 'data-code': x.code, hidden: true, title: tx('Check for updates'), 'aria-label': tx('Check for updates'), onclick: e => checkNow(x.code, e.currentTarget) }, syncIcon('check'));
      return { x, li: P.h('li', { class: 'pl-item', id: 'pl-' + x.code }, P.h('div', { class: 'piece-item pl-head' }, head, check, sync, more), ul) };
    }).concat(locals.map(pl => ({ local: pl, li: localItem(pl, pieces) })));
  placePlaylists();
  if (!list.length) return;
  // Only now are the rows in the page, so refreshList can find an unfolded playlist's song list
  // (calling it while building the rows found nothing, and the list stayed empty after a restart).
  for (const x of list) open.has(x.code) || (checkMode() === 'auto' && !fresh.has(x.code)) ? refreshList(x.code).then(paintChecks) : paintHead(x.code);   // "Every 15 minutes" also checks folded playlists once on start   // open playlists paint the head when their songs are listed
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
  const inp = P.h('input', { type: 'text', id: 'lplTitle', placeholder: tx('Christmas concert') });
  const go = async () => {
    const title = inp.value.trim(); if (!title) { P.toast(tx('Give the playlist a name.')); return; }
    const pl = { id: 'lp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, songs: addId ? [addId] : [] };
    putLocal(pl); setOpen(LOPEN(pl.id), true);
    P.closeSheet(); await P.renderLibrary();
    if (addId) P.toast(tx('Added to “{title}”.', { title })); else localSongsSheet(pl.id);
  };
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  P.openSheet(tx('New playlist'),
    P.h('div', { class: 'field' }, P.h('label', { for: 'lplTitle' }, tx('Playlist name')), inp),
    P.h('button', { class: 'btn primary', onclick: go }, tx('Create')),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('The playlist stays on this device. Nothing is uploaded. To share it, upload it later in Online storage.')));
  setTimeout(() => inp.focus(), 50);
}
// Songs of a playlist made here: order (↑ ↓), remove (✕), and add any piece from the library.
async function localSongsSheet(id) {
  const all = await listable(), byId = new Map(all.map(p => [p.id, p]));
  const box = P.h('div', { class: 'alist' });
  const save = ids => { const pl = localPl(id); if (!pl) return; pl.songs = ids; for (const k of Object.keys(pl.notes || {})) if (!ids.includes(k)) delete pl.notes[k]; if (pl.notes && !Object.keys(pl.notes).length) delete pl.notes; putLocal(pl); paint(); P.renderLibrary(); };
  const paint = () => {
    const pl = localPl(id); if (!pl) return P.closeSheet();
    const ids = pl.songs.filter(x => byId.has(x)), rest = all.filter(p => !ids.includes(p.id)).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    const ib = (label, aria, fn, dis) => P.h('button', { class: 'btn icon', type: 'button', 'aria-label': aria, disabled: !!dis, onclick: fn }, label);
    const move = (i, d) => { const n = ids.slice(); [n[i], n[i + d]] = [n[i + d], n[i]]; save(n); };
    box.replaceChildren(
      P.h('span', { class: 'lbl2' }, tx('In the playlist')),
      ...(ids.length ? ids.map((x, i) => { const t = byId.get(x).title || tx('Untitled'), nt = localPl(id)?.notes?.[x]; return P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: (i + 1) + '. ' + t }), nt ? P.h('span', { class: 'pl-snote', text: nt }) : null),
        ib('✎', tx('Note for {title}', { title: t }), () => localNoteSheet(id, x, t)),
        ib('↑', tx('Move up'), () => move(i, -1), i === 0), ib('↓', tx('Move down'), () => move(i, 1), i === ids.length - 1),
        ib('✕', tx('Remove {title}', { title: t }), () => save(ids.filter(y => y !== x)))); }) : [P.h('p', { class: 'muted', style: 'margin:0' }, tx('No songs yet.'))]),
      ...(rest.length ? [P.h('span', { class: 'lbl2', style: 'margin-top:10px' }, tx('Add from this device')),
        ...rest.map(p => P.h('button', { class: 'opt', type: 'button', style: 'text-align:left;background:var(--surface);width:100%', onclick: () => save([...ids, p.id]) },
          P.h('div', null, P.h('b', { text: p.title || tx('Untitled') }), p.part ? P.h('span', { class: 'muted' }, p.part) : null), P.h('span', { 'aria-hidden': 'true' }, '+')))] : []));
  };
  paint();
  P.openSheet(localPl(id)?.title || tx('Playlist'), box, P.h('button', { class: 'btn primary', onclick: () => P.closeSheet() }, tx('Done')));
}
// A note for one song in a playlist made here (pl.notes[pieceId]). Shown under the song and in its Info sheet.
function localNoteSheet(id, pid, title) {
  const ta = P.h('textarea', { id: 'plsNote', rows: 4, style: 'min-height:0;font-family:var(--f-ui)', placeholder: tx('e.g. We sing verses 1 and 3. Altos take the descant.') });
  ta.value = localPl(id)?.notes?.[pid] || '';
  const save = () => {
    const pl = localPl(id); if (!pl) return P.closeSheet();
    const v = ta.value.trim(); pl.notes = { ...(pl.notes || {}) };
    if (v) pl.notes[pid] = v.slice(0, 4000); else delete pl.notes[pid];
    if (!Object.keys(pl.notes).length) delete pl.notes;
    putLocal(pl); P.renderLibrary(); localSongsSheet(id);
  };
  P.openSheet(title, P.h('p', { class: 'muted', style: 'margin:0' }, tx('Note for this song in “{title}”. It shows under the song in the playlist and when the song’s title is tapped.', { title: localPl(id)?.title || '' })),
    P.h('div', { class: 'field' }, ta), P.h('button', { class: 'btn primary', type: 'button', onclick: save }, tx('Save')),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => localSongsSheet(id) }, tx('‹ Back')));
  setTimeout(() => ta.focus(), 50);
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
// Piece ⋮ menu › Add to playlist…: tick the playlists made on this device that should have it.
function addToPlaylist(p) {
  const box = P.h('div', { class: 'alist' });
  const paint = () => box.replaceChildren(...localPls().map(pl => {
    const on = pl.songs.includes(p.id);
    return P.h('button', { class: 'opt' + (on ? ' sel' : ''), type: 'button', style: 'text-align:left;background:var(--surface);width:100%', onclick: () => {
      pl.songs = on ? pl.songs.filter(x => x !== p.id) : [...pl.songs, p.id]; putLocal(pl); paint(); P.renderLibrary();
    } }, P.h('span', { class: 'check', 'aria-hidden': 'true' }), P.h('div', null, P.h('b', { text: pl.title }), P.h('span', { class: 'muted' }, txn('{n} songs', pl.songs.length))));
  }));
  paint();
  P.openSheet(tx('Add to playlist'), P.h('p', { class: 'muted', style: 'margin:0', text: p.title || tx('Untitled') }), box,
    P.h('button', { class: 'btn', onclick: () => newLocalSheet(p.id) }, tx('New playlist…')),
    localPls().length ? P.h('button', { class: 'btn primary', onclick: () => P.closeSheet() }, tx('Done')) : null);
  if (!localPls().length) newLocalSheet(p.id);
}
function localMenu(btn, id) {
  closeMenu();
  const pl = localPl(id); if (!pl) return;
  const item = (label, fn, cls) => P.h('button', { class: 'pl-mi' + (cls ? ' ' + cls : ''), role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, label);
  placeMenu(P.h('div', { class: 'pl-menu', role: 'menu', id: 'plMenu' },
    item(tx('Songs…'), () => localSongsSheet(id)),
    item(tx('Rename'), () => { const t = (prompt(tx('Playlist name'), pl.title) || '').trim(); if (!t || t === pl.title) return; pl.title = t; putLocal(pl); P.renderLibrary(); }),
    isAdmin() ? item(tx('Upload to online storage…'), () => { location.href = 'admin.html#localpl=' + encodeURIComponent(id); }) : null,
    P.advancedUI?.() ? item(tx('View JSON'), () => P.inspectSheet?.('k:pp.localPls')) : null,
    item(tx('Delete playlist'), () => {
      P.openSheet(pl.title, P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Delete this playlist?')), P.h('span', { class: 'muted' }, tx('Its songs stay on this device.'))),
        P.h('button', { class: 'btn danger', onclick: () => { P.ls.set('localPls', localPls().filter(x => x.id !== id)); setOpen(LOPEN(id), false); P.closeSheet(); P.renderLibrary(); P.toast(tx('Playlist deleted.')); } }, tx('Delete'))));
    }, 'danger')), btn);
}
// Library row of a playlist made here: same look as a shared one, with "On this device" instead of a code.
function localItem(pl, pieces) {
  const on = openSet().has(LOPEN(pl.id)), songs = pl.songs.map(x => pieces.get(x)).filter(Boolean);
  const ul = P.h('ul', { class: 'pl-songs', hidden: !on }, songs.length
    ? songs.map(p => P.h('li', { class: 'pl-row' }, P.h('button', { class: 'pl-song', onclick: () => P.openPiece(p.id) }, P.h('span', { class: 'pl-st-t' }, p.title || tx('Untitled'), P.updLine(p.updated), pl.notes?.[p.id] ? P.h('span', { class: 'pl-snote', text: pl.notes[p.id] }) : null))))
    : [P.h('li', { class: 'pl-row' }, P.h('button', { class: 'pl-song', onclick: () => localSongsSheet(pl.id) }, P.h('span', { class: 'pl-st-t muted' }, tx('No songs yet. Tap to add songs.'))))]);
  const head = P.h('button', { class: 'pl-title', 'aria-expanded': String(on), onclick: () => {
    const now = ul.hidden; ul.hidden = !now; head.setAttribute('aria-expanded', String(now)); setOpen(LOPEN(pl.id), now);
    if (now) { const l = localPls(), y = l.find(z => z.id === pl.id); if (y) { y.used = Date.now(); P.ls.set('localPls', l); } }
  } },
    P.libIcon('playlist', true),
    P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: pl.title }), P.h('div', { class: 'pi-meta' }, tx('On this device') + ' · ' + txn('{n} songs', songs.length))),
    P.h('span', { class: 'pl-chev', 'aria-hidden': 'true' }, '›'));
  const more = P.h('button', { class: 'pl-ib pl-more', type: 'button', title: tx('Playlist menu'), 'aria-label': tx('Playlist menu'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { if (P.$('#plMenu')) return closeMenu(); localMenu(e.currentTarget, pl.id); } }, '⋮');
  // Devices with online storage: offer the upload right on the row (same icon as a changed song's upload).
  const up = isAdmin() ? P.h('button', { class: 'pl-ib pl-sync upload', type: 'button', title: tx('Upload “{title}” to online storage', { title: pl.title }), 'aria-label': tx('Upload “{title}” to online storage', { title: pl.title }),
    onclick: () => { location.href = 'admin.html#localpl=' + encodeURIComponent(pl.id); } }, syncIcon('upload')) : null;
  return P.h('li', { class: 'pl-item', id: 'lpl-' + pl.id }, P.h('div', { class: 'piece-item pl-head' }, head, up, more), ul);
}

/* ---------------- Wiring ---------------- */
function fromHash() {
  const m = location.hash.match(/[#&]pl=([a-z0-9-]+)/); const src = location.hash.match(/[#&]src=([^&]+)/);
  if (src) try { P.ls.set('mediaBase', decodeURIComponent(src[1])); } catch {}
  if (/[#&]admin\b/.test(location.hash)) { location.replace('admin.html'); return; }
  const dl = /[#&]dl=1\b/.test(location.hash);   // from the Publishing page: open the Download songs sheet too
  // A link with the password in it (#…&k=): the key made from the password, kept on this device. Never sent to the server.
  const k = location.hash.match(/[#&]k=([A-Za-z0-9_-]{43})(?:&|$)/);
  if (m && k) saveKey(m[1], { key: k[1].replace(/-/g, '+').replace(/_/g, '/') + '=' }, true);
  if (m) { history.replaceState(null, '', location.pathname); openPlaylist(m[1]).then(async r => { if (dl && r?.j && !r.j.offline) dlSheet(r.code, r.j, await Promise.all((r.j.songs || []).map(songState))); }); }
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
  const k = plKey(code, raw.lock.salt); if (!k) return raw;   // no password here: the encrypted file as it is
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
  settingsItems: () => [...(isAdmin() ? [P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Online storage')), P.h('span', { class: 'muted' }, tx('Upload pieces to your R2 bucket and share playlists by code.'))), P.h('a', { class: 'btn', href: 'admin.html', style: 'text-decoration:none' }, tx('Open')))] : []), checkCtl()],
  start() {
    P = window.PP;
    const orig = P.renderLibrary;
    P.renderLibrary = async () => { if (await orig() !== false) await renderPlaylists(); };
    P.onLibrary = placePlaylists;   // a songs-only redraw (renderPieceList, or app.js itself) keeps the playlist rows
    renderPlaylists();
    fromHash();
    window.addEventListener('hashchange', fromHash);
    // Opening .ppro / .zip files with the installed app (desktop Chrome and Edge).
    if ('launchQueue' in window) launchQueue.setConsumer(async lp => { if (lp.files?.length) dispatchEvent(new Event('pp-file-opened')); for (const fh of lp.files || []) P.importFile(await fh.getFile()); });
  },
};
})();
