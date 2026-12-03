/* PracticePro: shared playlists for singers (anyone with the code). Publishing lives on its own page (admin.html, admin.js).
   Bucket layout, names are a short slug of the title plus random letters: pl/<code>.json = a playlist, s/<key>.json = a piece map, m/<key>.<ext> = audio part, PDF or image. */
(() => {
'use strict';
const CFG = window.PP_CONFIG || {};
// Codes: 10 random letters (older playlists) or a readable name plus a random tail, e.g. advent-choir-k7f3qm.
const PL_RE = /^[a-z0-9][a-z0-9-]{4,58}[a-z0-9]$/;
let P; // window.PP, set in start()

const stored = () => P.ls.get('r2', null);
const isAdmin = () => !!stored() || P.ls.get('admin', false);
function base() {
  const k = stored();
  return ((k && k.publicUrl) || P.ls.get('mediaBase', '') || CFG.mediaBase || '').trim().replace(/\/+$/, '');
}
const cleanCode = s => String(s || '').trim().toLowerCase().replace(/^.*[#&?]pl=/, '').replace(/[&#].*$/, '').replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

/* ---------------- Listener side: saved playlists ---------------- */
const saved = () => P.ls.get('playlists', []);
const songVers = () => P.ls.get('plSongs', {});   // song key -> version that is on this device

async function fetchPlaylist(code, hops = 0) {
  const b = base(); if (!b) throw new Error('this copy of the app does not know where playlists are stored yet');
  try {
    let r = await fetch(`${b}/pl/${code}.json?t=${Date.now()}`, { cache: 'no-store' });
    // Older codes are written "abcde-fghij"; the file name has no dash.
    if ((r.status === 404 || r.status === 403) && /^[a-z2-9]{5}-[a-z2-9]{5}$/.test(code)) { const c2 = code.replace('-', ''); const r2 = await fetch(`${b}/pl/${c2}.json?t=${Date.now()}`, { cache: 'no-store' }); if (r2.ok) { r = r2; code = c2; } }
    if (r.status === 404 || r.status === 403) throw Object.assign(new Error('no playlist has that code'), { gone: true });
    if (!r.ok) throw new Error('the server answered ' + r.status);
    const j = await r.json();
    if (j.format !== 'practicepro-playlist') throw new Error('that is not a PracticePro playlist');
    // The admin changed the code: the old file points to the new one.
    if (j.movedTo && hops < 3 && PL_RE.test(j.movedTo)) return fetchPlaylist(j.movedTo, hops + 1);
    j._code = code;
    P.ls.set('plCache.' + code, j);
    return j;
  } catch (e) {
    const c = P.ls.get('plCache.' + code, null);
    if (c && !e.gone) { c.offline = true; return c; }
    throw e;
  }
}
function remember(code, j) {
  const list = saved().filter(x => x.code !== code);
  list.unshift({ code, title: j.title || 'Playlist' });
  P.ls.set('playlists', list);
}
function forget(code) {
  P.ls.set('playlists', saved().filter(x => x.code !== code));
  try { localStorage.removeItem('pp.plCache.' + code); } catch {}
  P.closeSheet(); P.renderLibrary();
}

async function songState(s) {
  const have = await P.idb.get('pieces', s.id);
  if (!have) return 'new';
  return songVers()[s.key] === s.v ? 'ok' : 'update';
}
const scoreIds = j => [j.score, j.alt?.score].flatMap(sc => !sc ? [] : sc.kind === 'pdf' ? [sc.id] : sc.kind === 'images' ? sc.items.map(i => i.id) : []);
function refOf(j, id) {
  for (const t of j.tracks || []) { if (t.id === id) return t; for (const m of t.more || []) if (m.id === id) return m; }
  for (const sc of [j.score, j.alt?.score]) { if (sc?.kind === 'pdf' && sc.id === id) return sc; if (sc?.kind === 'images') for (const i of sc.items) if (i.id === id) return i; }
  return {};
}
async function fetchMap(key, v) {
  const r = await fetch(`${base()}/${key}?v=${encodeURIComponent(v || Date.now())}`, v ? {} : { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? 'the piece is gone from the server' : 'download failed (' + r.status + ')');
  return r.json();
}
// Media files have random names and never change (a new version gets a new name), so the browser may cache them.
async function fetchMedia(j, id) {
  if (await P.idb.get('media', id)) return;
  const key = j.files?.[id]; if (!key) throw new Error('a file is missing on the server');
  const r = await fetch(`${base()}/${key}`);
  if (!r.ok) throw new Error(r.status === 404 ? 'a file is gone from the server' : 'download failed (' + r.status + ')');
  const ref = refOf(j, id), blob = await r.blob(), type = ref.type || blob.type || 'application/octet-stream';
  await P.idb.put('media', { id, name: ref.name || id, type, size: blob.size, blob: new Blob([blob], { type }) });
}
async function download(s, onProgress) {
  let id;
  if (/\.zip$/.test(s.key)) {   // older uploads: one bundle per piece
    const r = await fetch(`${base()}/${s.key}?v=${encodeURIComponent(s.v || '')}`);
    if (!r.ok) throw new Error(r.status === 404 ? 'the file is gone from the server' : 'download failed (' + r.status + ')');
    id = await P.importFile(new File([await r.blob()], (s.title || 'piece') + '.zip', { type: 'application/zip' }), false, true);
  } else {
    const j = await fetchMap(s.key, s.v);
    // Score now; audio streams when played. Parts saved offline before are refreshed if they changed.
    const prev = j.id ? await P.idb.get('pieces', j.id) : null, had = new Set();
    if (prev) for (const t of prev.tracks || []) if (await P.idb.get('media', t.id)) had.add(P.trackLabel(t));
    const ids = [...scoreIds(j), ...(j.tracks || []).filter(t => had.has(P.trackLabel(t))).flatMap(t => [t.id, ...(t.more || []).map(m => m.id)])];
    for (const [k, mid] of ids.entries()) { onProgress?.(k, ids.length); await fetchMedia(j, mid); }
    id = await P.importFile(new File([JSON.stringify(j)], 'piece.json', { type: 'application/json' }), false, true);
    const p = await P.idb.get('pieces', id); if (p) { p.src = { key: s.key, files: j.files, sizes: j.sizes }; await P.idb.put('pieces', p); }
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
  for (const t of p.tracks) {
    const key = p.src.files[t.id]; if (!key) continue;
    const cb = P.h('input', { type: 'checkbox', id: 'off-' + t.id });
    cb.checked = !!(await P.idb.get('media', t.id));
    const meta = P.h('span', { class: 'muted' });
    const paint = () => { meta.textContent = [p.src.sizes?.[t.id] ? P.fmtSize(p.src.sizes[t.id]) : null, cb.checked ? 'Saved on this device' : 'Plays from the internet'].filter(Boolean).join(' · '); };
    cb.onchange = async () => {
      cb.disabled = true;
      try {
        if (cb.checked) { meta.textContent = 'Saving…'; for (const mid of [t.id, ...(t.more || []).map(m => m.id)]) await fetchMedia({ files: p.src.files, tracks: p.tracks }, mid); }
        else for (const mid of [t.id, ...(t.more || []).map(m => m.id)]) if (!(await usedElsewhere(mid))) await P.idb.del('media', mid);
      } catch (e) { cb.checked = !cb.checked; P.toast('Could not save: ' + e.message, 5000); }
      cb.disabled = false; paint(); P.checkMissing();
    };
    paint();
    list.append(P.h('label', { class: 'opt', for: 'off-' + t.id, style: 'cursor:pointer' }, P.h('div', null, P.h('b', { text: P.trackLabel(t) }), meta), cb));
  }
  P.openSheet('Available offline', list,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Parts play from the internet when you start them. Tick a part to keep it on this device, so it also plays without a connection.'));
}

// Size of what a download fetches: the score (audio streams when played). Older zip uploads include everything.
function dlSize(s) {
  if (!s.size) return null;
  const audio = (s.tracks || []).reduce((a, t) => a + (t.size || 0), 0);
  return s.size - audio > 20000 ? P.fmtSize(s.size - audio) : null;
}
async function playlistSheet(code, j) {
  if (!j) {
    P.toast('Loading playlist…', 1500);
    try { j = await fetchPlaylist(code); }
    catch (e) { P.toast('Could not load the playlist: ' + e.message, 5000); return; }
    if (j._code && j._code !== code) { P.ls.set('playlists', saved().filter(x => x.code !== code)); try { localStorage.removeItem('pp.plCache.' + code); } catch {} code = j._code; }
  }
  remember(code, j); P.renderLibrary();
  const songs = j.songs || [];
  const list = P.h('div', { class: 'alist' });
  const states = await Promise.all(songs.map(songState));
  const all = P.h('button', { class: 'btn primary' });
  const todo = () => songs.filter((s, i) => states[i] !== 'ok');
  const setAll = () => { const n = todo().length; all.hidden = !n || j.offline; all.textContent = n === songs.length ? `Download all (${n})` : `Download ${n} new or updated`; };
  const rows = songs.map((s, i) => {
    const btn = P.h('button', { class: 'btn' + (states[i] === 'ok' ? '' : ' primary') });
    const meta = P.h('span', { class: 'muted' });
    const paint = () => {
      btn.textContent = states[i] === 'ok' ? 'Open' : states[i] === 'update' ? 'Update' : 'Download';
      btn.className = 'btn' + (states[i] === 'ok' ? '' : ' primary');
      meta.textContent = [s.part, dlSize(s), states[i] === 'update' ? 'Newer version available' : states[i] === 'ok' ? 'On this device' : null].filter(Boolean).join(' · ');
    };
    btn.onclick = async () => {
      if (states[i] === 'ok') { P.closeSheet(); return P.openPiece(s.id); }
      if (j.offline) return P.toast('You are offline.');
      btn.disabled = true; btn.textContent = 'Loading…';
      try { await download(s, (k, n) => { btn.textContent = `${k + 1} of ${n}…`; }); states[i] = 'ok'; P.toast(`“${s.title}” is ready.`); }
      catch (e) { P.toast('Could not download: ' + e.message, 5000); }
      btn.disabled = false; paint(); setAll(); P.renderLibrary();
    };
    paint();
    return P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: s.title || 'Untitled' }), meta), btn);
  });
  list.append(...rows);
  all.onclick = async () => {
    all.disabled = true; let k = 0; const n = todo().length;
    for (let i = 0; i < songs.length; i++) {
      if (states[i] === 'ok') continue;
      all.textContent = `Downloading ${++k} of ${n}…`;
      try { await download(songs[i]); states[i] = 'ok'; } catch (e) { P.toast(`“${songs[i].title}”: ${e.message}`, 5000); }
      rows[i].querySelector('button').textContent = 'Open'; rows[i].querySelector('button').className = 'btn';
      rows[i].querySelector('.muted').textContent = [songs[i].part, 'On this device'].filter(Boolean).join(' · ');
      if (states[i] !== 'ok') { rows[i].querySelector('button').textContent = 'Retry'; rows[i].querySelector('button').className = 'btn primary'; }
    }
    all.disabled = false; setAll(); P.renderLibrary();
  };
  setAll();
  P.openSheet(j.title || 'Playlist',
    j.offline ? P.h('p', { class: 'note', style: 'margin:0' }, 'Offline. This is the list from your last visit.') : null,
    j.note ? P.h('p', { class: 'muted', style: 'margin:0;white-space:pre-wrap', text: j.note }) : null,
    songs.length ? list : P.h('p', { class: 'muted' }, 'This playlist is empty for now.'),
    all,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Scores and timings are saved on this device. Audio plays from the internet; to rehearse offline, open a piece and use ⓘ › Available offline.'),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => forget(code) }, 'Remove this playlist from my library'));
}

function codeSheet() {
  const inp = P.h('input', { type: 'text', id: 'plCode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'e.g. advent-choir-k7f3qm, or a link', style: 'font-size:1.15rem;letter-spacing:.05em' });
  const err = P.h('span', { class: 'small', style: 'color:var(--danger)' });
  const go = async () => {
    const raw = inp.value; const c = cleanCode(raw);
    const src = (raw.match(/[#&]src=([^&#\s]+)/) || [])[1];
    if (src) P.ls.set('mediaBase', decodeURIComponent(src));
    if (!PL_RE.test(c)) { err.textContent = 'That code doesn’t look right. Check it with the person who gave it to you.'; return; }
    await playlistSheet(c);
  };
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  P.openSheet('Open a playlist',
    P.h('div', { class: 'field' }, P.h('label', { for: 'plCode' }, 'Playlist code or link'), inp, err),
    P.h('button', { class: 'btn primary', onclick: go }, 'Open'),
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Your director or section leader gives you the code. Playlists are private: only people with the code can open them.'));
  setTimeout(() => inp.focus(), 50);
}

// Saved playlists, shown above the pieces in the library.
function renderPlaylists() {
  let box = P.$('#plBox');
  if (!box) {
    box = P.h('div', { id: 'plBox' });
    P.$('#pieceList').before(box);
    const btn = P.h('button', { class: 'btn', id: 'plBtn' }, 'Playlist code');
    P.$('.lib-actions').append(btn); btn.onclick = codeSheet; P.$('#importBtn').textContent = 'Open file';
  }
  box.textContent = '';
  const list = saved();
  if (!list.length) return;
  box.append(P.h('h2', { class: 'lbl2', style: 'margin:4px 0 6px' }, 'Playlists'),
    P.h('ul', { class: 'alist', style: 'margin-bottom:14px' }, list.map(x => P.h('li', null,
      P.h('button', { class: 'piece-item', onclick: () => playlistSheet(x.code) },
        P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: x.title })),
        P.h('span', { class: 'kind' }, 'Playlist'))))),
    P.h('h2', { class: 'lbl2', style: 'margin:4px 0 6px' }, 'On this device'));
}

/* ---------------- Wiring ---------------- */
function fromHash() {
  const m = location.hash.match(/[#&]pl=([a-z0-9-]+)/); const src = location.hash.match(/[#&]src=([^&]+)/);
  if (src) try { P.ls.set('mediaBase', decodeURIComponent(src[1])); } catch {}
  if (/[#&]admin\b/.test(location.hash)) { location.replace('admin.html'); return; }
  if (m) { history.replaceState(null, '', location.pathname); playlistSheet(m[1]); }
}

window.PPX = {
  offlineSheet,
  mediaUrl: k => base() + '/' + k,
  settingsItems: () => isAdmin() ? [P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, 'Publishing'), P.h('span', { class: 'muted' }, 'Upload pieces to your R2 bucket and share playlists by code.')), P.h('a', { class: 'btn', href: 'admin.html', style: 'text-decoration:none' }, 'Open'))] : [],
  start() {
    P = window.PP;
    const orig = P.renderLibrary;
    P.renderLibrary = async () => { await orig(); renderPlaylists(); };
    renderPlaylists();
    fromHash();
    window.addEventListener('hashchange', fromHash);
    // Opening .ppro / .zip files with the installed app (desktop Chrome and Edge).
    if ('launchQueue' in window) launchQueue.setConsumer(async lp => { for (const fh of lp.files || []) P.importFile(await fh.getFile()); });
  },
};
})();
