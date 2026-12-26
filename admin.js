/* PracticePro Publishing (admin.html): upload pieces from this browser's library to Cloudflare R2 and manage playlists.
   Signed S3 requests straight from the browser; keys stored encrypted with the admin's password. */
(() => {
'use strict';
const CFG = window.PP_CONFIG || {};
const ALPH = 'abcdefghijkmnpqrstuvwxyz23456789';   // no 0/o/1/l, easy to read out
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => ALPH[b & 31]).join('');

/* ---------------- Small page toolkit (the same helpers the app uses) ---------------- */
const $ = (s, el = document) => el.querySelector(s);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
const ls = PPS.ls;
let toastT;
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
const fmtSize = b => b > 1e6 ? (b / 1e6).toLocaleString(PPI.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const stripExt = n => (n || '').replace(/\.[a-z0-9]{2,4}$/i, '');
const trackLabel = t => t.label || stripExt(t.name);
// For display: the track name "Pronunciation" (stored in English) shows in the app's language.
const trackLabelT = t => t.label === 'Pronunciation' ? tx('Pronunciation') : trackLabel(t);
// The app's library (same IndexedDB database, same origin).
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('practicepro', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('pieces', { keyPath: 'id' }); d.createObjectStore('media', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode); const r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { get: (s, k) => run(s, 'readonly', st => st.get(k)), put: (s, v) => run(s, 'readwrite', st => st.put(v)), change: (s, k, fn) => run(s, 'readwrite', st => { const q = st.get(k); q.onsuccess = () => { if (q.result && fn(q.result)) st.put(q.result); }; }), all: s => run(s, 'readonly', st => st.getAll()) };
})();
// Each "sheet" is the whole page here.
function openSheet(title, ...content) {
  const panel = $('#panel'); panel.textContent = '';
  panel.append(h('h2', { class: 'admin-title', text: title }), ...content.filter(c => c != null && c !== false));
  scrollTo(0, 0);
}
// Back button (phones): one history entry per level. Playlist list (this page's own entry) › a playlist
// ({a:'pl'}) › a sheet of that playlist ({a:'sub'}). Back from the first level returns to the app.
let navSkip = 0;
const navD = () => history.state?.d || 0;
const navPush = st => history.pushState({ ...st, d: navD() + 1 }, '');
const sub = (code, fn) => (...a) => { if (history.state?.a !== 'sub') navPush({ a: 'sub', code }); return fn(...a); };
window.addEventListener('popstate', () => {
  if (navSkip) { navSkip--; return; }
  const st = history.state;
  if (st?.a === 'pl') editPl(st.code); else if (st?.a !== 'sub') adminSheet();
});
// To the app: step back through this page's entries to the app when that is where we came from (keeps the
// app's own back history clean); otherwise open it.
function toApp() {
  const app = location.origin + location.pathname.replace(/admin\.html$/, '');
  if (document.referrer && document.referrer.startsWith(app) && !/admin\.html/.test(document.referrer) && history.length > 1) history.go(-(navD() + 1));
  else location.href = app;
}
document.addEventListener('click', e => { const a = e.target.closest('a[href="./"]'); if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); toApp(); } });
const P = { $, h, ls, idb, toast, openSheet, closeSheet: () => adminSheet(), fmtSize, trackLabel, mapJSON: p => PPF.mapJSON(p), current: () => null };

function base() {
  const k = stored();
  return ((k && k.publicUrl) || P.ls.get('mediaBase', '') || CFG.mediaBase || '').trim().replace(/\/+$/, '');
}
const pretty = c => /^[a-z2-9]{10}$/.test(c) ? c.slice(0, 5) + '-' + c.slice(5) : c;
// Readable codes: the name you choose plus a random tail, so a code can't be guessed from the name alone.
const codeName = (s, max = 40) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const TAIL = 6;
const makeCode = name => (codeName(name) ? codeName(name) + '-' : '') + rand(TAIL);
const appUrl = () => location.origin + location.pathname.replace(/(index|admin)\.html$/, '');
function shareLink(code) {
  const b = base(); const own = (CFG.mediaBase || '').replace(/\/+$/, '');
  return appUrl() + '#pl=' + code + (b && b !== own ? '&src=' + encodeURIComponent(b) : '');
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); P.toast(msg || tx('Copied')); }
  catch { prompt(tx('Copy this:'), text); }
}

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
  } catch { throw new Error(tx('Wrong password.')); }
}
/* Passwords of protected playlists, so this browser can update them without asking each time.
   Kept as their keys (not the passwords), encrypted with a random "vault" key that sits inside the sealed R2 keys. */
const C = PPF.crypt;
const vault = () => unlocked()?.vault || null;
let plKeysMem = null;
async function plKeys() {
  if (plKeysMem) return plKeysMem;
  const e = P.ls.get('plKeys', null), v = vault();
  plKeysMem = {};
  if (e && v) try { plKeysMem = await C.open(v, e); } catch {}
  return plKeysMem;
}
async function setPlKey(code, lock) {
  const all = await plKeys();
  if (lock) all[code] = { salt: lock.salt, iter: lock.iter, key: lock.key }; else delete all[code];
  if (vault()) P.ls.set('plKeys', await C.seal(vault(), all));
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
  const k = keys(); if (!k) throw new Error(tx('add your R2 keys first'));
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
  catch { throw new Error(tx('could not reach R2. Check the account ID and the bucket’s CORS rule.')); }
  if (!r.ok && !(method === 'DELETE' && r.status === 404)) {
    const t = await r.text().catch(() => '');
    const code = (t.match(/<Code>([^<]+)/) || [])[1], msg = (t.match(/<Message>([^<]+)/) || [])[1];
    throw new Error(tx('R2 said') + ` ${r.status}${code ? ' ' + code : ''}${msg ? ': ' + msg : ''}`);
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

let plCache = null; // admin's playlists: [{code, j, lock?: {salt, iter, key}, sealed?: file still locked}]
async function readPl(code, raw) {
  if (!C.isLocked(raw)) return { code, j: raw };
  const k = (await plKeys())[code];
  if (k && k.salt === raw.lock.salt) try { return { code, j: await C.openPlaylist(raw, k.key), lock: { ...k, iter: raw.lock.iter } }; } catch {}
  return { code, j: { title: tx('Locked playlist'), songs: [] }, sealed: raw };
}
async function loadAll() {
  const ks = (await listKeys('pl/')).filter(k => /^pl\/[a-z0-9-]+\.json$/.test(k));
  const all = await Promise.all(ks.map(async k => readPl(k.slice(3, -5), await getJSON(k).catch(() => ({ title: tx('(unreadable)'), songs: [] })))));
  plCache = all.filter(p => !p.j.movedTo);   // old codes that forward to a new one are not listed
  plCache.sort((a, b) => (a.j.title || '').localeCompare(b.j.title || ''));
  return plCache;
}
const lockOf = code => plCache?.find(p => p.code === code)?.lock || null;
// The app's copy of a playlist on this device: its songs' keys go into the key store (format.js, PPF.keys).
const inApp = code => !!P.ls.get('plCache.' + code, null);
async function toCache(code, j, lock, at) { P.ls.set('plCache.' + code, await PPF.keys.hideList({ ...j, _code: code, _lock: lock ? true : undefined, _at: at })); }
async function savePl(code, j, lock = lockOf(code), opt = {}) {
  if (plCache?.find(p => p.code === code)?.sealed) throw new Error(tx('Enter this playlist’s password first.'));
  j.format = 'practicepro-playlist'; j.version = 1; j.updated = new Date().toISOString();
  dedupe(j);
  if (PPF.keys.inSongs(j.songs).some(PPF.keys.isName)) throw new Error('a song key is only a name');   // useless on any other device: never online
  if (!opt.noRefresh) await refreshSongs(j.songs || []);
  const body = lock ? await C.lockPlaylist(lock, j) : j;
  await putJSON(`pl/${code}.json`, body);
  // This browser's app shows its saved copy of the playlist until it fetches again: give it this version now
  // (same device, nothing is transferred).
  if (inApp(code)) await toCache(code, j, lock, Date.now());
  // Read it back the way singers do (public URL), so the page can show that the cloud really has it.
  const ent = plCache?.find(p => p.code === code);
  const v = await checkOnline(code, body);
  if (ent) ent.online = v;
  return v;
}
// What singers get from the public bucket URL right now: { ok: same as just written, at: its `updated` or null, err }.
async function checkOnline(code, expect) {
  const b = base(); if (!b) return { ok: null, err: tx('no public bucket URL set') };
  try {
    const r = await fetch(`${b}/pl/${code}.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return { ok: false, err: tx('the server answered {status}', { status: r.status }) };
    const raw = await r.json();
    const same = expect ? JSON.stringify(raw) === JSON.stringify(JSON.parse(JSON.stringify(expect))) : null;
    let at = raw.updated || null;
    if (!at && raw.ct) { const k = lockOf(code)?.key; if (k) at = (await C.openPlaylist(raw, k).catch(() => null))?.updated || null; }
    return { ok: same, at, checked: Date.now() };
  } catch (e) { return { ok: false, err: e.message }; }
}
// One entry per song (same map key): earlier "Add pieces" runs could list a song twice. The first place is kept,
// with the newest entry's data. Returns how many were dropped.
const updAt = s => typeof s.updated === 'number' ? s.updated : Date.parse(s.updated) || 0;
function dedupe(j) {
  const at = new Map(), out = [];
  for (const s of j.songs || []) {
    const i = s.key ? at.get(s.key) : undefined;
    if (i == null) { if (s.key) at.set(s.key, out.length); out.push(s); }
    else if (updAt(s) > updAt(out[i])) { if (!s.note && out[i].note) s.note = out[i].note; out[i] = s; }
  }
  const n = (j.songs || []).length - out.length; if (n) j.songs = out;
  return n;
}
// Add or refresh a song in a playlist: an entry with the same map key is replaced, not added again.
function upsert(j, e) { const i = j.songs.findIndex(x => x.key === e.key); if (i < 0) { j.songs.push(e); return e; } return Object.assign(j.songs[i], e); }
// A piece map from the bucket, opened with its key when it is sealed.
const getMap = async (key, k) => C.readMap(await getJSON(key), k);
// The song's map online is the one source of truth: a playlist entry is only a copy of its title, date,
// version, track list and sizes (so the app can list songs without fetching every map). entryFromMap builds
// that copy; uploads and every playlist save write it, so entries can't drift from their maps.
const fileSize = async (m, rid) => {
  if (m.sizes?.[rid]) return m.sizes[rid];
  const mk = m.files?.[rid]; if (!mk) return 0;
  const r = await s3('HEAD', mk).catch(() => null);   // older uploads stored no size for files reused from another copy
  return +(r?.headers?.get('content-length') || 0);
};
async function entryFromMap(m) {
  const ids = [...new Set(Object.keys(m.files || {}))], sz = {};
  await Promise.all(ids.map(async rid => { sz[rid] = await fileSize(m, rid); }));
  const tracks = (m.tracks || []).map(t => ({ id: t.id, label: t.label || P.trackLabel(t), parts: Array.isArray(t.parts) ? t.parts : undefined,
    size: [t.id, ...(t.more || []).map(x => x.id)].reduce((a, rid) => a + (sz[rid] || 0), 0) }));
  return { title: m.title, part: m.part || '', rev: m.rev || undefined, updated: Date.parse(m.updated) || undefined,
    size: Object.values(sz).reduce((a, b) => a + b, 0), tracks, sizes: sz };
}
const updAtOf = s => typeof s.updated === 'number' ? s.updated : Date.parse(s.updated) || 0;
// Re-read every song's map online and copy its data into the entry. An entry whose map is a newer version
// (other rev, or a later date when there is no rev) gets a new version mark, so singers see "Update".
// Returns how many entries changed. A map that can't be read leaves its entry as it is.
const seenMap = new Map();   // song maps read online during this visit (key -> map)
async function refreshSongs(songs, report) {
  let n = 0;
  await Promise.all(songs.map(async s => {
    if (!/\.json$/.test(s.key || '')) return;
    const m = await getMap(s.key, s.k).catch(e => { report?.push({ s, err: e.message }); return null; }); if (!m) return;
    seenMap.set(s.key, m);
    if (m.format === 'practicepro-sealed') { report?.push({ s, err: tx('encrypted, and this playlist has no key for it') }); return; }
    const { sizes, ...e } = await entryFromMap(m);
    // Tracks the map lists without an audio file online (their audio was never uploaded).
    report?.push({ s, noFile: (m.tracks || []).filter(t => !m.files?.[t.id]).map(trackLabelT) });
    const newer = e.rev ? e.rev !== s.rev : (e.updated || 0) > updAtOf(s);
    const before = JSON.stringify(s);
    Object.assign(s, { ...e, title: e.title || s.title, updated: e.updated || s.updated });
    if (!e.rev) delete s.rev;
    if (newer && s.v) s.v = rand(6);
    if (JSON.stringify(s) !== before) { n++; if (report) report[report.length - 1].changed = true; }
  }));
  return n;
}
// "Update from songs" on a playlist's page: re-read every song's map, always save the playlist, and say what was found.
async function refreshNow(code, btn) {
  const ent = plCache.find(p => p.code === code), j = ent.j, done = busy(btn, tx('Reading the songs…')), rep = [];
  try {
    const n = dedupe(j) + await refreshSongs(j.songs, rep);
    await savePl(code, j, undefined, { noRefresh: true });
    const lines = rep.map(r => P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: r.s.title }),
      P.h('span', { class: 'muted', style: r.err || r.noFile?.length ? 'color:var(--danger)' : '' },
        r.err ? tx('Could not read its map: {message}', { message: r.err })
          : [r.changed ? tx('Updated from its map') : tx('Already matched its map'), r.noFile?.length ? tx('No audio file online for: {tracks}', { tracks: r.noFile.join(', ') }) : null].filter(Boolean).join(' · ')))));
    P.openSheet(tx('Update from songs'), P.h('p', { class: 'muted', style: 'margin:0' }, n ? txn('Saved. {n} entries changed.', n) : tx('Saved. Every entry already matched its song.')), ...lines,
      P.h('button', { class: 'btn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back to the playlist')));
  } catch (e) { P.toast(e.message, 6000); done(); }
}
// Deletes pieces no playlist uses any more (the map and every file it points to).
// songs: playlist entries ({key, k}). Pieces in a playlist this browser can't open count as used.
async function sweep(songs) {
  if (plCache.some(p => p.sealed)) return;
  const used = new Set(plCache.flatMap(p => (p.j.songs || []).map(s => s.key)));
  for (const { key: k, k: pk } of songs) {
    if (used.has(k)) continue;
    if (/\.json$/.test(k)) {
      const j = await getMap(k, pk).catch(() => null);
      for (const m of Object.values(j?.files || {})) await s3('DELETE', m);
      const lp = j?.id && await P.idb.get('pieces', j.id);
      if (lp?.pub?.key === k) { delete lp.pub; await P.idb.put('pieces', lp); const cur = P.current(); if (cur?.id === lp.id) delete cur.pub; }
    }
    await s3('DELETE', k);
  }
}

/* ---------------- File names online ----------------
   m/<readable part>-<12 random characters>.<ext>. Whoever gets hold of a file's address can read its name, so the
   readable part can be chosen (Dan 2026-12-23): one name per song, plus the voice part, or a name per file. An empty
   name leaves only the random part. A chosen name is kept in the song's map (fileName), for files added later. */
const titleName = title => codeName(title, 30);
const VOICE_WORD = /^(?:soprano|mezzo|alto|tenor|baritone|bass|tutti|full|mix|[satb]?[12]?)$/;
// The voice part (track name) without the words of the title, which a file name often repeats.
const fileTail = (label, title) => { const w = new Set(codeName(title, 200).split('-')); return codeName(codeName(label, 200).split('-').filter(x => VOICE_WORD.test(x) || !w.has(x)).join('-'), 20); };
const fileStem = (name, label, title) => [name, fileTail(label, title)].filter(Boolean).join('-');
const mediaKey = (stem, ext) => `m/${stem ? stem + '-' : ''}${rand(12)}${ext}`;
const keyExt = mk => (mk.match(/\.[a-z0-9]{2,5}$/i) || [''])[0];
// The readable part of a file name online (older uploads: title-random-part, or 20 random characters only).
function readable(mk) {
  const w = mk.replace(/^m\//, '').replace(/\.[a-z0-9]{2,5}$/i, '').split('-'), i = w.findLastIndex(x => /^(?:[a-km-np-z2-9]{12}|[a-km-np-z2-9]{20})$/.test(x));
  if (i >= 0) w.splice(i, 1);
  return w.join('-');
}
// Every file of a piece or a piece map: { id, label: the track it belongs to ('' for the score), show: its name in lists }.
function songFiles(m) {
  const out = [];
  for (const t of m.tracks || []) {
    out.push({ id: t.id, label: P.trackLabel(t), show: trackLabelT(t) });
    (t.more || []).forEach((x, n) => out.push({ id: x.id, label: P.trackLabel(t), show: tx('{track}, file {n}', { track: trackLabelT(t), n: n + 2 }) }));
  }
  for (const sc of [m.score, m.alt?.score]) {
    if (sc?.kind === 'pdf') out.push({ id: sc.id, label: '', show: tx('Score') });
    if (sc?.kind === 'images') sc.items.forEach((it, n) => out.push({ id: it.id, label: '', show: tx('Page {n}', { n: n + 1 }) }));
  }
  return out.filter((f, i) => out.findIndex(x => x.id === f.id) === i);
}
// Fields for the names: one for the song, and one per file (folded). files: songFiles(), with `key` when already online.
function nameBox(id, m, files, onChange) {
  const start = m.fileName ?? titleName(m.title);
  const rows = files.map((f, n) => {
    const was = f.key ? readable(f.key) : fileStem(start, f.label, m.title);
    const inp = P.h('input', { type: 'text', id: `fn-${id}-${n}`, value: was, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: tx('random characters only') });
    return { ...f, was, inp, own: false };
  });
  const main = P.h('input', { type: 'text', id: 'fn-' + id, value: start, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: tx('random characters only') });
  const pv = P.h('span', { class: 'muted small', style: 'overflow-wrap:anywhere' });
  const stem = r => codeName(r.inp.value, 64);
  const paint = () => {
    const l = rows.slice(0, 3).map(r => (stem(r) ? stem(r) + '-' : '') + '•••' + (r.key ? keyExt(r.key) : ''));
    pv.textContent = l.join(', ') + (rows.length > 3 ? ', …' : '');
  };
  const typed = () => { paint(); onChange?.(); };
  let touched = false;
  main.oninput = () => { touched = true; for (const r of rows) if (!r.own) r.inp.value = fileStem(codeName(main.value), r.label, m.title); typed(); };
  for (const r of rows) r.inp.oninput = () => { r.own = true; typed(); };
  const el = P.h('div', { class: 'field' }, P.h('label', { for: 'fn-' + id }, tx('File name online')), main, pv,
    rows.length ? P.h('details', { class: 'adv', style: 'border:0;padding:0' }, P.h('summary', { class: 'small' }, tx('Name each file')),
      ...rows.map((r, n) => P.h('div', { class: 'field' }, P.h('label', { for: `fn-${id}-${n}`, class: 'small' }, r.show), r.inp))) : null);
  paint();
  return { el, base: () => touched ? codeName(main.value) : start, stems: () => Object.fromEntries(rows.map(r => [r.id, stem(r)])),
    changed: () => rows.filter(r => r.key && stem(r) !== r.was) };
}
// Renames files of a song that is online. The bucket can't rename: each file is stored again under its new name, then
// the song's map points at the new names, and only then the old ones are deleted. Content and version stay the same.
// Singers' copies pick up the new names with the playlist, or when a file is gone under its old name (cloud.js, refreshSrc).
async function renameFiles(s, base, stems, onProgress) {
  const m = await getMap(s.key, s.k);
  if (m.format === 'practicepro-sealed') throw new Error(tx('encrypted, and this playlist has no key for it'));
  const ids = Object.keys(stems).filter(id => m.files?.[id]), old = [], files = { ...m.files };
  try {
    for (const [n, id] of ids.entries()) {
      onProgress?.(n, ids.length);
      const mk = m.files[id], nk = mediaKey(stems[id], keyExt(mk)), body = await (await s3('GET', mk)).blob();
      const type = s.k ? 'application/octet-stream' : body.type || refOf(m, id).type || 'application/octet-stream';
      await s3('PUT', nk, { body, type, cache: 'public, max-age=31536000, immutable' });
      files[id] = nk; old.push(mk);
    }
  } catch (e) { for (const id of ids) if (files[id] !== m.files[id]) await s3('DELETE', files[id]).catch(() => {}); throw e; }
  m.files = files;
  if (base === titleName(m.title)) delete m.fileName; else m.fileName = base;
  await putJSON(s.key, s.k ? await C.sealMap(s.k, m) : m);
  seenMap.set(s.key, m);
  for (const lp of await P.idb.all('pieces')) {
    let hit = false;
    if (lp.pub?.key === s.key) { lp.pub = { ...lp.pub, media: { ...(lp.pub.media || {}), ...files } }; hit = true; }
    if (lp.src?.key === s.key) { lp.src = { ...lp.src, files: { ...files } }; hit = true; }
    if (hit) await P.idb.put('pieces', lp);
  }
  let left = 0;
  for (const mk of old) await s3('DELETE', mk).catch(() => { left++; });
  const { sizes: _s, ...e } = await entryFromMap(m);
  await propagate({ key: s.key, k: s.k, id: s.id, ...e, title: e.title || s.title, v: rand(6), updated: e.updated || s.updated });
  return left;
}
async function renameSheet(code, s) {
  const back = P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back to the playlist'));
  P.openSheet(tx('File names online'), P.h('p', { class: 'muted' }, tx('Loading…')), back);
  let m;
  try { m = await getMap(s.key, s.k); if (m.format === 'practicepro-sealed') throw new Error(tx('encrypted, and this playlist has no key for it')); }
  catch (e) { P.toast(e.message, 6000); return editPl(code); }
  const go = P.h('button', { class: 'btn primary', type: 'button' });
  const box = nameBox('song', m, songFiles(m).filter(f => m.files?.[f.id]).map(f => ({ ...f, key: m.files[f.id] })), () => paint());
  const paint = () => { const n = box.changed().length; go.disabled = !n; go.textContent = n ? txn('Rename {n} files', n) : tx('Rename'); };
  go.onclick = async () => {
    const all = box.stems(), done = busy(go, tx('Renaming…'));
    try {
      const left = await renameFiles(s, box.base(), Object.fromEntries(box.changed().map(r => [r.id, all[r.id]])), (a, b) => { go.textContent = tx('File {a} of {b}…', { a: a + 1, b }); });
      P.toast(left ? txn('Renamed, but {n} old files could not be deleted.', left) : tx('Renamed. The old file links no longer work.'), 5000); editPl(code);
    } catch (e) { P.toast(e.message, 6000); done(); }
  };
  P.openSheet(tx('File names online'), P.h('p', { class: 'muted', style: 'margin:0' }, tx('“{title}”: anyone who gets a file’s link can read its name. Random characters are always added. The title singers see in the app stays the same.', { title: s.title })),
    box.el, go,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Each file is stored again under its new name, then the old one is deleted. Playlists keep working. Title and artist saved inside an MP3 don’t change.')), back);
  paint();
}
// Name fields for a piece that is about to be uploaded for the first time; null when it is online already (its page has "File names…").
const isOnline = p => /\.json$/.test(p.pub?.key || p.src?.key || '');
const newNames = p => isOnline(p) ? null : nameBox(p.id.replace(/[^a-z0-9]/gi, ''), p, songFiles(p));
const namesOf = box => box ? { base: box.base(), files: box.stems() } : undefined;

const extOf = n => ((n || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '').toLowerCase();
// Upload one local piece as separate files: s/<key>.json (title, lyrics, timings, list of files) and
// m/<random>.<ext> per audio part, PDF or page image. Files already uploaded are not sent again,
// and a re-upload keeps the same map name, so every playlist that has the piece gets the new version.
async function publishPiece(id, onProgress, opt = {}) {
  const p = await P.idb.get('pieces', id); if (!p) throw new Error('piece not found');
  // A song downloaded from one of your playlists is yours too: update its upload instead of making a second one.
  const fromSrc = /\.json$/.test(p.src?.key || '') ? { key: p.src.key, media: { ...(p.src.files || {}) }, sizes: { ...(p.src.sizes || {}) }, k: p.src.k } : null;
  let old = p.pub ? { ...p.pub, media: { ...(p.pub.media || {}) }, sizes: { ...(p.pub.sizes || {}) } } : fromSrc || {};
  // Upload into a given playlist song (opt.key): a local copy that isn't linked to that song's map yet.
  if (opt.key && old.key !== opt.key) old = fromSrc?.key === opt.key ? fromSrc : { key: opt.key, media: {}, sizes: {}, k: opt.k };
  // The last download may be newer than this device's own last upload: its file list counts too.
  if (fromSrc && fromSrc.key === old.key && old !== fromSrc) { old.media = { ...old.media, ...fromSrc.media }; old.sizes = { ...old.sizes, ...fromSrc.sizes }; old.k = old.k || fromSrc.k; }
  // New names start with the chosen file name (opt.names), or else the title; the random part keeps them unguessable.
  // Files uploaded earlier keep their names.
  const mapName = opt.names?.base ?? titleName(p.title);
  const key = /\.json$/.test(old.key || '') ? old.key : `s/${mapName ? mapName + '-' : ''}${rand(12)}.json`;
  // The version online right now. An upload must never replace a different version without asking,
  // so a failed check stops the upload instead of counting as "no conflict".
  let remote = null, replacing = false;
  // Another device may have changed the song's key or encryption since: the playlists have the current one. They also have it
  // readable, while old.k may be only a name (format.js, PPF.keys), so they come first.
  const inLists = openLists().flatMap(p => p.j.songs || []).filter(s => s.key === old.key), known = [...new Set([...inLists.map(s => s.k), opt.k, old.k])].filter(Boolean);
  if (/\.json$/.test(old.key || '')) {
    let raw = null;
    try { raw = await getJSON(old.key); }
    catch (e) { if (!/ 404\b|NoSuchKey/.test(e.message || '')) throw new Error(tx('Not uploaded: could not check the version online ({message}).', { message: e.message })); }
    if (raw) {
      if (inLists.some(s => s.next)) throw notFinished();
      let k = C.isSealed(raw) ? undefined : null;
      if (k === null) remote = raw; else for (const x of known) try { remote = await C.readMap(raw, x); k = x; break; } catch {}
      if (k === undefined) throw new Error(tx('Not uploaded: could not read the version online.'));
      old.k = k || undefined;
      // Different from the version this copy started from (or, for versions without a name, from both this copy and its start).
      const other = remote.rev ? remote.rev !== p.sync?.rev : !!p.sync?.fp && !PPF.matches(remote, p.sync.fp) && PPF.fp(remote) !== PPF.fp(P.mapJSON(p));
      if (other) {
        replacing = true;
        if (!opt.force) {
          const r = await PPF.twoVersions({ title: p.title, intro: tx('The version online is not the one this copy started from. It was probably uploaded from another device.'),
            mine: { title: tx('Mine, on this device'), label: tx('Upload mine, replace online'), at: p.updated }, other: { title: tx('The one online'), label: tx('Keep it'), at: Date.parse(remote.updated) }, primary: 'other' });
          if (r?.pick !== 'mine' || !confirm(tx('Replace the online version of “{title}” with the one on this device? Singers get this device’s version as an update.', { title: p.title })))
            throw new Error(tx('Not uploaded. To get the other version, open the playlist in the app and download the song.'));
        }
      }
    }
  }
  // Files online that this device never downloaded: reuse them, so a copy with only some parts keeps the others.
  // The map online also knows the current names of files that another device renamed.
  if (remote?.files) for (const [rid, mk] of Object.entries(remote.files)) if (old.media[rid] !== mk) { old.media[rid] = mk; if (remote.sizes?.[rid]) old.sizes[rid] = remote.sizes[rid]; }
  // Sealed (encrypted) when it already was, or when it is new in a password-protected playlist.
  // A song's own setting: it stays encrypted or plain (the switch on a protected playlist's page changes it).
  let pk = opt.seal === false ? null : old.k || (opt.seal ? C.newKey() : null), fresh = false;
  // Playlists need the key itself. When this device only has its name and no playlist open here has it, the song gets a new
  // key and new files. A playlist that is locked here may still use the old one, so that one has to be opened first.
  if (PPF.keys.isName(pk)) {
    let raw; for (const k of known) if (!PPF.keys.isName(k) && await PPF.keys.nameOf(k) === pk) raw = k;
    if (!raw && plCache.some(p => p.sealed)) throw new Error(tx('Not uploaded: “{title}” is encrypted, and its key may be in a playlist that is locked here. Enter that playlist’s password first.', { title: p.title }));
    pk = raw || C.newKey(); fresh = !raw;
  }
  const prev = { ...(old.media || {}) };
  let media = { ...prev }, sizes = { ...(old.sizes || {}) };
  if (fresh || !!pk !== !!old.k) { media = {}; sizes = {}; }   // switched between plain and sealed, or a new key: all files again
  // A file's content: from this device, or else the copy online (opened with the old key when it was sealed).
  const blobOf = async rid => {
    const m = await P.idb.get('media', rid); if (m) return m;
    if (!prev[rid]) return null;
    const b = await s3('GET', prev[rid]).then(r => r.blob()).catch(() => null); if (!b) return null;
    const data = old.k ? new Blob([await C.openBytes(old.k, b)]) : b;
    return { blob: data, size: data.size, type: old.k ? '' : b.type };
  };
  const j = PPF.stamp(p, P.mapJSON(p)); j.files = {}; j.sizes = {};
  const fileName = opt.names?.base ?? remote?.fileName ?? titleName(p.title);
  if (fileName !== titleName(p.title)) j.fileName = fileName;
  const missing = [];   // files neither on this device nor online: the map lists them, but singers can't get them
  const refs = [...p.tracks, ...p.tracks.flatMap(t => t.more || []), ...[p.score, p.alt?.score].flatMap(sc => !sc ? [] : sc.kind === 'pdf' ? [sc] : sc.kind === 'images' ? sc.items : [])];
  for (const [k, ref] of refs.entries()) {
    // Replacing another version: make sure the files this copy reuses are still in the bucket.
    if (media[ref.id] && replacing && !(await s3('HEAD', media[ref.id]).then(() => true, () => false))) { delete prev[ref.id]; delete media[ref.id]; }
    if (!media[ref.id]) {
      const m = await blobOf(ref.id); if (!m) { const own = p.tracks.find(t => t === ref || (t.more || []).includes(ref)); missing.push(own ? trackLabelT(own) : ref.name || ref.id); continue; }
      onProgress?.(k, refs.length);
      const own = p.tracks.find(t => t === ref || (t.more || []).includes(ref));
      const mk = mediaKey(opt.names?.files?.[ref.id] ?? fileStem(fileName, own ? P.trackLabel(own) : '', p.title), pk ? '.enc' : extOf(ref.name || m.name));
      await s3('PUT', mk, { body: pk ? await C.sealBytes(pk, m.blob) : m.blob, type: pk ? 'application/octet-stream' : m.type || ref.type || 'application/octet-stream', cache: 'public, max-age=31536000, immutable' });
      media[ref.id] = mk; sizes[ref.id] = m.size;
    }
    j.files[ref.id] = media[ref.id]; j.sizes[ref.id] = sizes[ref.id] || 0;
  }
  // Files reused from the copy online without a known size (older uploads wrote 0): ask the bucket.
  for (const rid of Object.keys(j.files)) if (!j.sizes[rid]) { const r = await s3('HEAD', j.files[rid]).catch(() => null); j.sizes[rid] = sizes[rid] = +(r?.headers?.get('content-length') || 0); }
  await putJSON(key, pk ? await C.sealMap(pk, j) : j);
  // Files the new version no longer uses. Only when this copy started from the version online (so a removed
  // part was really removed here); when another device's version was replaced, its files stay in the bucket.
  const used = new Set(Object.values(j.files));
  for (const mid of Object.keys(media)) if (!j.files[mid]) { delete media[mid]; delete sizes[mid]; }
  if (!replacing) for (const mk of new Set(Object.values(prev))) if (!used.has(mk)) await s3('DELETE', mk).catch(() => {});
  const here = pk ? await PPF.keys.hide(pk) : undefined;
  p.pub = { key, media, sizes, at: Date.now(), up: p.updated, k: here };
  if (p.src?.key === key) p.src = { ...p.src, files: { ...j.files }, sizes: { ...j.sizes }, k: here };
  await P.idb.put('pieces', p);
  const cur = P.current(); if (cur && cur.id === id) cur.pub = p.pub;
  const size = Object.values(j.sizes).reduce((a, b) => a + b, 0);
  // The playlist entry is a copy of the map just uploaded (entryFromMap), so the two always agree.
  const { sizes: _s, ...e } = await entryFromMap(j);
  return { key, k: pk || undefined, id: p.id, ...e, title: p.title, size, v: rand(6), updated: e.updated || p.updated || Date.now(), was: old.key && old.key !== key ? old.key : undefined, missing: missing.length ? [...new Set(missing)] : undefined };
}

// A piece was re-uploaded: tell every playlist that has it about the new version.
// An older one-zip upload is replaced everywhere and then deleted.
// Password-protected playlists this browser can't open are skipped: they may list the song too, so the
// caller says so (skippedLocked) instead of reporting a full success. Opening one later catches it up (catchUp).
let skippedLocked = [];
async function propagate(n, skip) {
  const { was, missing, ...entry } = n;
  if (missing) P.toast(tx('“{title}” was uploaded without these files, because neither this device nor the cloud has them: {files}. Upload it again from a device that has them.', { title: entry.title, files: missing.join(', ') }), 12000);
  skippedLocked = plCache.filter(p => p.sealed && p.code !== skip).map(p => p.code);
  for (const p of plCache) {
    if (p.code === skip || p.sealed) continue;
    let hit = false; for (const x of p.j.songs || []) if (x.key === entry.key || (was && x.key === was)) { Object.assign(x, entry); hit = true; }
    if (hit) await savePl(p.code, p.j);
  }
  if (was) await s3('DELETE', was).catch(() => {});
  // This device has the version just uploaded: the app must not offer it as an update.
  const v = ls.get('plSongs', {}); v[entry.key] = entry.v; ls.set('plSongs', v);
  return entry;
}

// A playlist that missed uploads (it was locked in the browser that uploaded): give each song entry whose
// map online is a newer version a new version mark, file list and track list, so singers see "Update".
async function catchUp(code, j) {
  const n = await refreshSongs(j.songs || []);
  if (n) await savePl(code, j, undefined, { noRefresh: true });
  return n;
}

const lockedNote = n => txn('Uploaded. This browser can’t open {n} password-protected playlists, so they still list the old version. Open them here with their password to update them.', n);
function busy(btn, label) { const old = btn.textContent; btn.disabled = true; btn.textContent = label; return () => { btn.disabled = false; btn.textContent = old; }; }

// The keys have a name of your choice (default: the bucket's). The prompt shows it, and the browser's password manager
// saves the password under it as the user name, so passwords for several keys sit side by side on this page.
// Storage: pp.r2 = one named entry { name, account, bucket, publicUrl, enc }. More keys later = a list of these.
const pwUser = bucket => bucket || 'R2';
const keyName = st => (st && (st.name || pwUser(st.bucket))) || 'R2';
function userField(id, val, ac) {
  return P.h('div', { class: 'field' }, P.h('label', { for: id }, tx('Name of these keys')),
    P.h('input', { type: 'text', id, name: 'username', value: val || '', autocomplete: ac, autocapitalize: 'off', spellcheck: 'false', maxlength: 80 }),
    P.h('span', { class: 'muted small' }, tx('Shown when you unlock them. Your password manager saves the password under this name.')));
}
function keysSheet() {
  const k = { ...(stored() || {}), ...(unlocked() || {}) };
  const f = (id, label, val, type = 'text', ph = '') => P.h('div', { class: 'field' }, P.h('label', { for: id }, label),
    P.h('input', { type: type === 'secret' ? 'text' : type, class: type === 'secret' ? 'masked' : null, id, value: val || '', placeholder: ph, autocomplete: type === 'password' ? 'new-password' : 'off', autocapitalize: 'off', spellcheck: 'false' }));
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const save = P.h('button', { class: 'btn primary', type: 'submit' }, tx('Save and test'));
  const run = async () => {
    const v = id => P.$('#' + id).value.trim();
    const n = { account: v('rAcc'), bucket: v('rBucket'), publicUrl: v('rPub').replace(/\/+$/, '') };
    const sec = { keyId: v('rKey'), secret: v('rSecret'), vault: unlocked()?.vault || C.newKey() };
    const pw = P.$('#rPw').value, pw2 = P.$('#rPw2').value, user = v('rUser') || pwUser(n.bucket);
    if (!n.account || !n.bucket || !sec.keyId || !sec.secret) { err.textContent = tx('Fill in the account ID, bucket and both keys.'); return; }
    if (n.publicUrl && !/^https:\/\//.test(n.publicUrl)) { err.textContent = tx('The public URL starts with https://'); return; }
    if (pw.length < 8) { err.textContent = tx('Choose a password of at least 8 characters.'); return; }
    if (pw !== pw2) { err.textContent = tx('The two passwords don’t match.'); return; }
    const prevS = stored(), prevU = unlocked();
    const done = busy(save, tx('Testing…'));
    try {
      sessionStorage.setItem('pp.r2s', JSON.stringify(sec));
      P.ls.set('r2', { ...n, name: user, enc: { v: 0 } });   // temporary, so the test request can run
      await listKeys('pl/');
      save.textContent = tx('Encrypting…');
      P.ls.set('r2', { ...n, name: user, enc: await seal(sec, pw) });
      await PPF.pw.store(user, pw, user + ' · R2');
      P.toast(tx('Connected to R2. Keys saved, locked with your password.')); adminSheet();
    } catch (e) {
      err.textContent = e.message;
      if (prevS) P.ls.set('r2', prevS); else localStorage.removeItem('pp.r2');
      if (prevU) sessionStorage.setItem('pp.r2s', JSON.stringify(prevU)); else lock();
    }
    done();
  };
  // The secret key is a text field drawn as dots, so password managers don't take it for the password.
  const userF = userField('rUser', keyName(k), 'username');
  const form = PPF.pw.form([
    userF,
    f('rAcc', tx('Account ID'), k.account, 'text', tx('32 letters and numbers')),
    f('rBucket', tx('Bucket name'), k.bucket, 'text', 'practicepro'),
    f('rKey', tx('Access key ID'), k.keyId),
    f('rSecret', tx('Secret access key'), k.secret, 'secret'),
    f('rPub', tx('Public bucket URL'), k.publicUrl, 'text', 'https://pub-….r2.dev'),
    f('rPw', tx('Password to lock the keys'), '', 'password', tx('At least 8 characters')),
    f('rPw2', tx('Password again'), '', 'password'),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('There is no way to recover this password. If you forget it, enter the keys again (you can make a new token in Cloudflare).')),
    err, save], run);
  // The name follows the bucket until it's changed by hand.
  const bIn = form.querySelector('#rBucket'), uIn = form.querySelector('#rUser');
  bIn.oninput = () => { if (uIn.dataset.auto) uIn.value = pwUser(bIn.value.trim()); };
  uIn.oninput = () => { delete uIn.dataset.auto; };
  if (!k.name) uIn.dataset.auto = '1';
  P.openSheet(tx('R2 keys'),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Use a key that can only read and write this one bucket. The keys are stored in this browser encrypted with your password. You unlock them once per visit.')),
    form,
    P.h('div', { class: 'row', style: 'gap:16px;flex-wrap:wrap' },
      stored()?.enc?.ct ? P.h('button', { class: 'linkbtn', type: 'button', onclick: exportSheet }, tx('Export to another browser')) : null,
      P.h('button', { class: 'linkbtn', type: 'button', onclick: importSheet }, tx('Import from another browser'))),
    stored() ? P.h('button', { class: 'linkbtn', type: 'button', onclick: () => { if (confirm(tx('Remove the R2 keys from this browser?'))) { localStorage.removeItem('pp.r2'); lock(); P.ls.set('admin', false); P.closeSheet(); P.toast(tx('Keys removed.')); } } }, tx('Remove keys from this browser')) : null);
}

/* Moving the R2 settings to another browser: the file holds them exactly as stored here, keys still encrypted
   with the password (PBKDF2 + AES-GCM). Nothing is decrypted for the export. */
const EXP_FMT = 'practicepro-r2-settings';
function exportText() { const st = stored(); return JSON.stringify({ format: EXP_FMT, version: 1, exported: new Date().toISOString(), settings: { account: st.account, bucket: st.bucket, publicUrl: st.publicUrl, name: st.name, enc: st.enc, plKeys: P.ls.get('plKeys', null) || undefined } }, null, 1); }
function exportSheet() {
  const st = stored(); if (!st?.enc?.ct) return keysSheet();
  const dl = () => { const a = P.h('a', { href: URL.createObjectURL(new Blob([exportText()], { type: 'application/json' })), download: `practicepro-r2-${st.bucket || 'settings'}.json` }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); P.toast(tx('Saved. Open the admin page in the other browser and choose Import.')); };
  P.openSheet(tx('Export R2 settings'),
    P.h('p', { class: 'muted', style: 'margin:0' }, tx('This makes a small file with your R2 settings. The keys inside stay encrypted with your password, so the other browser asks for the same password.')),
    P.h('p', { class: 'small', style: 'margin:0;color:var(--danger)' }, tx('The file is only as safe as your password. Anyone with the file can try passwords on it, so share it privately and use a long password.')),
    P.h('button', { class: 'btn primary', onclick: dl }, tx('Download file')),
    P.h('button', { class: 'btn', onclick: () => copy(exportText(), tx('Copied. Paste it under Import in the other browser.')) }, tx('Copy as text')),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, tx('‹ R2 keys')));
}
function importSheet() {
  const ta = P.h('textarea', { id: 'impTxt', rows: 4, placeholder: tx('Paste the exported text here, or choose the file'), style: 'font-family:ui-monospace,monospace;font-size:.75rem' });
  const file = P.h('input', { type: 'file', accept: '.json,application/json,text/plain', id: 'impFile' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  file.onchange = async () => { const f = file.files[0]; if (f) ta.value = await f.text(); };
  const go = P.h('button', { class: 'btn primary' }, tx('Import'));
  go.onclick = () => {
    let j; try { j = JSON.parse(ta.value.trim()); } catch { err.textContent = tx('That isn’t an exported settings file.'); return; }
    const st = j?.settings, e = st?.enc;
    if (j?.format !== EXP_FMT || !st?.account || !st?.bucket || !e?.ct || !e?.iv || !e?.salt) { err.textContent = tx('That isn’t an exported settings file.'); return; }
    if (st.publicUrl && !/^https:\/\//.test(st.publicUrl)) { err.textContent = tx('The public URL in the file looks wrong.'); return; }
    if (stored()?.enc?.ct && !confirm(tx('Replace the R2 settings in this browser with the imported ones?'))) return;
    P.ls.set('r2', { account: st.account, bucket: st.bucket, publicUrl: st.publicUrl || '', name: typeof st.name === 'string' ? st.name.slice(0, 80) : undefined, enc: e }); lock(); P.ls.set('admin', true);
    if (st.plKeys?.ct) P.ls.set('plKeys', st.plKeys); plKeysMem = null;
    P.toast(tx('Imported. Unlock with the password you set in the other browser.'), 4000); unlockSheet();
  };
  P.openSheet(tx('Import R2 settings'),
    P.h('p', { class: 'muted', style: 'margin:0' }, tx('Use a file from “Export to another browser”. You’ll need the same password to unlock it.')),
    P.h('div', { class: 'field' }, P.h('label', { for: 'impFile' }, tx('File')), file),
    P.h('div', { class: 'field' }, P.h('label', { for: 'impTxt' }, tx('Or paste the text')), ta), err, go,
    P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, tx('‹ R2 keys')));
}
function unlockSheet() {
  const st0 = stored();
  const pw = P.h('input', { type: 'password', id: 'uPw', name: 'password', autocomplete: 'current-password' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const go = P.h('button', { class: 'btn primary', type: 'submit' }, tx('Unlock'));
  const name = keyName(st0);
  const run = async () => {
    if (!pw.value) return;
    const done = busy(go, tx('Unlocking…'));
    try {
      const sec = await unseal(stored().enc, pw.value);
      // Older settings have no vault key yet: add one and lock them again with the same password.
      if (!sec.vault) { sec.vault = C.newKey(); P.ls.set('r2', { ...stored(), enc: await seal(sec, pw.value) }); }
      if (!stored().name) P.ls.set('r2', { ...stored(), name });   // older settings: keep the default name
      await PPF.pw.store(name, pw.value, name + ' · R2');
      sessionStorage.setItem('pp.r2s', JSON.stringify(sec)); plKeysMem = null; adminSheet();
    }
    catch (e) { err.textContent = e.message; pw.select(); done(); }
  };
  // Chrome and Edge: pick one of the passwords saved for this site, by name.
  const pick = PPF.pw.canPick() ? P.h('button', { class: 'linkbtn', type: 'button' }, tx('Choose a saved password…')) : null;
  if (pick) pick.onclick = async () => { const c = await PPF.pw.pick(); if (!c) return; pw.value = c.password; run(); };
  P.openSheet(tx('Unlock online storage'),
    P.h('p', { style: 'margin:0' }, tx('Keys: {name}', { name }), name !== st0.bucket ? P.h('span', { class: 'muted small' }, ' · ' + tx('bucket {bucket}', { bucket: st0.bucket || '' })) : null),
    PPF.pw.form([PPF.pw.hiddenUser(name), P.h('div', { class: 'field' }, P.h('label', { for: 'uPw' }, tx('Password for “{name}”', { name })), pw), err, go], run), pick,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Your keys stay unlocked until you close this tab or tap Lock.')),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, tx('Forgot the password? Enter the keys again')));
  setTimeout(() => pw.focus(), 50);
}

// admin.html#pl=<code> opens that playlist's page (after the keys are unlocked).
let openPl = (location.hash.match(/[#&]pl=([a-z0-9-]+)/) || [])[1] || null;
// admin.html#localpl=<id>: upload that playlist made in the app on this device (its ⋮ menu).
let openLocal = (location.hash.match(/[#&]localpl=([a-z0-9]+)/) || [])[1] || null;
if (openPl || openLocal) history.replaceState(null, '', location.pathname);
async function adminSheet() {
  const st = stored();
  if (!st || !st.enc || !st.enc.ct) return keysSheet();
  if (!keys()) return unlockSheet();
  if (pending) return uploadPending();
  const list = P.h('div', { class: 'alist' }, P.h('p', { class: 'muted' }, tx('Loading…')));
  const newBtn = P.h('button', { class: 'btn primary' }, tx('New playlist'));
  newBtn.onclick = () => newPlSheet();
  P.openSheet(tx('Online storage'), newBtn, list,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Playlists and pieces are stored in your R2 bucket. Pieces have random names, and each playlist code ends in random characters. There is no public list: people need the code.')),
    P.h('div', { class: 'row', style: 'justify-content:space-between' },
      P.h('button', { class: 'linkbtn', type: 'button', onclick: keysSheet }, tx('R2 keys') + ': ' + keyName(st)),
      P.h('button', { class: 'linkbtn', type: 'button', onclick: () => { lock(); P.closeSheet(); P.toast(tx('Online storage locked.')); } }, tx('Lock'))));
  try {
    await loadAll(); list.textContent = '';
    // Playlists made in the app on this device come first: they are waiting to be uploaded.
    const locals = ls.get('localPls', []);
    if (locals.length) list.append(P.h('span', { class: 'lbl2' }, tx('Only on this device')),
      ...locals.map(pl => P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: pl.title }), P.h('span', { class: 'muted' }, txn('{n} songs', pl.songs.length) + ' · ' + tx('not uploaded'))),
        P.h('button', { class: 'btn primary', onclick: () => { navPush({ a: 'sub' }); uploadLocalSheet(pl.id); } }, tx('Upload…')))),
      P.h('span', { class: 'lbl2', style: 'margin-top:10px' }, tx('Online')));
    if (!plCache.length) list.append(P.h('p', { class: 'muted' }, tx('No playlists yet.')));
    for (const { code, j } of plCache) list.append(P.h('button', { class: 'piece-item', onclick: () => { navPush({ a: 'pl', code }); editPl(code); } },
      P.h('div', { class: 'pi-main' }, P.h('div', { class: 'pi-title', text: j.title || tx('Untitled') }), P.h('div', { class: 'pi-meta' }, (j.rekey ? tx('Encryption not finished') + ' · ' : '') + (plCache.find(p => p.code === code)?.lock ? '🔒 ' : '') + (plCache.find(p => p.code === code)?.sealed ? tx('Enter the password to open it') + ' · ' + tx('Code {pretty}', { pretty: pretty(code) }) : txn('{n} pieces · code {code}', (j.songs || []).length, { code: pretty(code) }))))));
    if (openLocal) { const id = openLocal; openLocal = null; if (locals.some(x => x.id === id)) { navPush({ a: 'sub' }); return uploadLocalSheet(id); } P.toast(tx('That playlist is no longer on this device.')); }
    // From the app's playlist menu ("Sync with the cloud…"): go straight to that playlist.
    if (openPl) { const c = openPl; openPl = null; const hit = plCache.find(p => p.code === c || (p.j.aliases || []).includes(c)); if (hit) { history.replaceState({ a: 'pl', code: hit.code, d: 0 }, ''); return editPl(hit.code); } P.toast(tx('That playlist isn’t in this bucket.')); }
  } catch (e) { list.textContent = ''; list.append(P.h('p', { class: 'small', style: 'color:var(--danger)', text: e.message })); }
}

// Name and code for a new playlist (or a new code for an existing one).
function codeFields(title, name) {
  const tail = rand(TAIL);
  const ti = title != null ? P.h('input', { type: 'text', id: 'plTitle', value: title, placeholder: tx('Christmas concert') }) : null;
  const ni = P.h('input', { type: 'text', id: 'plName', value: name, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'advent-choir' });
  const pv = P.h('b', { style: 'font-variant-numeric:tabular-nums' });
  let touched = !!name;
  const code = () => (codeName(ni.value) ? codeName(ni.value) + '-' : '') + tail;
  const upd = () => { pv.textContent = code(); };
  if (ti) ti.oninput = () => { if (!touched) ni.value = codeName(ti.value); upd(); };
  ni.oninput = () => { touched = true; upd(); };
  upd();
  const els = [
    ti && P.h('div', { class: 'field' }, P.h('label', { for: 'plTitle' }, tx('Playlist name')), ti),
    P.h('div', { class: 'field' }, P.h('label', { for: 'plName' }, tx('Code name (readable part)')), ni,
      P.h('span', { class: 'muted small' }, tx('Code:') + ' ', pv, '. ' + tx('The last {n} characters are random, so nobody can guess the code from the name.', { n: TAIL })))].filter(Boolean);
  return { els, code, title: () => ti?.value.trim(), focus: () => (ti || ni).focus() };
}
function newPlSheet() {
  const f = codeFields('', '');
  const go = P.h('button', { class: 'btn primary' }, tx('Create'));
  go.onclick = async () => {
    const title = f.title(); if (!title) { P.toast(tx('Give the playlist a name.')); return; }
    const done = busy(go, tx('Creating…'));
    try { const code = f.code(); const j = { title, songs: [] }; await savePl(code, j); plCache.push({ code, j }); editPl(code); }
    catch (e) { P.toast(e.message, 6000); done(); }
  };
  P.openSheet(tx('New playlist'), ...f.els, go, P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, tx('‹ All playlists')));
  setTimeout(f.focus, 50);
}
// Uploads a playlist made in the app: makes a playlist with a code, uploads its pieces (pieces already online
// and unchanged are reused), then the app lists it as a shared playlist instead. If it stops halfway, the
// playlist keeps its code (pl.code) and the next try carries on there.
async function uploadLocalSheet(id) {
  const pl = ls.get('localPls', []).find(x => x.id === id); if (!pl) return adminSheet();
  const all = new Map((await P.idb.all('pieces')).map(p => [p.id, p]));
  const ids = pl.songs.filter(x => all.has(x) && !all.get(x).demo), gone = pl.songs.length - ids.length;
  const again = pl.code && plCache.some(p => p.code === pl.code) ? pl.code : null;
  let ent = again ? plCache.find(p => p.code === again) : null;   // the playlist online, once it is made
  if (ent?.sealed) return openLockedSheet(again, () => uploadLocalSheet(id));
  const f = again ? null : codeFields(pl.title, codeName(pl.title));
  const boxes = new Map(ids.map(x => [x, newNames(all.get(x))]));
  // Password and encryption, chosen before anything goes online. A password set in a first try that stopped halfway stays.
  const protect = P.h('input', { type: 'checkbox', id: 'lpProtect' }); protect.checked = !!ent?.lock;
  const pw = P.h('input', { type: 'password', id: 'plPw1', name: 'password', autocomplete: 'new-password' }), pw2 = P.h('input', { type: 'password', id: 'plPw2', autocomplete: 'new-password' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0', role: 'alert' }), user = PPF.pw.hiddenUser('');
  const rows = ids.map(x => {
    const p = all.get(x), key = p.pub?.key || p.src?.key, was = key && ent?.lock && ent.j.songs.find(s => s.key === key), n = key ? othersWith(key, again).length : 0;
    return { id: x.replace(/[^a-z0-9]/gi, ''), pid: x, title: p.title || tx('Untitled'), on: was ? !!was.k : true, note: n ? txn('Also in {n} other playlists', n) : null };
  });
  const want = x => protect.checked ? rows.find(r => r.pid === x).on : undefined;   // no password: each song keeps its setting
  const go = P.h('button', { class: 'btn primary', type: 'submit' });
  const pwBox = P.h('div', { class: 'pwform' },
    P.h('div', { class: 'field' }, P.h('label', { for: 'plPw1' }, tx('Password')), pw), P.h('div', { class: 'field' }, P.h('label', { for: 'plPw2' }, tx('Password again')), pw2),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('There is no way to recover the password, but you can always set a new one on the playlist’s page.')));
  const encBox = P.h('div', { class: 'pwform' }, P.h('span', { class: 'lbl2' }, tx('Encrypt these songs')),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Encrypted songs download in full before they play. Untick songs that don’t need protection, such as public-domain pieces: they stream right away, and anyone who once got a file’s address can download it without the password.')), encList(rows, () => paint()));
  function paint() {
    protect.disabled = !!ent?.lock; pwBox.hidden = !protect.checked || !!ent?.lock; encBox.hidden = !protect.checked || !rows.length;
    go.textContent = txn('Upload {n} songs', ids.length) + (protect.checked && rows.length ? ' · ' + txn('{n} songs encrypted', rows.filter(r => r.on).length) : '');
  }
  protect.onchange = () => { err.textContent = ''; paint(); if (protect.checked) pw.focus(); };
  paint();
  const run = async () => {
    const title = f ? f.title() : pl.title; if (!title) { P.toast(tx('Give the playlist a name.')); return; }
    const setPw = protect.checked && !ent?.lock;
    err.textContent = setPw ? pwError(pw.value, pw2.value) : ''; if (err.textContent) return pw.focus();
    if (protect.checked && !sharedOk(ids.map(x => all.get(x)), want, ent?.code)) return;
    const done = busy(go, tx('Creating…'));
    try {
      const lock = setPw ? await newLock(pw.value) : ent?.lock || null;
      if (!ent) {
        const e = { code: f.code(), j: { title, songs: [] }, lock }; await savePl(e.code, e.j, lock); plCache.push(ent = e);
        const l = ls.get('localPls', []), x = l.find(y => y.id === id); if (x) { x.code = e.code; x.title = title; ls.set('localPls', l); }
      } else if (setPw) { await savePl(ent.code, ent.j, lock); ent.lock = lock; }
      const code = ent.code; ent.j.title = title;
      if (setPw) { await setPlKey(code, lock); await appKey(code, lock); user.value = code; await PPF.pw.store(code, pw.value, title + ' · ' + pretty(code)); }
      await addPieces(code, ids, want, t => { go.textContent = t; }, x => namesOf(boxes.get(x)));
      // Notes for its songs become notes on the playlist's entries.
      const notes = ls.get('localPls', []).find(x => x.id === id)?.notes || {};
      for (const [pid, text] of Object.entries(notes)) {
        const p = all.get(pid), key = p && (p.pub?.key || p.src?.key), up = await P.idb.get('pieces', pid).catch(() => null), k2 = up?.pub?.key || up?.src?.key;
        const e = ent.j.songs.find(s => s.id === pid || (key && s.key === key) || (k2 && s.key === k2)); if (e) e.note = text;
      }
      await savePl(code, ent.j);
      // The app now shows it as a shared playlist (same place, same folded state); the local one is gone.
      const saved = ls.get('playlists', []).filter(x => x.code !== code); saved.unshift({ code, title: ent.j.title, used: Date.now() }); ls.set('playlists', saved);
      await toCache(code, ent.j, ent.lock, Date.now());
      const open = ls.get('plOpen', []); if (open.includes('local:' + id)) ls.set('plOpen', [...open.filter(x => x !== 'local:' + id), code]);
      ls.set('localPls', ls.get('localPls', []).filter(x => x.id !== id));
      P.toast(skippedLocked.length ? lockedNote(skippedLocked.length) : ent.lock ? tx('Uploaded. Send your singers the link and, separately, the password.') : tx('Uploaded. Copy the link to share it.'), skippedLocked.length ? 9000 : 5000);
      history.replaceState({ a: 'pl', code, d: navD() }, ''); editPl(code);
    } catch (e) { P.toast(e.message, 6000); done(); paint(); go.textContent = tx('Try again'); }
  };
  P.openSheet(tx('Upload playlist'),
    P.h('p', { class: 'muted', style: 'margin:0' }, tx('Made on this device. Uploading gives it a code, so singers can open it.')),
    ...(f ? f.els : [P.h('p', { style: 'margin:0' }, P.h('b', { text: pl.title }), ' · ' + tx('Code {pretty}', { pretty: pretty(again) }))]),
    P.h('span', { class: 'lbl2' }, tx('Pieces ({n})', { n: ids.length })),
    ids.length ? P.h('div', { class: 'alist' }, ids.map((x, i) => { const p = all.get(x); return P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: (i + 1) + '. ' + (p.title || tx('Untitled')) }), p.pub ? P.h('span', { class: 'muted' }, tx('Already uploaded')) : null, boxes.get(x)?.el)); }))
      : P.h('p', { class: 'muted', style: 'margin:0' }, tx('No pieces yet.')),
    gone ? P.h('p', { class: 'muted small', style: 'margin:0' }, txn('{n} songs are no longer on this device and are left out.', gone)) : null,
    PPF.pw.form([user,
      P.h('label', { class: 'opt', for: 'lpProtect', style: 'cursor:pointer' }, P.h('div', null, P.h('b', null, tx('Protect with a password')), P.h('span', { class: 'muted' }, tx('The playlist is encrypted in this browser before it is uploaded. Singers need the code and this password; the app asks for it once.'))), protect),
      pwBox, encBox, err, go], run),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, tx('‹ All playlists')));
  if (f) setTimeout(f.focus, 50);
}
// A new code: the playlist moves to it. The old code either forwards to the new one or stops working.
function changeCodeSheet(code) {
  const ent = plCache.find(p => p.code === code); if (!ent) return adminSheet();
  const j = ent.j;
  const f = codeFields(null, (code.includes('-') ? codeName(code.slice(0, code.lastIndexOf('-'))) : '') || codeName(j.title));
  const keep = P.h('input', { type: 'checkbox', id: 'keepOld', checked: true });
  const go = P.h('button', { class: 'btn primary' }, tx('Change code'));
  go.onclick = async () => {
    const nc = f.code(); if (nc === code) return editPl(code);
    const done = busy(go, tx('Saving…'));
    try {
      j.aliases = [...new Set([...(j.aliases || []), ...(keep.checked ? [code] : [])])];
      await savePl(nc, j, ent.lock);
      if (ent.lock) await setPlKey(nc, ent.lock);
      if (keep.checked) await putJSON(`pl/${code}.json`, { format: 'practicepro-playlist', version: 1, movedTo: nc });
      else await s3('DELETE', `pl/${code}.json`);
      // Older forwards point straight at the new code.
      for (const a of j.aliases) if (a !== code) await putJSON(`pl/${a}.json`, { format: 'practicepro-playlist', version: 1, movedTo: nc });
      if (ent.lock) await setPlKey(code, null);
      ent.code = nc; P.toast(keep.checked ? tx('New code saved. Old links still open the playlist.') : tx('New code saved. The old code no longer works.'), 5000); editPl(nc);
    } catch (e) { P.toast(e.message, 6000); done(); }
  };
  P.openSheet(tx('Change code'), P.h('p', { class: 'muted', style: 'margin:0' }, tx('Now: '), P.h('b', null, pretty(code))), ...f.els,
    P.h('label', { class: 'opt', for: 'keepOld' }, P.h('div', null, P.h('b', null, tx('Old code keeps working')), P.h('span', { class: 'muted' }, tx('It forwards to the new code. Turn off if the old code was shared with people who shouldn’t have it.'))), keep),
    go, P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back')));
}
/* ---------------- Password-protected playlists ---------------- */
/* Encrypting, decrypting, or giving a new key to songs that are already in the bucket. Every file is stored again under a new
   name, so a run can take long and may be interrupted at any point (page closed, no connection). It never leaves a song without
   its key or its files:
   1. The playlist is saved with a note of what is about to happen: rekey = { old: [files to delete at the end] }, and per song
      next = { k: its new key (null = not encrypted), files: { id: [old name, new name] } }. Its password is already the new one.
      Other playlists with the song get next: { k }.
   2. Song by song: the new files, a check that all of them are online, the song's map (now under the new key), the entries in the playlists.
   3. After the last song, the old files are deleted and the note goes.
   While the note is there, the playlist's page only offers to continue (unfinishedSheet). Singers' apps try both keys. */
const isMap = s => /\.json$/.test(s?.key || ''), sameKey = (a, b) => (a || null) === (b || null);
const openLists = () => plCache.filter(p => !p.sealed);
const notFinished = () => new Error(tx('Encrypting a playlist with this song stopped halfway. Open that playlist here and continue first.'));
const gone = e => / 404\b|NoSuchKey/.test(e.message || '');
// The song's map and the key that opens it (null: not encrypted).
async function openSong(s) {
  const raw = await getJSON(s.key);
  if (!C.isSealed(raw)) return { m: raw, k: null };
  for (const k of [s.k, s.next?.k]) if (k) try { return { m: await C.readMap(raw, k), k }; } catch (e) { if (!e.wrongKey) throw e; }
  throw Object.assign(new Error(tx('“{title}” is encrypted, and this playlist has no key for it.', { title: s.title })), { noKey: true });
}
const newName = (from, m, id, on) => mediaKey(readable(from), on ? '.enc' : extOf(refOf(m, id).name || ''));
// Step 1. want: Map song key -> encrypt it or not (songs not in it stay as they are). all: new keys for every encrypted song.
// Returns false when there is nothing to do. Nothing has changed when it throws.
async function startRekey(code, want, { all, lock } = {}) {
  const ent = plCache.find(p => p.code === code), j = ent.j, was = ent.lock;
  const todo = j.songs.filter(isMap).map(s => ({ s, on: want.has(s.key) ? want.get(s.key) : !!s.k })).filter(({ s, on }) => on !== !!s.k || (all && on));
  if (!todo.length) return false;
  if (j.rekey || todo.some(({ s }) => openLists().some(p => (p.j.songs || []).some(x => x.key === s.key && x.next)))) throw notFinished();
  const next = [];
  for (const { s, on } of todo) {
    const o = await openSong(s).catch(e => { if (gone(e)) return null; throw e; }); if (!o) { next.push(null); continue; }   // listed, but gone from the bucket
    const { m, k } = o; if (!sameKey(k, s.k)) throw new Error(tx('Could not read its map: {message}', { message: s.title }));
    next.push({ k: on ? C.newKey() : null, files: Object.fromEntries(Object.entries(m.files || {}).map(([id, from]) => [id, [from, newName(from, m, id, on)]])) });
  }
  todo.forEach(({ s }, i) => { if (next[i]) s.next = next[i]; }); j.rekey = { old: [] }; if (lock) ent.lock = lock;
  try { await savePl(code, j, ent.lock, { noRefresh: true }); }
  catch (e) { for (const { s } of todo) delete s.next; delete j.rekey; ent.lock = was; throw e; }
  return true;
}
// Steps 2 and 3, from wherever the last run stopped. onSong(song, k, n), onFile(k, n).
async function runRekey(code, onSong, onFile) {
  const ent = plCache.find(p => p.code === code), j = ent.j, save = p => savePl(p.code, p.j, p.lock, { noRefresh: true });
  const online = mk => s3('HEAD', mk).then(() => true, e => { if (gone(e)) return false; throw e; });
  const todo = j.songs.filter(s => s.next), stop = e => { e.preventDefault(); };
  window.addEventListener('beforeunload', stop);
  try {
    for (const p of openLists()) {
      if (p === ent) continue;
      let hit = false; for (const x of p.j.songs || []) { const s = todo.find(t => t.key === x.key); if (s && !sameKey(x.k, s.next.k) && !sameKey(x.next?.k, s.next.k)) { x.next = { k: s.next.k }; hit = true; } }
      if (hit) await save(p);
    }
    for (const [i, s] of todo.entries()) {
      onSong?.(s, i, todo.length);
      const k = s.next.k, old = new Set(Object.values(s.next.files).map(f => f[0]));
      let files;
      for (;;) {
        const { m, k: now } = await openSong(s);
        if (sameKey(now, k)) { files = m.files || {}; break; }   // the last run got as far as the map
        const ids = Object.keys(m.files || {}); files = {};
        // Changed since the note was written (an upload from another device): names for its files.
        const fresh = ids.filter(id => s.next.files[id]?.[0] !== m.files[id]);
        if (fresh.length) { for (const id of fresh) s.next.files[id] = [m.files[id], newName(m.files[id], m, id, !!k)]; await save(ent); }
        for (const [n, id] of ids.entries()) {
          onFile?.(n, ids.length);
          const [from, to] = s.next.files[id]; old.add(from);
          if (!await online(to)) {
            let body; try { body = await (await s3('GET', from)).blob(); } catch (e) { if (gone(e)) continue; throw e; }   // listed, but its file was already missing
            const data = now ? await C.openBytes(now, body) : body;
            await s3('PUT', to, { body: k ? await C.sealBytes(k, data) : new Blob([data]), type: k ? 'application/octet-stream' : refOf(m, id).type || 'application/octet-stream', cache: 'public, max-age=31536000, immutable' });
            if (!await online(to)) throw new Error(tx('A new file of “{title}” did not arrive online.', { title: s.title }));
          }
          files[id] = to;
        }
        if (JSON.stringify((await openSong(s)).m) !== JSON.stringify(m)) continue;   // replaced meanwhile: again, with that version
        const nm = { ...m, files }; await putJSON(s.key, k ? await C.sealMap(k, nm) : nm); seenMap.set(s.key, nm); break;
      }
      const here = k ? await PPF.keys.hide(k) : undefined;
      for (const lp of await P.idb.all('pieces')) {   // copies on this device
        let hit = false;
        if (lp.pub?.key === s.key) { lp.pub.media = { ...files }; lp.pub.k = here; hit = true; }
        if (lp.src?.key === s.key) { lp.src = { ...lp.src, files: { ...files }, k: here }; hit = true; }
        if (hit) await P.idb.put('pieces', lp);
      }
      const v = rand(6), sv = ls.get('plSongs', {}); if (sv[s.key] === s.v) { sv[s.key] = v; ls.set('plSongs', sv); }
      const set = x => { if (k) x.k = k; else delete x.k; delete x.next; x.v = v; };
      for (const p of openLists()) { if (p === ent) continue; const l = (p.j.songs || []).filter(x => x.key === s.key); if (l.length) { l.forEach(set); await save(p); } }
      // This playlist last: its note is what a later run goes by.
      const at = s.next; j.rekey.old = [...new Set([...j.rekey.old, ...old])]; set(s);
      try { await save(ent); } catch (e) { s.next = at; throw e; }
    }
    // Nothing that any song still uses is deleted.
    const used = new Set();
    await Promise.all(openLists().flatMap(p => p.j.songs || []).filter(isMap).map(async s => { try { for (const mk of Object.values((await openSong(s)).m.files || {})) used.add(mk); } catch (e) { if (!e.noKey && !gone(e)) throw e; } }));
    for (const mk of j.rekey.old) if (!used.has(mk)) await s3('DELETE', mk);
    delete j.rekey; await savePl(code, j);
  } finally { window.removeEventListener('beforeunload', stop); }
}
// The run that a playlist takes part in and that stopped halfway: its own, or one that another playlist started.
const stoppedRun = ent => ent.j.rekey ? ent : openLists().find(p => p.j.rekey && p.j.songs.some(s => s.next && (ent.j.songs || []).some(x => x.key === s.key)));
// Notes left by a run this browser can't see (that playlist is locked here, or gone): each entry gets the key that fits now.
async function settle(ent) {
  let hit = false;
  for (const s of ent.j.songs || []) if (s.next) try { const { k } = await openSong(s); if (k) s.k = k; else delete s.k; delete s.next; hit = true; } catch {}
  if (hit) await savePl(ent.code, ent.j, ent.lock, { noRefresh: true });
}
function unfinishedSheet(ent) {
  const n = ent.j.songs.filter(s => s.next).length, go = P.h('button', { class: 'btn primary', type: 'button' }, tx('Continue')), note = P.h('p', { class: 'muted small', style: 'margin:0', role: 'status' });
  go.onclick = async () => {
    const done = busy(go, tx('Checking…'));
    try { await runRekey(ent.code, (s, k, n) => { go.textContent = stepText(s, k, n); }, (a, b) => { note.textContent = tx('File {a} of {b}…', { a: a + 1, b }); }); P.toast(tx('Finished. The old files are deleted.'), 5000); editPl(ent.code); }
    catch (e) { P.toast(e.message, 6000); note.textContent = ''; done(); }
  };
  P.openSheet(ent.j.title || tx('Playlist'), P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Encryption not finished')),
      P.h('span', { class: 'muted' }, tx('It stopped halfway. No song is lost: the old files are deleted only once all new ones are online. Until you continue, old copies may still work, and this playlist can’t be changed.')),
      n ? P.h('span', { class: 'muted', style: 'display:block' }, txn('{n} songs to go.', n)) : null)),
    go, note, P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, tx('‹ All playlists')));
}
const stepText = (s, k, n) => s.next.k ? tx('Encrypting “{title}” ({k} of {n})…', { title: s.title, k: k + 1, n }) : tx('Decrypting “{title}” ({k} of {n})…', { title: s.title, k: k + 1, n });
const refOf = (j, id) => { for (const t of j.tracks || []) { if (t.id === id) return t; for (const m of t.more || []) if (m.id === id) return m; } for (const sc of [j.score, j.alt?.score]) { if (sc?.id === id) return sc; for (const it of sc?.items || []) if (it.id === id) return it; } return {}; };
// Playlists (other than code) that have this piece.
const othersWith = (key, code) => plCache.filter(p => p.code !== code && (p.j.songs || []).some(x => x.key === key));
// The song's setting holds everywhere: every playlist that has it gets its key (or loses it) and the new version tag.
async function setSongEnc(code, s, on, onFile) { if (await startRekey(code, new Map([[s.key, on]]))) await runRekey(code, null, onFile); }
// Songs whose encryption would change, that are also in other playlists (the setting is per song).
const sharedChanges = (code, list) => list.filter(({ s, on }) => !!s.k !== on && othersWith(s.key, code).length);
// Checkbox list "Encrypt" per song, for the password sheet and Add pieces. rows: [{ id, title, on, note }].
function encList(rows, onChange) {
  return P.h('div', { class: 'alist' }, rows.map(r => {
    const cb = P.h('input', { type: 'checkbox', id: 'encp-' + r.id }); cb.checked = r.on;
    cb.onchange = () => { r.on = cb.checked; onChange?.(); };
    return P.h('label', { class: 'opt', for: 'encp-' + r.id, style: 'cursor:pointer' }, P.h('div', null, P.h('b', { text: r.title }), r.note ? P.h('span', { class: 'muted' }, r.note) : null), cb);
  }));
}
// Turns the password on, changes it, or (pw = null) turns it off. Pieces stay sealed when it is turned off.
// pw: the new password, true to keep the current one, null to turn it off.
// want: Map song key -> encrypt it (true) or store it plain (false). Songs not in it keep their setting.
// lockOut: also a new key and new file names for every encrypted song, so copies made with the old password stop working.
async function setPassword(code, pw, onStep, want = new Map(), lockOut = false) {
  const ent = plCache.find(p => p.code === code), j = ent.j;
  onStep?.(tx('Encrypting the playlist…'));
  const lock = !pw ? null : pw === true ? ent.lock : await newLock(pw);
  const run = !!pw && await startRekey(code, want, { all: lockOut, lock });
  if (!run) { const was = ent.lock; ent.lock = lock; try { await savePl(code, j); } catch (e) { ent.lock = was; throw e; } }
  // From here on the new password is the one that opens it.
  await setPlKey(code, ent.lock);
  await appKey(code, ent.lock);   // the app in this tab opens it without asking
  if (typeof pw === 'string') await PPF.pw.store(code, pw, j.title ? j.title + ' · ' + pretty(code) : pretty(code));
  if (run) await runRekey(code, (s, k, n) => onStep?.(stepText(s, k, n)));
  if (inApp(code)) await toCache(code, j, ent.lock);
}
// The app's key for a playlist whose password was set here. A key it already has for this password stays as it is ("Remember").
async function appKey(code, lock) { if (!lock) await PPF.keys.forget(code); else if ((await PPF.keys.get(code, lock.salt))?.salt !== lock.salt) await PPF.keys.set(code, lock, false); }
const newLock = async pw => { const salt = C.newSalt(); return { salt, iter: C.ITER, key: await C.passKey(pw, salt) }; };
// What is wrong with a new password typed twice, or ''.
const pwError = (a, b) => a.length < 6 ? tx('Choose a password of at least 6 characters.') : a !== b ? tx('The two passwords don’t match.') : '';
function passwordSheet(code) {
  const ent = plCache.find(p => p.code === code); if (!ent) return adminSheet();
  const j = ent.j, had = !!ent.lock;
  const pw = P.h('input', { type: 'password', id: 'plPw1', name: 'password', autocomplete: 'new-password', placeholder: had ? tx('Leave empty to keep the current one') : '' }), pw2 = P.h('input', { type: 'password', id: 'plPw2', autocomplete: 'new-password' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0', role: 'alert' });
  // Which songs get encrypted: all ticked when the password is new; untick e.g. public-domain pieces.
  const rows = j.songs.filter(s => /\.json$/.test(s.key)).map(s => {
    const n = othersWith(s.key, code).length;
    return { id: s.key.replace(/[^a-z0-9]/gi, ''), s, title: s.title, on: had ? !!s.k : true, note: n ? txn('Also in {n} other playlists', n) : null };
  });
  const out = P.h('input', { type: 'checkbox', id: 'plOut' });
  const outRow = had && rows.some(r => r.s.k) ? P.h('label', { class: 'opt', for: 'plOut', style: 'cursor:pointer' }, P.h('div', null, P.h('b', null, tx('Also lock out copies already downloaded')),
    P.h('span', { class: 'muted' }, tx('Every encrypted song is stored again with a new key, which can take a while. Devices without the new password can’t play it or get updates any more. Parts saved offline stay on them. Songs that aren’t encrypted are not affected.'))), out) : null;
  const go = P.h('button', { class: 'btn primary', type: 'submit' });
  const label = () => { const n = rows.filter(r => r.on).length; go.textContent = (had ? tx('Save') : tx('Protect with this password')) + (rows.length ? ' · ' + txn('{n} songs encrypted', n) : ''); };
  const run = async () => {
    const keep = had && !pw.value && !pw2.value;
    const bad = keep ? (out.checked ? tx('Locking out old copies needs a new password.') : '') : pwError(pw.value, pw2.value); if (bad) { err.textContent = bad; if (keep) pw.focus(); return; }
    if (out.checked) {
      const closed = plCache.filter(p => p.sealed).length, n = rows.filter(r => r.s.k && r.on && othersWith(r.s.key, code).length).length;
      if (closed && !confirm(txn('This browser can’t open {n} password-protected playlists. If they have one of these songs, it stops working there. Open them here first to prevent that. Go on anyway?', closed))) return;
      if (n && !confirm(txn('{n} of these songs are also in other playlists. Whoever can open those can still play them. Go on?', n))) return;
    }
    const shared = sharedChanges(code, rows);
    if (shared.length && !confirm(txn('{n} of these songs are also in other playlists. The change applies there too.', shared.length))) return;
    err.textContent = ''; go.disabled = true;
    try {
      await setPassword(code, keep ? true : pw.value, t => { go.textContent = t; }, new Map(rows.map(r => [r.s.key, r.on])), out.checked);
      P.toast(out.checked ? tx('Password changed. Old copies are locked out. Send singers the new password.') : keep ? tx('Saved.') : tx('Password saved. Send it to your singers separately from the link.'), 5000); editPl(code);
    } catch (e) { if (j.rekey) { P.toast(e.message, 6000); return editPl(code); } err.textContent = e.message; go.disabled = false; go.textContent = tx('Try again'); }
  };
  label();
  const off = had ? P.h('button', { class: 'linkbtn', type: 'button', style: 'color:var(--danger)' }, tx('Remove the password')) : null;
  if (off) off.onclick = async () => {
    if (!confirm(tx('Remove the password? Anyone with the code can then open this playlist.'))) return;
    off.disabled = true;
    try { await setPassword(code, null); P.toast(tx('Password removed.')); editPl(code); } catch (e) { P.toast(e.message, 6000); off.disabled = false; }
  };
  P.openSheet(had ? tx('Password and encryption') : tx('Protect with a password'),
    P.h('p', { class: 'muted', style: 'margin:0' }, tx('The playlist is encrypted in this browser before it is uploaded. Singers need the code and this password; the app asks for it once.')),
    PPF.pw.form([PPF.pw.hiddenUser(code),
      P.h('div', { class: 'field' }, P.h('label', { for: 'plPw1' }, had ? tx('New password') : tx('Password')), pw),
      P.h('div', { class: 'field' }, P.h('label', { for: 'plPw2' }, tx('Password again')), pw2),
      rows.length ? P.h('span', { class: 'lbl2' }, tx('Encrypt these songs')) : null,
      rows.length ? P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Encrypted songs download in full before they play. Untick songs that don’t need protection, such as public-domain pieces: they stream right away, and anyone who once got a file’s address can download it without the password.')) : null,
      rows.length ? encList(rows, label) : null,
      outRow, err, go], run),
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Nothing is encrypted or uploaded until you save. There is no way to recover the password, but you can always set a new one here. Singers who saved songs keep them on their device.')),
    off, P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back')));
  setTimeout(() => pw.focus(), 50);
}
// A protected playlist this browser has no key for yet (made in another browser): ask for its password once.
function openLockedSheet(code, then = () => editPl(code)) {
  const ent = plCache.find(p => p.code === code); if (!ent?.sealed) return editPl(code);
  const pw = P.h('input', { type: 'password', id: 'plPwO', name: 'password', autocomplete: 'current-password' });
  const err = P.h('p', { class: 'small', style: 'color:var(--danger);margin:0', role: 'alert' });
  const go = P.h('button', { class: 'btn primary', type: 'submit' }, tx('Open'));
  const run = async () => {
    if (!pw.value) return;
    const done = busy(go, tx('Checking…'));
    try {
      const env = ent.sealed, key = await C.passKey(pw.value, env.lock.salt, env.lock.iter);
      ent.j = await C.openPlaylist(env, key); ent.lock = { salt: env.lock.salt, iter: env.lock.iter, key }; delete ent.sealed;
      await setPlKey(code, ent.lock);
      await PPF.pw.store(code, pw.value, ent.j.title ? ent.j.title + ' · ' + pretty(code) : pretty(code));
      go.textContent = tx('Checking the songs…');
      await catchUp(code, ent.j).catch(() => {}); then();
    } catch (e) { err.textContent = e.wrongKey ? tx('Wrong password.') : e.message; done(); pw.select(); }
  };
  P.openSheet(tx('Locked playlist'), P.h('p', { class: 'muted', style: 'margin:0' }, tx('Code {pretty}', { pretty: pretty(code) }) + '. ' + tx('This playlist has a password that this browser doesn’t know yet.')),
    PPF.pw.form([PPF.pw.hiddenUser(code), P.h('div', { class: 'field' }, P.h('label', { for: 'plPwO' }, tx('Password')), pw), err, go], run),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, tx('‹ All playlists')));
  setTimeout(() => pw.focus(), 50);
}

// Any failure while building the page shows as a message instead of a tap that does nothing.
async function editPl(code) { try { return await editPlPage(code); } catch (e) { console.error(e); P.toast(e.message, 6000); } }
// A note for one song in this playlist (entry `note`), e.g. which verses this choir sings. Only this playlist's entry
// carries it: the same song in another playlist has its own. Singers see it under the song and in its Info sheet.
function songNoteSheet(code, s) {
  const ent = plCache.find(p => p.code === code); if (!ent) return adminSheet();
  const ta = P.h('textarea', { id: 'songNote', rows: 4, style: 'min-height:0;font-family:var(--f-ui)', placeholder: tx('e.g. We sing verses 1 and 3. Altos take the descant.') });
  ta.value = s.note || '';
  const go = P.h('button', { class: 'btn primary', type: 'button' }, tx('Save'));
  go.onclick = async () => {
    const v = ta.value.trim().slice(0, 4000), e = ent.j.songs.find(x => x === s || x.key === s.key); if (!e) return editPl(code);
    if (v) e.note = v; else delete e.note;
    const done = busy(go, tx('Saving…'));
    try { await savePl(code, ent.j); P.toast(tx('Note saved.')); editPl(code); } catch (err) { P.toast(err.message, 6000); done(); }
  };
  P.openSheet(s.title, P.h('p', { class: 'muted', style: 'margin:0' }, tx('Note for this song in “{title}”. It shows under the song in the playlist and when the song’s title is tapped.', { title: ent.j.title || code })),
    P.h('div', { class: 'field' }, ta), go,
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back')));
  setTimeout(() => ta.focus(), 50);
}
async function editPlPage(code) {
  if (history.state?.a === 'sub') { navSkip++; history.back(); }   // left a sheet of this playlist: drop its entry
  const ent = plCache.find(p => p.code === code); if (!ent) return adminSheet();
  if (ent.sealed) return openLockedSheet(code);
  const j = ent.j; j.songs = j.songs || [];
  const stopped = stoppedRun(ent); if (stopped) return unfinishedSheet(stopped);
  if (j.songs.some(s => s.next)) await settle(ent);
  // Bring entries from older uploads up to the current format once (dates for "Last updated"); song versions don't change.
  // Opening a playlist here re-reads its songs' maps: entries that drifted from their map (date, tracks, sizes,
  // a version uploaded while this playlist was locked in that browser) or doubled entries are fixed and saved.
  if (!ent.fresh) { ent.fresh = true; const n = dedupe(j) + await refreshSongs(j.songs).catch(() => 0); if (n) await savePl(code, j, undefined, { noRefresh: true }).catch(() => {}); }
  const local = new Map((await P.idb.all('pieces')).map(p => [p.id, p]));
  const link = shareLink(code);
  const songs = P.h('div', { class: 'alist' });
  for (const [i, s] of j.songs.entries()) {
    const lp = local.get(s.id) || [...local.values()].find(x => x.pub?.key === s.key || x.src?.key === s.key);
    const legacy = lp && lp.pub?.key === s.key && /\.zip$/.test(s.key);
    const own = lp && (lp.pub?.key === s.key || (lp.src?.key === s.key && /\.json$/.test(s.key)));
    const ed = own ? PPF.edited(lp, P.mapJSON(lp)) : null;
    // Copies from before version stamps (ed null): compare with the song's map online, read when the playlist opened.
    const om = seenMap.get(s.key), differs = own && ed === null && om ? PPF.fp(P.mapJSON(lp)) !== PPF.fp(om) : false;
    const changed = own && (legacy || ed === true || differs || (ed === null && lp.pub?.key === s.key && (lp.updated || 0) > (lp.pub.up || 0)));
    const noFile = om ? (om.tracks || []).filter(t => !om.files?.[t.id]).map(trackLabelT) : [];
    const gaps = om && /\.json$/.test(s.key) ? missingOnline(om) : [];
    // Audio this device has that the song online lacks (a track without a file online, or not online at all).
    const onDev = [], notHere = [];
    if (lp && om && /\.json$/.test(s.key)) {
      for (const t of lp.tracks || []) {
        if (om.files?.[t.id]) continue;
        ((await P.idb.get('media', t.id)) ? onDev : notHere).push(trackLabelT(t));
      }
      for (const lbl of noFile) if (!onDev.includes(lbl) && !notHere.includes(lbl)) notHere.push(lbl);
    }
    const fill = !legacy && onDev.length > 0;
    const up = changed || fill ? P.h('button', { class: 'btn primary' }, legacy ? tx('Split into parts') : fill && !changed ? tx('Upload missing files') : tx('Upload changes')) : null;
    // Audio the song online lacks and this device's copy can't supply: choose the files here and upload them.
    const pick = !legacy && gaps.length && (!up || notHere.length) ? P.h('button', { class: 'btn' + (up ? '' : ' primary') }, up ? tx('Choose audio files…') : tx('Upload missing files')) : null;
    if (pick) pick.onclick = sub(code, () => fillSheet(code, s, om));
    if (up) up.onclick = async () => {
      const done = busy(up, tx('Uploading…'));
      try {
        await propagate(await publishPiece(lp.id, (a, b) => { up.textContent = tx('File {a} of {b}…', { a: a + 1, b }); }, { key: s.key, k: s.k }));
        P.toast(skippedLocked.length ? lockedNote(skippedLocked.length) : tx('Uploaded. Singers see “Update” next time they open the playlist.'), skippedLocked.length ? 9000 : undefined); editPl(code);
      } catch (e) { P.toast(e.message, 6000); done(); }
    };
    const rm = P.h('button', { class: 'btn icon', 'aria-label': tx('Remove {title}', { title: s.title }) }, '✕');
    rm.onclick = async () => {
      if (!confirm(tx('Remove “{title}” from this playlist?', { title: s.title }))) return;
      rm.disabled = true;
      try { j.songs.splice(i, 1); await savePl(code, j); await sweep([s]); editPl(code); }
      catch (e) { P.toast(e.message, 6000); rm.disabled = false; }
    };
    // Protected playlist: each song can stay encrypted (default) or be stored plain, e.g. public-domain pieces.
    let enc = null;
    if (ent.lock && /\.json$/.test(s.key)) {
      const cb = P.h('input', { type: 'checkbox', id: 'enc-' + i }); cb.checked = !!s.k;
      const lbl = P.h('span', { class: 'small' }, tx('Encrypted'));
      cb.onchange = async () => {
        const on = cb.checked, n = othersWith(s.key, code).length;
        if (n && !confirm(txn('“{title}” is also in {n} other playlists. It will be encrypted or plain in all of them.', n, { title: s.title }))) { cb.checked = !on; return; }
        cb.disabled = true;
        try { await setSongEnc(code, s, on, (a, b) => { lbl.textContent = tx('File {a} of {b}…', { a: a + 1, b }); }); P.toast(on ? tx('“{title}” is encrypted.', { title: s.title }) : tx('“{title}” is stored without encryption. It streams right away.', { title: s.title }), 4000); editPl(code); }
        catch (e) { P.toast(e.message, 6000); if (j.rekey) return editPl(code); cb.checked = !on; cb.disabled = false; lbl.textContent = tx('Encrypted'); }
      };
      enc = P.h('label', { class: 'enc-sw', for: 'enc-' + i, title: tx('Encrypted songs download in full before they play. Plain songs stream, and anyone who knows their file address can download them.'), style: 'display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer' }, cb, lbl);
    }
    const fn = /\.json$/.test(s.key || '') ? P.h('button', { class: 'btn', type: 'button', onclick: sub(code, () => renameSheet(code, s)) }, tx('File names…')) : null;
    const nb = P.h('button', { class: 'btn icon', type: 'button', title: tx('Note for singers'), 'aria-label': tx('Note for {title}', { title: s.title }), onclick: sub(code, () => songNoteSheet(code, s)) }, '✎');
    const js = P.h('button', { class: 'btn icon', type: 'button', title: tx('View JSON'), 'aria-label': tx('View JSON') + ': ' + s.title, onclick: sub(code, () => jsonSheet(s.title, [
      ['entry', tx('Playlist entry'), () => ({ ...s, k: s.k ? '(key)' : undefined, next: undefined })],
      ['map-online', tx('map.json online'), () => getMap(s.key, s.k)],
      ...(lp ? [['map-here', tx('map.json on this device'), () => P.mapJSON(lp)], ['record', tx('Stored record on this device'), () => lp]] : [])], () => editPl(code))) }, '{ }');
    // Song card: title and facts on top, status lines below (warnings in red), then a row of actions,
    // so a long status or a wide button never squeezes the title on a phone.
    const facts = [s.part, s.size ? P.fmtSize(s.size) : null, ent.lock && !s.k && /\.json$/.test(s.key) ? tx('Not encrypted') : null].filter(Boolean).join(' · ');
    const status = [
      changed ? [tx('Upload needed: changed on this device'), true] : fill ? null : own ? [tx('Uploaded')] : !lp ? [tx('Not on this device')] : null,
      onDev.length ? [tx('Upload needed: audio only on this device: {tracks}', { tracks: onDev.join(', ') }), true] : null,
      notHere.length ? [tx('No audio online or on this device: {tracks}', { tracks: notHere.join(', ') }), true]
        : !lp && noFile.length ? [tx('No audio file online for: {tracks}', { tracks: noFile.join(', ') }), true] : null].filter(Boolean);
    songs.append(P.h('div', { class: 'opt song-card' },
      P.h('div', { class: 'song-info' }, P.h('b', { text: s.title }), facts ? P.h('span', { class: 'muted' }, facts) : null,
        ...status.map(([t, warn]) => P.h('span', { class: 'muted song-st' + (warn ? ' warn' : '') }, t)),
        s.note ? P.h('span', { class: 'song-note', text: s.note }) : null),
      P.h('div', { class: 'song-acts' }, up, pick, enc, fn, nb, js, rm)));
  }
  const add = P.h('button', { class: 'btn primary' }, tx('Add pieces'));
  add.onclick = sub(code, () => addSheet(code));
  // This playlist, or some of its songs, are not in the app on this device: open it there with the Download songs sheet.
  const inApp = P.ls.get('playlists', []).some(x => x.code === code || (j.aliases || []).includes(x.code));
  const missingHere = j.songs.filter(s => !local.has(s.id)).length;
  const getHere = !inApp || missingHere ? P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Download to this device')),
      P.h('span', { class: 'muted' }, [!inApp ? tx('The playlist is not in the app on this device.') : '', missingHere ? txn('{n} pieces are not on this device.', missingHere) : ''].filter(Boolean).join(' '))),
    P.h('a', { class: 'btn', href: shareLink(code) + '&dl=1', style: 'text-decoration:none' }, tx('Download'))) : null;
  const ren = P.h('button', { class: 'linkbtn', type: 'button' }, tx('Rename'));
  ren.onclick = async () => { const t = (prompt(tx('Playlist name'), j.title) || '').trim(); if (!t || t === j.title) return; j.title = t; try { await savePl(code, j); editPl(code); } catch (e) { P.toast(e.message, 6000); } };
  const del = P.h('button', { class: 'linkbtn', type: 'button', style: 'color:var(--danger)' }, tx('Delete playlist'));
  del.onclick = async () => {
    if (!confirm(tx('Delete “{title}”? People with the code won’t be able to open it any more. Pieces not used in another playlist are deleted from R2 too.', { title: j.title }))) return;
    try { await s3('DELETE', `pl/${code}.json`); for (const a of j.aliases || []) await s3('DELETE', `pl/${a}.json`).catch(() => {}); plCache = plCache.filter(p => p.code !== code); await sweep(j.songs); await setPlKey(code, null); P.toast(tx('Playlist deleted.')); adminSheet(); }
    catch (e) { P.toast(e.message, 6000); }
  };
  const note = P.h('textarea', { id: 'plNote', rows: 2, style: 'min-height:0;font-family:var(--f-ui)', placeholder: tx('Optional note for singers') });
  note.value = j.note || '';
  note.onchange = async () => { j.note = note.value.trim() || undefined; try { await savePl(code, j); P.toast(tx('Note saved.')); } catch (e) { P.toast(e.message, 6000); } };
  P.openSheet(j.title || tx('Playlist'),
    P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Code {pretty}', { pretty: pretty(code) })), P.h('span', { class: 'muted', text: link }),
        P.h('button', { class: 'linkbtn', type: 'button', style: 'padding:0;align-self:flex-start', onclick: sub(code, () => changeCodeSheet(code)) }, tx('Change code'))),
      P.h('div', { class: 'col', style: 'display:flex;flex-direction:column;gap:6px' },
        P.h('button', { class: 'btn primary', onclick: () => copy(link, tx('Link copied. Send it to your singers.')) }, tx('Copy link')),
        // Same link with the password's key after #k= (the part after # never reaches a server). Opens without asking.
        ent.lock ? P.h('button', { class: 'btn', title: tx('Opens without asking for the password. Anyone with this link can open the playlist.'),
          onclick: () => copy(link + '&k=' + ent.lock.key.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), tx('Link with password copied. Anyone with this link can open the playlist.')) }, tx('Copy link with password')) : null)),
    P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, ent.lock ? '🔒 ' + tx('Password protected') : tx('No password')),
        P.h('span', { class: 'muted' }, ent.lock ? (() => { const n = j.songs.filter(x => !x.k && /\.json$/.test(x.key)).length; return n ? tx('Singers need the code and the password.') + ' ' + txn('{n} songs are not encrypted.', n) : tx('Singers need the code and the password. Everything is encrypted in the bucket.'); })() : tx('Anyone with the code can open it.'))),
      P.h('button', { class: 'btn', onclick: sub(code, () => passwordSheet(code)) }, ent.lock ? tx('Change…') : tx('Add password…'))),
    ent.lock ? P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Untick “Encrypted” for songs that don’t need protection, such as public-domain pieces: they stream right away. They stay unlisted, but anyone who once got a file’s address can download it without the password. The setting belongs to the song, so it applies in every playlist that has it.')) : null,
    P.h('div', { class: 'field' }, P.h('label', { for: 'plNote' }, tx('Note')), note),
    onlineRow(code, ent),
    P.h('span', { class: 'lbl2' }, tx('Pieces ({n})', { n: j.songs.length })),
    j.songs.length ? songs : P.h('p', { class: 'muted', style: 'margin:0' }, tx('No pieces yet.')),
    add, j.songs.length ? P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('Update from songs')), P.h('span', { class: 'muted' }, tx('Reads every song’s map online and saves this playlist with their current dates, tracks and sizes.'))),
      P.h('button', { class: 'btn', type: 'button', onclick: e => sub(code, () => refreshNow(code, e.currentTarget))() }, tx('Update'))) : null,
    j.songs.length ? getHere : null,
    P.h('button', { class: 'btn', type: 'button', onclick: sub(code, () => jsonSheet(j.title || code, [
      ['page', tx('Playlist on this page'), () => j],
      ['online', tx('Playlist online'), async () => { const raw = await getJSON(`pl/${code}.json`); return ent.lock && C.isLocked(raw) ? C.openPlaylist(raw, ent.lock.key) : raw; }],
      ['app', tx('Playlist in the app on this device'), () => ls.get('plCache.' + code, null)]], () => editPl(code))) }, tx('View JSON')),
    P.h('div', { class: 'row', style: 'justify-content:space-between' }, P.h('button', { class: 'linkbtn', type: 'button', onclick: adminSheet }, tx('‹ All playlists')), ren, del));
}

// Read-only JSON of a playlist or song. views: [id, label, load]; nothing is loaded until its view is picked
// (the first view is shown on open: keep a local one first). Song keys are left out.
function jsonSheet(title, views, back) {
  const sel = P.h('select', { 'aria-label': tx('View') }, views.map(([v, l]) => P.h('option', { value: v }, l)));
  const pre = P.h('pre', { style: 'font-size:.75rem;line-height:1.35;max-height:60vh;overflow:auto;white-space:pre-wrap;word-break:break-all;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;margin:0;user-select:text' });
  const got = new Map(); let text = '', run = 0;
  const hide = o => JSON.parse(JSON.stringify(o ?? null, (k, v) => k === 'k' && typeof v === 'string' ? '(key)' : v));
  const show = async () => {
    const [id, , load] = views.find(x => x[0] === sel.value), my = ++run;
    pre.textContent = tx('Loading…');
    try {
      if (!got.has(id)) got.set(id, Promise.resolve().then(load));
      const o = await got.get(id).catch(e => { got.delete(id); throw e; });
      text = JSON.stringify(hide(o), null, 2);
    } catch (e) { text = ''; if (my === run) pre.textContent = tx('Could not load it: {message}', { message: e.message }); return; }
    if (my === run) pre.textContent = text;
  };
  sel.onchange = show;
  const copy = P.h('button', { class: 'btn', type: 'button', onclick: async () => { if (!text) return; try { await navigator.clipboard.writeText(text); P.toast(tx('Copied.')); } catch { P.toast(tx('Could not copy.')); } } }, tx('Copy'));
  const dl = P.h('button', { class: 'btn', type: 'button', onclick: () => { if (!text) return; const a = P.h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: codeName(title) + '-' + sel.value + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }, tx('Download'));
  P.openSheet(tx('View JSON'), P.h('p', { class: 'muted', style: 'margin:0', text: title }), sel, pre, P.h('div', { class: 'row', style: 'gap:6px' }, copy, dl),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: back }, tx('‹ Back to the playlist')));
  show();
}

// "In the cloud": what the public URL serves for this playlist (checked after each save and on tap),
// with a button that writes this page's version to the cloud again.
function onlineRow(code, ent) {
  const st = P.h('span', { class: 'muted' });
  const paint = () => {
    const o = ent.online;
    st.style.color = o && o.ok === false ? 'var(--danger)' : '';
    st.textContent = !o ? tx('Not checked yet.')
      : o.err ? tx('Could not check: {message}', { message: o.err })
      : (o.ok === false ? tx('Singers still get an older version.') + ' ' : o.ok ? tx('Singers get this version.') + ' ' : '') + (o.at ? tx('Saved {date}.', { date: PPI.date(Date.parse(o.at)) }) : '');
  };
  const chk = P.h('button', { class: 'btn', type: 'button' }, tx('Check'));
  chk.onclick = async () => { const done = busy(chk, tx('Checking…')); const o = await checkOnline(code); ent.online = { ...o, ok: o.at && o.at === ent.j.updated ? true : o.at ? false : o.ok }; done(); paint(); };
  const up = P.h('button', { class: 'btn primary', type: 'button' }, tx('Save to cloud'));
  up.onclick = async () => { const done = busy(up, tx('Saving…')); try { await savePl(code, ent.j, undefined, { noRefresh: true }); P.toast(tx('Saved to the cloud.')); } catch (e) { P.toast(e.message, 6000); } done(); paint(); };
  paint();
  return P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', null, tx('In the cloud')), st), chk, up);
}

// Uploads pieces from this device into a playlist (j.songs, in this order); the caller saves the playlist.
// want(id): encrypt it (protected playlists), else undefined. label(text): progress. names(id): chosen file names.
// Songs that are in other playlists too, where the choice to encrypt them would change: asks first. false = not now.
function sharedOk(pieces, want, code) {
  const n = pieces.filter(p => { const key = p.pub?.key || p.src?.key, e = key && othersWith(key, code)[0]?.j.songs.find(s => s.key === key); return e && !!e.k !== want(p.id); }).length;
  return !n || confirm(txn('{n} of these songs are also in other playlists. The change applies there too.', n));
}
async function addPieces(code, ids, want, label, names) {
  const ent = plCache.find(p => p.code === code), j = ent.j;
  if (j.rekey) await runRekey(code, (s, n, of) => label(stepText(s, n, of)));   // an earlier try stopped while changing a song's encryption
  let k = 0;
  for (const id of ids) {
    label(tx('Uploading {k} of {n}…', { k: ++k, n: ids.length }));
    const prog = (a, b) => label(tx('Uploading {k} of {n} (file {a} of {b})…', { k, n: ids.length, a: a + 1, b }));
    const p = await P.idb.get('pieces', id);
    if (!p) continue;
    // Already uploaded and unchanged: reuse the file that is there.
    const pkey = p.pub?.key || p.src?.key, ed = PPF.edited(p, P.mapJSON(p));
    const same = ed === false || (ed === null && p.pub && (p.updated || 0) <= (p.pub.up || 0));
    const reuse = pkey && /\.json$/.test(pkey) && same && plCache.flatMap(x => x.j.songs || []).find(s => s.key === pkey);
    if (reuse) {
      const { note: _n, ...r } = reuse; const e = upsert(j, r);   // the note belongs to the other playlist
      if (ent.lock && !!e.k !== want(id)) await setSongEnc(code, e, want(id), prog);
      continue;
    }
    const n = await publishPiece(id, prog, { seal: want(id), names: names?.(id) }); upsert(j, await propagate(n, code));
  }
}
async function addSheet(code) {
  const ent = plCache.find(p => p.code === code); const j = ent.j;
  // In the list already: by piece id, or by its map online (a local copy can have another id, e.g. after Keep both).
  const inList = new Set(j.songs.map(s => s.id)), inKeys = new Set(j.songs.map(s => s.key));
  const pieces = (await P.idb.all('pieces')).filter(p => !p.demo && !inList.has(p.id) && !inKeys.has(p.pub?.key) && !inKeys.has(p.src?.key)).sort((a, b) => a.title.localeCompare(b.title));
  const box = P.h('div', { class: 'alist' });
  const picks = new Set();
  for (const p of pieces) {
    const o = P.h('button', { class: 'opt', type: 'button', style: 'text-align:left;background:var(--surface);width:100%' },
      P.h('span', { class: 'check', 'aria-hidden': 'true' }), P.h('div', null, P.h('b', { text: p.title }), P.h('span', { class: 'muted' }, [p.part, p.pub ? tx('Already uploaded') : null].filter(Boolean).join(' · '))));
    o.onclick = () => { picks.has(p.id) ? picks.delete(p.id) : picks.add(p.id); o.classList.toggle('sel', picks.has(p.id)); go.disabled = !picks.size; go.textContent = picks.size ? tx('Upload {n}', { n: picks.size }) : tx('Upload'); paintEnc(); paintNames(); };
    box.append(o);
  }
  const go = P.h('button', { class: 'btn primary', disabled: true }, tx('Upload'));
  // Protected playlist: choose per piece whether it is encrypted (default: yes).
  const encRows = new Map(), encBox = P.h('div', { class: 'field', hidden: true });
  const paintEnc = () => {
    if (!ent.lock) return;
    const rows = pieces.filter(p => picks.has(p.id)).map(p => { if (!encRows.has(p.id)) encRows.set(p.id, { id: p.id, title: p.title, on: true }); return encRows.get(p.id); });
    encBox.hidden = !rows.length;
    encBox.replaceChildren(P.h('span', { class: 'lbl2' }, tx('Encrypt these songs')), encList(rows));
  };
  // File names online, for the picked pieces that aren't uploaded yet.
  const boxes = new Map(), nameList = P.h('div', { class: 'alist', hidden: true });
  const paintNames = () => {
    const l = pieces.filter(p => picks.has(p.id) && !isOnline(p));
    for (const p of l) if (!boxes.has(p.id)) boxes.set(p.id, newNames(p));
    nameList.hidden = !l.length;
    nameList.replaceChildren(...l.map(p => P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: p.title }), boxes.get(p.id).el))));
  };
  go.onclick = async () => {
    const want = id => ent.lock ? encRows.get(id)?.on !== false : undefined;
    // Pieces already uploaded whose setting would change in other playlists too.
    if (ent.lock && !sharedOk(pieces.filter(p => picks.has(p.id)), want)) return;
    go.disabled = true;
    try {
      await addPieces(code, [...picks], want, t => { go.textContent = t; }, id => namesOf(boxes.get(id)));
      await savePl(code, j);
      P.toast(tx('Added. Singers see the new pieces next time they open the playlist.')); editPl(code);
    } catch (e) { P.toast(e.message, 6000); go.disabled = false; go.textContent = tx('Try again'); await savePl(code, j).catch(() => {}); }
  };
  P.openSheet(tx('Add pieces'),
    pieces.length ? box : P.h('p', { class: 'muted' }, tx('Every piece in your library is already in this playlist. (The example piece can’t be added.)')),
    nameList, encBox, go,
    P.h('p', { class: 'muted small', style: 'margin:0' }, tx('Each audio part, score and the timings are uploaded as separate files, so singers can download only their part. Random characters are always added to the file names.')),
    P.h('button', { class: 'linkbtn', type: 'button', onclick: () => editPl(code) }, tx('‹ Back')));
}

/* ---------------- Missing audio online ---------------- */
// Files a song's map lists without a file online: every track's own audio and its extra files (play order).
function missingOnline(m) {
  const out = [];
  for (const t of m.tracks || []) {
    const lbl = trackLabelT(t), more = t.more || [];
    if (!m.files?.[t.id]) out.push({ id: t.id, label: lbl, name: t.name });
    more.forEach((x, n) => { if (!m.files?.[x.id]) out.push({ id: x.id, label: tx('{track}, file {n}', { track: lbl, n: n + 2 }), name: x.name }); });
  }
  return out;
}
// Upload chosen (or on-device) audio into a song's map online. Only the file list changes, so the song
// keeps its version: singers' copies start streaming the new files after their next playlist check.
async function fillSheet(code, s, om, after) {
  after = after || (() => editPl(code));
  const gaps = missingOnline(om);
  const picks = new Map();   // file id -> {blob, name, type, size}
  for (const g of gaps) { const m = await P.idb.get('media', g.id); if (m) picks.set(g.id, { ...m, here: true }); }
  const go = P.h('button', { class: 'btn primary', type: 'button' });
  const paint = () => { go.textContent = txn('Upload {n} files', picks.size); go.disabled = !picks.size; };
  const rows = gaps.map(g => {
    const st = P.h('span', { class: 'muted' });
    const inp = P.h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac', style: 'display:none' });
    const btn = P.h('button', { class: 'btn', type: 'button', onclick: () => inp.click() });
    const show = () => { const f = picks.get(g.id); st.textContent = !f ? tx('Not online and not on this device') : f.here ? tx('On this device') : f.name; btn.textContent = f ? tx('Change…') : tx('Choose file…'); paint(); };
    inp.onchange = () => { const f = inp.files?.[0]; if (f) picks.set(g.id, { blob: f, name: f.name, type: f.type, size: f.size }); show(); };
    show();
    return P.h('div', { class: 'opt' }, P.h('div', null, P.h('b', { text: g.label }), st), btn, inp);
  });
  go.onclick = async () => {
    const done = busy(go, tx('Uploading…'));
    try {
      await fillMissing(s, picks, (a, b) => { go.textContent = tx('File {a} of {b}…', { a: a + 1, b }); });
      P.toast(skippedLocked.length ? lockedNote(skippedLocked.length) : tx('Uploaded. Singers get the audio next time they open the playlist.'), skippedLocked.length ? 9000 : undefined);
      after();
    } catch (e) { P.toast(e.message, 6000); done(); }
  };
  paint();
  P.openSheet(tx('Upload missing audio'), P.h('p', { class: 'muted', style: 'margin:0' }, tx('“{title}” lists these audio files, but they are not online. Choose a file for each one you have.', { title: s.title })),
    P.h('div', { class: 'alist' }, ...rows), go,
    P.h('button', { class: 'linkbtn', type: 'button', onclick: after.toApp ? toApp : after }, after.toApp ? tx('Back to the app') : tx('‹ Back to the playlist')));
}
async function fillMissing(s, picks, onProgress) {
  const m = await getMap(s.key, s.k);
  if (m.format === 'practicepro-sealed') throw new Error(tx('Not uploaded: could not read the version online.'));
  m.files = m.files || {}; m.sizes = m.sizes || {};
  const title = m.title || s.title || '', fileName = m.fileName ?? titleName(title);
  const label = id => { for (const t of m.tracks || []) if (t.id === id || (t.more || []).some(x => x.id === id)) return trackLabelT(t); return ''; };
  const todo = [...picks].filter(([id]) => !m.files[id]);
  const linked = (await P.idb.all('pieces')).filter(lp => lp.id === s.id || lp.src?.key === s.key || lp.pub?.key === s.key);
  const hasTrack = id => linked.some(lp => (lp.tracks || []).some(t => t.id === id || (t.more || []).some(x => x.id === id)));
  for (const [n, [id, f]] of todo.entries()) {
    onProgress?.(n, todo.length);
    const mk = mediaKey(fileStem(fileName, label(id), title), s.k ? '.enc' : extOf(f.name) || '.mp3');
    await s3('PUT', mk, { body: s.k ? await C.sealBytes(s.k, f.blob) : f.blob, type: s.k ? 'application/octet-stream' : f.type || 'audio/mpeg', cache: 'public, max-age=31536000, immutable' });
    m.files[id] = mk; m.sizes[id] = f.size;
    // Keep the chosen file on this device too, for the copy that has this track.
    if (!f.here && hasTrack(id) && !(await P.idb.get('media', id))) await P.idb.put('media', { id, name: f.name || id, type: f.type || 'audio/mpeg', size: f.size, added: Date.now(), blob: new Blob([f.blob], { type: f.type || 'audio/mpeg' }) });
  }
  await putJSON(s.key, s.k ? await C.sealMap(s.k, m) : m);
  // Copies on this device linked to this song now know the new files.
  for (const lp of await P.idb.all('pieces')) {
    let ch = false;
    if (lp.src?.key === s.key) { lp.src = { ...lp.src, files: { ...m.files }, sizes: { ...m.sizes } }; ch = true; }
    if (lp.pub?.key === s.key) { lp.pub = { ...lp.pub, media: { ...(lp.pub.media || {}), ...m.files }, sizes: { ...(lp.pub.sizes || {}), ...m.sizes } }; ch = true; }
    if (ch) await P.idb.put('pieces', lp);
  }
  seenMap.set(s.key, m);
  const { sizes: _s, ...e } = await entryFromMap(m);
  return propagate({ key: s.key, k: s.k, id: s.id, ...e, title: e.title || s.title, v: rand(6), updated: e.updated || s.updated });
}

/* ---------------- Upload from the app ---------------- */
// The app's ⬆ buttons open admin.html#upload=<piece ids>: upload those songs' changes
// (after unlocking, if needed), update every playlist that has them, then go back to the app.
let pending = (location.hash.match(/[#&]upload=([^&]+)/) || [])[1]?.split(',').map(decodeURIComponent).filter(Boolean) || null;
// &force=1: the singer already chose "Upload mine, replace online" in the app (and confirmed it).
const forceUp = /[#&]force=1\b/.test(location.hash);
if (pending) history.replaceState(null, '', location.pathname);
// The app shows its saved copy of each playlist until it fetches again: give it the new versions now.
async function appCache() { for (const { code, j, lock, sealed } of plCache) if (!sealed && inApp(code)) await toCache(code, j, lock); }
// The playlist song a local piece belongs to (same id, or linked by its map's key).
function songOf(p) {
  for (const { code, j, sealed } of plCache) {
    if (sealed) continue;
    const s = (j.songs || []).find(x => /\.json$/.test(x.key || '') && (x.id === p.id || x.key === p.pub?.key || x.key === p.src?.key));
    if (s) return { code, s };
  }
  return null;
}
// The app's sync/upload buttons open admin.html#upload=<ids>. Nothing is uploaded right away: each song shows
// this device's version and the one online (date, version name), what would change, and the action;
// an upload starts only on "Upload".
async function uploadPending() {
  const ids = pending; pending = null;
  const list = P.h('div', { class: 'alist' });
  const back = P.h('button', { class: 'btn', type: 'button', onclick: toApp }, tx('Back to the app'));
  const all = P.h('button', { class: 'btn primary', type: 'button', hidden: true }, tx('Upload all'));
  P.openSheet(tx('Review changes'), P.h('p', { class: 'muted', style: 'margin:0' }, tx('Nothing has been uploaded yet. Check each song, then upload.')), list, all, back);
  try { await loadAll(); } catch (e) { list.append(P.h('p', { class: 'small', style: 'color:var(--danger)', text: e.message })); return; }
  const toAppAfter = Object.assign(() => { appCache(); setTimeout(toApp, 1500); }, { toApp: true });
  const missed = new Set(), runs = [];
  const when = ms => ms ? PPI.date(ms) : tx('unknown');
  for (const id of ids) {
    const p = await P.idb.get('pieces', id);
    const st = P.h('span', { class: 'muted song-st' });
    const card = P.h('div', { class: 'opt song-card' }); list.append(card);
    if (!p) { card.append(P.h('div', { class: 'song-info' }, P.h('b', null, tx('Untitled')), P.h('span', { class: 'muted' }, tx('Not on this device')))); continue; }
    const song = songOf(p);
    const key = song?.s.key || (/\.json$/.test(p.pub?.key || '') ? p.pub.key : /\.json$/.test(p.src?.key || '') ? p.src.key : null);
    const k = song?.s.k || p.pub?.k || p.src?.k;
    let om = null, err = null;
    if (key) try { om = await getMap(key, k); } catch (e) { if (!/ 404\b|NoSuchKey/.test(e.message || '')) err = e.message; }
    if (om?.format === 'practicepro-sealed') { err = tx('encrypted, and this playlist has no key for it'); om = null; }
    const mine = P.mapJSON(p);
    const other = om && (om.rev ? om.rev !== p.sync?.rev : !!p.sync?.fp && !PPF.matches(om, p.sync.fp) && PPF.fp(om) !== PPF.fp(mine));
    // Audio this copy uses that isn't online: uploaded from here when the device has it.
    const gaps = om ? missingOnline({ ...mine, files: om.files }) : [], lacking = [];
    for (const g of gaps) if (!(await P.idb.get('media', g.id))) lacking.push(g);
    const changes = err ? [] : PPF.diff(mine, om, trackLabelT);
    const onlyFill = om && !changes.length && gaps.length;
    const row = (label, at, rev) => P.h('span', { class: 'muted' }, `${label}: ${when(at)}${rev ? ' · ' + tx('version {v}', { v: rev.slice(-6) }) : ''}`);
    const info = P.h('div', { class: 'song-info' }, P.h('b', { text: p.title || tx('Untitled') }),
      row(tx('On this device'), p.updated, p.sync?.rev),
      om ? row(tx('Online'), Date.parse(om.updated), om.rev) : P.h('span', { class: 'muted' }, err ? tx('Online: could not read it ({message})', { message: err }) : tx('Online: not uploaded yet')),
      other ? P.h('span', { class: 'muted song-st warn' }, tx('The online version changed since this copy was downloaded (probably another device). Uploading replaces it.')) : null,
      ...changes.map(c => P.h('span', { class: 'muted song-st' }, '• ' + c)),
      gaps.length ? P.h('span', { class: 'muted song-st' + (lacking.length ? ' warn' : '') }, [gaps.length > lacking.length ? tx('Audio to upload from this device: {tracks}', { tracks: gaps.filter(g => !lacking.includes(g)).map(g => g.label).join(', ') }) : '', lacking.length ? tx('No audio online or on this device: {tracks}', { tracks: lacking.map(g => g.label).join(', ') }) : ''].filter(Boolean).join(' · ')) : null,
      st);
    const go = P.h('button', { class: 'btn primary', type: 'button' }, other ? tx('Upload mine, replace online') : tx('Upload'));
    const acts = P.h('div', { class: 'song-acts' });
    card.append(info, acts);
    if (err) continue;
    if (!changes.length && !gaps.length) { st.textContent = tx('Already the same as online. Nothing to upload.'); continue; }
    if (onlyFill && lacking.length === gaps.length) { acts.append(P.h('button', { class: 'btn primary', type: 'button', onclick: () => fillSheet(song.code, song.s, om, toAppAfter) }, tx('Choose audio files…'))); continue; }
    acts.append(go);
    const run = async () => {
      go.disabled = true; st.textContent = tx('Uploading…'); st.classList.remove('warn');
      try {
        await propagate(await publishPiece(id, (a, b) => { st.textContent = tx('File {a} of {b}…', { a: a + 1, b }); }, { force: true, key: song?.s.key, k: song?.s.k }));
        st.textContent = tx('Uploaded'); go.remove(); skippedLocked.forEach(c => missed.add(c));
        if (lacking.length) acts.append(P.h('button', { class: 'btn', type: 'button', onclick: () => fillSheet(song.code, song.s, om, toAppAfter) }, tx('Choose audio files…')));
        return true;
      } catch (e) { st.textContent = e.message; st.classList.add('warn'); go.disabled = false; return false; }
    };
    go.onclick = async () => { if (other && !confirm(tx('Replace the online version of “{title}” with the one on this device? Singers get this device’s version as an update.', { title: p.title }))) return; await run(); finish(); };
    runs.push({ run, other, title: p.title });
  }
  const finish = () => {
    appCache();
    if (missed.size) list.append(P.h('p', { class: 'small', style: 'color:var(--danger);margin:0', text: lockedNote(missed.size) }),
      ...[...missed].map(code => P.h('button', { class: 'btn', type: 'button', onclick: () => openLockedSheet(code) }, tx('Open locked playlist {pretty}', { pretty: pretty(code) }))));
    missed.clear();
  };
  all.hidden = runs.length < 2;
  all.onclick = async () => {
    const n = runs.filter(r => r.other).length;
    if (n && !confirm(txn('{n} of these songs changed online since they were downloaded. Replace them with this device’s versions?', n))) return;
    all.disabled = true; for (const r of runs) await r.run(); all.remove(); finish();
  };
}

/* ---------------- Start ---------------- */
// For the old "Remove keys" link: go back to the app afterwards.
P.closeSheet = toApp;
window.PPA = { _sign: sign, idb };
idb.all('pieces').then(l => PPF.keys.moveSongs(l, P)).catch(e => console.warn(e));
adminSheet();
})();
