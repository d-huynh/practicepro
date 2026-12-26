// The piece format (map.json) shared by the app and the Publishing page.
(() => {
'use strict';
const getVideos = p => p ? (p.videos || (p.video ? [p.video] : [])) : [];
// Page margins of a score: crop = { l, r, t?, b? } (fractions of the page width / height) for
// every page, pageCrop = { page: { … } } for pages with their own. The app shows whole pages; margins guide follow-along.
// cut = { page: { l, r, t, b, a, s?, v?, rot? } }: what shows of a cropped page, where its staves are and how far it is turned
// to stand straight; points and systems are places on the turned page (src/app/21a-crop.ts).
// Staff layout per page (systems of staves), see app.js migrateStaves; it travels with the margins, and so do
// lockedPages = { page: 1 }: pages kept out of staff detection.
const cropOut = sc => ({ crop: sc.crop || undefined, cut: sc.cut && Object.keys(sc.cut).length ? sc.cut : undefined, pageCrop: sc.pageCrop && Object.keys(sc.pageCrop).length ? sc.pageCrop : undefined, systems: sc.systems && Object.keys(sc.systems).length ? sc.systems : undefined, lockedPages: sc.lockedPages && Object.keys(sc.lockedPages).length ? sc.lockedPages : undefined });
const segOut = l => l?.length ? l.map(({ from, to, file }) => ({ from, ...(to != null ? { to } : {}), ...(file ? { file } : {}) })) : undefined;
// Only song data goes in here, never a singer's own choices (docs/developers.md, "Song data and personal data").
function mapJSON(p) {
  const scoreRef = sc => !sc ? null : sc.kind === 'lyrics' ? { kind: 'lyrics', text: sc.text, breaks: sc.breaks || [], links: sc.links || undefined, name: sc.name || undefined } : sc.kind === 'pdf' ? { kind: 'pdf', id: sc.id, name: sc.name, type: sc.type, points: sc.points || [], ...cropOut(sc) } : { kind: 'images', items: sc.items.map(({ id, name, type, pages }) => ({ id, name, type, pages })), points: sc.points || [], ...cropOut(sc) };
  const anchorsOut = list => (list || []).filter(a => !a.via).map(a => ({ ...(a.page != null ? { t: a.t, page: a.page, pt: a.pt, pid: a.pid } : { t: a.t, line: a.line, ch: a.ch }), parts: a.parts || undefined }));
  const barsOut = l => l?.length ? l.map(({ t, page, pt }) => ({ t, page, pt })) : undefined;   // tapped bar times
  const j = {
    format: 'practicepro-map', version: 1, id: p.id, title: p.title, part: p.part || '', note: p.note || undefined, updated: new Date(p.updated || Date.now()).toISOString(),
    tracks: p.tracks.map(({ id, name, type, durationMs, label, parts, oneVerse, times, timingOf, more, segments }) => ({ id, name, type, durationMs, label, parts: Array.isArray(parts) ? parts : undefined, oneVerse, timingOf, segments: segOut(segments), more: more?.length ? more.map(({ id, name, type, durationMs }) => ({ id, name, type, durationMs })) : undefined, times: times ? { lyrics: times.lyrics?.length ? anchorsOut(times.lyrics) : undefined, sheet: times.sheet?.length ? anchorsOut(times.sheet) : undefined, bars: barsOut(times.bars) } : undefined })),
    linked: p.linked === false ? false : undefined, loose: p.loose?.length ? p.loose.map(a => ({ t: a.t, pid: a.pid || undefined })) : undefined,
    mapTrack: p.mapTrack || p.tracks[0]?.id || null,
    // Play order (repeat) per track: ranges of its audio file, played back to back. Timings are on that joined timeline.
    // The piece-wide list is still written when every track has the same one, for older app versions.
    segments: p.tracks.length && !p.tracks.some(t => t.segments?.some(x => x.file)) && p.tracks.every(t => JSON.stringify(segOut(t.segments)) === JSON.stringify(segOut(p.tracks[0].segments))) ? segOut(p.tracks[0].segments) : segOut(p.segments),
    score: scoreRef(p.score),
    alt: p.alt?.score ? { score: scoreRef(p.alt.score), anchors: anchorsOut(p.alt.anchors) } : undefined,
    videos: getVideos(p).length ? getVideos(p).map(({ id, url, name, track }) => ({ kind: 'youtube', id, url, name, track })) : undefined,
    ...suggested(p), verseCount: p.verseCount || undefined,
    anchors: anchorsOut(p.anchors), bars: barsOut(p.bars),
  };
  // The version's name travels with it only while the content is still that version.
  if (p.sync?.rev && unchanged(p, j)) j.rev = p.sync.rev;
  return j;
}
// Versions. A piece remembers the version it last shared with the cloud or a file:
// p.sync = { rev: that version's name, fp: this piece's fingerprint right then, at: that version's last change }.
// Its content differs from it when its fingerprint or its suggested verses changed (sync.vs; kept apart from the fingerprint,
// which older versions made without them). A singer's own choices are not in the map, so they never count.
const SKIP = new Set(['updated', 'durationMs', 'pages', 'tapOffsetMs', 'verses', 'verseRow', 'rev', 'files', 'sizes', 'fileName', 'format']);
// How the song looks on this device doesn't count either (Dan 2026-12-19): opening it with the text as the
// main view swaps score and alt, so the fingerprint always reads the score as main and the text as alt.
const byT = l => Array.isArray(l) ? l.slice().sort((a, b) => a.t - b.t) : l;
function canon(j, textMain) {
  if (!j || typeof j !== 'object') return j;
  const sw = j.alt?.score && (j.score?.kind === 'lyrics') !== !!textMain && (j.alt.score.kind === 'lyrics') === !!textMain;
  const c = sw ? { ...j, score: j.alt.score, anchors: j.alt.anchors, alt: { ...j.alt, score: j.score, anchors: j.anchors } } : { ...j };
  if ('anchors' in c) c.anchors = byT(c.anchors);
  if (c.alt && 'anchors' in c.alt) c.alt = { ...c.alt, anchors: byT(c.alt.anchors) };
  return c;
}
const fp = j => fpRaw(canon(j));
// Does version j have fingerprint f? Fingerprints taken before 2026-12-19 were of the view as it was then.
const matches = (j, f) => !!f && (fp(j) === f || fpRaw(j) === f || fpRaw(canon(j, true)) === f);
function fpRaw(j) {
  const s = JSON.stringify(j, (k, v) => SKIP.has(k) ? undefined : v);
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
// p.tidy = { of, fp }: the app itself tidied version `of` (filled in a repeat's times, say): fingerprint fp is that version too.
const unchanged = (p, j) => (matches(j, p.sync.fp) || (p.tidy?.of === p.sync.fp && fp(j) === p.tidy.fp)) && (!p.sync.vs || versePick(j) === p.sync.vs);
// true: changed since it was last shared. false: unchanged. null: not known (pieces from before versions).
const edited = (p, j) => !p?.sync?.fp ? null : !unchanged(p, j || mapJSON(p));
// The suggested verses (verses, and verseRow: play them in a row) are song data; a singer's own pick is p.myVerses and
// p.myRow (absent = as suggested, [] = all). Until 2026-12-24 both were in verses/verseRow; p.vp marks songs where they are apart.
const versePick = p => JSON.stringify([p.verses?.length ? p.verses : [], !!p.verseRow]);
function suggested(p) {
  const [v, row] = !p.vp && p.sync?.vs ? JSON.parse(p.sync.vs) : [p.verses, p.verseRow];
  return { verses: v?.length ? v : undefined, verseRow: row || undefined };
}
function splitVerses(p) {
  if (p.vp) return false;
  // A downloaded song without a note of the playlist's verses: verses that are set count as the singer's own too.
  if (p.sync?.vs ? versePick(p) !== p.sync.vs : p.src && (p.verses?.length || p.verseRow)) { p.myVerses = p.verses || []; p.myRow = !!p.verseRow; }
  Object.assign(p, suggested(p)); p.vp = 1; return true;
}
const newRev = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// A version is about to leave this device (export or upload): give it a name, unless it already has one.
function stamp(p, j) {
  j = j || mapJSON(p);
  if (edited(p, j) !== false || !p.sync.rev) p.sync = { rev: newRev(), fp: fp(j), at: p.updated || Date.now(), vs: versePick(j) };
  j.rev = p.sync.rev; return j;
}
// Is the version j (from a playlist or file) newer than the version piece p started from?
// Same version name, same content, or not changed after that version: no.
function newer(p, j) {
  if (!p) return true;
  const s = p.sync;
  if (j.rev && s?.rev === j.rev) return false;
  if (s?.fp && s.fp !== 'x' && matches(j, s.fp) && (!s.vs || versePick(j) === s.vs)) return false;
  const at = Date.parse(j.updated) || 0;
  if (at && s?.at && at <= s.at) return false;
  return true;
}
// Default name for the version that becomes a separate copy: its title with the date and time of its last change.
function copyName(title, ms) {
  const d = new Date(ms || Date.now()), z = n => String(n).padStart(2, '0');
  return `${String(title || '').replace(/ \(\d{4}-\d\d-\d\d \d\d:\d\d\)$/, '')} (${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())})`;
}
// How the copy here differs from the other version (online or in a file): short lines, other → mine. For the review before
// an upload (Dan 2026-12-13) and the two-versions sheet (2026-12-23). lab: a track's name as shown.
const timingCount = m => (m.anchors || []).length + (m.bars?.length || 0) + (m.tracks || []).reduce((a, t) => a + (t.times?.lyrics?.length || 0) + (t.times?.sheet?.length || 0) + (t.times?.bars?.length || 0), 0) + (m.alt?.anchors?.length || 0);
const pointCount = m => [m.score, m.alt?.score].reduce((a, sc) => a + (sc?.points?.length || 0), 0);
function diff(mine, on, lab) {
  const out = [];
  if (!on) return [tx('Not online yet: everything is uploaded.')];
  if ((mine.title || '') !== (on.title || '')) out.push(tx('Title: “{a}” → “{b}”', { a: on.title || '', b: mine.title || '' }));
  const onT = new Map((on.tracks || []).map(t => [t.id, t])), myT = new Map((mine.tracks || []).map(t => [t.id, t]));
  const added = [...myT.values()].filter(t => !onT.has(t.id)).map(lab), removed = [...onT.values()].filter(t => !myT.has(t.id)).map(lab);
  const renamed = [...myT.values()].filter(t => onT.has(t.id) && lab(onT.get(t.id)) !== lab(t)).map(t => `${lab(onT.get(t.id))} → ${lab(t)}`);
  if (added.length) out.push(tx('Tracks added: {list}', { list: added.join(', ') }));
  if (removed.length) out.push(tx('Tracks removed: {list}', { list: removed.join(', ') }));
  if (renamed.length) out.push(tx('Tracks renamed: {list}', { list: renamed.join(', ') }));
  const text = sc => sc?.kind === 'lyrics' ? sc.text || '' : '';
  if (text(mine.score) !== text(on.score) || text(mine.alt?.score) !== text(on.alt?.score)) out.push(tx('Text changed'));
  if ((mine.score?.kind || '') !== (on.score?.kind || '') || (mine.score?.id || '') !== (on.score?.id || '')) out.push(tx('Score changed'));
  const tm = timingCount(mine), to = timingCount(on);
  if (tm !== to) out.push(tx('Timings: {a} → {b}', { a: to, b: tm }));
  else if (fp({ ...mine, title: '', tracks: (mine.tracks || []).map(t => ({ ...t, label: '' })), score: null, alt: null }) !== fp({ ...on, title: '', tracks: (on.tracks || []).map(t => ({ ...t, label: '' })), score: null, alt: null })) out.push(tx('Timings or settings changed'));
  if (versePick(mine) !== versePick(on)) { const l = m => (m.verses?.length ? m.verses.map(v => v + 1).join(', ') : tx('All')) + (m.verseRow ? ' (' + tx('in a row') + ')' : ''); out.push(tx('Suggested verses: {a} → {b}', { a: l(on), b: l(mine) })); }
  const pm = pointCount(mine), po = pointCount(on);
  if (pm !== po) out.push(tx('Score points: {a} → {b}', { a: po, b: pm }));
  if (!out.length && fp(mine) !== fp(on)) out.push(tx('Small changes (score points, margins or settings)'));
  return out;
}
const when = ms => ms ? PPI.date(ms) : tx('unknown');
// "Two versions of this song": one sheet for downloads, imports and uploads.
// o = { title, intro, mine: {label, at, note}, other: {label, at, note}, both: label or null, copyName }
// o.changes: what differs, from diff(). o.up = {title, label, at, note}: optional fourth choice. Resolves to { pick: 'mine' | 'other' | 'both' | 'upload', name } or null when closed.
function twoVersions(o) {
  return new Promise(res => {
    const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v); for (const c of kids) if (c != null) e.append(c); return e; };
    const wrap = el('div', { class: 'sheet', style: 'z-index:40' }), panel = el('div', { class: 'sheet-panel gut', role: 'dialog', 'aria-modal': 'true' });
    const done = v => { wrap.remove(); res(v); };
    const close = el('button', { class: 'btn icon', 'aria-label': tx('Close') }, '✕'); close.onclick = () => done(null);
    const card = (v, k) => { const b = el('button', { class: 'btn' + (k === o.primary ? ' primary' : '') }, v.label); b.onclick = () => done({ pick: k }); return el('div', { class: 'opt' }, el('div', null, el('b', null, v.title), el('span', { class: 'muted' }, [tx('Last changed {when}', { when: when(v.at) }), v.note].filter(Boolean).join(' · '))), b); };
    panel.append(el('div', { class: 'sheet-head' }, el('h2', null, o.title ? tx('Two versions of “{title}”', { title: o.title }) : tx('Two versions of this song')), close));
    if (o.intro) panel.append(el('p', { class: 'muted', style: 'margin:0' }, o.intro));
    if (o.changes?.length) panel.append(el('div', { class: 'tv-diff' }, el('b', null, tx('What is different in mine')), ...o.changes.map(c => el('span', { class: 'muted' }, '• ' + c))));
    panel.append(card(o.mine, 'mine'), card(o.other, 'other'));
    if (o.up) panel.append(card(o.up, 'upload'));   // only where this device can upload: replace the online version with mine
    if (o.both) {
      const inp = el('input', { type: 'text', id: 'tvName', 'aria-label': tx('Name of the copy'), style: 'display:block;width:100%;margin-top:8px;box-sizing:border-box;border:1px solid var(--line);background:var(--bg);border-radius:10px;padding:10px 12px' }); inp.value = o.copyName || '';
      const b = el('button', { class: 'btn' }, o.both); b.onclick = () => done({ pick: 'both', name: inp.value.trim() || o.copyName });
      panel.append(el('div', { class: 'opt' }, el('div', { style: 'flex:1;min-width:0' }, el('b', null, tx('Keep both')), el('span', { class: 'muted' }, o.bothNote || tx('One of them becomes a separate copy with this name:')), inp), b));
    }
    wrap.onclick = e => { if (e.target === wrap) done(null); };
    wrap.append(panel); document.body.append(wrap);
  });
}

/* Password-protected playlists (end-to-end: the bucket only ever holds ciphertext).
   Playlist: pl/<code>.json = { format, version, lock: { kdf, iter, salt }, iv, ct }. The AES-GCM key comes from the
   playlist password (PBKDF2-SHA256); inside is the usual playlist, and each song entry carries k, that piece's own key.
   Piece: s/<key>.json = { format: 'practicepro-sealed', iv, ct } and every m/ file = 'PPE1' + iv + AES-GCM ciphertext,
   all with the piece key, so a piece can sit in several playlists with different passwords. */
const ITER = 600000, te = new TextEncoder(), MAGIC = [80, 80, 69, 49];   // "PPE1"
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
// raw: a key as base64 or bytes, one from the key store below, which can be used but not read, or the name of a song key in it.
const isName = k => typeof k === 'string' && k.startsWith('key:');
const aes = async (raw, use) => raw instanceof CryptoKey ? raw : isName(raw) ? keys.song(raw) : crypto.subtle.importKey('raw', typeof raw === 'string' ? unb64(raw) : raw, 'AES-GCM', false, use);
const wrong = () => Object.assign(new Error(tx('Wrong password.')), { wrongKey: true });
const crypt = {
  ITER, b64, unb64,
  newKey: () => b64(crypto.getRandomValues(new Uint8Array(32))),
  newSalt: () => b64(crypto.getRandomValues(new Uint8Array(16))),
  // The password's key, as base64, so a device can remember it without keeping the password itself.
  async passKey(password, salt, iter = ITER) {
    const base = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, base, 256)));
  },
  async seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, ['encrypt']), te.encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  },
  async open(key, env) {
    const k = await aes(key, ['decrypt']); let pt;
    try { pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, k, unb64(env.ct)); } catch { throw wrong(); }
    return JSON.parse(new TextDecoder().decode(pt));
  },
  isSealed: j => j?.format === 'practicepro-sealed',
  sealMap: async (key, j) => ({ format: 'practicepro-sealed', version: 1, ...(await crypt.seal(key, j)) }),
  // A piece map as it comes from the bucket: sealed ones need the piece key.
  async readMap(j, key) {
    if (!crypt.isSealed(j)) return j;
    if (!key) throw new Error(tx('This song is locked. Open it from its playlist.'));
    return crypt.open(key, j);
  },
  async sealBytes(key, data) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), buf = data instanceof Blob ? await data.arrayBuffer() : data;
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, ['encrypt']), buf);
    return new Blob([new Uint8Array(MAGIC), iv, ct], { type: 'application/octet-stream' });
  },
  async openBytes(key, data) {
    const u = new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
    if (!MAGIC.every((c, i) => u[i] === c)) throw new Error(tx('A file on the server is damaged.'));
    const k = await aes(key, ['decrypt']);
    try { return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(4, 16) }, k, u.subarray(16)); } catch { throw wrong(); }
  },
  // Playlists.
  isLocked: j => !!(j?.lock && j.ct),
  async lockPlaylist(lock, j) { return { format: 'practicepro-playlist', version: 1, lock: { kdf: 'PBKDF2-SHA256', iter: lock.iter || ITER, salt: lock.salt }, ...(await crypt.seal(lock.key, j)) }; },
  async openPlaylist(env, key) { const j = await crypt.open(key, env); if (j.format !== 'practicepro-playlist') throw wrong(); return j; },
};
/* Keys of password-protected playlists on this device (CLOUD-5). Each is a Web Crypto key that can open a playlist but can't be
   read out or copied by a script. They have a database of their own, so the songs' database keeps its version.
   A record: { id, code, salt, key, at, visit? }. Kept on this device: id = code. For this visit only: visit = a random name in
   sessionStorage, so the key is no use once the tab is closed; tidy() deletes it later.
   Until December 2026 the keys were readable text (pp.plKey.<code> in localStorage or sessionStorage). Those are moved here;
   the readable copy goes only after the stored key has opened a test message, and stays if anything fails.

   The encrypted songs' own keys are here too: { id: 'song:' + name, key, at }. What the device keeps about a song (its entry in
   pp.plCache.<code>, src.k and pub.k of a piece) has the key's name instead of the key: 'key:' + the start of its SHA-256, so the
   same key always has the same name, and a playlist that is fetched again brings back a key that got lost. A name is only for this
   device: it must never go into a file online (admin.js, savePl). Where a key can't be stored, the readable one stays and works. */
const keys = (() => {
  const OLD = 'pp.plKey.', LEFT = 12 * 3600e3;
  let dbp = null, line = Promise.resolve();
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('practicepro-keys', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }).catch(e => { dbp = null; throw e; }));
  async function run(mode, fn) {
    const d = await open();
    return new Promise((res, rej) => { const t = d.transaction('keys', mode, mode === 'readwrite' ? { durability: 'strict' } : {}), r = fn(t.objectStore('keys')); t.oncomplete = () => res(r?.result); t.onerror = t.onabort = () => rej(t.error); });
  }
  // One at a time, in the order they were asked for: a key saved just now is there for the next lookup.
  const inLine = fn => (...a) => { const r = line.then(() => fn(...a)); line = r.catch(() => {}); return r; };
  let mem = null;
  function visit() {
    if (mem) return mem;
    try { mem = sessionStorage.getItem('pp.visit'); } catch {}
    if (!mem) { mem = b64(crypto.getRandomValues(new Uint8Array(12))); try { sessionStorage.setItem('pp.visit', mem); } catch {} }
    return mem;
  }
  const stores = () => { const out = []; for (const [n, keep] of [['localStorage', true], ['sessionStorage', false]]) try { if (window[n]) out.push([window[n], keep]); } catch {} return out; };
  const parse = s => { try { const k = JSON.parse(s); return typeof k?.key === 'string' ? k : null; } catch { return null; } };
  const readable = code => stores().flatMap(([st, keep]) => { const text = st.getItem(OLD + code), k = parse(text); return k ? [{ st, keep, text, salt: k.salt, key: k.key }] : []; });
  const mine = async code => (await run('readonly', s => s.getAll())).filter(r => r.code === code && (!r.visit || r.visit === visit())).sort((a, b) => !!a.visit - !!b.visit);
  const del = ids => ids.length ? run('readwrite', s => { for (const id of ids) s.delete(id); }) : null;
  // Stores a key (base64, or one from here) and returns its id. Throws unless the stored one works.
  async function put(code, k, keep) {
    const text = typeof k.key === 'string', id = keep ? code : visit() + ':' + code;
    const rec = { id, code, salt: k.salt, at: Date.now(), key: text ? await crypto.subtle.importKey('raw', unb64(k.key), 'AES-GCM', false, ['decrypt']) : k.key };
    if (!keep) rec.visit = visit();
    await run('readwrite', s => s.put(rec));
    if (text) try { const back = await run('readonly', s => s.get(id)); await crypt.open(back.key, await crypt.seal(k.key, 1)); } catch (e) { await del([id]); throw e; }
    return id;
  }
  async function move(code) {
    for (const r of readable(code)) try { await put(code, r, r.keep); if (r.st.getItem(OLD + code) === r.text) r.st.removeItem(OLD + code); } catch (e) { console.warn('playlist key not moved', e); }
  }
  // The key for a playlist: { code, salt, key, keep }, or null. salt: only one made with this salt (or a link's, which has none yet).
  async function get(code, salt) {
    await move(code);
    const fits = k => !salt || !k.salt || k.salt === salt;
    const left = readable(code).find(fits); if (left) return { code, salt: left.salt, key: left.key, keep: left.keep };
    const r = (await mine(code).catch(() => [])).find(fits); if (!r) return null;
    if (r.visit && Date.now() - r.at > 3600e3) await run('readwrite', s => s.put({ ...r, at: Date.now() })).catch(() => {});
    return { code, salt: r.salt, key: r.key, keep: !r.visit };
  }
  const dropReadable = code => { for (const [st] of stores()) try { st.removeItem(OLD + code); } catch {} };
  // Replaces the playlist's key. Where the browser can't store such a key, it is kept as text, as before, so nobody is locked out.
  async function set(code, k, keep) {
    try { const id = await put(code, k, keep); dropReadable(code); await del((await mine(code)).map(r => r.id).filter(x => x !== id)); }
    catch (e) {
      console.warn('playlist key not stored', e); if (typeof k.key !== 'string') return;
      dropReadable(code); try { (keep ? localStorage : sessionStorage).setItem(OLD + code, JSON.stringify({ salt: k.salt, key: k.key })); } catch {}
    }
  }
  async function forget(code) { dropReadable(code); try { await del((await mine(code)).map(r => r.id)); } catch {} }
  // When the app opens: moves all readable keys, and deletes the keys of visits that are over.
  async function tidy() {
    const codes = new Set(stores().flatMap(([st]) => Object.keys(st).filter(k => k.startsWith(OLD)).map(k => k.slice(OLD.length))));
    for (const code of codes) await move(code);
    try { await del((await run('readonly', s => s.getAll())).filter(r => r.visit && r.visit !== visit() && Date.now() - r.at > LEFT).map(r => r.id)); } catch {}
  }
  /* Songs */
  const SONG = 'song:', known = new Map();
  const nameOf = async raw => 'key:' + b64(new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(raw))).subarray(0, 18));
  async function song(name) {
    if (!known.has(name)) {
      const r = await run('readonly', s => s.get(SONG + name));
      if (!r) throw new Error(tx('This song is locked. Open it from its playlist.'));
      known.set(name, r.key);
    }
    return known.get(name);
  }
  // Stores song keys (base64). Returns Map key -> its name; a key that could not be stored, or doesn't work, is not in it.
  async function names(raws) {
    const out = new Map(), recs = [], at = Date.now();
    for (const raw of new Set(raws)) if (typeof raw === 'string' && !isName(raw)) try {
      recs.push({ raw, name: await nameOf(raw), key: await crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['decrypt']) });
    } catch (e) { console.warn('song key not stored', e); }
    if (!recs.length) return out;
    try {
      // at is brought up to date for keys that are here already, so tidySongs leaves them alone.
      await run('readwrite', s => { for (const r of recs) { const q = s.get(SONG + r.name); q.onsuccess = () => { try { s.put({ key: r.key, ...q.result, id: SONG + r.name, at }); } catch (e) { console.warn(e); s.transaction.abort(); } }; } });
      const back = new Map((await run('readonly', s => s.getAll())).map(r => [r.id, r.key])), bad = [];
      for (const r of recs) try { await crypt.open(back.get(SONG + r.name), await crypt.seal(r.raw, 1)); out.set(r.raw, r.name); } catch { bad.push(SONG + r.name); }
      if (bad.length) await del(bad);
    } catch (e) { console.warn('song keys not stored', e); }
    return out;
  }
  const inSongs = l => (l || []).flatMap(s => [s.k, s.next?.k]).filter(Boolean);
  const swap = (s, m) => ({ ...s, ...(m.has(s.k) ? { k: m.get(s.k) } : {}), ...(m.has(s.next?.k) ? { next: { ...s.next, k: m.get(s.next.k) } } : {}) });
  const swapAll = (j, m) => m.size ? { ...j, songs: j.songs.map(s => swap(s, m)) } : j;
  const forDevice = inLine(names);
  // A song's key as this device keeps it; a playlist as this device keeps it (a copy, the given one stays readable).
  const hide = async k => (await forDevice([k])).get(k) || k;
  const hideList = async j => swapAll(j, await forDevice(inSongs(j?.songs)));
  const caches = () => { const out = []; for (const k of Object.keys(localStorage)) if (k.startsWith('pp.plCache.')) try { const j = JSON.parse(localStorage.getItem(k)); if (j?.songs) out.push([k, j]); } catch {} return out; };
  // Moves the readable song keys of older versions. pieces: all songs on this device; P: { idb, current }.
  async function moveSongs(pieces, P) {
    const held = p => [p.src?.k, p.pub?.k].filter(k => k && !isName(k)), m = await forDevice([...caches().flatMap(([, j]) => inSongs(j.songs)), ...pieces.flatMap(held)]);
    if (!m.size) return;
    for (const [k, j] of caches()) if (inSongs(j.songs).some(x => m.has(x))) localStorage.setItem(k, JSON.stringify(swapAll(j, m)));
    const put = p => { let hit = false; for (const x of ['src', 'pub']) if (m.has(p?.[x]?.k)) { p[x] = { ...p[x], k: m.get(p[x].k) }; hit = true; } return hit; };
    for (const p of pieces) if (held(p).length) await P.idb.change('pieces', p.id, put);
    put(P.current());   // opened meanwhile: saving it must not bring the readable key back
  }
  // Deletes song keys that nothing on this device names any more. only: just these names, right away (a playlist was removed);
  // otherwise all that weren't used in the last hour, in case another tab is about to note one down.
  async function tidySongs(pieces, only) {
    const used = new Set([...caches().flatMap(([, j]) => inSongs(j.songs)), ...pieces.flatMap(p => [p.src?.k, p.pub?.k])]), old = Date.now() - 3600e3;
    const goes = r => { const n = r.id.slice(SONG.length); return r.id.startsWith(SONG) && !used.has(n) && (only ? only.includes(n) : !(r.at > old)); };
    try { await run('readwrite', s => { const q = s.getAll(); q.onsuccess = () => { for (const r of q.result) if (goes(r)) { s.delete(r.id); known.delete(r.id.slice(SONG.length)); } }; }); } catch {}
  }
  // The preview version's copy of a stored key (src/preview.js).
  const copyIn = r => r.code ? set(r.code, r, true) : run('readwrite', s => s.put(r));
  return { get: inLine(get), set: inLine(set), forget: inLine(forget), tidy: inLine(tidy), copyIn: inLine(copyIn), song, isName, nameOf, hide, hideList, inSongs, moveSongs, tidySongs: inLine(tidySongs) };
})();
// Password managers (Chrome, Safari, Firefox, Bitwarden …) keep one entry per user name on a site. Password prompts
// are real forms with a user-name field, so several passwords on the same address (R2 keys, playlists) stay apart.
const pw = {
  // A <form> around kids: Enter or a submit button calls onSubmit, and the browser offers to save the password.
  form(kids, onSubmit) {
    const f = document.createElement('form'); f.noValidate = true; f.className = 'pwform';
    f.addEventListener('submit', e => { e.preventDefault(); onSubmit(); });
    f.append(...kids.filter(k => k != null && k !== false)); return f;
  },
  // User-name field the person doesn't see, for prompts whose name is fixed (a playlist's code).
  hiddenUser(name) {
    const i = document.createElement('input');
    Object.assign(i, { type: 'text', name: 'username', value: name, tabIndex: -1, autocomplete: 'username' });
    i.setAttribute('autocomplete', 'username'); i.setAttribute('aria-hidden', 'true'); i.style.display = 'none'; return i;
  },
  // Asks the browser to save (or update) this name + password, where it supports it (Chrome, Edge). Others save from the form.
  async store(id, password, name) {
    if (!id || !password || !window.PasswordCredential || !navigator.credentials?.store) return;
    try { await navigator.credentials.store(new PasswordCredential({ id, password, name: name || id })); } catch {}
  },
  canPick: () => !!(window.PasswordCredential && navigator.credentials?.get),
  // The browser's list of passwords saved for this site; the one the person picks, or null.
  async pick() {
    try { const c = await navigator.credentials.get({ password: true, mediation: 'required' }); return c && c.type === 'password' ? c : null; } catch { return null; }
  },
};
window.PPF = { mapJSON, fp, matches, edited, versePick, splitVerses, stamp, newer, copyName, diff, when, twoVersions, crypt, keys, pw };
})();
