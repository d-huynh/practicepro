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
// Songs this playlist downloaded and nothing else needs: not in another saved playlist, and not
// a piece made on this device (the owner's own copy, which has pub).
async function ownSongs(code, j) {
  j = j || P.ls.get('plCache.' + code, null);
  const others = new Set(saved().filter(x => x.code !== code).flatMap(x => (P.ls.get('plCache.' + x.code, null)?.songs || []).map(s => s.id)));
  const out = [];
  for (const s of j?.songs || []) { if (!s.id || others.has(s.id)) continue; const p = await P.idb.get('pieces', s.id); if (p && p.src && !p.pub && !p.demo) out.push(p); }
  return out;
}
async function forget(code, j) {
  const songs = await ownSongs(code, j);
  await P.removePieces(songs.map(p => p.id));
  P.ls.set('playlists', saved().filter(x => x.code !== code));
  try { localStorage.removeItem('pp.plCache.' + code); } catch {}
  P.closeSheet(); P.renderLibrary();
  P.toast(songs.length ? `Removed the playlist and its ${songs.length === 1 ? 'song' : songs.length + ' songs'} from this device.` : 'Removed the playlist from this device.');
}
async function forgetAsk(code, j, btn) {
  const songs = await ownSongs(code, j);
  btn.replaceWith(P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, 'Remove this playlist?'),
    P.h('span', { class: 'muted' }, songs.length ? `${songs.length === 1 ? 'Its song' : 'Its ' + songs.length + ' songs'} (${songs.map(p => p.title).join(', ')}) ${songs.length === 1 ? 'is' : 'are'} also removed from this device, with audio and scores. You can open the playlist again with its code.` : 'You can open it again with its code.')),
    P.h('button', { class: 'btn danger', onclick: () => forget(code, j) }, 'Remove')));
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
  await P.idb.put('media', { id, name: ref.name || id, type, size: blob.size, added: Date.now(), blob: new Blob([blob], { type }) });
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
const scoreBytes = s => { const a = (s.tracks || []).reduce((x, t) => x + (t.size || 0), 0); return Math.max(0, (s.size || 0) - a); };

/* Audio saved with a download: the singer's part (default: the part set in Settings) and, if asked, the full mix. */
const PARTS = [['S', 'Soprano'], ['A', 'Alto'], ['T', 'Tenor'], ['B', 'Bass'], ['', 'None']];
function dlPrefs() {
  const my = P.ls.get('myPart', '');
  const d = P.ls.get('dlAudio', null);
  if (d) return { part: d.part ?? '', full: !!d.full };
  return my === 'F' ? { part: '', full: true } : { part: 'SATB'.includes(my) && my ? my : '', full: false };
}
// Tracks of one song that match the choice. labelOf: playlist rows carry a label, saved pieces need trackLabel().
function audioPick(tracks, o, labelOf = t => t.label || '') {
  return (tracks || []).filter(t => { const k = P.partOf(labelOf(t)); return (o.part && k === o.part) || (o.full && k === 'F'); });
}
async function saveAudio(pid, o, onProgress) {
  const p = await P.idb.get('pieces', pid); if (!p?.src?.files) return;
  const ids = audioPick(p.tracks, o, t => P.trackLabel(t)).flatMap(t => [t.id, ...(t.more || []).map(m => m.id)]).filter(id => p.src.files[id]);
  for (const [k, id] of ids.entries()) { onProgress?.(k, ids.length); await fetchMedia({ files: p.src.files, tracks: p.tracks }, id); }
}
// What a song still needs on this device for the choice: score/map and/or audio files, with their size.
async function songNeeds(s, st, o) {
  const zip = /\.zip$/.test(s.key || '');
  const score = st !== 'ok';
  const audio = [];
  if (!zip) for (const t of audioPick(s.tracks, o)) if (score || !(await P.idb.get('media', t.id))) audio.push(t);
  return { score, audio, bytes: (score ? (zip ? s.size || 0 : scoreBytes(s)) : 0) + audio.reduce((a, t) => a + (t.size || 0), 0) };
}
async function getSong(s, st, o, onProgress) {
  const id = st === 'ok' ? s.id : await download(s, onProgress);
  if (!/\.zip$/.test(s.key || '')) await saveAudio(id, o, onProgress);
  return id;
}

// Choose songs and audio before downloading a playlist.
async function dlSheet(code, j, states) {
  const songs = j.songs || [];
  const o = dlPrefs();
  const seg = P.h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': 'Your voice part' });
  const full = P.h('input', { type: 'checkbox', id: 'dlFull' }); full.checked = o.full;
  const hasFull = songs.some(s => audioPick(s.tracks, { full: true }).length);
  const list = P.h('div', { class: 'alist' });
  const go = P.h('button', { class: 'btn primary' });
  const picked = songs.map(() => null);   // null = follow the default (ticked when something is missing)
  let needs = [], busy = false;
  const rows = songs.map((s, i) => {
    const cb = P.h('input', { type: 'checkbox', id: 'dl-' + i });
    const meta = P.h('span', { class: 'muted' });
    cb.onchange = () => { picked[i] = cb.checked; total(); };
    list.append(P.h('label', { class: 'opt', for: 'dl-' + i, style: 'cursor:pointer' }, P.h('div', null, P.h('b', { text: s.title || 'Untitled' }), meta), cb));
    return { cb, meta };
  });
  const total = () => {
    const sel = songs.map((s, i) => i).filter(i => rows[i].cb.checked);
    const bytes = sel.reduce((a, i) => a + (needs[i]?.bytes || 0), 0);
    go.disabled = busy || !sel.length;
    go.textContent = sel.length ? `Download ${sel.length} song${sel.length > 1 ? 's' : ''}${bytes > 20000 ? ' · ' + P.fmtSize(bytes) : ''}` : 'Pick songs to download';
  };
  const refresh = async () => {
    P.ls.set('dlAudio', o);
    needs = await Promise.all(songs.map((s, i) => songNeeds(s, states[i], o)));
    songs.forEach((s, i) => {
      const n = needs[i], r = rows[i], zip = /\.zip$/.test(s.key || '');
      const want = audioPick(s.tracks, o), mine = o.part && audioPick(s.tracks, { part: o.part }).length, fl = o.full && audioPick(s.tracks, { full: true }).length;
      const what = zip ? 'Score and all audio' : [n.score ? 'Score' : null, mine ? PARTS.find(x => x[0] === o.part)[1] : null, fl ? 'Full mix' : null].filter(Boolean).join(' + ') || 'Score';
      const left = n.score || n.audio.length;
      r.meta.textContent = [left ? what : null, n.bytes > 20000 ? P.fmtSize(n.bytes) : null,
        !left ? (want.length || zip || states[i] === 'ok' ? 'On this device' : null) : states[i] === 'update' ? 'Update' : null,
        !zip && o.part && !mine ? 'No ' + (PARTS.find(x => x[0] === o.part)[1]).toLowerCase() + ' track' : null].filter(Boolean).join(' · ');
      r.cb.checked = picked[i] ?? !!left;
    });
    total();
  };
  for (const [k, l] of PARTS) seg.append(P.h('button', { type: 'button', role: 'radio', 'aria-selected': String(k === o.part), 'aria-checked': String(k === o.part), onclick: e => {
    if (busy) return; o.part = k; [...seg.children].forEach(b => { const on = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); }); refresh();
  } }, l));
  full.onchange = () => { o.full = full.checked; refresh(); };
  const allBtn = P.h('button', { class: 'linkbtn', type: 'button', onclick: () => { if (busy) return; const on = !rows.every(r => r.cb.checked); rows.forEach((r, i) => { r.cb.checked = on; picked[i] = on; }); total(); } }, 'Select all / none');
  go.onclick = async () => {
    busy = true; seg.style.pointerEvents = 'none'; full.disabled = true; rows.forEach(r => { r.cb.disabled = true; });
    const sel = songs.map((s, i) => i).filter(i => rows[i].cb.checked); let k = 0, bad = 0;
    for (const i of sel) {
      k++; go.textContent = `Downloading ${k} of ${sel.length}…`;
      try { await getSong(songs[i], states[i], o, (a, b) => { go.textContent = `Downloading ${k} of ${sel.length} (file ${a + 1} of ${b})…`; }); states[i] = 'ok'; }
      catch (e) { bad++; P.toast(`“${songs[i].title}”: ${e.message}`, 5000); }
    }
    busy = false; P.renderLibrary(); P.checkMissing();
    if (!bad) P.toast(sel.length > 1 ? `${sel.length} songs are ready.` : `“${songs[sel[0]].title}” is ready.`);
    if (!P.$('#sheet').hidden) P.closeSheet();
  };
  P.openSheet('Download songs',
    P.h('div', { class: 'field' }, P.h('label', null, 'Audio for your part'), seg),
    hasFull ? P.h('label', { class: 'opt', for: 'dlFull', style: 'cursor:pointer' }, P.h('div', null, P.h('b', null, 'Also the full mix'), P.h('span', { class: 'muted' }, 'All parts together, when the song has one.')), full) : null,
    list, allBtn, go,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Saved audio plays without a connection. Other parts still play from the internet. Change this later per piece in ⓘ › Available offline.'));
  await refresh();
}

// Opens a playlist from a code or link: saves it in the library and unfolds it there.
async function openPlaylist(code) {
  P.toast('Loading playlist…', 1500);
  let j;
  try { j = await fetchPlaylist(code); }
  catch (e) { P.toast('Could not load the playlist: ' + e.message, 5000); return; }
  if (j._code && j._code !== code) { P.ls.set('playlists', saved().filter(x => x.code !== code)); try { localStorage.removeItem('pp.plCache.' + code); } catch {} code = j._code; }
  remember(code, j); setOpen(code, true);
  P.closeSheet();
  if (P.isOpen()) P.goLibrary();
  await P.renderLibrary();
  P.$('#pl-' + code)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// Which playlists are unfolded in the library (kept per device).
const openSet = () => new Set(P.ls.get('plOpen', []));
function setOpen(code, on) { const s = openSet(); on ? s.add(code) : s.delete(code); P.ls.set('plOpen', [...s]); }
// Fresh lists are fetched once per visit; the cached copy shows meanwhile (and when offline).
const fresh = new Set();

// ⋯ menu of a playlist: a small list under the button.
function plMenu(btn, code, title) {
  closeMenu();
  const j = () => P.ls.get('plCache.' + code, null);
  const item = (label, fn, cls) => P.h('button', { class: 'pl-mi' + (cls ? ' ' + cls : ''), role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, label);
  const m = P.h('div', { class: 'pl-menu', role: 'menu', id: 'plMenu' },
    item('Download songs…', async () => {
      const jj = j() || await fetchPlaylist(code).catch(e => { P.toast('Could not load the playlist: ' + e.message, 5000); });
      if (!jj) return; if (jj.offline) return P.toast('You are offline.');
      dlSheet(code, jj, await Promise.all((jj.songs || []).map(songState)));
    }),
    item('Check for updates', async () => { fresh.delete(code); setOpen(code, true); await refreshList(code, true); }),
    item('Copy code', async () => { try { await navigator.clipboard.writeText(code); P.toast('Copied “' + code + '”.'); } catch { P.toast('Code: ' + code, 6000); } }),
    item('Remove from this device', () => {
      const btn2 = P.h('button', { class: 'btn danger' }, 'Remove…');
      P.openSheet(title, btn2); forgetAsk(code, j(), btn2);
    }, 'danger'));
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
async function fillSongs(code, ul) {
  const j = P.ls.get('plCache.' + code, null);
  ul.textContent = '';
  if (!j) { ul.append(P.h('li', { class: 'pl-empty muted small' }, 'Loading…')); return; }
  const songs = j.songs || [];
  if (j.note) ul.append(P.h('li', { class: 'pl-note muted small', text: j.note }));
  if (!songs.length) { ul.append(P.h('li', { class: 'pl-empty muted small' }, 'This playlist is empty for now.')); return; }
  const states = await Promise.all(songs.map(songState));
  songs.forEach((s, i) => {
    const st = P.h('span', { class: 'pl-st' });
    const btn = P.h('button', { class: 'pl-song' }, P.h('span', { class: 'pl-st-t', text: s.title || 'Untitled' }), st);
    const paint = () => { st.textContent = states[i] === 'ok' ? '' : states[i] === 'update' ? 'Update' : 'Download'; btn.classList.toggle('off', states[i] === 'new'); };
    btn.onclick = async () => {
      if (states[i] === 'ok') return P.openPiece(s.id);
      if (j.offline || !navigator.onLine) return P.toast('You are offline.');
      btn.disabled = true; st.textContent = 'Loading…';
      try { await getSong(s, states[i], dlPrefs(), (k, n) => { st.textContent = `${k + 1} of ${n}…`; }); states[i] = 'ok'; P.toast(`“${s.title}” is ready.`); }
      catch (e) { P.toast('Could not download: ' + e.message, 5000); }
      btn.disabled = false; paint(); P.checkMissing();
    };
    paint();
    ul.append(P.h('li', null, btn));
  });
}
async function refreshList(code, loud) {
  const ul = () => P.$('#pl-' + code + ' .pl-songs');
  if (!fresh.has(code)) {
    fresh.add(code);
    if (!P.ls.get('plCache.' + code, null) && ul()) await fillSongs(code, ul());
    try {
      const j = await fetchPlaylist(code);
      if (j.title) { const l = saved(), x = l.find(y => y.code === code); if (x && x.title !== j.title) { x.title = j.title; P.ls.set('playlists', l); const t = P.$('#pl-' + code + ' .pi-title'); if (t) t.textContent = j.title; } }
      if (loud) P.toast(j.offline ? 'You are offline. This is the list from your last visit.' : 'The playlist is up to date.');
    } catch (e) { fresh.delete(code); if (loud) P.toast('Could not load the playlist: ' + e.message, 5000); }
  }
  if (ul()) await fillSongs(code, ul());
}

function codeSheet() {
  const inp = P.h('input', { type: 'text', id: 'plCode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'e.g. advent-choir-k7f3qm, or a link', style: 'font-size:1.15rem;letter-spacing:.05em' });
  const err = P.h('span', { class: 'small', style: 'color:var(--danger)' });
  const go = async () => {
    const raw = inp.value; const c = cleanCode(raw);
    const src = (raw.match(/[#&]src=([^&#\s]+)/) || [])[1];
    if (src) P.ls.set('mediaBase', decodeURIComponent(src));
    if (!PL_RE.test(c)) { err.textContent = 'That code doesn’t look right. Check it with the person who gave it to you.'; return; }
    await openPlaylist(c);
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
  const open = openSet();
  box.append(P.h('h2', { class: 'lbl2', style: 'margin:4px 0 6px' }, 'Playlists'),
    P.h('ul', { class: 'alist', style: 'margin-bottom:14px' }, list.map(x => {
      const on = open.has(x.code), n = P.ls.get('plCache.' + x.code, null)?.songs?.length;
      const ul = P.h('ul', { class: 'pl-songs', hidden: !on });
      const head = P.h('button', { class: 'piece-item pl-title', 'aria-expanded': String(on), onclick: () => {
        const now = ul.hidden; ul.hidden = !now; head.setAttribute('aria-expanded', String(now)); setOpen(x.code, now);
        if (now) refreshList(x.code);
      } },
        P.h('span', { class: 'pl-chev', 'aria-hidden': 'true' }, '›'),
        P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: x.title }), n != null ? P.h('div', { class: 'pi-meta' }, n === 1 ? '1 song' : n + ' songs') : null));
      const more = P.h('button', { class: 'btn icon pl-more', 'aria-label': 'Playlist menu', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { if (P.$('#plMenu')) return closeMenu(); plMenu(e.currentTarget, x.code, x.title); } }, '⋯');
      if (on) refreshList(x.code);
      return P.h('li', { class: 'pl-item', id: 'pl-' + x.code }, P.h('div', { class: 'pl-head' }, head, more), ul);
    })),
    P.h('h2', { class: 'lbl2', style: 'margin:4px 0 6px' }, 'On this device'));
}

/* ---------------- Wiring ---------------- */
function fromHash() {
  const m = location.hash.match(/[#&]pl=([a-z0-9-]+)/); const src = location.hash.match(/[#&]src=([^&]+)/);
  if (src) try { P.ls.set('mediaBase', decodeURIComponent(src[1])); } catch {}
  if (/[#&]admin\b/.test(location.hash)) { location.replace('admin.html'); return; }
  if (m) { history.replaceState(null, '', location.pathname); openPlaylist(m[1]); }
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
