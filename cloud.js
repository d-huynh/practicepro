/* PracticePro: shared playlists (anyone with the code) and publishing to Cloudflare R2 (the admin).
   Bucket layout, all names random:  pl/<code>.json  = a playlist,  s/<key>.zip = one piece (the same bundle as Share > Whole piece). */
(() => {
'use strict';
const CFG = window.PP_CONFIG || {};
const ALPH = 'abcdefghijkmnpqrstuvwxyz23456789';   // no 0/o/1/l, easy to read out
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => ALPH[b & 31]).join('');
const PL_RE = /^[a-z2-9]{6,32}$/;
let P; // window.PP, set in start()

// R2 settings live in localStorage, but the access key ID and secret only as AES-GCM ciphertext,
// with the AES key derived from the admin's password (PBKDF2-SHA256). Unlocked keys sit in sessionStorage,
// which the browser clears when the tab closes.
const stored = () => P.ls.get('r2', null);
const unlocked = () => { try { return JSON.parse(sessionStorage.getItem('pp.r2s')); } catch { return null; } };
const keys = () => { const s = stored(), u = unlocked(); return s && s.enc && u ? { ...s, ...u } : null; };
const isAdmin = () => !!stored() || P.ls.get('admin', false);
const lock = () => { try { sessionStorage.removeItem('pp.r2s'); } catch {} };
const ITER = 600000;
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function aesKey(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(secretObj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(password, salt, ITER), new TextEncoder().encode(JSON.stringify(secretObj)));
  return { v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
async function unseal(enc, password) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, await aesKey(password, unb64(enc.salt), enc.iter), unb64(enc.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch { throw new Error('Wrong password.'); }
}
function base() {
  const k = stored();
  return ((k && k.publicUrl) || P.ls.get('mediaBase', '') || CFG.mediaBase || '').trim().replace(/\/+$/, '');
}
const pretty = c => c.length === 10 ? c.slice(0, 5) + '-' + c.slice(5) : c;
const cleanCode = s => String(s || '').toLowerCase().replace(/^.*[#&?]pl=/, '').replace(/[&#].*$/, '').replace(/[^a-z0-9]/g, '');
const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');
function shareLink(code) {
  const b = base(); const own = (CFG.mediaBase || '').replace(/\/+$/, '');
  return appUrl() + '#pl=' + code + (b && b !== own ? '&src=' + encodeURIComponent(b) : '');
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); P.toast(msg || 'Copied'); }
  catch { prompt('Copy this:', text); }
}

/* ---------------- Listener side: saved playlists ---------------- */
const saved = () => P.ls.get('playlists', []);
const songVers = () => P.ls.get('plSongs', {});   // song key -> version that is on this device

async function fetchPlaylist(code) {
  const b = base(); if (!b) throw new Error('this copy of the app does not know where playlists are stored yet');
  try {
    const r = await fetch(`${b}/pl/${code}.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.status === 404 || r.status === 403) throw Object.assign(new Error('no playlist has that code'), { gone: true });
    if (!r.ok) throw new Error('the server answered ' + r.status);
    const j = await r.json();
    if (j.format !== 'practicepro-playlist') throw new Error('that is not a PracticePro playlist');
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
// Which audio parts to fetch: the singer's own voice part (from Settings), else a full mix, else all.
// Parts they already had stay (so an update brings the new version of those too).
function wantTracks(tracks, had) {
  const my = P.ls.get('myPart', '');
  const of = t => P.partOf(P.trackLabel(t));
  let w = my ? tracks.filter(t => of(t) === my) : tracks.slice();
  if (!w.length) w = tracks.filter(t => of(t) === 'F');
  if (!w.length) w = tracks.slice();
  if (had) for (const t of tracks) if (had.has(P.trackLabel(t)) && !w.includes(t)) w.push(t);
  return w;
}
const scoreIds = j => [j.score, j.alt?.score].flatMap(sc => !sc ? [] : sc.kind === 'pdf' ? [sc.id] : sc.kind === 'images' ? sc.items.map(i => i.id) : []);
function refOf(j, id) {
  for (const t of j.tracks || []) if (t.id === id) return t;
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
    const prev = j.id ? await P.idb.get('pieces', j.id) : null, had = new Set();
    if (prev) for (const t of prev.tracks || []) if (await P.idb.get('media', t.id)) had.add(P.trackLabel(t));
    const ids = [...scoreIds(j), ...wantTracks(j.tracks || [], had).map(t => t.id)];
    for (const [k, mid] of ids.entries()) { onProgress?.(k, ids.length); await fetchMedia(j, mid); }
    id = await P.importFile(new File([JSON.stringify(j)], 'piece.json', { type: 'application/json' }), false, true);
  }
  const p = await P.idb.get('pieces', id); if (p) { p.src = { key: s.key }; await P.idb.put('pieces', p); }
  const v = songVers(); v[s.key] = s.v; P.ls.set('plSongs', v);
  return id;
}
// Opened from a piece's banner: fetch more voice parts of a playlist piece.
async function partsSheet(pid) {
  const p = await P.idb.get('pieces', pid); if (!p?.src) return;
  let j; try { j = await fetchMap(p.src.key); } catch (e) { return P.toast('Could not reach the playlist: ' + e.message, 5000); }
  const list = P.h('div', { class: 'alist' });
  for (const t of j.tracks || []) {
    const have = !!(await P.idb.get('media', t.id));
    const b = have ? null : P.h('button', { class: 'btn primary' }, 'Download');
    if (b) b.onclick = async () => {
      const done = busy(b, 'Loading…');
      try { await fetchMedia(j, t.id); b.replaceWith(P.h('span', { class: 'muted' }, 'Done')); await P.checkMissing(); }
      catch (e) { P.toast('Could not download: ' + e.message, 5000); done(); }
    };
    list.append(P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: P.trackLabel(t) }),
      P.h('span', { class: 'muted' }, [j.sizes?.[t.id] ? P.fmtSize(j.sizes[t.id]) : null, have ? 'On this device' : null].filter(Boolean).join(' · '))), b));
  }
  P.openSheet('Voice parts', list, P.h('p', { class: 'muted small', style: 'margin:0' }, 'Pick a part from the title of the piece once it is downloaded.'));
}

// Size of what a download will fetch (score + chosen parts), when the playlist lists the parts.
function dlSize(s) {
  if (!s.size) return null;
  if (!s.tracks?.length) return P.fmtSize(s.size);
  const all = s.tracks.reduce((a, t) => a + (t.size || 0), 0);
  return P.fmtSize(s.size - all + wantTracks(s.tracks).reduce((a, t) => a + (t.size || 0), 0));
}
async function playlistSheet(code, j) {
  if (!j) {
    P.toast('Loading playlist…', 1500);
    try { j = await fetchPlaylist(code); }
    catch (e) { P.toast('Could not load the playlist: ' + e.message, 5000); return; }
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
  const my = P.ls.get('myPart', '');
  const partCtl = P.h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': 'Audio to download' });
  for (const [k, l] of [['', 'All parts'], ['S', 'Soprano'], ['A', 'Alto'], ['T', 'Tenor'], ['B', 'Bass']])
    partCtl.append(P.h('button', { type: 'button', role: 'radio', 'aria-selected': k === my ? 'true' : 'false', 'aria-checked': k === my ? 'true' : 'false', onclick: () => { P.ls.set('myPart', k); playlistSheet(code, j); } }, l));
  const multi = songs.some(s => (s.tracks || []).length > 1);
  P.openSheet(j.title || 'Playlist',
    multi && !j.offline ? P.h('div', { class: 'field' }, P.h('span', { class: 'lbl2' }, 'Audio to download'), partCtl,
      P.h('span', { class: 'muted small' }, my ? 'Only your part is downloaded. You can get the others later from the piece.' : 'Every voice part is downloaded. Pick yours to save space.')) : null,
    j.offline ? P.h('p', { class: 'note', style: 'margin:0' }, 'Offline. This is the list from your last visit.') : null,
    j.note ? P.h('p', { class: 'muted', style: 'margin:0;white-space:pre-wrap', text: j.note }) : null,
    songs.length ? list : P.h('p', { class: 'muted' }, 'This playlist is empty for now.'),
    all,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Downloaded pieces stay on this device and work offline.'),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => forget(code) }, 'Remove this playlist from my library'));
}

function codeSheet() {
  const inp = P.h('input', { type: 'text', id: 'plCode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'abcde-fghij or a link', style: 'font-size:1.15rem;letter-spacing:.05em' });
  const err = P.h('span', { class: 'small', style: 'color:var(--danger)' });
  const go = async () => {
    const raw = inp.value; const c = cleanCode(raw);
    const src = (raw.match(/[#&]src=([^&#\s]+)/) || [])[1];
    if (src) P.ls.set('mediaBase', decodeURIComponent(src));
    if (!PL_RE.test(c)) { err.textContent = 'That code doesn’t look right. It has 10 letters and numbers.'; return; }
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

/* ---------------- Admin side: signed requests straight to R2 (S3 API, SigV4) ---------------- */
const te = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? te.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, te.encode(msg)));
}
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// AWS Signature Version 4 (R2 uses region "auto"). Kept separate so it can be checked against AWS's published example.
async function sign({ method, host, path, query = {}, headers, payload = 'UNSIGNED-PAYLOAD', amz, region = 'auto', keyId, secret }) {
  const day = amz.slice(0, 8);
  const all = { host, ...headers };
  const names = Object.keys(all).map(n => n.toLowerCase()).sort();
  const low = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), v]));
  const cq = Object.keys(query).sort().map(q => enc(q) + '=' + enc(query[q])).join('&');
  const creq = [method, path, cq, names.map(n => n + ':' + String(low[n]).trim()).join('\n') + '\n', names.join(';'), payload].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const sts = ['AWS4-HMAC-SHA256', amz, scope, hex(await crypto.subtle.digest('SHA-256', te.encode(creq)))].join('\n');
  let sk = await hmac('AWS4' + secret, day);
  for (const part of [region, 's3', 'aws4_request']) sk = await hmac(sk, part);
  const sig = hex(await hmac(sk, sts));
  return { cq, auth: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope},SignedHeaders=${names.join(';')},Signature=${sig}`, sig };
}

async function s3(method, key, { body, type, query = {}, cache } = {}) {
  const k = keys(); if (!k) throw new Error('add your R2 keys first');
  const host = `${k.account}.r2.cloudflarestorage.com`;
  const path = '/' + enc(k.bucket) + (key ? '/' + key.split('/').map(enc).join('/') : '');
  const amz = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const hdr = { 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': amz };
  if (type) hdr['content-type'] = type;
  if (cache) hdr['cache-control'] = cache;
  const { cq, auth } = await sign({ method, host, path, query, headers: hdr, amz, keyId: k.keyId, secret: k.secret });
  hdr.authorization = auth;
  let r;
  try { r = await fetch(`https://${host}${path}${cq ? '?' + cq : ''}`, { method, headers: hdr, body, cache: 'no-store' }); }
  catch { throw new Error('could not reach R2. Check the account ID and the bucket’s CORS rule.'); }
  if (!r.ok && !(method === 'DELETE' && r.status === 404)) {
    const t = await r.text().catch(() => '');
    const code = (t.match(/<Code>([^<]+)/) || [])[1], msg = (t.match(/<Message>([^<]+)/) || [])[1];
    throw new Error(`R2 said ${r.status}${code ? ' ' + code : ''}${msg ? ': ' + msg : ''}`);
  }
  return r;
}
async function listKeys(prefix) {
  const out = []; let token;
  do {
    const q = { 'list-type': '2', prefix }; if (token) q['continuation-token'] = token;
    const x = new DOMParser().parseFromString(await (await s3('GET', '', { query: q })).text(), 'application/xml');
    for (const c of x.getElementsByTagName('Contents')) out.push(c.getElementsByTagName('Key')[0].textContent);
    token = x.getElementsByTagName('IsTruncated')[0]?.textContent === 'true' ? x.getElementsByTagName('NextContinuationToken')[0]?.textContent : null;
  } while (token);
  return out;
}
const getJSON = async key => (await s3('GET', key)).json();
const putJSON = (key, j) => s3('PUT', key, { body: JSON.stringify(j, null, 1), type: 'application/json', cache: 'no-cache' });

let plCache = null; // admin's playlists: [{code, j}]
async function loadAll() {
  const ks = (await listKeys('pl/')).filter(k => /^pl\/[a-z2-9]+\.json$/.test(k));
  plCache = await Promise.all(ks.map(async k => ({ code: k.slice(3, -5), j: await getJSON(k).catch(() => ({ title: '(unreadable)', songs: [] })) })));
  plCache.sort((a, b) => (a.j.title || '').localeCompare(b.j.title || ''));
  return plCache;
}
async function savePl(code, j) { j.format = 'practicepro-playlist'; j.version = 1; j.updated = new Date().toISOString(); await putJSON(`pl/${code}.json`, j); }
// Deletes pieces no playlist uses any more (the map and every file it points to).
async function sweep(keysToCheck) {
  const used = new Set(plCache.flatMap(p => (p.j.songs || []).map(s => s.key)));
  for (const k of keysToCheck) {
    if (used.has(k)) continue;
    if (/\.json$/.test(k)) {
      const j = await getJSON(k).catch(() => null);
      for (const m of Object.values(j?.files || {})) await s3('DELETE', m);
      const lp = j?.id && await P.idb.get('pieces', j.id);
      if (lp?.pub?.key === k) { delete lp.pub; await P.idb.put('pieces', lp); const cur = P.current(); if (cur?.id === lp.id) delete cur.pub; }
    }
    await s3('DELETE', k);
  }
}

const extOf = n => ((n || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '').toLowerCase();
// Upload one local piece as separate files: s/<key>.json (title, lyrics, timings, list of files) and
// m/<random>.<ext> per audio part, PDF or page image. Files already uploaded are not sent again,
// and a re-upload keeps the same map name, so every playlist that has the piece gets the new version.
async function publishPiece(id, onProgress) {
  const p = await P.idb.get('pieces', id); if (!p) throw new Error('piece not found');
  const old = p.pub || {};
  const key = /\.json$/.test(old.key || '') ? old.key : `s/${rand(20)}.json`;
  const media = { ...(old.media || {}) }, sizes = { ...(old.sizes || {}) };
  const j = P.mapJSON(p); j.files = {}; j.sizes = {};
  const refs = [...p.tracks, ...[p.score, p.alt?.score].flatMap(sc => !sc ? [] : sc.kind === 'pdf' ? [sc] : sc.kind === 'images' ? sc.items : [])];
  for (const [k, ref] of refs.entries()) {
    if (!media[ref.id]) {
      const m = await P.idb.get('media', ref.id); if (!m) continue;
      onProgress?.(k, refs.length);
      const mk = `m/${rand(20)}${extOf(ref.name || m.name)}`;
      await s3('PUT', mk, { body: m.blob, type: m.type || 'application/octet-stream', cache: 'public, max-age=31536000, immutable' });
      media[ref.id] = mk; sizes[ref.id] = m.size;
    }
    j.files[ref.id] = media[ref.id]; j.sizes[ref.id] = sizes[ref.id] || 0;
  }
  await putJSON(key, j);
  for (const mid of Object.keys(media)) if (!j.files[mid]) { await s3('DELETE', media[mid]); delete media[mid]; delete sizes[mid]; }
  p.pub = { key, media, sizes, at: Date.now(), up: p.updated };
  await P.idb.put('pieces', p);
  const cur = P.current(); if (cur && cur.id === id) cur.pub = p.pub;
  const size = Object.values(j.sizes).reduce((a, b) => a + b, 0);
  return { key, id: p.id, title: p.title, part: p.part || '', size, v: rand(6),
    tracks: p.tracks.map(t => ({ id: t.id, label: P.trackLabel(t), size: j.sizes[t.id] || 0 })), was: old.key && old.key !== key ? old.key : undefined };
}

// A piece was re-uploaded: tell every playlist that has it about the new version.
// An older one-zip upload is replaced everywhere and then deleted.
async function propagate(n, skip) {
  const { was, ...entry } = n;
  for (const p of plCache) {
    if (p.code === skip) continue;
    let hit = false; for (const x of p.j.songs || []) if (x.key === entry.key || (was && x.key === was)) { Object.assign(x, entry); hit = true; }
    if (hit) await savePl(p.code, p.j);
  }
  if (was) await s3('DELETE', was).catch(() => {});
  return entry;
}

function busy(btn, label) { const old = btn.textContent; btn.disabled = true; btn.textContent = label; return () => { btn.disabled = false; btn.textContent = old; }; }

function keysSheet() {
  const k = { ...(stored() || {}), ...(unlocked() || {}) };
  const f = (id, label, val, type = 'text', ph = '') => P.h('div', { class: 'field' }, P.h('label', { for: id }, label),
    P.h('input', { type, id, value: val || '', placeholder: ph, autocomplete: type === 'password' ? 'new-password' : 'off', autocapitalize: 'off', spellcheck: 'false' }));
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const save = P.h('button', { class: 'btn primary' }, 'Save and test');
  save.onclick = async () => {
    const v = id => P.$('#' + id).value.trim();
    const n = { account: v('rAcc'), bucket: v('rBucket'), publicUrl: v('rPub').replace(/\/+$/, '') };
    const sec = { keyId: v('rKey'), secret: v('rSecret') };
    const pw = P.$('#rPw').value, pw2 = P.$('#rPw2').value;
    if (!n.account || !n.bucket || !sec.keyId || !sec.secret) { err.textContent = 'Fill in the account ID, bucket and both keys.'; return; }
    if (n.publicUrl && !/^https:\/\//.test(n.publicUrl)) { err.textContent = 'The public URL starts with https://'; return; }
    if (pw.length < 8) { err.textContent = 'Choose a password of at least 8 characters.'; return; }
    if (pw !== pw2) { err.textContent = 'The two passwords don’t match.'; return; }
    const prevS = stored(), prevU = unlocked();
    const done = busy(save, 'Testing…');
    try {
      sessionStorage.setItem('pp.r2s', JSON.stringify(sec));
      P.ls.set('r2', { ...n, enc: { v: 0 } });   // temporary, so the test request can run
      await listKeys('pl/');
      save.textContent = 'Encrypting…';
      P.ls.set('r2', { ...n, enc: await seal(sec, pw) });
      P.toast('Connected to R2. Keys saved, locked with your password.'); adminSheet();
    } catch (e) {
      err.textContent = e.message;
      if (prevS) P.ls.set('r2', prevS); else localStorage.removeItem('pp.r2');
      if (prevU) sessionStorage.setItem('pp.r2s', JSON.stringify(prevU)); else lock();
    }
    done();
  };
  P.openSheet('R2 keys',
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Use a key that can only read and write this one bucket. The keys are stored in this browser encrypted with your password. You unlock them once per visit.'),
    f('rAcc', 'Account ID', k.account, 'text', '32 letters and numbers'),
    f('rBucket', 'Bucket name', k.bucket, 'text', 'practicepro'),
    f('rKey', 'Access key ID', k.keyId),
    f('rSecret', 'Secret access key', k.secret, 'password'),
    f('rPub', 'Public bucket URL', k.publicUrl, 'text', 'https://pub-….r2.dev'),
    f('rPw', 'Password to lock the keys', '', 'password', 'At least 8 characters'),
    f('rPw2', 'Password again', '', 'password'),
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'There is no way to recover this password. If you forget it, enter the keys again (you can make a new token in Cloudflare).'),
    err, save,
    stored() ? P.h('button', { class: 'linkbtn', type: 'button', onclick: () => { if (confirm('Remove the R2 keys from this browser?')) { localStorage.removeItem('pp.r2'); lock(); P.ls.set('admin', false); P.closeSheet(); P.toast('Keys removed.'); } } }, 'Remove keys from this browser') : null);
}

function unlockSheet() {
  const pw = P.h('input', { type: 'password', id: 'uPw', autocomplete: 'current-password' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const go = P.h('button', { class: 'btn primary' }, 'Unlock');
  const run = async () => {
    if (!pw.value) return;
    const done = busy(go, 'Unlocking…');
    try { sessionStorage.setItem('pp.r2s', JSON.stringify(await unseal(stored().enc, pw.value))); adminSheet(); }
    catch (e) { err.textContent = e.message; pw.select(); done(); }
  };
  go.onclick = run; pw.onkeydown = e => { if (e.key === 'Enter') run(); };
  P.openSheet('Unlock publishing',
    P.h('div', { class: 'field' }, P.h('label', { for: 'uPw' }, 'Password'), pw), err, go,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Your keys stay unlocked until you close this tab or tap Lock.'),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, 'Forgot the password? Enter the keys again'));
  setTimeout(() => pw.focus(), 50);
}

async function adminSheet() {
  const st = stored();
  if (!st || !st.enc || !st.enc.ct) return keysSheet();
  if (!keys()) return unlockSheet();
  const list = P.h('div', { class: 'alist' }, P.h('p', { class: 'muted' }, 'Loading…'));
  const newBtn = P.h('button', { class: 'btn primary' }, 'New playlist');
  newBtn.onclick = async () => {
    const title = (prompt('Name of the new playlist', 'Christmas concert') || '').trim(); if (!title) return;
    const done = busy(newBtn, 'Creating…');
    try { const code = rand(10); const j = { title, songs: [] }; await savePl(code, j); plCache.push({ code, j }); editPl(code); }
    catch (e) { P.toast(e.message, 6000); }
    done();
  };
  P.openSheet('Publishing', newBtn, list,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Playlists and pieces are stored in your R2 bucket under random names. There is no public list: people need the code.'),
    P.h('div', { class: 'row', style: 'justify-content:space-between' },
      P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, 'R2 keys'),
      P.h('button', { class: 'linkbtn', type: 'button', onclick: () => { lock(); P.closeSheet(); P.toast('Publishing locked.'); } }, 'Lock')));
  try {
    await loadAll(); list.textContent = '';
    if (!plCache.length) list.append(P.h('p', { class: 'muted' }, 'No playlists yet.'));
    for (const { code, j } of plCache) list.append(P.h('button', { class: 'piece-item', onclick: () => editPl(code) },
      P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: j.title || 'Untitled' }), P.h('div', { class: 'pi-meta' }, `${(j.songs || []).length} pieces · code ${pretty(code)}`))));
  } catch (e) { list.textContent = ''; list.append(P.h('p', { class: 'small', style: 'color:var(--danger)', text: e.message })); }
}

async function editPl(code) {
  const ent = plCache.find(p => p.code === code); if (!ent) return adminSheet();
  const j = ent.j; j.songs = j.songs || [];
  const local = new Map((await P.idb.all('pieces')).map(p => [p.id, p]));
  const link = shareLink(code);
  const songs = P.h('div', { class: 'alist' });
  for (const [i, s] of j.songs.entries()) {
    const lp = local.get(s.id);
    const legacy = lp && lp.pub?.key === s.key && /\.zip$/.test(s.key);
    const changed = lp && lp.pub?.key === s.key && ((lp.updated || 0) > (lp.pub.up || 0) || legacy);
    const up = changed ? P.h('button', { class: 'btn primary' }, legacy ? 'Split into parts' : 'Upload changes') : null;
    if (up) up.onclick = async () => {
      const done = busy(up, 'Uploading…');
      try {
        await propagate(await publishPiece(s.id, (a, b) => { up.textContent = `File ${a + 1} of ${b}…`; }));
        P.toast('Uploaded. Singers see “Update” next time they open the playlist.'); editPl(code);
      } catch (e) { P.toast(e.message, 6000); done(); }
    };
    const rm = P.h('button', { class: 'btn icon', 'aria-label': 'Remove ' + s.title }, '✕');
    rm.onclick = async () => {
      if (!confirm(`Remove “${s.title}” from this playlist?`)) return;
      rm.disabled = true;
      try { j.songs.splice(i, 1); await savePl(code, j); await sweep([s.key]); editPl(code); }
      catch (e) { P.toast(e.message, 6000); rm.disabled = false; }
    };
    songs.append(P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: s.title }),
      P.h('span', { class: 'muted' }, [s.part, s.size ? P.fmtSize(s.size) : null, changed ? 'Changed on this device' : !lp ? 'Not on this device' : null].filter(Boolean).join(' · '))), up, rm));
  }
  const add = P.h('button', { class: 'btn primary' }, 'Add pieces');
  add.onclick = () => addSheet(code);
  const ren = P.h('button', { class: 'linkbtn', type: 'button' }, 'Rename');
  ren.onclick = async () => { const t = (prompt('Playlist name', j.title) || '').trim(); if (!t || t === j.title) return; j.title = t; try { await savePl(code, j); editPl(code); } catch (e) { P.toast(e.message, 6000); } };
  const del = P.h('button', { class: 'linkbtn', type: 'button', style: 'color:var(--danger)' }, 'Delete playlist');
  del.onclick = async () => {
    if (!confirm(`Delete “${j.title}”? People with the code won’t be able to open it any more. Pieces not used in another playlist are deleted from R2 too.`)) return;
    try { await s3('DELETE', `pl/${code}.json`); plCache = plCache.filter(p => p.code !== code); await sweep(j.songs.map(s => s.key)); P.toast('Playlist deleted.'); adminSheet(); }
    catch (e) { P.toast(e.message, 6000); }
  };
  const note = P.h('textarea', { id: 'plNote', rows: 2, style: 'min-height:0;font-family:var(--f-ui)', placeholder: 'Optional note for singers' });
  note.value = j.note || '';
  note.onchange = async () => { j.note = note.value.trim() || undefined; try { await savePl(code, j); P.toast('Note saved.'); } catch (e) { P.toast(e.message, 6000); } };
  P.openSheet(j.title || 'Playlist',
    P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, 'Code ' + pretty(code)), P.h('span', { class: 'muted', text: link })),
      P.h('button', { class: 'btn primary', onclick: () => copy(link, 'Link copied. Send it to your singers.') }, 'Copy link')),
    P.h('div', { class: 'field' }, P.h('label', { for: 'plNote' }, 'Note'), note),
    P.h('span', { class: 'lbl2' }, `Pieces (${j.songs.length})`),
    j.songs.length ? songs : P.h('p', { class: 'muted', style: 'margin:0' }, 'No pieces yet.'),
    add,
    P.h('div', { class: 'row', style: 'justify-content:space-between' }, P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, '‹ All playlists'), ren, del));
}

async function addSheet(code) {
  const ent = plCache.find(p => p.code === code); const j = ent.j;
  const inList = new Set(j.songs.map(s => s.id));
  const pieces = (await P.idb.all('pieces')).filter(p => !p.demo && !inList.has(p.id)).sort((a, b) => a.title.localeCompare(b.title));
  const box = P.h('div', { class: 'alist' });
  const picks = new Set();
  for (const p of pieces) {
    const o = P.h('button', { class: 'opt', type: 'button', style: 'text-align:left;background:var(--surface);width:100%' },
      P.h('span', { class: 'check', 'aria-hidden': 'true' }), P.h('div', null, P.h('b', { text: p.title }), P.h('span', { class: 'muted' }, [p.part, p.pub ? 'Already uploaded' : null].filter(Boolean).join(' · '))));
    o.onclick = () => { picks.has(p.id) ? picks.delete(p.id) : picks.add(p.id); o.classList.toggle('sel', picks.has(p.id)); go.disabled = !picks.size; go.textContent = picks.size ? `Upload ${picks.size}` : 'Upload'; };
    box.append(o);
  }
  const go = P.h('button', { class: 'btn primary', disabled: true }, 'Upload');
  go.onclick = async () => {
    let k = 0;
    go.disabled = true;
    try {
      for (const id of picks) {
        go.textContent = `Uploading ${++k} of ${picks.size}…`;
        const p = await P.idb.get('pieces', id);
        // Already uploaded and unchanged: reuse the file that is there.
        const reuse = p.pub && /\.json$/.test(p.pub.key) && (p.updated || 0) <= (p.pub.up || 0) && plCache.flatMap(x => x.j.songs || []).find(s => s.key === p.pub.key);
        if (reuse) { j.songs.push({ ...reuse }); continue; }
        const n = await publishPiece(id, (a, b) => { go.textContent = `Uploading ${k} of ${picks.size} (file ${a + 1} of ${b})…`; }); j.songs.push(await propagate(n, code));
      }
      await savePl(code, j);
      P.toast('Added. Singers see the new pieces next time they open the playlist.'); editPl(code);
    } catch (e) { P.toast(e.message, 6000); go.disabled = false; go.textContent = 'Try again'; await savePl(code, j).catch(() => {}); }
  };
  P.openSheet('Add pieces',
    pieces.length ? box : P.h('p', { class: 'muted' }, 'Every piece in your library is already in this playlist. (The example piece can’t be added.)'),
    go,
    P.h('p', { class: 'muted small', style: 'margin:0' }, 'Each audio part, score and the timings are uploaded as separate files with random names, so singers can download only their part.'),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, '‹ Back'));
}

/* ---------------- Wiring ---------------- */
function fromHash() {
  const m = location.hash.match(/[#&]pl=([a-z2-9]+)/); const src = location.hash.match(/[#&]src=([^&]+)/);
  if (src) try { P.ls.set('mediaBase', decodeURIComponent(src[1])); } catch {}
  if (/[#&]admin\b/.test(location.hash)) { P.ls.set('admin', true); history.replaceState(null, '', location.pathname); adminSheet(); return; }
  if (m) { history.replaceState(null, '', location.pathname); playlistSheet(m[1]); }
}

window.PPX = {
  partsSheet,
  _sign: sign,
  settingsItems: () => isAdmin() ? [P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, 'Publishing'), P.h('span', { class: 'muted' }, 'Upload pieces to your R2 bucket and share playlists by code.')), P.h('button', { class: 'btn', onclick: adminSheet }, 'Open'))] : [],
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
