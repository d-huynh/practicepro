(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const PDFJS = 'vendor/pdfjs/';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15l13-7.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>';
const ICON_LOOP = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
const SPEEDS = [50, 60, 70, 75, 80, 90, 100, 110, 120];
const SIZES = [1.15, 1.3, 1.5, 1.75, 2.05, 2.4];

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
const fmt = (ms, dec) => { ms = Math.max(0, ms || 0); const s = ms / 1000, m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (dec ? r.toFixed(1).padStart(4, '0') : String(Math.floor(r)).padStart(2, '0')); };
const fmtSize = b => b > 1e6 ? (b / 1e6).toLocaleString(PPI.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const stripExt = n => (n || '').replace(/\.[a-z0-9]{2,4}$/i, '');
const slug = s => (s || 'piece').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'piece';
const ls = { get(k, d) { try { const v = localStorage.getItem('pp.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('pp.' + k, JSON.stringify(v)); } catch {} } };

let toastTimer;
/* Dan 2026-12-21: while a staff or text box is picked in Edit › Systems, the message sits at the top or the bottom edge of
   the score pane (whichever is farther from the picked box), centred on the pane, out of the way of what is edited. */
let lastPick = null;   // { n, y (page fraction), t }: the staff or text box picked last in Edit › Systems
function toastPlace(t) {
  t.style.left = t.style.top = t.style.bottom = t.style.transform = '';
  if (!staffOn()) return;
  // The picked box; right after a pick closes it (stSel null) the one just let go.
  let cy = null; const sel = scoreEl.querySelector('.lyline.sel, .staff.sel');
  if (sel) { const r = sel.getBoundingClientRect(); cy = (r.top + r.bottom) / 2; }
  else if (lastPick && Date.now() - lastPick.t < 15000) { const r = scoreEl.querySelector(`.page[data-p="${lastPick.n}"]`)?.getBoundingClientRect(); if (r) cy = r.top + lastPick.y * r.height; }
  if (cy == null) return;
  // The visible part of the pane: the score's box cut down by every scrolling or clipping parent.
  const pr = scoreEl.getBoundingClientRect(); let top = Math.max(pr.top, 0), bot = Math.min(pr.bottom, innerHeight);
  for (let e = scoreEl.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if (o === 'visible') continue; const r = e.getBoundingClientRect(); top = Math.max(top, r.top); bot = Math.min(bot, r.bottom); }
  if (bot - top < 200 || cy < top || cy > bot) return;
  const up = cy > (top + bot) / 2;
  t.style.left = (pr.left + pr.width / 2) + 'px'; t.style.transform = 'translateX(-50%)';
  if (up) { t.style.top = (top + 8) + 'px'; t.style.bottom = 'auto'; } else { t.style.bottom = (innerHeight - bot + 8) + 'px'; t.style.top = 'auto'; }
}
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; toastPlace(t); t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
// Messages stay above the player bar whatever its height: skin, timing row, hint, orientation, or hidden (UI-3).
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', $('#dock').offsetHeight + 'px')).observe($('#dock'));

/* ---------- Storage: IndexedDB, with an in-memory fallback ---------- */
const idb = (() => {
  let dbp, mem = null;
  function open() {
    if (!dbp) dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('practicepro', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('pieces', { keyPath: 'id' }); d.createObjectStore('media', { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    }).catch(() => { mem = { pieces: new Map(), media: new Map() }; $('#storeNote').textContent = tx('This browser is blocking storage, so pieces will be lost when you close the page. Use Share to keep a copy.'); return null; });
    return dbp;
  }
  async function run(store, mode, fn) {
    const d = await open();
    if (!d) return fn(null, mem[store]);
    return new Promise((res, rej) => { const t = d.transaction(store, mode); const r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  }
  return {
    get: (s, k) => run(s, 'readonly', (st, m) => m ? m.get(k) : st.get(k)),
    put: (s, v) => run(s, 'readwrite', (st, m) => m ? void m.set(v.id, v) : st.put(v)),
    del: (s, k) => run(s, 'readwrite', (st, m) => m ? void m.delete(k) : st.delete(k)),
    all: s => run(s, 'readonly', (st, m) => m ? [...m.values()] : st.getAll()),
    keys: s => run(s, 'readonly', (st, m) => m ? [...m.keys()] : st.getAllKeys()),
  };
})();

async function sha256(buf) {
  try { const d = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch { return 'x' + uid(); }
}
async function addMedia(fileOrBlob, name, type) {
  const buf = await fileOrBlob.arrayBuffer();
  const id = await sha256(buf);
  name = name || fileOrBlob.name || 'file'; type = type || fileOrBlob.type || guessType(name);
  // Some phone file pickers give a file no extension and no or a wrong type; the first bytes tell what it is.
  const sn = sniffType(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)));
  if (sn && (sn === 'application/pdf' || !/^(audio|image)\//.test(type) || type.split('/')[0] !== sn.split('/')[0])) type = sn;
  const existing = await idb.get('media', id);
  if (!existing) await idb.put('media', { id, name, type, size: buf.byteLength, added: Date.now(), blob: new Blob([buf], { type }) });
  askPersist();
  return { id, name, type, size: buf.byteLength };
}
// File type from the first bytes: PDF, common images, MP3/M4A/WAV/OGG/FLAC. null when unknown.
function sniffType(b) {
  const at = (o, str) => [...str].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (at(0, '%PDF')) return 'application/pdf';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (at(0, 'GIF8')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'audio/wav';
  if (at(4, 'ftyp') && /^(hei|hev|mif|avi)/.test(String.fromCharCode(...b.slice(8, 11)))) return 'image/heic';
  if (at(4, 'ftyp')) return 'audio/mp4';
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (at(0, 'OggS')) return 'audio/ogg';
  if (at(0, 'fLaC')) return 'audio/flac';
  return null;
}
async function sniffFile(f) { try { return sniffType(new Uint8Array(await f.slice(0, 16).arrayBuffer())); } catch { return null; } }
function guessType(n) { n = (n || '').toLowerCase(); return n.endsWith('.mp3') ? 'audio/mpeg' : n.endsWith('.m4a') ? 'audio/mp4' : n.endsWith('.wav') ? 'audio/wav' : n.endsWith('.pdf') ? 'application/pdf' : n.endsWith('.png') ? 'image/png' : /\.jpe?g$/.test(n) ? 'image/jpeg' : n.endsWith('.txt') ? 'text/plain' : 'application/octet-stream'; }
// Pieces deleted in this tab: a save still on its way must not write them back.
const dead = new WeakSet();
let persistAsked = false;
function askPersist() { if (persistAsked) return; persistAsked = true; try { navigator.storage?.persist?.().catch(() => {}); } catch {} }
// "Updated" means the content changed (what map.json carries, minus a singer's own choices such as verses),
// not that the piece was opened, zoomed or scrolled: those only set `used`, which sorts the library.
const contentFp = p => { try { return PPF.fp(PPF.mapJSON(p)); } catch { return Math.random(); } };
const savePiece = (() => { let t; return (now) => { if (!piece || dead.has(piece)) return; try { copyTimes(); } catch (e) { console.warn(e); } piece.used = Date.now(); if (window.tpDirty) tpDirty(); clearTimeout(t); const p = piece; const go = () => dead.has(p) ? Promise.resolve() : idb.get('pieces', p.id).then(cur => { if (dead.has(p)) return; if (cur?.pub) p.pub = cur.pub; if (cur?.src && !p.src) p.src = cur.src; if (cur?.sync) p.sync = cur.sync; const sp = storedPiece(p); if (!cur || contentFp(sp) !== contentFp(cur)) p.updated = sp.updated = Date.now(); return idb.put('pieces', sp); }).catch(e => toast(tx('Could not save: {message}', { message: e.message }))); if (now) return go(); t = setTimeout(go, 250); }; })();

/* ---------- Saving files: Claude download prompt, Web Share, or a plain download ---------- */
let dlCap;
function downloadsCap() { if (dlCap === undefined) { try { dlCap = window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null); } catch { dlCap = Promise.resolve(null); } } return dlCap; }
async function saveFile(filename, blob) {
  const dl = await downloadsCap();
  if (dl) {
    try { await dl.save({ filename, data: blob }); toast(tx('Saved {filename}', { filename })); return true; }
    catch (e) {
      if (e?.code === 'declined') return false;
      if (e?.code === 'rejected_extension') { toast(tx('This preview can only save audio inside the whole-piece .zip.')); return false; }
      if (e?.code === 'rate_limited') { toast(tx('A save prompt is already open.')); return false; }
    }
  }
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e?.name === 'AbortError') return false; }
  }
  try { const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); return true; }
  catch { toast(tx('Saving files is not available here.')); return false; }
}

/* ---------- Joined audio: a track can play as a list of segments ---------- */
// track.segments = [{ from, to }]: ranges of the track's audio file in ms (no `to` = to the end of the file),
// played back to back as one timeline (its "repeat"). Timings live on the joined timeline. No list = the whole
// file once. Older pieces had one list for every track in piece.segments; migrateSegs() moves it onto each track.
function cleanSegments(list) {
  if (!Array.isArray(list)) return undefined;
  const out = list.filter(s => s && typeof s === 'object').slice(0, 100).map(s => {
    const from = Math.max(0, Math.round(+s.from || 0)), to = s.to == null || s.to === '' ? undefined : Math.round(+s.to);
    const o = to != null && isFinite(to) && to > from ? { from, to } : { from };
    if (typeof s.file === 'string' && s.file) o.file = s.file;
    return o;
  });
  return out.length ? out : undefined;
}
// The segments laid out on the timeline, for a file of fileMs (unknown: NaN). Touching segments are merged.
// A segment may name another file (src, appended audio) and its length (dur); otherwise it is the track's own file.
function segLayout(list, fileMs) {
  const end0 = isFinite(fileMs) && fileMs > 0 ? fileMs : Infinity, out = [];
  for (const s of list?.length ? list : [{ from: 0 }]) {
    const end = s.dur > 0 ? s.dur : end0;
    const from = Math.min(s.from || 0, end), to = Math.min(s.to ?? Infinity, end);
    if (!(to > from)) continue;
    const prev = out[out.length - 1];
    if (prev && prev.src === s.src && Math.abs(prev.to - from) < 1) { prev.to = to; continue; }
    out.push({ from, to, at: prev ? prev.at + prev.to - prev.from : 0, src: s.src });
  }
  if (!out.length) out.push({ from: 0, to: end0, at: 0 });
  return out;
}
const realSegs = l => !!(l?.length > 1 || l?.length === 1 && (l[0].from || l[0].to != null));
function migrateSegs(p) {
  if (!p || !('segments' in p)) return false;
  const l = cleanSegments(p.segments);
  if (realSegs(l)) for (const t of p.tracks || []) if (!t.segments) t.segments = l.map(x => ({ ...x }));
  delete p.segments; return true;
}
const joinedMs = (list, fileMs) => { if (!list?.length) return fileMs; const l = segLayout(list, fileMs), s = l[l.length - 1]; return s.at + s.to - s.from; };
// A track's audio as one list, in play order: each row is a range of the track's own file, or (file: id) of an
// appended file in t.more. Older pieces kept appended files apart (played whole after the own file's rows): a list
// with no `file` rows and t.more set still means that. The track editor writes the explicit list.
const hasFileRows = t => !!t?.segments?.some(s => s.file);
function trackList(t) {
  if (!t) return [];
  const own = t.segments?.length ? t.segments : [{ from: 0 }];
  if (!t.more?.length || hasFileRows(t)) return own;
  return [...own, ...t.more.map(m => ({ from: 0, file: m.id }))];
}
const rowFile = (t, s) => s.file ? (t.more || []).find(m => m.id === s.file) : t;
// The track's whole length (play order and appended files); undefined while a file's length is unknown.
function trackLen(t) {
  const l = trackList(t);
  if (l.some(s => !rowFile(t, s)?.durationMs)) return t?.more?.length || hasFileRows(t) ? undefined : joinedMs(t?.segments, t?.durationMs);
  return joinedMs(l.map(s => ({ ...s, src: s.file, dur: rowFile(t, s).durationMs })), NaN);
}
/* ---------- Per-track timings ----------
   Tracks can be different recordings of different lengths. By default every track shares the piece's timing
   (piece.anchors and piece.alt.anchors). A track with t.times = { lyrics: [...], sheet: [...] } has its own.
   While such a track is loaded, its timings sit in piece.anchors / piece.alt.anchors, so all the editing code works
   on them, and the shared ones wait in piece._shared (not enumerable). storedPiece() puts everything back in place
   for saving and export, so stored pieces always hold the shared timing in piece.anchors. */
const tKind = sc => sc && sc.kind !== 'lyrics' ? 'sheet' : 'lyrics';
const byT = (x, y) => x.t - y.t;
const cloneJ = o => JSON.parse(JSON.stringify(o));
function hideProp(o, k, v) { Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: false }); }
function liveSets(p) { const o = { [tKind(p.score)]: bareTimes(p.anchors) }; if (p.alt?.score) o[tKind(p.alt.score)] = bareTimes(p.alt.anchors); return o; }
function setLive(p, o) { p.anchors = [...(o?.[tKind(p.score)] || [])].sort(byT); if (p.alt?.score) p.alt.anchors = [...(o?.[tKind(p.alt.score)] || [])].sort(byT); }
const timingOwner = (p = piece) => p?._tOn || null;
// The timing sets not loaded right now: the shared one (while a track's own is loaded) and the other tracks' own.
function storedSets(p = piece) { const on = timingOwner(p), out = []; if (on && p._shared) out.push(p._shared); for (const t of p?.tracks || []) if (t.times && t.id !== on) out.push(t.times); return out; }
function clearStored(kind) { for (const s of storedSets()) delete s[kind]; }
function storedPiece(p) {
  const c = cloneJ(p), on = timingOwner(p); c.anchors = bareTimes(c.anchors); if (c.alt?.anchors) c.alt.anchors = bareTimes(c.alt.anchors); if (!on) return c;
  const t = c.tracks.find(x => x.id === on); if (t) t.times = cloneJ(liveSets(p));
  setLive(c, cloneJ(p._shared || {})); return c;
}
// A track's timing group: its own (t.times), another track's (t.timingOf), or the shared one (null).
function ownerOf(t, p = piece) { if (!t) return null; if (t.times) return t.id; const o = t.timingOf && p.tracks.find(x => x.id === t.timingOf && x.times); return o ? o.id : null; }
// The timing sets of a group, wherever they are now.
function setsOf(owner) { const on = timingOwner(); if (owner === on) return liveSets(piece); if (owner) return piece.tracks.find(x => x.id === owner)?.times || {}; return piece._shared || {}; }
const setsCount = o => (o?.lyrics?.length || 0) + (o?.sheet?.length || 0);
const groupTracks = owner => piece.tracks.filter(t => ownerOf(t) === owner);
// Before a track stops owning its timing, hand the timing to the next track of its group (if any).
function releaseOwner(t) {
  if (!t.times) return;
  const heirs = piece.tracks.filter(x => x !== t && x.timingOf === t.id); if (!heirs.length) { delete t.times; return; }
  const h0 = heirs[0], on = timingOwner();
  h0.times = on === t.id ? liveSets(piece) : t.times; delete h0.timingOf;
  for (const x of heirs.slice(1)) x.timingOf = h0.id;
  if (on === t.id) hideProp(piece, '_tOn', h0.id);
  delete t.times;
}
const timingKey = a => a.pid ? 'p' + a.pid : a.line + ':' + a.ch + ':' + (a.parts || '');
// Loads the timing a track uses (its own, or the shared one). Returns true when it changed.
function useTiming(id) {
  const t = piece.tracks.find(x => x.id === id), want = ownerOf(t), on = timingOwner();
  if (want === on) return false;
  const live = liveSets(piece);
  if (on) { const o = piece.tracks.find(x => x.id === on); if (o) o.times = live; } else hideProp(piece, '_shared', live);
  hideProp(piece, '_tOn', want);
  setLive(piece, want ? piece.tracks.find(x => x.id === want).times : piece._shared);
  syncPointTimes(); forgetTimes(); deriveLinked();
  timingReset();
  return true;
}
function timingReset() { rerec = null; stretchFrom = null; undoStack = []; takeActive = false; curIdx = -2; compIdx = -2; vCache = null; opCache = {}; syncUndoIco(); }
// Score-point timings keep a copy of the point's page and place: refresh them from the points (they may have moved).
function syncPointTimes() {
  const pts = viewsOf(piece).sv?.score.points; if (!pts) return;
  const byId = new Map(pts.map(q => [q.id, q]));
  for (const host of [piece, piece.alt]) {
    if (!host?.anchors) continue;
    host.anchors = host.anchors.filter(a => { if (!a.pid) return true; const q = byId.get(a.pid); if (!q) return false; a.page = q.page; a.pt = q.pt.slice(); return true; });
  }
}
// The tracks whose timing is the one loaded now (for one-verse rules).
const timingTracks = () => piece ? groupTracks(timingOwner()) : [];
// Stands in for the <audio> element. Two elements take turns so a jump inside the file is (almost) gapless:
// the idle one waits, already seeked, at the start of the next segment. If it can't start, the playing one seeks.
function makeSegAudio(el0) {
  const els = [el0, document.createElement('audio')], et = new EventTarget();
  els[1].preload = 'auto';
  let cur = 0, list = null, segs = segLayout(null, NaN), si = 0, timer = 0, unlocked = false, want = false, main = '', loop = null;
  const srcOf = s => s.src || main;
  const A = () => els[cur], B = () => els[1 - cur];
  const fileMs = () => { const d = A().duration; return isFinite(d) ? d * 1000 : NaN; };
  const joined = () => !!list && list.length > 0;
  // Jumps are handled here (not by the page's animation loop) so they also happen while the page is in the background.
  const active = () => joined() || !!loop;
  const fire = ty => et.dispatchEvent(new Event(ty));
  // Events caused by our own jumps are not passed on (a "seeking" would end a tap-along take).
  const mute = (el, ...tys) => { el._mute = el._mute || {}; for (const ty of tys) el._mute[ty] = Date.now() + 2000; };
  const muted = (el, ty) => { const m = el._mute?.[ty]; if (!m) return false; delete el._mute[ty]; return m > Date.now(); };
  const build = () => { segs = segLayout(list, fileMs()); si = Math.min(si, segs.length - 1); };
  const segAt = ms => { let i = 0; while (i < segs.length - 1 && ms >= segs[i + 1].at) i++; return i; };
  const timeMs = () => { const s = segs[si]; return s.at + Math.min(Math.max(A().currentTime * 1000 - s.from, 0), s.to - s.from); };
  // Where the playing segment ends (file ms) and where playback goes next: the loop start when the loop
  // ends in this segment (or already lies behind), else the next segment (i null = nothing follows).
  function target() {
    const s = segs[si], end = s.at + s.to - s.from;
    if (loop && loop.b <= end + 1) {
      const i = segAt(loop.a), t = segs[i];
      return { end: loop.b <= s.at ? -Infinity : s.from + loop.b - s.at, i, pos: t.from + Math.min(Math.max(loop.a - t.at, 0), t.to - t.from), loop: true };
    }
    return si < segs.length - 1 ? { end: s.to, i: si + 1, pos: segs[si + 1].from } : { end: s.to, i: null };
  }
  // Keep the idle element waiting where playback goes next.
  function prep() {
    const b = B(), tg = target(), nx = tg.i != null ? { ...segs[tg.i], from: tg.pos } : null;
    if (!active() || !nx || !A().src) return;
    const u = srcOf(nx);
    if (b.src !== u) { b.src = u; b.playbackRate = A().playbackRate; b.addEventListener('loadedmetadata', () => { if (B() === b) prep(); }, { once: true }); return; }
    if (b.readyState < 1) return;
    if (Math.abs(b.currentTime * 1000 - nx.from) > 30) { mute(b, 'seeking', 'seeked'); try { b.currentTime = nx.from / 1000; } catch {} }
  }
  function kick() {
    clearTimeout(timer);
    const a = A(); if (a.paused || !active()) return;
    const left = (target().end - a.currentTime * 1000) / (a.playbackRate || 1);
    // Hidden pages get few timer calls (timeupdate comes about every 250 ms), so jump a little early there.
    if (left <= (document.hidden ? 120 : 8)) { advance(); return; }
    timer = setTimeout(kick, Math.max(4, Math.min(left - 6, 200)));
  }
  // Puts the playing element at posMs of segment s, loading that segment's file first when it is another one.
  function jumpIn(a, s, posMs = s.from) {
    const u = srcOf(s);
    if (a.src !== u) {
      const r = a.playbackRate; mute(a, 'pause', 'loadedmetadata', 'durationchange', 'waiting');
      a.src = u;
      a.addEventListener('loadedmetadata', () => { a.playbackRate = r; mute(a, 'seeking', 'seeked'); try { a.currentTime = posMs / 1000; } catch {} if (want) a.play().catch(() => {}); prep(); kick(); fire('timeupdate'); }, { once: true });
      return;
    }
    mute(a, 'seeking', 'seeked'); try { a.currentTime = posMs / 1000; } catch {} if (a.paused && want) a.play().catch(() => {}); kick();
  }
  function advance() {
    clearTimeout(timer);
    const a = A(), s = segs[si], tg = target();
    if (tg.i == null) {
      if (s.to >= fileMs() - 60 && !a.ended) return;   // ends with the file: the element's own "ended" follows
      want = false; mute(a, 'pause'); a.pause(); fire('timeupdate'); fire('pause'); fire('ended'); return;
    }
    si = tg.i; const nx = { ...segs[si], from: tg.pos }, b = B();
    if (unlocked && b.src && b.src === srcOf(nx) && b.readyState >= 3 && Math.abs(b.currentTime * 1000 - nx.from) < 80) {
      b.playbackRate = a.playbackRate; b.muted = false; mute(b, 'play', 'playing'); cur = 1 - cur;
      b.play().then(() => {}, () => { if (A() === b && want) { cur = 1 - cur; jumpIn(a, nx); } });
      a.pause(); setTimeout(prep, 50); kick();
    } else jumpIn(a, nx);
  }
  function onEv(el, ty) {
    const m = muted(el, ty); if (el !== A() || m) return;
    if (ty === 'loadedmetadata' || ty === 'durationchange') build();
    const more = si < segs.length - 1 || !!loop;
    if (ty === 'pause' && el.ended && more) return;
    if (ty === 'ended' && more) { advance(); return; }
    if (ty === 'pause') want = false; else if (ty === 'play') want = true;
    if (ty === 'play' || ty === 'playing' || ty === 'timeupdate' || ty === 'seeked') kick();
    if (ty === 'play' || ty === 'seeked' || ty === 'canplay') prep();
    if (ty === 'pause') clearTimeout(timer);
    fire(ty);
  }
  for (const el of els) for (const ty of ['play', 'playing', 'pause', 'ended', 'seeking', 'seeked', 'timeupdate', 'durationchange', 'loadedmetadata', 'error', 'canplay', 'waiting', 'ratechange']) el.addEventListener(ty, () => onEv(el, ty));
  const both = (k, v) => { for (const el of els) try { el[k] = v; } catch {} };
  // The idle element may only start later without a tap once it has played (muted) during one.
  function unlock() {
    if (unlocked || !A().src) return;
    unlocked = true; const b = B(); if (!b.src) prep(); b.muted = true;
    b.play().then(() => { if (B() === b) { b.pause(); prep(); } b.muted = false; }, () => { b.muted = false; unlocked = false; });
  }
  return {
    addEventListener: (ty, f, o) => et.addEventListener(ty, f, o), removeEventListener: (ty, f, o) => et.removeEventListener(ty, f, o),
    get src() { return A().src; },
    set src(u) { clearTimeout(timer); for (const el of els) el.pause(); B().removeAttribute('src'); B().load(); A().src = u; main = A().src; si = 0; build(); },
    removeAttribute(k) { if (k !== 'src') return; clearTimeout(timer); for (const el of els) { el.pause(); el.removeAttribute('src'); } si = 0; },
    load() { A().load(); },
    get error() { return A().error; },
    get paused() { return A().paused; },
    get ended() { return A().ended || (si === segs.length - 1 && A().paused && A().currentTime * 1000 >= segs[si].to - 30); },
    get duration() { const d = fileMs(); return isFinite(d) ? joinedMs(list, d) / 1000 : A().duration; },
    get fileDuration() { return A().duration; },
    get currentTime() { return joined() ? timeMs() / 1000 : A().currentTime; },
    set currentTime(sec) {
      if (!joined()) { A().currentTime = sec; prep(); kick(); return; }
      const ms = Math.max(0, sec * 1000), i = segAt(ms), s = segs[i], pos = s.from + Math.min(ms - s.at, s.to - s.from);
      si = i; if (A().src !== srcOf(s)) { jumpIn(A(), s, pos); return; }
      A().currentTime = pos / 1000; prep(); kick();
    },
    play() {
      if (joined()) {
        if (this.ended && !A().ended) this.currentTime = 0;
      }
      if (active()) unlock();
      want = true; return A().play();
    },
    pause() { want = false; clearTimeout(timer); A().pause(); },
    set playbackRate(r) { both('playbackRate', r); }, get playbackRate() { return A().playbackRate; },
    set defaultPlaybackRate(r) { both('defaultPlaybackRate', r); },
    set preservesPitch(v) { both('preservesPitch', v); }, set webkitPreservesPitch(v) { both('webkitPreservesPitch', v); },
    // A new play order: the timeline is rebuilt and playback stays where it is in the file when it can.
    setSegments(l) {
      const fpos = A().currentTime * 1000;
      list = l?.length ? l : null; build();
      if (!list) { B().removeAttribute('src'); fire('durationchange'); return; }
      let i = segs.findIndex(s => srcOf(s) === A().src && fpos >= s.from && fpos < s.to); if (i < 0) { i = 0; if (A().src) { si = 0; jumpIn(A(), segs[0]); } }
      si = i; prep(); kick(); fire('durationchange');
    },
    // Loop from a to b (timeline ms); null turns it off. Call from a tap so the second element can be unlocked.
    setLoop(a, b) {
      loop = a != null && b != null && b > a ? { a, b } : null;
      clearTimeout(timer); if (!loop && !joined()) return;
      unlock(); prep(); kick();
    },
    // Where the file is now (for setting segment ends from what you hear).
    get fileTime() { return A().currentTime; },
  };
}

/* ---------- App state ---------- */
const audio = makeSegAudio($('#audio'));
// What the loaded track plays: the play order of its own file, then each appended file whole.
let extraURLs = new Map();
function trackSegs() {
  const t = piece?.tracks.find(x => x.id === activeTrack);
  if (!t?.more?.length && !hasFileRows(t)) return t?.segments;
  return trackList(t).filter(s => !s.file || extraURLs.has(s.file)).map(({ from, to, file }) => {
    const o = { from, dur: rowFile(t, { file })?.durationMs }; if (to != null) o.to = to; if (file) o.src = extraURLs.get(file); return o;
  });
}
const applySegs = () => audio.setSegments(viewSrc ? null : trackSegs());   // view only: one silent file as long as the track
async function prepExtras(t) {
  for (const u of extraURLs.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  extraURLs = new Map();
  for (const m of t?.more || []) { const b = (await idb.get('media', m.id))?.blob || await sealedBlob(m.id), u = b ? URL.createObjectURL(b) : remoteUrl(m.id); if (u) extraURLs.set(m.id, new URL(u, location.href).href); }
}
const extraIds = p => (p?.tracks || []).flatMap(t => (t.more || []).map(m => m.id));
const main = $('#scoreMain');
let scoreEl = $('#score');   // renderCompEditor points it at the second pane for a moment
let piece = null, mode = 'practice', curIdx = -2, model = null, segEls = [];
let viewSrc = false;   // the loaded "audio" is View only's silent stand-in
let audioURL = null, activeTrack = null, imgURLs = [], raf = 0, seeking = false;
let rerec = null; // Re-recording: { seg: line to record next, last: time just recorded, hist: steps for Undo, depth }
let stretchFrom = null, undoStack = [], takeActive = false, takeDepth = 0, loopA = null, loopB = null, lastUserScroll = 0;
let offsetMs = ls.get('offset', 150), speed = 100, lyricRem = ls.get('lyricRem', SIZES[ls.get('lyricSize', 2)] || 1.5), zoom = 1, missing = [];
let pdfDoc = null, renderToken = 0;
const compMain = $('#compMain'), compEl = $('#comp');
let compModel = null, compSegEls = [], compPdf = null, compToken = 0, compIdx = -2, compCs = -1, compURLs = [], compMarker = null, compUserScroll = 0, altMd = null;

/* ---------- Lyrics model ---------- */
/* ---------- Voice-specific timings ----------
   One audio file can serve every voice part: a timing (anchor) may carry parts, e.g. "TB", and then only the
   tenors and basses follow it. A lyric line takes its part from "TB: text" at its start or from a "[T+B]" … "[All]"
   label above it; its timings inherit that unless they have their own tag. No tag = everyone. */
const PART_TOK = { s: 'S', sop: 'S', soprano: 'S', sopranos: 'S', a: 'A', alt: 'A', alto: 'A', altos: 'A', t: 'T', ten: 'T', tenor: 'T', tenors: 'T', b: 'B', bass: 'B', basses: 'B',
  men: 'TB', man: 'TB', gents: 'TB', male: 'TB', women: 'SA', woman: 'SA', ladies: 'SA', female: 'SA', all: '', tutti: '', everyone: '' };
// The same names in the other languages, in brackets only ("TB: words" without brackets keeps to the English names).
const PART_TOK_MORE = { sopran: 'S', soprane: 'S', altistinnen: 'A', 'tenöre': 'T', 'bässe': 'B', 'männer': 'TB', frauen: 'SA', alle: '',
  'сопрано': 'S', 'альт': 'A', 'альти': 'A', 'тенор': 'T', 'тенори': 'T', 'бас': 'B', 'баси': 'B', 'чоловіки': 'TB', 'жінки': 'SA', 'усі': '', 'всі': '' };
const normParts = x => 'SATB'.split('').filter(c => x.includes(c)).join('');
// "TB", "T+B", "Men", "Sopranos & Altos", "Bässe", "S1", "Tenor 2", "All" -> {p: "TB" / "SA" / "", label}; anything else -> null.
// "S1" is read as soprano; label keeps the "1" for the chip.
function voiceInfo(str, plain) {
  const raw = String(str || '').trim().toLowerCase(); if (!raw || raw.length > 40) return null;
  const m = raw.match(/^(?:[satb][12]?){1,4}$/) && raw.match(/[satb][12]?/g);
  const toks = m || raw.replace(/(\p{L})\s+([12])(?!\d)/gu, '$1$2').split(/\s*[+&\/,]\s*|\s+/).filter(t => t && !/^(?:and|und|та|і|й)$/.test(t));
  if (!toks.length) return null;
  let out = '', div = false; const lab = [];
  for (const t of toks) {
    const d = t.match(/^(.+?)([12])$/), w = d ? d[1] : t, v = PART_TOK[w] ?? (plain ? undefined : PART_TOK_MORE[w]);
    if (v == null || (d && (plain || v.length !== 1))) return null;
    out += v; if (d) { div = true; lab.push(v + d[2]); } else lab.push(...v);
  }
  return { p: normParts(out), label: div ? lab.join('+') : '' };
}
const partsOf = str => voiceInfo(str)?.p ?? null;
// Older "TB: text" at the start of a line still works (English names).
const PART_PREFIX = /^(\s*)([A-Za-z][A-Za-z +&\/,]{0,38}?)\s*:\s+(?=\S)/;
const partsLabel = p => !p || p === 'SATB' ? 'All' : p.split('').join('+');
// Parts of a timing: its own tag, else its lyric line's.
const anchorParts = (a, md) => a.parts || (a.line != null && md?.timeParts ? md.timeParts[a.line] || '' : '');
const overlaps = (x, p) => [...p].some(c => x.includes(c));
const forPart = (a, p, md) => { if (!a) return false; if (!p) return true; const x = anchorParts(a, md); if (x && !overlaps(x, p)) return false; return !!a.parts || !ownTimeFor(a, p); };
// A line can hold a shared time and separate times for some parts. A part with its own time there ignores the shared one.
let ownKey = null, ownMap = new Map();
function ownTimeFor(a, p) {
  if (a.line == null || !piece) return false;
  const an = piece.anchors;
  if (ownKey !== an || ownMap.n !== an.length) { ownMap = new Map(); ownMap.n = an.length; ownKey = an; for (const x of an) if (x.parts && x.line != null) { const k = x.line + ':' + x.ch; ownMap.set(k, (ownMap.get(k) || '') + x.parts); } }
  const own = ownMap.get(a.line + ':' + a.ch); return !!own && overlaps(own, p);
}
let recOn = false, recFor = '';   // Edit: the record button is on (Next and its row show); recFor keeps the “For” choice while it is off
let editFor = '';   // Edit mode: which part new timings are for ('' = all)
const playingParts = () => videoOnly() ? nameParts(curVideo()?.name) : trackParts(piece.tracks.find(x => x.id === activeTrack));
function practicePart() {
  if (!piece) return '';
  const codes = playingParts();
  const bases = [...new Set(codes.map(c => c[0]).filter(c => 'SATB'.includes(c)))];
  const my = ls.get('myPart', '');
  if (bases.length === 1) return bases[0];
  if (bases.length > 1) return bases.includes(my) ? my : '';   // a track for several parts: follow mine when it is one of them
  return my && 'SATB'.includes(my) ? my : '';
}
const curPart = () => pracLook() ? practicePart() : editFor;
// The full mix is playing (Tutti, or a track marked S, A, T and B). Dan 2026-12-22: the words then light up for every
// part, also when the singer has a voice set; the marker on the score stays with the singer's own staff and points.
function fullMix() { const c = piece ? playingParts() : []; return c.includes('F') || [...'SATB'].every(v => c.some(x => x[0] === v)); }
const textPart = () => pracLook() && fullMix() ? '' : curPart();
const partIn = md => md ? textPart() : curPart();   // md = the text's model, null = the score
// Dim lyric lines meant for other parts.
function applyPartDim(root = scoreEl) {
  const tp = textPart(), sp = curPart();
  root.querySelectorAll('[data-parts]').forEach(el => { const p = el.matches('.dot') ? sp : tp; el.classList.toggle('other', !!p && !!el.dataset.parts && !overlaps(el.dataset.parts, p)); });
}
// All / S / A / T / B toggles; any combination, none = All.
// With presets: quick picks S+A and T+B.
function partsToggles(cur, onChange, label, presets) {
  const box = h('div', { class: 'segctl parts', role: 'group', 'aria-label': label || tx('Voice parts') });
  const quick = presets ? h('div', { class: 'segctl parts quick', role: 'group', 'aria-label': tx('Quick picks') }) : null;
  const paint = () => {
    box.textContent = '';
    if (quick) { quick.textContent = ''; for (const [nm, v] of [['S+A', 'SA'], ['T+B', 'TB']]) quick.append(h('button', { type: 'button', 'aria-pressed': cur === v ? 'true' : 'false', 'aria-selected': cur === v ? 'true' : 'false', onclick: () => { cur = v; onChange(cur); paint(); } }, nm)); }
    box.append(h('button', { type: 'button', 'aria-pressed': !cur ? 'true' : 'false', 'aria-selected': !cur ? 'true' : 'false', onclick: () => { cur = ''; onChange(cur); paint(); } }, tx('All')));
    for (const c of 'SATB') { const on = cur.includes(c); box.append(h('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-selected': on ? 'true' : 'false', 'aria-label': partNameT(c), onclick: () => { cur = normParts(on ? cur.replace(c, '') : cur + c); if (cur === 'SATB') cur = ''; onChange(cur); paint(); } }, c)); }
  };
  paint(); return quick ? h('div', { class: 'partpick' }, box, quick) : box;
}
function setEditFor(p) {
  // A running re-record was heading for a line of the old choice: Next picks the next line of the new one.
  if (rerec && p !== editFor) { editFor = p; if (rerec.auto) rerec = null; else Object.assign(rerec, { seg: nextSegFor(rerec.seg - 1), hist: [], depth: undoStack.length }); }
  editFor = p; applyPartDim(); if (splitOn()) applyPartDim(compEl); renderDots(); curIdx = -2; tick(); highlight(true); refreshGutter(); closeTimePop(); renderForBtn(); }
/* ---------- Edit: which track is being timed ---------- */
// "Bass: own timing, 24 times" / "shared with Alto, Tenor" / "no timing yet".
function timingState(t, short) {
  const o = ownerOf(t), n = setsCount(setsOf(o)), mates = groupTracks(o).filter(x => x !== t).map(trackLabel);
  const what = !n ? tx('no timing yet') : mates.length ? tx('timing shared with {join}', { join: mates.join(', ') }) : tx('own timing');
  return short ? what : `${trackLabel(t)}: ${what}` + (n ? ' (' + txn('{n} times', n) + ')' : '') + '.';
}
// The track/timing row sits at the top of the text editor and scrolls away with it (Dan: it took too much room
// under the player). Editing a PDF it is not shown: Info › Tracks has the same choices.
const trackRowEl = $('#trackRow');
function renderTrackRow() {
  const r = trackRowEl; if (!r) return;
  const t = piece?.tracks.find(x => x.id === activeTrack);
  r.hidden = !t || !lyricEditable() || !scoreEl.contains(r) || piece.tracks.length < 2 || videoOnly();
  if (r.hidden) return;
  const n = setsCount(setsOf(ownerOf(t))), others = piece.tracks.some(x => x !== t && ownerOf(x) !== ownerOf(t) && setsCount(setsOf(ownerOf(x))));
  r.replaceChildren(...[
    h('button', { class: 'btn trk', type: 'button', onclick: trackTimingSheet, 'aria-label': tx('Track to time: {trackLabel}. Change', { trackLabel: trackLabel(t) }) }, '♪ ' + trackLabel(t) + ' ▾'),
    h('span', { class: 'small muted trk-st' }, timingState(t, true)),
    !n && others ? h('button', { class: 'btn', type: 'button', onclick: trackTimingSheet }, tx('Use or copy…')) : null].filter(Boolean));
}
// Pick the track to time, and give it a timing: another track's (linked), a copy, or its own from scratch.
function trackTimingSheet() {
  const t = piece.tracks.find(x => x.id === activeTrack); if (!t) return;
  const after = msg => { vCache = null; opCache = {}; curIdx = -2; compIdx = -2; savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow(); closeSheet(); if (msg) toast(msg, 4500); };
  const list = h('div', { class: 'alist' });
  for (const x of byVoice(piece.tracks.filter(x => !missing.includes(x.id))))
    list.append(h('button', { class: 'opt' + (x === t ? ' sel' : ''), style: 'text-align:left;background:var(--surface);width:100%', onclick: async () => { closeSheet(); if (x !== t) { piece.userTrack = x.id; savePiece(); await loadTrack(x.id); } } },
      h('span', { class: 'check', 'aria-hidden': 'true' }), h('div', null, h('b', { text: trackLabel(x) }), h('span', { class: 'muted' }, timingState(x, true) + (x.durationMs ? ' · ' + fmt(x.durationMs) : '')))));
  const me = ownerOf(t), srcs = [];   // one entry per other timing group that has times
  for (const x of byVoice(piece.tracks)) { const o = ownerOf(x); if (x === t || !setsCount(setsOf(o)) || srcs.some(s => s.o === o)) continue; srcs.push({ o, x, label: byVoice(groupTracks(o)).map(trackLabel).join(', ') }); }
  const useSrcs = srcs.filter(s => s.o !== me);
  const pick = (cb, verb, l) => {
    const sel = h('select', { class: 'tm-sel', 'aria-label': tx('{verb} the timing of', { verb }) }, l.map((s, i) => h('option', { value: i }, s.label)));
    return h('div', { class: 'tm-row' }, sel, h('button', { class: 'btn', type: 'button', onclick: () => cb(l[+sel.value]) }, verb));
  };
  const use = s => {
    if (s.o === me) return after();
    parkLive(); releaseOwner(t);
    if (s.o) t.timingOf = s.o; else delete t.timingOf;
    useTiming(t.id); timingReset(); after(tx('{trackLabel} now uses the timing of {label}. Edits change it for all of them.', { trackLabel: trackLabel(t), label: s.label }));
  };
  const copy = s => {
    const src = cloneJ(setsOf(s.o));
    makeOwn(t); pushUndoAll(); setLive(piece, src); syncPointTimes(); after(tx('Copied the timing of {label}. Retime it here; the others stay as they are. Undo brings back the times before.', { label: s.label }));
  };
  const fresh = () => { makeOwn(t); pushUndoAll(); setLive(piece, {}); after(tx('{trackLabel} has its own timing now, empty. Tap ●, then play and Next to sync it.', { trackLabel: trackLabel(t) })); };
  const mates = groupTracks(me).filter(x => x !== t);
  openSheet(tx('Track timing'), list,
    useSrcs.length ? h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Use the timing of')), pick(use, tx('Use'), useSrcs), h('span', { class: 'muted small' }, tx('{trackLabel} follows that timing; edits change it for all of them.', { trackLabel: trackLabel(t) }) + (me === t.id && !mates.length && setsCount(setsOf(me)) ? ' ' + tx('Its own times are dropped.') : ''))) : null,
    srcs.length ? h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Copy the timing of')), pick(copy, tx('Copy'), srcs), h('span', { class: 'muted small' }, tx('{trackLabel} gets its own copy to retime, for a recording with another length or tempo. Tap a time › Stretch from here to fit it quickly.', { trackLabel: trackLabel(t) }))) : null,
    mates.length || setsCount(setsOf(me)) ? h('button', { class: 'btn', type: 'button', onclick: fresh }, mates.length ? tx('Start {trackLabel}’s own timing from scratch', { trackLabel: trackLabel(t) }) : tx('Clear and start from scratch')) : null);
}
// Stores the loaded timing back in its group and loads the shared one.
function parkLive() {
  const on = timingOwner(); if (!on) return;
  const o = piece.tracks.find(x => x.id === on); if (o) o.times = liveSets(piece);
  hideProp(piece, '_tOn', null); setLive(piece, piece._shared);
}
// Gives a track a timing of its own, starting as a copy of the one it had; the rest of its group keeps theirs.
function makeOwn(t) {
  const o = ownerOf(t); if (o === t.id && !piece.tracks.some(x => x.timingOf === t.id)) return;
  parkLive(); const copy = cloneJ(setsOf(o));
  releaseOwner(t); delete t.timingOf; t.times = copy; useTiming(t.id); timingReset();
}
// The "Timings for" voice-part picker: a button next to Next (the big action button) that opens a popup of toggles.
function renderForBtn() {
  const b = $('#forBtn'); if (!b) return;
  const lbl = editFor ? partsLabel(editFor) : tx('All');
  b.textContent = tx('For: {parts}', { parts: lbl });
  const l = tx('Timings for: {parts}. Tap to change.', { parts: lbl });
  b.title = l; b.setAttribute('aria-label', l);
}
function forPartsSheet() {
  openSheet(tx('Timings for'), partsToggles(editFor, v => { setEditFor(v); }, null, true),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('All: record times for everyone. Pick one or more parts to record a separate time just for them, for example T+B when the tenors and basses come in later.')),
    h('button', { class: 'btn primary', onclick: closeSheet }, tx('Done')));
}
$('#forBtn').onclick = forPartsSheet;
// Tap the hint (ellipsised by default, at the bottom of the dock) to show it in full.
$('#hint').onclick = () => {
  const el = $('#hint'), on = !el.classList.contains('expanded');
  el.classList.toggle('expanded', on); el.setAttribute('aria-expanded', on ? 'true' : 'false');
};
// Change which parts one timing is for (from the timings list).
function tagSheet(r) {
  const lmd = isLyrics() ? model : r.la ? lyricModel(viewsOf(piece).lv.score) : null;
  const a = r.la || r.pa; let cur = anchorParts(a, lmd); if (cur === 'SATB') cur = '';
  openSheet(tx('Who follows this timing?'), partsToggles(cur, v => { cur = v; }, null, true),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('All: everyone. Pick one or more parts when only they sing here, for example T+B when the tenors and basses come in later.')),
    h('button', { class: 'btn primary', onclick: () => {
      for (const x of [r.la, r.pa]) if (x) { const inh = x.line != null && lmd ? lmd.timeParts[x.line] || '' : ''; if (cur && cur !== inh) x.parts = cur; else if (!cur && inh) x.parts = 'SATB'; else delete x.parts; }
      closeSheet(); savePiece(); renderDots(); renderTPanel(); curIdx = -2; tick(); highlight(true);
    } }, tx('Done')));
}
function partChip(p, label) { return h('span', { class: 'pchip', 'data-p': p || 'all', contenteditable: 'false' }, label || tx(partsLabel(p))); }

// A text line ending in "|" goes on in the next text line: a soft break written as two lines, so the second part
// can have its own voice part tag, time and score point. Practice shows them as one line. Returns where the words end.
// The hidden end-of-piece line's timings sit on this line number (see lyricModel).
const END_LINE = -1;
const isFin = (md, k) => !!md?.segs[k]?.fin;
const joinEnd = line => { const m = String(line || '').match(/\s*\|\s*$/); return m && /\S/.test(line.slice(0, m.index)) ? m.index : null; };
function lyricModel(sc) {
  const lines = (sc.text || '').replace(/\r\n?/g, '\n').split('\n');
  const br = new Map();
  for (const [l, c] of (sc.breaks || [])) { const line = lines[l]; if (line == null) continue; if (c > 0 && c < line.length && /\s/.test(line[c - 1]) && /\S/.test(line[c])) { if (!br.has(l)) br.set(l, new Set()); br.get(l).add(c); } }
  const segs = [], byKey = new Map(), lineSegs = [], labels = [];
  const realCount = lines.length, order = [], virt = new Set(), srcOf = new Map();
  const partLbl = [], lineParts = [], prefixEnd = [], underLbl = [];
  const secTracks = [], marks = [], lblMarks = [], secVoice = [], secSet = [], tagAt = [], voiceLbl = [], setOnly = [];
  lines.forEach((line, li) => { const lk = lineKind(line); if (!lk) return;
    if (lk.type === 'marks') { marks[li] = true; setOnly[li] = lk.setOnly; return; }
    if (lk.trail) lblMarks[li] = lk.trail;
    if (lk.type === 'voice') { partLbl[li] = lk.voice.p; voiceLbl[li] = lk.voice.label; return; }
    if (lk.voice) { secVoice[li] = lk.voice.p; voiceLbl[li] = lk.voice.label; }
    // "[Starting pitches | Bass, Tenor]": a section only for those tracks.
    const raw = lk.name, bar = raw.indexOf('|');
    if (bar < 0) { labels[li] = raw; return; }
    labels[li] = raw.slice(0, bar).trim() || tx('Section');
    const tl = trackNames(raw.slice(bar + 1)); if (tl.length) secTracks[li] = tl; });
  // Settings of a section, after its name or on lines of their own right below it: [=], [Last: 8s], [Short: Gl], [Tracks: Bass].
  { let cur = null; const take = str => { for (const x of str.matchAll(MARK_RE)) { const d = markOf(x[1]); if (SETTINGS.has(d?.k)) secSet[cur][d.k] ??= d; } };
    lines.forEach((line, li) => {
      if (labels[li]) { cur = li; secSet[li] = {}; take(lblMarks[li] || ''); } else if (marks[li]) { if (cur != null) take(line); } else if (partLbl[li] == null && /\S/.test(line)) cur = null;
    });
    secSet.forEach((st, li) => { if (st.short && !labels[li].includes('=')) labels[li] += ' = ' + st.short.val; if (st.tracks) secTracks[li] = st.tracks.list; }); }
  const noteOff = notesOff(lines);
  const joinPrev = [], ownTag = li => !!(prefixEnd[li] || tagAt[li]);
  const textLine = li => !labels[li] && partLbl[li] == null && !marks[li] && /\S/.test(lines[li] || '');
  for (let li = 1; li < lines.length; li++) if (joinEnd(lines[li - 1]) != null && textLine(li) && textLine(li - 1)) joinPrev[li] = true;
  { let blk = '', lblSet = false, blkLbl = ''; lines.forEach((line, li) => {
    if (labels[li] || !/\S/.test(line)) { blk = secVoice[li] || ''; lblSet = secVoice[li] != null; blkLbl = lblSet ? voiceLbl[li] : ''; return; }
    if (marks[li]) return;
    if (partLbl[li] != null) { blk = partLbl[li]; blkLbl = voiceLbl[li]; lblSet = true; return; }
    // "[TB] words" goes to the gutter (prefixEnd); "[#17] [TB] words" keeps its place in the text (tagAt).
    const lv = leadVoice(line); let pp = lv ? lv.p : null, end = lv?.first ? lv.end : 0;
    if (!lv) { const m = line.match(PART_PREFIX), o = m && voiceInfo(m[2], true); if (o) { pp = o.p; end = m[0].length; } }
    if (pp != null) { lineParts[li] = pp; voiceLbl[li] = lv?.label || ''; if (end) prefixEnd[li] = end; else tagAt[li] = lv; } else if (joinPrev[li]) { lineParts[li] = lineParts[li - 1]; voiceLbl[li] = voiceLbl[li - 1]; if (ownTag(li - 1) || underLbl[li - 1]) underLbl[li] = true; } else { lineParts[li] = blk; voiceLbl[li] = blkLbl; if (blk || lblSet) underLbl[li] = true; }
  }); }
  // A later section with the same name and the same number of lines (Verse 2, the second Chorus) takes the part tags
  // of the matching lines above, unless a line has its own tag or sits under a [T+B] … label.
  const inhPart = [];
  { const secs = []; let cur = null;
    lines.forEach((line, li) => { if (labels[li]) { cur = { stem: secStem(labels[li]), body: [] }; secs.push(cur); } else if (cur && partLbl[li] == null && !marks[li] && /\S/.test(line)) cur.body.push(li); });
    secs.forEach((me, i) => {
      const src = secs.slice(0, i).find(x => x.stem === me.stem && x.body.length === me.body.length && x.body.length); if (!src) return;
      me.body.forEach((li, j) => { const sl = src.body[j]; if (ownTag(li) || underLbl[li] || !lineParts[sl]) return; lineParts[li] = lineParts[sl]; voiceLbl[li] = voiceLbl[sl]; inhPart[li] = true; });
    }); }
  // Groups: "[+] words" goes with the line above it: one time, one step, lit together. withOf: such a line → the first line
  // of its group. The lines that a "|" joins to a line belong to the same row. Nothing above it in its section or verse
  // (blank lines end those): an ordinary line.
  const withOf = [];
  { let row = null; lines.forEach((line, li) => {
    if (labels[li] || !/\S/.test(line)) { row = null; return; }
    if (!textLine(li)) return;
    if (joinPrev[li]) { if (withOf[li - 1] != null) withOf[li] = withOf[li - 1]; return; }
    if (row != null && leadWith(line)) withOf[li] = row; else row = li;
  }); }
  // A label with no lines under it ("[Chorus]" again) repeats the earlier section of that name, shown in place.
  const expand = ls.get('expandRepeats', true) && labels.some(Boolean);
  const sects = []; let cs = null;
  lines.forEach((line, li) => { if (labels[li]) { cs = { name: labels[li], li, body: [] }; sects.push(cs); } else if (cs) cs.body.push(li); });
  const hasText = sc_ => sc_.body.some(l => /\S/.test(lines[l]) && !marks[l]);
  const sameOf = li => secSet[li]?.same || null;
  // A line with only a bar number is a line of the section's own (shown as a dash), so the section repeats nothing, unless
  // it says "[=]" (Dan 2026-12-22).
  const isBarRow = l => !!marks[l] && [...lines[l].matchAll(MARK_RE)].some(x => markOf(x[1])?.k === 'bar');
  const ownRows = me => !sameOf(me.li) && me.body.some(isBarRow);
  const srcFor = me => ownRows(me) ? null : repeatOf(me);
  const repeatOf = me => { const prev = sects.filter(x => x.li < me.li && hasText(x)), nm = secInfo(me.name);
    const sm = sameOf(me.li);
    if (sm?.from) {   // "[= Chorus 1]": that section by name, or the n-th one of that kind
      const f = sm.from.toLowerCase(), byName = prev.find(x => x.name.toLowerCase() === f || secInfo(x.name).disp.toLowerCase() === f);
      if (byName) return byName;
      const mm = sm.from.match(/^(.*?)\s*(\d+)$/); if (mm) { const st = secStem(mm[1] || me.name), same = prev.filter(x => secStem(x.name) === st); if (same[+mm[2] - 1]) return same[+mm[2] - 1]; }
    }
    return prev.find(x => x.name.toLowerCase() === me.name.toLowerCase()) || prev.find(x => secInfo(x.name).disp.toLowerCase() === nm.disp.toLowerCase()) || prev.find(x => secStem(x.name) === nm.stem); };
  const sameSec = new Map();   // label line → "[=]" mark: this repeat keeps the times of the section it copies
  for (const me of sects) { const sm = sameOf(me.li); if (sm) sameSec.set(me.li, sm.from || ''); }
  // A section with no words that repeats nothing ([Intro], [Interlude], [Outro]) gets one empty line, on its label line,
  // so it can be timed like any other line. Shown as a dash under the label.
  const emptySec = new Set(), copies = [];
  for (const me of sects) if (!me.body.some(l => /\S/.test(lines[l]) && partLbl[l] == null && !marks[l]) && !(!hasText(me) && srcFor(me))) emptySec.add(me.li);
  // Its first line, when that is a bar number or a key ("[Intro]" then "[#1]" or "[Key: G]"), goes on the dash row:
  // the dash's time is that line's.
  const ebar = new Map(), ebarOf = new Map();
  for (const me of sects) if (emptySec.has(me.li)) {
    const l0 = me.body.find(l => /\S/.test(lines[l]) && !setOnly[l]);
    if (l0 != null && marks[l0] && partLbl[l0] == null && [...lines[l0].matchAll(MARK_RE)].some(x => ['bar', 'key'].includes(markOf(x[1])?.k))) { ebar.set(me.li, l0); ebarOf.set(l0, me.li); }
  }
  const placed = new Set(), cpOf = new Map(), repOf = new Map(), repSec = new Map(), unused = new Set();
  lines.forEach((line, li) => {
    if (placed.has(li)) return;
    order.push(li);
    if (!expand || !labels[li]) return;
    const me = sects.find(x => x.li === li); if (!me || hasText(me)) return;
    const src = repeatOf(me);
    if (!src) return;
    // It was shown as a repeat before: its copied lines keep their numbers (unused), so times stored on later repeats stay put.
    if (ownRows(me)) { const b = src.body.filter(l => !marks[l]); while (b.length && !/\S/.test(lines[b[b.length - 1]])) b.pop(); b.forEach(() => { unused.add(lines.length); lines.push(''); }); return; }
    const cp = { li, src: src.li, same: !!sameOf(li), lines: [] }; copies.push(cp);
    // The repeat's own marks and notes ("[! Softer this time]") come before the copied words.
    for (const l of me.body) if (marks[l]) { order.push(l); placed.add(l); }
    let body = src.body.filter(l => !marks[l]); while (body.length && !/\S/.test(lines[body[body.length - 1]])) body.pop();
    repSec.set(li, { src: src.li, lines: [] });
    let psl = -1; const cpAt = new Map();
    for (const sl of body) { const vl = lines.length; cpAt.set(sl, vl); if (withOf[sl] != null) withOf[vl] = cpAt.get(withOf[sl]); if (joinPrev[sl] && psl === sl - 1) joinPrev[vl] = true; psl = sl; if (!cpOf.has(sl)) cpOf.set(sl, []); repOf.set(vl, { src: sl, rep: cpOf.get(sl).length, sec: li }); cpOf.get(sl).push(vl); repSec.get(li).lines.push(vl); cp.lines.push(vl); lines.push(lines[sl]); if (br.has(sl)) br.set(vl, br.get(sl)); if (partLbl[sl] != null) partLbl[vl] = partLbl[sl]; { const sv_ = secVoice[li] != null && !ownTag(sl); lineParts[vl] = sv_ ? secVoice[li] : lineParts[sl]; voiceLbl[vl] = voiceLbl[sv_ ? li : sl]; } if (prefixEnd[sl]) prefixEnd[vl] = prefixEnd[sl]; if (tagAt[sl]) tagAt[vl] = tagAt[sl]; virt.add(vl); srcOf.set(vl, sl); order.push(vl); }
  });
  order.forEach(li => {
    lineSegs[li] = [];
    const line = lines[li];
    if (emptySec.has(li) && !virt.has(li)) { const seg = { index: segs.length, line: li, ch: 0, end: 0, brk: false, empty: true, text: labels[li] }; segs.push(seg); byKey.set(li + ':0', seg.index); lineSegs[li].push(seg); return; }
    if (ebarOf.has(li)) { const k = byKey.get(ebarOf.get(li) + ':0'); if (k != null) byKey.set(li + ':0', k); return; }   // on the dash row
    // A line of marks only ("[m.17]", "[mf]", "[#B]") can take a time too: one seg, no point in order. Notes alone don't.
    if (marks[li] && !virt.has(li) && [...line.matchAll(MARK_RE)].some(x => { const d = markOf(x[1]); return d && d.k !== 'note' && !unseen(d.k); })) { const seg = { index: segs.length, line: li, ch: 0, end: 0, brk: false, empty: true, mark: true, text: line.trim() }; segs.push(seg); byKey.set(li + ':0', seg.index); lineSegs[li].push(seg); return; }
    if (labels[li] || partLbl[li] != null || marks[li]) return;
    const first = prefixEnd[li] || line.search(/\S/); if (first < 0) return;
    const lend = joinEnd(line) ?? line.length;
    const starts = [first, ...[...(br.get(li) || [])].filter(c => c > first && c < lend).sort((a, b) => a - b)];
    starts.forEach((s, k) => { const seg = { index: segs.length, line: li, ch: s, end: k + 1 < starts.length ? starts[k + 1] : lend, brk: k > 0 || !!joinPrev[li] }; const tg = k ? null : tagAt[li]; seg.text = stripMarks((tg ? line.slice(s, tg.i) + line.slice(tg.end, seg.end) : line.slice(seg.ch, seg.end)).trim()); segs.push(seg); byKey.set(li + ':' + s, seg.index); lineSegs[li].push(seg); });
  });
  // Each part of a "[+]" line goes with the same part of the group's first line (with: that seg's index); mates: the other
  // way round. timeParts: who follows a line's time, for a group the voices of all its lines together.
  const mates = new Map(), timeParts = lineParts.slice();
  { const rows = new Map(); let row = null;
    for (const li of order) { if (!lineSegs[li].length || labels[li] || marks[li]) continue; if (!joinPrev[li] || !row) rows.set(li, row = { head: withOf[li], lines: [], segs: [] }); row.lines.push(li); row.segs.push(...lineSegs[li]); }
    for (const r of rows.values()) {
      const hd = r.head != null && rows.get(r.head); if (!hd) continue;
      const n = hd.segs.length, m = r.segs.length;
      r.segs.forEach((sg, k) => { sg.with = hd.segs[Math.min(k, n - 1)].index; });
      hd.segs.forEach((sg, k) => { const own = r.segs.filter(x => x.with === sg.index); mates.set(sg.index, [...(mates.get(sg.index) || []), ...(own.length ? own : [r.segs[m - 1]]).map(x => x.index)]); });
      for (const li of hd.lines) for (const l of r.lines) { const a = timeParts[li] || '', b = lineParts[l] || '', u = a && b ? normParts(a + b) : ''; timeParts[li] = u === 'SATB' ? '' : u; }
    } }
  // The end of the piece: one more line after the last, so the end of the last line can be timed (Dan 2026-12-20).
  // Edit shows it as an "End" row; practice never shows it, and while its time is current no line is lit.
  const fin = segs.length;
  if (fin) { const seg = { index: fin, line: END_LINE, ch: 0, end: 0, brk: false, empty: true, fin: true, text: tx('End of the piece') }; segs.push(seg); byKey.set(END_LINE + ':0', fin); lineSegs[END_LINE] = [seg]; }
  // A repeated section's lines and the lines they copy form groups: a timing on either may show at any of them.
  const alts = new Map();
  for (const [vl, sl] of srcOf) (lineSegs[vl] || []).forEach(sg => { const k = byKey.get(sl + ':' + sg.ch); if (k == null) return; const g = alts.get(k) || [k]; g.push(sg.index); alts.set(k, g); alts.set(sg.index, g); });
  for (const g of new Set(alts.values())) g.sort((a, b) => a - b);
  return { lines, segs, byKey, lineSegs, labels, order, realCount, virt, srcOf, copies, alts, partLbl, lineParts, prefixEnd, inhPart, secTracks, emptySec, ebar, ebarOf, marks, lblMarks, secVoice, secSet, tagAt, voiceLbl, noteOff, repOf, repSec, sameSec, joinPrev, unused, fin, withOf, mates, timeParts };
}
// The seg that holds the time of seg k: its own, or for a "[+]" line the one of the line it goes with.
const timeSeg = (md, k) => md?.segs[k]?.with ?? k;
// The segs that light up with those in ks: whole groups. cur: lines the singer sings; oth: the group's other lines.
function groupLit(md, ks) {
  const p = pracLook() ? textPart() : '', cur = new Set(), oth = new Set();
  for (const k0 of ks) {
    const k = timeSeg(md, k0), g = [k, ...(md.mates.get(k) || [])];
    const mine = g.filter(x => { const lp = md.lineParts[md.segs[x].line]; return !p || !lp || overlaps(lp, p); });
    const own = mine.length ? mine : [k];
    g.forEach(x => (own.includes(x) ? cur : oth).add(x));
  }
  return { cur: [...cur], oth: [...oth].filter(x => !cur.has(x)) };
}
// Times on a "[+]" line (typed there, or from before the line got its tag) go to the first line of its group. Where that
// one has a time already, the line's own is taken out; lost collects those that differ.
function groupTimes(list, md, lost) {
  if (!md.mates.size) return list;
  const mv = [], out = [];
  for (const a of list) (a.line >= 0 && md.segs[segOf(a, md)]?.with != null ? mv : out).push(a);
  if (!mv.length) return list;
  for (const a of mv.sort(byT)) {
    if (a.via) continue;
    const hd = md.segs[md.segs[segOf(a, md)].with], same = out.filter(x => (x.parts || '') === (a.parts || '') && segOf(x, md) === hd.index);
    if (!same.length) { const { id, ...b } = a; out.push({ ...b, line: hd.line, ch: hd.ch }); } else if (lost && !same.some(x => x.t === a.t)) lost.push(a.t);
  }
  return out.sort(byT);
}
// The same for the open song, all tracks. A time that is taken out stays as an unlinked time.
function tidyGroups(md) {
  const { lv, sv } = viewsOf(piece); if (!lv || !md.mates.size) return false;
  const lost = [], was = viewAnchors(piece, lv), now = groupTimes(was, md, lost);
  for (const st of storedSets()) if (st.lyrics) st.lyrics = groupTimes(st.lyrics, md);
  if (now === was) return false;
  setViewAnchors(piece, lv, now);
  const has = new Set([...now, ...(sv ? viewAnchors(piece, sv) : [])].map(a => a.t));
  for (const t of lost) if (!has.has(t)) addLoose(t);
  if (typeof curIdx !== 'undefined') curIdx = -2;
  return true;
}
// Sections for some tracks only: does this track belong to the list? Names match the track's label, or one of its
// voice parts ("B", "Bass" and "Basses" all match a bass or Bass 1 track; "Tutti" the full mix). No track: show it.
function trackInList(list, t) {
  if (!list || !t) return true;
  const lab = trackName(t).toLowerCase(), codes = trackParts(t);
  return list.some(x => {
    if (x.toLowerCase() === lab) return true;
    const d = nameParts(x)[0]; if (!d) return false;
    return d.length === 2 ? codes.includes(d) || codes.includes(d[0]) : codes.some(c => c[0] === d);   // "B1": Bass 1 or a plain bass track
  });
}
// Practice view: the lines of sections that are not for the track playing now (labels included).
function offTrackLines(md) {
  const out = new Set(); if (!md?.secTracks?.some(Boolean) || !pracLook() || !piece) return out;
  const t = piece.tracks.find(x => x.id === activeTrack); if (!t) return out;
  let hide = false;
  for (const li of md.order) { if (md.labels[li]) hide = !trackInList(md.secTracks[li], t); if (hide) out.add(li); }
  return out;
}
// Which line each timing shows at, walking forward through the song: a timing on a section that repeats goes to
// the next copy after the line shown before it, so the view never jumps back up to the first chorus.
// With a verse picked (fwd), the verse's lines are shown first and repeated sections follow on from them.
function routeSegs(an, md, fwd) {
  let sig = an.length; for (const a of an) sig += a.t * 1e-6 + (a.line || 0);
  if (md._rt && md._rt.an === an && md._rt.sig === sig && md._rt.fwd === fwd) return md._rt.r;
  // Groups: a repeated section with its copies, and a timed verse with the untimed verses sung to the same music.
  const groups = new Map(md.alts || []);
  const join = (x, y) => { const g = [...new Set([...(groups.get(x) || [x]), ...(groups.get(y) || [y])])].sort((p_, q) => p_ - q); g.forEach(k => groups.set(k, g)); };
  for (const bl of verseInfo(md, an).blocks) {
    if (!bl.timed || !bl.alts.length) continue;
    for (const alt of bl.alts) bl.lines.forEach((li, j) => {
      const al = alt.lines[j]; if (al == null) return;
      const bs = md.lineSegs[li], as = md.lineSegs[al];
      bs.forEach((sg, k) => { if (as[k]) join(sg.index, as[k].index); });
    });
  }
  const r = []; let prev = -1;
  for (const a of an) { let k = segOf(a, md); const f = fwd?.get(k); if (f != null) k = f; else if (!md.virt.has(a.line)) { const g = groups.get(k); if (g) k = g.find(x => x > prev) ?? g[0]; } r.push(k); if (k >= 0) prev = k; }
  md._rt = { an, sig, fwd, r }; return r;
}
// "[Verse 1]", "[Chorus]" on a line of their own name the section below (not timed). "[1:02]" is a time, not a label.
// What a line of nothing but brackets is, in any order:
//   {type: 'label', name, trail, voice}  a section ("[#17] [Verse 1] [T+B]"); trail = its marks, voice = who sings it
//   {type: 'voice', voice, trail}        a voice label for the lines below ("[T+B]")
//   {type: 'marks', setOnly}             marks or section settings only ("[m.17] [mf]", "[=]")
// null = words. Two voices, two names or a chord beside another bracket ("[A] [D]") stay words.
const CHORD_RE = /^[A-H](?:#|b|♯|♭)?(?:min|maj|dim|aug|sus|add|m|\d|[+°ø\/()#b]|[A-H])*$/;
const kindCache = new Map();
function lineKind(line) {
  const key = String(line || '').trim(); if (key[0] !== '[' || !key.endsWith(']')) return null;
  if (kindCache.has(key)) return kindCache.get(key);
  if (kindCache.size > 5000) kindCache.clear();
  const r = readKind(key); kindCache.set(key, r); return r;
}
function readKind(line) {
  const toks = [...line.matchAll(/\[([^\[\]\n]+)\]/g)].map(m => ({ raw: m[0], s: m[1].trim() }));
  if (!toks.length || line.replace(/\[([^\[\]\n]+)\]/g, '').trim()) return null;
  let sec = null, voice = null, weak = null, strong = false, setOnly = true;
  for (const t of toks) {
    const nm = dirName(t.s), v = voiceOf(t.s);
    if (nm?.id === 'section') { if (sec) return null; sec = t; t.name = nm.v; continue; }
    if (v) { if (voice) return null; voice = t; t.v = v; continue; }
    const d = markOf(t.s);
    if (d) { t.d = d; if (d.strong) strong = true; if (!SETTINGS.has(d.k)) setOnly = false; if (!d.strong && (!weak || (/^(?:reh|pitch)$/.test(d.k) && !/^(?:reh|pitch)$/.test(weak.d.k)))) weak = t; continue; }
    if (sec || !/[A-Za-z\u00C0-\uFFFF]/.test(t.s) || (toks.length > 1 && CHORD_RE.test(t.s))) return null;
    sec = t; t.name = t.s;
  }
  // "[#A]", "[Pitch: D]" name a section when nothing else does; so does a plain word like "[hum]" that comes first.
  if (!sec && weak && (/^(?:reh|pitch)$/.test(weak.d.k) || (!voice && weak === toks[0]))) { sec = weak; sec.name = weak.d.k === 'reh' ? '#' + weak.d.text : weak.s; }
  const trail = toks.filter(t => t !== sec && t !== voice).map(t => t.raw).join(' ');
  if (sec) return { type: 'label', name: sec.name, raw: sec.raw, trail, voice: voice?.v || null };
  if (voice) return { type: 'voice', voice: voice.v, trail };
  return strong ? { type: 'marks', setOnly } : null;
}
// The voice tag among the directives a line of words starts with: {p, label, i, end, first}. It needs a space after "]"
// ("[A]men" stays free for a chord later).
function leadVoice(line) {
  const re = /\s*(\[([^\[\]\n]+)\])/y; let m, n = 0;
  while ((m = re.exec(line))) {
    const i = m.index + m[0].length - m[1].length, sp = line.slice(re.lastIndex).match(/^\s+(?=\S)/), v = voiceOf(m[2].trim());
    if (v) return sp ? { ...v, i, end: re.lastIndex + sp[0].length, first: !n } : null;
    if (!markOf(m[2])) return null;
    n++;
  }
  return null;
}
// Does a line of words start with "[+]", alone or among other tags ("[+] [T+B] words", "[T+B] [+] words")?
function leadWith(line) {
  if (!line.includes('[')) return false;
  const re = /\s*\[([^\[\]\n]+)\]/y; let m;
  while ((m = re.exec(line))) { const d = markOf(m[1]); if (d?.k === 'with') return true; if (!d && !voiceOf(m[1].trim())) return false; }
  return false;
}
/* ---------- Section names and bracket marks in the text ---------- */
// "[Verse 2]", "[Strophe 2]", "[Куплет 2]": a known section (PPI.sections in i18n.js), shown in the reader's language,
// with its own short form on the section tabs. "[Gloria = Gl]" names any section with its own short form.
const SEC_ALIASES = (() => {
  const L = PPI.sections || [], langs = [PPI.lang, 'en', ...Object.keys(PPI.langs)], out = [], seen = new Set();
  for (const lg of langs) for (const s of L) { const w = s[lg]; if (w && !seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push([w, s]); } }
  for (const s of L) for (const w of s.also || []) if (!seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push([w, s]); }
  return out;   // reader's language first: the first match wins
})();
const secCache = new Map();
function secInfo(label) {
  const key = String(label || ''); if (secCache.has(key)) return secCache.get(key);
  let raw = key.trim(), short = null;
  const eq = raw.match(/^(.*\S)\s*=\s*([^=]{1,8})$/); if (eq) { raw = eq[1].trim(); short = eq[2].trim(); }
  let id = null, rest = raw, word = null;
  const rh = raw.match(/^#\s*([A-Za-z]{1,2}\d{0,3})$/);
  if (rh) { const r = { id: 'rehearsal', name: raw, disp: rh[1], short: short || rh[1], stem: 'reh-' + rh[1].toLowerCase(), word: rh[1] }; secCache.set(key, r); return r; }
  const low = raw.toLowerCase();
  let best = null;
  for (const [w, s] of SEC_ALIASES) {
    const wl = w.toLowerCase(); if (!low.startsWith(wl)) continue;
    const nx = raw.charAt(w.length); if (nx && !/[\s\d.:#(–—-]/.test(nx)) continue;
    if (!best || w.length > best[0].length) best = [w, s];
  }
  if (best) { id = best[1].id; word = best[1][PPI.lang] || best[1].en; rest = raw.slice(best[0].length); }
  const num = (rest.match(/\d+/) || [''])[0];
  let disp = id ? word + rest : raw, value = '';
  // "[Pitch: D]", "[Ton: Dm]", "[Тон A4]": the note or chord to start on.
  if (id === 'pitch') { value = rest.replace(/^\s*[:\-–—]?\s*/, '').trim(); disp = word + (value ? ': ' + value : ''); if (!short) short = '♪' + (value.length <= 3 ? value : ''); }
  if (!short) short = id ? (best[1].short?.[PPI.lang] || best[1].short?.en || '') + num : raw.length <= 4 ? raw : raw.slice(0, 3) + '…';
  const r = { id, name: raw, disp, short, word, value, stem: id || raw.toLowerCase().replace(/[\d\s.:#-]+/g, '') };
  secCache.set(key, r); return r;
}
const labelDisp = l => l ? secInfo(l).disp : l;
// What a section header shows in practice: the name (a boxed letter for "[#A]", the note for Pitch), then its marks.
function sectBody(md, li) {
  const si = secInfo(md.labels[li]), out = [];
  if (si.id === 'rehearsal') out.push(h('span', { class: 'reh' }, si.disp));
  else if (si.id === 'pitch') { out.push(si.word); if (si.value) out.push(' ', h('span', { class: 'pitchv' }, si.value)); }
  else out.push(si.disp);
  if (md.secVoice?.[li] != null) out.push(' ', partChip(md.secVoice[li], md.voiceLbl[li]));
  const tr = md.lblMarks?.[li];
  if (tr) { const sp = h('span', { class: 'strail' }); fillText(sp, tr, false, li, 0, false, null, noteOffAt(md, li)); if (sp.childNodes.length) out.push(' ', sp); }
  return out;
}
const secStem = l => secInfo(l).stem;
// Practice: a voice label on its own line, with the marks written beside it.
function partHead(md, li) {
  const d = h('div', { class: 'sect plabel' + (md.virt.has(li) ? ' virt' : ''), 'data-p': md.partLbl[li] || 'all' }, partChip(md.partLbl[li], md.voiceLbl[li]));
  if (md.lblMarks[li]) { const sp = h('span', { class: 'strail' }); fillText(sp, md.lblMarks[li], false, li, 0, false, null, noteOffAt(md, li)); d.append(' ', sp); }
  return marginBars(d);
}
// Every directive is "[name: value]" (docs/tags.md). The names, in every language, are PPI.directives in i18n.js;
// what is typed stays as typed. Shortcuts leave the name out: a symbol ("[#17]" bar, "[#B]" mark, "[! …]" note, "[~ …]"
// direction, "[=]" same times) or a value that can only mean one thing ("[mf]", "[rit.]", "[T+B]"; see voiceOf).
// strong marks alone on a line are a mark line. The others ("[hum]", "[#A]", "[Pitch: D]") then name a section, so an
// older "[Hum]" on its own line stays one. Anything else in brackets stays as it is (chords later).
const DIR_NAMES = new Map(); for (const d of PPI.directives) for (const w of [...Object.keys(PPI.langs).map(l => d[l]), ...(d.also || [])]) if (w && !DIR_NAMES.has(w.toLowerCase())) DIR_NAMES.set(w.toLowerCase(), d.id);
const dirWord = id => { const d = PPI.directives.find(x => x.id === id); return d[PPI.lang] || d.en; };
// "Note.de: text" -> {id: 'note', lang: 'de', v: 'text'}; null when the name is not a directive.
function dirName(s) {
  const m = s.match(/^([^:]{1,30}?)(?:\.([a-z]{2}))?\s*:\s*(\S[\s\S]*)$/i), id = m && DIR_NAMES.get(m[1].trim().toLowerCase());
  return id && (!m[2] || id === 'note') ? { id, lang: (m[2] || '').toLowerCase(), v: m[3].trim() } : null;
}
// Who sings: "T+B", "S1", "Bässe" or "Voice: T+B" -> {p, label}, else null.
function voiceOf(s) { const n = dirName(s); return n ? n.id === 'voice' ? voiceInfo(n.v) : null : voiceInfo(s); }
const SETTINGS = new Set(['same', 'last', 'short', 'tracks']);   // about the section, nothing to show in the text
const unseen = k => SETTINGS.has(k) || k === 'with';   // tags practice doesn't show
const trackNames = s => s.split(',').map(x => x.trim()).filter(Boolean);
// A key without a colon ("[Key G]", "[Tonart Es-Dur]") has to be a real one: "[Keyboard solo]" is a section.
const KEY_RE = /^(?:[A-H](?:is|es|s|bb|b|♭|##|#|♯)?|(?:до|ре|мі|фа|соль|ля|сі)(?:[\s-]*(?:дієз|бемоль))?)(?:[\s-]*(?:flat|sharp))?(?:[\s-]*(?:m|min|minor|maj|major|moll|dur|мажор|мінор|dorian|phrygian|lydian|mixolydian|aeolian|dorisch|phrygisch|lydisch|mixolydisch))?$/i;
const DYN_RE = /^(?:p{1,3}|mp|mf|f{1,3}|sfz?|fp|sfp|rfz)$/;
const MARK_RE = /\[([^\[\]\n]{1,200})\]/g;
const DIR_WORDS = new Set(['slower', 'faster', 'softer', 'louder', 'softly', 'loud', 'hum', 'humming', 'a cappella', 'legato', 'staccato', 'marcato', 'rubato', 'unison', 'divisi', 'breathe',
  'langsamer', 'schneller', 'leiser', 'lauter', 'summen', 'gesummt', 'повільніше', 'швидше', 'тихіше', 'голосніше', 'з закритим ротом']);
const barMark = n => ({ k: 'bar', text: n, strong: true });
const rehMark = n => ({ k: 'reh', text: n, strong: false, title: tx('Rehearsal mark {name}', { name: n }) });
// "[Key: G]", "[Key: D minor]", "[Tonart: Es-Dur]", "[Тональність: A]": the key, or a key change where it comes later.
const keyMark = x => { const v = keyName(x); return { k: 'key', text: tx('Key: {key}', { key: v }), key: v, strong: true, title: tx('Key: {key}', { key: v }) }; };
// "[+]", "[Time: above]": this line shares the time of the line above it (see groups in lyricModel).
const withMark = () => ({ k: 'with', text: '', strong: true, title: tx('Same time as the line above') });
const sameMark = x => ({ k: 'same', text: '', from: x.trim(), strong: true, title: tx('Same times as {name}', { name: x.trim() || tx('the first one') }) });
const lastMark = x => { const m = x.trim().match(/^(?:(\d{1,3}(?:[.,]\d)?)\s*(?:s|sec|sek|с)?|off|aus|ні|0)$/iu); if (!m) return null; const n = m[1] ? parseFloat(m[1].replace(',', '.')) : 0; return { k: 'last', sec: n, text: '', strong: true, title: n ? tx('Play the last {n} s', { n }) : '' }; };
// The full form "[name: value]". null = the value doesn't fit the name (the bracket is then read as if it had no name).
function namedMark({ id, lang, v }) {
  let m;
  if (id === 'note') return { k: 'note', text: v, lang, strong: true };
  if (id === 'bar') return /^\d{1,4}[a-z]?$/i.test(v) ? barMark(v) : null;
  if (id === 'mark') return (m = v.match(/^#?\s*([A-Za-z]{1,2}\d{0,3})$/)) ? rehMark(m[1]) : null;
  if (id === 'key') return v.length <= 41 ? keyMark(v) : null;
  if (id === 'dynamic') return { k: DYN_RE.test(v) ? 'dyn' : 'dir', text: v, strong: true };
  if (id === 'direction') return { k: 'dir', text: v, strong: true };
  if (id === 'same') return sameMark(v);
  if (id === 'time') return /^(?:above|oben|вище)$/iu.test(v) ? withMark() : null;
  if (id === 'last') return lastMark(v);
  if (id === 'short') return { k: 'short', text: '', val: v.replace(/=/g, '').trim().slice(0, 8), strong: true };
  if (id === 'tracks') { const list = trackNames(v); return list.length ? { k: 'tracks', text: '', list, strong: true } : null; }
  return null;
}
// Notes in several languages, one after another ("[! Softer] [!de Leiser]", or on lines of their own): each singer sees the
// one in their language, else the one without a language, else the first. Returns line → the brackets not to show.
function notesOff(lines) {
  const off = []; let g = [], prevNotes = false;
  const close = () => {
    if (g.some(x => x.lang)) { const keep = g.find(x => x.lang === PPI.lang) || g.find(x => !x.lang) || g[0]; for (const x of g) if (x !== keep) (off[x.li] ??= new Set()).add(x.raw); }
    g = [];
  };
  lines.forEach((line, li) => {
    if (!line.includes('[')) { close(); prevNotes = false; return; }
    const ms = [...line.matchAll(MARK_RE)].map(m => ({ m, d: markOf(m[1]) })), only = ms.every(x => x.d?.k === 'note') && !line.replace(MARK_RE, '').trim();
    if (!(only && prevNotes)) close();
    let at = 0;
    for (const { m, d } of ms) {
      if (d?.k !== 'note') { if (!d) close(); continue; }
      if (line.slice(at, m.index).replace(MARK_RE, '').trim() || g.some(x => x.lang === d.lang)) close();
      g.push({ li, raw: m[0], lang: d.lang }); at = m.index + m[0].length;
    }
    prevNotes = only;
  });
  close(); return off;
}
const noteOffAt = (md, li) => md.noteOff[md.srcOf.get(li) ?? li];
function markOf(inner) {
  const s = inner.trim(); let m;
  if (!s) return null;
  // "[!de Leiser]": a note for one language. The code touches the "!" and a space follows; "[! de …]" is an ordinary note.
  if ((m = s.match(/^!(?!en dehors)([a-z]{2})\s+(\S[\s\S]*)$/)) && PPI.langs[m[1]]) return { k: 'note', text: m[2].trim(), lang: m[1], strong: true };
  if ((m = s.match(/^!\s*([\s\S]+)$/))) return { k: 'note', text: m[1].trim(), lang: '', strong: true };
  const nm = dirName(s);
  if (nm) { const d = namedMark(nm); if (d) return d; }
  if (s === '+') return withMark();
  if (/^t[12]$/i.test(s)) return null;   // Tenor 1, not bar 1 ("[T.1]")
  if ((m = s.match(/^(?:m|mm|bar|measure|t|takt|т|такт)\.?\s*(\d{1,4}[a-z]?)$/iu)) || (m = s.match(/^#\s*(\d{1,4}[a-z]?)$/))) return barMark(m[1]);
  // "[#B]" after a label or in a line: a rehearsal letter. On its own line it is a section ("[#A]").
  if ((m = s.match(/^#\s*([A-Za-z]{1,2}\d{0,3})$/))) return rehMark(m[1]);
  if (/^[↑↓↗↘⬆⬇⤴⤵]/.test(s)) return { k: 'dir', text: s, strong: true };
  if ((m = s.match(/^~\s*(.+)$/))) return { k: 'dir', text: m[1].trim(), strong: true };
  if (DYN_RE.test(s)) return { k: 'dyn', text: s, strong: true };
  if (s === '·') return { k: 'dir', text: s, strong: true };   // a line with nothing to say, there to take a point or a time
  if (s === ',' || /^(?:breath|atmen|вдих)$/iu.test(s)) return { k: 'dir', text: '’', strong: true, title: tx('Breath') };
  if (/^(?:cresc|decresc|dim|rit|ritard|rall|accel|riten|allarg|morendo|div|unis)\.$|^(?:a tempo|crescendo|decrescendo|diminuendo|ritardando|rallentando|accelerando|fermata|poco a poco|subito)$/i.test(s)) return { k: 'dir', text: s, strong: true };
  if (DIR_WORDS.has(s.toLowerCase())) return { k: 'dir', text: s, strong: false };
  // "[Intro] [last 8s]": the play-the-end button of this section without words starts 8 s before it ends; "[last off]" hides it.
  if ((m = s.match(/^(?:last|letzte|останні)\s+(.+)$/iu) || s.match(/^(?:last|letzte|останні)(\d.*)$/iu)) && (m = lastMark(m[1]))) return m;
  // "[Key G]" without the colon. Not a real key: only text, and a section on its own line.
  if ((m = s.match(/^(?:key|tonart|тональність)\s*[\-–—]?\s*(\S.{0,40})$/iu))) return KEY_RE.test(m[1].trim()) || /^\S+\s*[\-–—]\s/.test(s) ? keyMark(m[1]) : { k: 'dir', text: s, strong: false };
  { const si = secInfo(s); if (si.id === 'pitch' && si.value && (s.includes(':') || /^[A-H](?:is|es|s|b|♭|#|♯)?m?\d?$/i.test(si.value))) return { k: 'pitch', text: si.disp, strong: false }; }
  // "[Chorus] [=]": this repeat keeps the times of the section it copies; "[= Chorus 1]" names which one.
  if ((m = s.match(/^=\s*(.{0,60})$/))) return sameMark(m[1]);
  return null;
}
// "Bb" → "B♭", "F#m" → "F♯m": accidentals right after the note letter.
const keyName = v => v.trim().replace(/^([A-Ga-g])(?:(bb|b|♭)|(##|#|♯))(?=$|[\s\-m(,/])/, (a, l, fl, sh) => l + (fl ? '♭'.repeat(fl === 'bb' ? 2 : 1) : '♯'.repeat(sh === '##' ? 2 : 1)));
// Text without the marks: for "Next line", the timings list and other short labels.
const stripMarks = s => s.includes('[') ? s.replace(MARK_RE, (all, inner) => markOf(inner) ? '' : all).replace(/\s{2,}/g, ' ').trim() : s;
const showNotes = () => ls.get('showNotes', true);
function markChip(d, raw) {
  if (d.k === 'note') return h('span', { class: 'mk mk-note', title: tx('Note') }, d.text);
  if (d.k === 'bar') return h('span', { class: 'mk mk-bar', title: tx('Bar {n}', { n: d.text }), 'aria-label': tx('Bar {n}', { n: d.text }) }, d.text);
  if (d.k === 'reh') return h('span', { class: 'reh', title: d.title }, d.text);
  if (unseen(d.k)) return h('span', { class: 'mk-same', hidden: true });
  return h('span', { class: 'mk mk-' + d.k, title: d.title || raw }, d.text);
}
// Fill a line's span with its text: words (tappable in practice), marks as small chips, or in Edit the raw
// "[…]" text coloured (it stays editable text). ch0: where body starts in the line.
// tag: the line's own voice tag when it stands after other marks (its chip shows it); skip: notes in other languages.
function fillText(sp, body, ed, li, ch0, words, tag, skip) {
  const put = (str, at) => {
    if (!words) { sp.append(str); return; }
    const re = /\S+|\s+/g; let m;
    while ((m = re.exec(str))) { if (/\s/.test(m[0][0])) sp.append(m[0]); else sp.append(h('span', { class: 'w', 'data-line': li, 'data-ch': at + m.index }, m[0])); }
  };
  if (!body.includes('[')) return put(body, ch0);
  let last = 0; MARK_RE.lastIndex = 0; let m;
  while ((m = MARK_RE.exec(body))) {
    const isTag = tag && ch0 + m.index === tag.i, d = isTag ? { k: 'voice' } : markOf(m[1]); if (!d) continue;
    if (m.index > last) put(body.slice(last, m.index), ch0 + last);
    if (ed) sp.append(h('span', { class: 'mk-e mk-e-' + d.k }, m[0]));
    else if (!isTag && (d.k !== 'note' || (showNotes() && !skip?.has(m[0])))) sp.append(markChip(d, m[0]));
    last = m.index + m[0].length;
    // A bar number goes to the left margin (marginBars): drop the space it leaves, so the words keep their place.
    if (!ed && (d.k === 'bar' || d.k === 'with' || isTag || skip?.has(m[0])) && (m.index === 0 || /\s$/.test(body.slice(0, m.index)))) { const sp_ = body.slice(last).match(/^\s*/)[0]; last += sp_.length; MARK_RE.lastIndex = last; }
  }
  if (last < body.length) put(body.slice(last), ch0 + last);
}
// Practice: bar numbers of a line sit in the left margin, outside the text, so lines stay aligned.
function marginBars(div) {
  if (!div) return div;
  const bars = [...div.querySelectorAll('.mk-bar')]; if (!bars.length) return div;
  const nums = bars.map(b => b.textContent);
  bars.forEach(b => b.remove());
  div.classList.add('hasbar');
  div.prepend(h('span', { class: 'barm', title: nums.map(n => tx('Bar {n}', { n })).join(', ') }, nums.join(' ')));
  return div;
}
// A line of marks only ("[m.17]", "[! Higher this time]"): one row of chips, or a note box.
// sg: the line's seg (marks-only lines can take a time), els: the view's seg elements; timed: practice shows it as a
// line that lights up and can be tapped only when it has a time.
const hasBarMark = line => [...line.matchAll(MARK_RE)].some(x => markOf(x[1])?.k === 'bar');
// Edit: the dash of a line without words. It is not text: it can't be edited, the caret goes after it (into the empty
// text node), and it hides once words are typed there (dashRows).
const CARET = '\ufeff';
const roDash = (cls, i, title) => h('span', { class: cls + ' rodash', contenteditable: 'false', 'data-i': i, title }, '—');
function markRow(line, ed, vl, sg, els, timed, skip) {
  if (ed) {
    const d = h('div', { class: 'mline' + (vl ? ' virt' : '') + (sg ? ' tmark' : '') });
    if (sg) { d.dataset.seg = sg.index; d.append(gutterFor(sg.line, [sg], '', false, true)); }
    const sp = sg ? h('span', { class: 'seg mseg', 'data-i': sg.index }) : d; fillText(sp, line.trim(), true, 0, 0, false);
    if (sg) { d.append(sp); if (els) els[sg.index] = sp; }
    if (sg && !vl && hasBarMark(line)) { d.classList.add('dashed'); sp.append(roDash('mdash', null, tx('No words on this line. Type after the dash to add some.'))); d.append(CARET); keepDash(d); }
    if (vl) d.contentEditable = 'false'; return d;
  }
  const toks = [...line.matchAll(MARK_RE)].map(m => [markOf(m[1]), m[0]]).filter(x => x[0] && !unseen(x[0].k) && (x[0].k !== 'note' || (showNotes() && !skip?.has(x[1]))));
  if (!toks.length) return null;
  const onlyNotes = toks.every(x => x[0].k === 'note');
  const d = h('div', { class: 'mline' + (onlyNotes ? ' nline' : '') + (vl ? ' virt' : '') });
  // A line with a bar number and no words: a long dash to tap, like a section without words. Its bar number sits in the margin.
  if (sg && !vl && hasBarMark(line)) {
    const sp = h('span', { class: 'seg mseg eseg', 'data-i': sg.index }, '—'); if (els) els[sg.index] = sp;
    d.classList.add('dashrow'); d.append(sp); for (const [x, raw] of toks) d.append(' ', markChip(x, raw));
    return marginBars(d);
  }
  const box = sg && timed ? h('span', { class: 'seg mseg', 'data-i': sg.index }) : d;
  for (const [x, raw] of toks) box.append(x.k === 'note' && onlyNotes ? h('span', { class: 'mk-notebox' }, x.text) : markChip(x, raw), ' ');
  if (box !== d) d.append(box);
  marginBars(d);
  if (box !== d && els) els[sg.index] = box;
  return d;
}
// Practice: a line of marks only. The first bar or key of a section without words ("[Intro]" "[#1]" or "[Key: G]") goes on its dash row.
function practiceMarkLine(md, li, oi, els, anchors) {
  const line = md.lines[li];
  if (md.ebarOf?.has(li)) {
    const er = emptyRow(md, md.ebarOf.get(li), false, els); if (!er) return null;
    let at = er.querySelector('.eseg').nextSibling;
    for (const m of line.matchAll(MARK_RE)) { const d = markOf(m[1]); if (d && (d.k !== 'note' || (showNotes() && !noteOffAt(md, li)?.has(m[0])))) er.insertBefore(markChip(d, m[0]), at); }
    return marginBars(er);
  }
  const ms = md.lineSegs[li]?.[0];
  return markRow(line, false, md.virt.has(li), ms, els, ms && anchors.some(a => a.line === li), noteOffAt(md, li));
}
function segOf(a, md = model) {
  if (!a || a.line == null || !md) return -1;
  const k = md.byKey.get(a.line + ':' + a.ch); if (k != null) return k;
  const ls_ = md.lineSegs[a.line] || []; for (let i = ls_.length - 1; i >= 0; i--) if (ls_[i].ch <= a.ch) return ls_[i].index;
  return ls_.length ? ls_[0].index : -1;
}

/* ---------- Alternative verses ---------- */
// Verses are blocks of lines separated by blank lines. A block with no timings that follows a timed
// block reuses that block's timings (preferring one with the same number of lines).
function verseInfo(md, anchors) {
  const blocks = []; let cur = null;
  const labelled = md.labels.some(Boolean);
  md.order.forEach(li => {
    if (labelled) {
      if (md.labels[li]) { cur = { lines: [], alts: [], name: md.labels[li] }; blocks.push(cur); return; }
      if (md.virt.has(li)) cur.virtual = true;
      if (md.lineSegs[li].length && !md.lineSegs[li][0].mark) { if (!cur) { cur = { lines: [], alts: [], name: '' }; blocks.push(cur); } cur.lines.push(li); }
      return;
    }
    // older pieces without labels: blank lines separate verses
    if (md.lineSegs[li].length && !md.lineSegs[li][0].mark) { if (!cur) { cur = { lines: [], alts: [] }; blocks.push(cur); } cur.lines.push(li); } else if (md.partLbl?.[li] == null && !md.marks?.[li]) cur = null;
  });
  for (let k = blocks.length - 1; k >= 0; k--) if (!blocks[k].lines.length) blocks.splice(k, 1);
  const timed = new Set(anchors.map(a => a.line).filter(x => x != null));
  const stem = b => b.name ? secStem(b.name) : '';
  blocks.forEach(b => b.timed = b.lines.some(l => timed.has(l)));
  blocks.forEach((b, i) => {
    if (b.timed || b.virtual) return;
    let base = null;
    const tests = [x => stem(x) === stem(b) && x.lines.length === b.lines.length, x => stem(x) === stem(b), x => x.lines.length === b.lines.length, () => true];
    for (const ok of tests) { for (let j = i - 1; j >= 0 && !base; j--) if (blocks[j].timed && !blocks[j].virtual && ok(blocks[j])) base = blocks[j]; if (base) break; }
    if (base) { base.alts.push(b); b.base = base; b.verse = base.alts.length; }
  });
  const tCount = 1 + Math.max(0, ...blocks.filter(b => b.timed).map(b => b.alts.length));
  // From the text alone (no timings needed): the [Verse] sections, else the most repeated section name, else the blocks.
  const real = blocks.filter(b => !b.virtual), per = new Map();
  for (const b of real) { const k = stem(b); if (k || !labelled) per.set(k, (per.get(k) || 0) + 1); }
  const textCount = per.has('verse') ? per.get('verse') : Math.max(1, ...per.values());
  // Once lines have timings, they decide (untimed blocks reuse the timed ones as later verses); before that, the text.
  // The editor can set the number by hand (piece.verseCount).
  const set = Number.isInteger(piece?.verseCount) && piece.verseCount > 0 ? piece.verseCount : 0;
  const anyTimed = blocks.some(b => b.timed), count = set || (anyTimed ? tCount : textCount);
  const blockOfLine = new Map(); blocks.forEach(b => b.lines.forEach(l => blockOfLine.set(l, b)));
  return { blocks, count, textCount, auto: anyTimed ? tCount : textCount, set: !!set, blockOfLine };
}
function verseMap(md, vi, v) {
  const fwd = new Map(), inv = new Map();
  for (const b of vi.blocks) {
    if (!b.timed) continue;
    const tgt = v > 0 ? b.alts[v - 1] : null; if (!tgt) continue;
    b.lines.forEach((bl, j) => {
      const al = tgt.lines[j]; if (al == null) return;
      const bs = md.lineSegs[bl], as = md.lineSegs[al];
      bs.forEach((sg, k) => { const t = as[Math.min(k, as.length - 1)]; fwd.set(sg.index, t.index); if (!inv.has(t.index)) inv.set(t.index, sg.index); });
      as.forEach((sg, k) => { if (!inv.has(sg.index)) inv.set(sg.index, bs[Math.min(k, bs.length - 1)].index); });
    });
  }
  return { fwd, inv };
}
let vCache = null;
function altModel() {
  const sc = piece?.alt?.score; if (sc?.kind !== 'lyrics') return null;
  const k = sc.text + '|' + JSON.stringify(sc.breaks || []) + ls.get('expandRepeats', true);
  if (!altMd || altMd.src !== sc || altMd.k !== k) altMd = Object.assign(lyricModel(sc), { src: sc, k });
  return altMd;
}
function verses() {
  let md, an, sc;
  if (piece?.score?.kind === 'lyrics') { md = model; an = piece.anchors; sc = piece.score; }
  else if (piece?.alt?.score?.kind === 'lyrics') { md = altModel(); an = piece.alt.anchors || []; sc = piece.alt.score; }
  if (!md) return null;
  const tr = piece.tracks?.find(t => t.id === activeTrack);
  if (tr?.oneVerse && tr.durationMs) an = an.filter(a => a.t <= (trackLen(tr) ?? joinedMs(tr.segments, tr.durationMs)) + 500);
  const key = (tr?.oneVerse ? 'one|' : '') + md.lines.length + '|' + an.length + '|' + (piece.verse || 0) + '|' + sc.text.length + '|' + (an[0]?.t ?? '') + '|' + (piece.verseCount || '');
  if (vCache?.key === key && vCache.md === md) return vCache;
  const vi = verseInfo(md, an); const v = Math.min(piece.verse || 0, vi.count - 1);
  vCache = { key, md, vi, v, map: verseMap(md, vi, v) };
  return vCache;
}
// Which verses the choir sings (piece.verses, a list of 0-based verse numbers; none = all). Saved with the
// piece, so it travels in exports and playlists. "In a row" repeats the track once per chosen verse.
function chosenVerses(vn) { const l = (piece.verses || []).filter(v => v < vn).sort((a, b) => a - b); return l.length ? l : Array.from({ length: vn }, (_, k) => k); }
function versesCtl(vn, label, note) {
  const box = h('div', { class: 'segctl wrap', role: 'group', 'aria-label': label });
  const paint = () => {
    const sel = chosenVerses(vn), all = sel.length === vn; box.textContent = '';
    for (let k = 0; k < vn; k++) {
      const on = sel.includes(k), cur = k === (piece.verse || 0) % vn;
      box.append(h('button', { type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-selected': on ? 'true' : 'false', class: cur ? 'curverse' : '', title: cur ? tx('Showing this verse') : '', onclick: () => {
        let next = on ? sel.filter(x => x !== k) : [...sel, k];
        if (!next.length) return;
        piece.verses = next.length === vn ? undefined : next.sort((a, b) => a - b);
        if (!on) setVerse(k); else if (cur) setVerse(chosenVerses(vn)[0]); else { savePiece(); renderTracks(); }
        paint();
      } }, String(k + 1)));
    }
    box.append(h('button', { type: 'button', 'aria-pressed': all ? 'true' : 'false', 'aria-selected': all ? 'true' : 'false', onclick: () => { piece.verses = undefined; savePiece(); renderTracks(); paint(); } }, tx('All')));
  };
  paint();
  const row = h('input', { type: 'checkbox' }); row.checked = !!piece.verseRow;
  row.onchange = () => { piece.verseRow = row.checked; savePiece(); renderTracks(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, label), box,
    h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center' }, row, tx('Play the chosen verses in a row (the track repeats for each one)')),
    note ? h('span', { class: 'muted small' }, note) : null);
}
function setVerse(v) { navSoon(); piece.verse = v; vCache = null; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); }
/* ---------- Section navigation (experiment: each part can be turned on in the Playback sheet) ---------- */
// Sections come from the lyric labels ([Verse 1], [Chorus] …). A jump taps the section's first line, so verses
// sung to the same music switch the verse the same way a tap on the lyrics does.
const NAV_DEF = { tabs: true, map: false, marks: true, skip: false, hold: true, align: true, lines: false };
const navOn = k => ls.get('nav.' + k, NAV_DEF[k]);
let navSecs = [], navCur = -1, navHeld = 0;
function navSrc() {
  if (piece?.score?.kind === 'lyrics' && model && !piece.noViews) return { md: model, els: segEls, an: piece.anchors, pane: main.parentNode };
  if (splitOn() && compModel && !compMain.hidden) return { md: compModel, els: compSegEls, an: compAnchors(), pane: $('#cpane') };
  // Sheet music only on screen: the sections still come from the text, so the PDF view gets the same navigation.
  // Jumps then go by time (no lines on screen to tap).
  const am = piece?.score?.kind !== 'lyrics' ? altModel() : null;
  if (am) return { md: am, els: [], an: compAnchors(), pane: main.parentNode };
  if (piece?.score?.kind === 'lyrics' && model) return { md: model, els: [], an: piece.anchors, pane: main.parentNode };
  return null;
}
function navShort(n) { return secInfo(n).short; }
function navBuild() {
  navSecs = []; const src = navSrc(); if (!src || mode !== 'practice' || videoOnly()) return;
  const { md } = src; let cur = null; const off = offTrackLines(md);
  for (const li of md.order) {
    if (off.has(li)) { if (md.labels[li]) cur = null; continue; }
    if (md.labels[li]) { cur = { name: labelDisp(md.labels[li]), raw: md.labels[li], lines: [], segs: [] }; navSecs.push(cur); }
    if (cur && md.lineSegs[li]?.length) { cur.lines.push(li); cur.segs.push(...md.lineSegs[li].map(x => x.index)); }
  }
  navSecs = navSecs.filter(x => x.segs.length);
  if (navSecs.length < 2) { navSecs = []; return; }
  // Start time of each section in what is playing now (this verse, this voice part).
  const vc = verses(), fwd = vc && vc.md === md && vc.v > 0 ? vc.map.fwd : null;
  const an = src.an, r = routeSegs(an, md, fwd), p = textPart(), secOf = new Map();
  navSecs.forEach((x, k) => x.segs.forEach(i => secOf.set(i, k)));
  an.forEach((a, k) => { const sk = secOf.get(r[k]); if (sk == null || !forPart(a, p, md)) return; const x = navSecs[sk]; if (x.t == null || a.t < x.t) x.t = a.t; });
  // "[Chorus = Ch]" once: every later [Chorus] gets the same short name.
  const own = new Map(); for (const l of md.labels) if (l && /=/.test(l)) { const si = secInfo(l); own.set(si.disp.toLowerCase(), si.short); }
  navSecs.forEach(x => { x.short = /=/.test(x.raw) ? navShort(x.raw) : own.get(x.name.toLowerCase()) ?? navShort(x.raw); });
}
function navJump(k) {
  const x = navSecs[k], src = navSrc(); if (!x || !src) return;
  lastUserScroll = 0; compUserScroll = 0;
  const el = src.els[x.segs[0]];
  if (el?.isConnected) el.click();
  else {   // no text on screen (sheet music only): switch the verse the way a tap on its line would, then seek
    const vc = verses();
    if (vc && vc.md === src.md && vc.vi.count > 1) {
      const b = vc.vi.blockOfLine.get(src.md.segs[x.segs[0]]?.line), cur = piece.verse || 0;
      const want = b?.base ? b.verse : b?.timed ? 0 : cur;
      if (want !== cur) { setVerse(want); navBuild(); }
    }
    const t = navSecs[k]?.t; if (t != null) seekPlay(t + 5); else toast(tx('This section has no timing in what is playing now.'));
  }
  // Put the section's first line where the current line usually sits, not at the top of the pane.
  if (el?.isConnected) requestAnimationFrame(() => { lastUserScroll = 0; compUserScroll = 0; letFollow(); follow(el, false, null, src.pane === main.parentNode ? main : compMain); });
}
// Loop from a section's start to the next section that starts later.
function navLoop(k) {
  const x = navSecs[k]; if (!x) return;
  if (x.t == null) return toast(tx('This section has no timing in what is playing now.'));
  const later = navSecs.map(y => y.t).filter(t => t != null && t > x.t + 500).sort((a, b) => a - b);
  loopA = x.t; loopB = later[0] ?? Math.round((audio.duration || 0) * 1000);
  if (!loopB || loopB <= loopA) { loopA = loopB = null; return; }
  updateLoopBtn(); seekPlay(loopA); toast(tx('Looping {name}. Tap the loop button to stop.', { name: x.name }), 3500);
}
// Tap jumps; holding (when turned on) loops the section.
function navBtn(k, cls, label) {
  const x = navSecs[k];
  const b = h('button', { type: 'button', class: cls, 'data-k': k, 'aria-label': (navOn('hold') && !viewOn() ? tx('{name}. Hold to loop it', { name: x.name }) : x.name), title: x.name }, label);
  let tm = 0;
  b.addEventListener('pointerdown', () => { if (!navOn('hold') || viewOn()) return; clearTimeout(tm); tm = setTimeout(() => { navHeld = Date.now(); if (navigator.vibrate) try { navigator.vibrate(15); } catch {} navLoop(k); }, 550); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(tm));
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.onclick = () => { if (Date.now() - navHeld < 700) return; navJump(k); };
  return b;
}
function navRender() {
  navBuild();
  const show = navSecs.length > 0;
  const tabs = $('#navTabs'); tabs.textContent = ''; tabs.hidden = !(show && navOn('tabs'));
  // A section with no timing in what is playing now (another verse of a one-verse track) is shown faded.
  if (!tabs.hidden) navSecs.forEach((x, k) => tabs.append(navBtn(k, 'navtab' + (x.t == null ? ' untimed' : ''), x.short)));
  document.querySelectorAll('.navmap').forEach(e => e.remove()); document.querySelectorAll('.pane.hasmap, .cpane.hasmap').forEach(e => e.classList.remove('hasmap'));
  const src = navSrc();
  if (show && navOn('map') && src) {
    const m = h('nav', { class: 'navmap', 'aria-label': tx('Sections') });
    navSecs.forEach((x, k) => { const b = navBtn(k, 'navmap-b', x.name); b.style.flexGrow = String(x.lines.length); m.append(b); });
    src.pane.append(m); src.pane.classList.add('hasmap');
  }
  navMarks(); navLayout(); navCur = -2; navTick(nowMs());
}
// Section buttons lined up with the position bar: each timed button starts above its mark and reaches to the next
// section, like a strip of the song. Every button keeps a full size (≥ 44 px); crowded short sections shift just
// enough for that. Sections with no timing in this pass take room from the timed section before them, never from the
// marks after them; what doesn't fit is outside the bar, and the row scrolls to it.
// Names are written out wherever the button has the room, and shortened (V1, C) only where it hasn't.
const NAV_MIN = 44, NAV_GAP = 3;   // smallest button (a thumb's tap) and the space between two, px
let navBase = 0;   // the scroll position where the buttons line up with the marks
function navLayout() {
  const tabs = $('#navTabs'), dock = $('#dock');
  tabs.classList.remove('aligned'); tabs.style.paddingLeft = ''; dock.classList.remove('navlines');
  const inner0 = tabs.querySelector('.navstrip'); if (inner0) tabs.append(...inner0.children), inner0.remove();
  const bs = [...tabs.children]; bs.forEach(b => { b.style.left = ''; b.style.width = ''; b.style.flexGrow = ''; });
  // How wide each button must be for its full and its short name.
  const natural = key => { bs.forEach((b, i) => { b.textContent = navSecs[i][key]; b.style.minWidth = '0'; }); return bs.map(b => Math.ceil(b.getBoundingClientRect().width) + 1); };
  const full = tabs.hidden ? [] : natural('name'), short = tabs.hidden ? [] : natural('short');
  bs.forEach(b => { b.style.minWidth = ''; });
  const write = room => bs.forEach((b, i) => { b.textContent = full[i] <= room[i] ? navSecs[i].name : navSecs[i].short; });
  const sum = a => a.reduce((x, y) => x + y, 0);
  // A plain row over the full width: buttons as wide as their stretch of the bar (`len`) when that fits on screen;
  // otherwise room goes to full names first, then to the sections by how long they last.
  const plainRow = len => {
    const gaps = 2 + 6 * (bs.length - 1), least = short.map(v => Math.max(NAV_MIN, v)), long = least.map((v, i) => Math.max(v, len?.[i] || 0));
    const w = [...(sum(long) + gaps <= tabs.clientWidth ? long : least)]; let left = tabs.clientWidth - gaps - sum(w);
    bs.map((_, i) => i).sort((a, b) => (full[a] - w[a]) - (full[b] - w[b])).forEach(i => { const need = full[i] - w[i]; if (need > 0 && need <= left) { w[i] = full[i]; left -= need; } });
    bs.forEach((b, i) => { b.style.width = w[i].toFixed(1) + 'px'; if (len) b.style.flexGrow = len[i].toFixed(1); });
    write(w);
  };
  navLines();
  const d = (audio.duration || 0) * 1000, seek = $('#seek');
  if (tabs.hidden || !navOn('align') || !d || !seek.offsetWidth || !bs.length) { if (!tabs.hidden && bs.length) plainRow(); return; }
  const W = seek.offsetWidth - 16, off = seek.getBoundingClientRect().left - tabs.getBoundingClientRect().left + 8;
  const n = bs.length, slot = a => a.map(v => Math.max(NAV_MIN, v + NAV_GAP)), roomy = sum(slot(full)) <= W, min = slot(roomy ? full : short), at = navSecs.map(x => x.t != null && x.t < d ? x.t / d * W : null);
  const timed = at.flatMap((v, i) => v == null ? [] : [i]); if (!timed.length) return plainRow();
  // Comfortable: its position bar is short (speed and time sit beside it), so when the full names don't all fit above
  // it the buttons become a plain row over the full width instead of starting halfway and drifting off their marks. Longer
  // sections still get the wider buttons.
  if (dock.classList.contains('skin-large') && !roomy) {
    const len = bs.map(() => 0); timed.forEach((i, q) => { len[i] = Math.max(0, (at[timed[q + 1]] ?? W) - at[i]); });
    return plainRow(len);
  }
  const room = (i, j) => { let r = 0; for (let k = i; k < j; k++) r += min[k]; return r; };   // full-size buttons i … j-1
  const first = timed[0], last = timed[timed.length - 1], x = new Array(n), w = [...min];
  timed.forEach((i, q) => { x[i] = q ? Math.max(at[i], x[timed[q - 1]] + room(timed[q - 1], i)) : at[i]; });
  // Short sections at the end of the song: move back inside the bar when all timed sections fit in it.
  if (room(first, last + 1) <= W) for (let q = timed.length - 1, end = W; q >= 0; q--) {
    const i = timed[q]; x[i] = Math.min(x[i], end - (q === timed.length - 1 ? min[i] : room(i, timed[q + 1]))); end = x[i];
  }
  timed.forEach((i, q) => {
    const next = timed[q + 1] ?? n, end = next < n ? x[next] : W;
    w[i] = Math.max(min[i], end - x[i] - room(i + 1, next));
    for (let k = i + 1; k < next; k++) x[k] = x[k - 1] + w[k - 1];
  });
  for (let k = first - 1; k >= 0; k--) x[k] = x[k + 1] - w[k];
  const before = Math.max(0, -x[0]);   // untimed sections ahead of the first mark, left of the bar
  const strip = h('div', { class: 'navstrip' });
  bs.forEach((b, i) => { b.style.left = (x[i] + before).toFixed(1) + 'px'; b.style.width = (w[i] - NAV_GAP).toFixed(1) + 'px'; strip.append(b); });
  write(w.map(v => v - NAV_GAP));
  const right = x[n - 1] + w[n - 1];
  // Wide enough that the row can scroll until the first timed button sits on its mark.
  strip.style.width = Math.ceil(before + Math.max(right, W, before ? tabs.clientWidth - Math.max(0, off) - 8 : 0)) + 'px';
  tabs.append(strip); tabs.classList.add('aligned'); tabs.style.paddingLeft = Math.max(0, off).toFixed(1) + 'px';
  tabs.classList.toggle('fits', !before && right <= W + 1);
  navBase = before; tabs.scrollLeft = before; navMore();
  navLines();
}
// A small arrow at the left edge while there are section buttons scrolled out of sight there.
function navMore() { const t = $('#navTabs'); t.classList.toggle('more', t.classList.contains('aligned') && t.scrollLeft > 4); }
// Optional thin lines from each button down to its mark: always for the playing section, for all of them while
// a finger is on the bar or the buttons.
function navLines() {
  const dock = $('#dock'); let svg = dock.querySelector('svg.navlines'); svg?.remove();
  const tabs = $('#navTabs'), lay = $('#navMarks');
  if (!navOn('lines') || tabs.hidden || lay.hidden) { dock.classList.remove('navlines'); return; }
  dock.classList.add('navlines');
  const dr = dock.getBoundingClientRect(), lr = lay.getBoundingClientRect(), tr = tabs.getBoundingClientRect();
  const d = (audio.duration || 0) * 1000, w = $('#seek').offsetWidth - 16;
  const NS = 'http://www.w3.org/2000/svg';
  svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'navlines'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', dr.width); svg.setAttribute('height', dr.height);
  const y1 = tr.bottom - dr.top - 1, y2 = lr.top - dr.top + lr.height / 2 - 9;   // top of the tick
  tabs.querySelectorAll('.navtab').forEach(b => {
    const x = navSecs[+b.dataset.k]; if (x?.t == null || x.t >= d) return;
    const br = b.getBoundingClientRect(), mx = lr.left - dr.left + 8 + x.t / d * w;
    let bx = tabs.classList.contains('aligned') ? br.left - dr.left + 1.5 : br.left - dr.left + br.width / 2;
    bx = Math.max(tr.left - dr.left, Math.min(tr.right - dr.left, bx));   // scrolled out of sight: stick to the edge
    const pth = document.createElementNS(NS, 'path'), my = (y1 + y2) / 2;
    pth.setAttribute('d', `M${bx.toFixed(1)} ${y1.toFixed(1)} C${bx.toFixed(1)} ${my.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)}`);
    pth.setAttribute('data-k', b.dataset.k); if (+b.dataset.k === navCur) pth.classList.add('on');
    svg.append(pth);
  });
  dock.append(svg);
}
function navMarks() {
  const lay = $('#navMarks'); lay.textContent = '';
  const d = (audio.duration || 0) * 1000;
  lay.hidden = !(navSecs.length && navOn('marks') && d);
  if (lay.hidden) return;
  lay.style.left = $('#seek').offsetLeft + 'px'; lay.style.width = $('#seek').offsetWidth + 'px';
  const w = $('#seek').offsetWidth - 16; let lastPx = -1e9;
  const btns = navOn('tabs') && navOn('align');   // the buttons above already name each mark
  lay.classList.toggle('labels', !btns);
  for (const x of navSecs) if (x.t != null && x.t < d) {
    const px = x.t / d * w, lab = !btns && px - lastPx >= 24; if (lab) lastPx = px;   // labels only where they don't collide
    lay.append(h('span', { class: 'navmark', style: `left:${(8 + px).toFixed(1)}px` }, lab ? h('i', { text: x.short }) : null));
  }
}
// Letting go of the position slider near a section start lands on it.
function navSnap(ms) {
  if (!navOn('marks') || !navSecs.length) return ms;
  const d = (audio.duration || 0) * 1000, w = $('#seek').offsetWidth - 16; if (!d || w <= 0) return ms;
  let best = ms, bd = 14;
  for (const x of navSecs) if (x.t != null) { const px = Math.abs(x.t - ms) / d * w; if (px < bd) { bd = px; best = x.t + 5; } }
  return best;
}
function navTick(t) {
  if (!navSecs.length || manualOn()) return;
  let k = -1, bt = -1; navSecs.forEach((x, i) => { if (x.t != null && x.t <= t + 50 && x.t >= bt) { bt = x.t; k = i; } });
  if (k === navCur) return; navCur = k;
  document.querySelectorAll('.navtab, .navmap-b, svg.navlines path').forEach(b => b.classList.toggle('on', +b.dataset.k === k));
  const cur = document.querySelector('.navtab.on'); if (cur) { const p = $('#navTabs'), l = cur.getBoundingClientRect().left - p.getBoundingClientRect().left + p.scrollLeft; if (l < p.scrollLeft || l + cur.offsetWidth > p.scrollLeft + p.clientWidth) p.scrollTo({ left: p.classList.contains('aligned') && l >= navBase && l + cur.offsetWidth <= navBase + p.clientWidth ? navBase : l - 40, behavior: 'smooth' }); }
}
function navSkip(dir) {
  const t = nowMs(), ts = navSecs.map(x => x.t).filter(x => x != null).sort((a, b) => a - b);
  const to = dir > 0 ? ts.find(x => x > t + 300) : [...ts].reverse().find(x => x < t - 1500);
  if (to == null) { if (dir < 0) return seekTo(0); return toast(tx('That was the last section.')); }
  lastUserScroll = 0; compUserScroll = 0; seekTo(to + 5);
}
let navT = 0; function navSoon() { clearTimeout(navT); navT = setTimeout(() => { if (piece) navRender(); }, 60); }
function navSettings() {
  if (!navSecs.length) return null;
  const opt = (k, title, sub) => { const c = h('input', { type: 'checkbox', id: 'nav-' + k }); c.checked = navOn(k); c.onchange = () => { ls.set('nav.' + k, c.checked); navRender(); };
    return h('label', { class: 'opt', for: 'nav-' + k }, h('div', null, h('b', null, title), sub ? h('span', { class: 'muted' }, sub) : null), c); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Navigation (trying out)')),
    opt('tabs', tx('Section buttons'), tx('A row of buttons above the player: V1, C, V2 …')),
    opt('map', tx('Section map'), tx('A strip on the right of the lyrics, sized by section')),
    opt('align', tx('Line up buttons with the bar'), tx('Each section button starts above its mark; the row scrolls when they don\'t fit')),
    opt('marks', tx('Marks on the position bar'), tx('Letting go of the slider near a mark lands on that section')),
    opt('lines', tx('Lines from buttons to marks'), tx('For the playing section, and for all while you touch the bar')),
    opt('skip', tx('⏮ ⏭ jump by section'), tx('Instead of line by line')),
    opt('hold', tx('Hold a section to loop it'), tx('Hold a section button until it buzzes')));
}


/* ---------- Linking score points to lyric segments ---------- */
function viewsOf(p) {
  const lv = p.score?.kind === 'lyrics' ? { score: p.score, active: true } : p.alt?.score?.kind === 'lyrics' ? { score: p.alt.score, active: false } : null;
  const sv = isSheet(p.score) ? { score: p.score, active: true } : isSheet(p.alt?.score) ? { score: p.alt.score, active: false } : null;
  return { lv, sv };
}
const viewAnchors = (p, v) => v.active ? p.anchors : (p.alt.anchors || (p.alt.anchors = []));
function setViewAnchors(p, v, list) { if (v.active) p.anchors = list; else p.alt.anchors = list; }
// Lyric segments take the score points one by one, in order. "@N" jumps to point N (counting goes on from there);
// "@-" marks a line with no point of its own (it keeps its own timestamp and the score stays where it was).
function linkMaps(sv, lsc, md) {
  const pts = sv.score.points || [], n = pts.length, jumps = new Map();
  if (lsc.links) for (const l of lsc.links) { const k = segOf({ line: l.line, ch: l.ch }, md); if (k >= 0 && l.point >= 0) jumps.set(k, l.point - 1); }
  else pts.forEach((q, i) => { if (Array.isArray(q.seg)) { const k = segOf({ line: q.seg[0], ch: q.seg[1] }, md); if (k >= 0 && !jumps.has(k)) jumps.set(k, i); } });
  const segPt = [], ptSeg = new Array(n).fill(-1), ptSegs = Array.from({ length: n }, () => []);
  let p = 0;
  md.segs.forEach((sg, k) => {
    if (sg.with != null) { segPt[k] = segPt[sg.with]; return; }   // "[+]": the point of the line it goes with
    const j = jumps.get(k);
    if (j === -1 || (sg.fin && j == null)) { segPt[k] = -1; return; }   // the end of the piece is not a line of music
    // A repeated section's copied line uses the point of the line it copies, unless "@N" sets its own.
    const rp = j == null && md.repOf?.get(sg.line);
    if (rp) { const sl = md.lineSegs[rp.src] || [], i = (md.lineSegs[sg.line] || []).indexOf(sg), ss = sl[Math.min(i, sl.length - 1)]; const q = ss ? segPt[ss.index] : -1; segPt[k] = q ?? -1; if (q >= 0) ptSegs[q].push(k); return; }
    if (j != null) p = j;
    segPt[k] = p < n ? p : -1; if (p < n) { if (ptSeg[p] < 0) ptSeg[p] = k; ptSegs[p].push(k); } p++;
  });
  // A point can serve several lines (verse 1 and verse 2 under the same notes): every line with a point owns it.
  const isStart = k => segPt[k] >= 0;
  return { segPt, ptSeg, ptSegs, jumps, isStart };
}
const isLinked = p => { if (!p || p.linked === false) return false; const v = viewsOf(p); return !!(v.lv && v.sv && (v.sv.score.points || []).length); };
/* One timestamp for a linked line and point. In memory the text view and the PDF view each keep their list, and
   every timestamp has an id: a line timing and a point timing with the same id are one timestamp, so changing or moving
   it on one side does the same on the other. Nothing is copied by position.
   - A line that takes its point in order (no "@N") and has no time of its own follows the point's time: via: 1. Such a
     timing is made here each time; it is never saved, exported or written in the text.
   - A new time on a line takes its point along (and the other way round). A time that is replaced this way, and was never
     this line's own, stays in piece.loose with the point it was for (pid), and shows as a conflict until it is settled.
   - A section without words or a line of marks on Auto (weakSeg) never shares its time with its point: each keeps its own.
     A point without a time follows that line's time: via: 1 on the point's side (Dan 2026-12-22, saving must not link them).
   - When a line and a point stop belonging together (a point added in between, a line inserted), both keep their time.
   Ids live only while the song is open. On opening, a linked line and point with equal times become one timestamp. */
let tidN = 0;
const weakSeg = (md, mp, k) => { const sg = md.segs[k]; return !!sg && !!sg.empty && !sg.fin && !mp.jumps.has(k); };
const ownOnly = l => (l || []).filter(a => !a.via);
const bareTimes = l => ownOnly(l).map(({ id, ...a }) => a);
function addLoose(t, pid) { const l = piece.loose || (piece.loose = []); if (!l.some(x => x.t === t && x.pid === pid)) { l.push(pid ? { t, pid } : { t }); l.sort(byT); } }
function forgetTimes() { if (piece) hideProp(piece, '_tb', null); }   // the lists were swapped or restored: nothing in them counts as just changed
function syncTimes(o = {}) {
  const { lv, sv } = viewsOf(piece); compIdx = -2; vCache = null;
  if (lv) tidyGroups(lyricModel(lv.score));
  if (!isLinked(piece)) { for (const v of [lv, sv]) if (v) { const l = viewAnchors(piece, v); if (l.some(a => a.via)) setViewAnchors(piece, v, ownOnly(l)); } return; }
  const md = lyricModel(lv.score), pts = sv.score.points, mp = linkMaps(sv, lv.score, md);
  const was = piece._tb || null, wasT = was || new Map(), pair = piece._pair || new Set();
  const ptIx = new Map(pts.map((q, i) => [q.id, i])), live = viewAnchors(piece, lv), S = ownOnly(viewAnchors(piece, sv));
  const byId = new Map(S.filter(s => s.id).map(s => [s.id, s])), moved = new Set();
  const setT = (a, t) => { if (a.t !== t) { a.t = t; moved.add(a); } };
  // A followed time that was nudged or shifted in the text is the point's time.
  const vias = new Map();
  for (const v of live) if (v.via) { const s = byId.get(v.id); if (s && s.t !== v.t && wasT.get(v.id) !== v.t) setT(s, v.t); vias.set(v.id + ':' + segOf(v, md), v); }
  for (const v of viewAnchors(piece, sv)) if (v.via) { const a = live.find(x => x.id === v.id && !x.via); if (a && a.t !== v.t && wasT.get(v.id) !== v.t) a.t = v.t; }
  const L = ownOnly(live), segAt = new Map(L.map(a => [a, segOf(a, md)]));
  const lk = a => anchorParts(a, md) || '', sk = s => s.parts || '';
  const fresh = new Set();
  for (const a of [...L, ...S]) { if (!a.id) { a.id = 'n' + ++tidN; if (was) fresh.add(a); } else if (was && (wasT.has(a.id) ? wasT.get(a.id) !== a.t : true)) fresh.add(a); }
  // Timestamps on both sides: a change on one side is the change; a line and a point that no longer belong together split.
  const joined = new Set();
  for (const a of L) {
    const s = byId.get(a.id); if (!s) continue;
    if (joined.has(s) || weakSeg(md, mp, segAt.get(a)) || mp.segPt[segAt.get(a)] !== ptIx.get(s.pid)) { pair.delete(a.id); if (s.t !== a.t) { if (wasT.get(a.id) !== a.t) fresh.add(a); else fresh.delete(a); } else { fresh.delete(a); fresh.delete(s); } a.id = 'n' + ++tidN; continue; }
    if (a.t !== s.t) { const lc = wasT.get(a.id) !== a.t, sc = wasT.get(a.id) !== s.t; if (sc && !(lc && o.from !== 'sheet')) a.t = s.t; else s.t = a.t; }
    if (o.from === 'sheet') { if (sk(s) && sk(s) !== (md.timeParts[a.line] || '')) a.parts = sk(s); else delete a.parts; } else if (lk(a)) s.parts = lk(a); else delete s.parts;
    joined.add(a); joined.add(s); fresh.delete(a); fresh.delete(s);
  }
  if (o.relink) for (const a of L) if (o.relink.has(segAt.get(a)) && !joined.has(a)) fresh.add(a);
  // A point used by several lines (or by a repeat) has one time per use: its times go to its lines in text order.
  const key = (p, k) => p + '|' + k, rows = new Map();
  const lineOf = new Map(L.map(a => [a.id, segAt.get(a)])), rest = [];
  const slots = (p, k) => { const kk = key(p, k); if (!rows.has(kk)) rows.set(kk, []); return rows.get(kk); };
  for (const s of [...S].sort(byT)) { const p = ptIx.get(s.pid); if (p == null) continue; if (joined.has(s)) slots(p, sk(s))[mp.ptSegs[p].indexOf(lineOf.get(s.id))] = s; else rest.push([p, s]); }
  for (const [p, s] of rest) { const l = slots(p, sk(s)); let n = 0; while (l[n]) n++; l[n] = s; }
  const ownAt = (k, parts) => L.find(a => segAt.get(a) === k && lk(a) === parts);
  const join = (a, s) => { a.id = s.id; pair.add(s.id); joined.add(a); joined.add(s); };
  const lost = [];
  const drop = new Set(), vs = [];
  // times set on a line
  for (const a of L) {
    if (joined.has(a)) continue;
    const k = segAt.get(a), p = k >= 0 ? mp.segPt[k] : -1; if (!(p >= 0)) continue;
    const list = mp.ptSegs[p], s = (rows.get(key(p, lk(a))) || [])[list.indexOf(k)], q = pts[p], free = s && !joined.has(s);
    if (weakSeg(md, mp, k) && !a.auto) { if (!s) vs.push({ t: a.t, page: q.page, pt: q.pt.slice(), pid: q.id, id: a.id, via: 1, ...(lk(a) ? { parts: lk(a) } : {}) }); continue; }
    if (free && s.t === a.t) { join(a, s); delete a.auto; continue; }
    if (a.auto) { if (free) drop.add(a); continue; }   // the automatic 0:00 start gives way to a point that has a time
    if (free) {
      if (!fresh.has(a) || (fresh.has(s) && o.from === 'sheet')) continue;
      if (!pair.has(s.id)) lost.push([s.t, q.id]);
      setT(s, a.t); join(a, s);
    } else if (!s && (fresh.has(a) || (!pair.has(a.id) && !S.some(x => x.t === a.t && sk(x) === lk(a))))) {
      const n = { t: a.t, page: q.page, pt: q.pt.slice(), pid: q.id, id: a.id }; if (lk(a)) n.parts = lk(a);
      S.push(n); pair.add(a.id); joined.add(a); joined.add(n);
      slots(p, lk(a))[list.indexOf(k)] = n;
    }
  }
  // times set on a point
  const vl = [], late = lv.active && model ? onePassEnd() : Infinity;
  for (const [rk, list] of rows) {
    const cut = rk.indexOf('|'), p = +rk.slice(0, cut), parts = rk.slice(cut + 1);
    list.forEach((s, n) => {
      if (!s || joined.has(s)) return;
      const k = mp.ptSegs[p][n]; if (k == null) return;
      const sg = md.segs[k], tag = parts && parts !== (md.timeParts[sg.line] || '') ? { parts } : {}, a = ownAt(k, parts);
      if (a && !drop.has(a)) {
        if (joined.has(a) || !fresh.has(s) || weakSeg(md, mp, k)) return;
        if (!pair.has(a.id)) lost.push([a.t, s.pid]);
        a.t = s.t; delete a.auto; join(a, s); return;
      }
      if (k >= late && !sg.fin) return;
      if (o.relink?.has(k) && mp.jumps.has(k)) { const c = { t: s.t, line: sg.line, ch: sg.ch, id: s.id, ...tag }; L.push(c); segAt.set(c, k); pair.add(s.id); joined.add(c); joined.add(s); return; }
      const v = vias.get(s.id + ':' + k) || {}; delete v.parts;
      vl.push(Object.assign(v, { t: s.t, line: sg.line, ch: sg.ch, id: s.id, via: 1 }, tag));
    });
  }
  const outL = [...L.filter(a => !drop.has(a)), ...vl].sort(byT), outS = S.sort(byT);
  const all = new Set([...ownOnly(outL), ...outS].map(a => a.t));
  for (const [t, pid] of lost) if (!all.has(t)) addLoose(t, pid);
  for (const l of [outL, outS]) for (const a of l) if (!a.parts) delete a.parts;
  setViewAnchors(piece, lv, outL); setViewAnchors(piece, sv, [...outS, ...vs].sort(byT));
  hideProp(piece, '_tb', new Map([...outS, ...ownOnly(outL)].map(a => [a.id, a.t]))); hideProp(piece, '_pair', pair);
}
function deriveLinked(from) { if (piece) syncTimes({ from }); }
// The number of the point a line stands on.
function linkedPoint(seg) { const { lv, sv } = viewsOf(piece); return linkMaps(sv, lv.score, lv.active && model ? model : lyricModel(lv.score)).segPt[seg] + 1; }
// Conflicts of a text line: its point has another time now, or had one before this line's time took over.
function lineConflicts(a) {
  const { lv, sv } = viewsOf(piece); if (!a || a.via || !isLinked(piece)) return [];
  const md = lv.active && model ? model : lyricModel(lv.score), k = segOf(a, md), mp = linkMaps(sv, lv.score, md), p = mp.segPt[k]; if (!(p >= 0) || weakSeg(md, mp, k)) return [];
  const q = sv.score.points[p], P = anchorParts(a, md) || '', S = viewAnchors(piece, sv).filter(s => !s.via && s.pid === q.id && (s.parts || '') === P), mine = S.find(s => s.id === a.id), used = new Set(viewAnchors(piece, lv).map(x => x.id));
  const out = mine ? [] : S.filter(s => s.t !== a.t && !used.has(s.id)).map(s => ({ n: p + 1, t: s.t, s }));
  if (mine) for (const l of piece.loose || []) if (l.pid === q.id && l.t !== a.t) out.push({ n: p + 1, t: l.t, lo: l });
  return out;
}

/* ---------- Voice parts ---------- */
const PART_NAMES = { S: 'Soprano', A: 'Alto', T: 'Tenor', B: 'Bass', F: 'All parts', P: 'Pronunciation' };
const PART_WORDS = { S: ['soprano', 'sopran', 'sopr', 'sop', 'treble', 's1', 's2'], A: ['alto', 'alt', 'contralto', 'mezzo', 'a1', 'a2'], T: ['tenor', 'tenore', 'ten', 't1', 't2'], B: ['bass', 'basso', 'bas', 'baritone', 'bari', 'b1', 'b2'], F: ['full', 'all', 'tutti', 'satb', 'choir', 'complete', 'everyone', 'together', 'mix'], P: ['pronunciation', 'pronounciation', 'aussprache', 'вимова'] };
const PRON_RE = new RegExp(PART_WORDS.P.join('|'), 'i');
function partOf(name) {
  if (PRON_RE.test(name || '')) return 'P';   // first: "Tenor pronunciation" is not a Tenor track
  const raw = (name || '').toLowerCase(), toks = raw.split(/[^a-z0-9]+/).filter(Boolean);
  for (const k of ['S', 'A', 'T', 'B', 'F']) if (toks.some(t => PART_WORDS[k].includes(t))) return k;
  const br = raw.match(/[\[(]\s*([satb])\s*[\])]/);
  if (br) return br[1].toUpperCase();
  const single = toks.length <= 2 && toks.find(t => /^[satb]$/.test(t));
  return single ? single.toUpperCase() : null;
}
// Part codes: S A T B, divisi S1 S2 A1 … B2, F = Tutti (all parts together, the full mix) and P = pronunciation (the
// words spoken): a track type beside the voices, never opened by itself while the piece has another track.
const PART_CODES = ['S', 'S1', 'S2', 'A', 'A1', 'A2', 'T', 'T1', 'T2', 'B', 'B1', 'B2', 'F', 'P'];
for (const c of 'SATB') for (const n of '12') PART_NAMES[c + n] = PART_NAMES[c] + ' ' + n;
const partName = c => c === 'F' ? 'Tutti' : PART_NAMES[c] || c;
// The same name in the chosen language, for display only (track labels keep the English names above).
const partNameT = c => { const m = /^([SATB])([12])$/.exec(c); return m ? tx(PART_NAMES[m[1]]) + ' ' + m[2] : tx(partName(c)); };
const sortParts = l => [...new Set(l || [])].filter(c => PART_CODES.includes(c)).sort((a, b) => PART_CODES.indexOf(a) - PART_CODES.indexOf(b));
const partsName = l => { l = sortParts(l); return l.length === 1 ? partName(l[0]) : l.map(c => c === 'F' ? 'Tutti' : c).join(' + '); };
// Divisi in a name: "Tenor 1", "T2", "Bass II", "Sopran1" give T1, T2, B2, S1.
function divOf(name) {
  const k = partOf(name); if (!k || k === 'F' || k === 'P') return null;
  const toks = (name || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], m = t.match(/^([a-z]+)([12])$/);
    if (m && (m[1] === k.toLowerCase() || PART_WORDS[k].includes(m[1]))) return k + m[2];
    if (PART_WORDS[k].includes(t) || t === k.toLowerCase()) { const n = toks[i + 1]; const d = n === '1' || n === 'i' ? '1' : n === '2' || n === 'ii' ? '2' : null; if (d) return k + d; }
  }
  return null;
}
// Voice parts named by a track or video name; "T + B" or "S1 + Tutti" (as the app writes them) give several.
function nameParts(name) {
  const n = String(name || '').trim();
  if (/^(?:tutti|[satb][12]?)(?:\s*\+\s*(?:tutti|[satb][12]?))+$/i.test(n)) return sortParts(n.split('+').map(x => { x = x.trim().toUpperCase(); return x === 'TUTTI' ? 'F' : x; }));
  const k = partOf(n); return k ? [divOf(n) || k] : [];
}
// A track's voice parts: chosen in Info › Tracks (an empty list = none), else read from its name.
const trackParts = t => Array.isArray(t?.parts) ? sortParts(t.parts) : nameParts(t ? t.label || stripExt(t.name) : '');
// Tracks in voice order for display: Tutti, then S A T B (divisi after their part), tracks with no part, pronunciation last; ties keep their order.
// The stored order (piece.tracks) is not changed.
const VOICE_ORDER = ['F', 'S', 'S1', 'S2', 'A', 'A1', 'A2', 'T', 'T1', 'T2', 'B', 'B1', 'B2'];
const voiceRank = codes => { if ((codes || []).includes('P')) return VOICE_ORDER.length + 1; const r = (codes || []).map(c => VOICE_ORDER.indexOf(c)).filter(i => i >= 0); return r.length ? Math.min(...r) : VOICE_ORDER.length; };
const byVoice = (list, partsOf = trackParts) => (list || []).map((x, i) => ({ x, i, r: voiceRank(partsOf(x)) })).sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.x);
// The singer's part from Settings, with divisi (e.g. T1) when set.
function myParts() { const my = ls.get('myPart', ''); if (!my) return []; if (my === 'F') return ['F']; const d = ls.get('myDiv', ''); return [d ? my + d : my]; }
// 2: exactly one of mine; 1: same section (Tenor for a Tenor 1 singer, or Tenor 1 for a Tenor); 0: not mine.
function partScore(codes, mine = myParts()) {
  let s = 0;
  for (const c of codes || []) for (const m of mine) { if (c === m) return 2; if (c !== 'F' && m !== 'F' && c[0] === m[0] && (c.length === 1 || m.length === 1)) s = 1; }
  return s;
}
function pickMine(list, codesOf) { const mine = myParts(); if (!mine.length) return undefined; let best, bs = 0; for (const x of list) { const s = partScore(codesOf(x), mine); if (s > bs) { bs = s; best = x; } } return best; }
const trackName = t => t.label || stripExt(t.name);   // as stored: for text format, section lists and matching
// For display: the name "Pronunciation" (stored in English) shows in the app's language.
const trackLabel = t => t.label === PART_NAMES.P ? tx(PART_NAMES.P) : trackName(t);
const isPron = t => trackParts(t).includes('P');
const firstTrack = p => p.tracks.find(t => !isPron(t)) || p.tracks[0];
// Split a file name like "Ave Verum - Bass.mp3" into its voice part (B) and the title without it ("Ave Verum").
// Only a part word at the very start or end is taken off; plain spaces count as a separator only for S/A/T/B words,
// so a title such as "O Come All" keeps its last word.
function splitPartName(name) {
  const base = stripExt(name || '').trim(), k = partOf(base);
  if (!k) return { part: null, title: base };
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = PART_WORDS[k].map(esc).join('|'), sp = k === 'F' ? '' : '\\s';
  let t = base, prev;
  do {
    prev = t;
    t = t.replace(new RegExp(`(?:[_.\\-–—${sp}]+|\\s*[\\[(])\\s*(?:${words})(?:\\s*(?:part|mix|track|only))?\\s*[\\])]?\\s*$`, 'i'), '')
      .replace(new RegExp(`^\\s*[\\[(]?\\s*(?:${words})\\s*[\\])]?(?:[_.\\-–—:${sp}]+)`, 'i'), '').trim();
  } while (t && t !== prev);
  return { part: k, title: t.replace(/[\s_\-–—:]+$/, '').replace(/_/g, ' ').trim() || base };
}
// Short label for a new track: the voice part name when the file name gives one.
const autoLabel = (f, all) => { const k = splitPartName(f.name).part; return k && all.filter(x => splitPartName(x.name).part === k).length === 1 ? PART_NAMES[k] : ''; };

/* ---------- Text editor ("power editor") for a whole piece ---------- */
const PW_EXAMPLE = `# Ave verum corpus
subtitle: Alto

## Tracks
Full: ave-full.mp3
Alto: ave-alto.mp3

## Videos
Soprano: https://youtu.be/xxxxxxxxxxx
Alto: https://youtu.be/yyyyyyyyyyy

## Lyrics
[Verse 1]
0:12 Ave, ave verum corpus | 0:18 natum de Maria virgine
0:31 Vere passum, immolatum

@5 Cujus latus perforatum
Unda fluxit et sanguine`;
// One lyric line (or "|" half): optional time and/or @N in front, kept out of the stored text.
function parseLyricLines(lyr) {
  const r = { text: '', breaks: [], anchors: [], links: [], parts: [] };
  const LEAD = new RegExp(String.raw`^\s*(?:[-*•]\s*)?[\[(]?` + TS + String.raw`[\])]?(?:\s*[-–—:.,]\s*|\s+|$)`);
  // "T+B=0:12.4": a time for some voice parts only (raw text view).
  const PLEAD = new RegExp(String.raw`^\s*([SATB](?:\+?[SATB]){0,3})=` + TS + String.raw`(?:\s+|$)`);
  const LINKS = /^\s*((?:@(?:\d{1,3}|-)(?:\s+|$))+)/;
  const okTs = x => !x.split(':').slice(1).some(y => +y >= 60);
  const codes = s => {
    const c = { ts: [], pts: [], pn: [] }; let m, guard = 0;
    while (guard++ < 16) {
      if ((m = s.match(LEAD)) && okTs(m[1]) && m[0].length) { c.ts.push(Math.round(tsToMs(m[1]))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(PLEAD)) && okTs(m[2])) { c.pts.push([normParts(m[1]), Math.round(tsToMs(m[2]))]); s = s.slice(m[0].length); continue; }
      if ((m = s.match(LINKS))) { c.pn.push(...m[1].match(/\d+|-/g).map(x => x === '-' ? 0 : +x)); s = s.slice(m[0].length); continue; }
      break;
    }
    c.rest = s; c.any = c.ts.length + c.pts.length + c.pn.length > 0; return c;
  };
  const put = (c, li, ch) => {
    for (const t of c.ts) r.anchors.push({ t, line: li, ch });
    for (const [parts, t] of c.pts) r.anchors.push({ t, line: li, ch, parts });
    for (const n of c.pn) r.links.push({ point: n, line: li, ch });
  };
  const lines = lyr.map((line, li) => {
    if (lineKind(line)) return line.trim();
    const timeable = x => ['label', 'marks'].includes(lineKind(x)?.type);
    // "0:05 [Intro]": the time (or @N) of a section with no words, which is timed on its label line.
    { const c = codes(line); let rest = c.rest, m;
      if (!c.any && (m = rest.match(TS_END)) && okTs(m[1]) && timeable(rest.slice(0, m.index))) { c.ts.push(Math.round(tsToMs(m[1]))); c.any = true; rest = rest.slice(0, m.index); }
      if (c.any && timeable(rest)) { put(c, li, 0); return rest.trim(); } }
    // "words |" at the end: the next line goes on from this one (soft break on two lines); the "|" stays in the text.
    const je = joinEnd(line), joined = je != null; if (joined) line = line.slice(0, je);
    const parts = line.split('|'); let s = '';
    parts.forEach((part, k) => {
      // "[TB] 0:12 words", "[#17] @3 words": codes may also stand after or between the directives a line starts with.
      const c = codes(part); let m, pre = '', p = c.rest;
      for (let rest = p, tags = ''; (m = rest.match(/^\s*(\[([^\[\]\n]+)\])\s+/)) && (markOf(m[2]) || (k === 0 && voiceOf(m[2].trim())));) {
        tags += m[1] + ' '; const c2 = codes(rest.slice(m[0].length)); rest = c2.rest;
        if (c2.any) { for (const q of ['ts', 'pts', 'pn']) c[q].push(...c2[q]); c.any = true; pre = tags; p = rest; }
      }
      part = p;
      if (!c.any && parts.length === 1 && (m = part.match(TS_END)) && okTs(m[1])) { c.ts.push(Math.round(tsToMs(m[1]))); c.any = true; part = part.slice(0, m.index); }
      part = k === 0 && !c.any ? part.replace(/\s+$/, '') : part.trim();
      if (pre) part = (pre + part).trim();
      if (!part.trim()) return;
      if (s) { s += ' '; r.breaks.push([li, s.length]); }
      const st = s.length + Math.max(0, part.search(/\S/));
      r.parts.push([li, k]);
      put(c, li, st);
      s += part;
    });
    return joined && s ? s + ' |' : s;
  });
  r.text = lines.join('\n');
  r.anchors.sort((a, b) => a.t - b.t);
  return r;
}
// In written text a section without words has a line "—" that carries its time and point: "[Intro]" then "0:05 —"
// (or its first bar or key line does: "0:05 [#1]"). The app keeps them on the section's own line, so they go there before
// the text is read: "0:05 [Intro]". old: the model of the text before the change. In a section that had no words then,
// what stands before the first words typed also goes to the label; applyRawText moves it on to those words.
function foldDashes(rows, old) {
  const CODES_RE = new RegExp(String.raw`^\s*(?:(?:(?:[SATB](?:\+?[SATB]){0,3}=)?` + TS + String.raw`|@(?:\d{1,3}|-))(?=\s|$)\s*)*`);
  const cut = x => { const c = x.match(CODES_RE)[0]; return [c.trim(), x.slice(c.length).trim()]; };
  const p = rows.map(cut), kind = i => lineKind(p[i][1])?.type, out = rows.slice(), drop = new Set(), nth = new Map(), was = new Map();
  if (old) { const n = new Map(); for (let li = 0; li < old.realCount; li++) if (old.labels[li]) { const t = old.lines[li].trim(), k = n.get(t) || 0; n.set(t, k + 1); was.set(t + '\n' + k, old.emptySec.has(li)); } }
  for (let i = 0; i < rows.length; i++) {
    if (kind(i) !== 'label') continue;
    const t = p[i][1], n = nth.get(t) || 0; nth.set(t, n + 1);
    const empty = was.get(t + '\n' + n); if (empty === false) continue;   // it had words: a "—" there is one of its lines
    let e = i + 1; while (e < rows.length && kind(e) !== 'label') e++;
    let dash = -1, word = -1, mark = -1;
    for (let j = i + 1; j < e; j++) {
      const x = p[j][1]; if (!x && !p[j][0]) continue;
      if (dash < 0 && x === '—') { dash = j; continue; }
      if (empty && dash < 0 && word < 0 && /^—\s+\S/.test(x)) { p[j][1] = x.replace(/^—\s+/, ''); out[j] = (p[j][0] ? p[j][0] + ' ' : '') + p[j][1]; }
      const k = kind(j); if (!k && word < 0) word = j;
      if (k === 'marks' && !lineKind(p[j][1]).setOnly && mark < 0 && word < 0) mark = j;
    }
    if (word >= 0 && !empty) continue;
    const has = !!p[i][0]; let c = '';
    if (dash >= 0) { drop.add(dash); c = p[dash][0]; }
    if (!c && !has) { const j = word >= 0 ? word : mark; if (j >= 0 && p[j][0] && (j === word || [...p[j][1].matchAll(MARK_RE)].some(x => ['bar', 'key'].includes(markOf(x[1])?.k)))) { c = p[j][0]; out[j] = p[j][1]; } }
    if (c && !has) out[i] = c + ' ' + t;
  }
  return out.filter((_, i) => !drop.has(i));
}
function fmtTs(ms) {
  const ds = Math.round(ms / 100), s = Math.floor(ds / 10), dec = ds % 10;
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0') + (dec ? '.' + dec : '');
}
// A trim time to the millisecond, no trailing zeros: 2:10, 2:10.5, 2:10.537 (fmtTs rounds to tenths).
function fmtMs(ms) {
  ms = Math.max(0, Math.round(ms || 0)); const s = Math.floor(ms / 1000), r = ms % 1000;
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0') + (r ? ('.' + String(r).padStart(3, '0')).replace(/0+$/, '') : '');
}
// Playhead time with hundredths: 1:23.45
const fmtCs = ms => { ms = Math.max(0, ms || 0); const m = Math.floor(ms / 60000); return m + ':' + ((ms - m * 60000) / 1000).toFixed(2).padStart(5, '0'); };
function parsePower(src) {
  const r = { title: '', part: '', videos: [], bad: [], tracks: [], text: '', breaks: [], anchors: [], links: [] };
  const lyr = []; let inLyrics = false, sec = null;
  const parseTrackLine = t => { let m; if ((m = t.replace(/^[-*•]\s*/, '').match(/^(.*?)\s*[:–—]\s+(.+)$/))) r.tracks.push({ label: m[1].trim(), file: m[2].trim() }); else r.tracks.push({ label: '', file: t.replace(/^[-*•]\s*/, '') }); };
  const addVideo = t => {
    const um = t.match(/((?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be|youtube\.com)\/\S+)/i), id = um && youtubeId(um[1]);
    if (!id) { r.bad.push(t); return; }
    if (r.videos.some(v => v.id === id)) return;
    const name = t.replace(um[1], '').replace(/^[\s\-*•]+/, '').replace(/[\s:–—\-|]+$/, '').trim();
    r.videos.push({ kind: 'youtube', id, url: /^https?:/i.test(um[1]) ? um[1] : 'https://' + um[1], name: name || 'Video ' + (r.videos.length + 1) });
  };
  for (const raw of (src || '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = raw.trim(); let m;
    if ((m = t.match(/^##\s*(.*)$/))) {
      const n = m[1].toLowerCase();
      sec = /timing/.test(n) ? 'timings' : /video|link|youtube/.test(n) ? 'videos' : /track|audio|file|mp3|recording/.test(n) ? 'tracks' : 'lyrics';
      continue;
    }
    if (!r.title && !sec && !inLyrics && (m = t.match(/^#\s*(.+)$/))) { r.title = m[1].trim(); continue; }
    if (!inLyrics && sec !== 'lyrics' && (m = t.match(/^(?:subtitle|part|voice(?: part)?)\s*:\s*(.*)$/i))) { r.part = m[1].trim(); continue; }
    if (sec === 'timings') continue;   // read by applyTimings
    if (sec === 'videos') { if (t) addVideo(t); continue; }
    if (sec === 'tracks') r.tracksSec = true;
    if (sec === 'tracks' && (m = t.match(/^[-*•]?\s*(?:play order|order|segments|repeat)\s*:\s*(.*)$/i))) { const l = parsePlayOrder(m[1]); if (r.tracks.length) r.tracks[r.tracks.length - 1].segments = l; else r.segments = l; continue; }
    if (sec === 'tracks' && t) { const ov = /\(\s*one verse\s*\)\s*$/i.test(t); const t2 = t.replace(/\s*\(\s*one verse\s*\)\s*$/i, ''); const n0 = r.tracks.length; parseTrackLine(t2); if (r.tracks.length > n0 && ov) r.tracks[n0].oneVerse = true; continue; }
    if (sec === 'tracks') { if (t && (m = t.replace(/^[-*•]\s*/, '').match(/^(.*?)\s*[:–—]\s+(.+)$/))) r.tracks.push({ label: m[1].trim(), file: m[2].trim() }); else if (t) r.tracks.push({ label: '', file: t.replace(/^[-*•]\s*/, '') }); continue; }
    if (sec === 'lyrics') { lyr.push(raw.replace(/\s+$/, '')); continue; }
    // older format, no ## sections: YouTube lines anywhere, the rest is lyrics
    if (!inLyrics && !t) continue;
    if (/(?:youtu\.be\/|youtube\.com\/)/i.test(t)) { addVideo(t); continue; }
    inLyrics = true; lyr.push(raw.replace(/\s+$/, ''));
  }
  while (lyr.length && !lyr[0].trim()) lyr.shift();
  while (lyr.length && !lyr[lyr.length - 1].trim()) lyr.pop();
  Object.assign(r, parseLyricLines(foldDashes(lyr)));
  return r;
}
// "Play order: 0:00–2:10 ×2, 0:00–end": ranges of the audio file, played one after another.
function parsePlayOrder(txt) {
  const T = String.raw`(\d{1,2}(?::\d{1,2}){1,2}(?:\.\d{1,3})?)`, re = new RegExp(String.raw`^${T}?\s*(?:[-–—]|to)?\s*(?:${T}|end)?\s*(?:[x×*]\s*(\d{1,2}))?$`, 'i'), out = [];
  for (const it of txt.split(/[,;]/).map(x => x.trim()).filter(Boolean)) {
    const m = it.match(re); if (!m) continue;
    const seg = { from: m[1] ? Math.round(tsToMs(m[1])) : 0 }; if (m[2]) seg.to = Math.round(tsToMs(m[2]));
    for (let k = 0; k < Math.min(+(m[3] || 1), 20); k++) out.push({ ...seg });
  }
  return cleanSegments(out) || [];
}
const playOrderText = list => list.map(s => fmtMs(s.from) + '–' + (s.to != null ? fmtMs(s.to) : 'end')).join(', ');
function pieceToPower(p) {
  const out = ['# ' + p.title];
  if (p.part) out.push('subtitle: ' + p.part);
  if (p.tracks.length) {
    out.push('', '## Tracks');
    const po = t => realSegs(t.segments) && !hasFileRows(t) ? playOrderText(t.segments) : '', same = p.tracks.length > 1 && p.tracks.every(t => po(t) === po(p.tracks[0]));
    if (same && po(p.tracks[0])) out.push('Play order: ' + po(p.tracks[0]));
    for (const t of p.tracks) { out.push(`${trackName(t)}: ${t.name}${t.oneVerse ? ' (one verse)' : ''}`); if (!same && po(t)) out.push('Play order: ' + po(t)); }
  }
  if (getVideos(p).length) { out.push('', '## Videos'); for (const v of getVideos(p)) { const tr = v.track && p.tracks.find(t => t.id === v.track); out.push(`${tr ? trackName(tr) : v.name}: ${v.url || ytUrl(v.id)}`); } }
  const lv = lyricsView(p);
  if (lv) {
    out.push('', '## Lyrics');
    const md = lyricModel(lv.score), linkAt = new Map(), own = new Map();
    for (const l of lv.score.links || []) { const k = segOf(l, md); if (k >= 0 && l.point >= 0) linkAt.set(k, l.point); }
    if (!lv.score.links && isLinked(p)) for (const [k, i] of linkMaps(viewsOf(p).sv, lv.score, md).jumps) linkAt.set(k, i + 1);   // older songs keep the link on the point
    for (const a of ownOnly(lv.anchors).sort(byT)) { const k = segOf(a, md); if (k >= 0 && !(a.auto && a.t === 0)) own.set(k, (own.get(k) || '') + (a.parts ? a.parts.split('').join('+') + '=' : '') + fmtTs(a.t) + ' '); }
    // Each line's own times ("T+B=0:12" for some parts), then "@N" / "@-". A line that follows its point has neither: see “## Timings”.
    const codesOf = k => (own.get(k) || '') + (linkAt.has(k) ? (linkAt.get(k) ? '@' + linkAt.get(k) : '@-') + ' ' : '');
    const LEADX = new RegExp(String.raw`^\s*[\[(]?` + TS + String.raw`[\])]?\s*`);
    md.lines.forEach((line, li) => {
      if (li >= md.realCount) return;
      if (md.emptySec.has(li)) { out.push(line.trim()); if (!md.ebar.has(li)) out.push(codesOf(md.lineSegs[li][0].index) + '—'); return; }
      if (md.ebarOf.has(li)) { out.push(codesOf(md.lineSegs[md.ebarOf.get(li)][0].index) + line.trim()); return; }
      if (md.labels[li] || md.lineSegs[li][0]?.mark) {
        const es = md.lineSegs[li][0]; out.push((es ? codesOf(es.index) : '') + line.trim()); return;
      }
      if (md.marks[li]) { out.push(line.trim()); return; }
      const segs = md.lineSegs[li];
      if (!segs.length) { out.push(''); return; }
      let s = line.slice(0, segs[0].ch);
      segs.forEach((seg, k) => {
        let txt = line.slice(seg.ch, seg.end).replace(/\s+$/, '').replace(LEADX, '');
        if (segs.length === 1) { const e = txt.match(TS_END); if (e) txt = txt.slice(0, e.index); }
        s += (k ? ' | ' : '') + codesOf(seg.index) + txt;
      });
      out.push(s);
    });
  }
  if (p === piece) { const t = timingsText(); if (t) out.push('', T_HEAD, t); }
  return out.join('\n');
}
function powerSheet(existing, lyricsOnly) {
  const ta = h('textarea', { id: 'pwText', class: 'pw-ta', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: lyricsOnly ? '[Verse 1]\n0:12 First line\nSecond line' : PW_EXAMPLE });
  // Lyrics only: the rest of the piece's text stays as it is, hidden.
  const full = existing ? pieceToPower(existing) : '', cut = full.indexOf('\n## Lyrics\n');
  const src0 = v => lyricsOnly ? head + '\n\n## Lyrics\n' + v : v;
  const head = !lyricsOnly ? '' : cut >= 0 ? full.slice(0, cut) : full.replace(/\s+$/, '');
  ta.value = !lyricsOnly ? full : cut >= 0 ? full.slice(cut + '\n## Lyrics\n'.length) : '';
  const full0 = splitTimings(ta.value), r0 = parsePower(src0(ta.value));
  const src = () => lyricsOnly ? head + '\n\n## Lyrics\n' + ta.value : ta.value;
  const prev = h('div', { class: 'pw-prev', 'aria-live': 'polite' });
  const err = h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const draw = () => {
    const r = parsePower(src()); prev.textContent = '';
    if (!ta.value.trim()) { prev.append(h('span', { class: 'muted small' }, tx('A preview of the piece appears here as you type.'))); return r; }
    prev.append(h('h3', { text: r.title || tx('No title yet') }));
    if (!r.title) prev.append(h('span', { class: 'warn' }, tx('Start with a title line, like “# Ave verum corpus”.')));
    if (r.part) prev.append(h('span', { class: 'muted small', text: tx('Subtitle: {part}', { part: r.part }) }));
    if (r.videos.length) prev.append(h('div', { class: 'pw-vids' }, r.videos.map(v => h('span', { class: 'pw-vid', text: '▶ ' + v.name }))));
    for (const b of r.bad) prev.append(h('span', { class: 'warn', text: tx('Not a YouTube video link: {b}', { b }) }));
    if (r.tracks.length) prev.append(h('div', { class: 'pw-vids' }, r.tracks.map(t => { const ok = !existing || existing.tracks.some(x => x.name === t.file || stripExt(x.name) === stripExt(t.file)); return h('span', { class: ok ? 'pw-vid' : 'pw-vid warn', text: (ok ? '♪ ' : '⚠ ') + (t.label || t.file) + (ok ? '' : ' · ' + tx('file not in this piece')) }); })));
    const exSv = existing && viewsOf(existing).sv, nPts = (exSv?.score.points || []).length;
    if (r.links.some(l => l.point > 0) && !nPts) prev.append(h('span', { class: 'warn', text: tx('Lines marked @N link to score points, but this piece has no numbered points yet.') }));
    if (r.text.trim()) {
      const md = lyricModel({ text: r.text, breaks: r.breaks }), at = new Map(r.anchors.map(a => [a.line + ':' + a.ch, a.t]));
      // times that lines get from the score (in order, @N jumps)
      let viaPt = null;
      if (nPts && existing.linked !== false) {
        const mp = linkMaps(exSv, { links: r.links }, md), pts = exSv.score.points, sAn = (exSv.active ? existing.anchors : existing.alt?.anchors) || [];
        const tOf = new Map(); for (const a of sAn) if (a.pid && !tOf.has(a.pid)) tOf.set(a.pid, a.t);
        viaPt = md.segs.map((sg, k) => { const i = mp.segPt[k]; return i >= 0 && sg.with == null ? { n: i + 1, t: mp.isStart(k) ? tOf.get(pts[i].id) : null, jump: mp.jumps.has(k), start: mp.isStart(k) } : null; });
      }
      const box = h('div', { class: 'pw-lines' }); let nTimed = 0;
      md.order.forEach(li => {
        if (md.labels[li]) { box.append(h('div', { class: 'psect' }, ...sectBody(md, li)));
          const es = md.lineSegs[li][0]; if (!es) return;
          const t = at.get(li + ':0'); if (t != null) nTimed++;
          box.append(h('div', { class: 'pl' }, h('span', { class: 'ps' }, t != null ? h('span', { class: 'pt', text: fmtTs(t) }) : null, h('span', { class: 'eline', 'aria-label': tx('No words') }, '—'))));
          return; }
        if (md.marks[li]) { const r = markRow(md.lines[li], false, md.virt.has(li), null, null, false, noteOffAt(md, li)); if (r) box.append(r); return; }
        const segs = md.lineSegs[li];
        if (!segs.length) { box.append(h('div', { class: 'gapl' })); return; }
        box.append(h('div', { class: 'pl' + (md.virt.has(li) ? ' virt' : '') }, segs.map(sg => {
          const t = at.get(li + ':' + sg.ch), v = viaPt?.[sg.index];
          let chip = null;
          if (v?.start) { chip = h('span', { class: 'pt' + (v.jump ? '' : ' auto'), text: `@${v.n}` + (v.t != null ? ' · ' + fmtTs(v.t) : '') }); if (v.t != null) nTimed++; }
          else if (t != null) { chip = h('span', { class: 'pt', text: fmtTs(t) }); nTimed++; }
          else if (sg.with != null) chip = null;
          else if (v) chip = h('span', { class: 'pt auto', text: tx('on @{n}', { n: v.n }) });
          else if (viaPt) chip = h('span', { class: 'pt auto', text: '@-' });
          return h('span', { class: 'ps' }, chip, sg.text);
        })));
      });
      prev.append(h('span', { class: 'muted small', text: txn('{n} lyric lines and parts, {nTimed} with a time', md.segs.filter(x => !x.empty).length, { nTimed }) + (viaPt ? ' ' + tx('(from the score points)') : '') }), box);
    } else prev.append(h('span', { class: 'muted small' }, tx('No lyrics yet.')));
    return r;
  };
  hashInBox(ta);
  let tmr; ta.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(draw, 150); });
  draw();
  const save = h('button', { class: 'btn primary', onclick: async () => {
    const r = parsePower(src());
    if (!r.title) { err.textContent = tx('Add a title line at the top, like “# Ave verum corpus”.'); return; }
    if (r.bad.length) { err.textContent = tx('Fix or remove the lines marked as not a YouTube link.'); return; }
    const score = r.text.trim() ? { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links } : null;
    if (!existing) {
      const p = { id: uid(), title: r.title, part: r.part, created: Date.now(), updated: Date.now(), tracks: [], score, anchors: r.anchors, mapTrack: null };
      if (r.videos.length) p.videos = r.videos;
      await idb.put('pieces', p); closeSheet(); await openPiece(p.id);
      toast(r.anchors.length ? txn('Created “{title}” with {n} timings.', r.anchors.length, { title: p.title }) : tx('Created “{title}”.', { title: p.title }));
      return;
    }
    pushUndo();
    piece.title = r.title; piece.part = r.part;
    const oldV = getVideos(piece);
    for (const t of r.tracks) { const x = piece.tracks.find(y => y.name === t.file || stripExt(y.name) === stripExt(t.file)); if (x) { t.x = x; if (t.label && t.label !== stripExt(x.name)) x.label = t.label; else delete x.label; if (t.oneVerse) x.oneVerse = true; else delete x.oneVerse; } }
    if (r.tracksSec) for (const x of piece.tracks) {
      const l = r.tracks.find(t => t.x === x)?.segments || r.segments;
      // A play order with appended files isn't written in the text: it stays as set in the track.
      if (realSegs(l)) x.segments = l; else if (!hasFileRows(x)) delete x.segments;
    }
    // A video keeps its track; a new one goes with the track of the same voice part.
    for (const v of r.videos) { const o = oldV.find(y => y.id === v.id), tr = piece.tracks.find(t => trackName(t).toLowerCase() === (v.name || '').toLowerCase()); if (tr) v.track = tr.id; else if (o?.track && piece.tracks.some(t => t.id === o.track)) v.track = o.track; }
    if (r.videos.length) piece.videos = r.videos; else delete piece.videos;
    applySegs();
    { const nt = splitTimings(ta.value); if (nt.rows && nt.rows.join('\n') !== (full0.rows || []).join('\n') && applyTimings(nt.rows)) undoStack.pop(); }
    const lv = lyricsView(piece);
    const svv = viewsOf(piece).sv;
    if (svv && !(lv && !lv.score.links)) for (const q of svv.score.points || []) delete q.seg;
    if (r.links.length) piece.linked = true;
    const sameText = lv && JSON.stringify([r.text, r.breaks, r.links, r.anchors]) === JSON.stringify([r0.text, r0.breaks, r0.links, r0.anchors]);
    if (sameText) { /* only other parts of the song were edited: the text, its times and links stay exactly as they are */ }
    else if (score) {
      if (lv) {
        const oldReal = lyricModel(lv.score).realCount, newReal = lyricModel(score).realCount;
        const keepV = (lv.anchors || []).filter(a => !a.via && (a.line >= oldReal || a.line === END_LINE)).map(a => a.line === END_LINE ? a : { ...a, line: a.line - oldReal + newReal }), text0 = lv.score.text;
        lv.score.text = score.text; lv.score.breaks = score.breaks; lv.score.links = score.links;
        // A time that still reads the same keeps its exact milliseconds (and stays the same timestamp).
        const lmap = lineMap(text0.split('\n'), score.text.split('\n')), from = new Map(); lmap.forEach((j, i) => { if (j >= 0) from.set(j, i); });
        const exact = r.anchors.map(a => { const o = ownOnly(lv.anchors).find(x => x.line === from.get(a.line) && (x.parts || '') === (a.parts || '') && fmtTs(x.t) === fmtTs(a.t)); return o ? { ...a, t: o.t, id: o.id } : a; });
        const an = [...exact, ...keepV].sort((a, b) => a.t - b.t);
        if (lv === piece.alt) piece.alt.anchors = an; else piece.anchors = an;
      }
      else if (!piece.score) { piece.score = score; piece.anchors = r.anchors; }
      else piece.alt = { score, anchors: r.anchors };
    } else if (lv && lv.score === piece.score) { if (piece.alt) switchView(true); else { piece.score = null; piece.anchors = []; } }
    else if (lv) delete piece.alt;
    if (!sameText && isLinked(piece)) {
      const v2 = viewsOf(piece), md2 = lyricModel(v2.lv.score), was = new Set(r0.links.map(l => l.line + ':' + l.ch + ':' + l.point));
      syncTimes({ from: r.anchors.length ? 'lyrics' : 'sheet', relink: new Set(r.links.filter(l => !was.has(l.line + ':' + l.ch + ':' + l.point)).map(l => segOf(l, md2)).filter(k => k >= 0)) });
    }
    vCache = null;
    await savePiece(true); closeSheet();
    $('#pTitle').textContent = piece.title;
    await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); renderTracks(); curIdx = -2; tick(); highlight(true);
    toast(tx('Saved. Undo in Sync undoes timing changes.')); dropLateVerseTimings();
  } }, existing ? tx('Save changes') : tx('Create piece'));
  openSheet(lyricsOnly ? tx('Edit lyrics') : existing ? tx('Edit as text') : tx('New piece from text'),
    h('details', { class: 'pw-help' }, h('summary', null, tx('How the format works')),
      h('pre', { text: PW_EXAMPLE }),
      h('ul', { class: 'small', style: 'margin:0;padding-left:1.2em' },
        h('li', null, tx('“# ” is the title. “subtitle:” adds a line under it (optional).')),
        h('li', null, tx('“## Tracks”: the audio files of the piece, with the voice part before each (“Alto: alto.mp3”). “Play order: 0:00–2:10 ×2, 0:00–1:05” under a track repeats parts of its audio one after another (above all the tracks: every track the same way); timings follow that joined order.')),
        h('li', null, tx('“## Videos”: one YouTube link per line, with the voice part before it. A link named like a track goes with that track.')),
        h('li', null, tx('“## Lyrics”: the words. Empty lines only add space. “[Verse 2]” or “[Chorus]” on its own line names a section.')),
        h('li', null, tx('A section name with no words under it (“[Chorus]” again) repeats the words of the one before. Give its first line a time and the other lines take the same gaps. “[Chorus] [=]” keeps the same times, so Next skips its lines; “[Chorus] [= Chorus 1]” says which one it repeats.')),
        h('li', null, tx('Section names show in each singer’s language: [Verse 2], [Strophe 2] and [Куплет 2] are the same. “[Gloria = G]” gives a section its own short name on the section tabs.')),
        h('li', null, tx('“[#A]” on its own line is a rehearsal section A (a boxed letter, “A” on the tabs). “[Pitch: D]” (or [Ton: D], [Тон: D]) gives the starting note or chord; add “| Bass, Tenor” for some tracks only.')),
        h('li', null, tx('“[Key: G]” (or [Tonart: G], [Тональність: G]) shows the key; a later one marks a key change, on its own line, after a section name (“[Verse 3] [Key: A]”) or inside a line.')),
        h('li', null, tx('Every tag is “[name: value]”: [Section: Gloria], [Voice: T+B], [Bar: 17], [Mark: B], [Key: G], [Pitch: D], [Dynamic: mf], [Direction: softly], [Note: …], [Same: Chorus 1], [Last: 8s], [Short: Gl], [Tracks: Bass]. The short forms below mean the same. Tags at the start of a line can stand in any order.')),
        h('li', null, tx('Notes in several languages: “[! Softer] [!de Leiser]” (or “[Note.de: Leiser]”). Each singer sees the note in the app’s language, else the one without a language.')),
        h('li', null, tx('A section line can carry marks after the name: “[Verse 2] [! Goes up a tone] [m.33] [#B]”.')),
        h('li', null, tx('“[Interlude] [last 8s]”: in practice, the section without words gets a button that plays its last 8 seconds (Settings › Advanced sets the default, 5 s). “[last off]” hides the button.')),
        h('li', null, tx('Marks change no timing: [#17] or [m.17] bar number (shown in the left margin; typing #17 and a space writes it), [mf] [p] dynamics, [cresc.] [rit.] [a tempo], [↑] [↓], [~ any direction] in italics. Words like [hum] or [slower] work inside a line.')),
        h('li', null, tx('“[! Verse 2 goes up]” (or “[Note: …]”) shows a note to the singers. On its own line it is a note box; inside a line a small note.')),
        h('li', null, tx('“[Starting pitches | Bass, Tenor]”: a section only for those tracks (track names or voice parts). Singers on other tracks don’t see it. In Edit, the ♪ chip next to a section picks the tracks.')),
        h('li', null, tx('A time like 0:12 or [1:02:10] at the start of a line sets when it starts. Times are taken out of the text when you save and kept as the piece’s timings.')),
        h('li', null, tx('“|” splits a long line into two highlighted parts. A time after it times the second part.')),
        h('li', null, tx('With a score: each lyric line takes the next score point in order. “@5” at the start of a line jumps to point 5; lines after it continue from there. “@-” marks a line with no point of its own: it keeps its own timing and the score stays on the point before.')),
        h('li', null, tx('Voice parts: “[T+B] And the waters rise” marks one line for tenors and basses. “[S+A]” (or [T], [Alto]…) on its own line marks the lines below it, until “[All]”, an empty line or a new section. Only those singers follow the timings of those lines.')),
        h('li', null, tx('A labelled verse with no timings left reuses the timings of the verse before it, so one recorded verse can be practised with every verse’s words.')))),
    h('div', { class: 'field' }, h('label', { for: 'pwText' }, tx('Piece as text')), ta),
    h('span', { class: 'lbl2' }, tx('Preview')), prev,
    existing?.tracks.length ? h('p', { class: 'muted small', style: 'margin:0' }, tx('Audio files stay as they are. Add or remove them from the ⋯ menu.')) : null,
    err, h('div', { class: 'actions' }, save));
}

/* ---------- Pasted timestamps (YouTube comment style) and YouTube links ---------- */
const TS = String.raw`((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?)`;
const TS_START = new RegExp(String.raw`^\s*(?:[-*•]\s*)?[\[(]?` + TS + String.raw`[\])]?(?=\s|$|[-–—:|.,])`);
const TS_END = new RegExp(String.raw`\s[\[(]?` + TS + String.raw`[\])]?\s*$`);
const TS_LEAD = new RegExp(String.raw`^([\[(]?)` + TS + String.raw`([\])]?)(?=\s|$)`);
// A time typed in a box: "2:10", "2:10.5", "1:02:10"; also "2.10.5" / "2 10" / "2,5" (phone keyboards) and plain seconds ("130"). Returns ms or null.
function typedMs(v) {
  v = String(v || '').trim().replace(/,/g, '.').replace(/\s*[;\s]\s*/g, ':');
  if (!v.includes(':') && /^\d{1,2}\.\d{1,2}\.\d{1,3}$/.test(v)) v = v.replace('.', ':');
  if (/^\d{1,4}(?:\.\d{1,3})?$/.test(v)) return Math.round(parseFloat(v) * 1000);
  if (!/^\d{1,2}(?::\d{1,2}){1,2}(?:\.\d{1,3})?$/.test(v)) return null;
  return Math.round(tsToMs(v));
}
function tsToMs(s) { const p = s.split(':').map(Number); let sec = 0; for (const n of p) sec = sec * 60 + n; return sec * 1000; }
function parseTimestamps(text) {
  const out = [];
  (text || '').replace(/\r\n?/g, '\n').split('\n').forEach((line, i) => {
    const m = line.match(TS_START) || line.match(TS_END);
    if (!m) return;
    const parts = m[1].split(':'); if (parts.slice(1).some(x => +x >= 60)) return;
    out.push({ t: tsToMs(m[1]), line: i, ch: line.search(/\S/) });
  });
  return out.sort((a, b) => a.t - b.t);
}
function youtubeId(url) {
  url = (url || '').trim(); if (!url) return null;
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{11})/i);
  return m ? m[1] : null;
}
const ytUrl = (id, ms) => `https://www.youtube.com/watch?v=${id}` + (ms > 0 ? `&t=${Math.floor(ms / 1000)}s` : '');
const getVideos = p => p ? (p.videos || (p.video ? [p.video] : [])) : [];
const videoOnly = () => !!(piece && getVideos(piece).length && !piece.tracks.length);
function curVideo() { const v = getVideos(piece), tv = !videoOnly() && v.find(x => x.track && x.track === activeTrack); if (tv) return tv; return v.find(x => x.id === piece.activeVideo) || pickMine(v, x => nameParts(x.name)) || v.find(x => !nameParts(x.name).includes('P')) || v[0]; }
function videosToText(vs) { return vs.map(v => (v.name ? v.name + ' ' : '') + (v.url || ytUrl(v.id))).join('\n'); }
function parseVideoLines(text) {
  const out = [], bad = [];
  for (const raw of (text || '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/(https?:\/\/\S+|(?:www\.|m\.)?youtu(?:\.be|be\.com)\/\S+)/i);
    const id = youtubeId(m ? m[1] : line);
    if (!id) { bad.push(line); continue; }
    const name = (m ? line.replace(m[1], '') : '').replace(/[\s:–—-]+$/, '').replace(/^[\s:–—-]+/, '').trim();
    if (!out.some(v => v.id === id)) out.push({ kind: 'youtube', id, url: m ? m[1] : ytUrl(id), name: name || 'Video ' + (out.length + 1) });
  }
  return { videos: out, bad };
}
function applyTextTimestamps(quiet) {
  if (piece?.score?.kind !== 'lyrics') return 0;
  const found = parseTimestamps(piece.score.text);
  if (!found.length) return 0;
  pushUndo(); piece.anchors = found; deriveLinked(); savePiece(); curIdx = -2;
  if (!quiet) toast(txn('Found {n} timestamps in the text. Timings set from them.', found.length), 4000);
  return found.length;
}
let ytMs = 0, ytLabel = '';
function setYtLink(ms, label) {
  ytMs = ms; ytLabel = label;
  $('#ytName').textContent = getVideos(piece).length > 1 ? curVideo().name : 'YouTube';
  const a = $('#ytLink'); a.href = ytUrl(curVideo().id, ms);
  a.textContent = ms > 0 ? tx('Open in YouTube at {time}', { time: fmt(ms) }) : tx('Open in YouTube');
  $('#ytMsg').textContent = label || tx('Tap a line to choose where to start.');
}

/* ---------- Library ---------- */
// Several redraws can overlap (a download finishing while the library redraws): only the latest one fills the list.
let libGen = 0;
async function renderLibrary() {
  const gen = ++libGen, list = $('#pieceList');
  const pieces = (await idb.all('pieces')).sort((a, b) => Math.max(b.used || 0, b.updated || 0) - Math.max(a.used || 0, a.updated || 0));
  const media = new Map((await idb.all('media')).map(m => [m.id, m]));
  if (gen !== libGen) return false;
  list.textContent = '';
  if (!pieces.length) list.append(h('li', { class: 'empty' }, tx('No pieces yet. Tap New piece to add a practice track and its lyrics or score.')));
  for (const p of pieces) {
    const ids = [...p.tracks.map(t => t.id), ...allScoreIds(p)];
    const size = ids.reduce((s, id) => s + (media.get(id)?.size || 0), 0);
    const t0 = firstTrack(p), dur = t0 ? trackLen(t0) : undefined;
    // Which voice parts the piece has (from its track or video names), instead of counts.
    const srcs = p.tracks.length ? byVoice(p.tracks).map(trackLabel) : getVideos(p).map(v => v.name || '');
    const codes = sortParts(p.tracks.length ? p.tracks.flatMap(trackParts) : getVideos(p).flatMap(v => nameParts(v.name)));
    // Short form (Dan): "SATB", "S1 S2 A T B", "Tutti SATB"; names only when the tracks have no voice parts.
    const sc = codes.filter(c => c !== 'F' && c !== 'P'), short = [codes.includes('F') ? tx(partName('F')) : null, sc.length ? sc.join(sc.every(c => c.length === 1) ? '' : ' ') : null].filter(Boolean).join(' ');
    const parts = codes.length ? [short, codes.includes('P') ? tx(partName('P')) : null].filter(Boolean) : srcs.length > 1 ? srcs : [];
    const meta = [p.part, dur ? fmt(dur) : null, parts.length ? parts.join(', ') : null, size ? fmtSize(size) : null, p.anchors.length ? null : tx('Not synced yet')].filter(Boolean).join(' · ');
    const more = h('button', { class: 'pl-ib pl-more', type: 'button', title: tx('Song menu'), 'aria-label': tx('Song menu'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { if ($('#libMenu')) return closeLibMenu(); libMenu(e.currentTarget, p); } }, '⋮');
    // data-t: when it was last worked on; cloud.js slots the playlists in among the songs by it (newest on top).
    list.append(h('li', { class: 'lib-item', 'data-id': p.id, 'data-t': String(Math.max(p.used || 0, p.updated || 0)) }, h('div', { class: 'piece-item pl-head lib-head' }, h('button', { class: 'pl-title', onclick: () => openPiece(p.id) },
      libIcon('song'),
      h('div', { class: 'pi-main' }, h('div', { class: 'pi-title' }, p.title, p.demo ? h('span', { class: 'tag-demo' }, tx('Example')) : null), h('div', { class: 'pi-meta' }, meta), updLine(p.updated))), more)));
  }
  window.PP?.onLibrary?.();   // cloud.js: put the playlists back in among the songs
  storageNote();
  return true;
}
async function storageNote() {
  try { const est = await navigator.storage?.estimate?.(); if (est?.quota) $('#storageInfo').textContent = tx('Using {fmtSize} of about {fmtSize2} available on this device.', { fmtSize: fmtSize(est.usage || 0), fmtSize2: fmtSize(est.quota) }); } catch {}
}
// Type icon at the start of a library row: a note for a song, a list for a playlist (with a cloud: it comes from online storage).
function libIcon(kind, local) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '20'); svg.setAttribute('height', '20'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = kind === 'playlist'
    ? '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h11M4 11h11M4 16h6"/><path fill="currentColor" d="M17 9v7.6a2.6 2.6 0 1 0 1.8 2.4V12h2.4V9z"/>'
    : '<path fill="currentColor" d="M9 3v11.3A3.5 3.5 0 1 0 11 17.5V8h6V3z"/>';
  const box = h('span', { class: 'lib-ic lib-ic-' + kind, title: kind === 'playlist' ? (local ? tx('Playlist on this device') : tx('Playlist from online storage')) : tx('Song on this device') });
  box.append(svg);
  if (kind === 'playlist' && !local) {
    const c = document.createElementNS(NS, 'svg');
    c.setAttribute('viewBox', '0 0 24 24'); c.setAttribute('class', 'lib-cloud'); c.setAttribute('aria-hidden', 'true');
    c.innerHTML = '<path fill="currentColor" d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 8.6 4.6 4.6 0 0 1 17.6 19z"/>';
    box.append(c);
  }
  return box;
}
// ⋮ menu of a song in the library: a small list under the button (same look as the playlist menu).
function libMenu(btn, p) {
  closeLibMenu();
  const item = (label, fn, cls) => h('button', { class: 'pl-mi' + (cls ? ' ' + cls : ''), role: 'menuitem', onclick: () => { closeLibMenu(); fn(); } }, label);
  const m = h('div', { class: 'pl-menu', role: 'menu', id: 'libMenu' },
    item(tx('Open'), () => openPiece(p.id)),
    p.demo || !window.PPX?.addToPlaylist ? null : item(tx('Add to playlist…'), () => window.PPX.addToPlaylist(p)),
    advancedUI() ? item(tx('View JSON'), () => inspectSheet('p:' + p.id)) : null,
    item(tx('Duplicate this piece'), async () => { const c = await duplicatePiece(p.id); if (!c) return; toast(tx('Made “{title}”.', { title: c.title })); await renderLibrary(); }),
    item(tx('Delete piece'), () => {
      openSheet(p.title || tx('Untitled'), h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Delete this piece?')), h('span', { class: 'muted' }, tx('Its audio, score and timings are removed from this device.'))),
        h('button', { class: 'btn danger', onclick: async () => {
          closeSheet();
          try { await removePieces([p.id]); toast(tx('Deleted “{title}”.', { title: p.title })); } catch (e) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
          window.PP.renderLibrary();
        } }, tx('Delete'))));
    }, 'danger'));
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + hgt + 8 > innerHeight ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  setTimeout(() => { document.addEventListener('pointerdown', libOutside, true); document.addEventListener('keydown', libEsc); window.addEventListener('scroll', closeLibMenu, { once: true, capture: true }); }, 0);
  m.querySelector('button').focus({ preventScroll: true });
}
function libOutside(e) { if (!e.target.closest('#libMenu, .lib-head .pl-more')) closeLibMenu(); }
function libEsc(e) { if (e.key === 'Escape') closeLibMenu(); }
function closeLibMenu() {
  $('#libMenu')?.remove(); document.querySelectorAll('.lib-head .pl-more[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  document.removeEventListener('pointerdown', libOutside, true); document.removeEventListener('keydown', libEsc);
}
const viewName = sc => !sc ? '' : sc.kind === 'lyrics' ? tx('Text') : tx('Score');
const isSheet = sc => !!sc && sc.kind !== 'lyrics';
// A score on paper can be made of several files, PDFs and photos mixed; their pages are numbered one after another.
const scoreFiles = sc => !isSheet(sc) ? [] : sc.kind === 'pdf' ? [sc] : sc.items || [];
const isPdfFile = it => /pdf/i.test(it?.type || '') || /\.pdf$/i.test(it?.name || '');
// Page margins (crop): the first page's margins are the default (sc.crop); a page can have its own (sc.pageCrop[n]).
// l / r are fractions of the page width, t / b of its height; at least 10% of each stays inside.
// The whole page is always shown: margins only tell follow-along how far it may scroll (Dan, 2026-12-16).
const cleanCrop = c => {
  if (!c || typeof c !== 'object') return null;
  const f = (v, d) => Math.min(1, Math.max(0, v == null ? d : +v || 0));
  const l = f(c.l, 0), r = f(c.r, 1), t = f(c.t, 0), b = f(c.b, 1);
  if (!(r - l >= 0.1) || !(b - t >= 0.1)) return null;
  return t > 0.001 || b < 0.999 ? { l, r, t, b } : { l, r };
};
const cropOf = (sc, n) => { const c = cleanCrop(n > 0 && sc?.pageCrop?.[n]) || cleanCrop(sc?.crop) || { l: 0, r: 1 }; return { t: 0, b: 1, ...c }; };
const hasCrop = c => !!c && (c.l > 0.001 || c.r < 0.999 || c.t > 0.001 || c.b < 0.999);
// Fit width (100%) fills the area inside page 1's left/right margins (Dan, 2026-12-19); the rest of the page
// still shows when you scroll sideways. While setting margins the whole page fits.
const fitOf = sc => { const c = cropOf(sc, 0); return { f: 1 / (c.r - c.l), l: c.l }; };
// Sets el's --fit. When it changes the view keeps its place: at 100% it lines up with the left margin.
function applyFit(el, box, f, l, z) {
  const old = +el.style.getPropertyValue('--fit') || 1; if (Math.abs(old - f) < 1e-4) return false;
  const top = box.scrollTop, left = box.scrollLeft;
  el.style.setProperty('--fit', f);
  if (box.hidden) return true;
  const r = f / old; box.scrollTop = top * r;
  const clip = el.querySelector('.pclip');
  if (z === 1 && clip) alignFit(el, box, l); else box.scrollLeft = left * r;
  return true;
}
function alignFit(el, box, l) {
  const clip = el.querySelector('.pclip'); if (!clip || box.hidden) return;
  const cr = clip.getBoundingClientRect(), br = box.getBoundingClientRect();
  box.scrollLeft = Math.max(0, box.scrollLeft + cr.left + l * cr.width - br.left);
}
function setClip(clip, c) { Object.assign(clip.dataset, { cl: c.l, cr: c.r, ct: c.t ?? 0, cb: c.b ?? 1 }); }
// Builds the pages of a sheet score into root. Returns the PDF pages still to draw.
// Open PDFs and their drawn pages are kept for the PDFs last shown, so switching panes needs no new parse or draw.
const pdfDocs = new Map(), pageCvs = new Map(), imgSizes = new Map();   // media id → { size, p: promise of the pdf.js document }; 'id:page' → canvas
async function pdfDocOf(m) {
  let e = pdfDocs.get(m.id);
  if (!e || e.size !== m.blob.size) {
    if (e) dropPdfDoc(m.id);
    e = { size: m.blob.size, p: (async () => { await loadPdfJs(); return window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise; })() };
    pdfDocs.set(m.id, e);
    while (pdfDocs.size > 3) dropPdfDoc(pdfDocs.keys().next().value);
  } else { pdfDocs.delete(m.id); pdfDocs.set(m.id, e); }   // most recently used last
  try { return await e.p; } catch (err) { if (pdfDocs.get(m.id) === e) pdfDocs.delete(m.id); throw err; }
}
function dropPdfDoc(id) {
  const e = pdfDocs.get(id); pdfDocs.delete(id);
  for (const k of [...pageCvs.keys()]) if (k.startsWith(id + ':')) pageCvs.delete(k);
  e?.p.then(d => d.destroy?.(), () => {});
}
async function buildPages(root, sc, alive, urls, onImg, labels, reuseIn) {
  const todo = []; let p = 0;
  // Each page sits in a .pclip that carries its margins (data-cl/cr/ct/cb) for follow-along.
  const put = pg => { const n = +pg.dataset.p, c = cropOf(sc, n), clip = h('div', { class: 'pclip' }, pg), lbl = pg.querySelector(':scope > .lbl'); if (lbl) clip.append(lbl); setClip(clip, c); root.append(clip); };
  for (const it of scoreFiles(sc)) {
    const m = await idb.get('media', it.id); if (!alive()) return null;
    if (!isPdfFile(it) && m && (sc.kind === 'pdf' || isPdfFile(m) || await sniffFile(m.blob) === 'application/pdf')) { it.type = 'application/pdf'; if (m.type !== it.type) { m.type = it.type; idb.put('media', m); } }
    if (isPdfFile(it)) {
      if (!m) { const pg = h('div', { class: 'page', 'data-p': p++ }, h('div', { class: 'empty' }, tx('The PDF “{name}” is missing.', { name: it.name }))); put(pg); p += Math.max(0, (it.pages || 1) - 1); continue; }
      let doc;
      try { doc = await pdfDocOf(m); }
      catch (e) { root.append(h('div', { class: 'empty' }, tx('Could not open “{name}”: {error}', { name: it.name, error: e.message || e }))); continue; }
      if (!alive()) return null;
      if (it.pages !== doc.numPages) it.pages = doc.numPages;
      for (let i = 0; i < doc.numPages; i++) {
        // A page drawn before (e.g. in the other pane) is reused, so it shows at once at its size and the view doesn't jump.
        const key = m.id + ':' + (i + 1), kept = pageCvs.get(key);
        const pg = h('div', { class: 'page', 'data-p': p }, kept && (!kept.isConnected || reuseIn?.contains(kept)) ? kept : h('canvas'));
        if (labels) pg.append(h('span', { class: 'lbl' }, 'p. ' + (p + 1))); put(pg); todo.push({ pg, doc, n: i + 1, key }); p++;
      }
    } else {
      const pg = h('div', { class: 'page', 'data-p': p });
      if (m) { const u = URL.createObjectURL(m.blob); urls.push(u); const img = h('img', { src: u, alt: tx('Page {page}', { page: p + 1 }), draggable: 'false' }), sz = imgSizes.get(it.id);
        if (sz) { img.width = sz[0]; img.height = sz[1]; }   // known size: the page takes its height before the image loads
        img.onload = () => { imgSizes.set(it.id, [img.naturalWidth, img.naturalHeight]); onImg(); }; pg.append(img); }
      else pg.append(h('div', { class: 'empty' }, tx('Page image missing')));
      if (labels) pg.append(h('span', { class: 'lbl' }, 'p. ' + (p + 1)));
      put(pg); p++;
    }
  }
  return todo;
}
async function drawPages(todo, width, alive, onFirst) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (let i = 0; i < todo.length; i++) {
    if (!alive()) return;
    const { pg, doc, n, key } = todo[i], page = await doc.getPage(n), vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2400, Math.round(width * dpr * (+pg.parentNode?.style.getPropertyValue('--cs') || 1))) / vp1.width });
    const old = pg.querySelector('canvas');
    if (old && old.width === Math.round(vp.width) && old.dataset.done) { if (i === 0) onFirst(); continue; }   // already drawn at this size
    if (old && !old.dataset.done) old.style.aspectRatio = vp1.width + ' / ' + vp1.height;   // the blank page takes its size now
    const cv = h('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); cv.style.aspectRatio = vp1.width + ' / ' + vp1.height;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    if (!alive()) return;
    cv.dataset.done = '1'; pg.querySelector('canvas')?.replaceWith(cv); if (key) pageCvs.set(key, cv);
    if (i === 0) onFirst();
  }
}
function allScoreIds(p) { return [...scoreMediaIds(p.score), ...scoreMediaIds(p.alt?.score), ...extraIds(p)]; }   // (and appended audio)
function lyricsView(p) { return p.score?.kind === 'lyrics' ? { score: p.score, anchors: p.anchors } : p.alt?.score?.kind === 'lyrics' ? p.alt : null; }
function scoreMediaIds(sc) { if (!sc) return []; if (sc.kind === 'pdf') return [sc.id]; if (sc.kind === 'images') return sc.items.map(i => i.id); return []; }

/* ---------- Sheets ---------- */
function openSheet(title, ...content) {
  const panel = $('#sheetPanel'); panel.textContent = '';
  panel.append(h('div', { class: 'sheet-head' }, h('h2', { text: title }), h('button', { class: 'btn icon', 'aria-label': tx('Close'), onclick: closeSheet }, '✕')), ...content.filter(c => c != null && c !== false));
  if ($('#sheet').hidden && history.state?.pp !== 'sheet') navPush('sheet');
  $('#sheet').hidden = false; panel.scrollTop = 0;
}
function closeSheetNow() { $('#sheet').hidden = true; pvStop(); if (piece?.fresh) { delete piece.fresh; savePiece(); } }
// Closed by a button: also drop its back-button entry, unless another sheet opened right away (it reuses the entry).
function closeSheet() { closeSheetNow(); setTimeout(() => { if ($('#sheet').hidden && history.state?.pp === 'sheet' && !histSkip) navBackTo(navD() - 1); }, 0); }
// Back button (phones): one history entry for an open piece, one for an open sheet, so back steps out one level
// (sheet › piece › library) instead of leaving the app. state = { pp: kind, ppd: depth, piece: a piece was open }.
let histSkip = 0;
const navD = () => history.state?.ppd || 0;
function navPush(kind) { history.pushState({ pp: kind, ppd: navD() + 1, piece: !!piece }, ''); }
function navBackTo(d) { const n = navD() - Math.max(0, d); if (n > 0) { histSkip++; history.go(-n); } }
window.addEventListener('popstate', () => {
  if (histSkip) { histSkip--; return; }
  const st = history.state;
  if (!$('#sheet').hidden && st?.pp !== 'sheet') closeSheetNow();
  if (piece && !st?.piece) goLibraryNow();
});
// Back from Online storage can show this page from the browser's cache: show what changed there meanwhile.
window.addEventListener('pageshow', e => { if (e.persisted && !piece) { renderLibrary(); showKeyState(); } });
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

function scoreFields(allowNone) {
  let kind = 'lyrics';
  const ta = h('textarea', { id: 'sfLyrics', placeholder: tx('Paste the lyrics here. Line breaks are kept exactly as you paste them.\n\nTimestamps from YouTube comments work too:\n0:12 Kyrie eleison\n0:45 Christe eleison') });
  const fi = h('input', { type: 'file', id: 'sfFile' });
  const fWrap = h('div', { class: 'field', hidden: true }, h('label', { for: 'sfFile', id: 'sfFileLbl' }, tx('PDF file')), fi);
  const tWrap = h('div', { class: 'field' }, h('label', { for: 'sfLyrics' }, tx('Text')), ta);
  const ctl = h('div', { class: 'segctl', role: 'tablist' });
  const kinds = [['lyrics', tx('Text')], ['pdf', 'PDF'], ['images', tx('Photos of pages')]];
  for (const [k, l] of kinds) ctl.append(h('button', { type: 'button', role: 'tab', 'aria-selected': k === kind ? 'true' : 'false', onclick: () => set(k) }, l));
  function set(k) {
    kind = k; [...ctl.children].forEach((b, i) => b.setAttribute('aria-selected', kinds[i][0] === k ? 'true' : 'false'));
    tWrap.hidden = k !== 'lyrics'; fWrap.hidden = k === 'lyrics';
    fi.value = ''; fi.multiple = k === 'images'; fi.accept = k === 'pdf' ? 'application/pdf,.pdf' : 'image/*';
    $('#sfFileLbl', fWrap).textContent = k === 'pdf' ? tx('PDF file') : tx('Page images, in order');
  }
  return {
    el: h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Score')), ctl, tWrap, fWrap),
    async collect() {
      if (kind === 'lyrics') {
        const text = ta.value.replace(/\r\n?/g, '\n').replace(/\s+$/, ''); if (!text.trim()) return allowNone ? null : { error: tx('Paste some lyrics, or pick a PDF or images.') };
        const pl = parseLyricLines(foldDashes(text.split('\n'))), sc = { kind: 'lyrics', text: pl.text, breaks: pl.breaks, links: pl.links };
        Object.defineProperty(sc, 'found', { value: pl.anchors, enumerable: false }); return sc;
      }
      const files = [...fi.files]; if (!files.length) return allowNone ? null : { error: kind === 'pdf' ? tx('Pick a PDF file.') : tx('Pick at least one image.') };
      if (kind === 'pdf') { const m = await addMedia(files[0]); return { kind: 'pdf', id: m.id, name: m.name, type: m.type }; }
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const items = []; for (const f of files) { const m = await addMedia(f); items.push({ id: m.id, name: m.name, type: m.type }); }
      return { kind: 'images', items };
    }
  };
}

async function newPieceSheet() {
  const p = { id: uid(), title: '', part: '', created: Date.now(), updated: Date.now(), tracks: [], score: null, anchors: [], mapTrack: null, fresh: true };
  await idb.put('pieces', p); await openPiece(p.id); setMode('sync', true); editToolsSheet(true);
}
// A new piece left with nothing in it is not kept.
const isEmptyPiece = p => p && !p.title && !p.tracks.length && !p.score && !getVideos(p).length;

/* ---------- The song as it was before linked lines and points became one timestamp (2026-12-22) ----------
   The first time this version opens a song with timings, it first keeps the stored record as it is (text, points, links,
   timings; not the audio and score files) next to the media, under "old:<song id>". Info > Edit details can bring it
   back as a separate copy. tl: 1 marks a song that has been through this. It goes when the song is deleted. */
const oldId = id => 'old:' + id;
async function keepOld(p) {
  if (p.tl) return;
  try {
    const timed = p.anchors?.length || p.alt?.anchors?.length || p.loose?.length || p.tracks?.some(t => t.times);
    if (timed && !p.demo && !(await idb.get('media', oldId(p.id)))) await idb.put('media', { id: oldId(p.id), name: 'earlier version', type: 'application/json', record: cloneJ(p), added: Date.now() });
    p.tl = 1; await idb.put('pieces', p);
  } catch (e) { console.warn(e); toast(tx('Could not keep a copy of the earlier version: {message}', { message: e.message }), 6000); }
}
async function restoreOld(id) {
  const m = await idb.get('media', oldId(id)); if (!m?.record) return null;
  const c = cloneJ(m.record); c.id = uid(); c.title = tx('{title} (before 22 Dec 2026)', { title: c.title || tx('Untitled') }); c.tl = 1;
  delete c.pub; delete c.sync; delete c.demo; delete c.fresh; c.created = c.updated = Date.now();
  await idb.put('pieces', c); return c;
}
function oldVersionBtn() {
  const id = piece.id, b = h('button', { class: 'btn', hidden: true, onclick: async () => { const c = await restoreOld(id); if (!c) return; closeSheet(); toast(tx('Made “{title}”.', { title: c.title })); goLibrary(); await openPiece(c.id); } }, tx('Copy of the earlier version (before 22 Dec)'));
  idb.get('media', oldId(id)).then(m => { b.hidden = !m?.record; }).catch(() => {});
  return b;
}

/* ---------- Opening a piece ---------- */
// Times given to a section's copied lines while it still counted as a repeat (see ownRows): kept as unlinked times,
// unless a point has that time already.
function freeUnused(p) {
  const { lv, sv } = viewsOf(p); if (!lv) return false;
  const { unused } = lyricModel(lv.score), an = viewAnchors(p, lv), old = an.filter(a => unused.has(a.line)); if (!old.length && !lv.score.links?.some(l => unused.has(l.line))) return false;
  const has = new Set([...(sv ? viewAnchors(p, sv) : []), ...(p.loose || [])].map(a => a.t));
  setViewAnchors(p, lv, an.filter(a => !unused.has(a.line)));
  for (const a of old) if (!has.has(a.t)) { has.add(a.t); (p.loose = p.loose || []).push({ t: a.t }); }
  p.loose?.sort((a, b) => a.t - b.t);
  if (lv.score.links) lv.score.links = lv.score.links.filter(l => !unused.has(l.line));
  return true;
}
async function openPiece(id) {
  const p = await idb.get('pieces', id); if (!p) return toast(tx('That piece is gone.'));
  await keepOld(p);
  stopAudio(); piece = p; piece.anchors = (piece.anchors || []).sort((a, b) => a.t - b.t);
  if (piece.video) { piece.videos = getVideos(piece); delete piece.video; }
  if (migrateSegs(piece) | migrateStaves(piece) | freeUnused(piece)) idb.put('pieces', piece);
  rerec = null; editFor = recFor = ''; undoStack = []; takeActive = false; loopA = loopB = null; curIdx = -2; zoom = piece.vstate?.[orient()]?.z || piece.zoom || 1; selPoint = null; pointsUndo = []; pointsRedo = [];
  $('#libView').hidden = true; $('#pieceView').hidden = false;
  if (!history.state?.piece) { if (history.state?.pp === 'sheet') history.replaceState({ pp: 'piece', ppd: navD(), piece: true }, ''); else navPush('piece'); }
  $('#pTitle').textContent = piece.title || tx('Untitled'); noteCue();
  viewBusy = true;   // the track is loaded below, not by setMode
  setMode('practice', true);
  await checkMissing();
  renderTracks();
  applySegs();
  const first = initialTrack();
  manSeg = -1; manPt = -1;
  if (first) await loadTrack(first.id); else { activeTrack = null; audio.removeAttribute('src'); audio.load(); }
  viewBusy = false;
  deriveLinked();
  await renderScore();
  await ensureClock();
  applyVideoMode();
  updateLoopBtn(); updateTimes(); highlight(true);
  main.scrollTop = 0; main.scrollLeft = 0;
  restoreVState();
  // Score and lyrics both there: let the singer choose the layout the first time (or use their saved choice).
  if (piece.alt?.score && !piece.layoutChosen) { const d = ls.get('layoutDefault', ''); if (d) applyLayout(d); else layoutSheet(); }
}
const LAYOUTS = [
  ['row', tx('Side by side'), '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4v16" stroke="currentColor" stroke-width="2"/>'],
  ['col', tx('Top and bottom'), '<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18" stroke="currentColor" stroke-width="2"/>'],
  ['score', tx('Score only'), '<rect x="5" y="3" width="14" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 8h8M8 11h8M8 14h8" stroke="currentColor" stroke-width="1.6"/>'],
  ['lyrics', tx('Text only'), '<path d="M5 6h14M5 10h10M5 14h14M5 18h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
];
async function applyLayout(k) {
  const lyricsMain = piece.score?.kind === 'lyrics';
  if ((k === 'lyrics') !== lyricsMain && piece.alt?.score) switchView(true);   // score is the main view unless lyrics only
  piece.split = k === 'row' || k === 'col'; piece.noViews = false; piece.layoutChosen = true;
  if (piece.split) ls.set('splitDir', k);
  savePiece(); applySplitDir();
  await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode, true); renderTracks(); main.scrollTop = 0; letFollow(); tick(); highlight(true);
}
function layoutSheet() {
  const keep = h('input', { type: 'checkbox', id: 'layKeep' });
  const grid = h('div', { class: 'laygrid' }, LAYOUTS.map(([k, label, svg]) => {
    const b = h('button', { type: 'button', class: 'laybtn', onclick: () => { if (keep.checked) ls.set('layoutDefault', k); closeSheet(); applyLayout(k); } });
    b.innerHTML = `<svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`; b.append(h('span', null, label)); return b;
  }));
  openSheet(tx('How do you want to see it?'), grid,
    h('label', { for: 'layKeep', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, keep, tx('Use this for every piece')),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('This piece has a score and lyrics. You can change the view any time with the buttons at the top, or in the Playback sheet.')));
}
// Zoom and scroll position of the score, remembered per song, separately for portrait and landscape.
const orient = () => innerWidth > innerHeight ? 'land' : 'port';
let vsT, vsOrient = null, vsRestoring = false;
function saveVState() {
  if (!piece || !isPages() || vsRestoring || main.hidden) return;
  clearTimeout(vsT); vsT = setTimeout(() => {
    if (!piece || !isPages() || vsRestoring) return;
    const sw = main.scrollWidth, sh = main.scrollHeight;
    piece.vstate = piece.vstate || {};
    piece.vstate[orient()] = { z: zoom, x: sw ? main.scrollLeft / sw : 0, y: sh ? main.scrollTop / sh : 0 };
    savePiece();
  }, 500);
}
function restoreVState() {
  vsOrient = orient();
  if (!piece || !isPages()) return;
  const v = piece.vstate?.[vsOrient]; if (!v) return;
  vsRestoring = true;
  if (v.z && v.z !== zoom) { zoom = v.z; scoreEl.style.setProperty('--zoom', zoom); updateZoomLbl(); if (pdfDoc) drawPdfPages(++renderToken); }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    main.scrollLeft = v.x * main.scrollWidth; main.scrollTop = v.y * main.scrollHeight;
    lastUserScroll = Date.now(); setTimeout(() => { vsRestoring = false; }, 300);
  }));
}
main.addEventListener('scroll', saveVState, { passive: true });
let streamed = new Set();
const hasOnline = () => !!(piece?.src?.files && window.PPX?.offlineSheet && piece.tracks.length);
const remoteUrl = id => { const k = piece?.src?.files?.[id]; return k && window.PPX?.mediaUrl ? window.PPX.mediaUrl(k) : null; };
// Parts of a password-protected playlist are encrypted on the server: fetched whole and decrypted, not streamed.
async function sealedBlob(id) {
  if (!piece?.src?.k || !remoteUrl(id) || !window.PPX?.streamBlob) return null;
  try { return await window.PPX.streamBlob(piece.src, id); }
  catch (e) { toast(navigator.onLine === false ? tx('You’re offline and this part isn’t saved on this device. Turn on “Available offline” for it next time.') : tx('Could not load this part from the server.'), 5000); return null; }
}
async function checkMissing() {
  missing = [];
  const ids = [...piece.tracks.map(t => t.id), ...allScoreIds(piece)];
  for (const id of ids) if (!(await idb.get('media', id))) missing.push(id);
  // Pieces from a shared playlist: parts that aren't saved on the device stream from the server.
  streamed = new Set([...piece.tracks.map(t => t.id), ...extraIds(piece)].filter(id => missing.includes(id) && remoteUrl(id)));
  missing = missing.filter(id => !streamed.has(id));
  const b = $('#banner'); b.textContent = '';
  const rows = [];
  if (!piece.tracks.length && !getVideos(piece).length) rows.push([tx('No practice track yet. You can still step through the text, or time it with a clock in Edit.'), tx('Add track'), () => pickFile('audio/*,.mp3,.m4a,.wav', f => addTrackFile(f)), 'notrack']);
  // A singer may keep only their own part: other missing tracks are simply left out of the track list. Ask for audio only when none can play.
  if (!viewOn() && piece.tracks.length && piece.tracks.every(t => missing.includes(t.id))) for (const t of piece.tracks) rows.push([tx('Needs the audio file “{name}”.', { name: t.name }), tx('Add file'), () => pickFile('audio/*,.mp3,.m4a,.wav', f => fillTrack(t, f))]);
  for (const sc of [piece.score, piece.alt?.score]) {
    if (sc?.kind === 'pdf' && missing.includes(sc.id)) rows.push([tx('Needs the score “{name}”.', { name: sc.name }), tx('Add file'), () => pickFile('application/pdf,.pdf', f => fillScore(sc, f))]);
    if (sc?.kind === 'images') sc.items.forEach((it, i) => { if (missing.includes(it.id)) rows.push([isPdfFile(it) ? tx('Needs the score “{name}”.', { name: it.name }) : tx('Needs page image {page}, “{name}”.', { page: i + 1, name: it.name }), tx('Add file'), () => pickFile('image/*', f => fillScore(it, f))]); });
  }
  for (const [text, label, fn, cls] of rows) b.append(h('div', { class: 'miss' + (cls ? ' ' + cls : '') }, h('span', { text }), h('button', { class: 'btn', onclick: fn }, label)));
  b.hidden = !rows.length;
}
function pickFile(accept, cb, multiple) {
  const fi = $('#fileIn'); fi.value = ''; fi.accept = accept; fi.multiple = !!multiple;
  fi.onchange = () => { const fs = [...fi.files]; if (fs.length) cb(multiple ? fs : fs[0]); };
  fi.click();
}
async function fillTrack(t, f) {
  const m = await addMedia(f);
  if (m.id !== t.id) { toast(tx('This file is not exactly the one the timings were made with. Check that they still line up.'), 5000); renameTrack(t, m.id); }
  else toast(tx('Audio matched.'));
  t.name = m.name; t.type = m.type; savePiece(true);
  await checkMissing(); renderTracks(); await loadTrack(t.id);
}
// A track's id is its audio file's id: a new file means a new id, and everything that points at the track follows.
function renameTrack(t, id) {
  const old = t.id; if (old === id) return;
  t.id = id;
  for (const x of piece.tracks) if (x.timingOf === old) x.timingOf = id;
  for (const v of getVideos(piece)) if (v.track === old) v.track = id;
  for (const k of ['mapTrack', 'userTrack', 'activeTrack']) if (piece[k] === old) piece[k] = id;
  if (timingOwner() === old) hideProp(piece, '_tOn', id);
  if (activeTrack === old) activeTrack = id;
}
// Track settings › Audio › Replace audio: another file becomes the track's own audio. Voice parts, name, play order,
// trims, verses, YouTube link and timing stay; a different length gets a note to check the timings (Stretch).
async function replaceTrackAudio(t, f) {
  const m = await addMedia(f);
  if (m.id === t.id) return toast(tx('That is the same audio file.'));
  if (piece.tracks.some(x => x.id === m.id)) return toast(tx('That audio is already another track.'));
  const old = t.id, oldMs = t.durationMs, d = await audioDur(f), wasOn = activeTrack === old;
  renameTrack(t, m.id); t.name = m.name; t.type = m.type; if (d) t.durationMs = d; else delete t.durationMs;
  // A copy made by Duplicate track takes its voice part and name from the new file, if the file name has one.
  const pc = nameParts(stripExt(m.name)), base = (t.label || '').replace(/\s*\([^)]*\)$/, '');
  if (pc.length && t.label && t.label !== base && t.label === tx('{name} (copy)', { name: base })) { t.parts = pc; t.label = partsName(pc); }
  // Another length: the track gets its own copy of the timing to retime, so the tracks it shared with keep theirs.
  const own = d && oldMs && Math.abs(d - oldMs) > 1500 && piece.tracks.some(x => x !== t && ownerOf(x) === ownerOf(t));
  if (own) { const copy = cloneJ(setsOf(ownerOf(t))); releaseOwner(t); delete t.timingOf; t.times = copy; }
  // Trims past the end of the new file go back to "end of the file".
  if (d && t.segments) for (const s of t.segments) if (!s.file && s.to != null && s.to > d) delete s.to;
  vCache = null; opCache = {};
  await savePiece(true); await gcMedia([old]); await checkMissing(); renderTracks();
  if (wasOn) await loadTrack(t.id);
  toast(d && oldMs && Math.abs(d - oldMs) > 1500 ? tx('Audio replaced. The new file is {time} {dir}, so check the timings (Stretch can fix them).', { time: fmt(Math.abs(d - oldMs)), dir: d > oldMs ? tx('longer') : tx('shorter') }) + (own ? ' ' + tx('This track now has its own copy of the timings; the other tracks keep theirs.') : '') : tx('Audio replaced. Settings and timings are kept.'), 6000);
  editToolsSheet();
}
// Track settings › Duplicate track: a copy of the track right away, with the same audio (stored again under a new
// id, since a track's id is its file's id) and the same voice parts, verses, play order, trims and appended files.
// It shares the original's timing. Replace audio swaps in the other recording later.
async function duplicateTrack(t) {
  let m = await idb.get('media', t.id), blob = m?.blob;
  if (!blob && piece.src?.k) blob = await sealedBlob(t.id);
  if (!blob && remoteUrl(t.id)) try { const r = await fetch(remoteUrl(t.id)); if (r.ok) blob = await r.blob(); } catch {}
  if (!blob) return toast(tx('The audio of this track isn’t on this device. Turn on “Available offline” for it first.'), 5000);
  const id = 'c' + uid().slice(1), type = m?.type || t.type || blob.type;
  await idb.put('media', { id, name: t.name, type, size: blob.size, added: Date.now(), blob: blob.type === type ? blob : new Blob([blob], { type }) });
  const c = cloneJ({ ...t, times: undefined, timingOf: undefined }); c.id = id;
  const o = ownerOf(t); if (o) c.timingOf = o;
  c.label = tx('{name} (copy)', { name: trackLabel(t) });
  piece.tracks.splice(piece.tracks.indexOf(t) + 1, 0, c);
  openTr.delete(t.id); openTr.add(c.id);
  await savePiece(true); await checkMissing(); renderTracks();
  toast(tx('Made “{trackLabel}”. Replace its audio when you have the other recording.', { trackLabel: trackLabel(c) }), 4000);
  editToolsSheet();
}
async function fillScore(ref, f) {
  const m = await addMedia(f);
  if (m.id !== ref.id) toast(tx('This file is different from the one the timings were made with. Points may be in the wrong place.'), 5000); else toast(tx('Score matched.'));
  ref.id = m.id; ref.name = m.name; ref.type = m.type; savePiece(true);
  await checkMissing(); await renderScore(); highlight(true);
}
// A track can be several files played one after another (one timeline, one timing).
async function appendAudio(t, f) {
  const m = await addMedia(f);
  const d = await audioDur(f); if (!d) return toast(tx('Could not read the length of that audio file.'));
  await appendRef(t, { id: m.id, name: m.name, type: m.type, durationMs: d });
}
async function appendRef(t, ref) {
  const l = trackList(t).map(x => ({ ...x }));
  if (ref.id === t.id) l.push({ from: 0 });
  else {
    if (!(t.more || []).some(x => x.id === ref.id)) {
      let d = ref.durationMs;
      if (!d) { const md = await idb.get('media', ref.id); d = md ? await audioDur(md.blob) : 0; }
      (t.more = t.more || []).push({ id: ref.id, name: ref.name, type: ref.type, durationMs: d || undefined });
    }
    l.push({ from: 0, file: ref.id });
  }
  t.segments = l;
  await savePiece(true); await checkMissing();
  if (t.id === activeTrack) { await prepExtras(t); applySegs(); updateTimes(); navSoon(); }
  openTr.add(t.id); editToolsSheet(); toast(tx('“{stripExt}” now plays after {trackLabel}’s audio.', { stripExt: stripExt(ref.name), trackLabel: trackLabel(t) }));
}
async function removeExtra(t, id, quiet) {
  t.more = (t.more || []).filter(x => x.id !== id); if (!t.more.length) delete t.more;
  if (t.segments) { t.segments = t.segments.filter(s => s.file !== id); if (!t.segments.length || !t.more && !realSegs(t.segments)) delete t.segments; }
  await savePiece(true); await gcMedia([id]); await checkMissing();
  if (t.id === activeTrack) { await prepExtras(t); applySegs(); updateTimes(); navSoon(); }
  if (!quiet) editToolsSheet();
}
function audioDur(blob) {
  return new Promise(res => {
    const a = new Audio(), u = URL.createObjectURL(blob); let done = false;
    const fin = v => { if (done) return; done = true; URL.revokeObjectURL(u); res(v); };
    a.preload = 'metadata'; a.onloadedmetadata = () => fin(isFinite(a.duration) ? Math.round(a.duration * 1000) : 0); a.onerror = () => fin(0); setTimeout(() => fin(0), 5000); a.src = u;
  });
}
async function addTrackFile(f, quiet) {
  const m = await addMedia(f);
  if (piece.tracks.some(t => t.id === m.id)) { if (!quiet) toast(tx('That track is already here.')); return false; }
  const t = { id: m.id, name: m.name, type: m.type }, pc = nameParts(stripExt(f.name));
  // "Tenor pronunciation" keeps its whole name, so it can be told from the other voices' pronunciation tracks.
  if (pc[0] === 'P' && partOf(stripExt(f.name).replace(PRON_RE, ' '))) t.parts = pc;
  else if (pc.length && !piece.tracks.some(x => partsName(trackParts(x)) === partsName(pc))) { t.parts = pc; t.label = partsName(pc); }
  // Timing: a recording as long as one already here (within 1.5 s) shares its timing; any other starts with none.
  const d = await audioDur(f); if (d) t.durationMs = d;
  if (piece.tracks.length) {
    const twin = d && piece.tracks.find(x => x.durationMs && Math.abs(x.durationMs - d) <= 1500);
    if (twin) { const o = ownerOf(twin); if (o) t.timingOf = o; } else t.times = {};
  }
  piece.tracks.push(t); if (!piece.mapTrack) piece.mapTrack = m.id;
  savePiece(true); await checkMissing(); renderTracks();
  if (!quiet) { await loadTrack(m.id); toast(tx('Added “{trackLabel}”. {timingState}', { trackLabel: trackLabel(t), timingState: timingState(t) })); }
  return true;
}
// Sung tracks first: they set the shared timing, and a pronunciation track of another length gets its own.
const pronLast = fs => { const p = f => nameParts(stripExt(f.name)).includes('P'); return [...fs].sort((a, b) => p(a) - p(b)); };
// Add one or more audio files to the open piece, then show the Info sheet again so more can be added.
async function addTrackFiles(fs) {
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
let manSeg = -1, manPt = -1, clockURL = null, clockLen = 0;
const noAudio = () => !!piece && !piece.tracks.length && !videoOnly();
const manualOn = () => (noAudio() || viewOn()) && mode === 'practice' && manSeg >= 0 && audio.paused;
function silentWav(sec) {
  const rate = 8000, n = Math.round(sec * rate), b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);
  return new Blob([b], { type: 'audio/wav' });
}
// Long enough to record in Edit; in practice just past the last timing, so the bar shows the song's length.
async function ensureClock() {
  if (!piece) return;
  if (!noAudio()) { if (activeTrack === SILENT) activeTrack = null; return; }
  const last = piece.anchors.reduce((m, a) => Math.max(m, a.t), 0);
  const sec = mode === 'practice' && last ? Math.ceil(last / 1000) + 10 : Math.max(600, Math.ceil(last / 1000) + 300);
  if (activeTrack === SILENT && clockLen === sec && audio.src) return renderStepRow();
  const pos = activeTrack === SILENT ? audio.currentTime || 0 : 0;
  if (clockURL) URL.revokeObjectURL(clockURL);
  clockURL = URL.createObjectURL(silentWav(sec)); clockLen = sec; activeTrack = SILENT;
  audio.src = clockURL;
  await new Promise(r => { const done = () => { audio.removeEventListener('loadedmetadata', done); audio.removeEventListener('error', done); r(); }; audio.addEventListener('loadedmetadata', done); audio.addEventListener('error', done); });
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
function setManual(i, t) {
  if (!model) return;
  i = timeSeg(model, Math.max(0, Math.min(i, model.fin - 1)));
  if (!audio.paused) audio.pause();
  manSeg = i; lastUserScroll = 0; if (viewOn()) clearSys();
  if (t != null && (activeTrack === SILENT || viewSrc)) { try { audio.currentTime = t / 1000; } catch {} updateTimes(); }
  highlight(true); renderStepRow();
  const k = navSecs.findIndex(x => x.segs.includes(i)); navCur = k; document.querySelectorAll('.navtab, .navmap-b').forEach(b => b.classList.toggle('on', +b.dataset.k === k));
}
function segTime(i) { const k = piece.anchors.findIndex(a => segOf(a) === i); return k >= 0 ? piece.anchors[k].t + 5 : null; }
function stepLine(d) { const c = curSeg(); let i = c < 0 ? 0 : c + d; const mk = j => (model.segs[j]?.mark && !segEls[j]) || model.segs[j]?.with != null; while (mk(i)) i += d < 0 ? -1 : 1; if (i < 0 || i >= model.fin) return toast(d > 0 ? tx('That was the last line.') : tx('This is the first line.')); setManual(i, segTime(i)); }
function stepSection(d) {
  const c = Math.max(0, curSeg());
  if (!navSecs.length) return d > 0 ? setManual(model.fin - 1, segTime(model.fin - 1)) : setManual(0, segTime(0));
  const starts = navSecs.map(x => Math.min(...x.segs)).sort((a, b) => a - b);
  const to = d > 0 ? starts.find(s => s > c) : [...starts].reverse().find(s => s < c);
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
const viewLen = t => { const last = [...(piece.anchors || []), ...(piece.alt?.anchors || [])].reduce((m, a) => Math.max(m, a.t), 0); return Math.ceil(Math.max((trackLen(t) || 0), last + 10000) / 1000); };
let viewLock = null, viewLockWant = false;
function viewAwake(on) {   // nothing plays, so the screen would go dark while singing
  viewLockWant = on;
  if (!on) { try { viewLock?.release(); } catch {} viewLock = null; return; }
  if (viewLock && !viewLock.released) return;
  try { navigator.wakeLock?.request('screen').then(w => { if (viewLockWant) viewLock = w; else w.release(); }).catch(() => {}); } catch {}
}
async function setViewOnly(on) {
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
function viewVerse(dir) {
  const vc = verses(); if (!vc || vc.vi.count < 2) return false;
  const sel = chosenVerses(vc.vi.count), v = (piece.verse || 0) % vc.vi.count, to = dir > 0 ? sel.find(x => x > v) : [...sel].reverse().find(x => x < v);
  if (to == null) return false;
  setVerse(to);
  const an = viewSteps(); if (!an.length) return true;
  seekTo(an[dir > 0 ? 0 : an.length - 1] + 5); return true;
}
// Times Previous / Next stop at: the points of the score when it is shown, else the lines of the text.
function viewSteps() {
  const sets = [[piece.anchors, isPages() ? null : model]];
  if (splitOn()) sets.push([compAnchors(), compPages() ? null : compModel]);
  for (const [a, md] of sets) { const p = partIn(md), l = a.filter(x => forPart(x, p, md)).map(x => x.t); if (l.length) return l; }
  return [];
}
function viewStep(dir) {
  clearSys(); lastUserScroll = 0; compUserScroll = 0;
  if (isPages()) manSeg = -1;   // left over from the text on its own
  if (manualOn() || (noAudio() && !isPages())) return stepLine(dir);
  if (manPtOn()) return stepPoint(dir);
  const ts = viewSteps(), t = nowMs(), to = dir > 0 ? ts.find(x => x > t + 30) : [...ts].reverse().find(x => x < t - 30);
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
  if (splitOn() && compPages()) return { root: compEl, box: compMain, sc: piece.alt.score, an: compAnchors(), cur: () => compAnchors()[compIdx] };
  return null;
}
function sysRows(P) {
  const out = []; let any = false;
  for (const pg of P.root.querySelectorAll('.page[data-p]')) {
    const n = +pg.dataset.p, c = pg.closest('.pclip')?.dataset, l = +(c?.cl ?? 0);
    let rows = pageSystems(P.sc, n).filter(sy => sy.staves?.length).map(sy => ({ top: sysTop(sy), bot: Math.max(...sy.staves.map(s => s.y + s.h)) }));
    if (!rows.length) {
      for (const y of (P.sc.points || []).filter(q => q.page === n && q.pt).map(q => q.pt[1]).sort((a, b) => a - b)) {
        const r = rows[rows.length - 1]; if (r && y - r.y < 0.05) r.bot = y + 0.055; else rows.push({ y, top: Math.max(0, y - 0.055), bot: y + 0.055 });
      }
    }
    if (rows.length) any = true; else rows = [{ top: 0, bot: 1 }];
    rows.sort((a, b) => a.top - b.top); for (const r of rows) out.push({ ...r, pg, n, l });
  }
  return any ? out : [];
}
let sysAt = null, sysBar = null, viewScrolled = 0;   // sysAt: the system Up / Down went to last { pg, top, key }
for (const box of [main, compMain]) for (const ev of ['touchmove', 'wheel']) box.addEventListener(ev, () => { viewScrolled = Date.now(); }, { passive: true });
const posKey = () => Math.round(nowMs()) + '|' + manPt + '|' + manSeg;
function clearSys() { sysAt = null; sysBar?.remove(); viewScrolled = 0; }
function viewSystem(dir) {
  const P = sysPane();
  const rows = P ? sysRows(P) : [];
  if (!rows.length) { const box = P?.box || main; if (box === main) lastUserScroll = Date.now(); glide(box, box.scrollTop + dir * box.clientHeight * 0.8, box.scrollLeft); return; }
  const br = P.box.getBoundingClientRect(), yOf = r => { const q = r.pg.getBoundingClientRect(); return q.top + r.top * q.height - br.top; };
  // Where we are: the system reached last, else the one with the marker, else (after scrolling by hand) the one at the top.
  let k = -1;
  if (!viewScrolled) {
    if (sysAt && sysAt.key === posKey()) k = rows.findIndex(r => r.pg === sysAt.pg && r.top === sysAt.top);
    const c = k < 0 ? P.cur() : null;
    if (c?.pt) { const on = rows.map((r, i) => ({ i, d: r.n !== c.page ? 9 : Math.max(r.top - c.pt[1], c.pt[1] - r.bot, 0) })).sort((a, b) => a.d - b.d)[0]; if (on.d < 9) k = on.i; }
  }
  if (k < 0) rows.forEach((r, i) => { if (yOf(r) <= br.height * 0.12) k = i; });
  k += dir;
  if (k < 0) return toast(tx('This is the first system.'));
  if (k >= rows.length) return toast(tx('That was the last system.'));
  const r = rows[k], inRow = q => q.page === r.n && q.pt && q.pt[1] >= r.top - 0.01 && q.pt[1] <= r.bot + 0.01, t = nowMs(), p = curPart();
  // Move the position there too, so the text and the section buttons come along. Music sung more than once has several
  // times: the nearest one in the direction of travel.
  const here = P.an.filter(a => inRow(a) && forPart(a, p, null)), x0 = Math.min(...here.map(a => a.pt[0]));
  const ts = here.filter(a => a.pt[0] < x0 + 0.02).map(a => a.t).sort((a, b) => a - b);
  const to = dir > 0 ? ts.find(x => x > t) ?? ts[0] : [...ts].reverse().find(x => x < t) ?? ts[0];
  if (to != null) { compUserScroll = lastUserScroll = 0; seekTo(to + 5); }
  else if (isPages()) { const q = points().map((q, i) => ({ q, i })).filter(o => inRow(o.q)).sort((a, b) => a.q.pt[0] - b.q.pt[0])[0]; if (q) setManPt(q.i); }
  if (P.box === main) lastUserScroll = Date.now(); else compUserScroll = Date.now();   // this scroll, not follow-along's
  sysBar = sysBar || h('div', { class: 'sysbar', 'aria-hidden': 'true' });
  Object.assign(sysBar.style, { left: r.l * 100 + '%', top: r.top * 100 + '%', height: (r.bot - r.top) * 100 + '%' }); r.pg.append(sysBar);
  const q = r.pg.getBoundingClientRect();
  glide(P.box, P.box.scrollTop + yOf(r) - Math.min(40, br.height * 0.08), P.box.scrollWidth > P.box.clientWidth + 4 ? Math.max(0, P.box.scrollLeft + q.left + r.l * q.width - br.left - 6) : 0);
  sysAt = { pg: r.pg, top: r.top, key: posKey() }; viewScrolled = 0;
}
$('#vPrev').onclick = () => viewStep(-1);
$('#vNext').onclick = () => viewStep(1);
$('#vUp').onclick = () => viewSystem(-1);
$('#vDown').onclick = () => viewSystem(1);
$('#vAudio').onclick = () => setViewOnly(false);

/* ---------- Tracks and audio ---------- */
function initialTrack() {
  const avail = byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id)));
  return avail.find(t => t.id === piece.userTrack) || pickMine(avail, trackParts) || avail[0];
}
function sources() {
  if (videoOnly()) return byVoice(getVideos(piece), v => nameParts(v.name)).map(v => ({ id: v.id, label: v.name, parts: nameParts(v.name), cur: v.id === curVideo().id }));
  return byVoice(piece.tracks.filter(t => viewOn() || !missing.includes(t.id))).map(t => ({ id: t.id, label: trackLabel(t), parts: trackParts(t), cur: t.id === activeTrack, offline: !!piece.src && !streamed.has(t.id), own: ownerOf(t) !== null }));
}
function switchView(noRender) {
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
function sourceSheet(full) {
  const only = full === 'track'; full = full === true;
  const { list, trackC, verseCtl, followC, tapC, navC } = playbackParts();
  if (only) return openSheet(videoOnly() ? tx('Video') : tx('Track'), list);
  const [showC, exitRow] = full ? fullExtras() : [null, null];
  // Order: track, verses, then the view (Show + follow the music), then the rest.
  openSheet(full ? tx('Viewing options') : tx('Playback'), ...trackC, verseCtl, showC, followC, full && !viewOn() ? skinCtl() : null, viewOn() ? null : tapC, navC, exitRow);
}
// Track list, verses, follow mode and offline: shared by the playback sheet and the piece's Info sheet.
function playbackParts(inInfo) {
  const src = sources(), vc = verses(), vn = vc ? vc.vi.count : 1, onl = hasOnline();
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
    verseCtl = versesCtl(vn, tx('Verses'));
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
function offlineMark(s) {
  const p = piece, b = h('button', { type: 'button', class: 'trkoff' });
  const paint = saved => {
    b.classList.toggle('saved', saved); b.disabled = false; b.innerHTML = saved ? ICON_OK : ICON_DL; if (saved) b.append(tx('Offline'));
    b.title = saved ? tx('Saved on this device') : tx('Download'); b.setAttribute('aria-label', saved ? tx('{track}: saved on this device. Change', { track: s.label }) : tx('Download {track} to this device', { track: s.label }));
    b.onclick = saved ? () => window.PPX.offlineSheet(p.id) : async () => {
      b.disabled = true; b.textContent = tx('Saving…');
      let ok = false;
      try { await window.PPX.saveAudio(p.id, new Set([s.id])); ok = true; } catch (e) { toast(tx('Could not save: {message}', { message: e.message }), 5000); }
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
  const add = (label, svg, on, fn, cls = '') => {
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
  const name = cur ? (pc.length && pc[0] !== 'P' ? pc.map(c => c === 'F' ? tx('All') : c).join('+').slice(0, 5) : cur.label.slice(0, 4)) : '♪';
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
  const src = sources(), cur = src.find(s => s.cur), btn = $('#ttlBtn'), sub = $('#pPart');
  const many = src.length > 1;
  btn.classList.toggle('pick', many); btn.disabled = false;
  btn.setAttribute('aria-label', tx('{title}. Info, tracks and verses', { title: piece.title || tx('Untitled') }));
  // The verse playing is not shown here (Dan): the subtitle names the track, or the piece's subtitle.
  sub.textContent = many ? '♪ ' + (cur?.label || '') + ' ▾' : (piece.part || '');
  sub.hidden = !sub.textContent;
}
/* ---------- Player bar skin: Comfortable (default, key 'large') or Compact ---------- */
// Both skins share the same buttons/select (same ids, same handlers); switching moves the real
// nodes between the compact row (#progCompact) and the large one (#progLarge), so no state or
// listener is duplicated. Large: speed left of the position bar, time stays right of it; track
// picker left of the transport row, transport centred, loop at the right end (Edit: record and undo on the left); bigger section buttons.
function setBarSkin(skin) { ls.set('barSkin', skin); applyBarSkin(); }
function applyBarSkin() {
  const large = ls.get('barSkin', 'large') === 'large';
  $('#dock')?.classList.toggle('skin-large', large);
  const pc = $('#progCompact'), pl = $('#progLarge'); if (!pc || !pl) return;
  pc.hidden = large; pl.hidden = !large;
  if (large) {
    $('#seekRowL').append($('#speedSel'), $('#navMarks'), $('#seek'), $('#timesBox'), $('#skinBtn'));
    $('#trackGrpL').append($('#recBtn'), $('#trackBtn'), $('#voiceBtn'), $('#undoIco'));
    $('#transportL').append($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#ffBtn'), $('#fwdBtn'));
    $('#loopGrpL').append($('#loopBtn'));
  } else {
    const sr = pc.querySelector('.seekrow'), cr = pc.querySelector('.ctlrow');
    sr.prepend($('#navMarks'), $('#seek')); sr.append($('#timesBox'), $('#skinBtn'));
    cr.prepend($('#prevBtn'), $('#rwBtn'), $('#playBtn'), $('#ffBtn'), $('#fwdBtn'), $('#recBtn'), cr.querySelector('.ctlgap'));
    cr.append($('#trackBtn'), $('#voiceBtn'), $('#speedSel'), $('#undoIco'), $('#loopBtn'));
  }
  if (viewOn()) $('#viewRow').append($('#skinBtn'));   // View only has its own row; the options button goes along
  navMarks(); navSoon();   // the section buttons have another size and another bar to line up with
}
function skinPreview(large) {
  const g = (x, y, w, h2, r, op) => `<rect x="${x}" y="${y}" width="${w}" height="${h2}" rx="${r}" fill="currentColor"${op ? ` opacity="${op}"` : ''}/>`;
  const circ = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor"/>`;
  const body = large
    ? g(2, 8, 7, 5, 2) + g(13, 8.5, 36, 4, 2, .3) + g(53, 8, 9, 5, 2, .5) + g(1, 30, 7, 5, 2, .5) + circ(16, 32.5, 4.5) + circ(32, 32.5, 9) + circ(48, 32.5, 4.5) + g(56, 30, 7, 5, 2, .5)
    : g(4, 6, 56, 4, 2, .3) + g(4, 20, 6, 6, 2) + g(13, 20, 6, 6, 2) + circ(26, 23, 6) + g(33, 20, 6, 6, 2) + g(42, 20, 6, 6, 2) + g(50, 21, 10, 4, 2, .5);
  return `<svg width="64" height="52" viewBox="0 0 64 52" aria-hidden="true">${body}</svg>`;
}
function skinCtl() {
  const cur = ls.get('barSkin', 'large');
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
async function loadTrack(id) {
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
  audio.src = audioURL || url;
  await new Promise(r => { const done = () => { audio.removeEventListener('loadedmetadata', done); audio.removeEventListener('error', done); r(); }; audio.addEventListener('loadedmetadata', done); audio.addEventListener('error', done); });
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
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: piece.title, artist: [piece.part, stripExt(t?.name)].filter(Boolean).join(' · ') }); } catch {}
  return true;
}
function applySpeed() { const r = speed / 100; audio.defaultPlaybackRate = r; audio.playbackRate = r; try { audio.preservesPitch = true; audio.webkitPreservesPitch = true; } catch {} }
function stopAudio() { audio.pause(); takeActive = false; }
function togglePlay() {
  if (viewOn()) return;
  if (!audio.src || !activeTrack) { toast(piece?.tracks.length ? tx('Add the missing audio file first.') : tx('Add a practice track first.')); return; }
  if (activeTrack === SILENT && mode === 'practice' && !piece.anchors.length) { toast(tx('No timings yet: use Next line, or time the text with the clock in Edit.')); return; }
  if (audio.paused) audio.play().catch(e => toast(tx('Could not play: {message}', { message: e.message }))); else audio.pause();
}
let wakeLock = null;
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
  const vc = piece && mode === 'practice' && piece.verseRow ? verses() : null;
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
function othIdxAt(t) {
  if (!pracLook() || !isLyrics() || !model || !textPart()) return -1;
  const a = piece.anchors; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r > curIdx && !forPart(a[r], textPart(), model) ? r : -1;
}
// Practice with a voice part, score points (Dan 2026-12-20): while other parts sing and the singer waits, the
// score marker follows the other parts' points (a fainter marker on their staff) instead of standing still.
// The latest point at time t of any part, when it comes after the singer's own current point; else -1.
// (Dan 2026-12-20: the 2 s rule below; try it out.)
function othPtAt(a, i, t) {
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
function othBand(q, sc) {
  const p = anchorParts(q, null) || '';
  return (p && staffBand(q, p, sc)) || { lines: null };
}
let othPt = -1, compOth = -1, grpOth = [];   // grpOth: lines of other voices in the group being sung ("[+]")
const softRow = el => (el?.closest('.line') || el)?.querySelectorAll('.seg').forEach(e => e.classList.add('othcur'));   // a whole line, as lightRow does
function markOther() {
  scoreEl.querySelectorAll('.seg.othcur').forEach(e => e.classList.remove('othcur'));
  if (!model) return;
  grpOth.forEach(k => softRow(segEls[k]));
  if (othIdx < 0) return;
  const vc = verses();
  const cs = routeSegs(piece.anchors, model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null)[othIdx];
  if (cs >= 0) { for (const k of [cs, ...(model.mates.get(cs) || [])]) segEls[k]?.classList.add('othcur'); if (lastCs < 0 && segEls[cs]) follow(segEls[cs]); }   // nothing of the singer's own is current: follow the other part
}
function findIdx(t) {
  const a = piece.anchors; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  const md = isLyrics() ? model : null, p = partIn(md), bad = mode === 'sync' && md ? badTimes() : null;
  while (r >= 0 && (!forPart(a[r], p, md) || bad?.has(a[r]))) r--;
  return r;
}
/* ---------- Sync: out-of-order lyric timings ---------- */
// A timing is out of order when a later line has an earlier time. Per part, keep the longest run in order; flag the rest.
let badKey = '', badVal = new Set();
function badTimes() {
  if (!model || !isLyrics()) return new Set();
  const an = piece.anchors; let key = an.length + '|' + editFor + '|';
  for (const a of an) key += a.t + ':' + a.line + ':' + a.ch + ':' + (a.parts || '') + ',';
  if (key === badKey && badVal.md === model) return badVal;
  const bad = new Set(), pos = timingPos();
  const parts = editFor ? [editFor] : an.some(a => a.parts) || model.lineParts.some(Boolean) ? ['S', 'A', 'T', 'B'] : [''];
  for (const p of parts) {
    const list = an.filter(a => a.line != null && forPart(a, p, model)).map(a => ({ a, s: pos.get(a) ?? -1, t: a.t })).filter(x => x.s >= 0).sort((x, y) => x.s - y.s || x.t - y.t);
    // Longest run of times in order (patience sorting, from the end, so a tie keeps the earlier lines and flags the later ones).
    const tails = [], tailIdx = [], prev = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const v = -list[i].t;
      let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] <= v) lo = m + 1; else hi = m; }
      tails[lo] = v; tailIdx[lo] = i; prev[i] = lo ? tailIdx[lo - 1] : -1;
    }
    const keep = new Set(); for (let i = tailIdx[tails.length - 1] ?? -1; i >= 0; i = prev[i]) keep.add(i);
    list.forEach((x, i) => { if (!keep.has(i)) bad.add(x.a); });
  }
  badKey = key; badVal = bad; bad.md = model; return bad;
}
// Where each timing sits in reading order (repeats and verse copies routed to the copy being sung).
function timingPos() {
  const rank = new Map(); let k = 0;
  for (const li of model.order) for (const sg of model.lineSegs[li] || []) rank.set(sg.index, k++);
  rank.set(model.fin, k++);   // the end line comes last
  // Position follows the line a timing is on. Only a repeated section shown again ("expand repeats") sends a later timing
  // to its copy; verses sung to the same music are not used here, so a wrong time never moves a line into another verse.
  const m = new Map(); let prev = -1;
  for (const a of [...piece.anchors].sort((x, y) => x.t - y.t)) {
    const k = segOf(a); if (k < 0) continue;
    const g = model.virt.has(a.line) ? null : model.alts?.get(k); let r = rank.get(k) ?? -1;
    if (g) { const rs = g.map(x => rank.get(x) ?? -1).sort((x, y) => x - y); r = rs.find(x => x > prev) ?? rs[0]; }
    m.set(a, r); if (r > prev && !g) prev = r; else if (g) prev = Math.max(prev, r);
  }
  return m;
}
// Timings that belong to the part being edited (explicit part timings, or line timings on lines of that part).
function editsTiming(a) { return a.parts ? a.parts === editFor : !editFor || (model?.timeParts[a.line] || '') === editFor; }
let edSegC = null;
function edSeg(a) {
  const an = piece.anchors; let sig = an.length; for (const x of an) sig += x.t * 1e-6 + (x.line || 0) + x.ch * 1e-3;
  if (!edSegC || edSegC.an !== an || edSegC.sig !== sig || edSegC.md !== model) {
    const m = new Map(), rank = new Map(), prev = new Map(); let k = 0;
    for (const li of model.order) for (const sg of model.lineSegs[li] || []) rank.set(sg.index, k++);
    rank.set(model.fin, k++);
    for (const x of [...an].sort(byT)) {
      if (x.line == null) continue; let sgi = segOf(x); const g = model.virt.has(x.line) ? null : model.alts?.get(sgi);
      if (g) { const key = x.parts || '', pv = prev.get(key) ?? -1; sgi = g.find(y => (rank.get(y) ?? -1) > pv) ?? g[0]; }
      m.set(x, sgi); prev.set(x.parts || '', Math.max(prev.get(x.parts || '') ?? -1, rank.get(sgi) ?? -1));
    }
    edSegC = { an, sig, md: model, m };
  }
  return edSegC.m.get(a) ?? segOf(a);
}
function lineTimings(seg) { return piece.anchors.filter(x => x.line != null && edSeg(x) === seg); }
function lineTiming(seg) { const c = lineTimings(seg); return c.find(x => forPart(x, editFor, model) && editsTiming(x)) || c.find(x => forPart(x, editFor, model)) || c[0]; }
/* ---------- Repeated sections ---------- */
// A label with no words of its own ("[Chorus]" again) shows the earlier section's lines as copies. Each copy has its own
// times, kept on its copied lines. A copy that gets a time on its first line and has none on the others takes the gaps of
// the section it copies, shifted to that start. "[Chorus] [=]" keeps those gaps for good: its later lines follow along.
function copyPairs(md, li) {
  const rs = md.repSec?.get(li); if (!rs) return [];
  const out = [];
  for (const vl of rs.lines) {
    const sl = md.repOf.get(vl)?.src, a = md.lineSegs[vl] || [], b = md.lineSegs[sl] || [];
    a.forEach((sg, i) => { if (b[i]) out.push([b[i], sg]); });
  }
  return out;
}
function sameCopySeg(seg) {
  const sg = model?.segs[seg], rp = sg && model.repOf?.get(sg.line); if (!rp || !model.sameSec?.has(rp.sec)) return null;
  const pr = copyPairs(model, rp.sec); if (!pr.length || pr[0][1] === sg) return null;
  return { name: labelDisp(model.labels[model.repSec.get(rp.sec).src]) };
}
function copyTimes() {
  const v = piece?.score && viewsOf(piece).lv; if (!v) return false;
  const md = lyricModel(v.score); tidyGroups(md); if (!md.repSec?.size) return false;
  let an = viewAnchors(piece, v), changed = false;
  const key = a => a.parts || '', lim = v.active && model ? onePassEnd() : Infinity;
  for (const [li, rs] of md.repSec) {
    const pr = copyPairs(md, li); if (!pr.length) continue;
    if (pr[0][1].index >= lim) continue;   // one-verse track: later passes reuse the first pass's times
    // "0:45 [Chorus]": a time typed on a repeat's label goes to its first copied line
    if (an.some(a => a.line === li)) { const f = pr[0][1]; an = an.map(a => a.line === li ? { ...a, line: f.line, ch: f.ch } : a); changed = true; }
    const on = sg => an.filter(a => a.line != null && segOf(a, md) === sg.index);
    const keys = new Set(on(pr[0][1]).map(key));
    for (const P of keys) {
      const srcT = sg => on(sg).filter(a => key(a) === P).sort(byT)[0]?.t;
      const c0 = on(pr[0][1]).find(a => key(a) === P && !a.via), t0 = srcT(pr[0][0]); if (!c0 || t0 == null) continue;
      const same = md.sameSec.has(li), rest = pr.slice(1);
      if (!same && rest.some(([, c]) => on(c).some(a => key(a) === P))) continue;   // the copy already has its own times
      for (const [s_, c] of rest) {
        const ts = srcT(s_), want = ts == null ? null : Math.max(0, c0.t + ts - t0), have = on(c).filter(a => key(a) === P);
        if (have.length === (want == null ? 0 : 1) && (want == null || have[0].t === want)) continue;
        an = an.filter(a => !have.includes(a));
        if (want != null) an.push({ t: want, line: c.line, ch: c.ch, ...(P ? { parts: P } : {}) });
        changed = true;
      }
    }
  }
  if (!changed) return false;
  setViewAnchors(piece, v, an.sort(byT));
  if (typeof curIdx !== 'undefined') curIdx = -2;
  requestAnimationFrame(() => refreshGutter());
  return true;
}
// Inferred times (shown grey in the gutter, not editable there): an untimed line takes the time practice gives it.
// One-verse tracks: a line after the first pass gets its time from the matching line of the first pass. An untimed
// verse sung to an earlier timed one (verseInfo base) takes that verse's times. A repeated section's copied lines
// ("[Chorus]" again) take the times of the lines they copy, after the first pass or once an earlier verse reuses times.
function autoTiming(seg) {
  const late = lateSeg(seg);
  let sg = model.segs[seg]; if (!sg) return null;
  const vi = verseInfo(model, piece.anchors);
  const afterAlt = li => { const bi = vi.blocks.indexOf(vi.blockOfLine.get(li)); return bi > 0 && vi.blocks.slice(0, bi).some(b => b.base); };
  let from = null;
  for (let n = 0; n < 8; n++) {
    const li = sg.line, k = Math.max(0, (model.lineSegs[li] || []).indexOf(sg));
    let tl = null;
    if (model.virt.has(li)) { if (!late && !afterAlt(li)) return null; tl = model.repOf.get(li)?.src; }
    else { const b = vi.blockOfLine.get(li); if (!b?.base) return null; tl = b.base.lines[b.lines.indexOf(li)]; }
    const ts = tl != null && model.lineSegs[tl]; if (!ts?.length) return null;
    sg = ts[Math.min(k, ts.length - 1)]; from = from ?? tl;
    const a = lineTiming(sg.index); if (a) return { t: a.t, from, copy: model.virt.has(model.segs[seg].line) };
  }
  return null;
}
// ▶ left of a time in the gutter: play from that moment (the time itself opens its menu).
function playBtn(t) {
  const b = h('button', { type: 'button', class: 'gplay', 'aria-label': tx('Play from {time}', { time: fmt(t) }), onclick: e => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); lastUserScroll = 0; playFrom(Math.max(0, t - 300)); } });
  b.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>'; return b;
}
function refreshGutter() {
  // raw text view: timings set with Next, Undo or the panel show up in it while it holds no typed changes
  if (rawTa?.isConnected) { if (rawTa.value.replace(/\s+$/, '') === rawBase) { const st = rawTa.selectionStart; rawBase = rawTextNow(); if (rawTa.value !== rawBase) { rawTa.value = rawBase; rawTa.setSelectionRange(st, st); } } return; }
  if (!lyricEditable() || !model) return;
  const bad = badTimes(), lim = onePassEnd();
  scoreEl.querySelectorAll('.gtimes').forEach(box => {
    const seg = +box.dataset.seg, hd = model.segs[seg]?.with;
    if (hd != null) {   // "[+]": the time of the line it goes with; a tap opens that one's menu
      const src = scoreEl.querySelector(`.gtimes[data-seg="${hd}"] .gtime`); box.textContent = '';
      const b = h('button', { type: 'button', class: 'gtime auto', title: tx('Same time as the line above'), 'aria-label': tx('Same time as the line above') }, src?.firstChild?.textContent || '–');
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); scoreEl.querySelector(`.gtimes[data-seg="${hd}"] .gtime`)?.click(); };
      box.append(h('span', { class: 'grow' }, h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b)); return;
    }
    const cs = sameCopySeg(seg);
    if (cs) {   // "[Chorus] [=]": the copy's lines after its first follow the section it copies
      const a = lineTiming(seg); box.textContent = '';
      const b = h('button', { type: 'button', class: 'gtime auto', 'data-seg': seg, title: tx('Same times as “{name}”, from this section’s first line', { name: cs.name }) }, a ? fmt(a.t) : '–');
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); toast(tx('This section keeps the times of “{name}” ([=] on its label). Set its first line, or remove [=] to time each line.', { name: cs.name }), 4200); };
      box.append(h('span', { class: 'grow' }, a ? playBtn(a.t) : h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b)); return;
    }
    const all = lineTimings(seg), au = all.length ? null : autoTiming(seg);
    const multi = all.length > 1 && all.some(x => x.parts);
    const list = multi ? [...all].sort((x, y) => x.t - y.t) : [lineTiming(seg)].filter(Boolean);
    box.textContent = ''; box.classList.toggle('multi', multi);
    const late = lateSeg(seg);
    if (!list.length) {
      const b = h('button', { type: 'button', class: 'gtime' + (au ? ' auto' : ' none'), 'data-seg': seg, title: au ? (au.copy ? tx('Automatic: same as the line this repeat copies') : tx('Automatic: same as the matching line in the first verse')) : '',
        'aria-label': au ? tx('Automatic {time}, from the first verse. Hear it', { time: fmt(au.t) }) : late ? tx('No timing: this track has one verse') : tx('No timing yet. Options') }, au ? fmt(au.t) : '–');
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); commitLyricEdits();
        if (au?.copy && !late) return toast(tx('This repeat uses the times of the section it copies. Change them there, or tap ▶ to hear it.'), 4200);
        if (au) return toast(tx('This verse uses the first verse’s timings. Change them there.'));
        if (late) return toast(tx('This track has one verse. Later verses reuse its timings.'));
        timePop(seg, null); };
      box.append(h('span', { class: 'grow' }, au ? playBtn(au.t) : h('span', { class: 'gplay none', 'aria-hidden': 'true' }), b));
    } else for (const a of list) {
      const pl = a.parts ? partsLabel(a.parts) : multi ? tx('All') : '';
      const cf = lineConflicts(a), pn = a.via ? tx('Time of point {n}', { n: linkedPoint(seg) }) : cf.length ? tx('Point {n} has another time ({time})', { n: cf[0].n, time: fmt(cf[0].t, true) }) : '';
      const b = h('button', { type: 'button', title: pn || null, class: 'gtime' + (a.via ? ' auto' : '') + (cf.length ? ' conf' : '') + (a === stretchFrom ? ' sfrom' : '') + (isJust(a) ? ' just' : '') + (bad.has(a) ? ' bad' : '') + (multi && editFor && !forPart(a, editFor, model) ? ' dim' : ''), 'data-seg': seg,
        'aria-label': (bad.has(a) ? tx('Out of order:') + ' ' : '') + (pl ? tx('{time} for {parts}. Hear it and fix it', { time: fmt(a.t), parts: pl }) : tx('{time}. Hear it and fix it', { time: fmt(a.t) })) + (pn ? '. ' + pn : '') }, fmt(a.t), multi ? h('small', null, pl) : null);
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); timePop(seg, a); };
      box.append(h('span', { class: 'grow' }, playBtn(a.t), b));
    }
    const ln = box.closest('.line'); if (ln) ln.style.minHeight = multi ? (list.length * 2.1) + 'rem' : '';
  });
}
function stretchTo(a, l2) {
  const f = stretchFrom?.t, l = a.t;
  if (f == null || !(l > f) || !(l2 > f + 100)) return toast(tx('Play past the start of the stretch first.'));
  const m = x => x <= f ? x : x <= l ? Math.round(f + (x - f) * (l2 - f) / (l - f)) : Math.round(x + l2 - l);
  pushUndoAll(); takeActive = false;
  for (const host of [piece, piece.alt]) if (host?.anchors) { for (const x of host.anchors) x.t = m(x.t); host.anchors.sort(byT); }
  stretchFrom = a;   // the next stretch can go on from here
  deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
  toast(tx('Stretched: {time} is now {time2}, the lines between scaled and the ones after moved with it. The next stretch starts here. Undo brings back the times before.', { time: fmt(l, true), time2: fmt(l2, true) }), 6000);
}
/* ---------- Copy timings from one section to another ---------- */
// Sections are the [Verse 1] / [Chorus] blocks (or blank-line blocks in older pieces). A section's timings can be copied
// to any other section: same gaps between lines, a new start time. Lines are matched in order (line 1 to line 1 …).
function copySections() {
  if (!model?.lineSegs) return [];
  const blocks = verseInfo(model, piece.anchors).blocks.filter(b => !b.virtual && b.lines.length);
  return blocks.map((b, i) => {
    const name = labelDisp(b.name) || tx('Section {n}', { n: i + 1 });
    // Each line's segments with the time the edited part follows there. A section that repeats can hold two times on a
    // line (one per pass): take them in order, so a later pass doesn't mix into the first one.
    let prev = -Infinity; const src = [];
    b.lines.forEach((li, j) => (model.lineSegs[li] || []).forEach((sg, k) => {
      const c = lineTimings(sg.index).filter(a => forPart(a, editFor, model)).map(a => a.t).sort((x, y) => x - y);
      if (!c.length) return; const t = c.find(x => x >= prev) ?? c[0]; prev = t; src.push({ j, k, t });
    }));
    return { ...b, name, src };
  });
}
function copyTimingsSheet(tgt) {
  const all = copySections(); tgt = all.find(b => b.lines[0] === tgt.lines[0]) || tgt;
  const srcs = all.filter(b => b !== tgt && b.src.length); if (!srcs.length) return toast(tx('No other section has timings to copy yet.'));
  const nm = b => { const same = all.filter(x => x.name === b.name); return same.length > 1 ? b.name + ' (' + (same.indexOf(b) + 1) + ')' : b.name; };
  const snip = b => { const t = model.lines[b.lines[0]] || ''; return t.slice(model.prefixEnd[b.lines[0]] || 0).trim().slice(0, 40); };
  // Prefer a section with the same name (Verse 1 → Verse 2, Chorus → Chorus), then one with as many lines, then the one just before.
  const stem = b => b.name ? secStem(b.name) : '';
  const ti = all.indexOf(tgt), before = srcs.filter(b => all.indexOf(b) < ti).reverse();
  let src = [x => stem(x) === stem(tgt) && x.lines.length === tgt.lines.length, x => stem(x) === stem(tgt), x => x.lines.length === tgt.lines.length, () => true]
    .reduce((r, ok) => r || before.find(ok) || null, null) || srcs[0];
  const own = tgt.src.length ? tgt.src[0].t : null;
  const startIn = h('input', { type: 'text', id: 'cpStart', autocomplete: 'off', value: fmtTs(own ?? nowMs()), style: 'width:7em' });
  const nowB = h('button', { type: 'button', class: 'btn' }, tx('Now'));
  nowB.onclick = () => { startIn.value = fmtTs(nowMs()); };
  const ownB = own != null ? h('button', { type: 'button', class: 'btn', onclick: () => { startIn.value = fmtTs(own); } }, tx('Its own ({time})', { time: fmt(own, true) })) : null;
  const note = h('span', { class: 'muted small' });
  const list = h('div', { class: 'col', style: 'display:flex;flex-direction:column;gap:6px' });
  const fill = () => {
    list.textContent = '';
    for (const b of srcs) list.append(h('button', { type: 'button', class: 'opt' + (b === src ? ' sel' : ''), style: 'text-align:left;background:var(--surface);width:100%', onclick: () => { src = b; fill(); } },
      h('span', { class: 'check' }), h('div', null, h('b', null, nm(b)), h('span', { class: 'muted small', style: 'display:block' }, fmt(b.src[0].t, true) + ' · ' + txn('{n} lines', b.lines.length) + (snip(b) ? ' · ' + snip(b) : '')))));
    const dl = src.lines.length - tgt.lines.length;
    note.textContent = tx('Keeps the gaps between the lines of {name} and moves them to start at this time. Line 1 goes to line 1, line 2 to line 2, and so on.', { name: nm(src) })
      + (dl > 0 ? ' ' + txn('{name} has {n} more lines; those are left out.', dl, { name: nm(src) }) : dl < 0 ? ' ' + txn('{name} has {n} more lines; they stay without a time.', -dl, { name: nm(tgt) }) : '')
      + (tgt.src.length ? ' ' + (editFor ? tx('The times {name} has now for {parts} are replaced.', { name: nm(tgt), parts: partsLabel(editFor) }) : tx('The times {name} has now are replaced.', { name: nm(tgt) })) : '');
  };
  fill();
  openSheet(tx('Copy timings to {nm}', { nm: nm(tgt) }),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Copy from')), list),
    h('div', { class: 'field' }, h('label', { for: 'cpStart' }, tx('Start {nm} at', { nm: nm(tgt) })), h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, startIn, nowB, ownB), note),
    h('button', { class: 'btn primary', onclick: () => {
      const v = startIn.value.trim();
      const ms = typedMs(v); if (ms == null) return toast(tx('Type a start time like 1:23 or 1:23.4.'));
      if (copyTimings(src, tgt, ms)) closeSheet();
    } }, tx('Copy timings')));
}
function copyTimings(src, tgt, start) {
  commitLyricEdits();
  const segsOf = b => b.lines.flatMap(li => model.lineSegs[li] || []);
  if (segsOf(tgt).some(sg => lateSeg(sg.index))) { toast(tx('This track has one verse. Later verses reuse its timings.')); return false; }
  const off = start - src.src[0].t;
  const add = [];
  for (const { j, k, t } of src.src) {
    const li = tgt.lines[j], sg = li != null && model.lineSegs[li]?.[k]; if (!sg || sg.with != null) continue;
    const lp = model.timeParts[li] || '';
    add.push({ t: Math.max(0, Math.round(t + off)), line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined });
  }
  if (!add.length) { toast(tx('No lines to copy to.')); return false; }
  const tset = new Set(segsOf(tgt).map(sg => sg.index));
  pushUndo(); takeActive = false; stretchFrom = null;
  piece.anchors = [...piece.anchors.filter(a => !(a.line != null && tset.has(segOf(a)) && editsTiming(a))), ...add].sort(byT);
  deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
  const bad = badTimes(), nb = add.filter(a => bad.has(piece.anchors.find(x => x.line === a.line && x.ch === a.ch && x.t === a.t))).length;
  toast(txn('Copied {n} timings to {name}, starting at {time}.', add.length, { name: tgt.name, time: fmt(add[0].t, true) }) + (nb ? ' ' + txn('{n} are out of order with the lines around them (shown red).', nb) : '') + ' ' + tx('Undo brings back the times before.'), 5000);
  return true;
}
// A repeated section ("[Chorus]" again, words copied): its segs, and the matching segs of the section it copies.
function copyOfSeg(seg) {
  const li = model.segs[seg]?.line; if (li == null || !model.virt.has(li)) return null;
  const cp = (model.copies || []).find(c => c.lines.includes(li)); if (!cp) return null;
  const segs = [], srcSegs = [];
  for (const vl of cp.lines) { const sl = model.srcOf.get(vl); (model.lineSegs[vl] || []).forEach(sg => { const k = model.byKey.get(sl + ':' + sg.ch); if (k == null) return; segs.push(sg.index); srcSegs.push(k); }); }
  return { ...cp, segs, srcSegs };
}
// Once the first line of a repeat has a time, its other lines take the gaps of the section it copies: only lines
// without a time of their own, or all of them for "[=]" (same times). Called right after a time is set.
function fillCopy(seg) {
  const cp = copyOfSeg(seg); if (!cp || cp.segs[0] !== +seg) return 0;
  const first = lineTimings(seg).find(x => editsTiming(x)), s0 = lineTimings(cp.srcSegs[0]).find(x => forPart(x, editFor, model));
  if (!first || !s0) return 0;
  const add = [];
  cp.segs.forEach((sg, j) => {
    if (j === 0) return;
    const own = lineTimings(sg).filter(x => editsTiming(x)); if (own.length && !cp.same) return;
    const st = lineTimings(cp.srcSegs[j]).find(x => forPart(x, editFor, model)); if (!st) return;
    const g = model.segs[sg], lp = model.timeParts[g.line] || '';
    piece.anchors = piece.anchors.filter(x => !own.includes(x));
    add.push({ t: Math.max(0, Math.round(first.t + st.t - s0.t)), line: g.line, ch: g.ch, parts: editFor && editFor !== lp ? editFor : undefined });
  });
  if (add.length) { piece.anchors = [...piece.anchors, ...add].sort(byT); edSegC = null; }
  return add.length;
}
function closeTimePop() { document.querySelector('.tpop')?.remove(); }
function timePop(seg, anchor) {
  closeTimePop();
  const pop = h('div', { class: 'tpop', role: 'dialog', 'aria-label': tx('Timing') });
  const lbl = h('span', { class: 'tpop-t' });
  // Edits go to this exact time. Undo swaps the list, so check it is still there.
  const cur = () => anchor && piece.anchors.includes(anchor) ? anchor : null;
  const show = () => { const a = cur(); lbl.textContent = a ? fmt(a.t, true) + (a.parts ? ' · ' + partsLabel(a.parts) : '') + (badTimes().has(a) ? ' ' + tx('(out of order)') : '') : tx('No timing'); minus.disabled = plus.disabled = rm.disabled = sep.disabled = shf.disabled = !a; rm.hidden = !!a?.via; if (a?.via) lbl.textContent += ' · ' + tx('Time of point {n}', { n: linkedPoint(+seg) }); drawConf(); };
  const done = () => { deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter(); };
  // The line's point has, or had, another time: pick one of the two.
  const conf = h('div', { class: 'tpconf' });
  const drawConf = () => {
    conf.textContent = ''; const a = cur(); if (!a) return;
    for (const c of lineConflicts(a)) {
      const settle = use => { const x = cur(); if (!x) return; pushUndo(); takeActive = false;
        if (c.lo) piece.loose = piece.loose.filter(l => l !== c.lo); else if (!use) c.s.t = x.t;
        if (use) { x.t = c.t; delete x.auto; }
        piece.anchors.sort(byT); done(); renderDots(); timePop(seg, x); };
      conf.append(h('div', { class: 'tpconf-row' }, h('span', null, c.lo ? tx('Point {n} was at {time}.', { n: c.n, time: fmt(c.t, true) }) : tx('Point {n} is at {time}.', { n: c.n, time: fmt(c.t, true) })),
        h('button', { type: 'button', class: 'btn', onclick: () => settle(true) }, tx('Use {time}', { time: fmt(c.t, true) })), h('button', { type: 'button', class: 'btn', onclick: () => settle(false) }, tx('Keep {time}', { time: fmt(a.t, true) }))));
    }
  };
  // Nudging moves the time and cues the audio just before it, but never starts playback.
  const nudge = d => { const a = cur(); if (!a) return; pushUndo(); takeActive = false; a.t = Math.max(0, a.t + d); delete a.auto; piece.anchors.sort((x, y) => x.t - y.t);
    // The text and the popup stay where they are: hold follow-along as if the user had just scrolled.
    lastUserScroll = Date.now(); done(); show(); seekTo(Math.max(0, a.t - 500), true); };
  const minus = h('button', { type: 'button', class: 'btn', 'aria-label': tx('Earlier by a tenth of a second'), onclick: () => nudge(-100) }, '−0.1s');
  const plus = h('button', { type: 'button', class: 'btn', 'aria-label': tx('Later by a tenth of a second'), onclick: () => nudge(100) }, '+0.1s');
  const rm = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (!a) return; closeTimePop(); pushUndo(); takeActive = false; piece.anchors = piece.anchors.filter(x => x !== a); if (+seg === firstSeg()?.index && !lineTimings(+seg).length) piece.noAutoStart = firstKey(); done(); toast(tx('Removed this time. Undo brings it back.')); } }, tx('Remove'));
  const sep = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (a) { closeTimePop(); splitTimeSheet(seg, a); } } }, tx('Time per part…'));
  const rr = !lateSeg(+seg) ? h('button', { type: 'button', class: 'btn', onclick: () => { closeTimePop(); startRerec(+seg); } }, tx('Re-record from here')) : null;
  const clr = h('button', { type: 'button', class: 'btn danger', onclick: () => { closeTimePop(); clearSheet(+seg); } }, tx('Clear times…'));
  const shf = h('button', { type: 'button', class: 'btn', onclick: () => { const a = cur(); if (a) { closeTimePop(); shiftSheet(a); } } }, tx('Shift later times…'));
  // Now: sets this line's time (for the part being edited) to the playing position. While playing, the tap delay
  // correction applies as with Next; while paused, the exact position is used.
  const setNow = () => {
    if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
    if (lateSeg(+seg)) return toast(tx('This track has one verse. Later verses reuse its timings.'));
    const sg = model.segs[seg]; if (!sg) return;
    const t = Math.max(0, Math.round(nowMs() - (audio.paused ? 0 : offsetMs * (speed / 100))));
    const lp = linePartsOf(sg.line), old = lineTimings(seg).find(x => editsTiming(x));
    pushUndo(); takeActive = false;
    const a = { t, line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined };
    piece.anchors = [...piece.anchors.filter(x => x !== old), a].sort(byT);
    if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
    const nf = fillCopy(seg);
    done(); renderDots(); timePop(seg, a);
    if (nf) toast(txn('The other {n} lines of this repeat took the gaps of the section it copies.', nf));
    if (badTimes().has(a)) toast(tx('This time is out of order with the lines around it (shown red).'));
  };
  const nowB = h('button', { type: 'button', class: 'btn tnum' + (cur() ? '' : ' primary'), 'aria-label': tx('Set this line’s time to the playing position'), onclick: setNow }, tx('Now'));
  const updNow = () => { if (!nowB.isConnected) return; nowB.textContent = tx('Now ({time})', { time: fmt(nowMs(), true) }); requestAnimationFrame(updNow); }; requestAnimationFrame(updNow);
  // Stretch: this time is the fixed start; play on, tap a later time, and "Stretch to now" moves that one to the
  // playing position. The times between scale evenly; later times move by the same amount.
  const sf = stretchFrom && piece.anchors.includes(stretchFrom) ? stretchFrom : null, a0 = cur();
  let st = null;
  if (a0 && sf && sf !== a0 && a0.t > sf.t) {
    st = h('button', { type: 'button', class: 'btn primary tnum', onclick: () => { const a = cur(); if (!a) return; closeTimePop(); stretchTo(a, nowMs()); } }, tx('Stretch to now'));
    const upd = () => { if (!st.isConnected) return; const n = nowMs(); st.textContent = tx('Stretch to now ({time})', { time: fmt(n, true) }); st.disabled = n <= sf.t + 100; requestAnimationFrame(upd); }; requestAnimationFrame(upd);
  }
  const sfBtn = a0 && sf !== a0 ? h('button', { type: 'button', class: 'btn', onclick: () => { stretchFrom = cur(); closeTimePop(); refreshGutter(); toast(tx('Stretch starts here. Play, then tap a later time and choose “Stretch to now” when the music reaches it.'), 5000); } }, sf ? tx('Stretch from here instead') : tx('Stretch from here'))
    : a0 && sf === a0 ? h('button', { type: 'button', class: 'btn', onclick: () => { stretchFrom = null; closeTimePop(); refreshGutter(); } }, tx('Cancel stretch')) : null;
  const cps = copySections(), cpBlk = cps.find(b => b.lines.includes(model.segs[seg]?.line));
  const cp = cpBlk && cps.some(b => b !== cpBlk && b.src.length) ? h('button', { type: 'button', class: 'btn', onclick: () => { closeTimePop(); copyTimingsSheet(cpBlk); } }, tx('Copy timings…')) : null;
  pop.append(...[lbl, nowB, minus, plus, rm, sep, shf, st, sfBtn, cp, rr, clr].filter(Boolean), conf); show();
  pop.addEventListener('pointerdown', e => e.preventDefault());
  pop.dataset.seg = seg; document.body.append(pop);
  // Running times: each button keeps the width of its widest time, so the buttons after it never shift.
  for (const [b, k] of [[nowB, 'Now ({time})'], [st, 'Stretch to now ({time})']]) if (b) {
    const tx0 = b.textContent; b.textContent = tx(k, { time: fmt(Math.max(nowMs(), (audio.duration || 0) * 1000), true).replace(/\d/g, '0') });
    b.style.minWidth = b.offsetWidth + 'px'; b.textContent = tx0;
  }
  placePop(pop);
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('.tpop, .gtime')) closeTimePop(); }, true);
document.addEventListener('scroll', () => { const pop = document.querySelector('.tpop'); if (pop) placePop(pop); }, { capture: true, passive: true });
function placePop(pop) {
  const q = `[data-seg="${pop.dataset.seg}"]`, btn = (pop.classList.contains('ppop') && scoreEl.querySelector('.gpt' + q)) || scoreEl.querySelector('.gtime' + q) || scoreEl.querySelector('.gpt' + q); if (!btn) return closeTimePop();
  // Below the whole line (or above it near the bottom), so the words of the line stay visible.
  const r = (btn.closest('.line') || btn).getBoundingClientRect(), w = pop.offsetWidth, hgt = pop.offsetHeight, vw = document.documentElement.clientWidth;
  if (r.bottom < 0 || r.top > window.innerHeight) { pop.style.visibility = 'hidden'; return; }
  pop.style.visibility = '';
  pop.style.left = Math.max(8, Math.min(vw - w - 8, btn.getBoundingClientRect().left)) + 'px';
  const bot = main.getBoundingClientRect().bottom || window.innerHeight;
  pop.style.top = (r.bottom + 4 + hgt > bot - 8 ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
}
// Give one or more parts their own time on this line (a copy of this time to start with; nudge it after).
function splitTimeSheet(seg, a) {
  let cur = editFor;
  openSheet(tx('Separate time for a part'), partsToggles(cur, v => { cur = v; }, null, true),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Pick the part that comes in at a slightly different moment on this line. It gets its own copy of this time, which you can then nudge. The others keep the shared time.')),
    h('button', { class: 'btn primary', onclick: () => {
      if (!cur) return toast(tx('Pick a part, for example T+B.'));
      if (lineTimings(seg).some(x => x.parts === cur)) { closeSheet(); return toast(tx('{partsLabel} already has its own time on this line.', { partsLabel: partsLabel(cur) })); }
      closeSheet(); pushUndo(); takeActive = false;
      const n = { t: a.t, line: a.line, ch: a.ch, parts: cur };
      piece.anchors = [...piece.anchors, n].sort((x, y) => x.t - y.t);
      deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
      timePop(seg, n);
      toast(tx('{partsLabel} has its own time on this line now. Nudge it to fit.', { partsLabel: partsLabel(cur) }));
    } }, tx('Add')));
}
// Clear the timings of the part being edited: this line, its section, this line and the lines below (text order), or all.
// Shift: this time and every later one (same part rule as clearing; score points only when editing All) move
// by the same amount. Lines without a time stay untimed.
function shiftSheet(a0) {
  commitLyricEdits();
  const hits = () => piece.anchors.filter(a => a.t >= a0.t && (a.line != null ? editsTiming(a) : !editFor));
  const n = hits().length;
  const go = d => {
    if (!piece.anchors.includes(a0)) return closeSheet();
    const l = hits(); if (!l.length || !d) return closeSheet();
    if (rerec) stopRerec();
    pushUndo(); takeActive = false;
    for (const a of l) a.t = Math.max(0, Math.round(a.t + d));
    piece.anchors.sort(byT); closeSheet();
    deriveLinked(); vCache = null; savePiece(); curIdx = -2; compIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel();
    const nb = l.filter(a => badTimes().has(a)).length;
    toast(txn('Moved {n} timings by {s} s.', l.length, { s: (d > 0 ? '+' : '−') + (Math.abs(d) / 1000).toFixed(1) }) + (nb ? ' ' + txn('{n} are out of order with the lines around them (shown red).', nb) : '') + ' ' + tx('Undo brings back the times before.'), 4200);
  };
  const amt = h('input', { type: 'text', id: 'shAmt', autocomplete: 'off', placeholder: '-1.5', style: 'width:6em' });
  const q = d => h('button', { type: 'button', class: 'btn', onclick: () => go(d) }, (d > 0 ? '+' : '−') + Math.abs(d) / 1000 + ' s');
  const typed = () => { const m = amt.value.trim().replace(',', '.').replace(/^[−–]/, '-').match(/^([+-]?)(.+)$/), ms = m ? typedMs(m[2]) : null; if (ms == null) return toast(tx('Type seconds like -1 or +0.5.')); go(m[1] === '-' ? -ms : ms); };
  amt.onkeydown = e => { if (e.key === 'Enter') typed(); };
  openSheet(editFor ? tx('Shift times for {parts}', { parts: partsLabel(editFor) }) : tx('Shift times'),
    h('p', { class: 'muted small', style: 'margin:0' }, txn('Moves {n} timings, from this one ({time}) on, by the same amount. Untimed lines stay untimed.', n, { time: fmt(a0.t, true) })),
    h('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap' }, q(-1000), q(-500), q(-100), q(100), q(500), q(1000)),
    h('div', { class: 'field' }, h('label', { for: 'shAmt' }, tx('Other amount (seconds)')), h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center' }, amt, h('button', { type: 'button', class: 'btn primary', onclick: typed }, tx('Shift')))));
}
function clearSheet(seg) {
  commitLyricEdits();
  const blk = verseInfo(model, piece.anchors).blocks.find(b => !b.virtual && b.lines.includes(model.segs[seg]?.line));
  const name = blk ? labelDisp(blk.name) || tx('this section') : '';
  const b = (label, scope) => h('button', { class: 'btn' + (scope === 'all' ? ' danger' : ''), onclick: () => { closeSheet(); clearTimes(seg, scope, blk); } }, label);
  openSheet(editFor ? tx('Clear times for {parts}', { parts: partsLabel(editFor) }) : tx('Clear times'),
    b(tx('This line'), 'line'), blk ? b(tx('Section: {name}', { name }), 'section') : null, b(tx('From here down'), 'from'), b(tx('All lines'), 'all'),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Undo brings cleared times back.')));
}
function clearTimes(seg, scope, blk) {
  commitLyricEdits();
  let hit;
  if (scope === 'from') {
    let r0 = 0; for (const li of model.order) { if ((model.lineSegs[li] || []).some(sg => sg.index === seg)) break; r0 += (model.lineSegs[li] || []).length; }
    const pos = timingPos(); hit = a => (pos.get(a) ?? -1) >= r0;
  } else if (scope === 'section' && blk) {
    const segs = new Set(blk.lines.flatMap(li => (model.lineSegs[li] || []).map(sg => sg.index))); hit = a => segs.has(segOf(a));
  } else if (scope === 'line') hit = a => segOf(a) === seg;
  else hit = () => true;
  const sel = a => a.line != null && hit(a);
  const keep = piece.anchors.filter(a => !(sel(a) && editsTiming(a)));
  const n = piece.anchors.length - keep.length;
  if (!n) return toast(editFor && piece.anchors.some(a => sel(a) && forPart(a, editFor, model)) ? tx('These timings are shared with other parts. Set “Timings for” to All to clear them.') : tx('No timings to clear here.'));
  if (rerec) stopRerec();
  pushUndo(); takeActive = false; piece.anchors = keep;
  deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
  autoFirstTime();   // the first line keeps its 0:00 start
  toast((editFor ? txn('Cleared {n} timings for {parts}. Undo brings them back.', n, { parts: partsLabel(editFor) }) : txn('Cleared {n} timings. Undo brings them back.', n)), 4200);
}
// Next timing after index i that the current part follows.
function nextFor(a, i, md) { const p = partIn(md); let k = i + 1; while (k < a.length && !forPart(a[k], p, md)) k++; return k; }
// After a section without words ([Intro]): where the words start. The singer's next timing, or an earlier line
// that another part sings (S+A start the verse, T+B join later): the section ends there for everyone.
function wordsAt(a, i, md) {
  const k = nextFor(a, i, md); if (!md || i < 0 || !a[i]) return k;
  const s = segOf(a[i], md), off = offTrackLines(md);
  for (let j = i + 1; j < k; j++) {
    const x = a[j]; if (x.line == null || x.t <= a[i].t) continue;
    const g = segOf(x, md), sg = md.segs[g];
    if (g >= 0 && g !== s && sg && !sg.empty && !off.has(sg.line)) return j;
  }
  return k;
}
// Practice: once another part's words have started after a section without words, that section is over for this
// singer too. Nothing of theirs is current (the other part's line has the soft highlight) until their own line comes.
function introOver(a, i, t, md) {
  if (!pracLook() || !md || i < 0 || !md.segs[segOf(a[i], md)]?.empty) return false;
  const w = wordsAt(a, i, md); return w < a.length && a[w].t <= t;
}
function tick() {
  if (!piece) return;
  const t = nowMs();
  updateTimes();
  let i = findIdx(t); if (introOver(piece.anchors, i, t, isLyrics() ? model : null)) i = -1;
  if (i !== curIdx) { curIdx = i; highlight(); }
  const o = othIdxAt(t); if (o !== othIdx) { othIdx = o; markOther(); }
  if (!isLyrics() && piece.score) { const op = othPtAt(piece.anchors, curIdx, t); if (op !== othPt) { othPt = op; highlight(); } }
  tpFollow();
  compTick(t);
  scrollAhead(t);
  navTick(t);
  cdTick(t);
}
// A section without words ([Intro], [Interlude]): count down the seconds to the next line while it plays,
// shown beside its dash; the last five seconds are big. Main pane and the second pane, practice only.
let cdEls = [];
function cdTick(t) {
  const want = [];
  if (piece && pracLook()) {
    const rate = audio.playbackRate || 1;
    const add = (md, els, idx, cs, a) => {
      if (!md || cs < 0 || idx < 0 || !md.segs[cs]?.empty || md.segs[cs].mark) return;
      const k = wordsAt(a, idx, md); if (k >= a.length) return;
      const left = (a[k].t - t) / 1000 / rate; if (!(left > 0)) return;
      const row = els[cs]?.parentNode; if (row) want.push([row, Math.ceil(left)]);
    };
    if (model && !manualOn()) add(model, segEls, curIdx, lastCs, piece.anchors);
    if (compModel && splitOn() && !compMain.hidden && compIdx >= 0) add(compModel, compSegEls, compIdx, compCs, compAnchors());
  }
  cdEls = cdEls.filter(el => { if (want.some(w => w[0] === el.parentNode)) return true; el.remove(); return false; });
  for (const [row, n] of want) {
    let el = cdEls.find(e => e.parentNode === row);
    if (!el) { el = h('span', { class: 'cd', 'aria-live': 'off' }); row.append(el); cdEls.push(el); }
    const txt = n > 5 ? fmt(n * 1000) : String(n);
    if (el.textContent !== txt) { el.textContent = txt; el.title = tx('Words start in {n} s', { n }); }
    el.classList.toggle('soon', n <= 5);
  }
}
function updateTimes() {
  const d = (audio.duration || 0) * 1000;
  $('#tCur').textContent = fmt(nowMs()); $('#tDur').textContent = fmt(d);
  if (!seeking) { const sk = $('#seek'); sk.value = d ? Math.round(nowMs() / d * 1000) : 0; sk.style.setProperty('--p', sk.value / 1000); }
}
// still: the seek is part of an edit (nudging a time), so the views stay.
function seekTo(ms, still) { if (!audio.src) return; if (still) followOk.clear(); else letFollow(); if (rerec?.auto) { rerec = null; updateRerecUi(); } if (viewSrc) { manSeg = -1; clearSys(); } if (manPt >= 0) { manPt = -1; highlight(true); } audio.currentTime = Math.max(0, ms) / 1000; tick(); }
// Tapping a line, a dot or a section: go there and play, even when the player was paused, unless the singer
// chose "Tap moves only" (to-do 65): then a tap while paused only moves the position. Practice mode only.
const tapMovesOnly = () => viewOn() || pracLook() && ls.get('tapMove', false);
function seekPlay(ms) { if (!audio.src) return; seekTo(ms); if (audio.paused && !tapMovesOnly()) audio.play().catch(() => {}); else if (audio.paused) highlight(true); }
// Buttons that mean "play" (▶ in the gutter, Re-record) always play.
function playFrom(ms) { if (!audio.src) return; seekTo(ms); if (audio.paused) audio.play().catch(() => {}); }
function skip(s) { seekTo(nowMs() + s * 1000); }

/* ---------- Score rendering ---------- */
let compReady = Promise.resolve();
// soft = { main, comp } view spots: the panes were just swapped (editOtherView), so each view is rebuilt without
// ever emptying its pane: text is rebuilt within one task, pages are built aside and put in place in one step,
// and the scroll spot is put back in that same step (before anything is painted).
let softSpots = null, scoreShown = null;   // scoreShown: which view the main pane shows, "piece id:kind"
async function renderScore() {
  const tok = ++renderToken; let soft = softSpots; softSpots = null;
  compReady = renderComp(soft); renderViewCtl();
  // The same view again while editing paused (text or files changed in Info): it keeps its scroll position.
  const shown = piece.score ? piece.id + ':' + (piece.score.kind === 'lyrics' ? 'lyrics' : 'pages') : null;
  if (!soft && shown && shown === scoreShown && viewHeld()) soft = { keep: [main.scrollTop, main.scrollLeft] };
  scoreShown = shown;
  const putBack = () => { if (soft?.keep) [main.scrollTop, main.scrollLeft] = soft.keep; else if (soft) putSpot(main, soft.main); };
  imgURLs.forEach(u => URL.revokeObjectURL(u)); imgURLs = []; pdfDoc = null;
  const sc = piece.score, aside = soft && (sc?.kind === 'pdf' || sc?.kind === 'images') && scoreEl.classList.contains('pages') ? h('div') : null;
  if (!aside) { scoreEl.textContent = ''; scoreEl.className = 'gut'; scoreEl.contentEditable = 'false'; }
  segEls = []; model = null;
  $('#breaksTab').hidden = sc?.kind !== 'lyrics' || videoOnly();
  updateZoomLbl();
  $('#pointsTab').hidden = !isPages() || videoOnly();
  if (!sc) {
    scoreEl.append(h('div', { class: 'empty' }, h('p', null, tx('This piece has no lyrics or score yet.')), h('button', { class: 'btn primary', onclick: addScoreSheet }, tx('Add lyrics or score'))));
    return;
  }
  if (sc.kind === 'lyrics') { renderLyrics(); putBack(); return; }
  const vars = () => { scoreEl.classList.add('pages'); scoreEl.style.setProperty('--zoom', zoom); scoreEl.style.setProperty('--fit', mode === 'margins' ? 1 : fitOf(sc).f); };
  if (!aside) vars();
  const todo = await buildPages(aside || scoreEl, sc, () => tok === renderToken, imgURLs, () => highlight(true), true, scoreEl);
  if (!todo) return;
  if (aside) { vars(); scoreEl.replaceChildren(...aside.childNodes); putBack(); }
  if (!scoreEl.children.length) scoreEl.append(h('div', { class: 'empty' }, tx('This score has no pages yet. Add a PDF or photos in Info.')));
  pdfDoc = todo.length ? todo : null;
  if (pdfDoc) drawPdfPages(tok);
  renderDots(); renderMargins(); highlight(true);
  if (!main.scrollLeft && zoom === 1 && mode !== 'margins') alignFit(scoreEl, main, fitOf(sc).l);
}
async function drawPdfPages(tok) {
  if (!pdfDoc) return;
  await drawPages(pdfDoc, Math.max(300, scoreEl.clientWidth || main.clientWidth), () => tok === renderToken, () => highlight(true));
}
let pdfjsPromise;
function loadScript(src) { return new Promise((res, rej) => { const s = h('script', { src }); s.onload = res; s.onerror = () => rej(new Error(tx('could not load the PDF viewer. Check your connection.'))); document.head.append(s); }); }
function loadPdfJs() {
  if (!pdfjsPromise) pdfjsPromise = (async () => {
    await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  })().catch(e => { pdfjsPromise = null; throw e; });
  return pdfjsPromise;
}

const textEdit = () => mode === 'sync' && piece?.score?.kind === 'lyrics' && !videoOnly();
// Edit, Preview button: the text being edited shows as practice draws it, by the same code. compRender: the text as second
// pane keeps the editor's look.
let prevOn = false;
const prevText = () => prevOn && !compRender && textEdit();
const pracLook = () => mode === 'practice' || prevText();
const lyricEditable = () => textEdit() && !prevText();
// Lyrics editing: a gutter left of each line with its voice-part tag (tap to change) and its time (tap to hear it).
// The "[TB] " prefix lives in the gutter (data-prefix), so the words line up; it goes back into the text on save.
// A section with no words: a dash under its label, a line of its own that takes a time like any other.
function emptyRow(md, li, ed, els) {
  const sg = md.lineSegs[li]?.[0]; if (!sg?.empty) return null;
  const title = tx('{name}: no words. This line marks when it starts.', { name: labelDisp(md.labels[li]) });
  const sp = ed ? roDash('seg eseg', sg.index, title) : h('span', { class: 'seg eseg', 'data-i': sg.index, title }, '—');
  const div = h('div', { class: 'line erow', 'data-p': 'all', 'data-seg': sg.index });
  if (ed) div.append(gutterFor(li, [sg], '', false, true));
  div.append(sp); els[sg.index] = sp;
  if (ed) { div.append(CARET); keepDash(div); }
  if (!ed) { const b = lastBtn(md, li, sg.index); if (b) div.append(b); }
  return div;
}
// Edit: a section's first bar or key ("[#1]" or "[Key: G]" under "[Intro]") shares the dash row: the dash's time, the editable tag, the dash.
function ebarRow(md, li, els) {
  const sg = md.lineSegs[md.ebarOf.get(li)]?.[0]; if (!sg?.empty) return markRow(md.lines[li], true, false, null, els);
  const d = h('div', { class: 'mline tmark ebar', 'data-seg': sg.index });
  const sp = roDash('seg eseg', sg.index, tx('{name}: no words. This line marks when it starts.', { name: labelDisp(md.labels[sg.line]) }));
  d.append(gutterFor(sg.line, [sg], '', false, true)); els[sg.index] = sp;
  fillText(d, md.lines[li].trim(), true, 0, 0, false);
  d.append(sp, CARET);
  return keepDash(d);
}
/* ---------- Play the end of a long section without words ---------- */
// Practice: a long [Intro] or [Interlude] gets a button that plays from X s before the words start.
// X: "[Interlude] [last 8s]" on the label line ("[last off]" hides it), else Settings › Advanced (5 s; 0 = off).
const lastDefault = () => { const v = +ls.get('lastSec', 5); return v >= 0 && v <= 120 ? v : 5; };
function lastSecOf(md, li) {
  return md.secSet?.[li]?.last?.sec ?? lastDefault();
}
function lastBtn(md, li, i) {
  if (!pracLook() || noAudio() || viewOn() || videoOnly()) return null;
  const sec = lastSecOf(md, li); if (!sec) return null;
  // Show it only when the section is clearly longer than that (its first timing to the next one for this part).
  const an = md === model ? piece.anchors : compAnchors(), k = an.findIndex(a => segOf(a, md) === i);
  if (k < 0) return null;
  const nx = wordsAt(an, k, md), end = nx < an.length ? an[nx].t : (audio.duration || 0) * 1000;
  if (end && end - an[k].t < (sec + 3) * 1000) return null;
  const lbl = tx('Last {n} s', { n: sec });
  return h('button', { type: 'button', class: 'lastbtn', title: tx('Play from {n} s before the words start', { n: sec }), 'aria-label': tx('Play from {n} s before the words start', { n: sec }),
    onclick: e => { e.preventDefault(); e.stopPropagation(); playLast(md, i, sec, e.currentTarget.closest('.erow')?.querySelector('.eseg')); } }, '⏭ ' + lbl);
}
function playLast(md, i, sec, sp) {
  const isMain = md === model;
  // Go to the section first the usual way (picks the right verse and timing), then on to its end.
  if (isMain) { lastUserScroll = 0; seekToSeg(i); } else if (sp) sp.click();
  const an = isMain ? piece.anchors : compAnchors(), idx = isMain ? curIdx : compIdx;
  if (idx < 0 || !an[idx]) return;
  const nx = wordsAt(an, idx, md), end = nx < an.length ? an[nx].t : (audio.duration || 0) * 1000;
  if (!end) return;
  seekPlay(Math.max(an[idx].t + 5, end - sec * 1000));
}
function gutterFor(li, segs, lp, vl, noTag) {
  const own = !!(model.prefixEnd[li] || model.tagAt[li]), vt = model.voiceLbl[li] || partsLabel(lp);
  const g = h('span', { class: 'gtag', contenteditable: 'false', 'data-prefix': model.prefixEnd[li] ? model.lines[li].slice(0, segs[0].ch) : '' });
  const chip = h('button', { type: 'button', class: 'pchip' + (own ? '' : lp ? ' inh' : ' none'), 'data-p': lp || 'all', 'aria-label': (lp ? tx('For {parts}. Change', { parts: vt }) : tx('For everyone. Change')) }, lp ? vt : own ? tx('All') : '');   // no part set: an empty, still tappable spot
  if (vl) chip.disabled = true; else chip.onclick = e => { e.preventDefault(); e.stopPropagation(); lineTagSheet(li, g, lp, own); };
  const seg = segs[0].index;
  const tm = h('span', { class: 'gtimes', 'data-seg': seg });
  if (gptMap) g.append(ptCell(segs, vl));   // dual view with the PDF: the score point of each line, leftmost
  g.append(tm); if (!noTag) g.append(chip);   // time first, so the times line up in one column
  return g;
}
/* ---------- Points column: the PDF's numbered points beside the text editor (Edit, both views shown) ---------- */
// Lines take the points 1, 2, 3 … in order; "@N" (a jump) and "@-" (no point) are set from the column's menu.
let gptMap = null;
const ptsColOn = () => { if (!lyricEditable() || !splitOn() || !isLinked(piece)) return false; const v = viewsOf(piece); return !!(v.sv && !v.sv.active); };
function ptCell(segs, vl) {
  const box = h('span', { class: 'gpts' });
  const sv = viewsOf(piece).sv, pts = sv.score.points || [], timed = new Set((piece.alt.anchors || []).map(a => a.pid).filter(Boolean));
  for (const s_ of segs) {
    if (s_.with != null) continue;
    const k = gptMap.segPt[s_.index], j = gptMap.jumps.get(s_.index), start = k >= 0 && gptMap.isStart(s_.index);
    const nb = gptMap.noBar?.get(s_.index);
    const b = h('button', { type: 'button', class: 'gpt' + (nb != null ? ' nobar' : '') + (start ? '' : ' none') + (j != null ? ' set' : '') + (start && timed.has(pts[k].id) ? ' timed' : ''), 'data-seg': s_.index,
      'aria-label': start ? tx('Point {n}. Show it and change', { n: k + 1 }) : tx('No score point. Change'), title: nb != null ? txn('No point in the PDF for bar {list}.', 1, { list: nb }) : null }, start ? String(k + 1) : '–');
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); commitLyricEdits(); ptPop(s_.index); };
    box.append(b);
  }
  return box;
}
// Brings point k into view in the PDF beside the text and marks it for a moment.
function showCompPoint(k) {
  const el = compEl.querySelector(`.pnum[data-q="${k}"]`); if (!el) return;
  compEl.querySelectorAll('.pnum.pick').forEach(e => e.classList.remove('pick'));
  el.classList.add('pick'); compUserScroll = Date.now();
  const br = compMain.getBoundingClientRect(), er = el.getBoundingClientRect();
  glide(compMain, compMain.scrollTop + er.top - br.top - br.height * 0.35, compMain.scrollLeft + er.left - br.left - br.width / 2);
}
function renderCompPoints() {
  compEl.querySelectorAll('.pnum').forEach(d => d.remove());
  if (mode === 'practice' || !piece.alt?.score || !isSheet(piece.alt.score)) return;
  const pts = piece.alt.score.points || [], timed = new Set((piece.alt.anchors || []).map(a => a.pid).filter(Boolean));
  pts.forEach((q, i) => {
    const pg = compEl.querySelector(`.page[data-p="${q.page}"]`); if (!pg) return;
    pg.append(h('span', { class: 'pnum' + (timed.has(q.id) ? ' timed' : ''), 'data-q': i, 'aria-hidden': 'true', style: `left:${q.pt[0] * 100}%;top:${q.pt[1] * 100}%` }, String(i + 1)));
  });
}
function ptPop(seg) {
  closeTimePop();
  const sv = viewsOf(piece).sv, pts = sv.score.points || [], sg = model.segs[seg]; if (!sg) return;
  const k = gptMap?.segPt[seg] ?? -1, start = k >= 0 && gptMap.isStart(seg), j = gptMap?.jumps.get(seg);
  if (start) showCompPoint(k);
  // What the line would get "in order": the point after the one before it.
  let prev = -1; for (let i = seg - 1; i >= 0; i--) { const p = gptMap.segPt[i]; if (p >= 0) { prev = p; break; } }
  const auto = prev + 1 < pts.length ? prev + 1 : -1;
  const mv = h('input', { type: 'checkbox', checked: ls.get('ptShift', true), onchange: () => ls.set('ptShift', mv.checked) });
  const cur = j == null ? 'auto' : String(j < 0 ? 0 : j + 1);
  const pick = v => setPtLink(seg, v, mv.checked);
  const sel = h('select', { 'aria-label': tx('Pick a point'), onchange: () => pick(sel.value) },
    // A section without words or a line of marks takes the next point in order too, same as a line with words,
    // unless "No point" was chosen for it.
    h('option', { value: 'auto' }, tx('In order')),
    pts.map((q, i) => h('option', { value: String(i + 1) }, tx('Point {n} · p.{page}', { n: i + 1, page: q.page + 1 }))),
    h('option', { value: '0' }, tx('No point')));
  sel.value = cur;
  // Reuse points: copy an earlier section's points onto this section, or fill a section/run of lines in order.
  const secs = textSections(), mySec = secs.find(x => x.segs.includes(seg));
  const from = mySec ? secs.filter(x => x !== mySec && x.li >= 0 && x.li < mySec.li && x.segs.some(i => gptMap.segPt[i] >= 0)) : [];
  const stem = mySec?.li >= 0 ? secStem(model.labels[mySec.li]) : null;
  from.sort((a, b) => (secStem(model.labels[b.li]) === stem) - (secStem(model.labels[a.li]) === stem));
  const copyFrom = src => { const ch = new Map(); mySec.segs.forEach((d, i) => { if (i < src.segs.length) { const p = gptMap.segPt[src.segs[i]]; ch.set(d, p >= 0 ? p + 1 : 0); } }); applyPtLinks(ch, seg); toast(tx('Copied the points of {name}.', { name: src.name })); };
  // Give the next few lines from here the next points in order, without opening each one.
  const nextN = h('input', { type: 'number', min: 1, max: Math.max(1, pts.length), value: '1', inputmode: 'numeric', 'aria-label': tx('How many lines') });
  const fillNext = () => {
    const n = Math.round(+nextN.value); if (!(n >= 1)) return;
    const ch = new Map(); let p = Math.max(0, auto), count = 0;
    for (let i = seg; i < model.segs.length && count < n; i++) {
      if (model.segs[i].line >= model.realCount || model.segs[i].with != null) continue;
      if (p >= pts.length) break;
      ch.set(i, p + 1); p++; count++;
    }
    if (!ch.size) return toast(tx('No points left to give.'));
    applyPtLinks(ch, seg); toast(txn('Given the next point to {n} lines from here.', ch.size));
  };
  const pop = h('div', { class: 'tpop ppop', role: 'dialog', 'aria-label': tx('Score point') },
    h('span', { class: 'tpop-t' }, start ? tx('Point {n} · page {page}', { n: k + 1, page: pts[k].page + 1 }) : tx('No score point')),
    gptMap?.noBar?.has(seg) ? h('span', { class: 'muted small' }, txn('No point in the PDF for bar {list}.', 1, { list: gptMap.noBar.get(seg) })) : null,
    h('div', { class: 'pp-row' },
      h('button', { type: 'button', class: 'btn' + (cur === 'auto' ? ' primary' : ''), onclick: () => pick('auto') }, auto >= 0 ? tx('Auto (point {n})', { n: auto + 1 }) : tx('Auto (none left)')),
      h('button', { type: 'button', class: 'btn' + (cur === '0' ? ' primary' : ''), onclick: () => pick('0') }, tx('No point')),
      start ? h('button', { type: 'button', class: 'btn', onclick: () => showCompPoint(k) }, tx('Show')) : null),
    h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Next in line:')), nextN, h('span', { class: 'muted small' }, tx('lines')),
      h('button', { type: 'button', class: 'btn', onclick: fillNext }, tx('Fill'))),
    ...(mySec ? fillRows(mySec, secs[secs.indexOf(mySec) + 1] || null, pts) : []),
    h('label', { class: 'pp-row muted small' }, mv, tx('Later lines move along')),
    from.length ? h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Reuse points:')),
      ...from.slice(0, 4).map(src => h('button', { type: 'button', class: 'btn', onclick: () => copyFrom(src) }, tx('Copy from {name}', { name: src.name || tx('the start') })))) : null,
    h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('Pick a point:')), sel));
  pop.dataset.seg = seg; document.body.append(pop); placePop(pop);
}
// Line links: 'auto' = next point in order, 0 = no point, N = point N. The line after the changed ones keeps the
// point it had (pinned with its own link), so the rest of the text does not shift.
// shift: the later lines move along instead (lines after it that are linked to a later point are renumbered by the same step).
function applyPtLinks(changes, focus, shift) {
  closeTimePop(); commitLyricEdits();
  const { lv, sv } = viewsOf(piece); if (!lv || !sv || !changes.size) return;
  const before = linkMaps(sv, lv.score, model), key = sg => sg.line + ':' + sg.ch;
  const links = new Map((lv.score.links || [...before.jumps].map(([k, p]) => ({ point: p + 1, line: model.segs[k].line, ch: model.segs[k].ch }))).map(l => [l.line + ':' + l.ch, l]));
  let last = -1;
  for (const [k, v] of changes) { const sg = model.segs[k]; if (!sg) continue; last = Math.max(last, k); if (v === 'auto') links.delete(key(sg)); else links.set(key(sg), { point: +v, line: sg.line, ch: sg.ch }); }
  const real = k => model.segs[k] && model.segs[k].line < model.realCount && model.segs[k].with == null;
  let nx = last + 1; while (nx < model.segs.length && (!real(nx) || changes.has(nx))) nx++;
  const pin = () => { if (nx >= model.segs.length || links.has(key(model.segs[nx]))) return; const mp = linkMaps(sv, { links: [...links.values()] }, model); if (mp.segPt[nx] !== before.segPt[nx]) links.set(key(model.segs[nx]), { point: before.segPt[nx] + 1, line: model.segs[nx].line, ch: model.segs[nx].ch }); };
  if (shift) {
    // Point the chain would give the line after the change, before and after it.
    const nextOf = (mp, k) => { for (let i = k; i >= 0; i--) if (mp.segPt[i] >= 0) return mp.segPt[i] + 1; return 0; };
    const after = linkMaps(sv, { links: [...links.values()] }, model);
    const o = nextOf(before, last), d = nextOf(after, last) - o, n = (sv.score.points || []).length;
    if (d) for (const [kk, l] of [...links]) {
      const k = segOf({ line: l.line, ch: l.ch }, model);
      if (k <= last || !(l.point >= 1) || l.point - 1 < Math.min(o, o + d)) continue;
      const np = l.point + d;
      if (np < 1) links.delete(kk); else links.set(kk, { ...l, point: Math.min(np, n) });
    }
  } else pin();
  undoStack.push(timesSnap({ s: { links: piece.score.links || null }, now: piece.score.text })); takeActive = false;
  piece.score = { ...piece.score, links: [...links.values()] };
  // Dan (2026-12-22): a line that moves to a point with another time brings its own time along, and the conflict is shown.
  const now = linkMaps(sv, piece.score, model);
  syncTimes({ from: 'lyrics', relink: new Set(model.segs.map(sg => sg.index).filter(k => now.segPt[k] !== before.segPt[k] || changes.has(k))) });
  vCache = null; savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick();
  const k = gptMap?.segPt[focus];
  if (k >= 0) requestAnimationFrame(() => setTimeout(() => showCompPoint(k), 300));
}
function setPtLink(seg, v, shift) { applyPtLinks(new Map([[seg, v]]), seg, shift); }
// Sections of the text (real lines only): label line → its segments in order.
function textSections() {
  const out = []; let cur = null;
  model.segs.forEach((sg, k) => {
    if (sg.fin || sg.line >= model.realCount || sg.with != null) return;
    let L = sg.line; while (L >= 0 && !model.labels[L]) L--;
    if (!cur || cur.li !== L) { cur = { li: L, name: L >= 0 ? labelDisp(model.labels[L]) : '', segs: [] }; out.push(cur); }
    cur.segs.push(k);
  });
  return out;
}
// The bar number a section opens with: on its label ("[Verse 1] [#17]") or before its first words ("[#17]" on its own line).
function sectionBarNum(li) {
  if (li < 0) return null;
  for (let l = li; l < model.realCount && (l === li || !model.labels[l]); l++) {
    const line = model.lines[l];
    for (const x of line.matchAll(MARK_RE)) {
      if (l !== li && line.slice(0, x.index).replace(MARK_RE, '').trim()) break;
      const d = markOf(x[1]); if (d?.k === 'bar') { const n = parseInt(d.text, 10); if (!isNaN(n)) return n; }
    }
    if (l !== li && line.replace(MARK_RE, '').trim()) return null;
  }
  return null;
}
// The bar of the score a point stands in, from the bars found in Edit › Systems, counted across the whole piece.
// A point just left of a barline counts to the bar after it. Null when the bars of its system are not known.
function barAtPoint(sc, q) {
  const sy = systemAt(sc, q.page, q.pt[1]), b = sy?.bars; if (!(b?.length > 1)) return null;
  let i = 0; while (i + 2 < b.length && q.pt[0] >= b[i + 1] - 0.15 * (b[i + 2] - b[i + 1])) i++;
  return barNums(sc).get(sy)[i];
}
/* ---------- Fill a section with points: one line per point of the PDF up to where the next section starts ---------- */
// The point (index) at which the next section starts: the first one after k0 in or after its bar. Bars that don't match
// this section's own number are not trusted. Else the point the next section is linked to; null = the user picks it.
function sectionStartPoint(sec, next, k0, pts) {
  if (!next) return pts.length;
  const sc = viewsOf(piece).sv.score, my = sectionBarNum(sec.li), nb = sectionBarNum(next.li), b0 = barAtPoint(sc, pts[k0]);
  if (nb != null && b0 != null && b0 < nb && (my == null || Math.abs(b0 - my) <= 1)) {
    const p = pts.findIndex((q, i) => i > k0 && barAtPoint(sc, q) >= nb);
    return p < 0 ? pts.length : p;
  }
  const j = gptMap.jumps.get(next.segs[0]);
  return j > k0 ? j : null;
}
function fillRows(sec, next, pts) {
  let k0 = gptMap.segPt[sec.segs[0]] ?? -1;
  if (k0 < 0) { for (let i = sec.segs[0] - 1; i >= 0 && k0 < 0; i--) k0 = gptMap.segPt[i]; k0++; }
  if (k0 >= pts.length) return [];
  let end = sectionStartPoint(sec, next, k0, pts);
  const name = next ? next.name || tx('the next section') : tx('the end');
  const b = h('button', { type: 'button', class: 'btn primary', onclick: () => fillToPoint(sec, next, k0, end) });
  const show = () => { b.disabled = end == null; b.textContent = end == null ? tx('Fill points up to {name}', { name }) : txn('Fill {n} points up to {name}', end - k0, { name }); };
  show();
  if (!next) return [h('div', { class: 'pp-row' }, b)];
  const sel = h('select', { 'aria-label': tx('{name} starts at:', { name }), onchange: () => { end = +sel.value; show(); if (end < pts.length) showCompPoint(end); } },
    end == null ? h('option', { value: '', disabled: true }, tx('Pick a point')) : null,
    pts.slice(k0 + 1).map((q, i) => h('option', { value: String(k0 + 1 + i) }, tx('Point {n} · p.{page}', { n: k0 + 2 + i, page: q.page + 1 }))),
    h('option', { value: String(pts.length) }, tx('After the last point')));
  sel.value = end == null ? '' : String(end);
  return [h('div', { class: 'pp-row' }, b), h('div', { class: 'pp-row' }, h('span', { class: 'muted small' }, tx('{name} starts at:', { name })), sel)];
}
// Gives points k0 … end-1 to the section, one line each. Missing lines are added as bar numbers ("[m.5]"), or "[·]" when
// no bar numbers are known; lines left over get no point. The next section then starts at point end.
function fillToPoint(sec, next, k0, end) {
  closeTimePop(); commitLyricEdits();
  const { lv, sv } = viewsOf(piece); if (!lv?.active || !sv || end == null) return;
  const sc = sv.score, pts = sc.points, want = end - k0, old = model, before = { text: piece.score.text, breaks: piece.score.breaks, links: piece.score.links };
  const lines = (piece.score.text || '').replace(/\r\n?/g, '\n').split('\n');
  let at = next ? next.li : lines.length; while (at > sec.li + 1 && !lines[at - 1].trim()) at--;
  // Bar numbers of the new lines: where each point stands in the score, else spread evenly up to the next section.
  const my = sectionBarNum(sec.li), nb = next ? sectionBarNum(next.li) : null, seen = pts.slice(k0, end).map(q => barAtPoint(sc, q));
  const fits = seen.every((x, i) => x != null && (i === 0 || (x >= seen[i - 1] && (my == null || x >= my) && (nb == null || x < nb)))) && (my == null || Math.abs(seen[0] - my) <= 1);
  const numOf = i => fits ? seen[i] : my != null && nb > my ? Math.min(nb - 1, my + Math.round(i * (nb - my) / want)) : null;
  const row = i => { const n = numOf(i); return n == null ? '[·]' : '[m.' + n + ']'; };
  const have = sec.segs.length, rows = []; for (let i = have; i < want; i++) rows.push(row(i));
  const build = () => lyricModel({ text: [...lines.slice(0, at), ...rows, ...lines.slice(at)].join('\n'), breaks: (piece.score.breaks || []).map(([l, c]) => [l >= at ? l + rows.length : l, c]) });
  const inSec = md => md.segs.filter(sg => sg.line >= sec.li && sg.line < at + rows.length && sg.line < md.realCount && sg.line !== END_LINE && sg.with == null);
  let md = build();
  // The first bar number of a section without words shows on the section's own row, not as a line: put the section's bar there.
  if (rows.length && inSec(md).length < want) { rows.unshift(row(0)); md = build(); }
  const n = rows.length, lm = lines.map((_, i) => i >= at ? i + n : i);
  const mv = a => a.line == null || a.line === END_LINE ? a : a.line >= old.realCount ? moveVirt(a, old, md, lm) : a.line >= at ? { ...a, line: a.line + n } : a;
  const links = new Map((before.links || [...gptMap.jumps].map(([k, p]) => ({ point: p + 1, line: old.segs[k].line, ch: old.segs[k].ch }))).map(mv).filter(Boolean).map(l => [l.line + ':' + l.ch, l]));
  const key = sg => sg.line + ':' + sg.ch, target = new Map(), mine = inSec(md);
  mine.forEach((sg, i) => target.set(sg, i < want ? k0 + i : -1));
  if (next) {
    const nx = md.segs.filter(sg => sg.line >= next.li + n && sg.line < md.realCount && sg.with == null), stop = nx.findIndex(sg => sg.line > next.li + n && md.labels.slice(next.li + n + 1, sg.line + 1).some(Boolean));
    // Later lines of the next section count on from its start; old links to points before it go.
    (stop < 0 ? nx : nx.slice(0, stop)).forEach((sg, i) => { const l = links.get(key(sg)); if (i === 0) { if (end < pts.length) target.set(sg, end); else links.delete(key(sg)); } else if (l && l.point > 0 && l.point - 1 < end) links.delete(key(sg)); });
  }
  // Lines stay on Auto wherever that already gives the right point, so the text keeps no "@N" it doesn't need.
  for (const sg of target.keys()) links.delete(key(sg));
  for (const [sg, p] of target) if (linkMaps(sv, { links: [...links.values()] }, md).segPt[sg.index] !== p) links.set(key(sg), { point: p + 1, line: sg.line, ch: sg.ch });
  const text = [...lines.slice(0, at), ...rows, ...lines.slice(at)].join('\n');
  undoStack.push(timesSnap({ s: before, now: text }));
  const was = new Map(ownOnly(piece.anchors).map(a => [a, pts[gptMap.segPt[segOf(a, old)]]?.id])), moved = new Map();
  takeActive = false;
  piece.anchors = ownOnly(piece.anchors).map(a => { const b = mv(a); if (b) moved.set(b, was.get(a)); return b; }).filter(Boolean);
  for (const st of storedSets()) if (st.lyrics) st.lyrics = st.lyrics.map(mv).filter(Boolean);
  piece.score = { ...piece.score, text, breaks: (piece.score.breaks || []).map(([l, c]) => [l >= at ? l + n : l, c]), links: [...links.values()] };
  vCache = null; altMd = null; opCache = {}; model = lyricModel(piece.score);
  // A timed line that now stands on another point brings its time along (as in applyPtLinks); the conflict is shown.
  const np = linkMaps(sv, piece.score, model).segPt;
  syncTimes({ from: 'lyrics', relink: new Set([...moved].filter(([a, id]) => pts[np[segOf(a)]]?.id !== id).map(([a]) => segOf(a))) });
  vCache = null; savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick(); navSoon();
  toast(txn('Filled {name} with {n} points.', Math.min(want, mine.length), { name: sec.name || tx('this section') }));
}
/* ---------- Bar numbers typed in the text: the line goes to the PDF point in that bar ---------- */
// The bar each point stands in (null = not known) and the last bar known. Counting stops at the first system whose bars
// were not detected (or a page with points but no systems): every number after it would be wrong.
function scoreBars(sc) {
  const pts = sc.points || [], nums = barNums(sc), good = new Set(); let max = 0, all = true;
  const pages = [...new Set([...Object.keys(sc.systems || {}).map(Number), ...pts.map(q => q.page)])].sort((a, b) => a - b);
  for (const n of pages) {
    const sys = pageSystems(sc, n); if (!sys.length && pts.some(q => q.page === n)) all = false;
    for (const sy of sys) { if (!(sy.bars?.length > 1)) all = false; if (!all) break; good.add(sy); max = nums.get(sy).at(-1); }
    if (!all) break;
  }
  return { of: pts.map(q => good.has(systemAt(sc, q.page, q.pt[1])) ? barAtPoint(sc, q) : null), max, all };
}
// The bar numbers that name where a line starts: {n, li: the line the number is written on, seg}. "[#17] words", "[#17]" on
// its own line, or on a section's label ("[Verse 1] [#17]": its first line). Numbers after the first words don't count.
function lineBarNums(md) {
  const out = []; let lab = null;
  const lead = s => { for (const x of s.matchAll(MARK_RE)) { if (s.slice(0, x.index).replace(MARK_RE, '').trim()) return null; const d = markOf(x[1]); if (d?.k === 'bar') return parseInt(d.text, 10); } return null; };
  for (let li = 0; li < md.realCount; li++) {
    const line = md.lines[li];
    if (md.labels[li]) { const n = lead(md.lblMarks[li] || ''); lab = n == null ? null : { n, li }; if (lab && md.lineSegs[li]?.[0]) { out.push({ ...lab, seg: md.lineSegs[li][0].index }); lab = null; } continue; }
    if (md.marks[li]) { const n = lead(line), k = md.byKey.get(li + ':0'); if (n != null && k != null) { out.push({ n, li, seg: k }); lab = null; } continue; }
    (md.lineSegs[li] || []).forEach((sg, i) => { if (sg.with != null) return; const n = lead(line.slice(sg.ch, sg.end)); if (n != null) out.push({ n, li, seg: sg.index }); else if (i === 0 && lab) out.push({ ...lab, seg: sg.index }); lab = null; });
  }
  return out;
}
// The detected bar a written number stands for. Detection can be off (a pickup counts as a bar), so the nearest numbered line
// with a point picked for it (jumps) tells by how much; a line whose own bar has no point tells nothing.
function detectedBar(b, nums, jumps, bars) {
  let off = 0, best = Infinity;
  for (const x of nums) { const j = jumps.get(x.seg), at = j >= 0 ? bars.of[j] : null, d = Math.abs(x.n - b.n); if (x.seg === b.seg || at == null || !bars.of.includes(x.n) || d >= best) continue; best = d; off = at - x.n; }
  return b.n + off;
}
// Lines whose bar is known but has no point in the PDF: seg → bar number (marked in the points column).
function barsWithoutPoint(sc, md, mp) {
  const out = new Map(), nums = lineBarNums(md); if (!nums.length) return out;
  const bars = scoreBars(sc);
  for (const b of nums) { const n = detectedBar(b, nums, mp.jumps, bars); if (n <= bars.max && mp.jumps.get(b.seg) == null && !bars.of.includes(n)) out.set(b.seg, b.n); }
  return out;
}
let barHintFor = null;
// After a text edit (piece.score is the new text, oldSc/oldMd the one before, lm = lineMap of their lines): lines whose bar
// number is new or changed are linked to the first point in that bar. A line that already gets a point there in order stays
// on Auto. A point the user picked, or "No point", is kept. One step of Undo of its own.
function linkTypedBars(oldSc, oldMd, lm) {
  if (!isLinked(piece)) return;
  const { lv, sv } = viewsOf(piece), sc = sv.score, md = lyricModel(lv.score), nums = lineBarNums(md); if (!nums.length) return;
  const oldNums = lineBarNums(oldMd), inv = new Map(); lm.forEach((j, i) => { if (j >= 0) inv.set(j, i); });
  // A number that was only moved with its line is not a typed one.
  const gone = oldNums.filter(x => !(lm[x.li] >= 0)).map(x => x.n);
  const typed = nums.filter(b => { const i = inv.get(b.li); if (i != null) return !oldNums.some(x => x.li === i && x.n === b.n); const g = gone.indexOf(b.n); if (g >= 0) gone.splice(g, 1); return g < 0; });
  if (!typed.length) return;
  const bars = scoreBars(sc), key = k => md.segs[k].line + ':' + md.segs[k].ch;
  const was = linkMaps(sv, oldSc, oldMd), before = linkMaps(sv, lv.score, md);
  const links = new Map((lv.score.links || [...before.jumps].map(([k, p]) => ({ point: p + 1, line: md.segs[k].line, ch: md.segs[k].ch }))).map(l => [l.line + ':' + l.ch, l]));
  const maps = () => linkMaps(sv, { links: [...links.values()] }, md), set = (k, p) => links.set(key(k), { point: p + 1, line: md.segs[k].line, ch: md.segs[k].ch });
  const done = [], none = [], kept = []; let unknown = 0, changed = false;
  for (const b of typed) {
    const mp = maps(), n = detectedBar(b, nums, mp.jumps, bars), cur = mp.segPt[b.seg], j = mp.jumps.get(b.seg);
    if (j === -1) continue;
    if (cur >= 0 && bars.of[cur] === n) { done.push([b.n, cur]); continue; }
    if (j != null && !oldNums.some(x => x.li === inv.get(b.li))) { kept.push([b.n, j]); continue; }
    if (n > bars.max && !bars.all) { unknown++; continue; }
    const p = bars.of.indexOf(n); if (p < 0) { none.push(b.n); continue; }
    set(b.seg, p); done.push([b.n, p]); changed = true;
    // "Later lines move along" off: the next line keeps its point.
    if (!ls.get('ptShift', true)) { const nx = md.segs.find(sg => sg.index > b.seg && !sg.fin && sg.with == null && sg.line < md.realCount); if (nx && !links.has(key(nx.index)) && mp.segPt[nx.index] >= 0) set(nx.index, mp.segPt[nx.index]); }
  }
  // Other numbered lines that stood on a point in their own bar stay there.
  for (const b of nums) {
    if (typed.includes(b)) continue;
    const i = inv.get(b.li), o = i == null ? null : oldNums.find(x => x.li === i && x.n === b.n), p = o ? was.segPt[o.seg] : -1; if (!(p >= 0)) continue;
    const mp = maps(); if (mp.segPt[b.seg] === p || mp.jumps.has(b.seg) || bars.of[p] !== detectedBar(b, nums, mp.jumps, bars)) continue;
    set(b.seg, p); changed = true;
  }
  if (changed) {
    undoStack.push(timesSnap({ s: { links: piece.score.links || null }, now: piece.score.text })); takeActive = false;
    piece.score = { ...piece.score, links: [...links.values()] }; model = md;
    // As when a point is picked by hand (applyPtLinks): a line with a time of its own brings it along, and the conflict is shown.
    // A line without one just follows its new point's time; nothing is written on it.
    const now = linkMaps(sv, piece.score, md), own = new Set(ownOnly(viewAnchors(piece, lv)).map(x => segOf(x, md)));
    syncTimes({ from: 'lyrics', relink: new Set([...own].filter(k => k >= 0 && now.segPt[k] !== before.segPt[k])) });
  }
  if (done.length) { const p = done[done.length - 1][1]; requestAnimationFrame(() => setTimeout(() => showCompPoint(p), 300)); }
  if (none.length) toast(txn('No point in the PDF for bar {list}.', none.length, { list: none.join(', ') }), 5000);
  else if (unknown) { if (barHintFor !== piece.id) { barHintFor = piece.id; toast(tx('To link bar numbers to points, first use Bar › Detect above the PDF.'), 6000); } }
  else if (kept.length) toast(tx('Bar {bar}: the line keeps point {n}, which was picked for it.', { bar: kept[0][0], n: kept[0][1] + 1 }), 4200);
  else if (done.length > 1) toast(changed ? txn('Linked {n} bar numbers to their points. Undo takes the links away.', done.length) : txn('{n} bar numbers match their points.', done.length), 4200);
  else if (done.length) toast(changed ? tx('Bar {bar} linked to point {n}. Undo takes the link away.', { bar: done[0][0], n: done[0][1] + 1 }) : tx('Bar {bar} is at point {n}.', { bar: done[0][0], n: done[0][1] + 1 }), 4200);
}
/* ---------- "#17" typed in the text becomes "[#17]" ---------- */
const HASH_BAR = /(^|\s)#(\d{1,4}[a-z]?)(\s*)$/i;
// Before the caret, once a space or Enter ends the number. Written with insertText, so Ctrl+Z gives the plain "#17" back.
let hashBusy = false;
function hashToBar(needSpace) {
  const c = caretLine(); if (!c || !HASH_BAR.test(c.before)) return false;
  const d = c.node.data.slice(0, c.off), m = d.match(HASH_BAR); if (!m || (needSpace ? m[3].length !== 1 : m[3].length > 0)) return false;
  // Two single inserts, never a replacement: replacing a whole line's words makes Chrome drop the line's hidden "@N" and its time.
  const at = n => { const r = document.createRange(); r.setStart(c.node, n); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
  const tail = c.node.data.length - c.off;
  hashBusy = true;
  at(c.off - m[3].length); document.execCommand('insertText', false, ']');
  at(m.index + m[1].length); document.execCommand('insertText', false, '[');
  hashBusy = false;
  at(c.node.data.length - tail); return true;
}
// Left at the end of an edited line without a space after it: written when the text is read.
function hashEnds() {
  const had = new Set(model.lines.map(l => l.trim()));
  for (const el of edLines()) {
    const t = edText(el); if (!HASH_BAR.test(t) || had.has(t.trim())) continue;
    const tn = []; const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) { if (/\S/.test(c.data)) tn.push(c); } else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } }; walk(el);
    const l = tn.pop(); if (l) l.data = l.data.replace(HASH_BAR, '$1[#$2]$3');
  }
}
// The same in a plain text box (the </> view, the whole piece as text).
function hashInBox(ta) {
  ta.addEventListener('input', e => {
    if (e.isComposing || !/^insert(Text|LineBreak|Paragraph)$/.test(e.inputType || '') || ta.selectionStart !== ta.selectionEnd) return;
    const i = ta.selectionStart, ls0 = ta.value.lastIndexOf('\n', i - 2) + 1, m = ta.value.slice(ls0, i).match(HASH_BAR); if (!m || m[3].length !== 1) return;
    ta.setRangeText('[#' + m[2] + ']' + m[3], ls0 + m.index + m[1].length, i, 'end');
  });
}
function lineTagSheet(li, g, lp, own) {
  let cur = lp; const inh = own ? null : lp;
  openSheet(tx('Who sings this line?'), partsToggles(cur, v => { cur = v; }, null, true),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Pick the parts that sing this line, or All. It is saved in the text as “[TB] ” at the start of the line.')),
    h('button', { class: 'btn primary', onclick: () => {
      closeSheet(); if (own && cur === lp) return;
      // Inside a [T+B] … block an untagged line already belongs to the block; "[All] " overrides it.
      const blk = own ? (() => { for (let k = li - 1; k >= 0; k--) { if (model.partLbl[k] != null) return model.partLbl[k]; if (model.labels[k] || !/\S/.test(model.lines[k])) return model.secVoice[k] || ''; } return ''; })() : (inh || '');
      const mid = model.tagAt[li] && g.parentNode?.querySelector('.mk-e-voice');   // "[#17] [TB] words": changed where it stands
      if (mid) { if (cur !== blk) mid.textContent = '[' + partsLabel(cur) + ']'; else { const nx = mid.nextSibling; if (nx?.nodeType === 3) nx.data = nx.data.replace(/^\s+/, ''); mid.remove(); } }
      else g.dataset.prefix = cur === blk ? '' : '[' + partsLabel(cur) + '] ';
      lyrDirty = true; commitLyricEdits();
    } }, tx('Done')));
}
function renderLyrics() {
  if (rawTa?.isConnected) applyRaw();   // pending raw text edits first
  const ed = lyricEditable(), keepY = !compRender && scoreEl.childNodes.length && viewHeld() ? main.scrollTop : null;
  scoreEl.className = 'gut lyrics' + (ed ? ' editing' : ''); scoreEl.textContent = ''; segEls = [];
  if (ed && trackRowEl) { trackRowEl.classList.add('virt'); trackRowEl.contentEditable = 'false'; scoreEl.append(trackRowEl); renderTrackRow(); }
  scoreEl.contentEditable = ed ? 'true' : 'false'; scoreEl.spellcheck = false; lyrDirty = false;
  if (ed) scoreEl.setAttribute('aria-label', tx('Text editor')); else scoreEl.removeAttribute('aria-label');
  model = lyricModel(piece.score);
  if (!compRender) syncTextBtns(); rawTa = null;
  if (ed && rawOn) { renderRaw(); closeTimePop(); if (keepY != null) main.scrollTop = keepY; return; }
  scoreEl.classList.toggle('hasparts', model.lineParts.some(Boolean));
  let prevLp = null;   // practice view: a small part label above the first line of each run of tagged lines
  const mp = ed && isLinked(piece) ? linkMaps(viewsOf(piece).sv, piece.score, model) : null;
  gptMap = mp && ptsColOn() ? mp : null; if (gptMap) gptMap.noBar = barsWithoutPoint(viewsOf(piece).sv.score, model, mp); scoreEl.classList.toggle('haspts', !!gptMap);
  const off = ed ? new Set() : offTrackLines(model), many = piece.tracks.length > 1;
  let row = null;   // practice: the line that a "|"-joined next line goes on in
  model.order.forEach((li, oi) => {
    if (off.has(li)) return;
    if (!model.joinPrev[li]) row = null;
    const line = model.lines[li], vl = model.virt.has(li);
    if (model.labels[li]) {
      prevLp = model.secVoice[li] != null ? model.secVoice[li] + model.voiceLbl[li] : null;
      if (!ed) { scoreEl.append(marginBars(h('div', { class: 'sect' }, ...sectBody(model, li), model.secTracks[li] ? h('span', { class: 'sectfor' }, model.secTracks[li].join(', ')) : null))); const er = model.ebar.has(li) ? null : emptyRow(model, li, false, segEls); if (er) scoreEl.append(er); return; }
      const d = h('div', { class: 'sect' + (vl ? ' virt' : '') }); fillText(d, line.trim(), true, li, 0, false);
      if (!vl && (many || model.secTracks[li])) d.append(h('span', { class: 'stk', contenteditable: 'false', role: 'button', tabindex: '0', title: tx('Which tracks have this section'), 'data-li': li, 'data-raw': line.trim() }, model.secTracks[li] ? '♪ ' + model.secTracks[li].join(', ') : tx('♪ All tracks')));
      scoreEl.append(d); const er = model.ebar.has(li) ? null : emptyRow(model, li, true, segEls); if (er) scoreEl.append(er); return;
    }
    if (model.marks[li]) { const r = ed ? (model.ebarOf.has(li) ? ebarRow(model, li, segEls) : markRow(line, ed, vl, model.lineSegs[li]?.[0], segEls)) : practiceMarkLine(model, li, oi, segEls, piece.anchors); if (r) scoreEl.append(r); return; }
    if (model.partLbl[li] != null) { const pl = model.partLbl[li]; prevLp = pl + (model.voiceLbl[li] || ''); const d = h('div', { class: 'sect plabel' + (vl ? ' virt' : ''), 'data-p': pl || 'all' }); if (!ed) { scoreEl.append(partHead(model, li)); return; } d.textContent = line.trim(); if (vl) d.contentEditable = 'false'; scoreEl.append(d); return; }
    const segs = model.lineSegs[li];
    if (!segs.length) { prevLp = null; const g = h('div', { class: 'gap' + (vl ? ' virt' : '') }); if (ed && !vl) g.append(h('br')); if (vl) g.contentEditable = 'false'; scoreEl.append(g); return; }
    const lp = model.lineParts[li] || '';
    if (!ed && row) { row.append(' '); const host = joinPiece(row, lp, model.voiceLbl[li]); fillSegs(host, li, segs); return; }
    const chain = ed ? null : joinChain(model, oi, off);
    const div = h('div', { class: 'line' + (vl ? ' virt' : '') + (lp ? ' tagged' : '') + (ed && model.joinPrev[li] ? ' cont' : ''), 'data-parts': lp, 'data-p': lp || 'all' }); if (vl && ed) div.contentEditable = 'false';
    if (chain?.mixed) { delete div.dataset.parts; div.dataset.p = 'mix'; div.classList.add('mixed'); div.classList.toggle('tagged', chain.tagged); }
    if (ed) div.append(gutterFor(li, segs, lp, vl));
    else if (chain?.mixed) prevLp = null;
    else { const pk = lp + (model.voiceLbl[li] || ''); if (lp && pk !== prevLp) scoreEl.append(h('div', { class: 'plabel mini' + (vl ? ' virt' : ''), 'data-p': lp, 'aria-hidden': 'true' }, partChip(lp, model.voiceLbl[li]))); prevLp = pk; }
    if (chain) row = div;
    if (chain?.mixed) { fillSegs(joinPiece(div, lp, model.voiceLbl[li]), li, segs); scoreEl.append(marginBars(div)); return; }
    fillSegs(div, li, segs);
    scoreEl.append(ed ? div : marginBars(div));
  });
  // Edit: the end of the piece, a line of its own after the last, to time when the last words end. Practice hides it.
  const fs = model.segs[model.fin];
  if (ed && fs) {
    const sp = h('span', { class: 'seg eseg', 'data-i': fs.index, title: tx('End of the piece: give it the time the last words end. Practice doesn’t show it.') }, tx('End'));
    const div = h('div', { class: 'line endrow virt', 'data-p': 'all', 'data-seg': fs.index, contenteditable: 'false' });
    div.append(gutterFor(END_LINE, [fs], '', false, true), sp); segEls[fs.index] = sp; scoreEl.append(div);
  }
  scoreEl.classList.toggle('hasbars', !ed && !!scoreEl.querySelector('.barm'));
  applyPartDim();
  if (compRender) { refreshGutter(); return; }
  closeTimePop(); refreshGutter();
  if (keepY != null) main.scrollTop = keepY;
  highlight(true);
  function fillSegs(div, li, segs) {
    const line = model.lines[li], vl = model.virt.has(li);
    if (segs[0].ch > 0) { if (!ed && model.prefixEnd[li]) { /* the part shows as the margin bar and the label above */ } else if (!(ed && model.prefixEnd[li])) div.append(line.slice(0, segs[0].ch)); }
    segs.forEach((s_, k) => {
      const raw = line.slice(s_.ch, s_.end), body = raw.replace(/\s+$/, ''), trail = raw.slice(body.length);
      const sp = h('span', { class: 'seg' + (s_.brk ? ' brk' : ''), 'data-i': s_.index });
      if (ed) {
        if (k > 0 && !vl) sp.append(h('span', { class: 'bk' }, '| '));
        const j_ = vl ? null : mp?.jumps.get(s_.index); if (j_ != null) sp.append(h('span', { class: 'lk' }, (j_ < 0 ? '@-' : '@' + (j_ + 1)) + ' '));
        fillText(sp, body, true, li, s_.ch, false, model.tagAt[li]);
      } else fillText(sp, body, false, li, s_.ch, true, model.tagAt[li], noteOffAt(model, li));
      div.append(sp); if (trail) div.append(trail);
      segEls[s_.index] = sp;
    });
    // Edit: the "|" that joins the next line stays in the text but is hidden; CSS shows ↵ here and ↳ on the next line
    // (Dan 2026-12-16). Not editable, so Backspace at the line end removes the soft break in one go.
    const je = joinEnd(line); if (ed && je != null) { const rest = line.slice(je), bar = rest.indexOf('|'); div.append(rest.slice(0, bar), h('span', { class: 'bk jn', contenteditable: 'false', title: tx('Soft break: the next line goes on from this one') }, h('span', { class: 'jbar' }, rest.slice(bar)))); }
  }
}
// Practice: a line ending in "|" and the lines it joins show as one line. When their voice parts differ, each part
// gets its own chip and dims on its own, so the line itself carries no part.
function joinChain(md, oi, off) {
  const li = md.order[oi], ps = [md.lineParts[li] || '']; let n = 0;
  for (let k = oi + 1; k < md.order.length && md.joinPrev[md.order[k]]; k++) { if (off?.has(md.order[k])) continue; n++; ps.push(md.lineParts[md.order[k]] || ''); }
  if (!n) return null;
  return { mixed: ps.some(p => p !== ps[0]), tagged: ps.some(Boolean) };
}
function joinPiece(div, lp, label) {
  if (!div.classList.contains('mixed')) return div;
  const sp = h('span', { class: 'jpart', 'data-parts': lp, 'data-p': lp || 'all' }); if (lp) sp.append(partChip(lp, label), ' ');
  div.append(sp); return sp;
}
// Edit: the chip on a section label picks the tracks that have this section ("[Pitches | Bass, Tenor]").
scoreEl.addEventListener('click', e => { const c = e.target.closest('.stk'); if (c && scoreEl.contains(c)) { e.preventDefault(); e.stopPropagation(); sectionTracksSheet(+c.dataset.li, c.dataset.raw); } }, true);
scoreEl.addEventListener('keydown', e => { const c = e.target.closest?.('.stk'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sectionTracksSheet(+c.dataset.li, c.dataset.raw); } });
function sectionTracksSheet(li, raw) {
  commitLyricEdits();
  const lines = (piece.score.text || '').replace(/\r\n?/g, '\n').split('\n');
  if ((lines[li] || '').trim() !== raw) { const k = lines.findIndex(l => l.trim() === raw); if (k < 0) return toast(tx('Could not find that section. Try again.')); li = k; }
  const md = lyricModel(piece.score), name = md.labels[li] || tx('Section'), cur = md.secTracks[li] || null;
  const tracks = byVoice(piece.tracks).map(t => ({ t, name: trackName(t).replace(/[,|\]\[]/g, ' ').trim() }));
  const boxes = tracks.map(x => { const c = h('input', { type: 'checkbox' }); c.checked = !!cur && trackInList(cur, x.t); return { ...x, c }; });
  const write = list => {
    pushUndo();
    // "[Tracks: …]" beside the name is changed where it stands (one on a line below is dropped); else "[Name | tracks]".
    const isTr = x => markOf(x)?.k === 'tracks', noTr = l => l.replace(MARK_RE, (a, x) => isTr(x) ? '' : a).replace(/\s{2,}/g, ' ').trim();
    const here = [...lines[li].matchAll(MARK_RE)].find(m => isTr(m[1]));
    for (let k = li + 1; k < lines.length && !md.labels[k]; k++) if (md.marks[k]) lines[k] = noTr(lines[k]);
    if (here && list.length) lines[li] = lines[li].replace(here[0], () => '[' + dirWord('tracks') + ': ' + list.join(', ') + ']');
    else { lines[li] = noTr(lines[li]); const raw0 = lineKind(lines[li]).raw, nm0 = raw0.slice(1, -1).split('|')[0].trim(); lines[li] = lines[li].replace(raw0, () => '[' + nm0 + (list.length ? ' | ' + list.join(', ') : '') + ']'); }
    piece.score = { ...piece.score, text: lines.join('\n') }; vCache = null;
    savePiece(); closeSheet(); renderLyrics(); renderComp(); navSoon();
    toast(list.length ? tx('“{name}” is now only for {join}.', { name, join: list.join(', ') }) : tx('“{name}” is for all tracks.', { name }));
  };
  openSheet(tx('Tracks for “{name}”', { name }),
    h('p', { class: 'muted', style: 'margin-top:0' }, tx('Pick the tracks that have this section, for example starting pitches that only one track plays. Singers on other tracks won’t see it. None picked = all tracks.')),
    h('div', { class: 'alist' }, ...boxes.map(b => h('label', { class: 'opt' }, h('div', null, h('b', { text: trackLabel(b.t) })), b.c))),
    cur && !tracks.length ? h('p', { class: 'muted small' }, tx('Now: {join}', { join: cur.join(', ') })) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn', style: 'flex:1', onclick: () => write([]) }, tx('All tracks')),
      h('button', { class: 'btn primary', style: 'flex:1', onclick: () => write(boxes.filter(b => b.c.checked).map(b => b.name)) }, tx('Save'))));
}
// Reads the edited lyrics pane back: text, soft breaks ("|"), @N / @- marks, and keeps each line's timings.
let lyrDirty = false;
scoreEl.addEventListener('input', e => { if (scoreEl.isContentEditable && !hashBusy) { lyrDirty = true; if (!e.isComposing && e.inputType === 'insertText' && /^\s$/.test(e.data || '')) hashToBar(true); bracketCheck(e); dropFilledDashes(); } });
scoreEl.addEventListener('beforeinput', e => {
  if (e.inputType !== 'insertParagraph' || !scoreEl.isContentEditable || e.isComposing || document.querySelector('.bpop')) return;
  if (hashToBar(false)) { e.preventDefault(); document.execCommand('insertParagraph'); }
});
// Lines without words show a dash (roDash). It goes as soon as words are typed after it. When the words of a section are
// typed on another line, its whole dash row goes (hidden, so the text read on commit still knows the section had it:
// its time and point then move to the first new line).
const dashKeep = new WeakMap(), keepDash = r => { dashKeep.set(r, { dash: r.querySelector('.rodash'), gut: r.querySelector('.gtag') }); return r; };
const DASH_ROWS = ':scope > .erow, :scope > .ebar, :scope > .dashed';
const rowWords = r => { const t = edText(r).trim(); return r.classList.contains('erow') ? !!t : !!t && lineKind(t)?.type !== 'marks'; };
function dropFilledDashes() {
  for (const r of scoreEl.querySelectorAll(DASH_ROWS)) {
    if (r.querySelector('.rodash')) continue;
    const k = dashKeep.get(r), t = edText(r).trim();
    if (!k) { r.className = 'line'; delete r.dataset.seg; }   // Enter splits a dash row: the new part is an ordinary line
    else if (r.classList.contains('erow') ? !t : lineKind(t)?.type === 'marks') {   // deleting the last typed letter took the dash (and the time) with it
      const c = caretSpot()?.el === r; r.querySelectorAll('br').forEach(b => b.remove());
      if (k.gut && !r.querySelector('.gtag')) r.prepend(k.gut);
      r.append(k.dash, CARET); if (c) caretAfterDash(r);
    }
  }
  const rows = scoreEl.querySelectorAll(DASH_ROWS); if (!rows.length) return;
  const lines = readEditedLines(), md = lyricModel({ text: parseLyricLines(lines.map(l => l.raw)).text, breaks: [] }), full = new Set();
  lines.forEach((L, i) => {
    if (L.emark == null) return;
    let k = i; while (k >= 0 && !md.labels[k]) k--;
    if (!(k >= 0 && md.lineSegs[k]?.[0]?.empty)) full.add(L.emark);
  });
  rows.forEach(r => { const own = rowWords(r); r.classList.toggle('typed', own); r.classList.toggle('filled', !own && !r.classList.contains('dashed') && full.has(+r.dataset.seg)); });
}
// The dash row the caret is in, while it has no words. after: the caret stands behind the dash.
function caretDash() {
  const sel = getSelection(); if (!scoreEl.isContentEditable || !sel.rangeCount || !sel.isCollapsed || !scoreEl.contains(sel.anchorNode)) return null;
  const n = sel.anchorNode, row = (n.nodeType === 1 ? n : n.parentNode)?.closest?.('.erow, .ebar, .dashed'); if (!row || row.parentNode !== scoreEl) return null;
  const dash = row.querySelector('.rodash'); if (!dash || rowWords(row)) return null;
  const r = document.createRange(); r.setStartAfter(dash); r.collapse(true);
  return { row, dash, after: sel.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, r) >= 0 };
}
function caretAt(r) { r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
function caretAfterDash(row) {
  const dash = row.querySelector('.rodash'); if (!dash) return;
  let t = row.lastChild; if (t?.nodeType !== 3 || !(dash.compareDocumentPosition(t) & 4)) row.append(t = document.createTextNode(CARET));
  const r = document.createRange(); r.setStart(t, t.data.length); caretAt(r);
}
// A tap on the dash (or beside it) puts the caret after it.
document.addEventListener('click', e => {
  if (mode !== 'sync' || !scoreEl.isContentEditable || !scoreEl.contains(e.target) || e.target.closest('.gtag') || !getSelection().isCollapsed) return;
  const row = e.target.closest('.erow, .ebar, .dashed'); if (!row || rowWords(row)) return;
  if (!e.target.closest('.rodash') && !row.classList.contains('erow') && !caretDash()?.after) return;
  scoreEl.focus({ preventScroll: true }); caretAfterDash(row); if (!lyrDirty) edCaretEl = row;
});
// Backspace after a dash steps back before it, Delete never pulls a dash up into the line above, Enter goes on below the dash.
let dashEnter = false;
scoreEl.addEventListener('beforeinput', e => {
  if (e.isComposing || dashEnter || document.querySelector('.bpop')) return;
  // Deleting the last typed words brings the dash back. Done here: Chrome would take the whole row away with them.
  if (/^delete/.test(e.inputType)) {
    const t = e.getTargetRanges()[0], n = t?.startContainer, row = (n?.nodeType === 1 ? n : n?.parentNode)?.closest?.('.erow.typed, .ebar.typed, .dashed.typed'), dash = row?.querySelector('.rodash');
    if (dash && row.contains(t.endContainer)) {
      const all = document.createRange(); all.setStartAfter(dash); all.setEnd(row, row.childNodes.length);
      const cut = document.createRange(); cut.setStart(t.startContainer, t.startOffset); cut.setEnd(t.endContainer, t.endOffset);
      const left = all.toString().replace(/\ufeff/g, '').length - cut.toString().replace(/\ufeff/g, '').length;
      if (left <= 0 && all.comparePoint(t.startContainer, t.startOffset) >= 0) { e.preventDefault(); all.deleteContents(); caretAfterDash(row); lyrDirty = true; dropFilledDashes(); return; }
    }
  }
  if (e.inputType === 'deleteContentBackward') {
    const c = caretDash(); if (!c) return;
    if (c.row.classList.contains('erow')) {
      e.preventDefault(); let p = c.row.previousElementSibling; while (p && p.classList.contains('virt')) p = p.previousElementSibling;
      if (p) placeCaret(edLines().indexOf(p), edText(p).length);
    } else if (c.after) { e.preventDefault(); const r = document.createRange(); r.setStartBefore(c.dash); caretAt(r); }
  } else if (e.inputType === 'deleteContentForward') {
    const c = caretSpot(); if (!c || c.off < edText(c.el).length) return;
    if (c.el.querySelector('.rodash') || c.el.nextElementSibling?.classList.contains('erow')) e.preventDefault();
  } else if (e.inputType === 'insertParagraph') {
    const c = caretDash(); if (!c || !(c.after || caretSpot()?.off >= edText(c.row).length)) return;
    e.preventDefault(); caretAfterDash(c.row); dashEnter = true; document.execCommand('insertParagraph'); dashEnter = false;
  }
});
/* ---------- "[" in the lyrics editor: suggestions for section labels and voice parts ---------- */
// Only at the start of a line (mid-line brackets stay free for chords). "]" or a tap re-reads the lyrics at once.
function caretLine() {
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return null;
  const node = sel.anchorNode, off = sel.anchorOffset; if (!node || node.nodeType !== 3 || !scoreEl.contains(node)) return null;
  let el = node.parentNode; while (el && el.parentNode !== scoreEl) el = el.parentNode; if (!el || el.classList?.contains('virt')) return null;
  let before = '', after = '', seen = false;
  const walk = n => { for (const c of n.childNodes) {
    if (c.nodeType === 3) { if (c === node) { before += c.data.slice(0, off); after += c.data.slice(off); seen = true; } else if (seen) after += c.data; else before += c.data; }
    else if (c.nodeType === 1 && !c.classList.contains('gtag') && !c.classList.contains('stk') && !c.classList.contains('rodash')) walk(c);
  } };
  walk(el);
  return { el, node, off, before: before.replace(/ /g, ' '), after: after.replace(/ /g, ' ') };
}
// Every tag is listed, with its short form. Rows of {label, write, hint}: write ends in "]" = done, else the value is typed next.
function bracketSugs(q, lineHasText, before) {
  const nVerse = 1 + (model?.labels || []).filter(l => l && secInfo(l).id === 'verse').length;
  // In the reader's language: "[Strophe 2]" means the same as "[Verse 2]" and shows in each singer's language.
  const nm = id => { const x = (PPI.sections || []).find(y => y.id === id); return x ? x[PPI.lang] || x.en : id; };
  const prev = [...before.matchAll(MARK_RE)].map(m => m[1].trim()), named = lineKind(before)?.type === 'label', voiced = prev.some(voiceOf);
  const sect = lineHasText || named || voiced ? [] : [`${nm('verse')} ${nVerse}`, nm('chorus'), nm('prechorus'), nm('bridge'), nm('intro'), nm('outro')];
  const parts = voiced ? [] : ['All', 'S+A', 'T+B', 'S', 'A', 'T', 'B'];
  const low = q.toLowerCase(), sym = /^[#!~=+]$/.test(q);
  const val = (id, w) => ({ id, label: dirWord(id), write: w ?? dirWord(id) + ': ', hint: w ? '[' + w.trim() + ' …]' : '' });
  const tags = [{ ...val('bar', '#'), hint: '[#17]' }, { ...val('mark', '#'), hint: '[#A]' }, val('note', '! '), val('direction', '~ '), val('key'), val('pitch')];
  if (!named) tags.push({ id: 'time', label: tx('With the line above'), write: '+]', hint: '[+]' });
  if (named) tags.push({ id: 'same', label: dirWord('same'), write: '=]', hint: '[=]' }, val('last'), val('short'), val('tracks'));
  const dyn = ['p', 'mp', 'mf', 'f', 'cresc.', 'dim.', 'rit.', 'a tempo'];
  const ok = x => !q || x.toLowerCase().startsWith(low);
  const names = id => { const d = PPI.directives.find(x => x.id === id); return [...Object.keys(PPI.langs).map(l => d[l]), ...(d.also || [])]; };
  return { sect: sect.filter(ok), tags: tags.filter(t => !q || (sym ? t.write.startsWith(q) : names(t.id).some(ok))), dyn: dyn.filter(ok), parts: parts.filter(ok) };
}
function closeBracketPop() { document.querySelector('.bpop')?.remove(); }
function bracketCheck(e) {
  const c = caretLine(); if (!c) return closeBracketPop();
  const open = c.before.match(/^((?:\s*\[[^\[\]]*\])*\s*)\[([^\[\]]{0,24})$/);
  if (open) return showBracketPop(c, open[2], open[1]);
  closeBracketPop();
  // "]" just typed to close a tag at the start of the line: read the lyrics again so it shows in place.
  const done = e?.data === ']' && c.before.match(/^(?:\s*\[[^\[\]]*\])*\s*\[([^\[\]]{1,60})\]$/);
  if (done) finishBracket(c, done[1].trim(), true);
}
function showBracketPop(c, q, before) {
  const hasText = /\S/.test(c.after);
  const sg = bracketSugs(q.trim(), hasText, before);
  if (!sg.sect.length && !sg.parts.length && !sg.tags.length && !sg.dyn.length) return closeBracketPop();
  let pop = document.querySelector('.bpop');
  if (!pop) { pop = h('div', { class: 'bpop', role: 'listbox', 'aria-label': tx('Tag suggestions') }); pop.addEventListener('pointerdown', e => e.preventDefault()); document.body.append(pop); }
  pop.textContent = '';
  const row = (title, list, kind) => { if (!list.length) return; pop.append(h('div', { class: 'bpop-h' }, title));
    const r = h('div', { class: 'bpop-r' }); for (const x of list) r.append(h('button', { type: 'button', class: 'bpop-b' + (kind === 'part' ? ' part' : ''), 'data-p': kind === 'part' ? (partsOf(x) || 'all') : '', role: 'option', onclick: () => { const cc = caretLine(); if (cc) finishBracket(cc, x, false); } }, x)); pop.append(r); };
  row(tx('Section'), sg.sect, 'sect');
  row(hasText ? tx('Who sings this line') : tx('Voice part (lines below)'), sg.parts, 'part');
  if (sg.tags.length) { pop.append(h('div', { class: 'bpop-h' }, tx('Tags'))); const r = h('div', { class: 'bpop-r' });
    for (const x of sg.tags) r.append(h('button', { type: 'button', class: 'bpop-b', role: 'option', onclick: () => { const cc = caretLine(); if (cc) { if (x.write.endsWith(']')) finishBracket(cc, x.write.slice(0, -1), false); else startDirective(cc, x.write); } } }, x.label, x.hint ? h('span', { class: 'bpop-s' }, ' ' + x.hint) : null));
    pop.append(r); }
  row(tx('Dynamics and tempo'), sg.dyn, 'mark');
  const sel = getSelection(), rr = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  const er = c.el.getBoundingClientRect(), y = rr && rr.height ? rr : er;
  const vh = window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;
  const vw = document.documentElement.clientWidth, w = Math.min(vw - 16, 360);
  pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(vw - w - 8, (rr?.left ?? er.left) - 20)) + 'px';
  const hgt = pop.offsetHeight;
  pop.style.top = (y.bottom + 6 + hgt > vh - 8 ? Math.max(8, y.top - hgt - 6) : y.bottom + 6) + 'px';
}
// "[Key: ", "[#", "[! " … written, caret after it: the value and "]" are typed next (finishBracket then reads it).
function startDirective(c, open) {
  closeBracketPop();
  const d = c.node.data, start = d.lastIndexOf('[', c.off - 1); if (start < 0) return;
  c.node.data = d.slice(0, start) + '[' + open.replace(/ $/, '\u00a0') + d.slice(c.off);
  const pos = start + open.length + 1, r = document.createRange(); r.setStart(c.node, pos); r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); lyrDirty = true;
}
// Write the tag into the line, then re-read the lyrics and put the caret back on that line.
function finishBracket(c, name, typed) {
  closeBracketPop();
  const isPart = !!voiceOf(name), hasText = /\S/.test(c.after);
  const tag = isPart && /^(?:men|women)$/i.test(name) ? partsLabel(partsOf(name)) : name;   // older names become S+A / T+B
  if (typed && !isPart && hasText) return;   // a section label needs its own line; leave the text as typed
  const d = c.node.data, start = d.lastIndexOf('[', c.off - 1);
  if (start < 0) return;
  const head = d.slice(0, start), tail = d.slice(c.off);   // the query (or the typed "]") sits between them
  // A part tag before words needs a space after "]" ("[A]men" stays free for chords).
  c.node.data = (isPart || !typed) && hasText ? head + '[' + tag + '] ' + tail.replace(/^\s+/, '') : head + '[' + tag + ']' + tail;
  if (isPart && hasText && !/\]\s*\[[^\[]*$/.test(c.before)) { const g = c.el.querySelector('.gtag'); if (g) g.dataset.prefix = ''; }
  const idx = edLines().indexOf(c.el);
  lyrDirty = true; commitLyricEdits();
  const el = edLines()[idx]; if (!el) return;
  const r = document.createRange();
  // The caret goes to the first words, after the tags the line starts with.
  let tn = null; if (el.classList.contains('line')) for (const n of el.querySelector('.seg')?.childNodes || []) { if (n.nodeType === 3) { tn = n; if (/\S/.test(n.data)) break; } else if (!/\b(mk-e|lk|bk)\b/.test(n.className)) break; }
  if (tn) r.setStart(tn, tn.data.search(/\S/) > 0 ? tn.data.search(/\S/) : 0); else { r.selectNodeContents(el); r.collapse(false); }
  r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  scoreEl.focus({ preventScroll: true }); sel.removeAllRanges(); sel.addRange(r);
  edCaretEl = caretSpot()?.el || null;   // already read: a space typed at once must not count as leaving the old line
}
scoreEl.addEventListener('keydown', e => {
  const pop = document.querySelector('.bpop'); if (!pop) return;
  if (e.key === 'Escape') { e.preventDefault(); closeBracketPop(); }
  else if (e.key === 'Tab' || e.key === 'Enter') { const b = pop.querySelector('.bpop-b'); if (b) { e.preventDefault(); e.stopPropagation(); b.click(); } }
});
// Soft break on two lines: ends this line with "|", the rest goes on a new continuation line (↳, no "|" there).
function softBreak() {
  const sp = caretSpot(); if (!sp || sp.off === 0 || !sp.el.classList.contains('line')) return false;
  const c = caretLine(), before = c ? c.before : ' ';
  if (c && !/\S/.test(before)) return false;
  document.execCommand('insertText', false, /\s$/.test(before) ? '|' : ' |');
  document.execCommand('insertParagraph');
  // The new line shows ↳ at once (the re-read keeps it); it starts with no tag, time or point of its own.
  const nl = caretSpot()?.el; if (nl && nl !== sp.el && nl.classList.contains('line')) { nl.classList.add('cont'); nl.querySelectorAll(':scope > .gtag').forEach(g => g.remove()); }
  lyrDirty = true;
  return true;
}
// Typing "|" at the end of a line does the same (Dan 2026-12-21); a "|" inside a line stays an inline break.
scoreEl.addEventListener('beforeinput', e => {
  if (e.inputType !== 'insertText' || e.data !== '|' || !scoreEl.isContentEditable || document.querySelector('.bpop')) return;
  const c = caretLine(); if (!c || /\S/.test(c.after) || !/\S/.test(c.before)) return;
  e.preventDefault(); softBreak();
});
// Shift+Enter: soft break on two lines (ends this line with "|", the rest goes on the next line). Backspace at the
// start of a continuation line removes the soft break and joins the words back with a space.
scoreEl.addEventListener('keydown', e => {
  if (!scoreEl.isContentEditable || e.defaultPrevented || e.isComposing || document.querySelector('.bpop')) return;
  if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); softBreak(); return; }
  if (e.key === 'Backspace' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const c = caretSpot(); if (!c || c.off !== 0 || !c.el.classList.contains('cont')) return;
    const prev = edLines()[c.idx - 1], jn = prev?.querySelector(':scope > .bk.jn'); if (!jn) return;
    e.preventDefault();
    const t = jn.previousSibling; jn.remove();
    if (!(t?.nodeType === 3 && /\s$/.test(t.data))) prev.append(' ');
    let off = 0; const count = n => { for (const k of n.childNodes) { if (k.nodeType === 3) off += k.data.length; else if (k.nodeType === 1 && !edSkip(k)) count(k); } };
    count(prev);
    // The words move up as plain text: the line's own time, tag and point go with the soft break.
    for (const k of [...c.el.childNodes]) { if (k.nodeType === 1 && k.classList.contains('gtag')) continue; if (k.nodeType === 1 && k.classList.contains('seg')) prev.append(...k.childNodes); else prev.append(k); }
    c.el.remove();
    lyrDirty = true; commitLyricEdits(); placeCaret(c.idx - 1, off); edCaretEl = caretSpot()?.el || null;
  }
});
document.addEventListener('selectionchange', () => { if (document.querySelector('.bpop') && !caretLine()?.before.match(/^(?:\s*\[[^\[\]]*\])*\s*\[[^\[\]]*$/)) closeBracketPop(); });
scoreEl.addEventListener('focusout', () => setTimeout(() => { if (!scoreEl.contains(document.activeElement)) commitLyricEdits(); }, 0));
/* Re-read the text as soon as the caret leaves the line that was typed on (not on every key):
   tags, marks, labels and gutter times then update in place, the caret and scroll position stay. */
const edLines = () => [...scoreEl.children].filter(x => !x.classList.contains('virt') && !(x.classList.contains('erow') && !rowWords(x)));
const edSkip = n => n.nodeType === 1 && /\b(gtag|stk|bk|lk|rodash)\b/.test(n.className);
function caretSpot() {
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed || !scoreEl.contains(sel.anchorNode)) return null;
  let el = sel.anchorNode; if (el === scoreEl) el = scoreEl.childNodes[sel.anchorOffset] || scoreEl.lastChild;
  while (el && el.parentNode !== scoreEl) el = el.parentNode;
  if (!el || el.nodeType !== 1) return null;
  const r = document.createRange(); r.selectNodeContents(el); r.setEnd(sel.anchorNode, sel.anchorOffset);
  let off = 0; const walk = n => { for (const c of n.childNodes) { if (!r.intersectsNode(c)) continue; if (c.nodeType === 3) off += c === sel.anchorNode ? sel.anchorOffset : c.data.length; else if (!edSkip(c)) walk(c); } };
  walk(el);
  if (off) off -= (r.toString().match(/\ufeff/g) || []).length;
  // words typed right after a dash get a space before them once the text is read (readEditedLines)
  const dash = el.classList.contains('mline') ? el.querySelector('.rodash') : null, aft = dash && rowWords(el) ? document.createRange() : null;
  if (aft) { aft.setStartAfter(dash); if (aft.comparePoint(sel.anchorNode, sel.anchorOffset) >= 0) { aft.setEnd(el, el.childNodes.length); if (/^\S/.test(aft.toString().replace(/\ufeff/g, ''))) off++; } }
  return { el, idx: edLines().indexOf(el), off };
}
const edText = el => { let t = ''; const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.data; else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } }; walk(el); return t.replace(/\ufeff/g, '').replace(/\u00a0/g, ' '); };
function placeCaret(idx, off) {
  const el = edLines()[idx]; if (!el) return;
  if (el.querySelector('.rodash') && !rowWords(el) && off >= edText(el).length) return caretAfterDash(el);
  const r = document.createRange(); let left = off, done = false;
  const walk = n => { for (const c of n.childNodes) { if (done) return; if (c.nodeType === 3) { if (left <= c.data.length) { r.setStart(c, left); done = true; return; } left -= c.data.length; } else if (c.nodeType === 1 && !edSkip(c) && c.isContentEditable !== false) walk(c); } };
  walk(el);
  if (!done) { const tn = [...el.querySelectorAll('.seg')].pop() || el; r.selectNodeContents(tn); r.collapse(false); if (!el.querySelector('.seg') && el.querySelector('br')) r.setStartBefore(el.querySelector('br')); }
  r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
let edCaretEl = null, edComposing = false;
scoreEl.addEventListener('compositionstart', () => { edComposing = true; });
scoreEl.addEventListener('compositionend', () => { edComposing = false; setTimeout(() => { if (scoreEl.isContentEditable && !document.querySelector('.bpop')) hashToBar(true); }, 0); });
document.addEventListener('selectionchange', () => {
  if (!scoreEl.isContentEditable) { edCaretEl = null; return; }
  const c = caretSpot(); if (!c) return;
  const prev = edCaretEl; edCaretEl = c.el;
  if (!prev?.isConnected || prev === c.el || !lyrDirty || edComposing || c.idx < 0 || document.querySelector('.bpop')) return;
  // A new empty line (Enter, above all at the end of the text) is not read yet: reading would drop it and the caret.
  if (!edText(c.el).trim()) return;
  const scr = []; for (let n = scoreEl; n; n = n.parentElement) if (n.scrollTop) scr.push([n, n.scrollTop]);
  if (!commitLyricEdits()) return;
  scr.forEach(([n, t]) => { n.scrollTop = t; });
  placeCaret(c.idx, c.off); edCaretEl = caretSpot()?.el || null;
  scr.forEach(([n, t]) => { n.scrollTop = t; });
});
function readEditedLines() {
  const lines = []; let cur = null;
  const nl = () => { cur = { raw: '', marks: [] }; lines.push(cur); };
  const walk = node => {
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { const t = ch.data.replace(/\ufeff/g, '').replace(/\n/g, ' ').replace(/\u00a0/g, ' '); if (!t && ch.data) continue; if (!cur) nl();
        // words typed after a dash: one space between the line's tag and them
        if (cur.dash && /\S/.test(t)) { cur.raw = cur.raw.trim() ? cur.raw.trimEnd() + ' ' + t.trimStart() : t.trimStart(); cur.dash = false; } else cur.raw += t;
        continue; }
      if (ch.nodeType !== 1) continue;
      if (ch.tagName === 'BR') { if (!cur) nl(); cur = null; continue; }
      if (ch.classList.contains('gtag')) { if (!cur) nl(); cur.raw += ch.dataset.prefix || ''; continue; }
      if (ch.classList.contains('stk')) continue;
      if (ch.classList.contains('rodash')) { if (!cur) nl(); cur.dash = true; if (ch.parentNode.classList.contains('ebar')) cur.emark = +ch.dataset.i; continue; }
      // a section's dash row: a line of the text only once something is typed on it
      if (ch.classList.contains('erow')) { const L = lines[lines.length - 1]; if (L) L.emark ??= +ch.dataset.seg; if (edText(ch).trim()) { nl(); walk(ch); } cur = null; continue; }
      if (ch.classList.contains('seg') && ch.dataset.i != null) { if (!cur) nl(); cur.marks.push({ pos: cur.raw.length, old: +ch.dataset.i }); walk(ch); continue; }
      if (ch.classList.contains('virt')) { cur = null; continue; }
      if (/^(DIV|P|LI)$/.test(ch.tagName)) { nl(); walk(ch); cur = null; continue; }
      walk(ch);
    }
  };
  walk(scoreEl);
  while (lines.length && !lines[lines.length - 1].raw.trim()) lines.pop();
  return lines;
}
// Raw text (Edit): the whole text with its codes in front of each line or "|" part: times, "T+B=0:12" (a time for
// some parts only), "@3"/"@-" (score point links). Times show to 0.1 s; lines left as they were keep their exact data, and
// a changed line keeps a time's exact value while it still reads the same. Under a repeated section's label, one "="
// row per copied line holds that copy's codes ("0:47.2 ="), so the words are not written twice.
let rawOn = false, rawTa = null, rawBase = '';
function rawLyricLines(sc, anchors) {
  const md = lyricModel(sc), lines = (sc.text || '').split('\n'), brk = new Map(), codes = new Map();
  for (const [l, c] of sc.breaks || []) { if (!brk.has(l)) brk.set(l, []); brk.get(l).push(c); }
  for (const b of brk.values()) b.sort((x, y) => x - y);
  const pieceOf = (li, ch) => li >= md.realCount ? Math.max(0, (md.lineSegs[li] || []).findIndex(sg => sg.ch === ch)) : (brk.get(li) || []).filter(b => b <= ch).length;
  const add = (li, ch, ord, s) => { if (li >= md.lines.length) return; const k = li + ':' + pieceOf(li, ch); if (!codes.has(k)) codes.set(k, []); codes.get(k).push([ord, s]); };
  for (const a of ownOnly(anchors).sort((x, y) => x.t - y.t)) if (a.line != null && !(a.auto && a.t === 0)) add(a.line, a.ch, a.parts ? 1 : 0, (a.parts ? a.parts.split('').join('+') + '=' : '') + fmtTs(a.t));
  for (const l of sc.links || []) add(l.line, l.ch, 2, l.point > 0 ? '@' + l.point : '@-');
  const cs = k => codes.get(k)?.sort((x, y) => x[0] - y[0]).map(x => x[1]).join(' ');
  const out = [];
  lines.forEach((line, li) => {
    // A section without words: its time and point stand on the line below, before a dash or its bar number (see foldDashes).
    if (md.emptySec.has(li)) { out.push(line.trim()); if (!md.ebar.has(li)) out.push(((cs(li + ':0') || '') + ' —').trim()); return; }
    if (md.ebarOf.has(li)) { out.push([cs(md.ebarOf.get(li) + ':0'), line.trim()].filter(Boolean).join(' ')); return; }
    const cuts = [0, ...(brk.get(li) || []), line.length], row = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const p = line.slice(cuts[k], cuts[k + 1]), c = cs(li + ':' + k);
      const body = c ? p.trim() : k === 0 ? p.replace(/\s+$/, '') : p.trim();
      row.push(c ? c + (body ? ' ' + body : '') : body);
    }
    out.push(row.join(' | '));
    for (const vl of md.repSec?.get(li)?.lines || []) out.push((md.lineSegs[vl] || [null]).map((_, k) => { const c = cs(vl + ':' + k); return c ? c + ' =' : '='; }).join(' | '));
  });
  if (md.segs[md.fin]) { const c = cs(END_LINE + ':0'); out.push(c ? c + ' ' + RAW_END : RAW_END); }
  return out;
}
// The last row, "(end)", holds the times of the end of the piece (the hidden line after the last words).
const RAW_END = '(end)';
function rawEnd(v) {
  const rows = v.split('\n'); let k = rows.length - 1; while (k >= 0 && !rows[k].trim()) k--;
  const m = k >= 0 && rows[k].match(/^(.*?)\(end\)\s*$/i);
  if (!m || (m[1].trim() && parseLyricLines([m[1] + ' x']).text.trim() !== 'x')) return { text: v, end: null };
  return { text: rows.slice(0, k).join('\n').replace(/\s+$/, ''), end: m[1].trim() };
}
const rawTextNow = () => { const t = timingsText(); return rawLyricLines(piece.score, piece.anchors).join('\n').replace(/\s+$/, '') + (t ? '\n\n' + T_HEAD + '\n' + t : ''); };
/* ---------- "## Timings": every timestamp of the song, one per row ----------
   0:05     point 1  Ave, ave verum corpus
   T+B=0:12 point 2  natum de Maria virgine
   0:20     point 4
   -        point 5  (no time)
   0:33     (not linked)
   In both text views, for songs with score points or unlinked times. Only rows that were changed, added or removed count;
   the words of a row name its line (the second line with the same words has " (2)"). */
const T_HEAD = '## Timings', T_HEAD_USED = () => timingsList().length > 0;
const splitTimings = v => { const m = /^##[ \t]*timings[ \t]*$/im.exec(v); return m ? { text: v.slice(0, m.index).replace(/\s+$/, ''), rows: v.slice(m.index + m[0].length).split('\n').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean) } : { text: v, rows: null }; };
const cut40 = x => { x = x.replace(/\s+/g, ' ').trim(); return x.length > 40 ? x.slice(0, 39).trimEnd() + '…' : x; };
function segLabels(md) {
  const seen = new Map();
  return (md?.segs || []).map(sg => { const b = sg.fin ? '(end)' : sg.mark ? sg.text.trim() : sg.empty ? '[' + sg.text + ']' : cut40(sg.text), n = (seen.get(b) || 0) + 1; seen.set(b, n); return n > 1 ? `${b} (${n})` : b; });
}
function timingsList() {
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  if (!pts.length && !piece.loose?.length) return [];
  const names = segLabels(lmd);
  const out = rows.map(r => {
    const P = (r.la || r.pa)?.parts || '', code = (P ? P.split('').join('+') + '=' : '') + fmtTs(r.t), k = r.la ? segOf(r.la, lmd) : -1;
    const pt = r.pa?.pid ? pts.findIndex(q => q.id === r.pa.pid) + 1 : 0, was = loosePt(r.lo, pts), cf = r.la && !r.pa ? lineConflicts(r.la).find(c => !c.lo) : null;
    const place = pt ? 'point ' + pt : r.pa ? 'page ' + (r.pa.page + 1) : '', words = k >= 0 ? names[k] : r.lo ? (was ? `(not linked, was point ${was})` : '(not linked)') : '';
    const cells = [code.padEnd(8), place && (words ? place.padEnd(9) : place), words + (cf ? `  (point ${cf.n} is at ${fmtTs(cf.t)})` : '')].filter(Boolean);
    return { r, pt, text: cells.join(' '), target: place + '|' + (k >= 0 ? names[k] : r.lo ? 'loose' + r.t : ''), parts: P };
  });
  // Points without a time, each after the point before it ("-" stands where the time goes).
  const timed = new Set(rows.map(r => r.pa?.pid).filter(Boolean)), mp = lv && pts.length ? linkMaps(sv, lv.score, lmd) : null;
  pts.forEach((q, i) => {
    if (timed.has(q.id)) return;
    const k = mp ? mp.ptSegs[i].find(x => mp.jumps.has(x)) : null; let at = 0;
    if (i) out.forEach((x, n) => { if (x.pt === i) at = n + 1; });
    out.splice(at, 0, { text: '-'.padEnd(8) + ' ' + ('point ' + (i + 1)).padEnd(9) + ' ' + (k != null ? names[k] + ' ' : '') + '(no time)', pt: i + 1, untimed: true });
  });
  return out;
}
const timingsText = () => timingsList().map(x => x.text).join('\n');
// Applies the changed rows. A row with the same point and words and another time moves that timestamp; a row that is gone
// removes it; a new row adds one (a point, a line, both, or neither). Returns true when something changed.
function applyTimings(rows) {
  if (!rows) return false;
  const left = timingsList().map(x => ({ ...x, key: x.text.replace(/\s+/g, ' ').trim() })), add = [], bad = [];
  const { lv, sv, lmd } = tpRows(), pts = sv?.score.points || [], names = segLabels(lmd);
  const RE = new RegExp(String.raw`^(?:([SATB](?:\+?[SATB]){0,3})=)?` + TS + String.raw`(?=\s|$)\s*(?:point\s+(\d+)(?=\s|$))?\s*(page\s+\d+)?\s*(.*)$`, 'i');
  for (const row of rows) {
    const i = left.findIndex(x => x.key === row); if (i >= 0) { left.splice(i, 1); continue; }
    const u = row.match(/^[-–—]\s+point\s+(\d+)(?=\s|$)/i); if (u && pts[u[1] - 1]) continue;   // a point without a time (its time, if it had one, goes)
    const m = row.match(RE); if (!m || (m[3] && !pts[m[3] - 1])) { bad.push(row); continue; }
    const words = m[5].replace(/\s*\((?:no text|no time|not linked|point)[^)]*\)\s*$/i, '').trim(), k = words ? timeSeg(lmd, names.indexOf(words)) : -1;
    if (words && k < 0) { bad.push(row); continue; }
    add.push({ t: Math.round(tsToMs(m[2])), parts: m[1] ? normParts(m[1]) : '', pt: m[3] ? +m[3] : 0, k, page: m[4] || '', target: (m[3] ? 'point ' + +m[3] : (m[4] || '').toLowerCase()) + '|' + (words || '') });
  }
  for (let i = left.length - 1; i >= 0; i--) if (left[i].untimed) left.splice(i, 1);   // nothing to take away there
  // A row that can't be read changes nothing: while there is one, no row is taken as removed.
  if (bad.length) toast(txn('{n} rows under “Timings” could not be read: {row}', bad.length, { row: bad[0] }), 6000);
  if (!add.length && (!left.length || bad.length)) return false;
  pushUndo(); takeActive = false;
  const lA = lv ? [...ownOnly(viewAnchors(piece, lv))] : null, sA = sv ? ownOnly(viewAnchors(piece, sv)) : null; piece.loose = piece.loose || [];
  const gone = [], jobs = [];
  for (const n of add) {
    const i = left.findIndex(x => x.target === n.target && x.parts === n.parts), o = i >= 0 ? left.splice(i, 1)[0].r : null;
    if (o) for (const a of [o.la, o.pa]) { if (a) { a.t = n.t; delete a.auto; } } else jobs.push(n);
  }
  if (!bad.length) gone.push(...left);
  for (const { r } of gone) { for (const [l, a] of [[lA, r.la], [sA, r.pa], [piece.loose, r.lo]]) { const i = a && l ? l.indexOf(a) : -1; if (i >= 0) l.splice(i, 1); } }
  const links = new Map((lv?.score.links || []).map(l => [l.line + ':' + l.ch, l])); let linked = false;
  const mp = lv && pts.length ? linkMaps(sv, lv.score, lmd) : null;
  for (const n of jobs) {
    const old = gone.find(g => fmtTs(g.r.t) === fmtTs(n.t)), t = old ? old.r.t : n.t, q = pts[n.pt - 1], sg = n.k >= 0 ? lmd.segs[n.k] : null;   // a row that only changed its link keeps the exact time
    if (sg) { const tag = lmd.timeParts[sg.line] || ''; const ps = n.parts && n.parts !== tag ? n.parts : '';
      if (!lA.some(a => a.line === sg.line && a.ch === sg.ch && a.t === t && (a.parts || '') === ps)) lA.push({ t, line: sg.line, ch: sg.ch, ...(ps ? { parts: ps } : {}) }); }
    if (q) sA.push({ t, page: q.page, pt: q.pt.slice(), pid: q.id, ...(n.parts || (sg && lmd.timeParts[sg.line]) ? { parts: n.parts || lmd.timeParts[sg.line] } : {}) });
    if (sg && q && !sg.fin && (mp.segPt[n.k] !== n.pt - 1 || weakSeg(lmd, mp, n.k))) { links.set(sg.line + ':' + sg.ch, { point: n.pt, line: sg.line, ch: sg.ch }); linked = true; }
    if (!sg && !q) piece.loose.push({ t });
  }
  if (lA) setViewAnchors(piece, lv, lA.sort(byT)); if (sA) setViewAnchors(piece, sv, sA.sort(byT)); piece.loose.sort(byT);
  if (linked) { lv.score.links = [...links.values()]; piece.linked = true; }
  deriveLinked('lyrics'); vCache = null; altMd = null; savePiece(); curIdx = -2; compIdx = -2; tick(); renderDots(); renderComp();
  return true;
}
// A row of a copied line: only codes and "=".
const rawCopyRow = row => { if (!row.includes('=')) return null; const r = parseLyricLines([row]); return /^=(?: =)*$/.test(r.text.trim()) ? r : null; };
const rawSplit = rows => { const text = [], eq = []; rows.forEach(row => { const r = rawCopyRow(row); if (r && text.length) eq[text.length - 1] = [...(eq[text.length - 1] || []), r]; else if (!r) text.push(row); }); return { text, eq }; };
// Copied lines' times and links sit on the model's extra lines; text edits move them by section label and position.
function moveVirt(a, om, nm, lm) {
  const k = om.repOf?.get(a.line); if (!k) return null;
  const ns = lm[k.sec]; if (ns == null || ns < 0) return null;
  const pos = om.repSec.get(k.sec).lines.indexOf(a.line), vl = nm.repSec?.get(ns)?.lines[pos]; if (vl == null) return null;
  const j = Math.max(0, (om.lineSegs[a.line] || []).findIndex(sg => sg.ch === a.ch)), segs = nm.lineSegs[vl] || [], sg = segs[Math.min(j, segs.length - 1)];
  return sg ? { ...a, line: vl, ch: sg.ch } : null;
}
// Reads the raw text back. Unchanged lines keep their text, breaks, timings and links exactly; changed lines are parsed.
function applyRaw() {
  if (!rawTa || !piece?.score || piece.score.kind !== 'lyrics') return false;
  const base = rawBase; let val = rawTa.value.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (val === base) return false;
  { const had = new Set(base.split('\n')), cut = splitTimings(val).text.length; val = val.slice(0, cut).split('\n').map(l => had.has(l) ? l : l.replace(HASH_BAR, '$1[#$2]$3')).join('\n') + val.slice(cut); }
  rawBase = val;
  const nt = splitTimings(val), bt = splitTimings(base);
  const tim = nt.rows && nt.rows.join('\n') !== (bt.rows || []).join('\n') ? applyTimings(nt.rows) : false;
  if (nt.text === bt.text) return tim;
  const depth = undoStack.length, ok = applyRawLyrics(nt.text, bt.text);
  if (tim && ok && undoStack.length > depth) undoStack.splice(depth, 1);   // one step back undoes both
  return ok || tim;
}
function applyRawLyrics(val, base) {
  const ve = rawEnd(val), be = rawEnd(base);
  // end of the piece: kept exactly while its row reads the same; else read from the row (no row: no end times)
  const endA = ve.end === be.end ? (piece.anchors || []).filter(a => a.line === END_LINE)
    : ve.end ? parseLyricLines([ve.end + ' x']).anchors.map(a => { const o = { t: a.t, line: END_LINE, ch: 0 }; if (a.parts) o.parts = a.parts; return o; }) : [];
  return applyRawText(ve.text, be.text, endA);
}
function applyRawText(val, base, endA) {
  const sc = piece.score, md0 = lyricModel(sc), nw = rawSplit(foldDashes(val.split('\n'), md0)), newL = nw.text, r = parseLyricLines(newL);
  if (!r.text.trim()) { toast(tx('To remove the lyrics, use ✕ next to Save text.')); return false; }
  const oldL = rawSplit(foldDashes(base.split('\n'), md0)).text, oldT = sc.text.split('\n'), map = lineMap(oldL, newL), same = new Map();
  map.forEach((j, i) => { if (j >= 0 && oldL[i] === newL[j]) same.set(j, i); });
  const newT = r.text.split('\n').map((l, j) => same.has(j) ? oldT[same.get(j)] : l);
  const onLine = (list, j) => list.filter(x => x[0] === j || x.line === j);
  const breaks = [];
  newT.forEach((_, j) => { if (same.has(j)) { const i = same.get(j); for (const [l, c] of sc.breaks || []) if (l === i) breaks.push([j, c]); } else breaks.push(...onLine(r.breaks, j)); });
  const oldMd = md0, newMd = lyricModel({ text: newT.join('\n'), breaks });
  // Words typed into a section that had none: what was on its dash goes to the first of them.
  const toWords = x => {
    if (x.line == null || x.line < 0 || !newMd.labels[x.line] || newMd.emptySec.has(x.line)) return x;
    const sg = newMd.segs.find(q => q.line > x.line && q.line < newMd.realCount && !q.empty); if (!sg || newMd.labels.slice(x.line + 1, sg.line).some(Boolean)) return x;
    return { ...x, line: sg.line, ch: sg.ch };
  };
  { const nthOf = (md, li) => md.labels.slice(0, li).filter((_, k) => md.lines[k].trim() === md.lines[li].trim()).length;
    for (const li of oldMd.emptySec) if (map[li] < 0) { const n = nthOf(oldMd, li), j = newMd.labels.findIndex((l, k) => l && k < newMd.realCount && newMd.lines[k].trim() === oldMd.lines[li].trim() && nthOf(newMd, k) === n); if (j >= 0 && !map.includes(j)) map[li] = j; } }
  const first = (md, li) => md.lineSegs[li]?.[0]?.ch;
  // other tracks' timings: kept on unchanged lines; a changed line keeps the time of its first part
  const mvOther = a => {
    if (a.line == null || a.line === END_LINE) return a;
    if (a.line >= oldMd.realCount) return moveVirt(a, oldMd, newMd, map);
    const j = map[a.line]; if (j == null || j < 0) return null;
    if (same.get(j) === a.line || oldMd.emptySec.has(a.line)) return toWords({ ...a, line: j });
    if (a.ch === first(oldMd, a.line) && first(newMd, j) != null) return { ...a, line: j, ch: first(newMd, j) };
    return null;
  };
  const fromOld = list => ownOnly(list).flatMap(a => {
    if (a.line == null) return [a];
    if (a.line >= oldMd.realCount) return [];
    const j = map[a.line]; return j >= 0 && same.get(j) === a.line ? [toWords({ ...a, line: j })] : [];
  });
  const typed = (list, isA) => list.filter(x => !same.has(x.line)).map(x0 => {
    const x = toWords(x0), k = segOf(x, newMd), sg = k >= 0 ? newMd.segs[k] : null, o = { ...x, line: sg ? sg.line : x.line, ch: sg ? sg.ch : x.ch };
    if (isA && o.parts && o.parts === (newMd.timeParts[o.line] || '')) delete o.parts;
    return o;
  });
  // "=" rows: the codes of each copied line, in order under its repeat's label
  const vA = [], vL = [];
  nw.eq.forEach((rows, j) => {
    const vls = newMd.repSec?.get(j)?.lines || [];
    (rows || []).forEach((rr, n) => {
      const vl = vls[n], segs = vl == null ? [] : newMd.lineSegs[vl] || []; if (!segs.length) return;
      const at = ch => segs[Math.min(rr.breaks.filter(b => b[1] <= ch).length, segs.length - 1)];
      for (const a of rr.anchors) { const sg = at(a.ch), o = { t: a.t, line: vl, ch: sg.ch }; if (a.parts && a.parts !== (newMd.timeParts[vl] || '')) o.parts = a.parts; vA.push(o); }
      for (const l of rr.links) { const sg = at(l.ch); vL.push({ point: l.point, line: vl, ch: sg.ch }); }
    });
  });
  const inv = new Map(); map.forEach((j, i) => { if (j >= 0) inv.set(j, i); });
  const oldV = (piece.anchors || []).filter(a => a.line != null && a.line >= oldMd.realCount).map(a => ({ a, m: moveVirt(a, oldMd, newMd, map) })).filter(x => x.m);
  const exact = list => list.map(a => {
    let o;
    if (a.line >= newMd.realCount) { const x = oldV.find(x => x.m.line === a.line && x.m.ch === a.ch && (x.a.parts || '') === (a.parts || '') && fmtTs(x.a.t) === fmtTs(a.t)); o = x?.a; }
    else { const i = inv.get(a.line); o = i == null ? null : piece.anchors.find(x => !x.via && x.line === i && (x.parts || '') === (a.parts || '') && fmtTs(x.t) === fmtTs(a.t)); }
    return o ? { ...a, t: o.t, ...(o.via ? {} : { id: o.id }) } : a;
  });
  const tA = exact([...typed(r.anchors, true), ...vA]);
  pushUndo();
  piece.anchors = [...fromOld(piece.anchors), ...tA, ...endA].sort((a, b) => a.t - b.t);
  for (const st of storedSets()) if (st.lyrics) st.lyrics = st.lyrics.map(mvOther).filter(Boolean);
  piece.score = { ...sc, text: newT.join('\n'), breaks, links: [...fromOld(sc.links), ...typed(r.links), ...vL] };
  vCache = null; altMd = null; opCache = {}; model = lyricModel(piece.score);
  // "@N" typed on a line: like picking the point in the points column.
  syncTimes({ from: tA.length ? 'lyrics' : 'sheet', relink: new Set([...typed(r.links), ...vL].map(l => segOf(l)).filter(k => k >= 0)) });
  linkTypedBars(sc, oldMd, lineMap(oldMd.lines.slice(0, oldMd.realCount), newT));
  savePiece(); dropLateVerseTimings(); autoFirstTime(true); curIdx = -2; tick(); renderComp();
  return true;
}
function commitRaw() { if (!applyRaw()) return false; renderLyrics(); return true; }
// The two buttons over the text: raw text with its codes, and a preview of practice. Leaving the preview goes back to the
// look it was opened from. The line at the top of the view stays there, since rows differ in height between the looks.
function setTextLook(raw, prev) {
  if (!textEdit() || (raw === rawOn && prev === prevOn)) return;
  closeBracketPop(); commitLyricEdits();
  const top = main.getBoundingClientRect().top, y = main.scrollTop, part = y / (main.scrollHeight - main.clientHeight || 1);
  const at = y > 0 ? segEls.findIndex(e => e?.isConnected && e.getBoundingClientRect().height && e.getBoundingClientRect().bottom > top) : -1;
  const off = at >= 0 ? segEls[at].getBoundingClientRect().top - top : 0;
  rawOn = raw; prevOn = prev; curIdx = -2; renderLyrics(); tick();
  if (rawTa) rawTa.style.height = rawTa.scrollHeight + 4 + 'px';
  if (at >= 0 && segEls[at]?.isConnected) main.scrollTop += segEls[at].getBoundingClientRect().top - top - off;
  else main.scrollTop = part * (main.scrollHeight - main.clientHeight);
  if (rawTa) rawTa.focus({ preventScroll: true });
}
function syncTextBtns() {
  const on = textEdit(), pv = prevText();
  for (const [id, down] of [['#rawBtn', rawOn && !pv], ['#txPrevBtn', pv]]) { $(id).hidden = !on; $(id).setAttribute('aria-pressed', on && down ? 'true' : 'false'); }
  if (!on) return;
  main.className = pv ? 'mode-practice' : 'mode-sync';
  $('#hint').textContent = pv ? tx('Preview: this is how the text looks in practice. Tap the eye again to go on editing.') : textHint();
}
function renderRaw() {
  scoreEl.contentEditable = 'false'; scoreEl.classList.add('rawmode');
  rawBase = rawTextNow();
  rawTa = h('textarea', { class: 'rawta', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': tx('Text with timings') });
  rawTa.value = rawBase;
  // Grow with the text. Collapsing to measure would shrink the page and pull the scroll position up, so put it back.
  const fit = () => {
    if (!rawTa) return;   // the look was switched before the next frame
    const sc = [main, document.scrollingElement].map(el => [el, el.scrollTop]);
    rawTa.style.height = 'auto'; rawTa.style.height = rawTa.scrollHeight + 4 + 'px';
    for (const [el, y] of sc) if (el.scrollTop !== y) el.scrollTop = y;
    // Typing at the end: keep the last line (the caret) in view above the bottom edge.
    if (document.activeElement === rawTa && !/\S/.test(rawTa.value.slice(rawTa.selectionEnd))) {
      const over = rawTa.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom + 24;
      if (over > 0) main.scrollTop += over;
    }
  };
  hashInBox(rawTa); rawTa.addEventListener('input', fit);
  // Shift+Enter: soft break on two lines, as in the normal editor ("words |" then the rest on the next line).
  const rawBreak = () => { const v = rawTa.value, i = rawTa.selectionStart, ls = v.lastIndexOf('\n', i - 1) + 1; if (!/\S/.test(v.slice(ls, i))) return false;
    rawTa.setRangeText((/\s$/.test(v.slice(0, i)) ? '|' : ' |') + '\n', i, rawTa.selectionEnd, 'end'); rawTa.dispatchEvent(new Event('input')); return true; };
  rawTa.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.shiftKey || e.isComposing) return; e.preventDefault(); rawBreak(); });
  // "|" typed at the end of a line also starts the continuation line.
  rawTa.addEventListener('beforeinput', e => { if (e.inputType !== 'insertText' || e.data !== '|' || rawTa.selectionStart !== rawTa.selectionEnd) return;
    const v = rawTa.value, i = rawTa.selectionStart, le = v.indexOf('\n', i); if (/\S/.test(v.slice(i, le < 0 ? v.length : le))) return;
    if (rawBreak()) e.preventDefault(); });
  scoreEl.append(h('p', { class: 'muted small rawhint' }, tx('Times in front of a line are its timings. “T+B=0:12” is a time for some parts only, “@3” links the line to point 3, “|” splits a line. A “=” row under a repeated section is one of its copied lines. The time before “(end)” on the last row is when the last words end.') + ' ' + (T_HEAD_USED() ? tx('“## Timings” lists every time of the song with its point and line. Change, add or remove rows there.') : '')), rawTa);
  requestAnimationFrame(fit);
}
function commitLyricEdits() {
  if (rawTa?.isConnected) return commitRaw();
  if (!lyrDirty || !scoreEl.isContentEditable || piece?.score?.kind !== 'lyrics') return false;
  lyrDirty = false; hashEnds();
  const lines = readEditedLines(), r = parseLyricLines(lines.map(l => l.raw));
  const oldModel = model, oldScore = piece.score, oldToNew = new Map();
  const newModel = lyricModel({ text: r.text, breaks: r.breaks });
  // r.parts are the typed lines' segments in text order: no repeated copies, no lines of sections without words.
  const typedSegs = newModel.segs.filter(x => !x.empty && x.line < newModel.realCount).sort((a, b) => a.line - b.line || a.ch - b.ch);
  // A line of marks only ("[m.17]") keeps its time while it stays a line of marks (first:
  // Enter at its end can copy its time span into the new line of words below).
  lines.forEach((L, i) => { const ns = newModel.lineSegs[i]?.[0], mk = L.marks[0]; if (ns?.mark && mk && oldModel.segs[mk.old]?.mark && !oldToNew.has(mk.old)) oldToNew.set(mk.old, ns.index); });
  r.parts.forEach(([li, k], n) => {
    const L = lines[li]; let off = 0; const pieces = L.raw.split('|'); for (let q = 0; q < k; q++) off += pieces[q].length + 1;
    let mk = null; for (const m of L.marks) if (m.pos <= off) mk = m; if (!mk && k === 0) mk = L.marks[0];
    if (mk && !oldToNew.has(mk.old) && typedSegs[n]) oldToNew.set(mk.old, typedSegs[n].index);
  });
  // A line of words that became a line of marks ("[#5" to "[#56]") keeps its time too.
  lines.forEach((L, i) => { const ns = newModel.lineSegs[i]?.[0], mk = L.marks[0]; if (ns?.mark && mk && !oldToNew.has(mk.old) && ![...oldToNew.values()].includes(ns.index)) oldToNew.set(mk.old, ns.index); });
  // A section with no words keeps its time; once words are typed into it, the time goes to its first line.
  const taken = new Set(oldToNew.values());
  lines.forEach((L, i) => {
    if (L.emark == null || oldToNew.has(L.emark)) return;
    let k = i; while (k >= 0 && !newModel.labels[k]) k--; if (k < 0) return;
    let sg = newModel.lineSegs[k]?.[0];
    if (!sg) { const nx = newModel.segs.find(x => x.line > k && x.line < newModel.realCount); if (nx && !newModel.labels.slice(k + 1, nx.line).some(Boolean)) sg = nx; }
    if (sg && !taken.has(sg.index)) { oldToNew.set(L.emark, sg.index); taken.add(sg.index); }
  });
  const lm = lineMap(oldModel.lines.slice(0, oldModel.realCount), r.text.split('\n'));
  const mv = list => list.map(a => {
    if (a.line === END_LINE) return { ...a };
    if (a.line >= oldModel.realCount) { const m = moveVirt(a, oldModel, newModel, lm); return m && { t: m.t, line: m.line, ch: m.ch, parts: a.parts, id: a.id }; }
    const n = oldToNew.get(segOf(a, oldModel)); return n != null ? { t: a.t, line: newModel.segs[n].line, ch: newModel.segs[n].ch, parts: a.parts, id: a.id, auto: a.auto } : null;
  }).filter(Boolean).map(a => { if (!a.parts) delete a.parts; if (!a.auto) delete a.auto; return a; });
  const moved = mv(ownOnly(piece.anchors));
  for (const st of storedSets()) if (st.lyrics) st.lyrics = mv(st.lyrics);   // other tracks' timings follow the lines too
  const typed = new Set(r.anchors.map(a => a.line + ':' + a.ch));
  pushUndo();
  const vLinks = (piece.score.links || []).filter(l => l.line >= oldModel.realCount).map(l => moveVirt(l, oldModel, newModel, lm)).filter(Boolean);
  // Sections without words and lines of marks show no "@N" in the text: their score point links move with them
  // (to the first new line once words are typed into the section).
  const rk = new Set(r.links.map(l => l.line + ':' + l.ch));
  const eLinks = (piece.score.links || []).filter(l => l.line < oldModel.realCount && oldModel.segs[segOf(l, oldModel)]?.empty).map(l => {
    const n = oldToNew.get(segOf(l, oldModel)), sg = n != null ? newModel.segs[n] : null;
    return sg && !rk.has(sg.line + ':' + sg.ch) ? { point: l.point, line: sg.line, ch: sg.ch } : null;
  }).filter(Boolean);
  piece.score = { ...piece.score, text: r.text, breaks: r.breaks, links: [...r.links, ...eLinks, ...vLinks] };
  piece.anchors = [...moved.filter(a => !typed.has(a.line + ':' + a.ch)), ...r.anchors].sort((a, b) => a.t - b.t);
  vCache = null;
  if (isLinked(piece)) deriveLinked(r.anchors.length ? 'lyrics' : 'sheet');
  linkTypedBars(oldScore, oldModel, lm);
  if (audio.paused) lastUserScroll = Date.now();   // paused: the text stays where it is (to-do 76)
  savePiece(); renderLyrics(); dropLateVerseTimings(); autoFirstTime(true); curIdx = -2; tick(); renderComp();
  return true;
}
const isPages = () => !!piece?.score && piece.score.kind !== 'lyrics';
const points = () => (isPages() && piece.score.points) || [];
let selPoint = null, pointsUndo = [], pointsRedo = [];
// Point editing (Edit › score toolbar › Point, like Margins and Systems): only while it is on do taps on the
// page add points and numbers drag; outside it taps never place points. Video-only pieces' Points mode is always on.
let ptEdit = false;
const ptOn = () => isPages() && !staffOn() && (mode === 'points' || (mode === 'sync' && ptEdit));
function updatePointsHint() {
  const n = points().length;
  if (ptOn()) $('#hint').textContent = n
    ? tx('Tap the page to add a point. It is numbered after the closest point to its left. Tap a number to select it, drag it to move it.')
    : tx('Tap the page to add points');
  updatePointCtx();
}
// The selected point's bar number, counted across the whole score (every page, top to bottom, in order), not
// just within its own system. Uses each system's detected bars (sy.bars); null when some system before it, or
// its own, has none detected, since the running count would then be wrong.
function pointBar(sc, q) {
  const pages = Object.keys(sc?.systems || {}).map(Number).sort((a, b) => a - b);
  let ok = true, cur = null;
  outer: for (const n of pages) {
    for (const sy of pageSystems(sc, n).slice().sort((a, b) => sysTop(a) - sysTop(b))) {
      if (n === q.page && sy === systemAt(sc, n, q.pt[1])) { cur = sy; break outer; }
      if (!sy.bars) ok = false;
    }
  }
  if (!ok || !cur?.bars || cur.bars.length < 2) return null;
  const x = q.pt[0], bars = cur.bars, nums = barNums(sc).get(cur);
  for (let i = 0; i < bars.length - 1; i++) if (x <= bars[i + 1]) return nums[i];
  return nums.at(-1);
}
// The score toolbar (Dan, Dec 22): Page, Point, Bar and Systems show where you are; a tap on one turns its editing on
// and shows its tools in a second bar, with Undo and Redo at the right. A second tap turns it off again.
// Page is the page in view (what its tools work on), Point the selected point and Bar the bar it is in.
// Point = adding and moving points; the other three work on the systems drawn on the pages.
let staffTab = 'systems';   // which of page / bar / systems is open while the systems are shown
const ctxOn = () => isPages() && (mode === 'points' || mode === 'sync');
// Icon + short label of a toolbar button; `name` is the full name for screen readers.
function setTool(b, label, icon, name) {
  const l = b.querySelector('.tl'), u = b.querySelector('use');
  if (l.textContent !== label) l.textContent = label;
  if (icon && u.getAttribute('href') !== '#i-' + icon) u.setAttribute('href', '#i-' + icon);
  if (name) b.setAttribute('aria-label', name);
}
const pageNums = () => [...scoreEl.querySelectorAll('.page')].map(pg => +pg.dataset.p);
const narrow = matchMedia('(max-width: 420px)');
const activeTab = () => !ctxOn() ? null : staffOn() ? staffTab : ptOn() ? 'point' : null;
function updatePointCtx() {
  const on = ctxOn(), tab = activeTab();
  $('#tabRow').hidden = !on; $('#ptCtxRow').hidden = !tab;
  if (!on) return;
  const pts = points(), q = selPoint != null ? pts[selPoint] : null, bar = q && pointBar(piece.score, q);
  const page = pageInView()?.n ?? q?.page ?? 0, locked = pageLocked(page);
  // Only the open tab is spelled out ("Point 2"); the others show their icon and number. With no point or bar
  // picked they read Points and Bars (Dan).
  const nums = pageNums(), many = nums.length > 1;
  for (const [k, key, n, icon] of [['page', 'Page {n}', page + 1, locked ? 'lock' : 'page'], ['point', 'Point {n}', q ? selPoint + 1 : null], ['bar', 'Bar {n}', bar ?? null]]) {
    const none = n == null, name = none ? (k === 'bar' ? tx('Bars') : tx('Points')) : tx(key, { n });
    setTool($(`#tabRow [data-tab="${k}"]`), tab === k && k === 'page' && many ? (narrow.matches ? ((name + nums.length).length > 7 ? n : name) + '/' + nums.length : tx('Page {n} of {m}', { n, m: nums.length })) : tab === k || none ? name : String(n), icon, k === 'page' && locked ? name + ' 🔒' : name);
  }
  for (const b of $('#tabRow').querySelectorAll('.tab')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  for (const b of $('#ctxScroll').children) b.hidden = !tab || !b.dataset.for.split(' ').includes(tab);
  $('#ptCtxRow').dataset.tab = tab || ''; $('#ptCtxRow').classList.toggle('many', many);
  const open = nums.filter(n => !pageLocked(n)).length;
  if (!many) $('#ctxPagesBtn').hidden = true;
  setTool($('#ctxPagesBtn'), (open ? tx('{n} unlocked', { n: open }) : tx('All locked')) + ' ▾', null, txn('{n} of {m} pages unlocked. Show the list of pages.', open, { m: nums.length }));
  setTool($('#ctxLockBtn'), (locked ? tx('Unlock') : tx('Lock')) + (many ? ' ▾' : ''), locked ? 'unlock' : 'lock', locked ? tx('Unlock') : tx('Lock'));
  $('#ctxLockBtn').title = locked ? tx('Locked: Detect leaves this page alone') : tx('Lock this page so Detect leaves it alone');
  $('#stHandlesBtn').setAttribute('aria-pressed', String(stHandles()));
  $('#ptDelBtn').disabled = !q;
  $('#ptDelBtn').setAttribute('aria-label', q ? tx('Remove point {n}', { n: selPoint + 1 }) : tx('Remove point'));
  $('#barOffBtn').setAttribute('aria-pressed', String(!!barSel));
  if (barArm && (tab !== 'bar' || (barArm.pages.length === 1 && barArm.pages[0] !== page))) disarmBars();
  $('#ptUndoBtn').disabled = !pointsUndo.length; $('#ptRedoBtn').disabled = !pointsRedo.length;
  if (!barArm) setTool($('#barDetectBtn'), tx('Detect') + (many ? ' ▾' : ''), 'wand', tx('Detect bar numbers'));
  syncDetectBtn();
}
function setTab(which) {
  if (which !== 'bar') barSel = null;
  if (which === 'point') setPtEdit(true);
  else if (which) { staffTab = which; staffEdit = true; ptEdit = false; renderStaves(); }
  else { staffEdit = false; setPtEdit(false); }
  $('#ctxScroll').scrollLeft = 0;
}
// Where a new point goes in the numbering (Dan, Dec 22): right after the closest point to its left in the same
// system, whatever point is selected. First in its system: after the last point of the row above, or of the page
// before; with nothing before it, it becomes point 1. Where points of a repeat share a spot, the selected one
// counts, else the last. Without a detected system, points within 5% of the page height count as one row.
function pointSlot(list, page, pt) {
  const sc = piece.score, all = list.map((q, i) => ({ i, page: q.page, x: q.pt[0], y: q.pt[1] }));
  const sameRow = (n, y1, y2) => { const a = systemAt(sc, n, y1), b = systemAt(sc, n, y2); return a || b ? a === b : Math.abs(y1 - y2) <= 0.05; };
  const after = row => {
    const x = Math.max(...row.map(q => q.x)), near = row.filter(q => x - q.x <= 0.01);
    return (near.find(q => q.i === selPoint) || near.at(-1)).i + 1;
  };
  const here = all.filter(q => q.page === page), row = here.filter(q => sameRow(page, q.y, pt[1])), left = row.filter(q => q.x <= pt[0]);
  if (left.length) return after(left);
  let above = here.filter(q => !row.includes(q) && q.y < pt[1]);
  if (!above.length) { const before = all.filter(q => q.page < page), n = Math.max(...before.map(q => q.page)); above = before.filter(q => q.page === n); }
  if (!above.length) return 0;
  const low = above.reduce((a, b) => b.y > a.y ? b : a);
  return after(above.filter(q => sameRow(low.page, q.y, low.y)));
}
function editPoints(fn) {
  const lv = viewsOf(piece).lv;
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, links: lv?.score.links, an: piece.anchors, aa: piece.alt?.anchors, loose: piece.loose })); if (pointsUndo.length > 100) pointsUndo.shift();
  if (!piece.score.points) piece.score.points = [];
  const ids0 = piece.score.points.map(q => q.id);
  fn(piece.score.points); renumberLinks(ids0); deriveLinked(); savePiece(); renderDots(); updatePointsHint(); setMode(mode, true);
}
// Text links name points by number ("@3"), so after points are added or removed in the PDF they are renumbered:
// a line linked to point 3 stays on that point. A line whose point was removed goes back to "in order", so the
// lines after it move up. Timings of removed points are kept as loose timestamps.
function renumberLinks(ids0) {
  const { lv, sv } = viewsOf(piece); if (!sv) return;
  const now = new Map((sv.score.points || []).map((q, i) => [q.id, i])), gone = new Set(ids0.filter(id => !now.has(id)));
  if (lv?.score.links) lv.score.links = lv.score.links.flatMap(l => {
    if (!(l.point >= 1)) return [l];
    const id = ids0[l.point - 1], i = id == null ? -1 : now.get(id) ?? -1;
    return i < 0 ? [] : [{ ...l, point: i + 1 }];
  });
  if (gone.size) {
    const an = viewAnchors(piece, sv), kept = new Set(lv ? ownOnly(viewAnchors(piece, lv)).map(a => a.id).filter(Boolean) : []);
    piece.loose = [...(piece.loose || []).map(a => gone.has(a.pid) ? { t: a.t } : a), ...an.filter(a => gone.has(a.pid) && !a.via && !kept.has(a.id)).map(a => ({ t: a.t }))].sort((a, b) => a.t - b.t);
    setViewAnchors(piece, sv, an.filter(a => !gone.has(a.pid)));
  }
  vCache = null; compIdx = -2;
}
// Margins mode: whole pages, the cut-off parts shaded, a handle on each margin. Page 1 sets the default.
function renderMargins() {
  scoreEl.querySelectorAll('.mg').forEach(e => e.remove());
  const sc = piece?.score; if (!isSheet(sc)) return;
  scoreEl.querySelectorAll('.pclip').forEach(clip => { const pg = clip.querySelector('.page'); if (pg) setClip(clip, cropOf(sc, +pg.dataset.p)); });
  if (scoreEl.classList.contains('pages')) {
    const comp = scoreEl === compEl, ft = fitOf(sc);
    if (applyFit(scoreEl, comp ? compMain : main, mode === 'margins' ? 1 : ft.f, ft.l, comp ? compZoom : zoom)) {
      if (comp) { if (compPdf) drawCompPdf(++compToken); } else if (pdfDoc) drawPdfPages(++renderToken);
    }
  }
  if (mode !== 'margins') return;
  scoreEl.querySelectorAll('.page').forEach(pg => {
    const n = +pg.dataset.p, c = cropOf(sc, n), own = n > 0 && !!cleanCrop(sc.pageCrop?.[n]);
    const names = { l: tx('Left margin'), r: tx('Right margin'), t: tx('Top margin'), b: tx('Bottom margin') };
    const sides = ['l', 'r', 't', 'b'];
    sides.forEach(sd => pg.append(h('div', { class: 'mg mshade ' + sd, style: shadeCss(sd, c) })));
    sides.forEach(sd => pg.append(h('button', { type: 'button', class: 'mg mhandle', 'data-side': sd, 'aria-label': names[sd], style: handleCss(sd, c) })));
    if (n === 0) pg.append(h('span', { class: 'mg mtag' }, tx('All pages')));
    else if (own) pg.append(h('button', { type: 'button', class: 'mg mtag', onclick: () => setPageCrop(n, null) }, tx('Own margins · Use page 1’s')));
  });
}
// The shaded part outside a margin. Top and bottom shades sit between the left and right ones.
const shadeCss = (sd, c) => sd === 'l' ? `width:${c.l * 100}%` : sd === 'r' ? `width:${(1 - c.r) * 100}%`
  : `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;height:${(sd === 't' ? c.t : 1 - c.b) * 100}%`;
const handleCss = (sd, c) => sd === 'l' || sd === 'r' ? `left:${c[sd] * 100}%` : `top:${c[sd] * 100}%`;
function setPageCrop(n, c) {
  const sc = piece.score; c = cleanCrop(c);
  if (n === 0) { if (hasCrop(c)) sc.crop = c; else delete sc.crop; }
  else { sc.pageCrop = sc.pageCrop || {}; if (c) sc.pageCrop[n] = c; else delete sc.pageCrop[n]; if (!Object.keys(sc.pageCrop).length) delete sc.pageCrop; }
  savePiece(); renderMargins();
}
let mgDrag = null;
scoreEl.addEventListener('pointerdown', e => {
  const hd = e.target.closest('.mhandle'); if (mode !== 'margins' || !hd || e.button > 0) return;
  const pg = hd.closest('.page'), n = +pg.dataset.p;
  mgDrag = { hd, pg, n, side: hd.dataset.side, c: { ...cropOf(piece.score, n) }, id: e.pointerId };
  hd.classList.add('dragging'); e.preventDefault();
  try { hd.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', e => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  e.preventDefault();
  const r = d.pg.getBoundingClientRect(), fr = v => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  const x = fr((e.clientX - r.left) / r.width), y = fr((e.clientY - r.top) / r.height), sd = d.side;
  if (sd === 'l') d.c.l = Math.min(x, d.c.r - 0.1); else if (sd === 'r') d.c.r = Math.max(x, d.c.l + 0.1);
  else if (sd === 't') d.c.t = Math.min(y, d.c.b - 0.1); else d.c.b = Math.max(y, d.c.t + 0.1);
  d.moved = true;
  d.hd.style.cssText = handleCss(sd, d.c);
  // Left / right also move the ends of the top and bottom shades and handles.
  for (const s of ['l', 'r', 't', 'b']) { const sh = d.pg.querySelector('.mshade.' + s); if (sh) sh.style.cssText = shadeCss(s, d.c); }
});
const mgDrop = e => {
  const d = mgDrag; if (!d || e.pointerId !== d.id) return;
  mgDrag = null; d.hd.classList.remove('dragging'); ptDragEnd = Date.now();
  if (d.moved) setPageCrop(d.n, d.c);
};
scoreEl.addEventListener('pointerup', mgDrop); scoreEl.addEventListener('pointercancel', mgDrop);
$('#mgDoneBtn').onclick = () => setMode(videoOnly() ? 'points' : 'sync');
$('#mgAllBtn').onclick = () => { const sc = piece.score; if (!sc.pageCrop) return toast(tx('All pages already use page 1’s margins.')); delete sc.pageCrop; savePiece(); renderMargins(); toast(tx('Every page now uses page 1’s margins.')); };
// Voice staves (to-do 26): the staff layout belongs to the score's pages, not to points.
// sc.systems = { page: [ { staves: [{ c, p, y, h }] } ] }: the systems of each page, top to bottom, each with its
// staves top to bottom. y = top of a staff's band and h = its height, fractions of the page height.
// A system's bars, when Detect found them: sy.bars = [start, end of bar 1, end of bar 2, …], page x fractions left to
// right at the middle of the system's height (on a tilted scan the lines lean, see barMarks); bar i runs from
// bars[i] to bars[i + 1]. sy.nc = [i, …]: bars that don't count (a pickup, or the rest of a bar split over two lines).
// p = voice letters ('S', 'TB', 'SATB'; '' = piano / no voice). A point (or follow mode) uses the system it sits on.
// Staff kinds: c = 'tr' treble, 'ba' bass, 'pf' piano (a grand staff: one band over both its staves).
// Older pieces kept a copy of the layout on each point (q.staves, y relative to the point); migrateStaves() moves
// those onto the pages, and staffBand() still reads them when a page has no layout.
const STAFF_KINDS = ['tr', 'ba', 'pf'];
const kindName = c => c === 'ba' ? tx('Bass clef') : c === 'pf' ? tx('Piano') : tx('Treble clef');
const staffKind = s => s.c || (s.p === '' ? 'pf' : s.p === 'B' || s.p === 'TB' ? 'ba' : 'tr');
// dv = divisi of the staff ('1' / '2'): its voices are S1, A1… (absent: the whole part).
const staffVoices = s => s.dv && s.p ? s.p.split('').map(c => c + s.dv).join('+') : tx(partsLabel(s.p));
// On the page a staff says who sings it, without its clef (Dan); one nobody sings keeps its kind (Piano).
const staffShort = s => s.p ? staffVoices(s) : kindName(staffKind(s));
const staffLabel = s => s.p ? kindName(staffKind(s)) + ' · ' + staffVoices(s) : kindName(staffKind(s));
const r3 = v => Math.round(v * 1000) / 1000;
const sysTop = sy => Math.min(...sy.staves.map(s => s.y));
const sysBot = sy => Math.max(...sy.staves.map(s => s.y + s.h));
const pageSystems = (sc, n) => sc?.systems?.[n] || [];
// The number of every bar of each system, counted across the whole piece in reading order. A bar that doesn't count
// (sy.nc) has the number of the bar before it: a pickup at the start is 0, the second half of a split bar 8 is 8 too.
function barNums(sc) {
  const out = new Map(); let bar = 0;
  for (const n of Object.keys(sc.systems || {}).map(Number).sort((a, b) => a - b)) for (const sy of sc.systems[n]) out.set(sy, (sy.bars || []).slice(1).map((_, i) => sy.nc?.includes(i) ? bar : ++bar));
  return out;
}
// Bars found again: the ones that didn't count still don't, matched by where they are in the system.
function keepUncounted(sy, bars, nc) {
  delete sy.nc; if (!nc?.length || !(sy.bars?.length > 1) || !bars) return;
  const mid = (b, i) => (b[i] + b[i + 1]) / 2, within = (x, b, i) => x > b[i] && x < b[i + 1];
  const now = sy.bars.slice(1).map((_, i) => i).filter(i => nc.some(o => within(mid(bars, o), sy.bars, i) && within(mid(sy.bars, i), bars, o)));
  if (now.length) sy.nc = now;
}
// The system a spot on a page belongs to: the one it is in, else the nearest within 12% of the page height.
function systemAt(sc, n, y) {
  let best = null, bd = 0.12;
  for (const sy of pageSystems(sc, n)) { const t = sysTop(sy), b = sysBot(sy), d = y < t ? t - y : y > b ? y - b : 0; if (d <= bd) { best = sy; bd = d; } }
  return best;
}
// To-do 66: a tap anywhere on a page in practice goes to the nearest point of the system tapped (the staves and
// the space around them), else to the nearest point on the page. Only the singer's own dots count.
function nearDot(pg, e, sc) {
  const dots = [...pg.querySelectorAll('.dot:not(.other)')]; if (!dots.length) return null;
  const r = pg.getBoundingClientRect(); if (!r.width || !r.height) return null;
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, n = +pg.dataset.p;
  const at = d => [parseFloat(d.style.left) / 100, parseFloat(d.style.top) / 100];
  const sy = systemAt(sc, n, y), pool = sy ? dots.filter(d => systemAt(sc, n, at(d)[1]) === sy) : [];
  let best = null, bd = Infinity;
  if (pool.length) for (const d of pool) { const [dx, dy] = at(d), v = Math.abs(dx - x) * r.width + Math.abs(dy - y) * r.height * 0.1; if (v < bd) { bd = v; best = d; } }
  else for (const d of dots) { const [dx, dy] = at(d), v = Math.hypot((dx - x) * r.width, (dy - y) * r.height * 2); if (v < bd) { bd = v; best = d; } }
  return best;
}
// Move per-point layouts (older pieces) onto their pages; points on the same system share one.
function migrateStaves(p) {
  let ch = false;
  for (const sc of [p?.score, p?.alt?.score]) {
    if (!sc || sc.kind === 'lyrics' || !sc.points?.some(q => q.staves)) continue;
    for (const q of sc.points) {
      if (!q.staves) continue;
      const st = q.staves.filter(s => s && typeof s.y === 'number' && typeof s.h === 'number').map(s => ({ c: staffKind(s), p: s.p || '', y: r3(q.pt[1] + s.y), h: r3(s.h) }));
      if (st.length) {
        const t = Math.min(...st.map(s => s.y)), b = Math.max(...st.map(s => s.y + s.h));
        const list = pageSystems(sc, q.page);
        const same = list.some(sy => Math.min(b, sysBot(sy)) - Math.max(t, sysTop(sy)) > (b - t) * 0.5);
        if (!same) { sc.systems = sc.systems || {}; sc.systems[q.page] = [...list, { staves: st }].sort((x, y) => sysTop(x) - sysTop(y)); }
      }
      delete q.staves; ch = true;
    }
  }
  return ch;
}
// Where a singer's staff is at a point (or any { page, pt }): { page, top, bottom } or null.
// The singer's divisi ('1' / '2' / ''): from the track's part code (S1…), else Settings › My voice part.
function practiceDiv(part) {
  const codes = piece ? trackParts(piece.tracks.find(x => x.id === activeTrack)) : [];
  const c = codes.find(x => x[0] === part && /\d/.test(x)); return c ? c.slice(1) : ls.get('myPart', '') === part ? String(ls.get('myDiv', '') || '') : '';
}
function staffBand(q, part, sc = piece?.score, div = '') {
  if (!q?.pt || q.page == null || !part) return null;
  const sy = systemAt(sc, q.page, q.pt[1]);
  // Of the staves for the part, the one for the singer's divisi, else one for the whole part, else the first.
  // Staves whose own voices hold the part first: one that took a voice only for its words (s.px) comes after.
  const pick = l => { const o = l.filter(x => overlaps(ownP(x), part)), m = o.length ? o : l.filter(x => x.p && overlaps(x.p, part)); return m.find(x => div && x.dv === div) || m.find(x => !x.dv) || m[0]; };
  if (sy) { const s = pick(sy.staves); return s ? { page: q.page, top: r3(s.y), bottom: r3(s.y + s.h), lines: staffLines(s, q.pt[0]) } : null; }
  const s = q.staves?.find(x => x.p && overlaps(x.p, part)); if (!s) return null;
  const s2 = { ...s, y: q.pt[1] + s.y };
  return { page: q.page, top: r3(s2.y), bottom: r3(s2.y + s.h), lines: staffLines(s2, q.pt[0]) };
}
// Where a staff's five lines are (page fractions [top, bottom]): stored by Detect (s.l), else a guess: detected bands
// leave about 3.5 staff spaces above and below the 4 spaces between the lines.
// Stored lines count only while their middle is inside the band (as edited by hand); otherwise the band's middle is
// used. On a tilted scan (s.sk = [page x where the stored lines are, rise per page width]) the lines at x are shifted.
const linesOk = s => Array.isArray(s.l) && s.l[1] > 0 && s.l[0] + s.l[1] / 2 >= 0 && s.l[0] + s.l[1] / 2 <= s.h;
function staffLines(s, x) {
  const l = linesOk(s) ? [s.y + s.l[0], s.y + s.l[0] + s.l[1]] : [s.y + s.h * 0.32, s.y + s.h * 0.68];
  const d = x != null && Array.isArray(s.sk) ? (x - s.sk[0]) * s.sk[1] : 0;
  return [l[0] + d, l[1] + d];
}
// After a staff is added, moved or resized by hand: look for its five lines on the page (the same reading as
// Detect) inside the band, so previews and the practice dot sit on the lines of every staff alike. A piano band
// takes both of its staves. Bands with no lines found keep valid stored lines, else use their middle.
const fillTried = new Set();
async function fillLines(n) {
  const list = piece?.score?.systems?.[n]; if (!list?.length || !isPages()) return;
  fillTried.add(piece.id + ':' + n);
  let r = null;
  try { r = await systemsOf(n, detectTry.get(piece.id + ':' + n) || 0); } catch { return; }
  if (!r?.systems.length || piece.score.systems?.[n] !== list) return;
  const found = r.systems.flat().map(st => ({ t: st.t / r.H, b: st.b / r.H }));
  let ch = false;
  for (const sy of list) for (const s of sy.staves) {
    const inn = found.filter(f => (f.t + f.b) / 2 >= s.y && (f.t + f.b) / 2 <= s.y + s.h); if (!inn.length) continue;
    const sk = r.sk || undefined;
    if (JSON.stringify(s.sk) !== JSON.stringify(sk)) { if (sk) s.sk = sk; else delete s.sk; ch = true; }
    const mid = s.y + s.h / 2, near = inn.slice().sort((a, b) => Math.abs((a.t + a.b) / 2 - mid) - Math.abs((b.t + b.b) / 2 - mid))[0];
    const [A, B] = staffKind(s) === 'pf' && inn.length > 1 ? [inn[0], inn[inn.length - 1]] : [near, near];
    const l = [r3(A.t - s.y), r3(B.b - A.t)];
    if (!Array.isArray(s.l) || s.l[0] !== l[0] || s.l[1] !== l[1]) { s.l = l; ch = true; }
  }
  if (ch) { savePiece(); if (!ptDrag) renderDots(); }
}
// The current point stays a dot, but it stands for a vertical line across its system: in practice it sits on a staff
// rather than at the tapped spot (often between the staves): the middle of the singer's own staff lines, else of the
// staff nearest the tapped spot. Edit, or no staves set: the tapped spot.
function placeMarker(el, cur, sc, band) {
  el.style.left = cur.pt[0] * 100 + '%'; el.style.top = markerY(cur, sc, band) * 100 + '%';
}
function markerY(cur, sc, band) {
  let y = cur.pt[1];
  if (mode === 'practice') {
    const b = band || singerStaff(cur, sc);
    if (b?.lines) y = (b.lines[0] + b.lines[1]) / 2;
    else if (cur.pt) {
      const sy = systemAt(sc, cur.page, y);
      if (sy?.staves.length) y = sy.staves.map(s => staffLines(s, cur.pt[0])).map(l => [(l[0] + l[1]) / 2, Math.max(0, l[0] - y, y - l[1])]).sort((p, q) => p[1] - q[1])[0][0];
    }
  }
  return y;
}
// Edit points: the selected point also shows where practice will put it on the other staves of its system (the
// middle of each staff's lines at the same x), so a point tapped between staves can be checked for every voice.
// All staves of that system get a light highlight, so it is clear which system the point belongs to.
function showPtGhosts(pg, i, page, pt) {
  scoreEl.querySelectorAll(`.ptghost:not(.pall), .ptsys, .ptly, .pall[data-q="${i}"]`).forEach(g => g.remove());
  if (!pg || !pt) return;
  const sy = systemAt(piece.score, page, pt[1]); if (!sy) return;
  const c = cropOf(piece.score, page);
  for (const s of sy.staves) pg.append(h('div', { class: 'ptsys', 'data-q': i, 'data-p': s.p || 'acc', 'aria-hidden': 'true', style: `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;top:${s.y * 100}%;height:${s.h * 100}%` }));
  if (!ls.get('ptPreview', true)) return;
  if (ptOn()) showPtLyrics(pg, i, sy, c);
  ghostsFor(pg, i, page, pt, sy, '');
}
// Its lines of text too, boxed and labelled with who sings them like in Edit › Systems, but only to look at. The
// labels go to the right of the words when there is room: points at the start of a system would cover them on the left.
function showPtLyrics(pg, i, sy, c) {
  for (const { l, k } of lyAll(sy)) {
    const [x0, x1] = lySpan(l, c), secs = lySecs(sy, k, l, c), w = Math.max(0.001, x1 - x0), at = x => ((x - x0) / w * 100).toFixed(2) + '%';
    pg.append(h('div', { class: 'ptly' + (k === '' ? ' all' : '') + (secs.some(x => !x.ps) ? ' noparts' : ''), 'data-q': i, 'aria-hidden': 'true', style: `left:${x0 * 100}%;right:${(1 - x1) * 100}%;top:${l.y * 100}%;height:${l.h * 100}%` + lySkew(l, pg, x0, x1) },
      ...secs.map(x => h('span', { class: 'lyps' + (x.auto ? ' auto' : '') + (x.ps ? '' : ' none') + (x.ps && x.ps !== 'SATB' ? ' p' + x.ps : ''), style: secs.length === 1 && x1 < c.r - 0.06 ? 'left:calc(100% + 3px)' : x.i || x0 < c.l + 0.06 ? `left:calc(${at(x.a)} + 3px)` : 'right:calc(100% + 3px)' }, lyPN(x.ps) + (l.v?.length && !x.i ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : ''))),
      ...secs.slice(1).map(x => h('span', { class: 'lydiv', style: `left:${at(x.a)}` }))));
  }
}
// The preview markers of one point: the middle of each sung staff's lines at its x, and the triangle on each line of text.
function ghostsFor(pg, i, page, pt, sy, cls) {
  const sung = sy.staves.filter(s => s.p), list = sung.length ? sung : sy.staves;
  // Staves set before the lines were stored (or edited since): look them up once per page.
  if (!ptDrag && sy.staves.some(s => !linesOk(s) || !s.sk) && !fillTried.has(piece.id + ':' + page)) fillLines(page);
  for (const s of list) {
    const l = staffLines(s, pt[0]), y = (l[0] + l[1]) / 2;
    pg.append(h('span', { class: 'ptghost' + cls, 'data-q': i, 'data-p': s.p || 'acc', 'data-v': s.p && !cls ? staffVoices(s) : '', title: tx('Where point {n} sits on each staff in practice', { n: i + 1 }), style: `left:${pt[0] * 100}%;top:${y * 100}%` }));
  }
  const c = cropOf(piece.score, page);
  for (const { l } of lyAll(sy)) {
    const [a, b] = lyReach(l, c); if (pt[0] < a - 0.02 || pt[0] > b + 0.01) continue;
    const wd = wordAt(l.w, pt[0]);
    pg.append(h('span', { class: 'ptghost lytri' + cls, 'data-q': i, 'aria-hidden': 'true', style: `left:${(wd ? wd[0] : pt[0]) * 100}%;top:${(l.y + l.h / 2 + lyRise(l, wd ? wd[0] : pt[0])) * 100}%` }));
  }
}
// Edit points, "All points" on (remembered on this device): every point shows its preview, fainter than the selected one's.
const ptPrevAll = () => ls.get('ptPrevAll', false);
function showAllGhosts(pts) {
  scoreEl.querySelectorAll('.pall').forEach(g => g.remove());
  if (!ptOn() || !ptPrevAll()) return;
  pts.forEach((q, i) => {
    if (i === selPoint && ls.get('ptPreview', true)) return;
    const pg = scoreEl.querySelector(`.page[data-p="${q.page}"]`); if (!pg || !q.pt) return;
    const sy = systemAt(piece.score, q.page, q.pt[1]); if (sy) ghostsFor(pg, i, q.page, q.pt, sy, ' pall');
  });
}
// Experiment (Settings › Advanced, off by default): in practice, follow scrolls so the singer's own staff at the
// current point is in view and gets a thin highlight. Spots with no staves, or no staff for the part, follow as before.
const staffFollowOn = () => ls.get('staffFollow', false) && mode === 'practice';
function curStaff(cur, sc) { return staffFollowOn() ? singerStaff(cur, sc) : null; }
function singerStaff(cur, sc) {
  if (!cur?.pt || cur.page == null || !sc || sc.kind === 'lyrics') return null;
  const pts = sc.points || [];
  const q = (cur.pid && pts.find(x => x.id === cur.pid)) || pts.find(x => x.page === cur.page && Math.abs(x.pt[0] - cur.pt[0]) < 0.005 && Math.abs(x.pt[1] - cur.pt[1]) < 0.005) || cur;
  const part = practicePart(); return staffBand(q, part, sc, practiceDiv(part));
}
// The verse's line of words: its band, and a small triangle pointing at the current point's spot on it.
function showLyHl(el, pg, band, x) {
  showStaffHl(el, pg, band);
  if (band) { const v = lyTilt(band, pg, band.l ?? 0, band.r ?? 1); el.style.transform = v?.t || ''; el.style.transformOrigin = v?.o || ''; el.style.left = band.l != null ? band.l * 100 + '%' : ''; el.style.right = band.r != null ? (1 - band.r) * 100 + '%' : ''; }
  if (band && x != null) el.style.setProperty('--tx', (band.l != null ? (x - band.l) / Math.max(0.01, band.r - band.l) : x) * 100 + '%');
  el.classList.toggle('tri', !!band && x != null);
}
// One band per line of words being sung; els = the pane's band elements, reused.
function showLyHls(els, pg, bands, x) {
  while (els.length < bands.length) els.push(h('div', { class: 'lyhl' }));
  els.forEach((el, i) => showLyHl(el, pg, bands[i] || null, bands[i]?.x ?? x));
}
function showStaffHl(el, pg, band) {
  if (!band || !pg) { el.remove(); return; }
  if (el.parentNode !== pg) pg.append(el);
  el.style.top = band.top * 100 + '%'; el.style.height = (band.bottom - band.top) * 100 + '%';
}
let staffHlEl = null, compStaffHlEl = null; const lyHlEls = [], compLyHlEls = [];
// The verse being sung (0 = first): the verse picked for a one-verse track, else, when the audio holds every verse,
// the place of the current lyric line's section among the sections of that name ([Verse 1], [Verse 2] …).
function verseNow(t) {
  const vc = verses(); if (!vc) return piece?.verse || 0;
  if (vc.vi.count > 1) return vc.v;
  const an = piece.score?.kind === 'lyrics' ? piece.anchors : piece.alt?.anchors || [];
  let line = null; for (const a of an) { if (a.t > t) break; if (a.line != null) line = a.line; }
  const b = line != null ? vc.vi.blockOfLine.get(line) : null; if (!b) return 0;
  const stem = x => x.name ? secStem(x.name) : '';
  return Math.max(0, vc.vi.blocks.filter(x => !x.virtual && stem(x) === stem(b)).indexOf(b));
}
// Practice: the printed line of words for the current verse on the singer's staff (or the system's shared
// lines), from Detect (staff.ly / system.ly). One line only: it is every verse's. More lines than verses sung: none.
// The word (syllable) of a detected line of text that a point at x belongs to: the one under it, else the first that
// starts a little after it (points often sit just before the note), else the nearest. w = [[left, right], …].
// A line of text on a tilted scan (l.sk = [page x where l.y is true, rise per page width], as on staves):
// how far it is lower at x, and the CSS that tilts its box (the page's shape turns the rise into an angle).
const lyRise = (l, x) => Array.isArray(l?.sk) && x != null ? (x - l.sk[0]) * l.sk[1] : 0;
function lyTilt(l, pg, x0, x1) {
  if (!Array.isArray(l?.sk) || !l.sk[1]) return null;
  const r = pg?.offsetWidth ? pg.offsetHeight / pg.offsetWidth : 1.414;
  return { t: `skewY(${(Math.atan(l.sk[1] * r) * 180 / Math.PI).toFixed(3)}deg)`, o: `${((l.sk[0] - x0) / (x1 - x0) * 100).toFixed(2)}% 50%` };
}
const lySkew = (l, pg, x0, x1) => { const v = lyTilt(l, pg, x0, x1); return v ? `;transform:${v.t};transform-origin:${v.o}` : ''; };
function wordAt(w, x) {
  if (!w?.length) return null;
  return w.find(([p, q]) => x >= p - 0.003 && x <= q + 0.003) || w.find(([p]) => p > x && p - x < 0.04)
    || w.filter(([p, q]) => Math.abs((p + q) / 2 - x) < 0.05).sort((A, B) => Math.abs((A[0] + A[1]) / 2 - x) - Math.abs((B[0] + B[1]) / 2 - x))[0] || null;
}
/* Voice parts of a line of text (Dan 2026-12-21): the words under or between staves can be for any mix of parts, and
   the parts can change along the line. l.ps = parts ('SATB' = All); absent = automatic: the parts of the staff it
   belongs to, the system's line = every part of the system. l.sp = [{ x, ps }]: from page x on (to the next split)
   the line is sung by ps. l.x0 / l.x1: the box covers only that part of the width (page fractions; absent = the
   margins). l.v = [verse numbers] the line holds; absent = by order (top line = verse 1). */
const sysParts = sy => normParts(sy.staves.map(s => ownP(s)).join(''));
// Old data (v2026.12.21-1918 only): voices a staff took from its words (s.px). ownP = the staff's own voices.
const ownP = s => s?.px ? normParts([...(s.p || '')].filter(c => !s.px.includes(c)).join('')) : (s?.p || '');
// Automatic parts. A staff's line: that staff's voices. The system's line: every voice of the system, unless words sit
// in more than one gap (e.g. words between S+A and T+B and words under T+B, Dan's "Friend Like Me"): then each line
// is guessed to be for the staves above it, back to the previous gap with words (the line under S+A and T+B → T+B).
const lyGap = (sy, l) => { const mid = l.y + l.h / 2; let a = -1; sy.staves.forEach((s, i) => { if (s.y + s.h / 2 < mid) a = i; }); return a; };
// Dan 2026-12-21: a staff two voices share (S+A, T+B …) with words both above and below its lines: the upper voice
// sings the words above, the lower voice the words below. A line counts for the staff that owns it (inside its band,
// or found under it), for a staff whose band it sits in, and a system's line for the first staff (above it) or the
// last (below it). Follows ownership, so it sorts again when staves are moved or resized. Not for lines whose owner
// was picked by hand (l.own): those keep the owner's parts.
const lyMid = l => l.y + l.h / 2;
const staffMid = (s, x) => { const [a, b] = staffLines(s, x); return (a + b) / 2; };
function lyStaffOf(sy, o) {
  const m = lyMid(o.l), st = sy.staves;
  if (o.k !== '') return o.k;
  const k = st.findIndex(s => m >= s.y && m <= s.y + s.h); if (k >= 0) return k;
  if (m < staffMid(st[0])) return 0;
  return m > staffMid(st[st.length - 1]) ? st.length - 1 : -1;
}
function splitPart(sy, l) {
  if (!l || l.own || !sy?.staves?.length) return null;
  const all = lyAll(sy), me = all.find(o => o.l === l); if (!me) return null;
  const k = lyStaffOf(sy, me), s = sy.staves[k], p = normParts(ownP(s)); if (p.length !== 2) return null;
  const side = x => lyMid(x) < staffMid(s, x.sk?.[0]) ? 0 : 1;
  const sides = new Set(all.filter(o => !o.l.own && lyStaffOf(sy, o) === k).map(o => side(o.l)));
  return sides.size === 2 ? p[side(l)] : null;
}
function autoParts(sy, k, l) {
  const one = splitPart(sy, l); if (one) return one;
  if (k !== '') return ownP(sy.staves[k]) || sysParts(sy);
  const all = sysParts(sy); if (!l || sy.staves.filter(s => ownP(s)).length < 2) return all;
  const gaps = [...new Set([...(sy.ly || []).map(x => lyGap(sy, x)), ...sy.staves.flatMap((s, i) => s.ly?.length ? [i] : [])])].sort((a, b) => a - b);
  if (gaps.length < 2) return all;
  const g = Math.max(0, lyGap(sy, l)), prev = gaps.filter(x => x < g).pop() ?? -1;
  return normParts(sy.staves.slice(prev + 1, g + 1).map(s => ownP(s)).join('')) || all;
}
const lyBase = (sy, k, l) => l.ps != null ? l.ps : autoParts(sy, k, l);
// The box's ends: set by hand (x0 / x1), else hugging the detected words (Dan 2026-12-21: handles close to the
// actual text), else the margins. lyReach: how far a point may sit and still use the line: only ends set by hand
// limit it (a melisma often runs past the last syllable).
const LY_PAD = 0.008;
const lySpan = (l, c) => [l.x0 ?? (l.w?.length ? Math.max(c.l, l.w[0][0] - LY_PAD) : c.l), l.x1 ?? (l.w?.length ? Math.min(c.r, l.w[l.w.length - 1][1] + LY_PAD) : c.r)];
const lyReach = (l, c) => [l.x0 ?? c.l, l.x1 ?? c.r];
// The line's sections, left to right: { i, a, b, ps, auto } (i 0 = from the start of the box; i ≥ 1 = l.sp[i - 1]).
function lySecs(sy, k, l, c) {
  const [a, b] = lySpan(l, c), out = [{ i: 0, a, b, ps: lyBase(sy, k, l), auto: l.ps == null }];
  (l.sp || []).forEach((s, i) => { if (s.x <= a || s.x >= b) return; out[out.length - 1].b = s.x; out.push({ i: i + 1, a: s.x, b, ps: s.ps || '', auto: false }); });
  return out;
}
const lyPartsAt = (sy, k, l, x, c) => { const ss = lySecs(sy, k, l, c); return (ss.find(s => x < s.b) || ss[ss.length - 1]).ps; };
const lyAll = sy => [...(sy.ly || []).map((l, j) => ({ l, k: '', j })), ...sy.staves.flatMap((s, k) => (s.ly || []).map((l, j) => ({ l, k, j })))].sort((a, b) => a.l.y - b.l.y);
const lyPN = p => p === 'SATB' ? tx('All') : p ? partsLabel(p) : '?';
// Every line of words the singer sings at the current point (Dan 2026-12-22): one per place in the system (above, between
// or under the staves) and voices, so a line for S+A and one for S alone both light up; of several verses, the current one.
// With the full mix, every part's lines.
function lyricBands(cur, sc, t) {
  if (!cur?.pt || cur.page == null || !sc || sc.kind === 'lyrics' || mode !== 'practice') return [];
  const sy = systemAt(sc, cur.page, cur.pt[1]); if (!sy) return [];
  const x = cur.pt[0], c = cropOf(sc, cur.page), mix = fullMix(), part = mix ? '' : practicePart(), div = practiceDiv(part), full = sysParts(sy) || 'SATB';
  // Lines whose box reaches the point (a little slack: points sit just before the note).
  const all = lyAll(sy), here = all.filter(o => { const [a, b] = lyReach(o.l, c); return x >= a - 0.02 && x <= b + 0.01; });
  const pt = o => lyPartsAt(sy, o.k, o.l, Math.max(x, lySpan(o.l, c)[0]), c);
  let mine;
  if (mix) mine = here;   // every part's words
  else if (part) {
    mine = here.filter(o => overlaps(pt(o), part));
    // Old layouts: words detected under one staff only were everyone's.
    if (!mine.length && all.every(o => o.l.ps == null && !o.l.sp) && new Set(all.map(o => o.k)).size === 1) mine = here;
    // Of divisi staves, the singer's.
    const dvOf = o => o.k === '' ? '' : sy.staves[o.k]?.dv || '';
    if (mine.some(o => dvOf(o))) { const m = mine.filter(o => !dvOf(o) || dvOf(o) === div); mine = m.length ? m : mine.filter(o => dvOf(o) === dvOf(mine[0])); }
  } else {
    const shared = here.filter(o => [...full].every(ch => pt(o).includes(ch)));
    mine = shared.length ? shared : new Set(here.map(o => o.k)).size === 1 ? here : [];
  }
  // The verse: a line numbered for it, else the unnumbered lines by order (one line = every verse).
  const v = verseNow(t) + 1, places = new Map();
  for (const o of mine) { const g = lyGap(sy, o.l) + pt(o); places.set(g, [...(places.get(g) || []), o]); }
  const hits = [...places.values()].map(ls_ => {
    const rest = ls_.filter(o => !o.l.v?.length);
    return ls_.find(o => o.l.v?.includes(v)) || (rest.length === 1 && ls_.length === 1 ? rest[0] : rest[v - 1 - ls_.filter(o => o.l.v?.length && Math.min(...o.l.v) < v).length]);
  }).filter(Boolean);
  return hits.map(hit => {
    const l = hit.l, sec = lySecs(sy, hit.k, l, c).find(s => x < s.b + 0.01 && overlaps(s.ps || full, part || full)) || { a: lySpan(l, c)[0], b: lySpan(l, c)[1] };
    // Generously taller than the detected line (its soft edges fade out), so tall letters and descenders sit inside.
    // The triangle points at the word the point sits over (detected words), else at the point itself.
    const near = wordAt(l.w, x), [a, b] = lySpan(l, c), part1 = l.sp?.length || l.x0 != null || l.x1 != null;
    const pad = l.h * 0.55; return { top: l.y - pad, bottom: l.y + l.h + pad, x: near ? near[0] : null, sk: l.sk, ...(part1 && { l: Math.max(a, sec.a), r: Math.min(b, sec.b) }) };
  });
}
let staffEdit = false;
const staffOn = () => staffEdit && (mode === 'points' || mode === 'sync') && isPages();
function setPtEdit(on) { ptEdit = on; if (on) staffEdit = false; setMode(mode, true); }
// The page most in view, and the spot (fraction of its height) in the middle of the view.
function pageInView() {
  const box = main.getBoundingClientRect(), mid = (box.top + box.bottom) / 2;
  let best = null, bv = -1;
  for (const pg of scoreEl.querySelectorAll('.page')) {
    const r = pg.getBoundingClientRect(), v = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
    if (v > bv) { bv = v; best = { n: +pg.dataset.p, y: Math.min(0.9, Math.max(0.1, (mid - r.top) / r.height)) }; }
  }
  return best;
}
// A new system: a treble staff (S A) and a bass staff (T B) around y; add more with the + buttons.
function defaultSystem(y) {
  const h = 0.035, gap = 0.05, tot = 2 * h + gap, top = Math.min(Math.max(y - tot / 2, 0.01), 0.99 - tot);
  return { staves: [{ c: 'tr', p: 'SA', y: r3(top), h }, { c: 'ba', p: 'TB', y: r3(top + h + gap), h }] };
}
// Full screen while editing points or staves: the PDF pane gets the whole window (header, text pane, player bar hidden).
// Only the app's own panels; the view keeps its spot. Leaving Edit or opening Margins ends it.
let pdfFull = false;
// Toggles `cls` on #pieceView, keeping the same part of the page at the pane's top left as it grows or shrinks.
function applyFullClass(cls, on) {
  const pv = $('#pieceView'); if (pv.classList.contains(cls) === on) return false;
  const at = () => { const r = main.getBoundingClientRect(); for (const pg of main.querySelectorAll('.page[data-p]')) { const e = pg.getBoundingClientRect(); if (e.bottom > r.top) return { pg, r, e }; } };
  const a = at(), fy = a && (a.r.top - a.e.top) / a.e.height, fx = a && (a.r.left - a.e.left) / a.e.width;
  pv.classList.toggle(cls, on);
  if (a) { const r = main.getBoundingClientRect(), e = a.pg.getBoundingClientRect(); main.scrollTop += e.top + fy * e.height - r.top; main.scrollLeft += e.left + fx * e.width - r.left; }
  if (pdfDoc) drawPdfPages(++renderToken);   // the page is wider or narrower now: sharp canvases at the new size
  return true;
}
// While timing (no tab open) the dock with playback and timing controls stays, since timing needs it.
function syncPdfFull() {
  const edit = !!activeTab() && mode === 'sync' || staffOn();
  if (!ctxOn()) pdfFull = false;
  const ch = [applyFullClass('pdffull', pdfFull && edit), applyFullClass('pdffull-pr', pdfFull && !edit)];
  if (!ch.some(Boolean)) return;
  const el = $('#ptFullBtn'), l = tx(pdfFull ? 'Leave full screen' : 'Full screen');
  el.setAttribute('aria-pressed', String(pdfFull)); el.setAttribute('aria-label', l); el.title = l;
}
function syncPdfBar() {
  const st = staffOn();
  syncPdfFull();
  main.classList.toggle('ptedit', ptOn());
  $('#marginRow').hidden = mode !== 'margins';
  $('#pdfBar').hidden = !(ctxOn() || mode === 'margins');
  main.classList.toggle('stedit', st);
  // Systems › Show: labels that are switched off (the Bar tab always shows its numbers).
  for (const k of ['clef', 'lyr', 'bars']) main.classList.toggle('sthide-' + k, st && !stShow(k) && !(k === 'bars' && staffTab === 'bar'));
  main.classList.toggle('stdraw', st && stDraw);
  updatePointCtx();
}
// Page › Detect reads the page in view; pressed again on that page it tries looser settings.
function syncDetectBtn() {
  const b = $('#stDetectBtn');
  // With a staff picked, the button re-detects that staff's system.
  if (stSel && stSel.j == null && stSelEl()) { setTool(b, tx('Re-detect'), 'wand', tx('Re-detect system')); b.title = tx('Detect the picked system again'); return; }
  const v = pageInView(); if (!v) return;
  const again = detectTry.has(piece.id + ':' + v.n);
  // Several pages: a menu asks which ones.
  const many = pageNums().length > 1;
  setTool(b, many ? tx('Detect') + ' ▾' : again ? tx('Retry') : tx('Detect'), 'wand', again && !many ? tx('Try again') : tx('Detect systems'));
  b.title = pageLocked(v.n) ? tx('Unlock the page to detect it again') : again ? tx('Detect the staves on this page again, with looser settings') : tx('Find the staves on this page');
}
let ctxRaf = 0;
main.addEventListener('scroll', () => { if (ctxRaf || !ctxOn()) return; ctxRaf = requestAnimationFrame(() => { ctxRaf = 0; if (piece) updatePointCtx(); }); }, { passive: true });
// Systems › Show: 'clef' (staff labels), 'lyr' (labels of the lines of text), 'bars' (bar numbers); on unless switched off.
const stShow = k => ls.get('stShow.' + k, true);
// "Handles" on (remembered on this device): every staff shows its handles, not only the picked one.
const stHandles = () => ls.get('stHandles', false);
// Pages locked against detection (Dan): Detect, Detect all and Re-detect system leave their staves alone.
const pageLocked = n => !!piece?.score?.lockedPages?.[n];
function toggleLock(n) {
  const sc = piece.score, on = !pageLocked(n);
  if (on) sc.lockedPages = { ...(sc.lockedPages || {}), [n]: 1 };
  else { delete sc.lockedPages[n]; if (!Object.keys(sc.lockedPages).length) delete sc.lockedPages; }
  savePiece(); renderStaves();
  toast(on ? tx('Page {n} locked: detection leaves its staves as they are.', { n: n + 1 }) : tx('Page {n} unlocked.', { n: n + 1 }));
}
// Locks or unlocks every page from page index `from` down.
function lockFrom(from, on) {
  const sc = piece.score, lk = { ...(sc.lockedPages || {}) };
  for (const pg of scoreEl.querySelectorAll('.page')) { const n = +pg.dataset.p; if (n >= from) { if (on) lk[n] = 1; else delete lk[n]; } }
  if (Object.keys(lk).length) sc.lockedPages = lk; else delete sc.lockedPages;
  savePiece(); renderStaves();
  toast(from ? (on ? tx('Pages from {n} down locked.', { n: from + 1 }) : tx('Pages from {n} down unlocked.', { n: from + 1 })) : on ? tx('All pages locked.') : tx('All pages unlocked.'));
}
// The staff or line of text tapped in Edit › Systems: { n, si, k } (k '' = the system's own line) plus j for a line.
let stSel = null, stDraw = false;
// The system whose bars show their numbers, to pick the ones that don't count: { n, si }.
let barSel = null;
const stSelEl = () => !stSel ? null : stSel.j == null ? piece.score.systems?.[stSel.n]?.[stSel.si]?.staves?.[stSel.k] : lyLine(stSel.n, stSel.si, stSel.k, stSel.j)[1];
const isSelStaff = (n, si, k) => stSel && stSel.j == null && stSel.n === n && stSel.si === si && stSel.k === k;
function renderStaves() {
  if (mode === 'practice') staffEdit = ptEdit = false;
  // Let go of a box with a suggestion for where its words are: use it (it redraws).
  if (lySug && (!staffOn() || stSelEl() !== lySug.l)) { const sg = lySug; lySug = null; if (applySug(sg)) return; }
  scoreEl.querySelectorAll('.staff, .sybar, .sybars, .sybaroff, .lyline, .stjoin, .stctx, .lydraft, .stlock').forEach(e => e.remove());
  if (!staffOn()) { stSel = null; stDraw = false; }
  if (stSel && !stSelEl()) stSel = null;
  if (!staffOn() || stSel || stDraw || !(piece.score.systems?.[barSel?.n]?.[barSel?.si]?.bars?.length > 1)) barSel = null;
  syncPdfBar();
  { const e = stSel && staffOn() ? stSelEl() : null; if (e) lastPick = { n: stSel.n, y: e.y + e.h / 2, t: Date.now() }; }
  if (!staffOn()) return;
  const sc = piece.score, any = Object.values(sc.systems || {}).some(l => l.length);
  $('#hint').textContent = stDraw ? tx('Drag over the words that were missed to draw a box around them.')
    : barSel ? tx('Tap the number of a bar that should not count, such as a pickup bar. Tap it again to count it. Tap the page when done.')
    : any ? tx('Tap a staff or a dashed line of text for its tools; tap it again for all its settings. Drag a label to move it. A missed line of words: ⋮ › Draw a text box.')
    : tx('No staves yet. Tap Page › Detect, or use ⋮ to add a treble and bass staff.');
  // Lines of text nobody sings yet (no voices on their staves or picked): flagged red with '?'.
  const noP = Object.entries(sc.systems || {}).reduce((m, [key, list]) => m + list.reduce((m2, sy) => m2 + lyAll(sy).filter(o => lySecs(sy, o.k, o.l, cropOf(sc, +key)).some(x => !x.ps)).length, 0), 0);
  if (noP && !stDraw && !barSel) $('#hint').textContent = txn('{n} lines of text have no voices yet (red ?): tap one, then its chip.', noP) + ' ' + $('#hint').textContent;
  // Each page: a lock that keeps it out of detection.
  for (const pg of scoreEl.querySelectorAll('.page')) {
    const n = +pg.dataset.p, on = pageLocked(n);
    // At the top and the bottom of the page, with its number, so it is at hand wherever the view is.
    for (const at of ['', ' bot']) pg.append(h('button', { type: 'button', class: 'stlock' + at + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
      'aria-label': on ? tx('Page {n} is locked against detection. Tap to unlock.', { n: n + 1 }) : tx('Lock page {n} against detection', { n: n + 1 }),
      title: on ? tx('Locked: Detect leaves this page alone') : tx('Lock this page so Detect leaves it alone'),
      onclick: e => { e.stopPropagation(); toggleLock(n); } }, h('span', { class: 'stlk-ic', 'aria-hidden': 'true' }, on ? '🔒' : '🔓'), ' ' + tx('Page {n}', { n: n + 1 })));
  }
  const allH = stHandles();
  // Bars are numbered across the whole piece, reading order (page, then system top to bottom).
  const nums = barNums(sc);
  for (const [key, list] of Object.entries(sc.systems || {})) {
    const n = +key, pg = scoreEl.querySelector(`.page[data-p="${n}"]`); if (!pg) continue;
    const c = cropOf(sc, n);
    list.forEach((sy, si) => {
      const st = sy.staves;
      st.forEach((s, k) => {
        const a = { 'data-n': n, 'data-s': si, 'data-k': k }, sel = isSelStaff(n, si, k), grips = sel || allH;
        // Handles only on the staff that is picked, so the page stays readable.
        pg.append(h('div', { class: 'staff' + (sel ? ' sel' : ''), ...a, 'data-p': s.p || 'acc', style: `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;top:${s.y * 100}%;height:${s.h * 100}%` },
          h('button', { type: 'button', class: 'stlbl', ...a, 'aria-label': tx('Staff {n}: {part}. Drag to move, tap to change it.', { n: k + 1, part: staffLabel(s) }) }, staffShort(s)),
          grips ? h('button', { type: 'button', class: 'stgrip top', ...a, 'aria-label': tx('Top of staff {n}', { n: k + 1 }) }) : null,
          grips ? h('button', { type: 'button', class: 'stgrip', ...a, 'aria-label': tx('Height of staff {n}', { n: k + 1 }) }) : null));
      });
      pg.append(...barMarks(sy, pg, nums.get(sy), n, si));
      // Lines of words: the system's own (read by all its staves) and each staff's.
      const lyEl = (l, k, j, who) => {
        const a = { 'data-n': n, 'data-s': si, 'data-k': k, 'data-j': j }, lbl = tx('Text {n}', { n: j + 1 }) + ' · ' + (who || tx('All staves'));
        const sel = stSel && stSel.j === j && stSel.n === n && stSel.si === si && stSel.k === k;
        const [x0, x1] = lySpan(l, c), secs = lySecs(sy, k, l, c), w = Math.max(0.001, x1 - x0), at = x => ((x - x0) / w * 100).toFixed(2) + '%';
        // Unpicked lines are thin frames only (tap one to pick it); the picked one gets its label and its handles,
        // which sit outside the box (top and bottom, apart sideways) so they don't crowd the lines next to it.
        // Each section shows who sings it (chips at its left end); the picked line's chips open its parts.
        pg.append(h('div', { class: 'lyline' + (k === '' ? ' all' : '') + (sel ? ' sel' : '') + (secs.some(x => !x.ps) ? ' noparts' : ''), ...a, 'aria-label': sel ? null : lbl + ' · ' + secs.map(x => lyPN(x.ps)).join(' | '), style: `left:${x0 * 100}%;right:${(1 - x1) * 100}%;top:${l.y * 100}%;height:${l.h * 100}%` + lySkew(l, pg, x0, x1) },
          ...secs.filter(x => !sel || x.i).map(x => h('button', { class: 'lyps' + (x.auto ? ' auto' : '') + (x.ps ? '' : ' none') + (x.ps && x.ps !== 'SATB' ? ' p' + x.ps : ''), type: 'button', ...a, 'data-sec': x.i, 'aria-label': tx('Sung by {parts}. Tap to change.', { parts: lyPN(x.ps) }), style: sel ? `left:${at(x.a)}` : x.i || x0 < c.l + 0.06 ? `left:calc(${at(x.a)} + 3px)` : 'right:calc(100% + 3px)' }, lyPN(x.ps) + (l.v?.length && !x.i ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : ''))),
          ...secs.slice(1).map(x => sel ? h('button', { type: 'button', class: 'lysplit', ...a, 'data-sp': x.i - 1, style: `left:${at(x.a)}`, 'aria-label': tx('Where the parts change: drag sideways') }) : h('span', { class: 'lydiv', style: `left:${at(x.a)}` })),
          sel && lySug?.l === l && lySug.w ? h('div', { class: 'lysug', 'aria-hidden': 'true', style: `left:${at(lySug.a)};width:${((lySug.b - lySug.a) / w * 100).toFixed(2)}%` }) : null,
          // The picked line's label: outside, left of the words (above, when the box starts at the margin), with who
          // sings it. Tap = pick the voices (menu), drag = move the box.
          sel ? h('button', { type: 'button', class: 'lylbl' + (x0 < c.l + 0.06 ? ' up' : '') + (secs[0].auto ? ' auto' : '') + (secs[0].ps ? '' : ' none') + (secs[0].ps && secs[0].ps !== 'SATB' ? ' p' + secs[0].ps : ''), ...a,
            'aria-label': tx('Line of text {n} ({who}), sung by {parts}. Tap to change who sings it, drag to move it.', { n: j + 1, who: who || tx('Whole system'), parts: lyPN(secs[0].ps) }) },
            tx('Text {n}', { n: j + 1 }) + ' · ' + lyPN(secs[0].ps) + (l.v?.length ? ' · ' + tx('V{n}', { n: l.v.join(',') }) : '')) : null,
          sel ? h('button', { type: 'button', class: 'lygrip top', ...a, 'aria-label': tx('Top of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip', ...a, 'aria-label': tx('Height of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip side l', ...a, 'aria-label': tx('Left end of line of text {n}', { n: j + 1 }) }) : null,
          sel ? h('button', { type: 'button', class: 'lygrip side r', ...a, 'aria-label': tx('Right end of line of text {n}', { n: j + 1 }) }) : null));
      };
      (sy.ly || []).forEach((l, j) => lyEl(l, '', j, ''));
      st.forEach((s, k) => (s.ly || []).forEach((l, j) => lyEl(l, k, j, s.p ? staffVoices(s) : kindName(staffKind(s)))));
    });
    // Where one band ends close to where the next begins, a shared handle in the middle moves both edges together.
    const all = list.flatMap((sy, si) => sy.staves.map((s, k) => ({ s, id: si + ':' + k }))).sort((x, y) => x.s.y - y.s.y);
    for (let i = 0; i + 1 < all.length; i++) {
      const A = all[i].s, B = all[i + 1].s, end = A.y + A.h;
      if (Math.abs(B.y - end) > 0.012) continue;
      if (!allH && (!stSel || stSel.j != null || stSel.n !== n || ![all[i].id, all[i + 1].id].includes(stSel.si + ':' + stSel.k))) continue;
      pg.append(h('button', { type: 'button', class: 'stjoin', 'data-n': n, 'data-a': all[i].id, 'data-b': all[i + 1].id, style: `top:${(end + B.y) / 2 * 100}%;left:${(c.l + c.r) / 2 * 100}%`, 'aria-label': tx('Border between two staves: drag to move both edges') }));
    }
  }
  renderStCtx();
}
// The barlines Detect found in a system, as faint lines from its first staff to its last, and a chip with the
// number of its first bar (Dan, 2026-12-21: easier to find a bar from than a count), counted in reading order
// across the whole piece (barNums). Bars that don't count are shaded and show "–". A tap on a chip numbers every bar of
// the system; there a tap on a bar's chip takes it out of the count or puts it back.
function barMarks(sy, pg, nums, n, si) {
  if (!(sy.bars?.length > 1) || !sy.staves.length) return [];
  const A = sy.staves[0], B = sy.staves[sy.staves.length - 1], k = Array.isArray(A.sk) ? A.sk[1] : 0;
  // A tilted scan: the lines lean as much as the staves rise.
  const lean = k && pg.offsetWidth ? `;transform:skewX(${(-Math.atan(k * pg.offsetHeight / pg.offsetWidth) * 180 / Math.PI).toFixed(2)}deg)` : '';
  const open = barSel?.n === n && barSel.si === si, off = i => !!sy.nc?.includes(i), first = nums.findIndex((_, i) => !off(i));
  const span = x => { const t = staffLines(A, x)[0], b = staffLines(B, x)[1]; return `top:${t * 100}%;height:${(b - t) * 100}%${lean}`; };
  // At the bar's own left end (Dan, 2026-12-21: easier to read where a system starts than where it ends).
  const chip = i => h('button', { type: 'button', class: 'sybars' + (off(i) ? ' off' : '') + (open ? ' open' : ''), 'data-b': i, style: `left:${sy.bars[i] * 100}%;bottom:${(1 - staffLines(A, sy.bars[i])[0]) * 100}%`,
    ...(open && { 'aria-pressed': String(!off(i)) }),
    'aria-label': off(i) ? tx('Bar not counted') : open ? tx('Bar {n}: counted. Tap to leave it out of the count.', { n: nums[i] }) : tx('Bar {n}. Tap to choose which bars count.', { n: nums[i] }),
    title: off(i) ? tx('Bar not counted') : null,
    onclick: e => { e.stopPropagation(); if (open) toggleBar(n, si, i); else pickBars(n, si); } }, off(i) ? '–' : open ? String(nums[i]) : tx('Bar {n}', { n: nums[i] }));
  return [...sy.bars.slice(1).map(x => h('div', { class: 'sybar', 'aria-hidden': 'true', style: `left:${x * 100}%;` + span(x) })),
    ...(sy.nc || []).map(i => h('div', { class: 'sybaroff', 'aria-hidden': 'true', style: `left:${sy.bars[i] * 100}%;width:${(sy.bars[i + 1] - sy.bars[i]) * 100}%;` + span((sy.bars[i] + sy.bars[i + 1]) / 2) })),
    ...nums.map((_, i) => i).filter(i => open || off(i) || i === first).map(chip)];
}
function pickBars(n, si) { staffTab = 'bar'; stSel = null; stDraw = false; barSel = { n, si }; renderStaves(); }
function toggleBar(n, si, i) {
  editStaff(n, si, (st, sy) => { const nc = sy.nc?.includes(i) ? sy.nc.filter(x => x !== i) : [...(sy.nc || []), i].sort((a, b) => a - b); if (nc.length) sy.nc = nc; else delete sy.nc; });
}
// Bar › Bars that don't count: numbers the bars of the system in the middle of the view (else the page's first with bars).
function uncountedBars() {
  const v = pageInView(); if (!v) return;
  const list = pageSystems(piece.score, v.n), has = sy => sy?.bars?.length > 1, at = systemAt(piece.score, v.n, v.y), sy = has(at) ? at : list.find(has);
  if (!sy) return toast(tx('No bars found on this page yet. Use Bar › Detect first.'), 4000);
  pickBars(v.n, list.indexOf(sy));
}
// Small tool bar next to the picked staff or line of text.
function renderStCtx() {
  const el = stSelEl(); if (!el || stDraw) return;
  const { n, si, k, j } = stSel, pg = scoreEl.querySelector(`.page[data-p="${n}"]`); if (!pg) return;
  const c = cropOf(piece.score, n), bot = el.y + el.h, below = bot < 0.86, gap = j == null ? 6 : 34;   // clear of a text line's outside handles
  const b = (label, fn, cls) => h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), onclick: e => { e.stopPropagation(); fn(e.currentTarget); } }, label);
  if (lyBar && lyBar.l !== el) lyBar = null;
  const items = lyBar ? partsBarItems(piece.score.systems[n][si], el, c) : j == null ? [
    b(tx('Add text line'), () => addLyricLine(n, si, k)),
    b(tx('Voices…'), () => staffSheet(n, si, k)),
    b(tx('Remove'), () => { stSel = null; delStaff(n, si, k); }, 'danger')
  ] : [
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Previous line of text'), title: tx('Previous line of text'), disabled: !lyStep(-1, true), onclick: e => { e.stopPropagation(); lyStep(-1); } }, '‹'),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Next line of text'), title: tx('Next line of text'), disabled: !lyStep(1, true), onclick: e => { e.stopPropagation(); lyStep(1); } }, '›'),
    b(tx('Sung by: {parts}', { parts: lySecs(piece.score.systems[n][si], k, el, c).map(x => lyPN(x.ps)).join(' | ') }), () => partsBar(n, si, k, j)),
    b(tx('Split'), () => lySplit(n, si, k, j)),
    b(tx('Add a line below'), () => addLineBelow(n, si, k, j)),
    b(tx('Remove'), () => { stSel = null; editStaff(n, si, (st, s2) => { const own = k === '' ? s2 : st[k]; if (!own?.ly) return; own.ly.splice(j, 1); if (!own.ly.length) delete own.ly; }); }, 'danger')
  ];
  pg.append(h('div', { class: 'stctx' + (lyBar ? ' lybar' : ''), role: 'toolbar', 'aria-label': lyBar ? tx('Sung by') : j == null ? tx('Staff tools') : tx('Text line tools'),
    'data-tx': j != null && stSel.tx != null ? stSel.tx : '',
    style: `left:calc(${c.l * 100}% + 4px);` + (below ? `top:calc(${bot * 100}% + ${gap}px)` : `bottom:calc(${(1 - el.y) * 100}% + ${gap}px)`) },
    ...items, lyBar ? null : h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Close'), onclick: e => { e.stopPropagation(); stSel = null; renderStaves(); } }, '✕')));
  // A line of text tapped at x: the bar starts near there (kept on the page).
  const bar = pg.lastElementChild, x = parseFloat(bar.dataset.tx);
  if (bar.classList.contains('stctx') && !isNaN(x)) {
    const W = pg.offsetWidth, w = bar.offsetWidth, px = Math.max(4, Math.min(W - w - 4, x * W - 40));
    bar.style.left = px + 'px';
  }
}
/* Dan 2026-12-21: a text box added or moved by hand: where its words start and end is looked for (the same reading of
   the page as Detect) and shown dashed while the box stays picked. Letting go of the box uses it (the box hugs those
   words, which also feed the lyric triangle); dragging an end by hand first drops the suggestion. */
let lySug = null;   // { l: the line, w: words [[left, right]] page fractions, a, b: suggested ends }
async function suggestWords() {
  const sel = stSel, l = sel?.j != null ? stSelEl() : null; if (!l || !isPages()) return;
  lySug = { l };
  let w = null; try { w = await boxWords(sel.n, l); } catch {}
  if (lySug?.l !== l) return;
  if (!w?.length || stSelEl() !== l) { lySug = null; return; }
  const [ra, rb] = lyReach(l, cropOf(piece.score, sel.n));
  lySug = { l, w, a: r3(Math.max(ra, w[0][0] - LY_PAD)), b: r3(Math.min(rb, w[w.length - 1][1] + LY_PAD)) };
  renderStaves();
  toast(tx('Dashed: where the words seem to start and end. Used when you let go of the box; drag an end to set it yourself.'), 4500);
}
function applySug(sg) {
  if (!sg.w) return false;
  for (const [key, list] of Object.entries(piece.score.systems || {})) for (const [si, sy] of list.entries()) if (lyAll(sy).some(o => o.l === sg.l)) {
    editStaff(+key, si, () => { const l = sg.l; l.w = sg.w; if (l.x0 != null) l.x0 = sg.a; if (l.x1 != null) l.x1 = sg.b; });
    return true;
  }
  return false;
}
// The words inside a text box: rows of the box with the most ink are the letters; in their middle, ink columns joined
// over small gaps are words (as Detect reads them). Columns inked all the way down (barlines, stems) don't count.
async function boxWords(n, l) {
  const c = cropOf(piece.score, n), pk = piece.id + ':' + n + ':' + c.l + ':' + c.r;
  const g = grayKeep?.k === pk ? grayKeep.g : await pageGray(n); if (!g) return null;
  grayKeep = { k: pk, g };
  const X0 = Math.round(c.l * g.w), X1 = Math.round(c.r * g.w);
  if (!g.straight) g.straight = straighten(g, X0, X1);
  const { gray, w: W, h: H } = g.straight.g, [ra, rb] = lyReach(l, c);
  // The straightened page is level where the page's middle is; the box is level where l.sk says.
  const cx = (X0 + X1) / 2, t = g.straight.t || 0, off = Array.isArray(l.sk) ? Math.round((l.sk[0] * W - cx) * t) : 0;
  const xa = Math.max(0, Math.round(ra * W)), xb = Math.min(W - 1, Math.round(rb * W));
  const ya = Math.max(0, Math.round(l.y * H) + off), ye = Math.min(H - 1, Math.round((l.y + l.h) * H) + off), n2 = ye - ya + 1;
  if (n2 < 4 || xb - xa < 10) return null;
  const ink = (x, y) => gray[y * W + x] < 150;
  const thru = new Uint8Array(xb - xa + 1);
  for (let x = xa; x <= xb; x++) { let k = 0; for (let y = ya; y <= ye; y++) k += ink(x, y); thru[x - xa] = k > n2 * 0.75; }
  const row = new Float32Array(n2);
  for (let y = ya; y <= ye; y++) { let k = 0; for (let x = xa; x <= xb; x++) if (!thru[x - xa] && ink(x, y)) k++; row[y - ya] = k; }
  const mx = Math.max(...row); if (!mx) return null;
  // The letters' band: the rows around the fullest one with at least a third of its ink.
  let top = row.indexOf(mx), bot = top;
  while (top > 0 && row[top - 1] >= mx / 3) top--;
  while (bot < n2 - 1 && row[bot + 1] >= mx / 3) bot++;
  const lh = bot - top + 1, y0 = ya + top + Math.round(lh * 0.2), y1 = ya + bot - Math.round(lh * 0.2), gap = Math.max(3, Math.round(lh * 0.6));
  const ws = []; let cur = null;
  for (let x = xa; x <= xb; x++) {
    if (thru[x - xa]) continue;
    let k = 0; for (let y = y0; y <= y1; y++) k += ink(x, y);
    if (!k) continue;
    if (cur && x - cur[1] <= gap) cur[1] = x; else { cur = [x, x]; ws.push(cur); }
  }
  // Specks (scan dust, a dot) left out: a word is at least a little wide or tall.
  const out = ws.filter(([p, q]) => q - p >= 2 || lh < 6).map(([p, q]) => [r3(p / W), r3(q / W)]);
  return out.length ? out : null;
}
// Every line of text on the pages, top to bottom (page by page), as picks { n, si, k, j }.
function allLyLines() {
  const out = [];
  for (const [key, list] of Object.entries(piece.score.systems || {})) list.forEach((sy, si) => {
    (sy.ly || []).forEach((l, j) => out.push({ n: +key, si, k: '', j, y: l.y }));
    sy.staves.forEach((s, k) => (s.ly || []).forEach((l, j) => out.push({ n: +key, si, k, j, y: l.y })));
  });
  return out.sort((a, b) => a.n - b.n || a.y - b.y);
}
// ‹ › on the text line tools: pick the line above or below (on to the next page), and bring it into view.
function lyStep(d, test) {
  if (!stSel || stSel.j == null) return false;
  const all = allLyLines(), i = all.findIndex(x => x.n === stSel.n && x.si === stSel.si && x.k === stSel.k && x.j === stSel.j), t = all[i + d];
  if (i < 0 || !t) return false;
  if (test) return true;
  stSel = { n: t.n, si: t.si, k: t.k, j: t.j }; renderStaves();
  scoreEl.querySelector('.lyline.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
// The new line takes the parts, splits and width of the one above (the next verse of the same words, usually).
const addLineBelow = (n, si, k, j) => { addBelow(n, si, k, j); suggestWords(); };
const addBelow = (n, si, k, j) => editStaff(n, si, (st, s2) => { const list = k === '' ? s2.ly : st[k]?.ly, l = list?.[j]; if (!l) return; list.splice(j + 1, 0, { y: r3(Math.min(0.995 - l.h, l.y + l.h + 0.002)), h: l.h, ...(l.sk && { sk: l.sk }), ...(l.ps != null && { ps: l.ps }), ...(l.sp && { sp: l.sp.map(x => ({ ...x })) }), ...(l.x0 != null && { x0: l.x0 }), ...(l.x1 != null && { x1: l.x1 }) }); stSel = { n, si, k, j: j + 1 }; });
// Split a line where the parts change: in the middle of its widest section; the new section starts with the same parts.
function lySplit(n, si, k, j) {
  const c = cropOf(piece.score, n);
  editStaff(n, si, (st, sy) => {
    const [, l] = lyLine(n, si, k, j); if (!l) return;
    const secs = lySecs(sy, k, l, c), tx0 = stSel?.tx, at = tx0 != null && secs.find(x => tx0 > x.a + 0.02 && tx0 < x.b - 0.02);
    // Where the box was tapped (Dan 2026-12-21), else the middle of its widest section.
    const w = at || secs.reduce((m, x) => x.b - x.a > m.b - m.a ? x : m, secs[0]);
    if (w.b - w.a < 0.04) return;
    const x = at ? r3(tx0) : r3((w.a + w.b) / 2);
    l.sp = [...(l.sp || []), { x, ps: w.ps }].sort((a, b) => a.x - b.x);
  });
  toast(tx('Line split. Drag the handle to where the parts change, then tap the chips to set who sings each part.'), 4500);
}
// Who sings a section of a line: ps, or null = automatic (only the first section).
function setLyParts(n, si, k, j, sec, ps) {
  let msg = '';
  editStaff(n, si, (st, sy) => {
    const [, l] = lyLine(n, si, k, j); if (!l) return;
    const c = cropOf(piece.score, n), was = sec === 0 && !l.sp ? lyBase(sy, k, l) : null;
    if (sec === 0) { if (ps == null) delete l.ps; else l.ps = ps; }
    else if (l.sp?.[sec - 1]) l.sp[sec - 1].ps = ps || '';
    const took = was != null && ps ? lyTakeVoices(sy, l, was, ps, c) : '';
    msg = [lyBandFit(sy, k, l), took].filter(Boolean).join(' ');
  });
  if (msg) toast(msg, 4000);
}
/* Dan 2026-12-21: a line given voices it didn't have (S+A → S+A+T) takes them away from the other line of the same
   verse in the system that had them (the T+B line under the bass staff → B), when the two lines overlap sideways.
   Same verse: the numbers set on the lines (l.v), else the same place among the lines of its gap; a gap with one line
   only holds every verse. A line would be left with no voices, or is split: left alone. Same undo step. */
function lyTakeVoices(sy, l, was, now, c) {
  const add = [...now].filter(v => !was.includes(v)); if (!add.length || now === 'SATB') return '';
  const all = lyAll(sy), gapOf = x => lyGap(sy, x), group = x => all.filter(o => gapOf(o.l) === gapOf(x)).map(o => o.l);
  const verses = x => x.v?.length ? x.v : [group(x).indexOf(x) + 1];
  const [a, b] = lySpan(l, c), mine = verses(l), out = [];
  for (const o of all) {
    const x = o.l; if (x === l || x.sp || gapOf(x) === gapOf(l)) continue;
    const [p, q] = lySpan(x, c); if (q <= a || p >= b) continue;
    if (group(x).length > 1 && !verses(x).some(v => mine.includes(v))) continue;
    const cur = lyBase(sy, o.k, x); if (!cur || !add.some(v => cur.includes(v))) continue;
    const left = normParts([...cur].filter(v => !add.includes(v)).join('')); if (!left) continue;
    x.ps = left; out.push([cur, left]);
  }
  return out.map(([f, t]) => tx('The line for {from} below or above is now for {to}.', { from: lyPN(f), to: lyPN(t) })).join(' ');
}
/* Dan 2026-12-21: a line of text inside a staff's band is that staff's (sung by its voices). Set it to voices the staff
   doesn't have (S+A band, words for S+A+T): the band's edge moves to leave the box out (bottom edge for words below the
   staff's lines, top edge for words above), so the words count for the system or the staff they now sit in (lyResort,
   same undo step). l.cut = [staff index, its y, its h before]: when the line is set back to the staff's voices (or
   Automatic) while that edge is still where it was put, the band gets its old size back. Lines placed by hand (l.own)
   keep their staff. */
function lyBandFit(sy, k, l) {
  const parts = normParts([l.ps ?? '', ...(l.sp || []).map(x => x.ps || '')].join('')), mid = lyMid(l), GAP = 0.002;
  if (l.cut) {
    const [i, y0, h0] = l.cut, s = sy.staves[i];
    if (s && (l.ps == null && !l.sp || [...parts].every(c => ownP(s).includes(c)))) {
      if (Math.abs(s.y + s.h - (l.y - GAP)) < 0.003 || Math.abs(s.y - (l.y + l.h + GAP)) < 0.003) {
        if (Array.isArray(s.l)) s.l = [r3(s.l[0] + s.y - y0), s.l[1]];
        s.y = y0; s.h = h0; delete l.cut;
        return tx('Staff band back to its size: the words are its own again.');
      }
      delete l.cut;
    }
    return '';
  }
  if (k === '' || l.own || !parts) return '';
  const s = sy.staves[k]; if (!s || mid < s.y || mid > s.y + s.h) return '';
  const own = ownP(s); if (!own || [...parts].every(c => own.includes(c))) return '';
  const [a, b] = staffLines(s, l.sk?.[0]), was = [k, s.y, s.h];
  if (mid > b && l.y - GAP > b + 0.004) s.h = r3(l.y - GAP - s.y);
  else if (mid < a && l.y + l.h + GAP < a - 0.004) { const bot = s.y + s.h, ny = r3(l.y + l.h + GAP); if (Array.isArray(s.l)) s.l = [r3(s.l[0] + s.y - ny), s.l[1]]; s.y = ny; s.h = r3(bot - ny); }
  else return '';
  l.cut = was;
  return tx('The band of staff {n} now ends at these words, so they count for {parts}, not only for the staff.', { n: k + 1, parts: lyPN(parts) });
}
function insertStaff(st, k) {
  const nb = st[k - 1] || st[k], hh = nb.h, gap = 0.02;
  let y;
  if (k === 0) y = st[0].y - hh - gap;
  else if (k === st.length) y = st[k - 1].y + st[k - 1].h + gap;
  else y = (st[k - 1].y + st[k - 1].h + st[k].y) / 2 - hh / 2;
  y = Math.min(0.995 - hh, Math.max(0.005, y));
  st.splice(k, 0, { c: staffKind(nb) === 'pf' ? 'tr' : staffKind(nb), p: '', y: r3(y), h: hh });
}
// Every change to the layout goes through here: one undo step, saved, redrawn. fn gets the systems by page.
function editSystems(fn) {
  const sc = piece.score;
  pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, sys: sc.systems || null })); if (pointsUndo.length > 100) pointsUndo.shift();
  const all = sc.systems || {}, before = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.stringify(v)]));
  const geo = sy => sy.staves.map(s => s.y + ':' + s.h).join(), was = new Map(Object.values(all).flat().map(sy => [sy, geo(sy)]));
  fn(all);
  // A staff moved or resized: lines of text sort themselves again (same undo step), see lyResort.
  let moved = 0;
  for (const sy of Object.values(all).flat()) if (was.has(sy) && was.get(sy) !== geo(sy)) moved += lyResort(sy);
  if (moved) setTimeout(() => toast(txn('{n} lines of text now belong to another staff or the whole system.', moved), 3500), 0);
  for (const sy of Object.values(all).flat()) for (const x of sy.staves) if (x.px) { x.p = ownP(x); delete x.px; }
  for (const k of Object.keys(all)) { all[k] = all[k].filter(sy => sy.staves?.length).sort((a, b) => sysTop(a) - sysTop(b)); if (!all[k].length) delete all[k]; }
  if (Object.keys(all).length) sc.systems = all; else delete sc.systems;
  savePiece(); renderStaves(); setMode(mode, true);
  for (const k of Object.keys(all)) if (before[k] !== JSON.stringify(all[k])) fillLines(+k);
}
/* Dan 2026-12-21: a line of text inside a staff's band belongs to that staff, a line outside every band to the whole
   system. Lines whose owner was picked by hand (Words for…, l.own) stay where they are. Returns how many moved. */
function lyResort(sy) {
  const sel = stSel?.j != null ? stSelEl() : null; let n = 0;
  for (const o of lyAll(sy)) {
    if (o.l.own) continue;
    const mid = o.l.y + o.l.h / 2, k = sy.staves.findIndex(s => mid >= s.y && mid <= s.y + s.h), to = k < 0 ? '' : k;
    if (to === o.k) continue;
    const from = o.k === '' ? sy : sy.staves[o.k], dst = to === '' ? sy : sy.staves[to];
    from.ly.splice(from.ly.indexOf(o.l), 1); if (!from.ly.length) delete from.ly;
    dst.ly = [...(dst.ly || []), o.l].sort((a, b) => a.y - b.y); n++;
  }
  if (sel && n) for (const o of lyAll(sy)) if (o.l === sel) { const own = o.k === '' ? sy : sy.staves[o.k]; stSel = { ...stSel, k: o.k, j: own.ly.indexOf(sel) }; }
  return n;
}
const editStaff = (n, si, fn) => editSystems(all => { const sy = all[n]?.[si]; if (sy) fn(sy.staves, sy, all); });
const delStaff = (n, si, k) => editStaff(n, si, st => st.splice(k, 1));
// Tap on a staff label: its kind (treble, bass, piano) and the voices that sing from it.
function staffSheet(n, si, k) {
  const get = () => piece.score.systems?.[n]?.[si]?.staves?.[k];
  if (!get()) return;
  const paint = () => {
    const cur = get(); if (!cur) return closeSheet();
    kindCtl.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.c === staffKind(cur))));
    voiceCtl.querySelectorAll('button').forEach(b => { const on = String(cur.p.includes(b.dataset.v)); b.setAttribute('aria-pressed', on); b.setAttribute('aria-selected', on); });
    divCtl.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.d === (cur.dv || ''))));
    divCtl.closest('.field').hidden = !cur.p;
  };
  const kindCtl = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Kind of staff') },
    STAFF_KINDS.map(c => h('button', { type: 'button', role: 'radio', 'data-c': c, onclick: () => { editStaff(n, si, st => {
      const x = st[k], was = staffKind(x); x.c = c;
      if (c === 'pf' && was !== 'pf') x.h = r3(Math.min(0.3, x.h * 2.6));   // a grand staff is two staves high
      if (was === 'pf' && c !== 'pf') x.h = r3(Math.max(0.01, x.h / 2.6));
    }); paint(); } }, kindName(c))));
  const voiceCtl = h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Voices') },
    ['S', 'A', 'T', 'B'].map(v => h('button', { type: 'button', 'data-v': v, 'aria-pressed': 'false', 'aria-label': partNameT(v), title: partNameT(v), onclick: () => { editStaff(n, si, st => {
      const x = st[k], set = new Set(x.p); set.has(v) ? set.delete(v) : set.add(v); x.p = 'SATB'.split('').filter(c => set.has(c)).join(''); delete x.px;
    }); paint(); } }, v)));
  const divCtl = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Divisi') },
    [['', tx('Whole part')], ['1', '1'], ['2', '2']].map(([d, l]) => h('button', { type: 'button', role: 'radio', 'data-d': d, onclick: () => { editStaff(n, si, st => { if (d) st[k].dv = d; else delete st[k].dv; }); paint(); } }, l)));
  const add = below => { closeSheet(); editStaff(n, si, st => { insertStaff(st, k + (below ? 1 : 0)); stSel = { n, si, k: k + (below ? 1 : 0) }; }); };
  // Detection only guesses kinds and voices: fix one system, then give every system with as many staves the same.
  const cnt = piece.score.systems[n][si].staves.length;
  const others = Object.values(piece.score.systems).flat().filter(sy => sy.staves.length === cnt).length - 1;
  const copyBtn = others > 0 && h('button', { class: 'btn', type: 'button', onclick: () => copyVoices(n, si) }, txn('Same voices on {n} other systems like this one', others));
  openSheet(tx('Staff {n}', { n: k + 1 }),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Kind of staff')), kindCtl),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Voices')), voiceCtl, h('span', { class: 'muted small' }, tx('Who sings from this staff. None = accompaniment. Follow mode uses it to find your line.'))),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Divisi')), divCtl, h('span', { class: 'muted small' }, tx('For split parts: a staff for S1, A2… Follow mode picks the one for your divisi (My voice part).'))),
    copyBtn ? h('div', { class: 'row' }, copyBtn) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => { closeSheet(); addLyricLine(n, si, k); } }, tx('Add a line of text under this staff'))),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => add(false) }, tx('Add staff above')), h('button', { class: 'btn', type: 'button', onclick: () => add(true) }, tx('Add staff below')),
      h('button', { class: 'btn danger', type: 'button', onclick: () => { closeSheet(); stSel = null; delStaff(n, si, k); } }, tx('Remove staff'))),
    h('div', { class: 'row' }, h('span', { style: 'flex:1' }), h('button', { class: 'btn primary', type: 'button', onclick: closeSheet }, tx('Done'))));
  paint();
}
// A new line of text under a staff (below its last one), about as tall as detected lyrics.
function addLyricLine(n, si, k) {
  editStaff(n, si, st => {
    const s = st[k]; if (!s) return;
    const [, bot] = staffLines(s), lh = r3(Math.max(0.008, (bot - staffLines(s)[0]) * 0.55)), last = s.ly?.[s.ly.length - 1];
    const y = r3(Math.min(0.995 - lh, last ? last.y + last.h + 0.002 : bot + lh * 0.6));
    const nl = { y, h: lh, ...(s.sk && { sk: s.sk }) };
    s.ly = [...(s.ly || []), nl].sort((a, b) => a.y - b.y); stSel = { n, si, k, j: s.ly.indexOf(nl) };
  });
  suggestWords();
}
// Tap on a line of text: who sings it (per section, when the parts change along it), which verse it holds, its width,
// whose words they are (the whole system, or one staff), add another, or remove it.
function lyricLineSheet(n, si, k, j, sec = 0) {
  const sy = piece.score.systems?.[n]?.[si], [, line] = lyLine(n, si, k, j); if (!sy || !line) return;
  const c = cropOf(piece.score, n), secs = lySecs(sy, k, line, c); sec = Math.min(sec, secs.length - 1);
  const again = (s2 = sec) => { const [, l] = lyLine(n, si, k, j); if (l) lyricLineSheet(n, si, k, j, s2); };
  const move = to => { closeSheet(); editStaff(n, si, (st, s2) => {
    const [from, l] = k === '' ? [s2.ly, s2.ly?.[j]] : [st[k]?.ly, st[k]?.ly?.[j]]; if (!l) return;
    from.splice(j, 1);
    const own = k === '' ? s2 : st[k]; if (!from.length) delete own.ly;
    const dst = to === '' ? s2 : st[to]; dst.ly = [...(dst.ly || []), l].sort((a, b) => a.y - b.y);
    l.own = 1;   // picked by hand: moving staves doesn't move it again
    stSel = { n, si, k: to, j: dst.ly.indexOf(l) };
  }); };
  const autoOwner = () => { closeSheet(); editStaff(n, si, (st, s2) => { const l = lyLine(n, si, k, j)[1]; if (!l) return; delete l.own; stSel = { n, si, k, j }; lyResort(s2); }); };
  const seg = (items, cur, fn, label) => h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': label },
    items.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-selected': String(v === cur), onclick: () => fn(v) }, l)));
  const S = secs[sec], auto = autoParts(sy, k, line);
  // Sections of the line (only when it is split): pick one to set its parts.
  const secCtl = secs.length > 1 ? seg(secs.map(x => [x.i, (x.i ? tx('After split {n}', { n: x.i }) : tx('Start')) + ' · ' + lyPN(x.ps)]), sec, v => again(v), tx('Parts of the line')) : null;
  const autoBtn = sec === 0 ? h('button', { type: 'button', class: 'btn' + (S.auto ? ' primary' : ''), 'aria-pressed': String(S.auto), onclick: () => { setLyParts(n, si, k, j, 0, null); again(); } },
    k === '' ? tx('Automatic: {parts}', { parts: lyPN(auto) }) : tx('Like its staff: {parts}', { parts: lyPN(auto) })) : null;
  const toggles = partsToggles(S.ps === 'SATB' ? '' : S.ps, v => { setLyParts(n, si, k, j, sec, v || 'SATB'); if (autoBtn) { autoBtn.classList.remove('primary'); autoBtn.setAttribute('aria-pressed', 'false'); } if (secCtl) again(); }, tx('Sung by'), true);
  // Verses this line holds: by order (top line = verse 1), or picked numbers.
  const nV = Math.max(4, verses()?.vi?.count || 0, ...(line.v || [])), vs = line.v || [];
  const verseCtl = h('div', { class: 'segctl wrap', role: 'group', 'aria-label': tx('Verse') },
    h('button', { type: 'button', 'aria-pressed': String(!vs.length), 'aria-selected': String(!vs.length), onclick: () => { editStaff(n, si, () => { delete lyLine(n, si, k, j)[1].v; }); again(); } }, tx('By order')),
    ...Array.from({ length: nV }, (_, i) => i + 1).map(v => h('button', { type: 'button', 'aria-pressed': String(vs.includes(v)), 'aria-selected': String(vs.includes(v)), onclick: () => {
      editStaff(n, si, () => { const l = lyLine(n, si, k, j)[1], x = new Set(l.v || []); x.has(v) ? x.delete(v) : x.add(v); if (x.size) l.v = [...x].sort((a, b) => a - b); else delete l.v; }); again();
    } }, String(v))));
  const ownCtl = seg([['', tx('Whole system')], ...sy.staves.map((s, i) => [i, tx('Staff {n}', { n: i + 1 }) + ' · ' + (s.p ? staffVoices(s) : kindName(staffKind(s)))])], k, v => { if (v !== k) move(v); }, tx('Words for'));
  openSheet(tx('Line of text {n}', { n: j + 1 }),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Sung by')), secCtl, autoBtn, toggles,
      h('span', { class: 'muted small' }, secs.length > 1 ? tx('Each part of the line can have its own voices. Drag the handles on the line to where the parts change.') : tx('Pick the voices that sing these words. When the voices change along the line, use Split.')),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => { lySplit(n, si, k, j); again(); } }, tx('Split')),
        sec > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => { editStaff(n, si, () => { const l = lyLine(n, si, k, j)[1]; l.sp.splice(sec - 1, 1); if (!l.sp.length) delete l.sp; }); again(sec - 1); } }, tx('Remove this split')) : null)),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Verse')), verseCtl,
      h('span', { class: 'muted small' }, tx('By order: the top line is verse 1, the next verse 2. Pick numbers when a line holds other verses (or several).'))),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Width')),
      (() => { const cc = cropOf(piece.score, n), [p0, p1] = lySpan(line, cc), whole = p0 <= cc.l + 0.006 && p1 >= cc.r - 0.006;
        const set = fn => () => { if (lySug?.l === line) lySug = null; editStaff(n, si, () => fn(lyLine(n, si, k, j)[1])); again(); };
        return h('div', { class: 'row' },
          whole ? null : h('button', { class: 'btn', type: 'button', onclick: set(l => { if (l.w?.length) { l.x0 = cc.l; l.x1 = cc.r; } else { delete l.x0; delete l.x1; } }) }, tx('Whole width')),
          line.w?.length && (line.x0 != null || line.x1 != null) ? h('button', { class: 'btn', type: 'button', onclick: set(l => { delete l.x0; delete l.x1; }) }, tx('Fit to the words')) : null); })(),
      h('span', { class: 'muted small' }, tx('Drag the handles at the ends of the line to limit it to part of the width, e.g. words that only some voices sing later in the system.'))),
    h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Words for')), ownCtl,
      h('span', { class: 'muted small' }, line.own ? tx('Picked by hand: stays with it when staves move.') : tx('By position: inside a staff = that staff, outside all staves = the whole system. Moving staves sorts it again.')),
      line.own ? h('button', { class: 'btn', type: 'button', onclick: autoOwner }, tx('Sort by position again')) : null,
      h('span', { class: 'muted small' }, tx('Whole system: words all staves of the system sing (lyrics between or under the staves). A staff: words only that staff sings. Lines count from the top, one per verse.'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => { closeSheet(); addLineBelow(n, si, k, j); } }, tx('Add a line below')),
      h('button', { class: 'btn danger', type: 'button', onclick: () => { closeSheet(); editStaff(n, si, (st, s2) => { const own = k === '' ? s2 : st[k]; if (!own?.ly) return; own.ly.splice(j, 1); if (!own.ly.length) delete own.ly; }); } }, tx('Remove line'))),
    h('div', { class: 'row' }, h('span', { style: 'flex:1' }), h('button', { class: 'btn primary', type: 'button', onclick: closeSheet }, tx('Done'))));
}
const stIdx = b => [+b.dataset.n, +b.dataset.s, +b.dataset.k];
let stDrag = null;
// Shared handle between two touching bands: the lower edge of one and the upper edge of the next move as one.
let stJoin = null;
const stBand = (n, id) => { const [si, k] = id.split(':').map(Number); return { si, k, s: piece.score.systems?.[n]?.[si]?.staves?.[k], el: scoreEl.querySelector(`.staff[data-n="${n}"][data-s="${si}"][data-k="${k}"]`) }; };
scoreEl.addEventListener('pointerdown', e => {
  const b = e.target.closest('.stjoin'); if (!b || !staffOn() || e.button > 0) return;
  const n = +b.dataset.n, A = stBand(n, b.dataset.a), B = stBand(n, b.dataset.b); if (!A.s || !B.s) return;
  stJoin = { b, n, A, B, pg: b.closest('.page'), y0: e.clientY, m0: parseFloat(b.style.top) / 100, id: e.pointerId, moved: false };
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
const joinAt = (d, e) => Math.min(d.B.s.y + d.B.s.h - 0.008, Math.max(d.A.s.y + 0.008, d.m0 + (e.clientY - d.y0) / d.pg.getBoundingClientRect().height));
scoreEl.addEventListener('pointermove', e => {
  const d = stJoin; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientY - d.y0) < 5) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const m = joinAt(d, e), bot = d.B.s.y + d.B.s.h;
  d.b.style.top = m * 100 + '%';
  if (d.A.el) { d.A.el.style.height = (m - d.A.s.y) * 100 + '%'; d.A.el.classList.add('dragging'); }
  if (d.B.el) { d.B.el.style.top = m * 100 + '%'; d.B.el.style.height = (bot - m) * 100 + '%'; d.B.el.classList.add('dragging'); }
}, true);
const stJoinDrop = e => {
  const d = stJoin; if (!d || e.pointerId !== d.id) return;
  stJoin = null; ptDragEnd = Date.now(); e.stopPropagation();
  if (!d.moved) return;
  const m = r3(joinAt(d, e));
  editSystems(all => {
    const A = all[d.n]?.[d.A.si]?.staves?.[d.A.k], B = all[d.n]?.[d.B.si]?.staves?.[d.B.k]; if (!A || !B) return;
    A.h = r3(m - A.y);
    const bot = B.y + B.h; if (Array.isArray(B.l)) B.l = [r3(B.l[0] + B.y - m), B.l[1]];
    B.y = m; B.h = r3(bot - m);
  });
};
scoreEl.addEventListener('pointerup', stJoinDrop, true); scoreEl.addEventListener('pointercancel', stJoinDrop, true);
// A line of text on the layout: the system's (k '') or a staff's, its index j. Returns [list, line].
function lyLine(n, si, k, j) {
  const sy = piece.score.systems?.[n]?.[si]; if (!sy) return [];
  const list = k === '' ? sy.ly : sy.staves[k]?.ly; return list?.[j] ? [list, list[j]] : [];
}
const lyIdx = b => [+b.dataset.n, +b.dataset.s, b.dataset.k === '' ? '' : +b.dataset.k, +b.dataset.j];
// Sideways handles of the picked line of text: its two ends (x0 / x1) and the splits where the parts change.
let lyHx = null;
scoreEl.addEventListener('pointerdown', e => {
  const b = e.target.closest('.lygrip.side, .lysplit'); if (!b || !staffOn() || e.button > 0) return;
  const [n, si, k, j] = lyIdx(b), [, l] = lyLine(n, si, k, j); if (!l) return;
  const pg = b.closest('.page'), c = cropOf(piece.score, n), [a, z] = lySpan(l, c);
  lyHx = { b, box: b.closest('.lyline'), pg, n, si, k, j, c, a, z, x0: e.clientX, id: e.pointerId, moved: false,
    what: b.classList.contains('l') ? 'l' : b.classList.contains('r') ? 'r' : +b.dataset.sp, sp: (l.sp || []).map(x => ({ ...x })) };
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
scoreEl.addEventListener('pointermove', e => {
  const d = lyHx; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const r = d.pg.getBoundingClientRect(), x = r3(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  const xs = d.sp.map(s => s.x).filter(v => v > d.a && v < d.z);
  if (d.what === 'l') d.a = Math.min(x, (xs[0] ?? d.z) - 0.02);
  else if (d.what === 'r') d.z = Math.max(x, (xs[xs.length - 1] ?? d.a) + 0.02);
  else { const i = d.what, lo = i ? d.sp[i - 1].x : d.a, hi = d.sp[i + 1]?.x ?? d.z; d.sp[i].x = r3(Math.min(hi - 0.02, Math.max(lo + 0.02, x))); }
  if (typeof d.what === 'number') d.b.style.left = ((d.sp[d.what].x - d.a) / (d.z - d.a) * 100) + '%';
  else { d.box.style.left = d.a * 100 + '%'; d.box.style.right = (1 - d.z) * 100 + '%'; }
  d.box.classList.add('dragging');
}, true);
const lyHxDrop = e => {
  const d = lyHx; if (!d || e.pointerId !== d.id) return;
  lyHx = null; ptDragEnd = Date.now(); e.stopPropagation();
  if (!d.moved) return;
  if ((d.what === 'l' || d.what === 'r') && lySug?.l === lyLine(d.n, d.si, d.k, d.j)[1]) lySug = null;   // ends set by hand: no suggestion
  editStaff(d.n, d.si, () => {
    const [, l] = lyLine(d.n, d.si, d.k, d.j); if (!l) return;
    // Only the dragged end is set. Back at a margin = no limit on that side (kept as the margin when the box would
    // otherwise hug the detected words).
    if (d.what === 'l') { if (Math.abs(d.a - d.c.l) < 0.006 && !l.w?.length) delete l.x0; else l.x0 = r3(Math.abs(d.a - d.c.l) < 0.006 ? d.c.l : d.a); }
    if (d.what === 'r') { if (Math.abs(d.z - d.c.r) < 0.006 && !l.w?.length) delete l.x1; else l.x1 = r3(Math.abs(d.z - d.c.r) < 0.006 ? d.c.r : d.z); }
    if (d.sp.length) l.sp = d.sp.sort((p, q) => p.x - q.x); else delete l.sp;
  });
};
scoreEl.addEventListener('pointerup', lyHxDrop, true); scoreEl.addEventListener('pointercancel', lyHxDrop, true);
scoreEl.addEventListener('pointerdown', e => {
  const b = e.target.closest('.stlbl, .stgrip, .lylbl, .lygrip:not(.side)'); if (!b || !staffOn() || e.button > 0) return;
  const ly = b.matches('.lylbl, .lygrip'), [n, si, k, j] = ly ? lyIdx(b) : stIdx(b);
  const s = ly ? lyLine(n, si, k, j)[1] : piece.score.systems?.[n]?.[si]?.staves?.[k]; if (!s) return;
  stDrag = { b, band: b.closest(ly ? '.lyline' : '.staff'), pg: b.closest('.page'), n, si, k, j, ly, grip: b.matches('.stgrip, .lygrip'), top: b.classList.contains('top'), y0: e.clientY, s0: { ...s }, s: { ...s }, id: e.pointerId, moved: false };
  e.preventDefault(); e.stopPropagation();
  try { b.setPointerCapture(e.pointerId); } catch {}
}, true);
scoreEl.addEventListener('pointermove', e => {
  const d = stDrag; if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.abs(e.clientY - d.y0) < 5) return;
  d.moved = true; e.preventDefault(); e.stopPropagation();
  const dy = (e.clientY - d.y0) / d.pg.getBoundingClientRect().height, s0 = d.s0;
  // Top handle: the top edge moves, the bottom stays put (and the five lines stay where they are on the page).
  if (d.top) { const bot = s0.y + s0.h, y = Math.min(bot - 0.008, Math.max(0, bot - 0.3, s0.y + dy)); d.s.y = r3(y); d.s.h = r3(bot - y); if (Array.isArray(s0.l)) d.s.l = [r3(s0.l[0] + s0.y - d.s.y), s0.l[1]]; }
  else if (d.grip) d.s.h = r3(Math.min(0.3, Math.max(0.008, s0.h + dy)));
  else d.s.y = r3(Math.min(1 - s0.h, Math.max(0, s0.y + dy)));
  d.band.style.top = d.s.y * 100 + '%'; d.band.style.height = d.s.h * 100 + '%';
  d.band.classList.add('dragging');
}, true);
const stDrop = e => {
  const d = stDrag; if (!d || e.pointerId !== d.id) return;
  stDrag = null; ptDragEnd = Date.now(); e.stopPropagation();
  if (d.ly) {
    if (d.moved) {
      editStaff(d.n, d.si, (st, sy) => {
        const list = d.k === '' ? sy.ly : st[d.k]?.ly; if (!list?.[d.j]) return;
        const nl = { ...list[d.j], y: d.s.y, h: d.s.h };
        if (Math.abs(d.s.y + d.s.h / 2 - d.s0.y - d.s0.h / 2) > d.s0.h * 0.4) delete nl.w;   // moved to other words
        list[d.j] = nl; list.sort((a, b) => a.y - b.y); stSel = { n: d.n, si: d.si, k: d.k, j: list.indexOf(nl) };
      });
      suggestWords();
    }
    else if (!d.grip) {
      // The label of the picked line: who sings it, from the menu (a split line: its sheet, which has every section).
      const sy = piece.score.systems?.[d.n]?.[d.si], [, l] = lyLine(d.n, d.si, d.k, d.j);
      if (sy && l) partsBar(d.n, d.si, d.k, d.j);
    }
    return;
  }
  // A staff moved by its label takes its lines of text along.
  if (d.moved) { editStaff(d.n, d.si, st => { const dy = d.grip ? 0 : d.s.y - st[d.k].y, ns = st[d.k] = { ...st[d.k], y: d.s.y, h: d.s.h }; if (d.s.l) ns.l = d.s.l; if (!d.grip) delete ns.l; if (dy && ns.ly) ns.ly = ns.ly.map(l => ({ ...l, y: r3(Math.min(1 - l.h, Math.max(0, l.y + dy))) })); st.sort((a, b) => a.y - b.y); stSel = { n: d.n, si: d.si, k: st.indexOf(ns) }; }); return; }
  if (!d.grip) pickSt({ n: d.n, si: d.si, k: d.k });
};
// First tap picks a staff or line (handles + its tool bar); a tap on the picked one opens all its settings.
function pickSt(sel) {
  if (stSel && ['n', 'si', 'k', 'j'].every(x => stSel[x] === sel[x])) return (sel.tx != null && (stSel.tx = sel.tx)), sel.j == null ? staffSheet(sel.n, sel.si, sel.k) : lyricLineSheet(sel.n, sel.si, sel.k, sel.j);
  stSel = sel; barSel = null; renderStaves();
}
scoreEl.addEventListener('pointerup', stDrop, true); scoreEl.addEventListener('pointercancel', stDrop, true);
scoreEl.addEventListener('click', e => {
  if (!staffOn()) return;
  if (e.target.closest('.stctx, .stlock, .sybars')) return;
  if (e.target.closest('.stlbl, .stgrip, .stjoin, .lylbl, .lygrip, .lysplit')) { e.stopPropagation(); return; }
  const chip = e.target.closest('.lyps[data-sec]');
  if (chip) { e.stopPropagation(); const [n, si, k, j] = lyIdx(chip); partsBar(n, si, k, j, +chip.dataset.sec); return; }
  if (Date.now() - drawEnd < 400 || Date.now() - pinchEnd < 450) return;
  // A tap on a band or a dashed box picks it; a tap on the bare page lets go.
  const ly = e.target.closest('.lyline'), sf = e.target.closest('.staff');
  // Where on the box it was tapped (page x): its tool bar opens there and Split splits there (Dan 2026-12-21).
  if (ly) { const [n, si, k, j] = lyIdx(ly), r = ly.closest('.page').getBoundingClientRect(); pickSt({ n, si, k, j, tx: r3((e.clientX - r.left) / r.width) }); }
  else if (sf) { const [n, si, k] = stIdx(sf); pickSt({ n, si, k }); }
  else if (stSel || barSel) { stSel = barSel = null; renderStaves(); }
}, true);
/* Draw a text box (for a line of words detection missed): armed from ⋮, or with a mouse just drag on the page.
   The box goes to the staff it sits in (lyrics under a staff are inside its band), else the staff above it. */
let lyDraw = null, drawEnd = 0;
scoreEl.addEventListener('pointerdown', e => {
  if (!staffOn() || e.button > 0 || e.target.closest('button, .stctx')) return;
  if (!stDraw && e.pointerType !== 'mouse') return;
  const pg = e.target.closest('.page'); if (!pg) return;
  const r = pg.getBoundingClientRect();
  lyDraw = { pg, n: +pg.dataset.p, y0: (e.clientY - r.top) / r.height, x0: (e.clientX - r.left) / r.width, cy: e.clientY, id: e.pointerId, el: null, armed: stDraw };
  e.preventDefault();
});
scoreEl.addEventListener('pointermove', e => {
  const d = lyDraw; if (!d || e.pointerId !== d.id) return;
  if (!d.el && Math.abs(e.clientY - d.cy) < 6) return;
  e.preventDefault();
  const r = d.pg.getBoundingClientRect(), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), c = cropOf(piece.score, d.n);
  if (!d.el) { d.el = h('div', { class: 'lydraft' }); d.pg.append(d.el); try { d.pg.setPointerCapture(e.pointerId); } catch {} }
  d.y1 = y; d.x1 = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  // Narrower than most of the width: the box covers only that stretch (words for some voices later in the system).
  const [xa, xb] = lyDrawX(d, c);
  Object.assign(d.el.style, { left: xa * 100 + '%', right: (1 - xb) * 100 + '%', top: Math.min(d.y0, y) * 100 + '%', height: Math.abs(y - d.y0) * 100 + '%' });
});
const lyDrawDrop = e => {
  const d = lyDraw; if (!d || e.pointerId !== d.id) return;
  lyDraw = null; d.el?.remove();
  // In draw mode a tap without a drag puts the mode away again.
  if (!d.el && d.armed && e.type === 'pointerup') { stDraw = false; drawEnd = Date.now(); renderStaves(); return; }
  if (!d.el || e.type === 'pointercancel') return;
  drawEnd = Date.now();
  const y = r3(Math.min(d.y0, d.y1)), hh = r3(Math.abs(d.y1 - d.y0));
  if (hh >= 0.005) addDrawnLine(d.n, y, hh, lyDrawX(d, cropOf(piece.score, d.n)));
};
function lyDrawX(d, c) {
  const a = Math.max(c.l, Math.min(d.x0, d.x1 ?? d.x0)), b = Math.min(c.r, Math.max(d.x0, d.x1 ?? d.x0));
  return b - a < (c.r - c.l) * 0.8 && b - a > 0.03 ? [r3(a), r3(b)] : [c.l, c.r];
}
scoreEl.addEventListener('pointerup', lyDrawDrop); scoreEl.addEventListener('pointercancel', lyDrawDrop);
function addDrawnLine(n, y, hh, xs) {
  const mid = y + hh / 2, sy = systemAt(piece.score, n, mid);
  if (!sy) { toast(tx('No staves near this line. Detect or add staves first, then draw the box.'), 4000); return; }
  const si = pageSystems(piece.score, n).indexOf(sy), st = sy.staves;
  // Inside a staff's band: that staff's words; outside all of them: the whole system's (same rule as lyResort).
  const k = st.findIndex(s => mid >= s.y && mid <= s.y + s.h);
  stDraw = false;
  const c = cropOf(piece.score, n), line = { y, h: hh, ...(xs && xs[0] > c.l + 0.006 && { x0: xs[0] }), ...(xs && xs[1] < c.r - 0.006 && { x1: xs[1] }) }, tilt = st[k]?.sk || st.find(s => s.sk)?.sk;
  if (tilt) line.sk = tilt;
  const to = k < 0 ? '' : k;
  editStaff(n, si, (list, sy) => { const s = to === '' ? sy : list[k]; s.ly = [...(s.ly || []), line].sort((a, b) => a.y - b.y); stSel = { n, si, k: to, j: s.ly.indexOf(line) }; });
  suggestWords();
  toast(to === '' ? tx('Line of text added for the whole system. Tap it again to set who sings it.') : tx('Line of text added to staff {n}. Tap it again to set who sings it and whose words they are.', { n: k + 1 }), 4000);
}
$('#tabRow').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) setTab(b.dataset.tab === activeTab() ? null : b.dataset.tab); });
$('#ctxLockBtn').onclick = e => {
  const v = pageInView(); if (!v) return;
  const all = [...scoreEl.querySelectorAll('.page')].map(pg => +pg.dataset.p), last = v.n === Math.max(...all);
  if (all.length < 2) return toggleLock(v.n);
  const set = on => [
    [tx(on ? 'Lock page {n}' : 'Unlock page {n}', { n: v.n + 1 }), () => { if (pageLocked(v.n) !== on) toggleLock(v.n); }],
    ...(v.n > 0 && !last ? [[tx(on ? 'Lock from here down' : 'Unlock from here down'), () => lockFrom(v.n, on)]] : []),
    [tx(on ? 'Lock all pages' : 'Unlock all pages'), () => lockFrom(0, on)]];
  // The other way round for all pages too, when some of them are in that state.
  const on = !pageLocked(v.n), other = all.some(n => pageLocked(n) === on) ? [set(!on).at(-1)] : [];
  toolMenu(e.currentTarget, [...set(on), ...other]);
};
// Finding bar numbers changes little (staves, voices and text lines stay), so a locked page only asks for a second tap.
let barArm = null;   // { pages, timer } while waiting for it
function disarmBars() { clearTimeout(barArm?.timer); barArm = null; const b = $('#barDetectBtn'); b.classList.remove('armed'); setTool(b, tx('Detect') + (pageNums().length > 1 ? ' ▾' : ''), 'wand', tx('Detect bar numbers')); }
function runBars(every) {
  const locked = every.filter(n => pageSystems(piece.score, n).length && pageLocked(n)).length;
  if (!locked) return detectBars(every);
  barArm = { pages: every, timer: setTimeout(disarmBars, 6000) };
  const b = $('#barDetectBtn'); b.classList.add('armed'); setTool(b, tx('Locked: tap again'), 'lock', tx('Locked: tap again'));
  toast(every.length > 1 ? txn('{n} pages are locked. Tap again to find their bar numbers anyway; staves and text lines stay as they are.', locked) : tx('Page {n} is locked. Tap again to find its bar numbers anyway; staves and text lines stay as they are.', { n: every[0] + 1 }), 5500);
}
$('#barDetectBtn').onclick = e => {
  if (barArm) { const { pages } = barArm; disarmBars(); return detectBars(pages, true); }
  const v = pageInView(); if (!v) return;
  if (pageNums().length < 2) return runBars([v.n]);
  toolMenu(e.currentTarget, pageRanges(v, runBars));
};
$('#barOffBtn').onclick = () => { if (barSel) { barSel = null; renderStaves(); } else uncountedBars(); };
// Point preview (dashed markers on each staff): of the selected point, of every point, or off; remembered on this
// device. The system highlight stays.
$('#ptPrevBtn').onclick = e => {
  const all = ptPrevAll(), one = !all && ls.get('ptPreview', true);
  const set = (o, al) => () => { ls.set('ptPreview', o); ls.set('ptPrevAll', al); syncPtPrev(); if (piece) renderDots(); };
  toolMenu(e.currentTarget, [[tx('Selected point'), set(true, false), one], [tx('All points'), set(true, true), all], [tx('Off'), set(false, false), !all && !one]]);
};
function syncPtPrev() {
  setTool($('#ptPrevBtn'), tx('Preview') + ' ▾');
}
syncPtPrev();
$('#ptFullBtn').onclick = () => { pdfFull = !pdfFull; syncPdfBar(); };
$('#stDetectBtn').onclick = e => {
  if (stSel && stSel.j == null && stSelEl()) return redetectSystem(stSel.n, stSel.si);
  const v = pageInView(); if (!v) return;
  const run = every => detectStaves(every, every.length === 1);
  if (pageNums().length < 2) return run([v.n]);
  toolMenu(e.currentTarget, pageRanges(v, run, detectTry.has(piece.id + ':' + v.n) ? tx('This page again ({n})', { n: v.n + 1 }) : null));
};
$('#stShowBtn').onclick = e => toolMenu(e.currentTarget, [['clef', tx('Staff labels')], ['lyr', tx('Lyrics labels')], ['bars', tx('Bar numbers')]]
  .map(([k, l]) => [l, () => { ls.set('stShow.' + k, !stShow(k)); syncPdfBar(); }, stShow(k), true]));
// Page › the list of pages with their locks; a tap jumps there.
function jumpPage(n) {
  const pg = scoreEl.querySelector(`.page[data-p="${n}"]`); if (!pg) return;
  lastUserScroll = Date.now(); main.scrollTop += pg.getBoundingClientRect().top - main.getBoundingClientRect().top - 4; updatePointCtx();
}
$('#ctxPagesBtn').onclick = e => {
  const v = pageInView(); if (!v) return;
  const nums = pageNums(), free = nums.filter(n => !pageLocked(n) && n !== v.n), next = free.find(n => n > v.n) ?? free[0];
  const row = n => { const s = h('span', { class: 'pgrow' + (pageLocked(n) ? ' lk' : '') }); s.innerHTML = `<svg class="ti" aria-hidden="true"><use href="#i-${pageLocked(n) ? 'lock' : 'unlock'}"/></svg>`; s.append(tx('Page {n}', { n: n + 1 }), h('small', {}, pageLocked(n) ? tx('locked') : tx('unlocked'))); return s; };
  toolMenu(e.currentTarget, [...(next != null ? [[tx('Next unlocked: page {n}', { n: next + 1 }), () => jumpPage(next)]] : []), ...nums.map(n => [row(n), () => jumpPage(n), n === v.n])]);
};
// This page / From this page on / All pages, for tools that can work on a range: fn(pages).
function pageRanges(v, fn, one, all = tx('All pages')) {
  const nums = pageNums(), on = nums.filter(n => n >= v.n);
  return [[one || tx('This page ({n})', { n: v.n + 1 }), () => fn([v.n])],
    ...(v.n > 0 && on.length > 1 ? [[tx('From this page on'), () => fn(on)]] : []), [all, () => fn(nums)]];
}
$('#stHandlesBtn').onclick = () => { ls.set('stHandles', !stHandles()); renderStaves(); };
// ⋮ menu of the score toolbar: the tools needed now and then. Those that work on the systems show them first.
$('#ptMoreBtn').onclick = e => {
  const sys = fn => () => { if (!staffOn()) setTab('systems'); fn(); };
  const items = [
    [tx('Draw a text box'), sys(() => { stDraw = true; stSel = null; renderStaves(); })],
    [tx('Add staves'), sys(addStaves)]
  ];
  const sel = stSel && stSel.j == null && piece.score.systems?.[stSel.n]?.[stSel.si];
  if (sel) {
    const cnt = sel.staves.length, others = Object.values(piece.score.systems).flat().filter(sy => sy.staves.length === cnt).length - 1;
    if (others > 0) { const { n, si } = stSel; items.push([txn('Same voices on {n} other systems like this one', others), () => copyVoices(n, si)]); }
  }
  items.push([tx('Margins'), () => { staffEdit = false; setMode('margins'); }]);
  toolMenu(e.currentTarget, items);
};
function toolMenu(btn, items) {
  if ($('#toolMenu')) return closeToolMenu();
  const m = h('div', { class: 'pl-menu', role: 'menu', id: 'toolMenu' },
    // [label, fn, on, multi]: on true/false = a choice of several (ticked when on); multi = each ticked by itself, the menu stays open.
    items.map(([label, fn, on, multi]) => h('button', { class: 'pl-mi' + (on ? ' on' : ''), role: on == null ? 'menuitem' : multi ? 'menuitemcheckbox' : 'menuitemradio', ...(on != null && { 'aria-checked': String(!!on) }),
      onclick: e => { if (multi) { const b = e.currentTarget; b.setAttribute('aria-checked', String(b.classList.toggle('on'))); } else closeToolMenu(); fn(); } }, label)));
  if (items.length > 8) m.style.maxHeight = '60vh';
  document.body.append(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + 4 + mh > innerHeight - 8 && r.top - 4 - mh >= 8 ? r.top - 4 - mh : Math.max(8, Math.min(r.bottom + 4, innerHeight - mh - 8))) + 'px';
  btn.setAttribute('aria-expanded', 'true'); toolMenu.btn = btn;
  setTimeout(() => { document.addEventListener('pointerdown', toolOutside, true); document.addEventListener('keydown', toolEsc); }, 0);
  (m.querySelector('button.on') || m.querySelector('button')).focus({ preventScroll: true });
}
/* Dan 2026-12-21: who sings a line of text (or a section of a split line), set right on the page: tapping the box's
   label (or a section's chip, or Sung by) turns its tool bar into a row of voice toggles. S A T B add or take away one
   voice and keep the row open; All, S+A, T+B and the other mixes used in this piece close it. */
let lyBar = null;   // { l: the line, sec }: kept while the line moves to another owner (band trimmed)
function partsBar(n, si, k, j, sec = 0) { stSel = { n, si, k, j }; lyBar = { l: lyLine(n, si, k, j)[1], sec }; renderStaves(); }
// Mixes of voices used in this piece: on its lines of text (boxes) and as part tags in the text ([S+A+T] …).
function usedMixes() {
  const set = new Set(['SA', 'TB']);
  for (const list of Object.values(piece.score.systems || {})) for (const sy of list) for (const o of lyAll(sy)) for (const p of [o.l.ps, ...(o.l.sp || []).map(x => x.ps)]) if (p && p.length > 1 && p !== 'SATB') set.add(p);
  try { const lv = viewsOf(piece).lv; if (lv) for (const p of lyricModel(lv.score).lineParts || []) if (p && p.length > 1 && p !== 'SATB') set.add(normParts(p)); } catch {}
  return [...set].sort((a, b) => a.length - b.length || 'SATB'.indexOf(a[0]) - 'SATB'.indexOf(b[0]));
}
function partsBarItems(sy, el, c) {
  const { n, si, k, j } = stSel, secs = lySecs(sy, k, el, c), S = secs[Math.min(lyBar.sec, secs.length - 1)], cur = S.auto ? null : S.ps || '';
  // Dan: once a voice is picked, everything open for the box closes (the box is let go too).
  const close = () => { lyBar = null; stSel = null; };
  const tg = (label, on, fn, aria) => h('button', { type: 'button', class: 'btn tog', 'aria-pressed': String(!!on), ...(aria && { 'aria-label': aria, title: aria }), onclick: e => { e.stopPropagation(); fn(); } }, label);
  return [
    secs.length > 1 ? h('span', { class: 'small muted', style: 'align-self:center;padding:0 4px' }, S.i ? tx('After split {n}', { n: S.i }) : tx('Start')) : null,
    S.i === 0 ? tg(tx('Auto'), cur == null, () => { close(); setLyParts(n, si, k, j, 0, null); }, k === '' ? tx('Automatic: {parts}', { parts: lyPN(autoParts(sy, k, el)) }) : tx('Like its staff: {parts}', { parts: lyPN(autoParts(sy, k, el)) })) : null,
    // The voices singing it now (Automatic ones too) are pressed; a tap adds or takes away one.
    ...'SATB'.split('').map(v => tg(v, (S.ps || '').includes(v), () => { const base = S.ps || '', nx = normParts(base.includes(v) ? base.replace(v, '') : base + v); setLyParts(n, si, k, j, S.i, nx); }, partNameT(v))),
    tg(tx('All'), cur === 'SATB', () => { close(); setLyParts(n, si, k, j, S.i, 'SATB'); }),
    ...usedMixes().map(p => tg(lyPN(p), cur === p, () => { close(); setLyParts(n, si, k, j, S.i, p); })),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('All settings of this line'), title: tx('All settings of this line'), onclick: e => { e.stopPropagation(); close(); lyricLineSheet(n, si, k, j, S.i); } }, '⋯'),
    h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Done'), title: tx('Done'), onclick: e => { e.stopPropagation(); close(); renderStaves(); } }, '✓')].filter(Boolean);
}
function toolOutside(e) { if (!e.target.closest('#toolMenu') && !toolMenu.btn?.contains(e.target)) closeToolMenu(); }
function toolEsc(e) { if (e.key === 'Escape') closeToolMenu(); }
function closeToolMenu() {
  $('#toolMenu')?.remove(); toolMenu.btn?.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', toolOutside, true); document.removeEventListener('keydown', toolEsc);
}
// Detection only guesses kinds and voices: fix one system, then give every system with as many staves the same.
function copyVoices(n, si) {
  const src = piece.score.systems?.[n]?.[si]; if (!src) return;
  const kinds = src.staves.map(s => ({ c: staffKind(s), p: s.p, dv: s.dv })); let m = 0;
  editSystems(all => { for (const sy of Object.values(all).flat()) if (sy !== src && sy.staves.length === kinds.length) { sy.staves.forEach((s, i) => { Object.assign(s, kinds[i]); if (!s.dv) delete s.dv; }); m++; } });
  toast(txn('Kinds and voices copied to {n} systems.', m));
}
// Re-detect one system: what detection finds where it is replaces it (kinds and voices kept when the staff count
// matches). Looser settings are tried only when the strict ones find nothing there.
// Re-detecting keeps the kinds and voices a system had (set by hand, or copied), but only from a system laid out
// the same way: as many bands, piano bands in the same places. An old wrong detection (five staves read as five
// trebles) must not pass its labels on to the right one (S A T B + piano, also five bands).
function keepVoices(sy, o) {
  if (!o || o.staves.length !== sy.staves.length || sy.staves.some((s, i) => (s.c === 'pf') !== (staffKind(o.staves[i]) === 'pf'))) return false;
  if (o.staves.every(x => !x.p && staffKind(x) === 'tr') && sy.staves.some(s => s.p)) return false;   // nothing set: the old guess for an odd count
  sy.staves.forEach((s, i) => { s.c = staffKind(o.staves[i]); s.p = o.staves[i].p; if (o.staves[i].dv) s.dv = o.staves[i].dv; });
  return true;
}
async function redetectSystem(n, si) {
  const old = piece.score.systems?.[n]?.[si]; if (!old) return;
  if (pageLocked(n)) return toast(tx('Page {n} is locked. Tap Page › Unlock first.', { n: n + 1 }));
  const btn = $('#stDetectBtn'); btn.disabled = true;
  try { await redetectIn(n, si, old); } finally { btn.disabled = false; }
}
async function redetectIn(n, si, old) {
  const t = sysTop(old), b = sysBot(old);
  // Systems found mostly inside where this one is (bands of neighbours touch it, so a small overlap does not count).
  const here = sy => Math.min(b, sysBot(sy)) - Math.max(t, sysTop(sy)) > 0.5 * Math.min(b - t, sysBot(sy) - sysTop(sy));
  let got = null;
  try {
    for (let lv = 0; lv < DETECT_LEVELS.length && !got; lv++) {
      const r = await systemsOf(n, lv); if (!r) break;
      const list = r.systems.map(sys => systemLayout(sys, r.H, r.sk, r.W)).filter(here);
      if (list.length) got = list;
    }
  } catch (e) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); return; }
  if (!got) { toast(tx('No staves found here. Adjust this system by hand.'), 4000); return; }
  if (piece.score.systems?.[n]?.[si] !== old) return;
  for (const sy of got) { keepVoices(sy, old); keepUncounted(sy, old.bars, old.nc); }
  stSel = null;
  // The new systems replace the picked one and any other old system they now cover (a system that was split in two,
  // or a stray staff from an earlier detection), so no old staves are left lying under the new ones.
  const covered = x => got.some(sy => Math.min(sysBot(x), sysBot(sy)) - Math.max(sysTop(x), sysTop(sy)) > 0.5 * (sysBot(x) - sysTop(x)));
  editSystems(all => { const list = all[n] || [], i = list.indexOf(old); if (i >= 0) { list.splice(i, 1, ...got); all[n] = list.filter(x => got.includes(x) || !covered(x)); } });
  const ni = pageSystems(piece.score, n).indexOf(got[0]);
  if (ni >= 0) { stSel = { n, si: ni, k: 0 }; renderStaves(); }
  toast(got.length === 1 ? tx('System detected again. Undo puts the old one back.') : txn('Found {n} systems here. Undo puts the old one back.', got.length), 4000);
}
// Add staves: a new system in the middle of the view, unless one is there already (then below the last one).
function addStaves() {
  const v = pageInView(); if (!v) return;
  const list = pageSystems(piece.score, v.n);
  let y = v.y;
  if (list.some(sy => y >= sysTop(sy) - 0.08 && y <= sysBot(sy) + 0.08)) y = list.length ? sysBot(list[list.length - 1]) + 0.1 : y;
  if (y > 0.92) return toast(tx('No room for more staves on this page. Move or remove one first.'));
  editSystems(all => { (all[v.n] = all[v.n] || []).push(defaultSystem(y)); });
}

/* Staff detection (experimental): render the page in grey, find runs of five evenly spaced long horizontal lines
   (staves), group staves joined by a line at their left end (the system's barline or brace) into systems, and lay
   out each system's staves. Kinds and voices are guessed from the number of staves. */
async function pageGray(n) {
  let cv;
  const e = pdfDoc?.find(t => +t.pg.dataset.p === n);
  if (e) {
    const page = await e.doc.getPage(e.n), vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1600 / vp1.width });
    cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: cx, viewport: vp }).promise;
  } else {
    const img = scoreEl.querySelector(`.page[data-p="${n}"] img`); if (!img?.naturalWidth) return null;
    const sc = Math.min(1, 1600 / img.naturalWidth);
    cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
  }
  const w = cv.width, hh = cv.height, px = cv.getContext('2d').getImageData(0, 0, w, hh).data, gray = new Uint8Array(w * hh);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
  return { gray, w, h: hh };
}
// Detection settings, strict to loose. "Try again" on a page steps through them: looser settings find faint,
// thin or slightly bent staff lines (scans), at the risk of taking other lines for staves. They only add systems.
const DETECT_LEVELS = [
  { ink: 150, row: 0.25, lo: 0.75, hi: 1.3, gap: 1 },
  { ink: 185, row: 0.16, lo: 0.65, hi: 1.45, gap: 2 },
  { ink: 215, row: 0.1, lo: 0.6, hi: 1.6, gap: 3 },
];
function findSystems(g, x0, x1, lv = DETECT_LEVELS[0]) {
  const { w, h: H } = g, span = x1 - x0, dark = new Uint8Array(g.gray.length);
  for (let j = 0; j < dark.length; j++) dark[j] = g.gray[j] < lv.ink ? 1 : 0;
  const at = (x, y) => y >= 0 && y < H && dark[y * w + x];
  const lines = [];
  for (let y = 0; y < H; y++) {
    // count only ink in runs at least 1.5% of the width long: staff lines are long runs, while packed noteheads and
    // chords between two lines are short ones that would otherwise blur neighbouring lines into one
    let c = 0, run = 0; const R = Math.max(8, Math.round(span * 0.015));
    for (let x = x0; x <= x1; x++) { if (x < x1 && dark[y * w + x]) run++; else { if (run >= R) c += run; run = 0; } }
    if (c > span * lv.row) { const l = lines[lines.length - 1]; if (l && l.e >= y - lv.gap) { l.e = y; l.n = Math.max(l.n, c); } else lines.push({ a: y, e: y, n: c }); }
  }
  // A wavy or tilted line on a scan can dip below the count for a row or two and come back: one line, not two.
  const thick = Math.max(6, Math.round(w * 0.0045));
  for (let i = lines.length - 1; i > 0; i--) if (lines[i].a - lines[i - 1].e <= 3 && lines[i].e - lines[i - 1].a < thick) { lines[i - 1].e = lines[i].e; lines[i - 1].n = Math.max(lines[i - 1].n, lines[i].n); lines.splice(i, 1); }
  lines.forEach(l => { l.c = (l.a + l.e) / 2; });
  const staves = [];
  // Five lines from i: the next four in a row, or else, skipping a stray row between two lines (a run of notes
  // or a beam that passed the count), lines at even steps from i.
  const fiveAt = i => {
    const L5 = [0, 1, 2, 3, 4].map(k => lines[i + k]), d = [1, 2, 3, 4].map(k => L5[k].c - L5[k - 1].c), md = [...d].sort((a, b) => a - b)[2];
    if (md >= 3 && md < H * 0.03 && d.every(v => v > md * lv.lo && v < md * lv.hi)) return { L5, md, next: i + 5 };
    for (let k = 1; k <= 3 && i + k < lines.length; k++) {
      const step = lines[i + k].c - lines[i].c; if (step < 6 || step >= H * 0.03) continue;
      const pick = [lines[i]]; let j = i + 1;
      while (pick.length < 5 && j < lines.length) {
        const want = pick[pick.length - 1].c + step, c = lines[j].c;
        if (Math.abs(c - want) <= step * 0.2) pick.push(lines[j]);
        else if (c > want + step * 0.2) break;
        j++;
      }
      if (pick.length === 5 && j - i <= 7) return { L5: pick, md: step, next: j };
    }
    return null;
  };
  for (let i = 0; i + 4 < lines.length;) {
    const f = fiveAt(i);
    // The ledger lines of many low or high notes in a row can look like a sixth line above the staff. When one more
    // line follows at the same step and the first is much shorter than the others, the staff starts one line later.
    if (f && f.next < lines.length) {
      const l = lines[f.next], long = Math.max(...f.L5.map(o => o.n));
      if (Math.abs(l.c - f.L5[4].c - f.md) <= f.md * 0.2 && f.L5[0].n < long * 0.6 && l.n > long * 0.8) { i++; continue; }
    }
    if (f) {
      const { L5, md } = f;
      const st = { t: L5[0].a, b: L5[4].e, sp: md, rows: L5.map(l => Math.round(l.c)) };
      // left end: the first column where at least four of the five lines are dark
      // (and still at x + 3 and x + 6, so specks and dotted scan edges left of the staff don't count)
      const on = x => st.rows.filter(r => at(x, r) || at(x, r - 1) || at(x, r + 1)).length >= 4;
      st.lx = x0; for (let x = x0; x < x1 - 6; x++) if (on(x) && on(x + 3) && on(x + 6)) { st.lx = x; break; }
      // cx: where the music starts after the clef, key and time signature (for "Point at each system start"): the
      // first column with ink between the lines (not the lines themselves) after a gap of at least one staff space.
      { const lineRow = new Uint8Array(st.b - st.t + 1); for (const l of L5) for (let y = l.a - 1; y <= l.e + 1; y++) if (y >= st.t && y <= st.b) lineRow[y - st.t] = 1;
        const inkAt = x => { let c = 0; for (let y = st.t; y <= st.b; y++) if (!lineRow[y - st.t] && dark[y * w + x]) c++; return c >= 2; };
        const from = Math.round(st.lx + md * 2.5), to = Math.min(x1 - 1, Math.round(st.lx + md * 18)), gap = Math.round(md * 0.7);
        st.cx = Math.min(x1 - 1, Math.round(st.lx + md * 4));
        for (let x = from, run = 0; x < to; x++) { if (!inkAt(x)) { run++; continue; } if (run >= gap) { st.cx = Math.max(x - run, x - Math.round(md * 0.8)); break; } run = 0; } }
      // barlines: thin columns dark over the whole height of the staff
      st.bars = []; for (let x = x0; x < x1; x++) {
        let c = 0; for (let y = st.t; y <= st.b; y++) c += dark[y * w + x];
        if (c >= (st.b - st.t + 1) * 0.95) { const l = st.bars[st.bars.length - 1]; if (l && l.e >= x - 1) l.e = x; else st.bars.push({ a: x, e: x }); }
      }
      st.bars = st.bars.filter(b => b.e - b.a <= md * 0.8).map(b => (b.a + b.e) / 2);
      staves.push(st); i = f.next;
    } else i++;
  }
  // Join staves into systems when a vertical line runs from one to the next: the system line at their left end,
  // or a barline drawn through both. (Barlines at the same places are no sign: pages often line up their bars.)
  // (On a page that was straightened, upright lines still lean by the tilt: see straighten.)
  const run = (A, B, x) => { let c = 0, n = 0; for (let y = A.b; y <= B.t; y++, n++) { const q = Math.round(x - (y - (A.b + B.t) / 2) * (g.tilt || 0)); if (at(q, y) || (q > 0 && at(q - 1, y)) || (q < w - 1 && at(q + 1, y))) c++; } return n ? c / n : 0; };
  const through = (A, B, x) => run(A, B, x) > 0.92;
  const joined = (A, B) => leftJoin(A, B) || A.bars.some(x => B.bars.some(y => Math.abs(x - y) <= 2) && through(A, B, Math.round(x)));
  const leftJoin = (A, B) => {
    if (Math.abs(A.lx - B.lx) > w * 0.03) return false;
    // the line can sit a little right of where the staff lines start (a bracket or brace drawn left of it)
    for (let x = Math.max(0, Math.min(A.lx, B.lx) - 6); x <= Math.min(w - 1, Math.max(A.lx, B.lx) + Math.max(8, Math.round(2 * Math.max(A.sp, B.sp)))); x++) {
      if (run(A, B, x) > 0.88) return true;
    }
    return false;
  };
  const systems = [];
  staves.forEach((st, i) => { if (i && joined(staves[i - 1], st)) systems[systems.length - 1].push(st); else systems.push([st]); });
  lyricCuts(systems, dark, w, H, x0, x1);
  for (const sys of systems) sys[0].edges = findBars(sys, dark, w, H, x0, x1, g.tilt || 0);
  return systems;
}
/* Barlines of one system: the page x (pixels, at the middle of the system's height) where each bar begins and ends:
   [start, end of bar 1, end of bar 2, …]. Choir scores mostly stop their barlines at each staff (the words are in
   between), so a barline is a thin upright line from a staff's top line to its bottom line, at the same x on the
   system's staves, or one that runs on through the gap to the next staff. A note's stem is told apart by the
   notehead, flag or beam stuck to it, or by sticking out of the staff without reaching the next one.
   Lines close together (double bar, repeat sign, final bar) count once; the line the system begins with is no bar end. */
function findBars(sys, dark, w, H, x0, x1, tilt) {
  const n = sys.length, F = sys[0], L = sys[n - 1], my = (F.t + L.b) / 2, sp = sys.reduce((s, A) => s + A.sp, 0) / n;
  // The page was straightened by moving columns up or down, so on a tilted scan upright lines still lean: X(x, y) is
  // where the line through x (at the system's middle) is at row y.
  const X = (x, y) => Math.round(x - (y - my) * tilt);
  const ink = (x, y) => x >= 0 && x < w && y >= 0 && y < H && dark[y * w + x];
  const near = (x, y) => ink(x, y) || ink(x - 1, y) || ink(x + 1, y);
  // How much of the way from row a to row b is inked along x.
  const cover = (x, a, b) => { let c = 0, m = 0; for (let y = a; y <= b; y++, m++) if (near(X(x, y), y)) c++; return m ? c / m : 1; };
  const marks = [];
  sys.forEach((A, k) => {
    const up = sys[k - 1], down = sys[k + 1], runs = [], half = Math.max(1, Math.round((A.b - A.t) / 4 * 0.2));
    for (let x = x0; x < x1; x++) if (cover(x, A.t, A.b) >= 0.94) { const r = runs[runs.length - 1]; if (r && r.e >= x - 1) r.e = x; else runs.push({ a: x, e: x }); }
    for (const r of runs) {
      if (r.e - r.a > sp * 1.1) continue;   // a block of ink (beams, a clef), no line
      const x = Math.round((r.a + r.e) / 2);
      // Stuck to it, between the staff lines: a notehead, flag, accidental or beam.
      let stuck = 0;
      for (const [d, from] of [[-1, r.a], [1, r.e]]) {
        let c = 0;
        for (let y = A.t; y <= A.b; y++) {
          if (A.rows.some(q => Math.abs(q - y) <= half)) continue;
          let on = 0; const m = Math.max(3, Math.round(sp * 0.45)); for (let i = 1; i <= m; i++) on += ink(X(from, y) + d * i, y);
          if (on >= m * 0.85) c++;
        }
        stuck = Math.max(stuck, c);
        // Digits of a time signature (4 over 4) make an upright line too, with ink beside it in most rows that is no
        // second line (as a double bar's is). Stricter near the start of the staff, where the time signature is.
        let busy = 0, rows = 0, second = false; const near1 = Math.round(sp * 0.9);
        for (let y = A.t; y <= A.b; y++) {
          if (A.rows.some(q => Math.abs(q - y) <= half)) continue;
          rows++; for (let i = 3; i <= near1; i++) if (ink(X(from, y) + d * i, y)) { busy++; break; }
        }
        if (busy > rows * (x < A.lx + sp * 16 ? 0.25 : 0.5)) { for (let i = 3; i <= near1 + 2 && !second; i++) second = cover(from + d * i, A.t, A.b) >= 0.94; if (!second) stuck = Infinity; }
      }
      // Sticking out: past the top or bottom line without running all the way to the next staff.
      const thru = down ? cover(x, A.b, down.t) > 0.94 : false, thruUp = up ? cover(x, up.b, A.t) > 0.94 : false, out = Math.max(3, Math.round(sp * 0.7));
      const over = (!thruUp && cover(x, A.t - out, A.t) > 0.8) || (!thru && cover(x, A.b, A.b + out) > 0.8);
      marks.push({ x, a: r.a, e: r.e, k, thru, clean: stuck <= sp * 0.3 && !over });
    }
  });
  // The same x on several staves is one line.
  marks.sort((p, q) => p.x - q.x);
  const groups = [];
  for (const m of marks) { const g = groups[groups.length - 1]; if (g && m.x - g.x <= Math.max(3, sp * 0.45)) { g.m.push(m); g.x = g.m.reduce((s, o) => s + o.x, 0) / g.m.length; } else groups.push({ x: m.x, m: [m] }); }
  const bars = groups.filter(g => {
    const on = new Set(g.m.map(m => m.k)), clean = new Set(g.m.filter(m => m.clean).map(m => m.k));
    if (n > 1 && g.m.some(m => m.thru && on.has(m.k + 1)) && clean.size) return true;
    return on.size >= Math.ceil(n * 0.75) && clean.size >= Math.ceil(n / 2);
  });
  // Where the staff lines begin and end.
  const mid = l => l.sort((p, q) => p - q)[l.length >> 1];
  const lines5 = (A, x) => A.rows.filter(r => ink(x, r) || ink(x, r - 1) || ink(x, r + 1)).length;
  const end = A => { let z = A.lx; for (let x = A.lx; x < x1 && x - z < sp * 3; x++) if (lines5(A, x) >= 4) z = x; return z; };   // specks past the staff's end don't count
  const begin = A => { let z = A.lx; for (let x = A.lx; x >= x0 && z - x < sp * 1.5; x--) if (lines5(A, x) >= 3) z = x; return A.lx - z > sp * 3 ? z : A.lx; };   // faint line ends
  const left = mid(sys.map(begin)), right = mid(sys.map(end));
  // Lines close together are one: a double bar, a repeat sign, the final bar.
  const merged = [];
  for (const g of bars) {
    if (g.x > right + sp * 1.2) continue;   // past the staff's end: the edge of the next page on a scan
    const p = merged[merged.length - 1];
    if (p && g.x - p.b <= sp * 1.6) p.b = g.x; else merged.push({ a: g.x, b: g.x });
  }
  // No bar ends at the system's own first line, nor in the clef, key and time signature (a repeat sign may follow them).
  const cx = Math.min(...sys.map(A => A.cx)), list = merged.filter(g => g.a > left + sp * 4 && g.a > cx + sp * 1.2).map(g => (g.a + g.b) / 2);
  // The last bar ends at the line at the end of the staff. Without a line there (a new key or time signature after
  // the last barline, or a page cut off) the staff's end closes it, if there is room for a bar.
  const z = list[list.length - 1];
  if (z != null && right - z < sp * 2) list[list.length - 1] = Math.max(z, Math.min(z, right));
  else if (z == null || right - z > sp * 7) list.push(right);
  return [left, ...list];
}
// Where to split between two staves (of one system, or the last staff of a system and the next system's first).
// The ink in the gap is cut into connected pieces. A piece touching a staff belongs to it (notes, stems, ledger
// lines, the clef, which reaches above the top line); a thin piece touching both is a barline or the system line
// and belongs to neither. Loose pieces are grouped into rows at blank rows: a row running across the width like a
// line of text is lyrics and goes with the staff above (choir scores put words under their staff); anything else
// goes to the nearer staff. The split is the row that leaves the least ink on the wrong side, in the middle of the
// widest such stretch, so a band never takes the next staff's clef or the notes above it.
// Returns cut (row to split at), endA (lowest ink of the upper staff), startB (highest ink of the lower staff).
function gapCut(dark, w, x0, x1, A, B) {
  const a = A.b + 1, n = B.t - a, span = x1 - x0, sp = (A.sp + B.sp) / 2;
  if (n < 2) return { cut: (A.b + B.t) / 2, endA: A.b, startB: B.t };
  const lab = new Int32Array(n * span), comps = [0], stack = [];
  const ink = (x, y) => dark[(a + y) * w + x0 + x];
  for (let y = 0; y < n; y++) for (let x = 0; x < span; x++) {
    const i = y * span + x; if (lab[i] || !ink(x, y)) continue;
    const c = { t: y, b: y, l: x, r: x, sy: 0, px: 0 }, id = comps.push(c) - 1;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop(), yy = (j / span) | 0, xx = j - yy * span;
      c.px++; c.sy += yy; if (yy < c.t) c.t = yy; if (yy > c.b) c.b = yy; if (xx < c.l) c.l = xx; if (xx > c.r) c.r = xx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny = yy + dy, nx = xx + dx; if (ny < 0 || ny >= n || nx < 0 || nx >= span) continue;
        const k = ny * span + nx; if (!lab[k] && ink(nx, ny)) { lab[k] = id; stack.push(k); }
      }
    }
  }
  // owner: 1 upper staff, 2 lower staff, 0 neither, -1 loose (decided by rows below)
  const reach = Math.max(2, sp * 0.6);
  for (let id = 1; id < comps.length; id++) {
    const c = comps[id], nearA = c.t <= reach, nearB = c.b >= n - 1 - reach;
    c.o = nearA && nearB ? (c.r - c.l <= sp * 1.5 ? 0 : (c.sy / c.px < n / 2 ? 1 : 2)) : nearA ? 1 : nearB ? 2 : -1;
  }
  const BINS = 48, bw = span / BINS, hA = new Float64Array(n), hB = new Float64Array(n), loose = new Float64Array(n), bins = new Uint8Array(n * BINS);
  for (let y = 0; y < n; y++) for (let x = 0; x < span; x++) {
    const id = lab[y * span + x]; if (!id) continue;
    const o = comps[id].o;
    if (o === 1) hA[y]++; else if (o === 2) hB[y]++; else if (o === -1) { loose[y]++; bins[y * BINS + Math.min(BINS - 1, (x / bw) | 0)] = 1; }
  }
  for (let y = 0; y < n;) {   // lines of words sit close together: only a blank row splits
    if (!loose[y]) { y++; continue; }
    let e = y; while (e + 1 < n && loose[e + 1]) e++;
    const on = new Uint8Array(BINS); for (let k = y; k <= e; k++) for (let q = 0; q < BINS; q++) if (bins[k * BINS + q]) on[q] = 1;
    const text = on.reduce((s, v) => s + v, 0) / BINS > 0.3 && e - y <= sp * 3, up = text || y < n - 1 - e, h = up ? hA : hB;
    for (let k = y; k <= e; k++) h[k] += loose[k];
    y = e + 1;
  }
  // cost(c): ink of the upper staff at rows >= c plus ink of the lower staff at rows < c
  let below = hA.reduce((s, v) => s + v, 0), above = 0, best = Infinity, run = [0, 0], cur = -1;
  for (let c = 0; c <= n; c++) {
    if (c) { below -= hA[c - 1]; above += hB[c - 1]; }
    const v = below + above;
    if (v < best) { best = v; run = [c, c]; cur = c; }
    else if (v === best) { if (cur < 0) cur = c; if (c - cur > run[1] - run[0]) run = [cur, c]; }
    else cur = -1;
  }
  let endA = -1, startB = n; for (let y = 0; y < n; y++) { if (hA[y]) endA = y; if (hB[y] && startB === n) startB = y; }
  return { cut: a + (run[0] + run[1]) / 2, endA: a + endA, startB: a + startB };
}
// Split points for a page: st.cut between staves of a system; between systems the last staff gets st.down (split)
// and st.low (bottom of its own ink), the next system's first staff st.up and st.high (top of its own ink).
// The page's last staff: st.low = bottom of its words below.
function lyricCuts(systems, dark, w, H, x0, x1) {
  const span = x1 - x0, BINS = 48, bw = span / BINS;
  const blocks = (a, e, sp) => {   // ink blocks in rows a..e; blank runs shorter than a quarter of a space don't split
    const out = [], quiet = Math.max(2, span * 0.002), join = Math.max(1, Math.round(sp / 4));
    // Lines running down through the whole gap (the system's barline or bracket, barlines between choir staves)
    // don't count as ink, or the gap would never be blank between its lines of words.
    const thru = new Uint8Array(x1 - x0), n = e - a + 1;
    if (n > 0) for (let x = x0; x < x1; x++) { let c = 0; for (let y = a; y <= e; y++) c += dark[y * w + x]; thru[x - x0] = c > n * 0.6; }
    const ink = y => { let c = 0; for (let x = x0; x < x1; x++) if (!thru[x - x0]) c += dark[y * w + x]; return c; };
    for (let y = a; y <= e; y++) {
      if (ink(y) <= quiet) continue;
      const l = out[out.length - 1]; if (l && y - l.e <= join) l.e = y; else out.push({ a: y, e: y });
    }
    for (const b of out) {   // text line: ink spread over many columns of the width
      const bins = new Uint8Array(BINS);
      for (let y = b.a; y <= b.e; y++) for (let x = x0; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1;
      b.text = bins.reduce((s, v) => s + v, 0) / BINS > 0.3 && b.e - b.a <= sp * 3;
    }
    return out;
  };
  // Lines of words in rows a..e: rows whose ink spreads over at least half the width (the letters' middle part;
  // notes, stems, beams and hairpins cover far less), joined into runs and grown by the parts of the letters that
  // reach up and down. Returns [{ a, e }] top to bottom (rows of the page as read).
  const textLines = (a, e, sp, lx, staffBelow, near, nearCov = 0.3) => {
    const n = e - a + 1; if (n < 3) return [];
    const thru = new Uint8Array(x1 - x0);
    for (let x = x0; x < x1; x++) { let c = 0; for (let y = a; y <= e; y++) c += dark[y * w + x]; thru[x - x0] = c > n * 0.6; }
    const cov = new Float32Array(n);
    for (let y = a; y <= e; y++) { const bins = new Uint8Array(BINS); for (let x = x0; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1; cov[y - a] = bins.reduce((s, v) => s + v, 0) / BINS; }
    const runsAt = lim => {
      const runs = [];
      for (let i = 0; i < n; i++) {
        if (cov[i] < lim) continue;
        const l = runs[runs.length - 1]; if (l && i - l.e <= 2) l.e = i; else runs.push({ a: i, e: i });
      }
      return runs;
    };
    // near: where the other staves of the system have their words (rows below the staff). A line of words only partly
    // across (a phrase ends early, or starts after rests) is looked for there only: rows with ink over nearCov of the
    // width, as tall as letters, starting within a space of the others' line.
    let runs = runsAt(0.5), minCore = sp * 0.4;
    if (near != null) {
      runs = runsAt(nearCov).filter(r => near === 'any' || Math.abs(r.a - near) <= sp); minCore = sp * 0.6;
      if (near === 'any') near = -1e9;   // no lone-word search without a place to look
      // Still nothing: a lone word or two ("Yes!") there, ink with blank rows above and below, as tall as letters.
      if (!runs.some(r => r.e - r.a + 1 >= minCore && r.e - r.a + 1 <= sp * 2.5)) {
        for (let i = 0; i < n; i++) {
          const inked = k => cov[k] > 1.5 / BINS;   // a speck in one column (scan dust) is still a blank row
          if (!inked(i) || (i && inked(i - 1))) continue;
          let j = i; while (j + 1 < n && inked(j + 1)) j++;
          const hh = j - i + 1;
          if (Math.abs(i - near) <= sp && i >= sp * 0.7 && hh >= sp * 0.6 && hh <= sp * 2.5 && n - 1 - j >= sp * 0.6) { runs = [{ a: i, e: j }]; minCore = 1; break; }
        }
      }
    }
    const out = [];
    for (const r of runs) {
      const core = r.e - r.a + 1; if (core < minCore || core > sp * 2.5 || r.a < sp * 0.7) continue;   // too near the staff: notes hanging below it
      if (staffBelow && n - 1 - r.e < sp * 0.6) continue;   // sitting on the next staff: its notes above the top line (chords)
      let t = r.a, b = r.e;
      while (t > 0 && r.a - t < core * 0.8 && cov[t - 1] >= 0.12 && !(out.length && t - 1 <= out[out.length - 1].e - a)) t--;
      while (b < n - 1 && b - r.e < core * 0.7 && cov[b + 1] >= 0.12) b++;
      let cv = 0; for (let i = r.a; i <= r.e; i++) cv = Math.max(cv, cov[i]);
      out.push({ a: a + t, e: a + b, cv });
    }
    // Sparse lines (long notes: a few words spread out, "Sta - la so - bi"): a strip of ink with blank rows above
    // and below, clear of both staves, as tall as text, made of at least three separate pieces across the width.
    // Notes hanging off a staff join it through their stems, so they never stand free like this. Columns left of
    // where the music starts (names, brackets, the next staff's clef reaching up) don't count.
    const xs = Math.min(x1 - 1, Math.max(x0, Math.round((lx ?? x0) + sp * 4)));
    const quiet = Math.max(2, (x1 - x0) * 0.002), inkRow = y => { let c = 0; for (let x = xs; x < x1; x++) if (!thru[x - x0]) c += dark[y * w + x]; return c; };
    const strips = [];
    for (let y = a; y <= e; y++) { if (inkRow(y) <= quiet) continue; const l = strips[strips.length - 1]; if (l && y - l.e <= 1) l.e = y; else strips.push({ a: y, e: y }); }
    for (const st of strips) {
      const hh = st.e - st.a + 1;
      if (hh < sp * 0.6 || hh > sp * 2.5 || st.a - a < sp * 0.7 || e - st.e < sp * 0.3) continue;
      if (out.some(o => o.a <= st.e && o.e >= st.a)) continue;
      const bins = new Uint8Array(BINS);
      for (let y = st.a; y <= st.e; y++) for (let x = xs; x < x1; x++) if (dark[y * w + x] && !thru[x - x0]) bins[Math.min(BINS - 1, ((x - x0) / bw) | 0)] = 1;
      let on = 0, pieces = 0; for (let q = 0; q < BINS; q++) if (bins[q]) { on++; if (!q || !bins[q - 1]) pieces++; }
      if (on / BINS >= 0.12 && pieces >= 3) { let cv = 0; for (let y = st.a; y <= st.e; y++) cv = Math.max(cv, cov[y - a]); out.push({ a: st.a, e: st.e, cv }); }
    }
    out.sort((p, q) => p.a - q.a);
    // A little room around each line (letters without ascenders or descenders sit tight), short of its neighbours.
    const pad = Math.max(1, Math.round(sp * 0.25));
    out.forEach((l, i) => { l.a = Math.max(a, i ? Math.max(out[i - 1].e + 1, l.a - pad) : l.a - pad); l.e = Math.min(e, out[i + 1] ? Math.min(out[i + 1].a - 1, l.e + pad) : l.e + pad); });
    for (let i = 1; i < out.length; i++) if (out[i].a <= out[i - 1].e) out[i].a = out[i - 1].e + 1;   // touching lines
    // Where the words (syllables) of each line are across the page: ink pieces split at gaps wider than a third of
    // half a staff space; thin flat pieces (hyphens, extender lines) and anything left of the music are left out.
    // w = [[left, right], …] in pixels.
    for (const l of out) {
      const lh = l.e - l.a + 1, gapPx = Math.max(3, Math.round(sp * 0.4)), col = new Uint16Array(x1 - x0);
      const ya = l.a + Math.round(lh * 0.3), ye = l.e - Math.round(lh * 0.3);   // the letters' middle: tails and accents don't bridge words
      for (let x = xs; x < x1; x++) if (!thru[x - x0]) { let c = 0; for (let y = ya; y <= ye; y++) c += dark[y * w + x]; col[x - x0] = c; }
      const ws = []; let cur = null;
      for (let i = 0; i < col.length; i++) { if (!col[i]) continue; if (cur && i - cur[1] <= gapPx) cur[1] = i; else { cur = [i, i]; ws.push(cur); } }
      l.w = ws.filter(([p, q]) => {
        let top = l.e, bot = l.a;
        for (let y = l.a; y <= l.e; y++) for (let x = x0 + p; x <= x0 + q; x++) if (dark[y * w + x]) { if (y < top) top = y; if (y > bot) bot = y; break; }
        return bot - top + 1 > lh * 0.3;
      }).map(([p, q]) => [x0 + p, x0 + q]);
    }
    // Syllables are a few spaces wide; a row of beamed notes reads as "words" ten spaces wide. Drop such lines.
    return out.filter(l => { const ws = l.w.map(([p, q]) => q - p).sort((p, q) => p - q); return ws.length < 3 || ws[ws.length >> 1] <= sp * 7; });
  };
  const touch = (b, row, sp) => Math.min(Math.abs(b.a - row), Math.abs(b.e - row)) <= sp * 0.6;
  systems.forEach((sys, si) => {
    sys.forEach((A, i) => {
      const B = sys[i + 1]; if (!B) return;
      A.cut = gapCut(dark, w, x0, x1, A, B).cut;
      // Its lyrics: lines of text under A (one per verse); the split stays below them.
      const ly = textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true);
      if (ly.length) { A.lyr = ly; const e = ly[ly.length - 1].e; if (!(A.cut > e)) A.cut = Math.min(B.t - 1, e + Math.max(1, Math.min(A.sp * 0.6, (B.t - e) / 2))); }
    });
    // No words found anywhere in the system: they may start after some bars' rest, so they cross less than half the
    // width. Look again with 20%; lines at the same height under at least two staves are words.
    const setLy = (A, B, ly) => { A.lyr = ly; const e = ly[ly.length - 1].e; if (!(A.cut > e)) A.cut = Math.min(B.t - 1, e + Math.max(1, Math.min(A.sp * 0.6, (B.t - e) / 2))); };
    const pfGap = i => (sys.length === 3 || sys.length === 6) && i === sys.length - 2;   // inside the piano's grand staff (guessStaves)
    if (sys.length > 2 && !sys.some(A => A.lyr)) {
      const cand = sys.map((A, i) => { const B = sys[i + 1]; return B && !pfGap(i) ? textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true, 'any', 0.2) : []; });
      const offs = cand.flatMap((ly, i) => ly.length ? [ly[0].a - sys[i].b] : []).sort((p, q) => p - q), mid = offs[offs.length >> 1];
      const ok = i => cand[i].length && Math.abs(cand[i][0].a - sys[i].b - mid) <= sys[i].sp;
      if (cand.filter((_, i) => ok(i)).length >= 2) sys.forEach((A, i) => { if (ok(i)) setLy(A, sys[i + 1], cand[i]); });
    }
    // A staff with no words found while others of the system have some: look again, less strictly, where theirs are
    // (a voice whose line stops early, "year! ___  Oo ___", or a system whose words start after some bars' rest).
    const sib = sys.filter(A => A.lyr?.[0].cv), at = sib.map(A => A.lyr[0].a - A.b - 1 + Math.round(A.sp * 0.25)).sort((p, q) => p - q);
    const cvs = sib.map(A => A.lyr[0].cv).sort((p, q) => p - q), nearCov = Math.max(0.03, Math.min(0.3, cvs[cvs.length >> 1] * 0.6));   // one short word ("Yes!") covers little
    if (sib.length) sys.forEach((A, i) => {
      const B = sys[i + 1]; if (!B || A.lyr || pfGap(i)) return;
      const ly = textLines(A.b + 1, B.t - 1, A.sp, Math.max(A.lx, B.lx), true, at[at.length >> 1], nearCov);
      if (ly.length) { A.lyr = ly; const e = ly[ly.length - 1].e; if (!(A.cut > e)) A.cut = Math.min(B.t - 1, e + Math.max(1, Math.min(A.sp * 0.6, (B.t - e) / 2))); }
    });
    const L = sys[sys.length - 1], N = systems[si + 1]?.[0];
    // Lyrics under a system's last staff: text lines that follow on from it (each within 5 spaces of the one above).
    const lastLy = (lim, stop, staffBelow) => { const ly = []; let end = L.b; for (const t of textLines(L.b + 1, lim, L.sp, L.lx, staffBelow)) { if (t.a - end > L.sp * 5 || t.e >= stop) break; ly.push(t); end = t.e; } if (ly.length) { L.lyr = ly; L.lyrBelow = true; } return end; };
    if (N) {
      const g = gapCut(dark, w, x0, x1, L, N);
      L.down = g.cut; N.up = g.cut;
      if (g.endA > L.b) L.low = g.endA;
      if (g.startB < N.t) N.high = g.startB;
      lastLy(N.t - 1, g.cut, true);
      return;
    }
    const lim = Math.min(H - 1, L.b + L.sp * 12);
    let low = L.b;
    for (const b of blocks(L.b + 1, lim, L.sp)) {
      if (touch(b, low, L.sp) || (b.text && b.a - low <= L.sp * 4)) low = b.e; else break;
    }
    low = Math.max(low, lastLy(lim, H));
    if (low > L.b) L.low = low;
  });
}
// Guess kind and voices from the number of staves in a system.
function guessStaves(n) {
  const G = { 1: [['tr', 'SATB']], 2: [['tr', 'SA'], ['ba', 'TB']], 3: [['tr', 'SATB'], ['pf', '']], 4: [['tr', 'S'], ['tr', 'A'], ['tr', 'T'], ['ba', 'B']], 6: [['tr', 'S'], ['tr', 'A'], ['tr', 'T'], ['ba', 'B'], ['pf', '']] };
  return G[n] || Array.from({ length: n }, () => ['tr', '']);
}
// One detected system as staff bands (fractions of the page height).
function systemLayout(sys, H, sk, W) {
  const sy = staffLayout(sys, H, sk, W);
  if (W && sys[0].edges?.length > 1) sy.bars = sys[0].edges.map(x => r3(x / W));
  return sy;
}
function staffLayout(sys, H, sk, W) {
  // A line of text as stored: top and height (page height fractions), and its words' left and right edges (page width).
  // On a tilted scan the line keeps its true height and carries the tilt (sk, as on staves) instead of growing to cover it.
  const lyOut = l => ({ y: r3(l.a / H), h: r3((l.e - l.a + 1) / H), ...(W && l.w?.length && { w: l.w.map(([p, q]) => [r3(p / W), r3(q / W)]) }), ...(sk && { sk }) });
  // Two staves with no words under either: a piano part (grand staff), not S+A and T+B.
  const kinds = sys.length === 2 && !sys.some(x => x.lyr?.length) ? [['pf', '']] : guessStaves(sys.length), out = [];
  let i = 0;
  for (const [c, p] of kinds) {
    const parts = c === 'pf' ? sys.slice(i, i + 2) : [sys[i]]; i += parts.length;
    const A = parts[0], B = parts[parts.length - 1], prev = sys[sys.indexOf(A) - 1], next = sys[sys.indexOf(B) + 1];
    let t = A.t - A.sp * 3.5, b = B.b + B.sp * 3.5;   // room for notes and ledger lines above and below
    // Between staves: split where the words below the upper staff end (lyricCuts), else halfway.
    // Between systems: cover the staff's own notes and words, but never past the split (gapCut).
    if (prev) t = prev.cut ?? (prev.b + A.t) / 2;
    else { if (A.high != null) t = Math.min(t, A.high - A.sp * 0.5); if (A.up != null) t = Math.max(t, A.up); }
    if (next) b = B.cut ?? (B.b + next.t) / 2;
    else { if (B.low != null) b = Math.max(b, B.low + B.sp * 0.8); if (B.down != null) b = Math.min(b, B.down); }
    const y = Math.max(0, t / H);
    // l: where the staff lines are inside the band: [offset from y, height] (page fractions), for the point line.
    const ly = parts.flatMap(x => x.lyrBelow ? [] : x.lyr || []).map(lyOut);
    out.push({ c, p, y: r3(y), h: r3((Math.min(H, b) - Math.max(0, t)) / H), l: [r3(A.t / H - y), r3((B.b - A.t) / H)], ...(sk && { sk }), ...(ly.length && { ly }) });
  }
  // Lines between staves belong to the staff above them. Lines under the system, with no staff below them before
  // the next system, are the whole system's (Dan), and so are lines in a system's only gap with words. Practice falls back to the system's lines, or to the one staff
  // that has lines, for a singer whose staff has none.
  const L = sys[sys.length - 1];
  const below = L.lyrBelow ? L.lyr.map(lyOut) : [];
  if (below.length) { const Z = out[out.length - 1], top = r3(below[0].y - 0.002); if (Z.y + Z.h > top && top > Z.y + 0.01) Z.h = r3(top - Z.y); return { staves: out, ly: below }; }
  // Words in one gap only (a hymn: verses between the treble and bass staff) are everyone's too.
  const withLy = out.filter(s => s.ly);
  if (withLy.length === 1 && out.length === 2) {
    const A = withLy[0], ly = A.ly, B = out[out.indexOf(A) + 1]; delete A.ly;
    // Shared words get their own space: the staff above stops above them, the staff below starts under them.
    const top = r3(ly[0].y - 0.002), bot = r3(ly[ly.length - 1].y + ly[ly.length - 1].h + 0.002);
    if (A.y + A.h > top && top > A.y + 0.01) A.h = r3(top - A.y);
    if (B && B.y < bot && bot < B.y + B.h - 0.01) { const e = B.y + B.h; if (B.l) B.l = [r3(B.l[0] + B.y - bot), B.l[1]]; B.y = bot; B.h = r3(e - bot); }
    return { staves: out, ly };
  }
  return { staves: out };
}
// How tilted a page is: the angle (within ±3°) at which its dark pixels pile up into the sharpest rows, i.e. at
// which staff lines run level. Returns the page sheared level (same size; rows read along that slope) and e, how far
// (pixels) a level line on the straight page strays up or down on the real page across the width x0..x1.
function straighten(g, x0, x1) {
  const { gray, w, h: H } = g, cx = (x0 + x1) / 2, xs = [], ys = [];
  for (let y = 0; y < H; y += 1) for (let x = x0; x < x1; x += 3) if (gray[y * w + x] < 150) { xs.push(x - cx); ys.push(y); }
  if (xs.length < 500) return { g, e: 0 };
  const score = t => { const rows = new Float64Array(H + 400); for (let i = 0; i < xs.length; i++) { const r = Math.round(ys[i] - xs[i] * t) + 200; if (r >= 0 && r < rows.length) rows[r]++; } let s = 0; for (const v of rows) s += v * v; return s; };
  let best = 0, bs = score(0);
  for (let d = -3; d <= 3.0001; d += 0.1) { const t = Math.tan(d * Math.PI / 180), v = score(t); if (v > bs * 1.0001) { bs = v; best = t; } }
  for (let d = -0.08; d <= 0.0801; d += 0.02) { const t = best + Math.tan(d * Math.PI / 180), v = score(t); if (v > bs * 1.0001) { bs = v; best = t; } }
  if (Math.abs(best) < Math.tan(0.05 * Math.PI / 180)) return { g, e: 0 };
  const out = new Uint8Array(gray.length).fill(255);
  for (let x = 0; x < w; x++) { const dy = Math.round((x - cx) * best); for (let y = 0; y < H; y++) { const sy = y + dy; if (sy >= 0 && sy < H) out[y * w + x] = gray[sy * w + x]; } }
  return { g: { gray: out, w, h: H, tilt: best }, e: Math.ceil(Math.abs(best) * (x1 - x0) / 2), t: best };
}
const sysCache = new Map(), detectTry = new Map();
let grayKeep = null;   // the last page read, for "Try again"
async function systemsOf(n, level = 0) {
  const c = cropOf(piece.score, n), pk = piece.id + ':' + n + ':' + c.l + ':' + c.r, key = pk + ':' + level;
  if (sysCache.has(key)) return sysCache.get(key);
  const g = grayKeep?.k === pk ? grayKeep.g : await pageGray(n); if (!g) return null;
  grayKeep = { k: pk, g };
  const x0 = Math.round(c.l * g.w), x1 = Math.round(c.r * g.w);
  // A tilted scan: detect on the page straightened, then make each staff tall enough to cover its slope.
  if (!g.straight) g.straight = straighten(g, x0, x1);
  const sg = g.straight.g, find = lv => findSystems(sg, x0, x1, lv).map(sy => sy.map(st => ({ ...st, t: Math.max(0, st.t - g.straight.e), b: Math.min(g.h - 1, st.b + g.straight.e), ...(st.low != null && { low: Math.min(g.h - 1, st.low + g.straight.e) }), ...(st.high != null && { high: Math.max(0, st.high - g.straight.e) }), ...(st.lyr && { lyr: st.lyr.map(l => ({ ...l })) }) })));
  // Looser tries only add: systems found with stricter settings stay, looser ones fill the gaps between them.
  let systems = find(DETECT_LEVELS[0]);
  for (let k = 1; k <= level; k++) {
    const more = find(DETECT_LEVELS[k]);
    const free = sy => systems.every(o => sy[sy.length - 1].b < o[0].t || sy[0].t > o[o.length - 1].b);
    systems = [...systems, ...more.filter(free)].sort((x, y) => x[0].t - y[0].t);
  }
  const r = { systems, H: g.h, W: g.w, ...(g.straight.t && { sk: [r3((x0 + x1) / 2 / g.w), Math.round(g.straight.t * g.w / g.h * 1e4) / 1e4] }) };
  sysCache.set(key, r); return r;
}
// Detect all: every page. Each page's own button (Detect, then Try again with looser settings): that page only.
// A page's layout is replaced by what was found; a system that was there before with as many staves keeps its
// kinds and voices (set by hand, or copied). Pages where nothing is found keep their layout.
async function detectStaves(every, one) {
  const all = !one, page = every[0];
  const pages = every.filter(n => !pageLocked(n)), locked = every.length - pages.length;
  if (!pages.length) { if (locked) toast(all ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: page + 1 })); return; }
  const btn = $('#stDetectBtn'); btn.disabled = true;
  const tk = piece.id + ':' + page, level = all ? 0 : detectTry.has(tk) ? (detectTry.get(tk) + 1) % DETECT_LEVELS.length : 0;
  if (!all) detectTry.set(tk, level);
  try {
    const found = new Map();
    for (const n of pages) { const r = await systemsOf(n, level); if (r?.systems.length) found.set(n, r.systems.map(sys => systemLayout(sys, r.H, r.sk, r.W))); }
    const how = level ? ' ' + tx('(looser settings, try {n} of {m})', { n: level + 1, m: DETECT_LEVELS.length }) : '';
    if (!found.size) { toast((all ? tx('No staves found on the pages.') : tx('No staves found on this page.')) + how, 4000); renderStaves(); return; }
    let ns = 0, nb = 0; stSel = null;
    editSystems(sys => {
      for (const [n, list] of found) {
        const old = sys[n] || [];
        for (const sy of list) {
          const t = sysTop(sy), b = sysBot(sy);
          keepVoices(sy, old.find(x => x.staves.length === sy.staves.length && Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0));
          const same = old.find(x => x.nc && Math.min(b, sysBot(x)) - Math.max(t, sysTop(x)) > 0.5 * Math.min(b - t, sysBot(x) - sysTop(x)));
          if (same) keepUncounted(sy, same.bars, same.nc);
        }
        sys[n] = list; ns += list.length; nb += list.reduce((s, sy) => s + Math.max(0, (sy.bars?.length || 0) - 1), 0);
      }
    });
    toast(all ? tx('Staves found on {n} of {m} pages ({s} systems). Check them, then fix any by hand (Undo puts them back).', { n: found.size, m: pages.length, s: ns }) + (locked ? ' ' + txn('{n} locked pages left as they were.', locked) : '')
      : txn('Found {n} systems on this page.', ns) + (nb ? ' ' + txn('{n} bars', nb) + '.' : '') + how, 5000);
  } catch (e) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { if (btn?.isConnected) btn.disabled = false; if (staffOn()) syncDetectBtn(); }
}
// Detect bars only (Dan, 2026-12-21): re-reads the page(s) and updates each existing system's bars, without
// touching its staff layout, kinds or voices (Detect / Re-detect system do that, and find bars too in passing).
// Useful after a staff was moved or resized by hand, or on pieces detected before bars existed.
async function detectBars(range, force) {
  const sc = piece.score, all = range.length > 1, page = range[0], every = range.filter(n => pageSystems(sc, n).length);
  const pages = every.filter(n => force || !pageLocked(n)), locked = every.length - pages.length;
  if (!pages.length) return toast((locked ? (all ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: page + 1 })) : tx('No systems found yet. Detect them first.')), 4000);
  const btn = $('#barDetectBtn'); btn.disabled = true;
  try {
    let ns = 0, nb = 0;
    for (const n of pages) {
      let r; try { r = await systemsOf(n, detectTry.get(piece.id + ':' + n) || 0); } catch { continue; }
      if (!r) continue;
      editSystems(sysMap => { for (const sy of sysMap[n] || []) {
        const t = sysTop(sy) * r.H, b = sysBot(sy) * r.H;
        const m = r.systems.find(sys => Math.min(b, sys[sys.length - 1].b) - Math.max(t, sys[0].t) > 0.5 * Math.min(b - t, sys[sys.length - 1].b - sys[0].t));
        const bars = m?.[0].edges?.length > 1 ? m[0].edges.map(x => r3(x / r.W)) : undefined;
        if (bars) { const was = sy.bars; sy.bars = bars; keepUncounted(sy, was, sy.nc); ns++; nb += bars.length - 1; } else { delete sy.bars; delete sy.nc; }
      } });
    }
    toast((ns ? txn('Found the bars of {n} systems.', ns) + ' ' + txn('{n} bars', nb) + '.' : tx('No bars found.')) + (locked ? ' ' + txn('{n} locked pages left as they were.', locked) : ''), 4000);
  } catch (e) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { if (btn) btn.disabled = false; }
}
// Timing for some parts: like in the text, only the points of lines tagged with exactly those parts are timed.
// null = every point (timing for All, or no text with part tags to go by).
function pointsForPart() {
  if (!editFor || !isLinked(piece)) return null;
  const { lv, sv } = viewsOf(piece), md = lyricModel(lv.score), tag = k => { const x = md.timeParts[md.segs[k].line] || ''; return x === 'SATB' ? '' : x; };
  if (!md.segs.some((sg, k) => tag(k))) return null;
  return linkMaps(sv, lv.score, md).ptSegs.map(l => l.some(k => tag(k) === editFor));
}
function nextPointIndex(t) {
  const pts = points(), i = findIdx(t), ok = pointsForPart(); let n = 0;
  for (let k = i; k >= 0; k--) { const pid = piece.anchors[k].pid; if (pid) { const ix = pts.findIndex(p => p.id === pid); if (ix >= 0) { n = ix + 1; break; } } }
  if (ok) while (n < pts.length && !ok[n]) n++;
  return n;
}
function nextPoint() {
  stamp(t => {
    const pts = points(), n = nextPointIndex(t);
    if (n >= pts.length && pointsForPart()?.every(x => !x)) { toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200); return null; }
    if (n >= pts.length) { toast(tx('That was the last point.')); return null; }
    return { t, page: pts[n].page, pt: pts[n].pt.slice(), pid: pts[n].id, parts: editFor || undefined };
  });
}
function renderDots() {
  if (!piece.score || piece.score.kind === 'lyrics') return;
  scoreEl.querySelectorAll('.dot, .pnum, .ptghost, .ptsys, .ptly').forEach(d => d.remove());
  renderStaves();
  const pts = points();
  if ((mode === 'points' || mode === 'sync') && pts.length) {
    const timed = new Set(piece.anchors.map(a => a.pid).filter(Boolean));
    pts.forEach((q, i) => {
      const pg = scoreEl.querySelector(`.page[data-p="${q.page}"]`); if (!pg) return;
      if (ptOn() && i === selPoint) showPtGhosts(pg, i, q.page, q.pt);
      pg.append(h('button', { class: 'pnum' + (ptOn() && i === selPoint ? ' sel' : '') + (timed.has(q.id) ? ' timed' : ''), 'data-q': i, 'aria-label': tx('Point {n}', { n: i + 1 }), style: `left:${q.pt[0] * 100}%;top:${q.pt[1] * 100}%` }, String(i + 1)));
    });
    showAllGhosts(pts);
    if (mode === 'points') return;
  }
  piece.anchors.forEach((a, i) => {
    if (a.page == null) return;
    const pg = scoreEl.querySelector(`.page[data-p="${a.page}"]`); if (!pg) return;
    const mine = forPart(a, curPart(), null); if (!mine && mode === 'practice') return;
    pg.append(h('button', { class: 'dot' + (mine ? '' : ' other') + (a.parts ? ' tagged' : ''), 'data-a': i, 'data-parts': a.parts || '', 'aria-label': tx('Jump to {time}', { time: fmt(a.t) }) + (a.parts ? ' (' + partsLabel(a.parts) + ')' : ''), style: `left:${a.pt[0] * 100}%;top:${a.pt[1] * 100}%` }));
  });
}


/* ---------- Second view (companion pane) and view toggles ---------- */
const ICON_V = {
  Score: '<svg width="25" height="25" viewBox="1 0 22 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="M10.6 20.2C11 22.4 13.6 22 13.4 19.6L11.4 4.6C11.1 2.6 13.8 1.6 14.4 3.4C15.3 6.2 12.4 8.3 9.9 10.6C7.2 13.1 7.6 17.4 11.6 17.5C15.1 17.6 16.1 13.6 13.5 12.5C11.4 11.6 9.6 13.2 10.6 14.9"/><circle cx="10.2" cy="20.3" r="1.5" fill="currentColor"/></svg>',
  Text: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h16M4 11h12M4 16h16M4 21h9"/></svg>',
  Video: '<svg width="20" height="16" viewBox="0 0 22 16" aria-hidden="true"><rect x="1" y="1" width="20" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 5v6l5-3z" fill="currentColor"/></svg>'
};
const splitOn = () => !!(piece?.split && piece.alt?.score);
const videoShown = () => !!(piece && !videoOnly() && getVideos(piece).length && piece.showVideo);
function renderViewCtl() {
  const c = $('#viewCtl'); c.textContent = '';
  const items = [];
  const none = !!piece.noViews; $('#scoreWrap').classList.toggle('none', none);
  const key = sc => sc.kind === 'lyrics' ? 'Text' : 'Score';   // English key: picks the icon; label is translated
  if (piece.score) items.push({ name: key(piece.score), on: !none, primary: true });
  if (piece.alt?.score) items.push({ name: key(piece.alt.score), on: !none && splitOn(), alt: true });
  if (!videoOnly() && getVideos(piece).length) items.push({ name: 'Video', on: videoShown(), video: true });
  c.hidden = items.length < 2;
  items.sort((a, b) => ['Score', 'Text', 'Video'].indexOf(a.name) - ['Score', 'Text', 'Video'].indexOf(b.name));
  for (const it of items) { c.append(h('button', { type: 'button', 'aria-pressed': it.on ? 'true' : 'false', 'aria-label': it.on ? tx('Hide {view}', { view: tx(it.name) }) : tx('Show {view}', { view: tx(it.name) }), title: tx(it.name), onclick: () => toggleView(it) })); c.lastChild.innerHTML = ICON_V[it.name]; }
}
function toggleView(it) {
  if (it.video) { piece.showVideo = !piece.showVideo; savePiece(); applyVideoMode(); renderViewCtl(); return; }
  // Everything hidden: either button brings its view back on its own.
  if (piece.noViews) {
    piece.noViews = false; piece.split = false;
    if (it.alt) { switchView(); renderComp(); renderViewCtl(); return; }
    savePiece(); renderComp(); renderViewCtl(); highlight(true); return;
  }
  if (it.alt) { piece.split = !piece.split; savePiece(); renderComp(); renderViewCtl(); highlight(true); return; }
  // the main view: hide it by bringing the second view to the front on its own; if it is the only one, hide everything
  if (!splitOn()) { commitLyricEdits(); piece.noViews = true; savePiece(); renderViewCtl(); return; }
  piece.split = false; savePiece(); switchView();
}
let compShown = null;   // the score whose pages the second pane shows
async function renderComp(soft) {
  navSoon();
  // A redraw of the same PDF (e.g. after a text edit beside it) keeps the view where it is.
  // While paused, the redraw doesn't follow to the current point either (it is often at the top of page 1).
  if (!soft && compShown && compShown === piece?.alt?.score && compEl.classList.contains('pages')) {
    soft = { comp: viewSpot(compMain), keep: [compMain.scrollTop, compMain.scrollLeft] };
    if (audio.paused) compUserScroll = Date.now();
  } else if (!soft && !compMain.hidden && piece?.alt?.score?.kind === 'lyrics' && compEl.classList.contains('editing') && viewHeld(compMain)) {
    soft = { keep: [compMain.scrollTop, compMain.scrollLeft] };   // the text beside the PDF, redrawn while paused
  }
  const fresh = !soft;   // a view that was not there before may go to the current spot
  const tok = ++compToken;
  compURLs.forEach(u => URL.revokeObjectURL(u)); compURLs = []; compPdf = null; compModel = null; compSegEls = []; compIdx = -2; compMarker = null;
  const asc = piece?.alt?.score, aside = soft && (asc?.kind === 'pdf' || asc?.kind === 'images') && compEl.classList.contains('pages') ? h('div') : null;
  if (!aside) { compShown = null; compEl.textContent = ''; compEl.className = 'gut'; }
  $('#compZoomPill').hidden = true;
  $('#cpane').hidden = $('#divider').hidden = compMain.hidden = !splitOn(); applySplitDir();
  markEditPane();
  if (lyricEditable() && !!gptMap !== ptsColOn()) { commitLyricEdits(); renderLyrics(); }   // points column follows the PDF view
  if (compMain.hidden) return;
  const sc = piece.alt.score;
  if (sc.kind === 'lyrics') {
    if (mode !== 'practice') { if (fresh) letFollow(compMain); const r = renderCompEditor(); if (soft?.keep) [compMain.scrollTop, compMain.scrollLeft] = soft.keep; else if (soft) putSpot(compMain, soft.comp); return r; }
    compEl.className = 'gut lyrics'; compModel = altModel();
    const off = offTrackLines(compModel);
    let row = null;
    compModel.order.forEach((li, oi) => {
      if (off.has(li)) return;
      if (!compModel.joinPrev[li]) row = null;
      const line = compModel.lines[li];
      if (compModel.labels[li]) { compEl.append(marginBars(h('div', { class: 'sect' }, ...sectBody(compModel, li), compModel.secTracks[li] ? h('span', { class: 'sectfor' }, compModel.secTracks[li].join(', ')) : null))); const er = compModel.ebar.has(li) ? null : emptyRow(compModel, li, false, compSegEls); if (er) compEl.append(er); return; }
      if (compModel.marks[li]) { const r = practiceMarkLine(compModel, li, oi, compSegEls, compAnchors()); if (r) compEl.append(r); return; }
      if (compModel.partLbl[li] != null) { compEl.append(partHead(compModel, li)); return; }
      const segs = compModel.lineSegs[li];
      if (!segs.length) { compEl.append(h('div', { class: 'gap' })); return; }
      const lp = compModel.lineParts[li] || '';
      let div, host; const isCont = !!row;
      if (row) { div = row; div.append(' '); host = joinPiece(div, lp, compModel.voiceLbl[li]); }
      else {
        const chain = joinChain(compModel, oi, off);
        div = h('div', { class: 'line' + (lp ? ' tagged' : ''), 'data-parts': lp, 'data-p': lp || 'all' });
        if (chain?.mixed) { delete div.dataset.parts; div.dataset.p = 'mix'; div.classList.add('mixed'); div.classList.toggle('tagged', chain.tagged); }
        if (chain) row = div;
        host = joinPiece(div, lp, compModel.voiceLbl[li]);
      }
      if (segs[0].ch > 0 && !compModel.prefixEnd[li]) host.append(line.slice(0, segs[0].ch));
      if ((compModel.prefixEnd[li] || compModel.tagAt[li]) && host === div && !isCont) host.append(partChip(lp, compModel.voiceLbl[li]), ' ');
      for (const s_ of segs) { const raw = line.slice(s_.ch, s_.end), body = raw.replace(/\s+$/, ''); const sp = h('span', { class: 'seg', 'data-i': s_.index }); fillText(sp, body, false, li, s_.ch, false, compModel.tagAt[li], noteOffAt(compModel, li)); host.append(sp); if (raw.length > body.length) host.append(raw.slice(body.length)); compSegEls[s_.index] = sp; }
      if (div !== row || !div.isConnected) compEl.append(marginBars(div));
    });
    compEl.classList.toggle('hasbars', !!compEl.querySelector('.barm'));
    applyPartDim(compEl);
    if (soft) putSpot(compMain, soft.comp);
    return compTick(nowMs(), true);
  }
  const cvars = () => { compEl.classList.add('pages'); compZoom = piece.compZoom || 1; compEl.style.setProperty('--zoom', compZoom); compEl.style.setProperty('--fit', fitOf(sc).f); };
  if (!aside) cvars();
  updateCompZoomLbl();
  const todo = await buildPages(aside || compEl, sc, () => tok === compToken, compURLs, () => compTick(nowMs(), true), false, compEl);
  if (!todo) return;
  if (aside) { cvars(); compEl.replaceChildren(...aside.childNodes); if (soft.keep) [compMain.scrollTop, compMain.scrollLeft] = soft.keep; else putSpot(compMain, soft.comp); }
  compShown = sc;
  compPdf = todo.length ? todo : null;
  if (compPdf) drawCompPdf(tok);
  if (tok !== compToken) return;
  if (!compMain.scrollLeft && compZoom === 1) alignFit(compEl, compMain, fitOf(sc).l);
  renderCompPoints();
  (piece.alt.anchors || []).forEach((a, i) => {
    if (a.page == null) return; const pg = compEl.querySelector(`.page[data-p="${a.page}"]`); if (!pg) return;
    const mine = forPart(a, curPart(), null); if (!mine && mode === 'practice') return;
    pg.append(h('button', { class: 'dot' + (mine ? '' : ' other') + (a.parts ? ' tagged' : ''), 'data-a': i, 'data-parts': a.parts || '', 'aria-label': tx('Jump to {time}', { time: fmt(a.t) }) + (a.parts ? ' (' + partsLabel(a.parts) + ')' : ''), style: `left:${a.pt[0] * 100}%;top:${a.pt[1] * 100}%` }));
  });
  if (fresh) letFollow(compMain);
  compTick(nowMs(), true);
}
// Edit with the PDF as the view you edit: the text beside it looks just as it does when it is the one you edit
// (track row, points column, ▶ and times), drawn by renderLyrics with the two views swapped for a moment.
// It can't be typed in; a tap on it makes it the view you edit (#cpane), except ▶, which plays from that line.
let compRender = false;
function renderCompEditor() {
  const keep = { score: piece.score, anchors: piece.anchors, alt: piece.alt, model, segEls, gptMap, mode, rawOn, vCache, scoreEl, curIdx };
  piece.score = keep.alt.score; piece.anchors = (keep.alt.anchors || []).sort(byT); piece.alt = { ...keep.alt, score: keep.score, anchors: keep.anchors };
  mode = 'sync'; rawOn = false; vCache = null; scoreEl = compEl; compRender = true;
  try {
    renderLyrics();
    compModel = model; compSegEls = segEls;
    const tr = compEl.querySelector('#trackRow');
    if (tr) { const c = tr.cloneNode(true); c.removeAttribute('id'); tr.replaceWith(c); trackRowEl.hidden = true; }
  } finally {
    compRender = false; piece.score = keep.score; piece.anchors = keep.anchors; piece.alt = keep.alt;
    ({ model, segEls, gptMap, mode, rawOn, vCache, scoreEl, curIdx } = keep);
    edSegC = null;
  }
  compEl.contentEditable = 'false'; compEl.removeAttribute('aria-label');
  compEl.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
  return compTick(nowMs(), true);
}
async function drawCompPdf(tok) {
  if (!compPdf) return;
  await drawPages(compPdf, Math.max(240, compMain.clientWidth - 32) * compZoom * (+compEl.style.getPropertyValue('--fit') || 1), () => tok === compToken && !!compPdf, () => compTick(nowMs(), true));
}
function compAnchors() { const a = piece.alt.anchors || []; for (let i = 1; i < a.length; i++) if (a[i].t < a[i - 1].t) { a.sort((x, y) => x.t - y.t); break; } return a; }
function compTick(t, force) {
  if (piece && videoShown() && Math.floor(t / 1000) !== Math.floor(ytMs / 1000)) setYtLink(t, tx('Same spot as the track. Embedded playback needs the hosted app.'));
  if (!splitOn() || compMain.hidden) return;
  const a = compAnchors(); let lo = 0, hi = a.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].t <= t) { i = m; lo = m + 1; } else hi = m - 1; }
  { const p = partIn(compModel); while (i >= 0 && !forPart(a[i], p, compModel)) i--; }
  if (introOver(a, i, t, compModel)) i = -1;
  const oi = compModel ? -1 : othPtAt(a, i, t);
  if (i === compIdx && oi === compOth && !force) return;
  compIdx = i; compOth = oi; const cur = oi >= 0 ? a[oi] : i >= 0 ? a[i] : null;
  if (compModel) {
    const vc = verses(), fwd = vc && vc.md === compModel && vc.v > 0 ? vc.map.fwd : null;
    const route = cur ? routeSegs(a, compModel, fwd) : null;
    let cs = route ? route[i] : -1; if (isFin(compModel, cs) && !compEl.querySelector('.endrow')) cs = -1; compCs = cs;
    compEl.querySelectorAll('.seg.cur, .seg.othcur').forEach(e => e.classList.remove('cur', 'othcur'));
    if (cs >= 0) {
      const also = pracLook() ? litWith(a, i, compModel, route) : [];
      const lit = groupLit(compModel, [cs, ...also]);
      lit.cur.forEach(k => lightRow(compSegEls[k], true)); lit.oth.forEach(k => softRow(compSegEls[k])); follow(litTop(compSegEls, cs, also, compMain), false, null, compMain);
    }
    return;
  }
  if (!compMarker) compMarker = h('div', { class: 'marker' });
  markSoon(compEl, a, nextFor(a, i, null), piece.alt?.score);
  if (!compStaffHlEl) compStaffHlEl = h('div', { class: 'staffhl' });
  if (!cur || cur.page == null) { compMarker.remove(); compStaffHlEl.remove(); compLyHlEls.forEach(e => e.remove()); return; }
  const pg = compEl.querySelector(`.page[data-p="${cur.page}"]`); if (!pg) return;
  if (compMarker.parentNode !== pg) pg.append(compMarker);
  compMarker.classList.toggle('oth', oi >= 0);
  const end = phraseEnd(a, oi >= 0 ? oi : i), band = oi >= 0 ? null : curStaff(cur, piece.alt?.score);
  placeMarker(compMarker, cur, piece.alt?.score, oi >= 0 ? othBand(cur, piece.alt?.score) : band);
  showStaffHl(compStaffHlEl, pg, band);
  showLyHls(compLyHlEls, pg, lyricBands(cur, piece.alt?.score, t), cur.pt?.[0]);
  requestAnimationFrame(() => follow(pg, true, cur.pt, compMain, end, band));
}
// Edit with two views: the view you edit is the main pane. A tap on the other view makes it the one you edit;
// the views stay where they are on screen (the swap flag and the divider share are flipped with them).
const editSplit = () => !!(piece && mode !== 'practice' && splitOn() && !compMain.hidden);
function markEditPane() {
  const on = editSplit(); $('#scoreWrap').classList.toggle('editsplit', on);
  const t = $('#editOther'); t.hidden = !on;
  if (on) t.textContent = tx('Tap to edit: {view}', { view: viewName(piece.alt.score) });
}
// The view's top item (a text line or a PDF page) and where it is on screen, to put it back at the same spot.
function viewSpot(box) {
  const r = box.getBoundingClientRect(); if (!r.height) return null;
  for (const el of box.querySelectorAll('.seg[data-i], .page[data-p]')) {
    const e = el.getBoundingClientRect(); if (e.bottom <= r.top) continue;
    return { sel: el.matches('.seg') ? `.seg[data-i="${el.dataset.i}"]` : `.page[data-p="${el.dataset.p}"]`, x: e.left, y: e.top };
  }
  return null;
}
function putSpot(box, s) {
  const el = s && box.querySelector(s.sel); if (!el) return;
  const e = el.getBoundingClientRect();
  box.scrollTop += e.top - s.y; if (el.matches('.page')) box.scrollLeft += e.left - s.x;
}
// The two panes change places in the data (switchView), so what each one shows is moved along with it in the same
// step: content, classes, zoom variables, scroll and view state. Nothing is emptied, so nothing flashes.
function swapPaneContent() {
  const a = scoreEl, b = compEl, A = main, B = compMain;
  const keepAttrs = el => [...el.attributes].filter(x => x.name !== 'id').map(x => [x.name, x.value]);
  const setAttrs = (el, at) => { [...el.attributes].filter(x => x.name !== 'id').forEach(x => el.removeAttribute(x.name)); at.forEach(([n, v]) => el.setAttribute(n, v)); };
  const ka = [...a.childNodes], kb = [...b.childNodes], aa = keepAttrs(a), ab = keepAttrs(b);
  const sa = [A.scrollTop, A.scrollLeft], sb = [B.scrollTop, B.scrollLeft];
  a.replaceChildren(...kb); b.replaceChildren(...ka); setAttrs(a, ab); setAttrs(b, aa);
  A.scrollTop = sb[0]; A.scrollLeft = sb[1]; B.scrollTop = sa[0]; B.scrollLeft = sa[1];
  [model, compModel] = [compModel, model]; [segEls, compSegEls] = [compSegEls, segEls];
}
function editOtherView() {
  if (!editSplit()) return;
  const toLyrics = piece.alt.score.kind === 'lyrics';
  const pdfZ = isPages() ? zoom : compPages() ? compZoom : null;
  if (toLyrics && mode === 'points') mode = 'sync';
  if (!toLyrics && mode === 'breaks') mode = 'sync';
  // Both views stay just where they are on screen: only the frame moves to the other one.
  const spots = { main: viewSpot(compMain), comp: viewSpot(main) };   // after the swap, what was in the second pane is in the main one
  ls.set('splitSwap', !ls.get('splitSwap', false)); ls.set('splitPos', 1 - ls.get('splitPos', 0.5));
  switchView(true);
  swapPaneContent(); applySplitDir();
  if (pdfZ != null) { clearTimeout(vsT); compZoom = piece.compZoom = zoom = pdfZ; updateZoomLbl(); }
  setMode(mode, true); updateLoopBtn();
  putSpot(main, spots.main); putSpot(compMain, spots.comp);   // toolbars came or went: the panes changed height, the content stays put
  softSpots = spots;
  (async () => {
    lastUserScroll = compUserScroll = Date.now();
    await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode, true); renderTracks(); tick(); highlight(true);
    vsOrient = orient();
    await compReady;
    lastUserScroll = compUserScroll = Date.now();
    navSoon();
  })();
}
$('#cpane').addEventListener('click', e => {
  if (!editSplit() || e.target.closest('.splitctl, .zoompill, .gplay')) return;
  e.stopPropagation(); e.preventDefault(); editOtherView();
}, true);
$('#editOther').addEventListener('click', e => { e.stopPropagation(); editOtherView(); });
compEl.addEventListener('click', e => {
  if (!splitOn()) return;
  const a = compAnchors(), cpg = e.target.closest('.page');
  const d = e.target.closest('.dot') || (mode === 'practice' && cpg && isSheet(piece.alt.score) ? nearDot(cpg, e, piece.alt.score) : null);
  if (d) { const x = a[+d.dataset.a]; if (x) { lastUserScroll = 0; compUserScroll = 0; seekPlay(x.t + 5); } return; }
  const sg = e.target.closest('.seg'); if (!sg || !compModel) return;
  let i = timeSeg(compModel, +sg.dataset.i); const vc = verses();
  if (vc && vc.md === compModel && vc.vi.count > 1) {
    const b = vc.vi.blockOfLine.get(compModel.segs[i]?.line), want = b?.base ? b.verse : b?.timed ? 0 : (piece.verse || 0);
    if (want !== (piece.verse || 0)) setVerse(want);
    const m2 = verses(); if (m2.v > 0) i = timeSeg(compModel, m2.map.inv.get(i) ?? i);
  }
  const k = a.findIndex(x => segOf(x, compModel) === i);
  if (k < 0) return toast(isLinked(piece) ? tx('This line has no timing yet.') : tx('These lyrics have no timings yet. Add them in Edit with Times.'), 4000);
  lastUserScroll = 0; compUserScroll = 0; seekPlay(a[k].t + 5); showScoreAt(a[k].t + 5);
});

/* ---------- Highlight and follow ---------- */
let markerEl = null, lastCs = -1, lastNs = -1, lastAlso = '';
// The singer's next point (other parts' points are skipped; in practice they have no dot). In practice it sits on
// the singer's staff like the current marker; it goes back to its tapped spot when it is no longer next.
function markSoon(root, a, k, sc) {
  // A dot that stops being next fades out where it is (on the staff); it goes back to its own spot once it is hidden.
  root.querySelectorAll('.dot.soon').forEach(d => { if (+d.dataset.a !== k) { d.classList.remove('soon'); const q = a[+d.dataset.a]; if (q?.pt) setTimeout(() => { if (!d.classList.contains('soon')) d.style.top = q.pt[1] * 100 + '%'; }, mode === 'practice' ? 550 : 0); } });
  const d = root.querySelector(`.dot[data-a="${k}"]`); if (!d) return;
  d.classList.add('soon');
  if (mode === 'practice' && a[k]?.pt && sc) d.style.top = markerY(a[k], sc) * 100 + '%';
}
// Practice (Dan 2026-12-15): a line split by soft breaks still reads as one line, so the whole line lights up while
// any of its parts is current (parts for other voices excepted). Edit keeps one part at a time for syncing.
function lightRow(el, whole) {
  if (!el) return; el.classList.add('cur');
  const row = el.closest('.line'); if (!row) return;
  row.querySelectorAll('.seg.jl, .seg.jr').forEach(sg => sg.classList.remove('jl', 'jr'));
  if (!whole) return;
  const lit = [...row.querySelectorAll('.seg')].filter(sg => !sg.closest('.jpart.other'));
  lit.forEach((sg, i) => { sg.classList.add('cur'); if (i) sg.classList.add('jl'); if (i < lit.length - 1) sg.classList.add('jr'); });   // square inner corners: one band
}
// Practice (Dan 2026-12-22): lines for different voices can run at the same time ("[S+A] …" with "[S] Ah" above it).
// Every one that includes the singer's voice lights up, not only the last to start. Lines have a start but no end, so
// "at the same time" = the same start, or within a second of each other when the lines are for different voices (they
// are timed in separate passes). r = routeSegs(a, md); returns segment indexes besides a[i]'s own.
const TOGETHER = 1000;
// Every part at once (the full mix, or no voice picked): parts also come in one after the other ("[S+A] …", then
// "[T+B] …" three seconds later). A line then stays lit until one of its own voices starts another line, or until
// any voice has started two more lines (its singers are simply resting by then).
function litWith(a, i, md, r) {
  const out = [], lead = md.segs[r[i]]; if (!lead || lead.fin) return out;
  const p = textPart(), off = offTrackLines(md), tag = x => { const v = anchorParts(x, md); return v === 'SATB' ? '' : v; };
  const last = new Map([[tag(a[i]), a[i].t]]);   // per voice tag, only its latest line counts
  const later = new Map([[lead.line, { t: a[i].t, v: tag(a[i]) || 'SATB' }]]);   // the lines started since (one with several times counts once)
  for (let j = i - 1; j >= 0; j--) {
    const x = a[j], near = x.t >= a[i].t - TOGETHER; if (!near && (p || lead.empty)) break;
    const sg = md.segs[r[j]]; if (!sg || sg.fin || off.has(sg.line) || !forPart(x, p, md)) continue;
    const g = tag(x), v = g || 'SATB', since = [...later].filter(([li, y]) => li !== sg.line && y.t > x.t + TOGETHER).map(y => y[1]);
    if ([...'SATB'].some(c => since.filter(y => y.v.includes(c)).length > 1)) break;
    later.set(sg.line, { t: x.t, v: normParts(v + (later.get(sg.line)?.v || '')) });
    if (!last.has(g)) last.set(g, x.t);
    if (x.t !== last.get(g) || since.some(y => overlaps(y.v, v)) || ((sg.empty || lead.empty) && x.t !== a[i].t)) continue;
    if (sg.line !== lead.line && !out.includes(sg.index)) out.push(sg.index);
  }
  return out;
}
// The lit line the view follows: the topmost, unless that is so far above the newest one that both don't fit.
function litTop(els, cs, also, box) {
  const y = k => els[k]?.getBoundingClientRect().top ?? Infinity, y0 = y(cs);
  const near = also.filter(k => { const d = y0 - y(k); return d > 0 && d < box.clientHeight * 0.4; });
  return els[near.length ? Math.min(cs, ...near) : cs];
}
function highlight(force) {
  if (!piece || !piece.score) return;
  const a = piece.anchors; let cur = curIdx >= 0 ? a[curIdx] : null;
  if (piece.score.kind === 'lyrics') {
    if (!model) return;
    const pl = pracLook(), vc = pl ? verses() : null;
    const route = cur ? routeSegs(a, model, vc && vc.v > 0 && vc.md === model ? vc.map.fwd : null) : null;
    let cs = route ? route[curIdx] : -1;
    if (manualOn()) cs = manSeg < model.segs.length ? manSeg : -1;
    if ((mode !== 'sync' || pl) && isFin(model, cs)) cs = -1;   // after the end of the last line nothing is lit
    const rr = mode === 'sync' && rerec;
    let ns = rr ? rerec.seg : recording() ? nextSegFor(cs) : -1;
    if (ns >= model.segs.length) ns = -1;
    if (mode === 'breaks') ns = -1;
    // Re-recording: the line to record next is the focus (marked and followed), not the line playing or the time just recorded.
    const hc = rr && !rerec.auto ? -1 : cs;
    const also = pl && hc >= 0 && !manualOn() && mode !== 'breaks' ? litWith(a, curIdx, model, route) : [], alsoKey = also.join();
    if (force || hc !== lastCs || ns !== lastNs || alsoKey !== lastAlso) {
      scoreEl.querySelectorAll('.seg.cur, .seg.next, .seg.rrnext').forEach(e => e.classList.remove('cur', 'next', 'rrnext'));
      const lit = groupLit(model, hc >= 0 && mode !== 'breaks' ? [hc, ...also] : []); grpOth = lit.oth;
      lit.cur.forEach(k => lightRow(segEls[k], pl));
      if (ns >= 0 && ns !== hc && (!pl || rr)) for (const k of [ns, ...(model.mates.get(ns) || [])]) segEls[k]?.classList.add(rr ? 'rrnext' : 'next');
      const target = rr ? (ns >= 0 ? segEls[ns] : null) : (cs >= 0 && mode !== 'breaks') ? litTop(segEls, cs, also, main) : (mode === 'sync' && ns >= 0 ? segEls[ns] : null);
      if (target && (rr ? ns !== lastNs || force : cs !== lastCs || force) && mode !== 'breaks') follow(target);
      lastCs = hc; lastNs = ns; lastAlso = alsoKey; markOther();
    }
    $('#nextLbl').textContent = rr && !rerec.auto && ns >= 0 ? tx('Re-record: {text}', { text: model.segs[ns].text }) : ns >= 0 ? model.segs[ns].text : (model.segs.length ? (mode === 'sync' && onePassEnd() < model.segs.length ? tx('End of the verse') : tx('End of lyrics')) : '');
  } else {
    if (!markerEl) markerEl = h('div', { class: 'marker' });
    if (mode === 'sync' && !recOn) {
      scoreEl.querySelectorAll('.pnum.next').forEach(e => e.classList.remove('next'));
      if (!ptOn() && scoreEl.querySelector('.ptsys')) showPtGhosts(null);
    } else if (mode === 'sync' && points().length) {
      const n = nextPointIndex(nowMs()), pts = points();
      scoreEl.querySelectorAll('.pnum.next').forEach(e => e.classList.remove('next'));
      scoreEl.querySelector(`.pnum[data-q="${n}"]`)?.classList.add('next');
      // Outside Edit points, the next point (the one Next will time) shows its preview on each staff.
      if (!ptOn()) {
        const have = scoreEl.querySelector('.ptsys')?.dataset.q, q = pts[n];
        if (!q) { if (have != null) showPtGhosts(null); }
        else if (have !== String(n)) showPtGhosts(scoreEl.querySelector(`.page[data-p="${q.page}"]`), n, q.page, q.pt);
      }
      $('#nextLbl').textContent = n < pts.length ? tx('Point {n} · page {page}', { n: n + 1, page: pts[n].page + 1 }) : tx('End of points');
      if (!cur && pts[n]) { const pgEl = scoreEl.querySelector(`.page[data-p="${pts[n].page}"]`); if (pgEl) requestAnimationFrame(() => follow(pgEl, true, pts[n].pt)); }
    }
    if (!staffHlEl) staffHlEl = h('div', { class: 'staffhl' });
    if (mode === 'points') { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach(e => e.remove()); return; }
    // Stepping by hand through points that have no time (no audio, or not timed yet): the marker sits on that point.
    const mp = manPtOn() ? points()[manPt] : null;
    const oi = mode === 'practice' && !mp ? othPt : -1;
    if (oi >= 0) cur = a[oi];
    if (mp) cur = { page: mp.page, pt: mp.pt, pid: mp.id };
    markerEl.classList.toggle('oth', oi >= 0);
    if (!cur || cur.page == null) { markerEl.remove(); staffHlEl.remove(); lyHlEls.forEach(e => e.remove()); markSoon(scoreEl, a, nextFor(a, curIdx, null), piece.score); return; }
    const pg = scoreEl.querySelector(`.page[data-p="${cur.page}"]`); if (!pg) return;
    if (markerEl.parentNode !== pg) pg.append(markerEl);
    markerEl.classList.toggle('pulse', !audio.paused);
    markSoon(scoreEl, a, mp ? -1 : nextFor(a, curIdx, null), piece.score);
    const end = mp ? ptPhraseEnd(manPt) : phraseEnd(a, oi >= 0 ? oi : curIdx), band = oi >= 0 ? null : curStaff(cur, piece.score);
    placeMarker(markerEl, cur, piece.score, oi >= 0 ? othBand(cur, piece.score) : band);
    showStaffHl(staffHlEl, pg, band);
    showLyHls(lyHlEls, pg, lyricBands(cur, piece.score, nowMs()), cur.pt?.[0]);
    requestAnimationFrame(() => follow(pg, true, cur.pt, main, end, band));
  }
}
// Where the current phrase on the score ends: the next point when it is later on the same system,
// otherwise the end of the system (the right edge of the page).
function phraseEnd(a, i) {
  const c = a[i], n = a[nextFor(a, i, null)];
  if (!c?.pt) return null;
  if (n?.pt && n.page === c.page && Math.abs(n.pt[1] - c.pt[1]) < 0.04 && n.pt[0] > c.pt[0]) return n.pt[0];
  return 1;
}
function ptPhraseEnd(i) {
  const pts = points(), c = pts[i], n = pts[i + 1];
  if (!c) return null;
  return n && n.page === c.page && Math.abs(n.pt[1] - c.pt[1]) < 0.04 && n.pt[0] > c.pt[0] ? n.pt[0] : 1;
}
// Edit, paused (Dan 2026-12-22): no edit or redraw scrolls a view back to the playing position; both views stay where
// they were scrolled. Only going somewhere (a seek, Prev/Next, a section, a view just opened) calls letFollow, which
// allows it for a moment.
const followOk = new Map();
function letFollow(...boxes) { for (const b of boxes.length ? boxes : [main, compMain, $('#tpList')]) followOk.set(b, Date.now() + 400); }
const viewHeld = (box = main) => !!piece && mode !== 'practice' && audio.paused && Date.now() > (followOk.get(box) || 0);
function follow(el, horiz, pt, box = main, endX = null, band = null) {
  if (ls.get('follow', 'needed') === 'off' || viewHeld(box)) return;
  if (box === main && scoreEl.isContentEditable && scoreEl.contains(document.activeElement)) return;
  // Editing the page itself (Staves, Margins, Edit points): while paused the view stays where the editor put it
  // (a redraw on resize or focus change used to scroll it back to the current point, often the top of page 1).
  if (box === main && audio.paused && (staffOn() || mode === 'margins' || ptOn())) return;
  if (Date.now() - (box === main ? lastUserScroll : compUserScroll) < 2500 || !el.isConnected || box.hidden) return;
  const v = restOf(box), to = followSpot(box, el, horiz, pt, v, endX, band), pk = pt ? spotKey(el.dataset.p, pt) : null;
  const same = pk != null && v.pk === pk, moved = Math.abs(to.top - v.top) > 4 || Math.abs(to.left - v.left) > 4;
  if (same && !moved) return;   // redrawn at the same point: a scroll on its way there, or ahead of it, goes on
  const ahead = v.ahead; v.pk = pk; v.ahead = false; rests.set(box, v);
  if (!moved && !ahead) return;
  glide(box, to.top, to.left, ahead ? 0.6 : 1);
}
// Where follow-along puts a view for a point (or a text line), starting from where it rests now.
function followSpot(box, el, horiz, pt, rest, endX, band) {
  const mr = box.getBoundingClientRect(), b = el.getBoundingClientRect(), dy = box.scrollTop - rest.top, dx = box.scrollLeft - rest.left;
  const r = { left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy, width: b.width, height: b.height };
  // The page's margins: follow-along keeps inside them (the page itself is shown whole).
  const cr = pt ? pageArea(el, r) : r;
  let { top, left } = rest;
  if (pt) {
    // A point on a score page: scroll up/down, and sideways too when the page is zoomed wider than the view.
    const fm = ls.get('follow', 'needed'), stop = ls.get('pageStop', true);
    const y = r.top + pt[1] * r.height - mr.top;
    // Experiment: with the singer's staff known, keep that band in view instead of the point.
    const yT = band ? r.top + band.top * r.height - mr.top : y, yB = band ? r.top + band.bottom * r.height - mr.top : y;
    const yM = (yT + yB) / 2;
    if (fm !== 'needed' || yT < mr.height * 0.12 || yB > mr.height * 0.82) {
      top = rest.top + yM - mr.height * (fm === 'center' ? 0.5 : 0.3);
      if (stop) { const pTop = rest.top + cr.top - mr.top, pBot = rest.top + cr.bottom - mr.top; top = Math.max(Math.min(top, pBot - mr.height + 6), pTop - 6); }
    }
    if (box.scrollWidth > box.clientWidth + 4) {
      const x = r.left + pt[0] * r.width - mr.left;
      // Music reads left to right: keep some room ahead of the point.
      // The phrase runs from the point to endX (next point on this system, or the end of the system).
      const ex = endX == null ? null : Math.min(r.left + endX * r.width, cr.right) - mr.left, pad = mr.width * 0.06;
      if (fm !== 'needed' || x < mr.width * 0.12 || x > mr.width * 0.8 || (ex != null && ex > mr.width - pad / 2 && ex - x < mr.width - 2 * pad)) {
        left = rest.left + x - mr.width * (fm === 'center' ? 0.5 : 0.3);
        // Show the rest of the phrase when it fits, but never push the point itself out of view.
        if (ex != null) left = Math.min(Math.max(left, rest.left + ex - mr.width + pad), rest.left + x - pad);
        if (stop) { const pL = rest.left + cr.left - mr.left, pR = rest.left + cr.right - mr.left; left = Math.max(Math.min(left, pR - mr.width + 6), pL - 6); }
      }
    }
  } else top = rest.top + (r.top - mr.top) - mr.height * 0.3;
  top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
  return { top, left };
}
// The part of a page inside its margins, for a page at rectangle r.
function pageArea(el, r) {
  const cd = el.closest('.pclip')?.dataset || {}, cf = (k, d) => cd[k] == null ? d : +cd[k];
  return { left: r.left + cf('cl', 0) * r.width, right: r.left + cf('cr', 1) * r.width, top: r.top + cf('ct', 0) * r.height, bottom: r.top + cf('cb', 1) * r.height };
}

/* ---------- Eased scrolling ---------- */
// Our own ease-in, ease-out, so scrolling feels the same in every browser and its speed can be set (Dan 2026-12-22).
// rests: per scrolling box, where it rests (top, left: the goal of the last scroll), where we last put it (y, x), the
// scroll on its way (anim), the point it was brought to (pk), and whether it has moved ahead of its rest (ahead).
// Once anything else moves the box (a finger, the zoom, a redraw) the entry no longer matches and is dropped.
const rests = new Map(), SCROLL_MS = { slow: 700, normal: 380, fast: 200 };
const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const spotKey = (page, pt) => page + ':' + pt.join();
const ownView = (box, v) => Math.abs(box.scrollTop - v.y) <= 2 && Math.abs(box.scrollLeft - v.x) <= 2;
function dropView(box) { const v = rests.get(box); if (v?.anim) cancelAnimationFrame(v.anim); rests.delete(box); }
function restOf(box) {
  const v = rests.get(box); if (v && ownView(box, v)) return v;
  dropView(box);
  return { top: box.scrollTop, left: box.scrollLeft, y: box.scrollTop, x: box.scrollLeft, anim: 0, pk: null, ahead: false };
}
function putView(box, v, y, x) { box.scrollTop = v.y = y; box.scrollLeft = v.x = x; }
function glide(box, top, left, k = 1) {
  const v = restOf(box); if (v.anim) cancelAnimationFrame(v.anim); v.anim = 0;
  v.top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight)); v.left = Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth));
  rests.set(box, v);
  const y0 = box.scrollTop, x0 = box.scrollLeft, dy = v.top - y0, dx = v.left - x0;
  if (stillMotion() || document.hidden) return putView(box, v, v.top, v.left);
  // A long way takes a little longer than a short one, but not in proportion.
  const far = Math.max(Math.abs(dy) / (box.clientHeight || 1), Math.abs(dx) / (box.clientWidth || 1));
  const ms = (SCROLL_MS[ls.get('scrollSpeed', 'normal')] || SCROLL_MS.normal) * k * Math.min(1.3, 0.7 + 0.4 * far);
  let t0 = 0;
  const step = now => {
    v.anim = 0; if (rests.get(box) !== v) return;
    if (!ownView(box, v)) return dropView(box);
    if (!t0) t0 = now;
    const p = Math.min(1, (now - t0) / ms), e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
    putView(box, v, y0 + dy * e, x0 + dx * e);
    if (p < 1) v.anim = requestAnimationFrame(step);
  };
  v.anim = requestAnimationFrame(step);
}

/* ---------- Sideways scrolling between two points (experimental, Dan 2026-12-22) ---------- */
// Practice, while playing, a score zoomed wider than its view. Both are off by default (Follow the music):
// - scrollAlong: when the music up to the next point (or the end of the system) doesn't fit in the view, the view
//   moves along with it, so a system with a single point can be read to its end.
// - scrollDrift: when the next point on the same system will need a scroll, the view starts to drift there slowly in
//   the last 30% of the time before it; at the point itself it goes the rest of the way quickly (see follow).
const DRIFT_FROM = 0.7, DRIFT_PART = 0.35;
// The point shown after a[i]: the singer's next one, or one another part sings while the singer waits.
function nextShown(a, cur, oth) {
  let k = nextFor(a, cur, null); while (k < a.length && a[k].page == null) k = nextFor(a, k, null);
  if (mode === 'practice' && curPart()) for (let j = Math.max(cur, oth) + 1; j < k; j++) if (a[j].page != null && othPtAt(a, cur, a[j].t) === j) return j;
  return k;
}
// Where the music is on the page (x, 0–1) once part p of the time between two points has passed. Bars found on the
// system count as equally long; without them the music is taken to run evenly.
function musicX(bars, x0, x1, p) {
  const bs = (bars || []).filter(b => b > x0 + 0.004 && b < x1 - 0.004), xs = [x0, ...bs, x1];
  if (!bs.length) return x0 + (x1 - x0) * p;
  const len = xs.slice(1).map((x, i) => {
    const n = bars.findIndex(b => b >= x - 0.004), whole = n > 0 ? bars[n] - bars[n - 1] : 0, f = whole > 0 ? Math.min(1, (x - xs[i]) / whole) : 1;
    return n === 1 && f > 0.5 ? 1 : f;   // the first bar also holds the clef and key: a point after them is its start
  });
  let left = p * len.reduce((s, l) => s + l, 0);
  for (let i = 0; i < len.length; i++) { if (left <= len[i] || i === len.length - 1) return xs[i] + (xs[i + 1] - xs[i]) * Math.min(1, left / len[i]); left -= len[i]; }
  return x1;
}
let aheadAt = 0;
function scrollAhead(t) {
  const now = performance.now(), dt = Math.min(100, now - aheadAt); aheadAt = now;
  if (mode !== 'practice' || audio.paused || document.hidden || ls.get('follow', 'needed') === 'off') return;
  const along = ls.get('scrollAlong', false), drift = ls.get('scrollDrift', false); if (!along && !drift) return;
  if (isPages()) aheadIn(main, scoreEl, piece.anchors, piece.score, curIdx, othPt, t, dt, along, drift);
  if (splitOn() && compPages()) aheadIn(compMain, compEl, compAnchors(), piece.alt.score, compIdx, compOth, t, dt, along, drift);
}
function aheadIn(box, root, a, sc, cur, oth, t, dt, along, drift) {
  const i = oth >= 0 ? oth : cur, c = a[i], v = rests.get(box);
  if (!c?.pt || !v || v.anim || v.pk !== spotKey(c.page, c.pt) || box.scrollWidth <= box.clientWidth + 4) return;
  if (!ownView(box, v)) return dropView(box);   // scrolled by hand: it stays there until the next point
  const pg = root.querySelector(`.page[data-p="${c.page}"]`); if (!pg) return;
  const n = a[nextShown(a, cur, oth)], t1 = n ? n.t : (audio.duration || 0) * 1000, p = (t - c.t) / (t1 - c.t);
  if (!(t1 - c.t > 800) || !(p >= 0 && p <= 1)) return;
  const mr = box.getBoundingClientRect(), b = pg.getBoundingClientRect(), w = box.clientWidth, sy = systemAt(sc, c.page, c.pt[1]);
  const at = x => box.scrollLeft + b.left - mr.left + x * b.width;   // page x to scroll distance
  const area = pageArea(pg, b), onSys = !!n?.pt && n.page === c.page && Math.abs(n.pt[1] - c.pt[1]) < 0.04 && n.pt[0] > c.pt[0];
  const sysEnd = Math.min(sy?.bars?.length > 1 ? sy.bars.at(-1) : 1, (area.right - b.left) / b.width);
  const x1 = onSys ? n.pt[0] : Math.max(c.pt[0], sysEnd), x = at(musicX(sy?.bars, c.pt[0], x1, p));
  const most = box.scrollWidth - w, L = v.left, end = Math.min(most, at(x1) - w * 0.95);
  let want = L;
  if (along && end > L + 4) {
    // Hold until the music reaches 40% of the view, then keep pace with it until its end shows.
    const from = Math.max(at(c.pt[0]), L + w * 0.4), to = Math.min(at(x1), Math.max(end + w * 0.6, from + (end - L) * 0.7));
    const q = to > from ? Math.max(0, Math.min(1, (x - from) / (to - from))) : 1, k = 0.15;
    want = L + (end - L) * (q < k ? q * q / (2 * k) : q > 1 - k ? 1 - k - (1 - q) ** 2 / (2 * k) : q - k / 2) / (1 - k);   // soft start and stop
  } else if (drift && onSys && p > DRIFT_FROM) {
    const j = a.indexOf(n), go = followSpot(box, pg, true, n.pt, v, phraseEnd(a, j), null).left - L, d = (p - DRIFT_FROM) / (1 - DRIFT_FROM);
    // Never so far that the music being sung leaves the view on the left.
    if (go > 4) want = L + Math.max(0, Math.min(go * DRIFT_PART * d * d, x - L - w * 0.12));
  }
  if (Math.abs(want - v.x) < 0.2) return;
  v.ahead = true;
  putView(box, v, v.y, v.x + (want - v.x) * (1 - Math.exp(-dt / 120)));   // smooths a jump in time (a loop, a seek)
}
['touchmove', 'wheel'].forEach(ev => main.addEventListener(ev, () => { lastUserScroll = Date.now(); dropView(main); }, { passive: true }));

/* ---------- Modes ---------- */
const HINTS = {
  lyrics: { practice: '', sync: tx('Tap ● to record times. Type [ at the start of a line for parts and sections. Enter = new line, Shift+Enter or | = soft break, @- = no score point.'), breaks: tx('Tap a word to start a new segment there. Tap again to remove.') },
  pages: { practice: '', sync: tx('Tap the page where you are looking as it plays, or add Points first.'), breaks: '', points: '', margins: tx('Drag the handles to set the margins. Follow-along won’t scroll past them; the whole page still shows. Page 1 sets them for every page; other pages can have their own.') },
};
// Older "[Men]" / "[Women]" tags become "[T+B]" / "[S+A]" when the lyrics are edited (same meaning).
function renameOldPartTags() {
  const sc = piece?.score; if (sc?.kind !== 'lyrics' || !/\[\s*(?:men|women)\s*\]/i.test(sc.text || '')) return;
  const map = { men: 'T+B', women: 'S+A' };
  const lines = sc.text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((line, li) => {
    const m = line.match(/^(\s*)\[\s*(men|women)\s*\]/i); if (!m) return;
    const nw = m[1] + '[' + map[m[2].toLowerCase()] + ']', d = nw.length - m[0].length;
    lines[li] = nw + line.slice(m[0].length); if (!d) return;
    for (const a of piece.anchors || []) if (a.line === li && a.ch >= m[0].length) a.ch += d;
    for (const bk of sc.breaks || []) if (bk[0] === li && bk[1] >= m[0].length) bk[1] += d;
  });
  sc.text = lines.join('\n'); savePiece();
}
// Recording times: the record button beside Play shows or hides the row with Next, “For” and Undo. It never starts or
// stops the player, so the voice can be picked and the thumb is on Next before the music starts.
const canRec = () => mode === 'sync' && !!piece?.score && !videoOnly();
const recording = () => recOn && mode === 'sync';
const textHint = () => recording() ? tx('Press play, then Next as each underlined line starts.') : HINTS.lyrics.sync;
function setRec(on) {
  if (on === recOn || (on && !canRec())) return;
  recOn = on; if (!on) rerec = null;
  // “For” shows only while recording, so with recording off edits are for All; the choice comes back with the next recording.
  const f = on ? recFor : ''; if (!on) recFor = editFor;
  if (f !== editFor) setEditFor(f);
  setMode(mode, true); refreshGutter(); highlight(true);
}
function syncRecUi() {
  const b = $('#recBtn'), on = recording();
  b.hidden = !canRec(); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.title = on ? tx('Stop recording times') : tx('Record times'); b.setAttribute('aria-label', tx('Record times'));
  $('#syncRow').hidden = !on || !canRec();
  syncUndoIco();
}
// With the recording row hidden, Undo for time changes sits in the player bar once there is something to undo.
function syncUndoIco() { $('#undoIco').hidden = !canRec() || recOn || !undoStack.length; }
function setMode(m, silent) {
  if (m === 'sync') renameOldPartTags();
  if (m !== 'sync') commitLyricEdits(); else if (rawTa?.isConnected) applyRaw();
  if (m === 'breaks' && piece.score?.kind !== 'lyrics') m = 'practice';
  if ((m === 'points' || m === 'margins') && !isPages()) m = 'practice';
  if (m !== mode) rerec = null;
  const leftPrev = prevOn && m !== 'sync'; if (leftPrev) prevOn = false;
  if (mode === 'practice' && m !== 'practice') letFollow();
  const leftMargins = mode === 'margins' && m !== 'margins';
  mode = m; takeActive = false; navSoon(); $('#pieceView').classList.toggle('practicing', m === 'practice');
  [...$('#modeCtl').children].forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m ? 'true' : 'false'));
  const ed = m !== 'practice'; $('#editBar').hidden = true; $('#timesBtn').hidden = !ed; $('#modeCtl').hidden = true; $('#tpanel').hidden = !ed || !tpOpen; if (ed && tpOpen) requestAnimationFrame(renderTPanel);
  const eb = $('#editBtn'); eb.setAttribute('aria-pressed', ed ? 'true' : 'false'); eb.textContent = ed ? tx('Done') : tx('Edit'); eb.setAttribute('aria-label', ed ? tx('Done editing') : tx('Edit timings, points and text'));
  main.className = 'mode-' + m;
  const kind = piece.score?.kind === 'lyrics' ? 'lyrics' : 'pages';
  $('#hint').textContent = piece.score ? HINTS[kind][m] : ''; $('#hint').classList.remove('expanded'); $('#hint').setAttribute('aria-expanded', 'false');
  if (m === 'practice') recOn = false;
  syncRecUi(); updateRerecUi();
  renderForBtn(); renderTrackRow();
  $('#loopBtn').hidden = m === 'sync';
  if (videoOnly()) $('#hint').textContent = piece.anchors.length ? '' : tx('Add timestamps like “0:45” at the start of lyric lines (⋯ › Edit lyrics) to link lines to the video.');
  const stepper = kind === 'lyrics' || points().length > 0;
  $('#nextBtn').hidden = !stepper;
  $('#undoBtn').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' + tx('Undo');
  $('#undoBtn').style.flex = stepper ? '' : '1';
  $('#undoBtn').style.minHeight = stepper ? '' : '40px';
  syncPdfBar();
  if (m !== 'sync' && m !== 'points') ptEdit = false;
  if (kind === 'lyrics' && m === 'sync') $('#hint').textContent = textHint();
  if (kind === 'pages' && m === 'sync') $('#hint').textContent = points().length && !recOn ? tx('Tap ● to record times. To add, move or remove points, tap Point.') : points().length ? tx('Press Next as the music reaches each point. To add, move or remove points, tap Point.') : tx('Tap Point to add numbered points, then press play and Next at each one.');
  if (ptOn()) { if (selPoint == null || selPoint >= points().length) selPoint = points().length - 1; updatePointsHint(); }
  if (piece.score?.kind === 'lyrics' && (leftPrev || (scoreEl.isContentEditable || !!rawTa?.isConnected) !== lyricEditable())) renderLyrics();
  syncTextBtns();
  if (isPages()) { renderDots(); renderMargins(); }
  if (splitOn()) { renderCompPoints(); if (piece.alt?.score?.kind === 'lyrics' && compEl.classList.contains('editing') !== (m !== 'practice')) renderComp(); }
  if (leftMargins && pdfDoc) drawPdfPages(++renderToken);   // sharper now that the kept part is wider
  if (m !== 'practice') autoFirstTime();
  markEditPane();
  renderStepRow(); ensureClock(); syncViewOnly();
  if (!silent) highlight(true);
}
$('#modeCtl').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) setMode(b.dataset.mode); });
$('#editBtn').addEventListener('click', () => {
  if (piece?.noViews) { piece.noViews = false; savePiece(); renderViewCtl(); }
  if (mode !== 'practice') { setMode('practice'); return; }
  if (videoOnly()) return isPages() ? setMode('points') : editToolsSheet();
  setMode('sync');
});
// Timings panel (Edit mode): every timing with nudges; tap the time to hear it.
let tpOpen = false, tpT = 0;
function tpLabel(a) {
  if (a.page != null) { const pts = points(), k = a.pid ? pts.findIndex(q => q.id === a.pid) : -1; return k >= 0 ? tx('Point {n} · page {page}', { n: k + 1, page: a.page + 1 }) : tx('Page {page} spot', { page: a.page + 1 }); }
  return anchorLabel(a);
}
function setTPanel(on) { tpOpen = on; $('#tpanel').hidden = !on || mode === 'practice'; $('#timesBtn').setAttribute('aria-pressed', on ? 'true' : 'false'); if (on) { letFollow($('#tpList')); renderTPanel(); } }
window.tpDirty = () => { if (!tpOpen || $('#tpanel').hidden) return; cancelAnimationFrame(tpT); tpT = requestAnimationFrame(renderTPanel); };
// One list of timestamps: each row can carry a lyric line, a score point, both, or neither (added, linked later).
function tpRows() {
  const { lv, sv } = viewsOf(piece), rows = [];
  const lmd = lv ? (lv.active ? model || lyricModel(lv.score) : lyricModel(lv.score)) : null;
  const mp = lv && sv ? linkMaps(sv, lv.score, lmd) : null;
  if (sv) for (const a of ownOnly(viewAnchors(piece, sv))) rows.push({ t: a.t, pa: a });
  if (lv) for (const a of viewAnchors(piece, lv)) { const r = a.id && rows.find(x => !x.la && x.pa?.id === a.id); if (r && (!a.via || mp.jumps.has(segOf(a, lmd)))) r.la = a; else if (!a.via) rows.push({ t: a.t, la: a }); }   // a line that only follows its point (Auto) is not a link: it isn't named
  for (const a of piece.loose || []) rows.push({ t: a.t, lo: a });
  rows.sort((a, b) => a.t - b.t);
  return { rows, lv, sv, lmd };
}
const loosePt = (l, pts) => l?.pid ? pts.findIndex(q => q.id === l.pid) + 1 : 0;   // the point a replaced time was for
function renderTPanel() {
  const list = $('#tpList'); if (!piece || $('#tpanel').hidden) return;
  const keep = list.scrollTop; list.textContent = '';
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  $('#tpCount').textContent = rows.length ? tx('{n} · tap a time to hear it', { n: rows.length }) : '';
  if (!rows.length) list.append(h('li', { class: 'muted small', style: 'padding:10px' }, tx('No timings yet. Press play and Next, or + Add.')));
  const segName = a => { const k = segOf(a, lmd); return k >= 0 ? lmd.segs[k].text : tx('Line {n}', { n: a.line + 1 }); };
  const ptName = a => { const k = a.pid ? pts.findIndex(q => q.id === a.pid) : -1; return k >= 0 ? tx('Point {n}', { n: k + 1 }) : tx('Page {page} spot', { page: a.page + 1 }); };
  rows.forEach((r, i) => {
    const nudge = d => h('button', { type: 'button', 'aria-label': (d > 0 ? tx('Later by {s} seconds', { s: Math.abs(d) / 1000 }) : tx('Earlier by {s} seconds', { s: Math.abs(d) / 1000 })), onclick: () => tpEdit(r, 'nudge', d) }, (d > 0 ? '+' : '−') + (Math.abs(d) / 1000).toFixed(1));
    const lab = h('span', { class: 'lab' },
      r.la ? h('span', { class: 'tl', text: '♪ ' + segName(r.la) }) : null,
      r.pa ? h('span', { class: 'tp', text: '● ' + ptName(r.pa) }) : null,
      !r.la && !r.pa ? h('span', { class: 'muted', text: loosePt(r.lo, pts) ? tx('Not linked, was point {n}', { n: loosePt(r.lo, pts) }) : tx('Not linked yet') }) : null,
      r.la && !r.pa ? lineConflicts(r.la).filter(c => !c.lo).map(c => h('span', { class: 'tconf', text: tx('Point {n} is at {time}.', { n: c.n, time: fmt(c.t, true) }) })) : null);
    const links = h('div', { class: 'lnk', hidden: !r.lo });
    if (lv) { const sel = h('select', { 'aria-label': tx('Lyric line'), onchange: e => tpEdit(r, 'line', e.target.value) }, h('option', { value: '' }, tx('♪ no line')), lmd.segs.map((sg, k) => sg.with != null ? null : h('option', { value: k }, sg.text.slice(0, 34)))); sel.value = r.la ? String(segOf(r.la, lmd)) : ''; links.append(sel); }
    if (sv && pts.length) { const sel = h('select', { 'aria-label': tx('Score point'), onchange: e => tpEdit(r, 'point', e.target.value) }, h('option', { value: '' }, tx('● no point')), pts.map((q, k) => h('option', { value: k }, tx('Point {n} · p.{page}', { n: k + 1, page: q.page + 1 })))); sel.value = r.pa?.pid ? String(pts.findIndex(q => q.id === r.pa.pid)) : ''; links.append(sel); }
    const ap = anchorParts(r.la || r.pa || {}, lmd);
    if (r.la || r.pa) lab.prepend(h('button', { type: 'button', class: 'pchip', 'data-p': ap || 'all', 'aria-label': tx('For {partsLabel}. Change', { partsLabel: partsLabel(ap) }), onclick: e => { e.stopPropagation(); tagSheet(r); } }, partsLabel(ap)));
    lab.setAttribute('role', 'button'); lab.tabIndex = 0; lab.title = tx('Show on the score / in the lyrics');
    lab.onclick = () => tpShow(r, i);
    list.append(h('li', { class: 'tp-row' + (i === tpSel ? ' picked' : ''), 'data-t': r.t },
      h('button', { class: 'tt', type: 'button', 'aria-label': tx('Hear from {time}', { time: fmt(r.t, 1) }), onclick: () => { lastUserScroll = 0; seekTo(Math.max(0, r.t - 1000)); audio.play().catch(() => {}); } }, fmt(r.t, 1)),
      lab,
      h('div', { class: 'nd' }, nudge(-500), nudge(-100), nudge(100), nudge(500),
        links.childNodes.length ? h('button', { type: 'button', class: 'lkb', 'aria-label': tx('Link to a line or point'), onclick: () => { links.hidden = !links.hidden; } }, '🔗') : null,
        h('button', { type: 'button', class: 'del', 'aria-label': tx('Delete this timing'), onclick: () => tpEdit(r, 'delete') }, '✕')),
      links));
  });
  list.scrollTop = keep; tpFollow(true); renderTFoot();
}
// Tapping a row's label selects its score point and lyric line and brings them into view.
let tpSel = -1;
function tpBring(box, el, fy) {
  if (!el || box.hidden) return;
  const br = box.getBoundingClientRect(), er = el.getBoundingClientRect();
  const y = er.top + (fy == null ? 0 : fy * er.height) - br.top;
  const panel = $('#tpanel'), pr = !panel.hidden && innerWidth < 720 ? panel.getBoundingClientRect() : null;
  const visH = pr ? Math.max(80, Math.min(br.bottom, pr.top) - br.top) : br.height;
  glide(box, box.scrollTop + y - visH * 0.35, box.scrollLeft);
}
function tpShow(r, i) {
  tpSel = i; lastUserScroll = compUserScroll = Date.now();
  $('#tpList').querySelectorAll('.tp-row.picked').forEach(e => e.classList.remove('picked'));
  $('#tpList').children[i]?.classList.add('picked');
  document.querySelectorAll('.seg.pick, .marker.pick, .pnum.pick').forEach(e => e.classList.remove('pick'));
  const { lv, sv } = viewsOf(piece);
  if (r.pa) {
    const pts = sv.score.points || [], k = r.pa.pid ? pts.findIndex(q => q.id === r.pa.pid) : -1;
    const root = sv.active ? scoreEl : compEl, box = sv.active ? main : compMain;
    if (sv.active && k >= 0) { selPoint = k; renderDots(); updatePointsHint(); }
    const pg = root.querySelector(`.page[data-p="${r.pa.page}"]`);
    const el = k >= 0 && sv.active ? root.querySelector(`.pnum[data-q="${k}"]`) : null;
    el?.classList.add('pick');
    if (pg) tpBring(box, pg, r.pa.pt[1]);
  }
  if (r.la) {
    const root = lv.active ? scoreEl : compEl, box = lv.active ? main : compMain, md = lv.active ? model : compModel;
    const k = md ? segOf(r.la, md) : -1, el = k >= 0 ? root.querySelector(`.seg[data-i="${k}"]`) : null;
    if (el) { el.classList.add('pick'); tpBring(box, el); }
  }
  if (!r.pa && !r.la) toast(tx('This timestamp is not linked yet. Use 🔗 to link it.'));
}
function tpEdit(r, op, v) {
  const { lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  const lList = lv ? viewAnchors(piece, lv) : null, pList = sv ? viewAnchors(piece, sv) : null;
  piece.loose = piece.loose || [];
  const drop = (list, a) => { const k = list.indexOf(a); if (k >= 0) list.splice(k, 1); };
  pushUndo(); takeActive = false;
  if (op === 'nudge') { for (const a of [r.la, r.pa, r.lo]) if (a) { a.t = Math.max(0, a.t + v); delete a.auto; } }
  else if (op === 'delete') { if (r.la) drop(lList, r.la); if (r.pa) drop(pList, r.pa); if (r.lo) drop(piece.loose, r.lo); }
  else if (op === 'line') { if (r.la) drop(lList, r.la); r.la = null; if (v !== '') { const sg = lmd.segs[+v]; r.la = { t: r.t, line: sg.line, ch: sg.ch }; lList.push(r.la); } }
  else if (op === 'point') { if (r.pa) drop(pList, r.pa); r.pa = null; if (v !== '') { const q = pts[+v]; r.pa = { t: r.t, page: q.page, pt: q.pt.slice(), pid: q.id }; pList.push(r.pa); } }
  if (op === 'line' || op === 'point') { if (r.la || r.pa) { if (r.lo) drop(piece.loose, r.lo); } else if (!r.lo) piece.loose.push({ t: r.t }); }
  // Linking a section without words to a point by hand is a real link ("@N"), as opposed to following in order.
  if ((op === 'line' || op === 'point') && r.la && r.pa?.pid) { const mp = linkMaps(sv, lv.score, lmd), k = segOf(r.la, lmd), sg = lmd.segs[k];
    if (weakSeg(lmd, mp, k)) lv.score.links = [...(lv.score.links || [...mp.jumps].map(([x, i]) => ({ point: i + 1, line: lmd.segs[x].line, ch: lmd.segs[x].ch }))), { point: pts.findIndex(q => q.id === r.pa.pid) + 1, line: sg.line, ch: sg.ch }]; }
  for (const l of [lList, pList, piece.loose]) l?.sort((a, b) => a.t - b.t);
  deriveLinked(op === 'point' ? 'sheet' : 'lyrics'); refreshGutter();
  savePiece(); curIdx = -2; compIdx = -2; renderDots(); tick(); renderTPanel();
  if (audio.paused && audio.src && op === 'nudge') seekTo(r.t + v + 5, true);
}
// Reset: give the timestamps (all of them, in time order) to the score points 1, 2, 3... or to the lyric lines in order.
function tpClearLoose() { pushUndo(); takeActive = false; const n = piece.loose.length; piece.loose = []; savePiece(); refreshGutter(); renderTPanel(); toast(txn('Removed {n} unlinked times. Undo brings them back.', n)); }
function tpReset(kind) {
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  const times = rows.map(r => r.t);
  piece.loose = piece.loose || [];
  pushUndo(); takeActive = false;
  let n = 0;
  if (kind === 'points') { const out = times.slice(0, pts.length).map((t, i) => ({ t, page: pts[i].page, pt: pts[i].pt.slice(), pid: pts[i].id })); n = out.length; setViewAnchors(piece, sv, out); }
  else { const segs = lmd.segs.filter(x => !x.fin && x.with == null), out = times.slice(0, segs.length).map((t, i) => ({ t, line: segs[i].line, ch: segs[i].ch })); n = out.length; setViewAnchors(piece, lv, out); }
  const used = new Set([...(sv ? viewAnchors(piece, sv) : []), ...(lv ? viewAnchors(piece, lv) : [])].map(a => Math.round(a.t)));
  piece.loose = times.filter(t => !used.has(Math.round(t))).map(t => ({ t }));
  forgetTimes(); deriveLinked(); refreshGutter();
  vCache = null; savePiece(); curIdx = -2; compIdx = -2; renderDots(); tick(); highlight(true); renderTPanel();
  const left = times.length - n;
  toast((kind === 'points' ? txn('{n} timestamps given to the points in order.', n) : txn('{n} timestamps given to the lyric lines in order.', n)) + (left > 0 ? ' ' + txn('{n} left unlinked.', left) : ''), 4500);
}
function renderTFoot() {
  const f = $('#tpFoot'); f.textContent = '';
  const { lv, sv } = viewsOf(piece), hasPts = !!(sv && (sv.score.points || []).length);
  const nl = piece.loose?.length || 0; f.hidden = !lv && !hasPts && !nl;
  const mk = (kind, label) => { const b = h('button', { class: 'btn', type: 'button', onclick: () => { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = tx('Tap again to reset'); setTimeout(() => { b.classList.remove('armed'); b.textContent = label; }, 3000); return; } tpReset(kind); } }, label); return b; };
  f.append(...[h('span', { class: 'muted' }, tx('Reset in order:')), hasPts ? mk('points', tx('Points')) : null, lv ? mk('lyrics', tx('Text')) : null, nl ? h('button', { class: 'btn', type: 'button', onclick: tpClearLoose }, txn('Remove {n} unlinked', nl)) : null].filter(Boolean));
}
function tpAdd() {
  const t = Math.round(nowMs()); piece.loose = piece.loose || []; piece.loose.push({ t }); piece.loose.sort((a, b) => a.t - b.t);
  savePiece(); renderTPanel();
  const row = [...$('#tpList').children].find(x => +x.dataset.t === t); row?.scrollIntoView({ block: 'nearest' }); row?.querySelector('.lnk')?.removeAttribute('hidden');
  toast(tx('Added a timestamp at {time}. Link it to a line or point with 🔗.', { time: fmt(t, 1) }));
}
function tpFollow(force) {
  if (!tpOpen || $('#tpanel').hidden) return;
  const list = $('#tpList'), t = nowMs(); let cur = null;
  for (const r of list.children) if (r.dataset.t != null && +r.dataset.t <= t + 30) cur = r;
  if (!force && cur?.classList.contains('cur')) return;
  list.querySelectorAll('.tp-row.cur').forEach(e => e.classList.remove('cur'));
  if (!cur) return; cur.classList.add('cur');
  const lr = list.getBoundingClientRect(), rr = cur.getBoundingClientRect();
  if (!viewHeld(list) && (rr.top < lr.top || rr.bottom > lr.bottom)) list.scrollTop += rr.top - lr.top - lr.height / 3;
}
$('#timesBtn').addEventListener('click', () => setTPanel(!tpOpen));
$('#rawBtn').addEventListener('click', () => setTextLook(prevOn || !rawOn, false));
$('#txPrevBtn').addEventListener('click', () => setTextLook(rawOn, !prevOn));
$('#tpClose').addEventListener('click', () => setTPanel(false));
$('#tpAdd').addEventListener('click', tpAdd);

/* ---------- Sync: stamping anchors ---------- */
// Both views' timings (copy and stretch change them all).
const timesSnap = more => JSON.stringify({ m: piece.anchors, a: piece.alt?.anchors || [], l: piece.loose || [], ...more });
function pushUndoAll() { undoStack.push(timesSnap()); }
function pushUndo() { undoStack.push(timesSnap()); if (undoStack.length > 200) { undoStack.shift(); takeDepth = Math.max(0, takeDepth - 1); } syncUndoIco(); }
function stamp(make) {
  if (!audio.src || !activeTrack) { toast(tx('Add a practice track first.')); return; }
  const t = Math.max(0, Math.round(nowMs() - offsetMs * (speed / 100)));
  const before = piece.anchors;
  pushUndo();
  let cleared = 0, late = 0;
  const lyr = isLyrics() && !!model, start = !takeActive;
  // Score points: a new take replaces the timings after this moment. Lyrics: it replaces this line and the lines below (text order).
  if (start) { takeDepth = undoStack.length - 1; if (!lyr) { const keep = before.filter(a => a.t < t || (a.parts || '') !== editFor); cleared = before.length - keep.length; piece.anchors = keep; } takeActive = true; }
  const a = make(t);
  if (a && lyr && a.line != null && lateSeg(segOf(a))) { toast(tx('This track has one verse. Later verses reuse its timings.')); piece.anchors = before; undoStack.pop(); if (start) takeActive = false; return; }
  if (!a) { piece.anchors = before; undoStack.pop(); if (start) takeActive = false; return; }
  piece.anchors = [...piece.anchors, a];
  if (lyr && a.line != null) {
    const pos = timingPos(), s = pos.get(a), was = piece.anchors.length;
    // At the start of a take: everything from this line down. During a take: later lines timed before this tap.
    piece.anchors = piece.anchors.filter(x => x === a || !(x.line != null && editsTiming(x) && (pos.get(x) ?? -1) >= s && (start || x.t < a.t)));
    if (start) cleared = was - piece.anchors.length; else late = was - piece.anchors.length;
  }
  piece.anchors.sort((x, y) => x.t - y.t);
  if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
  deriveLinked();
  refreshGutter();
  if (late) toast(txn('Cleared {n} later lines timed before this one. Undo brings them back.', late), 4200);
  else if (cleared) toast(lyr ? txn('Recording from this line. {n} timings from here down were replaced. Undo brings them back.', cleared) : txn('Recording from {time}. {n} later timings were replaced. Undo brings them back.', cleared, { time: fmt(t) }), 4200);
  savePiece(); curIdx = -2; renderDots(); tick();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
}
function undo() {
  commitLyricEdits();
  if (!undoStack.length) return toast(tx('Nothing to undo.'));
  const u = JSON.parse(undoStack.pop()); syncUndoIco();
  piece.anchors = u.m; if (piece.alt) piece.alt.anchors = u.a; if (u.l) piece.loose = u.l; vCache = null; compIdx = -2; forgetTimes();
  // Filling a section with points also added lines, and picking a point changed links: they go back too, unless the text was changed since.
  const back = u.s && isLyrics() && piece.score.text === u.now; if (back) { piece.score = { ...piece.score, ...u.s }; if (!u.s.links) delete piece.score.links; vCache = null; altMd = null; opCache = {}; model = lyricModel(piece.score); }
  if (undoStack.length <= takeDepth) takeActive = false;
  if (rerec) { if (undoStack.length < rerec.depth) rerec = null; else if (rerec.hist.length > undoStack.length - rerec.depth) { const p = rerec.hist.pop(); rerec.seg = p.seg; rerec.last = p.last; } updateRerecUi(); }
  // Paused, the views stay where they are (Dan, to-do 76): undo doesn't scroll to the current line or point.
  if (audio.paused) lastUserScroll = compUserScroll = Date.now();
  if (back) { deriveLinked(); savePiece(); renderLyrics(); renderComp(); curIdx = -2; tick(); return; }
  deriveLinked(); savePiece(); curIdx = -2; renderDots(); tick(); highlight(true); refreshGutter();
}
// The first lyric line (not a [Verse 1] label or a [T+B] label line), or an empty first section like [Intro], starts
// at 0:00 when it has no time of its own. It never replaces a time on that line. Removing that 0:00 by hand keeps it
// off until the first line changes (piece.noAutoStart holds that line's words; an older `true` no longer counts).
// textEdit: after a text change, an [Intro] typed above a line that starts at 0:00 takes that 0:00 over.
// Lines of marks only ("[m.17]") are skipped: the first section or words line starts.
// That automatic 0:00 carries auto: 1 and is left out of the raw text view; a time set by hand (typed, Now, Next) has no flag.
const firstSeg = () => model?.segs.find(x => !x.mark);
const firstKey = () => { const sg = firstSeg(); return sg ? (sg.empty ? '[' : '') + sg.text : ''; };
function autoFirstTime(textEdit) {
  const sg = firstSeg();
  if (!isLyrics() || !sg || (typeof piece.noAutoStart === 'string' && piece.noAutoStart === firstKey())) return false;
  const i0 = sg.index, i1 = model.segs.find(x => x.index > i0 && !x.mark)?.index;
  if (piece.anchors.some(a => a.line != null && segOf(a) === i0)) return false;
  if (piece.anchors.some(a => a.line != null && a.line !== END_LINE && segOf(a) >= 0 && segOf(a) < i0)) return false;   // a timed bar line above it starts the piece
  const z = sg.empty && i1 != null ? piece.anchors.find(a => a.line != null && a.t === 0 && !a.parts && segOf(a) === i1) : null;
  // Pieces timed before empty sections could be timed: an untimed [Intro] above a 0:00 line stays as it is when opened.
  if (sg.empty && piece.anchors.some(a => a.line != null && a.t === 0) && !(textEdit && z)) return false;
  piece.anchors = [{ t: 0, line: sg.line, ch: sg.ch, auto: 1 }, ...piece.anchors.filter(a => a !== z)].sort((a, b) => a.t - b.t);
  if (isLinked(piece)) deriveLinked('lyrics');
  savePiece(); curIdx = -2; tick(); refreshGutter();
  return true;
}
// One-verse audio: Sync stops at the end of the first pass (first verse plus sections like the chorus that come before the next verse).
// One-verse tracks: timings typed or imported on later verses are dropped (those verses reuse the first verse's times).
function dropLateVerseTimings() {
  if (!isLyrics() || !model) return 0;
  const lim = onePassEnd(); if (lim >= model.segs.length) return 0;
  const keep = piece.anchors.filter(a => a.line == null || !lateSeg(segOf(a))), n = piece.anchors.length - keep.length;
  if (!n) return 0;
  piece.anchors = keep; deriveLinked(); savePiece(); curIdx = -2; tick(); highlight(true); refreshGutter();
  toast(txn('This track has one verse, so {n} timings on later verses were left out. Later verses reuse the first verse’s times.', n), 5000);
  return n;
}
// One-verse track: lines after the first pass take no timings of their own. The end of the piece still does.
const lateSeg = k => k >= onePassEnd() && !isFin(model, k);
function onePassEnd() {
  if (!timingTracks().some(t => t.oneVerse) || !model?.lineSegs) return Infinity;   // the tracks that share this timing
  if (opCache.md === model) return opCache.v;
  opCache = { md: model, v: onePassCalc() }; return opCache.v;
}
let opCache = {};
function onePassCalc() {
  const blocks = verseInfo(model, []).blocks; if (blocks.length < 2) return Infinity;
  const stem = b => b.name ? secStem(b.name) : '';
  const labelled = blocks.some(b => b.name);
  const seen = new Set(); let end = -1;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (i > 0 && (b.virtual || (labelled ? stem(b) && seen.has(stem(b)) : b.lines.length === blocks[0].lines.length))) break;
    seen.add(stem(b));
    for (const l of b.lines) for (const sg of model.lineSegs[l]) end = Math.max(end, sg.index);
  }
  return end + 1;
}
// Timing for some parts (e.g. T+B or S+A+T): Next goes only to lines tagged with exactly those parts. All: every line.
const linePartsOf = line => { const x = model?.timeParts[line] || ''; return x === 'SATB' ? '' : x; };
function nextSegFor(cs) { const cpy = cs >= 0 && copyOfSeg(cs); if (cpy?.same && cpy.segs[0] === cs) cs = cpy.segs[cpy.segs.length - 1]; let n = cs + 1; const p = editFor;
  // Lines of marks only ("[m.17]") are skipped unless they already have a time (set one from the gutter).
  const markOff = i => model.segs[i].mark && !piece.anchors.some(a => a.line === model.segs[i].line);
  while (n < model.segs.length && !model.segs[n].fin && ((p && linePartsOf(model.segs[n].line) !== p) || model.segs[n].with != null || markOff(n))) n++; if (n >= onePassEnd() && !isFin(model, n)) return cs >= 0 && cs < model.fin ? model.fin : model.segs.length; return n; }
function nextSeg() {
  commitLyricEdits();
  if (!model) return;
  if (rerec) return rerecNext();
  // Text: re-recording is the default. Next times the line after the one playing and replaces only that line's time
  // (for the part being edited); the lines below keep theirs. Later Nexts go on line by line until the player is moved.
  if (isLyrics()) {
    if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
    const i = findIdx(nowMs()), cs = i >= 0 ? segOf(piece.anchors[i]) : -1, n = nextSegFor(cs);
    if (n >= model.segs.length && editFor && !model.segs.some(sg => !sg.fin && linePartsOf(sg.line) === editFor)) return toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200);
    if (n >= model.segs.length) return toast(onePassEnd() < model.segs.length ? tx('That was the last line of the verse. The other verses reuse these timings.') : tx('That was the last line.'));
    stretchFrom = null; takeActive = false;
    rerec = { seg: n, last: null, hist: [], depth: undoStack.length, auto: true };
    return rerecNext();
  }
  stamp(t => {
    const i = findIdx(t), cs = i >= 0 ? segOf(piece.anchors[i]) : -1, n = nextSegFor(cs);
    if (n >= model.segs.length && editFor && !model.segs.some(sg => !sg.fin && linePartsOf(sg.line) === editFor)) { toast(tx('No line is tagged {partsLabel}. Tag lines [{partsLabel2}], or pick other parts in “Timings for”.', { partsLabel: partsLabel(editFor), partsLabel2: partsLabel(editFor) }), 4200); return null; }
    if (n >= model.segs.length) { toast(onePassEnd() < model.segs.length ? tx('That was the last line of the verse. The other verses reuse these timings.') : tx('That was the last line.')); return null; }
    const lp = model.timeParts[model.segs[n].line] || '';
    return { t, line: model.segs[n].line, ch: model.segs[n].ch, parts: editFor && editFor !== lp ? editFor : undefined };
  });
}
/* ---------- Re-recording ---------- */
// Re-record from a chosen line: each Next replaces the time of the marked line (for the part being edited) and marks the
// line after it. Every other time stays as it is; the time just recorded gets its own mark, the focus stays on the next line.
function startRerec(seg) {
  commitLyricEdits();
  if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
  if (!model?.segs[seg]) return;
  if (!recOn) { recFor = editFor; setRec(true); }
  stretchFrom = null; takeActive = false;
  rerec = { seg, last: null, hist: [], depth: undoStack.length };
  // Start a little before this line (its own time, or the time of the closest timed line above it).
  let from = lineTiming(seg)?.t;
  if (from == null) for (let k = seg - 1; k >= 0 && from == null; k--) from = lineTiming(k)?.t;
  lastUserScroll = 0;
  playFrom(Math.max(0, (from ?? 0) - 2000));
  updateRerecUi(); refreshGutter(); highlight(true);
  toast(tx('Re-recording. Press Next as each marked line starts. The other times stay as they are.'), 4200);
}
function stopRerec(msg) {
  if (!rerec) return;
  rerec = null; updateRerecUi(); refreshGutter(); curIdx = -2; tick(); highlight(true);
  if (msg) toast(msg);
}
function rerecNext() {
  if (!audio.src || !activeTrack) return toast(tx('Add a practice track first.'));
  const seg = rerec.seg, sg = model.segs[seg];
  if (!sg || lateSeg(seg)) return stopRerec(tx('That was the last line. Re-recording ended.'));
  const t = Math.max(0, Math.round(nowMs() - offsetMs * (speed / 100)));
  const lp = model.timeParts[sg.line] || '';
  const old = lineTimings(seg).find(x => editsTiming(x));
  pushUndo();
  rerec.hist.push({ seg, last: rerec.last });
  const a = { t, line: sg.line, ch: sg.ch, parts: editFor && editFor !== lp ? editFor : undefined };
  piece.anchors = [...piece.anchors.filter(x => x !== old), a].sort(byT);
  if (!piece.mapTrack && activeTrack !== SILENT) piece.mapTrack = activeTrack;
  rerec.last = a;
  fillCopy(seg);
  const n = nextSegFor(seg);
  deriveLinked(); savePiece(); curIdx = -2; renderDots();
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
  if (n >= model.segs.length) { rerec.seg = n; refreshGutter(); stopRerec(rerec.auto ? tx('That was the last line.') : tx('That was the last line. Re-recording ended. Undo brings back the old time.')); return; }
  rerec.seg = n;
  refreshGutter(); tick(); highlight(true);
  if (badTimes().has(a)) toast(tx('This time is out of order with the lines around it (shown red).'));
}
// The time just recorded (matched by value, since Undo restores copies of the timings).
function isJust(a) { const l = rerec?.last; return !!l && a.t === l.t && a.line === l.line && a.ch === l.ch && (a.parts || '') === (l.parts || ''); }
function updateRerecUi() {
  const b = $('#rerecStop'); if (!b) return;
  b.hidden = !rerec || rerec.auto || mode !== 'sync';
  $('#nextBtn').classList.toggle('rerec', !!rerec && !rerec.auto && mode === 'sync');
}
function toggleBreak(line, ch) {
  const segs = model.lineSegs[line]; if (!segs?.length) return;
  if (ch <= segs[0].ch) return toast(tx('A segment already starts here, at the start of the line.'));
  const br = piece.score.breaks || (piece.score.breaks = []);
  const k = br.findIndex(([l, c]) => l === line && c === ch);
  if (k >= 0) br.splice(k, 1); else br.push([line, ch]);
  savePiece(); renderLyrics(); curIdx = -2; tick();
}
function seekToSeg(i) {
  i = timeSeg(model, i); const vc = verses(); let vChanged = false;
  if (vc && vc.vi.count > 1) {
    const b = vc.vi.blockOfLine.get(model.segs[i]?.line);
    const want = b?.base ? b.verse : b?.timed ? 0 : (piece.verse || 0);
    if (want !== (piece.verse || 0)) { piece.verse = want; vCache = null; savePiece(); renderTracks(); navSoon(); vChanged = true; }
    const m2 = verses(); if (m2.v > 0) i = timeSeg(model, m2.map.inv.get(i) ?? i);
  }
  const occ = []; piece.anchors.forEach((a, k) => { if (segOf(a) === i) occ.push(k); });
  if (noAudio() && mode === 'practice' && (!occ.length || audio.paused)) return setManual(i, occ.length ? piece.anchors[occ[0]].t + 5 : null);
  if (!occ.length && viewOn()) return setManual(i);
  if (!occ.length) return toast(tx('This line has no timing yet. Use Sync to add it.'));
  let k = occ[0];
  if (curIdx >= 0 && segOf(piece.anchors[curIdx]) === i) k = occ.find(x => x > curIdx) ?? occ[0];
  if (videoOnly()) { curIdx = k; highlight(true); setYtLink(piece.anchors[k].t, model.segs[i]?.text); return; }
  lastUserScroll = 0; compUserScroll = 0; seekPlay(piece.anchors[k].t + 5); showScoreAt(piece.anchors[k].t + 5);
  if (vChanged) highlight(true);   // same audio time in another verse: move the highlight to that verse's line
}
// A tapped line that another part sings first (S+A start the verse, T+B come in later): the singer's own timing
// is still an earlier one, so the score would stay where it was. Scroll the score to the tapped spot anyway;
// the marker and following go on as usual once the singer's own timing comes.
function showScoreAt(t) {
  if (mode !== 'practice' || !piece) return;
  const views = [];
  if (isPages()) views.push([piece.anchors, scoreEl, main, piece.score, () => curIdx]);
  if (splitOn() && compPages()) views.push([compAnchors(), compEl, compMain, piece.alt.score, () => compIdx]);
  if (views.length) requestAnimationFrame(() => {
    for (const [a, root, box, sc, own] of views) {
      let k = -1; for (let j = 0; j < a.length && a[j].t <= t; j++) if (a[j].page != null && a[j].pt) k = j;
      if (k < 0 || k <= own()) continue;   // the singer's own spot is this one already, or a later one
      const pg = root.querySelector(`.page[data-p="${a[k].page}"]`); if (!pg) continue;
      follow(pg, true, a[k].pt, box, phraseEnd(a, k), curStaff(a[k], sc));
    }
  });
}

// Points mode: drag a numbered point to move it (keeps its number and timing).
let ptDrag = null, ptDragEnd = 0;
scoreEl.addEventListener('pointerdown', e => {
  const pn = e.target.closest('.pnum'); if (!ptOn() || !pn || e.button > 0) return;
  ptDrag = { el: pn, i: +pn.dataset.q, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  try { pn.setPointerCapture(e.pointerId); } catch {}
});
scoreEl.addEventListener('pointermove', e => {
  if (!ptDrag || e.pointerId !== ptDrag.id) return;
  if (!ptDrag.moved && Math.hypot(e.clientX - ptDrag.x, e.clientY - ptDrag.y) < 6) return;
  ptDrag.moved = true; ptDrag.el.classList.add('dragging'); e.preventDefault();
  const pg = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList?.contains('page') && scoreEl.contains(x)); if (!pg) return;
  const r = pg.getBoundingClientRect();
  if (ptDrag.el.parentNode !== pg) pg.append(ptDrag.el);
  ptDrag.page = +pg.dataset.p;
  ptDrag.pt = [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000];
  ptDrag.el.style.left = ptDrag.pt[0] * 100 + '%'; ptDrag.el.style.top = ptDrag.pt[1] * 100 + '%';
  showPtGhosts(pg, ptDrag.i, ptDrag.page, ptDrag.pt);
});
const ptDrop = e => {
  if (!ptDrag || e.pointerId !== ptDrag.id) return;
  const d = ptDrag; ptDrag = null; d.el.classList.remove('dragging');
  if (!d.moved) return;
  ptDragEnd = Date.now();
  if (!d.pt) { renderDots(); return; }
  const q = points()[d.i]; if (!q) return;
  editPoints(list => { list[d.i].page = d.page; list[d.i].pt = d.pt; selPoint = d.i; });
  let n = 0; for (const a of piece.anchors) if (a.pid === q.id) { a.page = d.page; a.pt = d.pt.slice(); n++; }
  const alt = piece.alt?.anchors; if (alt) for (const a of alt) if (a.pid === q.id) { a.page = d.page; a.pt = d.pt.slice(); }
  if (n) savePiece();
  toast(tx('Moved point {n}.', { n: d.i + 1 }));
};
scoreEl.addEventListener('pointerup', ptDrop); scoreEl.addEventListener('pointercancel', ptDrop);
scoreEl.addEventListener('click', e => {
  if (Date.now() - pinchEnd < 450 || Date.now() - ptDragEnd < 400) return;
  if (!piece?.score) return;
  if (piece.score.kind === 'lyrics') {
    const w = e.target.closest('.w'), sg = e.target.closest('.seg');
    if (mode === 'breaks' && w) toggleBreak(+w.dataset.line, +w.dataset.ch);
    else if (pracLook() && sg) seekToSeg(+sg.dataset.i);
    return;
  }
  if (mode === 'margins' || staffOn() || e.target.closest('.staff')) return;
  const pg = e.target.closest('.page');
  const pn = e.target.closest('.pnum');
  if (ptOn()) {
    if (pn) { const i = +pn.dataset.q; selPoint = selPoint === i ? points().length - 1 : i; renderDots(); updatePointsHint(); return; }
    if (!pg) return;
    const r = pg.getBoundingClientRect();
    const pt = [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000) / 1000];
    const page = +pg.dataset.p, at = pointSlot(points(), page, pt), n = at + 1;
    editPoints(list => { list.splice(at, 0, { id: 'q' + Math.random().toString(36).slice(2, 9), page, pt }); selPoint = at; });
    const last = points().length;   // the points from n on moved up by one
    toast(tx('Added point {n}.', { n }) + (last === n ? '' : ' ' + (last === n + 1 ? tx('Point {a} is now {b}.', { a: n, b: last }) : tx('Points {a}–{b} are now {c}–{d}.', { a: n, b: last - 1, c: n + 1, d: last }))));
    return;
  }
  if (mode === 'sync' && points().length) {
    if (pn) { const i = +pn.dataset.q, q = points()[i]; lastUserScroll = 0; selPoint = i; updatePointCtx();
      if (!audio.paused && recOn) stamp(t => ({ t, page: q.page, pt: q.pt.slice(), pid: q.id, parts: editFor || undefined }));
      else { const a = piece.anchors.find(x => x.pid === q.id); if (a) { seekTo(a.t); highlight(true); } else toast(tx('Point {n} has no time yet. Tap ●, then play and press Next as the music reaches it.', { n: i + 1 })); } }
    else if (pg) toast(tx('To add or move points, tap Point.'));
    return;
  }
  if (mode === 'sync' && pg && (audio.paused || !recOn)) { toast(tx('To add points, tap Point.')); return; }
  if (mode === 'sync' && pg) {
    const r = pg.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    lastUserScroll = 0;
    stamp(t => ({ t, page: +pg.dataset.p, pt: [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000] }));
    return;
  }
  const dot = e.target.closest('.dot') || (mode === 'practice' && pg ? nearDot(pg, e, piece.score) : null);
  if (dot) { const k = +dot.dataset.a; if (videoOnly()) { curIdx = k; highlight(true); setYtLink(piece.anchors[k].t, tx('Page {page}', { page: piece.anchors[k].page + 1 })); return; } lastUserScroll = 0; compUserScroll = 0; seekPlay(piece.anchors[k].t + 5); }
});

/* ---------- Loop ---------- */
function loopClick() {
  if (!audio.src) return;
  const t = nowMs(), i = findIdx(t), a = piece.anchors;
  if (loopA == null) { loopA = i >= 0 ? a[i].t : t; toast(tx('Loop start set at {time}. Tap Loop again at the end of the passage.', { time: fmt(loopA, 1) })); }
  else if (loopB == null) {
    let b = a[i + 1] && a[i + 1].t > loopA + 500 ? a[i + 1].t : t;
    if (b <= loopA + 500) { toast(tx('The end must come after the start.')); return; }
    loopB = b; seekTo(loopA); if (audio.paused) audio.play().catch(() => {});
  } else { loopA = loopB = null; toast(tx('Loop off.')); }
  updateLoopBtn();
}
function updateLoopBtn() { audio.setLoop(loopA, loopB); const b = $('#loopBtn'); b.classList.toggle('on', loopA != null); if (loopA == null) { b.innerHTML = ICON_LOOP; b.setAttribute('aria-label', tx('Loop a passage')); } else { b.textContent = loopB == null ? 'A…' : `${fmt(loopA)}–${fmt(loopB)}`; b.setAttribute('aria-label', loopB == null ? tx('Set loop end') : tx('Stop looping')); } }

/* ---------- Timings list (fine-tune) ---------- */
function anchorLabel(a) {
  if (a.page != null) return tx('Page {page}, {x}% across, {y}% down', { page: a.page + 1, x: Math.round(a.pt[0] * 100), y: Math.round(a.pt[1] * 100) });
  const s = model?.segs[segOf(a)]; return s ? s.text : tx('Line {n}', { n: a.line + 1 });
}

/* ---------- More menu ---------- */
function pieceItems() {
  const del = h('button', { class: 'btn danger', onclick: () => {
    del.replaceWith(h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Delete this piece?')), h('span', { class: 'muted' }, tx('Its audio, score and timings are removed from this device.'))),
      h('button', { class: 'btn danger', onclick: deletePiece }, tx('Delete'))));
  } }, tx('Delete piece'));
  return [del, h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Share or back up')), h('span', { class: 'muted' }, tx('Save the piece as a file to send or keep.'))), h('button', { class: 'btn', onclick: shareSheet }, tx('Share'))), h('button', { class: 'btn', onclick: settingsSheet }, tx('Settings'))];
}
// Copies and playlists: in the Info sheet under "Edit details".
function copyItems() {
  return [h('button', { class: 'btn', onclick: async () => { const c = await duplicatePiece(piece.id); if (!c) return; closeSheet(); toast(tx('Made “{title}”.', { title: c.title })); goLibrary(); await openPiece(c.id); } }, tx('Duplicate this piece')), oldVersionBtn(),
    (() => { const s = playlistOrigin(piece); if (!s) return null;
      const b = h('button', { class: 'btn', onclick: () => b.replaceWith(h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Replace the playlist’s version?')),
        h('span', { class: 'muted' }, tx('“{title}” on this device gets this copy’s content, and this copy is removed.', { title: s.title || tx('Untitled') }))),
        h('button', { class: 'btn primary', onclick: () => replaceOrigin(s) }, tx('Replace')))) }, tx('Use this copy as the playlist’s version'));
      return b; })()];
}
/* ---------- Audio preview (Info sheet) ----------
   One preview player for the Info sheet, apart from the practice player: ▶ on a file or a track's audio row plays
   that file on its own. A trim row's bar shows the kept part with two handles; drag them, or play and tap
   "Start here" / "End here". Times are kept to the millisecond. */
const pv = { el: null, id: null, url: null, stopAt: null, raf: 0, views: new Set() };
async function pvLoad(id) {
  if (pv.id === id && pv.el) return true;
  pvStop();
  const m = await idb.get('media', id); let u = null;
  if (m?.blob) u = URL.createObjectURL(m.blob);
  else if (piece?.src?.k) { const b = await sealedBlob(id); if (b) u = URL.createObjectURL(b); }
  else u = remoteUrl(id);
  if (!u) { toast(tx('This audio isn’t on this device.')); return false; }
  const el = new Audio(); el.preload = 'auto'; el.src = u;
  pv.el = el; pv.url = u; pv.id = id; pv.stopAt = null;
  for (const ev of ['play', 'pause', 'ended', 'loadedmetadata', 'seeked']) el.addEventListener(ev, pvPaint);
  if (el.readyState < 1) await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); setTimeout(r, 8000); });
  return true;
}
function pvStop() {
  cancelAnimationFrame(pv.raf);
  if (pv.el) { pv.el.pause(); pv.el.removeAttribute('src'); pv.el.load(); }
  if (pv.url?.startsWith('blob:')) URL.revokeObjectURL(pv.url);
  pv.el = pv.url = pv.id = pv.stopAt = null; pvPaint();
}
const pvMs = () => pv.el ? pv.el.currentTime * 1000 : 0;
async function pvSeek(id, ms) { if (!(await pvLoad(id))) return; pv.el.currentTime = Math.max(0, ms) / 1000; pvPaint(); }
async function pvPlay(id, from, to) {
  if (!(await pvLoad(id))) return;
  if (from != null) pv.el.currentTime = Math.max(0, from) / 1000;
  pv.stopAt = to ?? null;
  if (!audio.paused) audio.pause();
  pv.el.play().catch(() => {});
  const loop = () => {
    if (!pv.el || pv.el.paused) return;
    if (pv.stopAt != null && pvMs() >= pv.stopAt) { pv.el.pause(); pv.el.currentTime = pv.stopAt / 1000; }
    pvPaint(); pv.raf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(pv.raf); pv.raf = requestAnimationFrame(loop);
}
function pvPaint() { for (const v of [...pv.views]) { if (!v.el.isConnected) pv.views.delete(v); else v.paint(); } }
// ▶ / ⏸ for file id; plays from..to (a trim) and starts again at `from` once it reached the end.
async function pvToggle(id, from = 0, to) {
  if (pv.id === id && pv.el && !pv.el.paused) { pv.el.pause(); return; }
  const at = pv.id === id && pv.el ? pvMs() : null, end = to ?? (pv.el?.duration * 1000 || Infinity);
  pvPlay(id, at == null || at < from - 1 || at >= end - 30 ? from : null, to);
}
// The bar for one file. trim (optional): { from: () => ms, to: () => ms|undefined, set(key, ms|undefined) }.
function pvBar(id, durMs, trim, ...extra) {
  const btn = h('button', { class: 'btn icon pv-play', type: 'button', 'aria-label': tx('Play') });
  const inr = h('div', { class: 'pv-in' }), head = h('div', { class: 'pv-head' });
  const hs = trim ? h('div', { class: 'pv-h s', title: tx('Start') }) : null, he = trim ? h('div', { class: 'pv-h e', title: tx('End') }) : null;
  const bar = h('div', { class: 'pv-bar', role: 'slider', 'aria-label': tx('Position') }, h('div', { class: 'pv-line' }), inr, head, hs, he);
  const time = h('span', { class: 'pv-time small' });
  const dur = () => durMs || (pv.id === id && pv.el?.duration * 1000) || 0;
  let drag = null;   // { key, ms } while a handle is dragged
  const cur = k => drag?.key === k ? drag.ms : k === 'from' ? trim.from() : trim.to() ?? dur();
  const view = { el: bar, paint() {
    const d = dur(), mine = pv.id === id && pv.el, playing = mine && !pv.el.paused;
    if (btn._p !== playing) { btn._p = playing; btn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY; } btn.setAttribute('aria-label', playing ? tx('Pause') : tx('Play'));
    bar.classList.toggle('on', !!mine);
    const pc = ms => d ? Math.min(100, Math.max(0, ms / d * 100)) + '%' : '0%';
    if (trim) { const a = cur('from'), b = cur('to'); inr.style.left = pc(a); inr.style.right = 'calc(100% - ' + pc(b) + ')'; hs.style.left = pc(a); he.style.left = pc(b); }
    else { inr.style.left = '0'; inr.style.right = '0'; }
    head.hidden = !mine; if (mine) head.style.left = pc(pvMs());
    time.textContent = drag ? fmtCs(drag.ms) : mine ? fmtCs(pvMs()) : d ? fmt(d) : '';
  } };
  pv.views.add(view);
  btn.onclick = () => pvToggle(id, trim ? trim.from() : 0, trim ? trim.to() : undefined);
  const msAt = e => { const r = bar.getBoundingClientRect(), d = dur(); return d ? Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d) : 0; };
  bar.onpointerdown = async e => {
    e.preventDefault();
    const r = bar.getBoundingClientRect(), d = dur(), px = ms => r.left + ms / d * r.width;
    if (trim && d) {
      const ds = Math.abs(e.clientX - px(cur('from'))), de = Math.abs(e.clientX - px(cur('to')));
      if (Math.min(ds, de) < 18) drag = { key: de < ds || (de === ds && e.clientX > px(cur('to'))) ? 'to' : 'from', ms: msAt(e) };
    }
    bar.setPointerCapture(e.pointerId);
    const move = ev => { if (drag) { const a = trim.from(), b = trim.to() ?? dur(); drag.ms = drag.key === 'from' ? Math.min(msAt(ev), b - 100) : Math.max(msAt(ev), a + 100); view.paint(); } else pvSeek(id, msAt(ev)); };
    bar.onpointermove = move;
    bar.onpointerup = bar.onpointercancel = () => {
      bar.onpointermove = bar.onpointerup = bar.onpointercancel = null;
      if (drag) { const { key, ms } = drag; drag = null; if (pv.id === id && pv.el) pv.el.currentTime = ms / 1000; trim.set(key, key === 'to' && ms >= dur() - 5 ? undefined : ms); }
    };
    if (!drag && !(await pvLoad(id))) return;
    move(e);
  };
  view.paint();
  const row = h('div', { class: 'pv-row' }, btn, bar, time);
  if (!trim) return row;
  const at = () => pv.id === id && pv.el ? Math.round(pvMs()) : null;
  const setAt = key => { const ms = at(); if (ms == null) return toast(tx('Play the audio, then tap here at the right moment.')); trim.set(key, ms); };
  const nudge = d => { if (pv.id !== id || !pv.el) return pvSeek(id, Math.max(0, trim.from() + d)); pv.el.currentTime = Math.max(0, pvMs() + d) / 1000; pvPaint(); };
  const b = (label, title, fn) => h('button', { class: 'btn', type: 'button', title, onclick: fn }, label);
  return h('div', { class: 'pv-box' }, row, h('div', { class: 'pv-tools' },
    b(tx('⇤ Start here'), tx('Set the start at the play position'), () => setAt('from')),
    b('−0.1', tx('Back 0.1 s'), () => nudge(-100)), b('+0.1', tx('Forward 0.1 s'), () => nudge(100)),
    b(tx('End here ⇥'), tx('Set the end at the play position'), () => setAt('to')),
    b(tx('▶ Hear end'), tx('Play the last 3 seconds before the end'), () => { const e = trim.to() ?? dur(); pvPlay(id, Math.max(trim.from(), e - 3000), e); }), ...extra));
}
// Track settings › Audio: the track's files in play order, one row each (track.segments, see trackList). A row can be
// trimmed (start/end in its file), duplicated to play again, moved, or removed. Timings follow the joined order.
function trackAudioBox(t) {
  const box = h('div', { class: 'seg-box' });
  let l = [];
  const changed = async () => {
    l = (cleanSegments(l) || []).filter(s => !s.file || t.more?.some(m => m.id === s.file));
    // Appended files with no row left drop out of the track.
    const gone = (t.more || []).filter(m => !l.some(s => s.file === m.id)).map(m => m.id);
    if (gone.length) { t.more = t.more.filter(m => !gone.includes(m.id)); if (!t.more.length) delete t.more; }
    if (l.length === 1 && !l[0].file && !l[0].from && l[0].to == null && !t.more) delete t.segments; else t.segments = l;
    if (t.id === activeTrack) { if (gone.length) await prepExtras(t); applySegs(); }
    vCache = null; opCache = {};
    await savePiece(gone.length > 0); if (gone.length) { await gcMedia(gone); await checkMissing(); }
    updateTimes(); navSoon(); renderDots(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); draw();
    const len = trackLen(t), ls_ = box.closest('.tr-card')?.querySelector('.tr-main b .muted'); if (ls_ && len) ls_.textContent = ' · ' + fmt(len);
  };
  const playAt = async ms => { if (t.id !== activeTrack) { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); } playFrom(ms); };
  const draw = () => {
    // A copy of the list in play order; any change writes it back as the explicit list.
    l = trackList(t).map(x => ({ ...x }));
    box.replaceChildren();
    const ownRows = l.filter(s => !s.file).length;
    let at = 0;
    l.forEach((sg, i) => {
      const f = rowFile(t, sg), fm = (!sg.file && t.id === activeTrack && Math.round((audio.fileDuration || 0) * 1000)) || f?.durationMs || NaN, end = isFinite(fm) ? fm : Infinity;
      const start = at; at += Math.max(0, Math.min(sg.to ?? end, end) - Math.min(sg.from, end));
      const inp = key => {
        const x = h('input', { type: 'text', class: 'seg-t', autocomplete: 'off', value: sg[key] != null ? fmtMs(sg[key]) : '', placeholder: key === 'to' ? (isFinite(fm) ? fmtMs(fm) : 'end') : '0:00', 'aria-label': (key === 'from' ? tx('Start of {n}', { n: i + 1 }) : tx('End of {n}', { n: i + 1 })) });
        x.onchange = () => {
          const v = x.value.trim();
          if (!v || /^end$/i.test(v)) { if (key === 'to') delete sg.to; else sg.from = 0; }
          else if (typedMs(v) != null) sg[key] = typedMs(v);
          else { toast((key === 'to' ? tx('Type a time in the audio file, like 2:10 or 2:10.5, or leave it empty for the end.') : tx('Type a time in the audio file, like 2:10 or 2:10.5.'))); x.value = sg[key] != null ? fmtMs(sg[key]) : ''; return; }
          if (sg.to != null && sg.to <= sg.from) { toast(tx('The end has to come after the start.')); delete sg.to; }
          changed();
        };
        return x;
      };
      const mv = d => { const j = i + d; [l[i], l[j]] = [l[j], l[i]]; changed(); };
      // The track's own file stays in it: its last row can't be removed (remove the track instead).
      const lastOwn = !sg.file && ownRows === 1;
      box.append(h('div', { class: 'seg-item' + (missing.includes(f?.id) ? ' missing' : '') },
        h('div', { class: 'seg-file small' }, h('span', { class: 'fl-kind' }, String(i + 1)), h('span', { class: 'seg-fname' }, f?.name || '?'),
          h('span', { class: 'muted' }, (isFinite(fm) ? ' · ' + fmt(fm) : '') + (missing.includes(f?.id) ? ' · ' + tx('missing') : ''))),
        f?.id ? pvBar(f.id, isFinite(fm) ? fm : 0, { from: () => sg.from || 0, to: () => sg.to, set: (key, ms) => {
          if (key === 'from') sg.from = Math.max(0, ms || 0); else if (ms == null) delete sg.to; else sg.to = ms;
          if (sg.to != null && sg.to <= sg.from) { toast(tx('The end has to come after the start.')); return draw(); }
          changed();
        } }, h('button', { class: 'btn', type: 'button', 'aria-label': tx('Play from {n} ({time} in the track)', { n: i + 1, time: fmt(start) }), title: tx('Play the whole track from here ({time})', { time: fmt(start) }), onclick: () => { pvStop(); playAt(start); } }, tx('Track from here'))) : null,
        h('div', { class: 'tr-row seg-row' },
          inp('from'), h('span', { class: 'muted' }, '–'), inp('to'),
          h('span', { class: 'seg-btns' },
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Duplicate {n}', { n: i + 1 }), title: tx('Duplicate (plays again right after)'), onclick: () => { l.splice(i + 1, 0, { ...sg }); changed(); } }, '⧉'),
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move up'), disabled: i === 0 || undefined, onclick: () => mv(-1) }, '↑'),
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move down'), disabled: i === l.length - 1 || undefined, onclick: () => mv(1) }, '↓'),
            h('button', { class: 'btn icon danger', type: 'button', 'aria-label': tx('Remove {name}', { name: i + 1 }), title: lastOwn ? tx('The track’s own audio stays in it. Remove the track instead.') : undefined, disabled: lastOwn || undefined, onclick: () => { l.splice(i, 1); changed(); } }, '✕')))));
    });
    box.append(h('span', { class: 'muted small' }, (isFinite(at) ? tx('Played one after another, {time} in all.', { time: fmt(at) }) : tx('Played one after another.')) + ' ' + tx('Start and end trim each one (empty end = end of the file); ⧉ plays it again. The track’s timings follow this order.')),
      h('div', { class: 'seg-foot' },
        h('button', { class: 'btn', type: 'button', onclick: () => appendSheet(t) }, tx('+ Append audio')),
        h('button', { class: 'btn', type: 'button', title: tx('Use another file as this track’s audio; settings and timings stay'), onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', f => replaceTrackAudio(t, f)) }, tx('Replace audio…'))));
  };
  draw();
  return box;
}
const openTr = new Set();   // track settings (and folded sections) left open in the piece sheet
const sheetCaret = on => h('span', { class: 'caret', 'aria-hidden': 'true' }, on ? '▾' : '▸');
// All audio files of the piece, each once: track files and appended files.
function pieceAudio() {
  const out = new Map();
  for (const t of piece.tracks) for (const f of [t, ...(t.more || [])]) {
    const e = out.get(f.id) || { f, main: null, more: [] }; if (f === t) e.main = t; else e.more.push(t); out.set(f.id, e);
  }
  return [...out.values()];
}
const twoTapBtn = (label, go, text = '✕', armedText = tx('Remove?')) => {
  const b = h('button', { class: 'btn danger' + (text === '✕' ? ' icon' : ''), type: 'button', 'aria-label': label, onclick: () => {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = armedText; b.classList.remove('icon'); setTimeout(() => { b.classList.remove('armed'); if (text === '✕') b.classList.add('icon'); b.textContent = text; }, 3000); return; }
    go();
  } }, text);
  return b;
};
// Info › Timings (Dan 2026-12-16): each timing with the tracks that use it. A track can move to another timing
// or get a new one. Tracks of about the same length on separate timings (at most one of them timed) get a
// "Use one timing" suggestion, mostly for a new piece; adding audio already shares within 1.5 s.
const SAME_LEN_MS = 3000;
function timingGroups() {
  const gs = [];
  for (const t of byVoice(piece.tracks)) { const o = ownerOf(t); let g = gs.find(x => x.o === o); if (!g) gs.push(g = { o, tracks: [] }); g.tracks.push(t); }
  gs.forEach((g, i) => { g.k = i + 1; g.n = setsCount(setsOf(g.o)); g.lens = g.tracks.map(trackLen).filter(Boolean); g.len = g.lens[0] || 0; });
  return gs;
}
// Moves tracks between timings with every timing parked in its group, then loads the selected track's timing again.
function regroup(fn, msg) {
  parkLive(); fn();
  if (piece.tracks.some(x => x.id === activeTrack)) useTiming(activeTrack);
  timingReset(); savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow();
  editToolsSheet(); if (msg) toast(msg, 4500);
}
const moveToTiming = (t, o) => { releaseOwner(t); if (o) t.timingOf = o; else delete t.timingOf; };
function timingSuggestions(gs) {
  const out = [];
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i], b = gs[j], ls = [...a.lens, ...b.lens];
    if (!a.lens.length || !b.lens.length || (a.n && b.n) || Math.max(...ls) - Math.min(...ls) > SAME_LEN_MS) continue;
    if (out.some(s => s.from === a || s.from === b)) continue;
    out.push(b.n && !a.n ? { into: b, from: a } : { into: a, from: b });
  }
  return out;
}
function timingsSect(sect) {
  const gs = timingGroups(), name = g => tx('Timing {k}', { k: g.k }), labels = l => l.map(t => trackLabel(t) + (trackLen(t) ? ' (' + fmt(trackLen(t)) + ')' : '')).join(', ');
  const sugg = timingSuggestions(gs).map(s => h('div', { class: 'tm-sugg' },
    h('span', { class: 'small' }, tx('{a} and {b} are about the same length. Use one timing for them?', { a: labels(s.from.tracks), b: labels(s.into.tracks) })),
    h('button', { class: 'btn primary', type: 'button', onclick: () => regroup(() => { for (const t of s.from.tracks) moveToTiming(t, s.into.o); }, tx('{a} now use {timing}.', { a: s.from.tracks.map(trackLabel).join(', '), timing: name(s.into) })) }, tx('Use one timing'))));
  const cards = gs.map(g => {
    const rows = g.tracks.map(t => {
      const len = trackLen(t), off = len && g.len ? len - g.len : 0, alone = g.tracks.length === 1;
      const opts = [h('option', { value: '' }, name(g))];
      for (const x of gs) if (x !== g) opts.push(h('option', { value: 'g' + x.k }, tx('Use {timing}', { timing: name(x) })));
      if (!alone) { if (g.n) opts.push(h('option', { value: 'copy' }, tx('New timing, copied from this one'))); opts.push(h('option', { value: 'new' }, g.n ? tx('New timing, empty') : tx('New timing'))); }
      const sel = h('select', { class: 'tm-sel', 'aria-label': tx('Timing of {trackLabel}', { trackLabel: trackLabel(t) }) }, ...opts);
      const row = h('div', { class: 'fl-row' },
        h('span', { class: 'fl-name' }, h('span', null, trackLabel(t)), h('span', { class: 'muted small' }, (len ? ' · ' + fmt(len) : '') + (Math.abs(off) > 1500 ? ' · ' + (off > 0 ? '+' : '−') + fmt(Math.abs(off)) : ''))),
        opts.length > 1 ? sel : null);
      const go = v => {
        if (v === 'copy' || v === 'new') return regroup(() => { const c = v === 'copy' ? cloneJ(setsOf(g.o)) : {}; releaseOwner(t); delete t.timingOf; t.times = c; }, tx('{trackLabel} has its own timing now.', { trackLabel: trackLabel(t) }) + (v === 'copy' ? ' ' + tx('Retime it in Edit; the others stay as they are.') : ''));
        const x = gs.find(y => 'g' + y.k === v); if (x) regroup(() => moveToTiming(t, x.o), tx('{trackLabel} now uses {timing}.', { trackLabel: trackLabel(t), timing: name(x) }));
      };
      sel.onchange = () => {
        const v = sel.value; if (!v) return;
        if (!(alone && g.n && v[0] === 'g')) return go(v);
        // Its timing would be lost: ask first.
        row.nextElementSibling?.classList.contains('tm-warn') && row.nextElementSibling.remove();
        row.after(h('div', { class: 'tm-warn' }, h('span', { class: 'small' }, txn('{trackLabel} is the only track on this timing. Its {n} times are dropped.', g.n, { trackLabel: trackLabel(t) })),
          h('button', { class: 'btn', type: 'button', onclick: e => { sel.value = ''; e.target.parentNode.remove(); } }, tx('Cancel')),
          h('button', { class: 'btn danger', type: 'button', onclick: () => go(v) }, tx('Move'))));
      };
      return row;
    });
    return h('div', { class: 'tr-card tm-card' + (g.tracks.some(t => t.id === activeTrack) ? ' cur' : '') },
      h('div', { class: 'tm-head' }, h('b', null, name(g)), h('span', { class: 'small tr-tm' + (g.n ? '' : ' none') }, ' · ' + (g.n ? txn('{n} times', g.n) : tx('no timing yet')) + (g.len ? ' · ' + fmt(g.len) : ''))),
      h('div', { class: 'tm-body' }, ...rows));
  });
  return sect(tx('Timings'), ...sugg, ...cards,
    h('span', { class: 'muted small' }, tx('Tracks on one timing follow the same times; editing it changes it for all of them. New audio within 1.5 s of a track’s length joins that track’s timing.')));
}
// The piece sheet, the same for a new piece and for Info in Edit: Piece, Tracks, Files, then Verses and repeat.
function editToolsSheet(isNew) {
  commitLyricEdits(); isNew = !!(isNew === true || piece.fresh);
  const panel = $('#sheetPanel'), keepY = !$('#sheet').hidden && panel.querySelector('.info-sect') ? panel.scrollTop : 0;
  const sect = (name, ...kids) => h('section', { class: 'info-sect' }, h('h3', null, name), ...kids);
  const title = h('input', { type: 'text', id: 'rnTitle', value: piece.title || '', placeholder: tx('e.g. Locus iste'), autocomplete: 'off' });
  const part = h('input', { type: 'text', id: 'rnPart', value: piece.part || '', placeholder: tx('Optional'), autocomplete: 'off' });
  const saveNames = () => { piece.title = title.value.trim() || piece.title; piece.part = part.value.trim(); $('#pTitle').textContent = piece.title || tx('Untitled'); renderTracks(); savePiece(); };
  title.onchange = saveNames; part.onchange = saveNames;
  const note = h('textarea', { id: 'rnNote', rows: 3, style: 'min-height:0;font-family:var(--f-ui)', placeholder: tx('Optional note for singers') });
  note.value = piece.note || '';
  note.onchange = () => { const v = note.value.trim(); if (v) piece.note = v.slice(0, 4000); else delete piece.note; noteCue(); savePiece(); };
  const toggle = k => { if (openTr.has(k)) openTr.delete(k); else openTr.add(k); editToolsSheet(); };
  const vids = getVideos(piece);
  const ytRow = v => h('div', { class: 'fl-row' }, h('span', { class: 'fl-kind yt' }, 'YouTube'),
    h('button', { class: 'fl-name', type: 'button', title: tx('Change this link'), onclick: () => ytSheet(v.track, v) }, h('span', null, v.track ? (v.url || ytUrl(v.id)).replace(/^https?:\/\/(www\.)?/, '') : v.name), v.track ? null : h('span', { class: 'muted small' }, ' · ' + tx('no audio'))),
    twoTapBtn(tx('Remove the link {name}', { name: v.name }), () => { piece.videos = vids.filter(x => x !== v); if (!piece.videos.length) delete piece.videos; videosChanged(); }));

  // Tracks: each one is an audio file (or several, played in a row), with its voice part, timing, verses, repeat and video.
  const trackCards = byVoice(piece.tracks).map(t => {
    const open = openTr.has(t.id), n = setsCount(setsOf(ownerOf(t))), tv = vids.filter(v => v.track === t.id);
    const files = [t, ...(t.more || [])], len = trackLen(t), rows = trackList(t);
    const tags = [timingState(t, true).replace(/^./, c => c.toUpperCase()) + (n ? ` (${n})` : ''), files.length > 1 ? txn('{n} files', files.length) : '', rows.length > files.length ? tx('repeats') : rows.some(r => r.from || r.to != null) ? tx('trimmed') : '', t.oneVerse ? tx('one verse') : '', tv.length ? 'YouTube' : ''].filter(Boolean);
    const head = h('div', { class: 'tr-head' },
      h('button', { class: 'tr-tog', type: 'button', 'aria-expanded': open ? 'true' : 'false', onclick: () => toggle(t.id) }, sheetCaret(open),
        h('span', { class: 'tr-main' }, h('b', null, h('span', { class: 'tr-title' }, trackLabel(t)), len ? h('span', { class: 'muted small' }, ' · ' + fmt(len)) : null),
          h('span', { class: 'small tr-tm' + (n ? '' : ' none') }, tags.join(' · ')))),
      (() => { const r0 = trackList(t)[0] || { from: 0 }, f0 = rowFile(t, r0) || t, b = h('button', { class: 'btn icon tr-pv', type: 'button', 'aria-label': tx('Listen to {name}', { name: trackLabel(t) }), title: tx('Listen'), onclick: () => pvToggle(f0.id, r0.from || 0, r0.to) });
        const v = { el: b, paint() { const on = !!(pv.id === f0.id && pv.el && !pv.el.paused); if (b._p !== on) { b._p = on; b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; } } }; pv.views.add(v); v.paint(); return b; })(),
      t.id === activeTrack ? h('span', { class: 'small tr-on' }, tx('Selected')) : h('button', { class: 'btn', type: 'button', onclick: async () => { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); editToolsSheet(); } }, tx('Select')));
    if (!open) return h('div', { class: 'tr-card' + (t.id === activeTrack ? ' cur' : '') }, head);
    const lab = h('input', { type: 'text', value: trackLabel(t), 'aria-label': tx('Name of {name}', { name: t.name }), class: 'tr-lab' });
    const relabel = () => { lab.value = trackLabel(t); const ti = lab.closest('.tr-card')?.querySelector('.tr-title'); if (ti) ti.textContent = trackLabel(t); savePiece(); renderTracks(); renderTrackRow(); };
    lab.onchange = () => { let v = lab.value.trim(); if (v === tx(PART_NAMES.P)) v = PART_NAMES.P; if (v && v !== stripExt(t.name)) t.label = v; else if (t.parts?.length) t.label = partsName(t.parts); else delete t.label; relabel(); };
    const picker = trackPartsPicker(t, (old, now) => {
      // The name follows the parts while it is still the automatic one.
      if (!t.label || t.label === partsName(old) || nameParts(t.label).join() === old.join()) { if (now.length) t.label = partsName(now); else delete t.label; }
      relabel();
    });
    const vn = verses()?.vi.count || 1;
    const vSeg = h('div', { class: 'segctl', role: 'group', 'aria-label': tx('Verses in this audio') },
      ...[[false, vn > 1 ? tx('All {vn}', { vn }) : tx('All')], [true, tx('One')]].map(([one, l]) => h('button', { type: 'button', 'aria-pressed': !!t.oneVerse === one ? 'true' : 'false', 'aria-selected': !!t.oneVerse === one ? 'true' : 'false', onclick: () => setOneVerse(t, one) }, l)));
    const sub = (name, ...kids) => h('div', { class: 'tr-sub' }, h('span', { class: 'lbl2' }, name), ...kids);
    return h('div', { class: 'tr-card open' + (t.id === activeTrack ? ' cur' : '') }, head,
      h('div', { class: 'tr-body' },
        sub(tx('Voice parts'), picker, h('span', { class: 'lbl2', style: 'margin-top:4px' }, tx('Name')), lab),
        sub(tx('Audio'), trackAudioBox(t)),
        sub(tx('Verses in this audio'), vSeg, t.oneVerse ? h('span', { class: 'muted small' }, tx('Every verse uses the first verse’s timings.')) : null),
        sub('YouTube', ...tv.map(ytRow), h('button', { class: 'btn', type: 'button', onclick: () => ytSheet(t.id) }, tx('+ YouTube link'))),
        h('div', { class: 'row', style: 'justify-content:flex-end;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', type: 'button', title: tx('A copy of this track with the same audio, settings and timings; replace its audio later'), onclick: () => duplicateTrack(t) }, tx('Duplicate track')),
          twoTapBtn(tx('Remove the track {trackLabel}', { trackLabel: trackLabel(t) }), () => removeTrack(t.id), tx('Remove track'), tx('Remove the track?')))));
  });
  const looseVids = vids.filter(v => !v.track || !piece.tracks.some(t => t.id === v.track));

  // Files: score (PDF or photos), the text, then audio. One compact line each.
  const ssc = isSheet(piece.score) ? piece.score : isSheet(piece.alt?.score) ? piece.alt.score : null;
  const sfiles = scoreFiles(ssc), lv = lyricsView(piece);
  const fileRows = sfiles.map((it, i) => h('div', { class: 'fl-row' },
    h('span', { class: 'fl-kind' }, isPdfFile(it) ? 'PDF' : tx('Photo')),
    h('span', { class: 'fl-name' }, h('span', null, it.name), h('span', { class: 'muted small' }, (isPdfFile(it) && it.pages ? ' · ' + tx('{n} p.', { n: it.pages }) : '') + (missing.includes(it.id) ? ' · ' + tx('missing') : ''))),
    sfiles.length > 1 ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move up'), disabled: i === 0 || undefined, onclick: () => editScoreFiles(l => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }) }, '↑') : null,
    sfiles.length > 1 ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move down'), disabled: i === sfiles.length - 1 || undefined, onclick: () => editScoreFiles(l => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }) }, '↓') : null,
    h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Replace {name}', { name: it.name }), title: tx('Replace'), onclick: () => pickFile(isPdfFile(it) ? 'application/pdf,.pdf' : 'image/*', f => replaceScoreFile(i, f)) }, '⇄'),
    sfiles.length > 1 ? h('button', { class: 'btn icon danger', type: 'button', 'aria-label': tx('Remove {name}', { name: it.name }), onclick: () => editScoreFiles(l => { l.splice(i, 1); }) }, '✕') : twoTapBtn(tx('Remove the score'), () => removeView(false))));
  if (lv) { const md = lyricModel(lv.score); fileRows.push(h('div', { class: 'fl-row' }, h('span', { class: 'fl-kind txt' }, tx('Text')),
    h('button', { class: 'fl-name', type: 'button', title: tx('Open the text'), onclick: () => textSheet() }, h('span', null, lv.score.name || tx('Text')), h('span', { class: 'muted small' }, ' · ' + txn('{n} lines', md.segs.filter(x => !x.empty).length))),
    h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Edit the text'), title: tx('Edit'), onclick: () => textSheet() }, '✎'),
    twoTapBtn(tx('Remove the text'), () => removeView(true)))); }
  for (const e of pieceAudio()) { const pk = 'pv:' + e.f.id, pOpen = openTr.has(pk);
    const pBtn = h('button', { class: 'btn icon pv-l', type: 'button', 'aria-label': tx('Listen to {name}', { name: e.f.name }), title: tx('Listen'), 'aria-expanded': pOpen ? 'true' : 'false', onclick: () => {
      if (openTr.has(pk)) { openTr.delete(pk); if (pv.id === e.f.id) pvStop(); editToolsSheet(); } else { openTr.add(pk); editToolsSheet(); pvToggle(e.f.id); } } });
    pBtn.innerHTML = pOpen ? '▾' : ICON_PLAY;
    fileRows.push(h('div', { class: 'fl-row' + (pOpen ? ' pv-open' : '') }, h('span', { class: 'fl-kind' }, tx('Audio')),
    h('span', { class: 'fl-name' }, h('span', null, e.f.name), h('span', { class: 'muted small' }, (e.f.durationMs ? ' · ' + fmt(e.f.durationMs) : '') + ' · ' + [e.main ? trackLabel(e.main) : '', ...e.more.map(t => '+' + trackLabel(t))].filter(Boolean).join(', ') + (missing.includes(e.f.id) ? ' · ' + tx('missing') : ''))),
    pBtn,
    e.main ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Replace {name}', { name: e.f.name }), title: tx('Replace audio…'), onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', f => replaceTrackAudio(e.main, f)) }, '⇄') : null,
    e.main ? twoTapBtn(tx('Remove {name} and its track', { name: e.f.name }), () => removeTrack(e.main.id)) : twoTapBtn(tx('Remove {name}', { name: e.f.name }), async () => { for (const t of e.more) await removeExtra(t, e.f.id, true); editToolsSheet(); })));
    if (pOpen) fileRows.push(h('div', { class: 'fl-pv' }, pvBar(e.f.id, e.f.durationMs || 0))); }

  const vc = verses(), vn = vc ? vc.vi.count : 0, vOpen = openTr.has('#verses');
  const sel = vn > 1 ? chosenVerses(vn) : [];
  const [del, share, set] = pieceItems();
  // Practice: tap the title for the light form (voice part, track, verses, view); the editing parts stay folded
  // under "Edit details" so nothing gets removed by accident. Edit: everything open.
  const light = mode === 'practice' && !isNew, eOpen = !light || openTr.has('#edit');
  const top = light ? (() => { const pp = playbackParts(true);
    return [notesView(true), myPartField(() => editToolsSheet(), false), ...pp.trackC, pp.verseCtl, pp.followC, pp.navC,
      h('section', { class: 'info-sect' }, h('button', { class: 'sect-tog', type: 'button', 'aria-expanded': eOpen ? 'true' : 'false', onclick: () => toggle('#edit') }, sheetCaret(eOpen), h('h3', null, tx('Edit details')),
        h('span', { class: 'muted small' }, tx('Title, tracks, files, share')))),
    ]; })() : [];
  if (light && !eOpen) { openSheet(piece.title || tx('Info'), ...top); if (keepY) panel.scrollTop = keepY; return; }
  openSheet(isNew ? tx('New piece') : light ? piece.title || tx('Info') : tx('Info'), ...top, light || isNew ? null : notesView(false), isNew ? null : share, ...(light ? copyItems() : []),
    sect(tx('Piece'),
      h('div', { class: 'field' }, h('label', { for: 'rnTitle' }, tx('Title')), title),
      h('div', { class: 'field' }, h('label', { for: 'rnPart' }, tx('Subtitle')), part),
      h('div', { class: 'field' }, h('label', { for: 'rnNote' }, tx('Note')), note,
        h('span', { class: 'muted small' }, tx('Shared with the piece. Singers see it when they tap the title.')))),
    sect(tx('Tracks'), ...trackCards, ...looseVids.map(ytRow),
      !piece.tracks.length && !looseVids.length ? h('div', { class: 'empty-tr' }, tx('No tracks yet. Add audio files below: each one becomes a track. Or add a YouTube link.')) : null),
    piece.tracks.length > 1 ? timingsSect(sect) : null,
    sect(tx('Files'), ...fileRows,
      h('div', { class: 'add-row' },
        h('button', { class: 'btn', type: 'button', onclick: () => pickFile('audio/*,.mp3,.m4a,.wav,application/pdf,.pdf,image/*,text/plain,.txt', addPieceFiles, true) }, tx('+ Add files')),
        lv ? null : h('button', { class: 'btn', type: 'button', onclick: () => textSheet() }, tx('+ Add text')),
        h('button', { class: 'btn', type: 'button', onclick: () => ytSheet() }, tx('+ YouTube link'))),
      fileRows.length ? null : h('span', { class: 'muted small' }, tx('Audio (MP3, M4A, WAV) becomes tracks; the voice part is read from the file name, like “Ave Verum - Bass.mp3”. PDF or photos: the score. Text: the lyrics.'))),
    h('section', { class: 'info-sect' },
      h('button', { class: 'sect-tog', type: 'button', 'aria-expanded': vOpen ? 'true' : 'false', onclick: () => toggle('#verses') }, sheetCaret(vOpen), h('h3', null, tx('Verses and repeat')),
        h('span', { class: 'muted small' }, vn > 1 ? (sel.length === vn ? txn('{n} verses · choir sings all', vn) : txn('{n} verses · choir sings {list}', vn, { list: sel.map(k => k + 1).join(', ') })) : vn === 1 ? tx('1 verse') : '')),
      vOpen ? (vc ? verseCountRow(vc.vi) : h('span', { class: 'muted small' }, tx('Add the text to count the verses.'))) : null,
      vOpen && vn > 1 ? versesCtl(vn, tx('Verses the choir sings'), tx('Saved with the piece and shared with it. Singers can still change it for themselves.')) : null,
      vOpen ? h('span', { class: 'muted small' }, tx('How many verses each audio holds, and its play order (trims, repeats), is set per track: open a track above.')) : null),
    h('button', { class: 'btn', type: 'button', onclick: () => powerSheet(piece) }, tx('Edit everything as text')),
    isNew ? null : set, isNew ? null : del,
    isNew ? h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { saveNames(); if (!piece.title) { title.focus(); return toast(tx('Give the piece a title.')); } closeSheet(); } }, tx('Done'))) : null);
  if (keepY) panel.scrollTop = keepY;
  if (isNew && !piece.title) setTimeout(() => title.focus(), 50);
}
// Notes (Dan 2026-12-19): the piece's own note (piece.note, in map.json, shared with the piece) and a note per song
// in a playlist (playlist entry `note`, or pp.localPls[].notes[pieceId]), written by whoever runs the playlist.
// Shown on top of the Info sheet (title tap); the title's ⓘ turns accent-coloured while there is any.
function songNotes(p = piece) { return [...(p?.note ? [{ text: p.note }] : []), ...(window.PPX?.songNotes?.(p) || [])]; }
function notesView(own) {
  const list = songNotes().filter(n => own || n.from);
  if (!list.length) return null;
  return h('section', { class: 'info-sect' }, h('h3', null, list.length > 1 ? tx('Notes') : tx('Note')), ...list.map(n => h('div', { class: 'note pnote' },
    n.from ? h('span', { class: 'muted small pnote-from', text: tx('In the playlist “{title}”', { title: n.from }) }) : null, h('div', { class: 'pnote-t', text: n.text }))));
}
function noteCue() { const b = $('#ttlBtn'); if (!b) return; const on = !!(piece && songNotes().length); b.classList.toggle('has-note', on); b.title = on ? tx('Info and notes') : ''; }
// "This song has [N] verses": counted from the text; the editor can type another number, "Auto" goes back.
function verseCountRow(vi) {
  const n = vi.count, auto = vi.auto;
  const apply = v => { v = Math.round(v); if (!(v >= 1 && v < 50)) return; if (v === auto && !piece.verseCount) return; if (v === auto) delete piece.verseCount; else piece.verseCount = v; vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); editToolsSheet(); };
  const inp = h('input', { type: 'number', min: 1, max: 49, inputmode: 'numeric', value: String(n), style: 'width:4.5em', 'aria-label': tx('Number of verses') });
  inp.onchange = () => apply(+inp.value);
  const step = d => h('button', { type: 'button', class: 'btn icon', 'aria-label': d > 0 ? tx('One more verse') : tx('One verse less'), disabled: (d < 0 ? n <= 1 : n >= 49) || undefined, onclick: () => apply(n + d) }, d > 0 ? '+' : '−');
  return h('div', null,
    h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, h('span', null, tx('Verses in this song')), step(-1), inp, step(1),
      vi.set ? h('button', { type: 'button', class: 'btn', onclick: () => { delete piece.verseCount; vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); editToolsSheet(); } }, tx('Auto ({n})', { n: auto })) : null),
    h('span', { class: 'muted small' }, vi.set ? tx('Set by hand. Counted, it would be {n}.', { n: auto })
      : n === 1 && vi.textCount > 1 ? tx('The audio has timings for all {n} verses of the text, so it plays them in one go.', { n: vi.textCount })
      : n > 1 ? tx('Counted from the text; editing the text counts again. Type another number if it is wrong.')
      : tx('This song has one verse. Label the verses in the text, like [Verse 2], or leave an empty line between them.')));
}
function setOneVerse(t, one) {
  if (!!t.oneVerse === one) return;
  if (one) t.oneVerse = true; else delete t.oneVerse;
  vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true);
  if (one && mode === 'sync') { pushUndo(); if (!dropLateVerseTimings()) undoStack.pop(); syncUndoIco(); }
  refreshGutter(); editToolsSheet();
}
// The text (lyrics) as a file item: written or pasted here, opened again by tapping it in Files.
function textSheet(preset, name) {
  const lv = lyricsView(piece), orig = lv ? lv.score.text : '';
  const ta = h('textarea', { id: 'rnText', class: 'pw-ta', spellcheck: 'false', placeholder: tx('Paste the lyrics here. Line breaks are kept as they are.\n\n[Verse 1]\nFirst line\nSecond line\n\nTimes at the start of a line, like 0:12, become its timing.') });
  ta.value = preset != null ? preset.replace(/\r\n?/g, '\n') : orig;
  const dirty = () => ta.value.replace(/\s+$/, '') !== orig;
  const save = h('button', { class: 'btn primary', type: 'button', disabled: !dirty() || undefined, onclick: async () => {
    if (await saveLyricsText(ta.value) === false) return;
    const nv = lyricsView(piece); if (nv && name) { nv.score.name = name; savePiece(); }
    editToolsSheet();
  } }, tx('Save'));
  ta.addEventListener('input', () => { save.disabled = !dirty(); });
  const back = h('button', { class: 'btn', type: 'button', onclick: () => {
    if (dirty() && !back.classList.contains('armed')) { back.classList.add('armed'); back.textContent = tx('Discard changes?'); setTimeout(() => { back.classList.remove('armed'); back.textContent = tx('Close'); }, 3000); return; }
    editToolsSheet();
  } }, tx('Close'));
  openSheet(lv ? (lv.score.name || tx('Text')) : tx('Add text'),
    preset != null && lv ? h('span', { class: 'muted small' }, tx('This is the text from the file. Save replaces the lyrics; timings stay on the lines that match.')) : null,
    h('div', { class: 'field' }, ta),
    lv && setsCount(setsOf(timingOwner())) ? h('span', { class: 'muted small' }, tx('Fixing words, adding or removing lines keeps the timings of the other lines.')) : null,
    h('div', { class: 'actions' }, back, save));
  setTimeout(() => { if (!lv || preset != null) ta.focus(); }, 50);
}
// Append audio to a track: one of the piece's audio files, or a new one.
function appendSheet(t) {
  const have = new Set([t.id, ...(t.more || []).map(m => m.id)]);
  // Files already in this track first (to play one again), then the piece's other audio files.
  const avail = [t, ...(t.more || []), ...pieceAudio().map(e => e.f).filter(f => !have.has(f.id))];
  openSheet(tx('Append audio to “{trackLabel}”', { trackLabel: trackLabel(t) }),
    h('span', { class: 'muted small' }, tx('It plays after the end of this track’s audio, as one timeline. Trim it in the track afterwards.')),
    h('span', { class: 'lbl2' }, tx('Files in this piece')),
    ...avail.map(f => h('button', { class: 'btn fl-pick', type: 'button', onclick: () => appendRef(t, f) }, h('span', { class: 'fl-name' }, h('span', null, f.name), h('span', { class: 'muted small' }, (f.durationMs ? ' · ' + fmt(f.durationMs) : '') + (have.has(f.id) ? ' · ' + tx('in this track') : ''))))),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => editToolsSheet() }, tx('Back')),
      h('button', { class: 'btn', type: 'button', onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', f => appendAudio(t, f)) }, tx('Upload a file…'))));
}
// Add or change a YouTube link, and pick the track it goes with (or none: the piece plays from YouTube).
function ytSheet(trackId, v) {
  const url = h('input', { type: 'url', id: 'ytUrlIn', placeholder: 'https://youtu.be/…', autocomplete: 'off', value: v ? (v.url || ytUrl(v.id)) : '' });
  const tsel = h('select', { id: 'ytTrack' }, ...byVoice(piece.tracks).map(t => h('option', { value: t.id }, trackLabel(t))), h('option', { value: '' }, piece.tracks.length ? tx('No audio track (YouTube only)') : tx('Its own (YouTube only)')));
  const vs = getVideos(piece);
  tsel.value = trackId ?? v?.track ?? (piece.tracks.find(t => !vs.some(x => x.track === t.id))?.id || '');
  const name = h('input', { type: 'text', id: 'ytName2', placeholder: tx('e.g. Alto'), autocomplete: 'off', value: v && !v.track ? v.name : '' });
  const nameF = h('div', { class: 'field' }, h('label', { for: 'ytName2' }, tx('Voice part')), name);
  const sync = () => { nameF.hidden = !!tsel.value; }; tsel.onchange = sync; sync();
  openSheet(v ? tx('YouTube link') : tx('Add a YouTube link'),
    h('div', { class: 'field' }, h('label', { for: 'ytUrlIn' }, tx('Link')), url),
    h('div', { class: 'field' }, h('label', { for: 'ytTrack' }, tx('Track')), tsel), nameF,
    h('span', { class: 'muted small' }, tx('A link on a track plays the same music as its audio, so it uses the track’s timings. Without audio, the piece plays from YouTube.')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => editToolsSheet() }, tx('Back')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => {
        const id = youtubeId(url.value.trim()); if (!id) return toast(tx('This doesn’t look like a YouTube link.'));
        const tr = piece.tracks.find(t => t.id === tsel.value);
        const nv = { kind: 'youtube', id, url: /^https?:/i.test(url.value.trim()) ? url.value.trim() : ytUrl(id), name: tr ? trackLabel(tr) : (name.value.trim() || 'Video ' + (vs.length + 1)), track: tr ? tr.id : undefined };
        const list = vs.filter(x => x !== v && x.id !== id); const at = v ? vs.indexOf(v) : list.length;
        list.splice(Math.min(at, list.length), 0, nv); piece.videos = list;
        videosChanged(); toast((tr ? tx('YouTube link saved with {track}.', { track: trackLabel(tr) }) : tx('YouTube link saved.')));
      } }, tx('Save'))));
  if (!v) setTimeout(() => url.focus(), 50);
}
async function videosChanged() {
  if (!piece.videos?.length) delete piece.videos;
  savePiece(); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); highlight(true); renderTracks(); editToolsSheet();
}
// Files from the piece sheet: audio becomes tracks, PDF and photos the score, a text file the lyrics.
async function addPieceFiles(fs) {
  fs = [...fs]; const aud = [], sheet = [], txt = [];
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
    if (!lyricsView(piece)) { if (await saveLyricsText(text) !== false) { lyricsView(piece).score.name = f.name; savePiece(); msg.push(tx('text added')); } }
    else { textSheet(text, f.name); if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.'); return; }
    break;
  }
  editToolsSheet();
  if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.');
}
// Old lines → new lines: equal lines are matched in order; a run of changed lines between two matches is matched
// line by line when both sides have the same number of lines (fixed words).
function lineMap(a, b) {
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
async function saveLyricsText(raw) {
  const lines = foldDashes(raw.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n'));
  const r = parseLyricLines(lines), lv = lyricsView(piece);
  if (!r.text.trim()) { toast(tx('To remove the lyrics, use ✕ next to Save text.')); return false; }
  if (!lv) {
    const score = { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links };
    clearStored('lyrics');
    if (!piece.score) { piece.score = score; piece.anchors = r.anchors; } else piece.alt = { score, anchors: r.anchors };
    if (piece.alt?.score && piece.score.kind !== 'lyrics' && !piece.split) piece.split = true;
  } else {
    const sc = lv.score, oldMd = lyricModel(sc), oldL = sc.text.split('\n'), newL = r.text.split('\n'), map = lineMap(oldL, newL);
    const keepB = (sc.breaks || []).filter(([l]) => map[l] >= 0 && oldL[l] === newL[map[l]]).map(([l, c]) => [map[l], c]);
    const breaks = [...keepB, ...r.breaks.filter(([l]) => !keepB.some(x => x[0] === l))];
    const newMd = lyricModel({ text: r.text, breaks });
    const first = (md, li) => md.lineSegs[li]?.[0]?.ch;
    const mvOne = a => {
      if (a.line >= oldMd.realCount) return moveVirt(a, oldMd, newMd, map);
      const nl = map[a.line]; if (nl == null || nl < 0) return null;
      if (oldL[a.line] === newL[nl]) return { ...a, line: nl };
      if (a.ch === first(oldMd, a.line) && first(newMd, nl) != null) return { ...a, line: nl, ch: first(newMd, nl) };
      return null;
    };
    const mv = list => ownOnly(list).map(mvOne).filter(Boolean);
    const typed = new Set(r.anchors.map(a => a.line + ':' + a.ch));
    const host = lv === piece.alt ? piece.alt : piece;
    pushUndoAll();
    host.anchors = [...mv(host.anchors).filter(a => !typed.has(a.line + ':' + a.ch)), ...r.anchors].sort(byT);
    for (const st of storedSets()) if (st.lyrics) st.lyrics = mv(st.lyrics);
    const links = [...(sc.links || []).map(mvOne).filter(Boolean), ...r.links];
    lv.score = Object.assign(sc, { text: r.text, breaks, links });
  }
  vCache = null; altMd = null; opCache = {};
  if (isLinked(piece) && viewsOf(piece).sv) deriveLinked(r.anchors.length ? 'lyrics' : 'sheet');
  await savePiece(true); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); renderComp(); dropLateVerseTimings();
  toast(r.anchors.length ? txn('Text saved, with {n} times from it.', r.anchors.length) : tx('Text saved.'));
  return true;
}
// Changes the list of score files and keeps points and timings on the same pages.
async function editScoreFiles(change) {
  const v = viewsOf(piece).sv; if (!v) return;
  const sc = v.score, before = scoreFiles(sc).slice();
  for (const it of before) if (isPdfFile(it) && !it.pages) { const m = await idb.get('media', it.id); if (m) try { await loadPdfJs(); it.pages = (await window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise).numPages; } catch {} }
  const after = before.slice(); change(after);
  const count = it => isPdfFile(it) ? (it.pages || 1) : 1, startOf = list => { const m = new Map(); let p = 0; for (const it of list) { m.set(it, p); p += count(it); } return m; };
  const s0 = startOf(before), s1 = startOf(after), pmap = new Map();
  for (const it of before) for (let k = 0; k < count(it); k++) if (s1.has(it)) pmap.set(s0.get(it) + k, s1.get(it) + k);
  const removed = before.filter(it => !after.includes(it)), cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems;
  if (sc.kind === 'pdf') { const snap = { id: sc.id, name: sc.name, type: sc.type, pages: sc.pages }, items = after.map(x => x === sc ? snap : x), pts0 = sc.points; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items, points: pts0, crop: cr0, pageCrop: pc0, systems: sy0 }); }
  else sc.items = after;
  if (sc.pageCrop) { const pc = {}; for (const [k, c] of Object.entries(sc.pageCrop)) { const np = pmap.get(+k); if (np > 0) pc[np] = c; } if (Object.keys(pc).length) sc.pageCrop = pc; else delete sc.pageCrop; }
  if (!sc.crop) delete sc.crop;
  if (sc.systems) { const sy = {}; for (const [k, l] of Object.entries(sc.systems)) { const np = pmap.get(+k); if (np != null) sy[np] = l; } if (Object.keys(sy).length) sc.systems = sy; else delete sc.systems; }
  const pts = sc.points || [], gone = new Set(), ids0 = pts.map(q => q.id);
  sc.points = pts.filter(q => { const np = pmap.get(q.page); if (np == null) { gone.add(q.id); return false; } q.page = np; return true; });
  const list = viewAnchors(piece, v).filter(a => !(a.page != null && pmap.get(a.page) == null)).map(a => a.page != null ? Object.assign(a, { page: pmap.get(a.page) }) : a);
  setViewAnchors(piece, v, list);
  piece.loose = [...(piece.loose || []), ...ownOnly(viewAnchors(piece, v)).filter(a => gone.has(a.pid)).map(a => ({ t: a.t }))];
  setViewAnchors(piece, v, viewAnchors(piece, v).filter(a => !gone.has(a.pid)));
  renumberLinks(ids0);
  vCache = null; await savePiece(true); closeSheet();
  if (removed.length) await gcMedia(removed.map(x => x.id));
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(removed.length ? tx('Removed “{name}”.', { name: removed[0].name }) + (gone.size ? ' ' + txn('{n} points on it were removed, their timings kept unlinked.', gone.size) : '') : tx('Order changed.'), 4500);
}
// Swaps one file of the score for another; its points and timings stay where they were on its pages.
async function replaceScoreFile(i, f) {
  const v = viewsOf(piece).sv; if (!v) return;
  const sc = v.score, m = await addMedia(f);
  if (sc.kind === 'pdf') { const pts0 = sc.points, cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems; const old = sc.id; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items: [{ id: old }], points: pts0 }, cr0 ? { crop: cr0 } : {}, pc0 ? { pageCrop: pc0 } : {}, sy0 ? { systems: sy0 } : {}); }
  const it = sc.items[i], oldId = it.id;
  Object.assign(it, { id: m.id, name: m.name, type: m.type }); delete it.pages;
  if (isPdfFile(it)) try { await loadPdfJs(); it.pages = (await window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise).numPages; } catch {}
  vCache = null; await savePiece(true); closeSheet(); if (oldId !== m.id) await gcMedia([oldId]);
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(tx('Replaced with “{name}”. Points and timings were kept; move a point if it no longer fits.', { name: m.name }), 4500);
}
// Removes the lyrics or the score (and its timings) from the piece.
async function removeView(lyrics) {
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
async function addScoreFiles(fl) {
  const files = [...(fl?.length != null ? fl : [fl])].filter(Boolean); if (!files.length) return;
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const add = []; for (const f of files) { const m = await addMedia(f); add.push({ id: m.id, name: m.name, type: m.type }); }
  await editScoreFiles(l => l.push(...add));
}
// Voice parts of a track: any mix of S A T B, divisi (S1 … B2); or Tutti (the full mix), or Pronunciation.
function trackPartsPicker(t, onChange) {
  let showDiv = trackParts(t).some(c => c.length === 2);
  const box = h('div', { class: 'partpick' });
  const btn = (c, label) => { const on = trackParts(t).includes(c); return h('button', { type: 'button', 'aria-pressed': String(on), 'aria-selected': String(on), 'aria-label': partNameT(c), title: partNameT(c), onclick: () => {
    const old = trackParts(t); let l = old.slice();
    if (on) l = l.filter(x => x !== c);
    else if (c === 'F' || c === 'P') l = [c];   // Tutti is the full mix, Pronunciation a type of its own: not together with single parts
    else { l = l.filter(x => x !== 'F' && x !== 'P' && !(x[0] === c[0] && (x.length === 1) !== (c.length === 1))); l.push(c); }   // Tenor replaces Tenor 1/2 and back
    t.parts = l = sortParts(l);
    onChange(old, l); paint();
  } }, label); };
  const paint = () => {
    box.replaceChildren(h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Voice parts') }, ...'SATB'.split('').map(c => btn(c, c)), btn('F', tx('Tutti')), btn('P', tx('Pronunciation'))),
      showDiv ? h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Divisi') }, ...PART_CODES.filter(c => c.length === 2).map(c => btn(c, c))) :
        h('button', { class: 'linkbtn', type: 'button', style: 'padding:0', onclick: () => { showDiv = true; paint(); } }, tx('Divisi (S1, T2…)')));
  };
  paint(); return box;
}
// "My voice part" (and divisi): in Settings and at the top of a piece's Info sheet.
function myPartField(after, note = true) {
  const my = ls.get('myPart', '');
  const ctl = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('My voice part') });
  for (const [k, l] of [['', tx('Not set')], ['S', tx('Soprano')], ['A', tx('Alto')], ['T', tx('Tenor')], ['B', tx('Bass')], ['F', tx('All parts')]])
    ctl.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === my ? 'true' : 'false', 'aria-checked': k === my ? 'true' : 'false', onclick: async e => {
      ls.set('myPart', k); [...ctl.children].forEach(b => { const on = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
      paintDiv();
      if (piece && !videoOnly() && !piece.userTrack) { const t = initialTrack(); if (t && t.id !== activeTrack) await loadTrack(t.id); }
      if (piece) { renderTracks(); if (videoOnly()) setYtLink(ytMs, ytLabel); }
      after?.();
    } }, l));
  // Divisi: a singer in Tenor 1 gets Tenor 1 tracks first, then Tenor.
  const divBox = h('div', { class: 'row', style: 'gap:8px;align-items:center' });
  const paintDiv = () => {
    const p = ls.get('myPart', ''), d = ls.get('myDiv', '');
    if (!p || p === 'F') { divBox.replaceChildren(); return; }
    const seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Divisi') });
    for (const [k, l] of [['', tx('Whole section')], ['1', p + '1'], ['2', p + '2']]) seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': String(k === d), 'aria-checked': String(k === d), onclick: async () => {
      ls.set('myDiv', k); paintDiv();
      if (piece && !videoOnly() && !piece.userTrack) { const t = initialTrack(); if (t && t.id !== activeTrack) await loadTrack(t.id); }
      if (piece) renderTracks();
      after?.();
    } }, l));
    divBox.replaceChildren(h('span', { class: 'muted small' }, tx('Divisi')), seg);
  };
  paintDiv();
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('My voice part')), ctl, divBox, note ? h('span', { class: 'muted small' }, tx('When a piece has a track or video named for your part (for example “Alto”, “Alt” or “A”), it opens with that one. You can still pick another from the title of the piece.')) : null);
}
function settingsSheet() {
  const off = h('input', { type: 'range', id: 'offRange', min: 0, max: 400, step: 10, value: offsetMs });
  const offVal = h('span', { class: 'small', style: 'min-width:4.5em;text-align:right' }, tx('{offsetMs} ms', { offsetMs }));
  off.oninput = () => { offsetMs = +off.value; offVal.textContent = tx('{offsetMs} ms', { offsetMs }); ls.set('offset', offsetMs); };
  openSheet(tx('Settings'),
    langCtl(),
    myPartField(),
    lookCtl(), followCtl(), repeatCtl(),
    ls.get('layoutDefault', '') ? h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Score and text layout')), h('span', { class: 'muted' }, tx('New pieces open as: {layout}.', { layout: LAYOUTS.find(l => l[0] === ls.get('layoutDefault', ''))?.[1] || '' }))),
      h('button', { class: 'btn', onclick: e => { localStorage.removeItem('pp.layoutDefault'); e.currentTarget.closest('.opt').remove(); toast(tx('Pieces with a score and text will ask again.')); } }, tx('Ask again'))) : null,
    // Advanced: folded, unless "Show advanced UI" is on.
    h('details', { class: 'adv', open: advancedUI() || null }, h('summary', null, tx('Advanced')),
      advancedCtl(),
      ...(window.PPX?.settingsItems?.() || []),
      h('div', { class: 'field' }, h('label', { for: 'offRange' }, tx('Tap delay correction')), h('div', { class: 'range-row' }, off, offVal), h('span', { class: 'muted small' }, tx('Each tap or Next is saved this much earlier, to make up for reaction time.'))),
      updatedCtl(), notesCtl(), lastCtl(), staffFollowCtl(), inspectCtl()));
}
// Advanced user (off by default): shows the advanced UI (View JSON in ⋮ menus) and opens Settings › Advanced.
const advancedUI = () => !!ls.get('advancedUI', false);
function advancedCtl() {
  const c = h('input', { type: 'checkbox', id: 'advUI' }); c.checked = advancedUI();
  c.onchange = () => { ls.set('advancedUI', c.checked); if (!piece) window.PP.renderLibrary(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Advanced user')),
    h('label', { for: 'advUI', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show advanced UI')),
    h('span', { class: 'muted small' }, tx('Adds “View JSON” to the ⋮ menus and opens this section by default.')));
}
// Advanced, experimental (off by default): follow the singer's own staff on PDF points that have staves.
function staffFollowCtl() {
  const c = h('input', { type: 'checkbox', id: 'staffFollow' }); c.checked = ls.get('staffFollow', false);
  c.onchange = () => { ls.set('staffFollow', c.checked); if (piece) { highlight(true); compTick(nowMs(), true); } };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Follow my staff (experimental)')),
    h('label', { for: 'staffFollow', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Scroll to my voice’s staff in the score')),
    h('span', { class: 'muted small' }, tx('Works on score points whose staves were set in Edit. The staff of your voice part gets a thin outline. Other points follow as usual.')));
}
// Advanced: notes in the text ("[! Verse 2 goes up]"), shown by default.
function notesCtl() {
  const c = h('input', { type: 'checkbox', id: 'showNotes' }); c.checked = showNotes();
  c.onchange = () => { ls.set('showNotes', c.checked); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Notes in the text')),
    h('label', { for: 'showNotes', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show notes')),
    h('span', { class: 'muted small' }, tx('Notes like “[! Verse 2 goes up]” that the editor wrote into the text. Edit always shows them.')));
}
// Advanced: how far before the end the "Last 5 s" button of a section without words starts (0 hides it).
function lastCtl() {
  const inp = h('input', { type: 'number', id: 'lastSec', min: 0, max: 120, step: 1, value: lastDefault(), style: 'width:5em' });
  inp.onchange = () => { const v = Math.round(+inp.value); if (!(v >= 0 && v <= 120)) { inp.value = lastDefault(); return; } ls.set('lastSec', v); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); };
  return h('div', { class: 'field' }, h('label', { class: 'lbl2', for: 'lastSec' }, tx('Sections without words')),
    h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center' }, tx('Play the end from'), inp, tx('seconds before the words')),
    h('span', { class: 'muted small' }, tx('A long [Intro] or [Interlude] gets a button that skips to its last seconds. 0 hides it. “[Interlude] [last 8s]” in the text sets it for one section.')));
}
// Advanced: a read-only look at what this device has stored (pieces, their map.json, playlists, settings),
// for tracking down problems. Secrets (R2 keys, playlist passwords) are never shown.
function inspectCtl() {
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Inspect data')),
    h('button', { class: 'btn', type: 'button', onclick: inspectSheet }, tx('Show stored data…')),
    h('span', { class: 'muted small' }, tx('Read only. Shows the pieces, playlists and settings stored on this device as JSON, to copy into a bug report.')));
}
const isoOf = ms => { const v = typeof ms === 'number' ? ms : Date.parse(ms); return v ? new Date(v).toISOString() + ' (' + PPI.date(v) + ')' : null; };
const SECRET = /^pp\.(r2|r2s|plKey\..*)$/;
// start: 'p:<piece id>' or 'k:<localStorage key>' to open on that item (piece ⋮ / playlist ⋮ › View JSON).
async function inspectSheet(start) {
  const pieces = (await idb.all('pieces')).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  const lsKeys = Object.keys(localStorage).filter(k => k.startsWith('pp.')).sort();
  const lsVal = k => { if (SECRET.test(k)) return tx('(secret, not shown)'); const v = localStorage.getItem(k); try { return JSON.parse(v); } catch { return v; } };
  const caches = lsKeys.filter(k => k.startsWith('pp.plCache.'));
  if (start?.startsWith('k:pp.plCache.') && !caches.includes(start.slice(2))) caches.push(start.slice(2));
  const rec = p => piece && piece.id === p.id ? storedPiece(piece) : p;
  const entriesOf = r => { const keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)); return caches.flatMap(k => (lsVal(k)?.songs || []).map((s, i) => ({ s, i, code: k.slice(11) })).filter(({ s }) => s.id === r.id || keys.has(s.key))); };
  // Everything about one piece that decides its dates and playlist state, in one place.
  const summary = p => {
    const r = rec(p), keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)), j = mapJSON(r);
    return { id: r.id, title: r.title, created: isoOf(r.created), updated: isoOf(r.updated), used: isoOf(r.used),
      edited: PPF.edited(r, j), fingerprint: PPF.fp(j), rev: j.rev || null,
      sync: r.sync ? { ...r.sync, atTime: isoOf(r.sync.at) } : null,
      src: r.src ? { ...r.src, files: undefined, sizes: undefined, k: r.src.k ? '(key)' : undefined, nFiles: Object.keys(r.src.files || {}).length } : null,
      pub: r.pub ? { ...r.pub, media: undefined, sizes: undefined, k: r.pub.k ? '(key)' : undefined, atTime: isoOf(r.pub.at), upTime: isoOf(r.pub.up), nFiles: Object.keys(r.pub.media || {}).length } : null,
      lastKnownPlaylistVersion: keys.size ? Object.fromEntries([...keys].map(k => [k, (ls.get('plSongs', {}) || {})[k] ?? null])) : undefined,
      playlistEntries: entriesOf(r).map(({ s, i, code }) => ({ playlist: code, index: i, sameId: s.id === r.id, ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) };
  };
  // Where the piece's map lives online: its own download or upload, else a playlist entry with its id.
  const onlineRef = p => { const r = rec(p), e = entriesOf(r)[0]?.s; const key = [r.src?.key, r.pub?.key, e?.key].find(k => /\.json$/.test(k || '')); return key ? { key, k: key === r.src?.key ? r.src.k : key === r.pub?.key ? r.pub.k : e?.k } : null; };
  const opts = [
    ['g', tx('Pieces on this device')], ...pieces.map(p => ['p:' + p.id, p.title || tx('Untitled')]),
    ['g', tx('Playlists')], ['k:pp.playlists', tx('Saved playlists')], ['k:pp.localPls', tx('Playlists made on this device')], ...caches.map(k => ['k:' + k, tx('Playlist {code}', { code: k.slice(11) })]), ['k:pp.plSongs', tx('Last known song versions')],
    ['g', tx('Settings')], ['all', tx('All settings (localStorage)')]];
  const sel = h('select', { id: 'inspSel', 'aria-label': tx('Show') });
  let grp = null;
  for (const [v, l] of opts) { if (v === 'g') { grp = h('optgroup', { label: l }); sel.append(grp); } else grp.append(h('option', { value: v }, l)); }
  const where = h('select', { id: 'inspWhere', 'aria-label': tx('Version') }, h('option', { value: 'local' }, tx('On this device')), h('option', { value: 'online' }, tx('Online')));
  const view = h('select', { id: 'inspView', 'aria-label': tx('View') }, [['sum', tx('Summary')], ['rec', tx('Stored record')], ['map', tx('map.json')]].map(([v, l]) => h('option', { value: v }, l)));
  const pre = h('pre', { class: 'insp', style: 'font-size:.75rem;line-height:1.35;max-height:55vh;overflow:auto;white-space:pre-wrap;word-break:break-all;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;margin:0;user-select:text' });
  const got = new Map();   // online versions fetched while this sheet is open (only after choosing Online)
  let text = '', name = '', run = 0;
  const show = async () => {
    const v = sel.value, my = ++run, isP = v.startsWith('p:'), code = v.startsWith('k:pp.plCache.') ? v.slice(13) : null;
    const p = isP ? pieces.find(x => x.id === v.slice(2)) : null, ref = p ? onlineRef(p) : null;
    const canOnline = !!(ref || code) && !!window.PPX?.onlineMap;
    where.hidden = !canOnline; if (!canOnline) where.value = 'local';
    const online = where.value === 'online';
    view.hidden = !isP || online;
    let o;
    try {
      if (online) {
        const id = ref ? 'm:' + ref.key : 'pl:' + code;
        if (!got.has(id)) { pre.textContent = tx('Loading…'); got.set(id, ref ? window.PPX.onlineMap(ref.key, ref.k) : window.PPX.onlinePlaylist(code)); }
        o = await got.get(id).catch(e => { got.delete(id); throw e; });
        if (o?.songs) o = { ...o, songs: o.songs.map(s => ({ ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) };
        name = (ref ? ref.key.replace(/^s\//, '').replace(/\.json$/, '') : 'playlist-' + code) + '-online';
      } else if (isP) { o = view.value === 'map' ? mapJSON(rec(p)) : view.value === 'rec' ? rec(p) : summary(p); name = slug(p.title || 'piece') + '-' + view.value; }
      else if (v === 'all') { o = Object.fromEntries(lsKeys.map(k => [k, lsVal(k)])); name = 'settings'; }
      else { const k = v.slice(2); o = lsVal(k); if (code && o?.songs) o = { ...o, _atTime: isoOf(o._at), songs: o.songs.map(s => ({ ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) }; name = code ? 'playlist-' + code + '-local' : k.replace(/^pp\./, ''); }
      text = JSON.stringify(o ?? null, null, 2);
    } catch (e) { text = ''; if (my === run) pre.textContent = tx('Could not load the version online: {message}', { message: e.message }); return; }
    if (my === run) pre.textContent = text;
  };
  sel.onchange = () => { where.value = 'local'; show(); }; view.onchange = where.onchange = show;
  const copy = h('button', { class: 'btn', type: 'button', onclick: async () => { if (!text) return; try { await navigator.clipboard.writeText(text); toast(tx('Copied.')); } catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); toast(tx('Selected. Copy it with your keyboard or menu.')); } } }, tx('Copy'));
  const save = h('button', { class: 'btn', type: 'button', onclick: () => { if (!text) return; const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }, tx('Download'));
  openSheet(tx('Inspect data'), h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, sel, where, view), pre, h('div', { class: 'row', style: 'gap:6px' }, copy, save),
    h('span', { class: 'muted small' }, tx('Online versions are loaded only when you pick Online. Dates have their local time next to them. R2 keys, playlist passwords and song keys are left out.')));
  sel.value = start && [...sel.options].some(o => o.value === start) ? start : piece ? 'p:' + piece.id : sel.value;
  show();
}
// Advanced: show when each piece was last changed, in the library and in playlists (off by default).
function updatedCtl() {
  const c = h('input', { type: 'checkbox', id: 'showUpd' }); c.checked = ls.get('showUpdated', false);
  c.onchange = () => { ls.set('showUpdated', c.checked); if (!piece) window.PP.renderLibrary(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Last updated')),
    h('label', { for: 'showUpd', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show when each piece was last updated')),
    h('span', { class: 'muted small' }, tx('In the library and in playlists, under the title.')));
}
const updLine = ms => ms && ls.get('showUpdated', false) ? h('span', { class: 'pi-upd' }, tx('Updated {date}', { date: PPI.date(ms) })) : null;
// Language (i18n.js holds the translations). Auto follows the browser; a change reloads the page so every text switches.
function langCtl() {
  const cur = ls.get('lang', '');
  const sel = h('select', { id: 'langSel', onchange: () => { if (sel.value) ls.set('lang', sel.value); else localStorage.removeItem('pp.lang'); location.reload(); } },
    h('option', { value: '' }, tx('Automatic ({language})', { language: PPI.langs[PPI.browserLang()] })),
    Object.entries(PPI.langs).map(([k, l]) => h('option', { value: k }, l)));
  sel.value = PPI.langs[cur] ? cur : '';
  return h('div', { class: 'field' }, h('label', { class: 'lbl2', for: 'langSel' }, tx('Language')), sel);
}
// Colour scheme and light / dark (theme.js does the work and remembers the choice).
function lookCtl() {
  const T = window.PPTheme; if (!T) return null;
  const grid = h('div', { class: 'schemes', role: 'radiogroup', 'aria-label': tx('Colour scheme') });
  const draw = () => {
    const cur = T.get('scheme', 'rubric'), dk = T.isDark();
    grid.replaceChildren(...Object.entries(T.schemes).map(([k, s]) => {
      const sw = h('span', { class: 'sw', 'aria-hidden': 'true' }); for (const c of (dk ? s.swd : s.sw)) sw.append(h('i', { style: 'background:' + c }));
      return h('button', { type: 'button', class: 'schemebtn', role: 'radio', 'aria-checked': k === cur ? 'true' : 'false', onclick: () => { T.set('scheme', k); draw(); } }, sw, s.name);
    }));
  };
  const mode = T.get('themeMode', 'auto');
  const seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Light or dark') });
  for (const [k, l] of [['auto', tx('Auto')], ['light', tx('Light')], ['dark', tx('Dark')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === mode ? 'true' : 'false', 'aria-checked': k === mode ? 'true' : 'false', onclick: e => {
      T.set('themeMode', k); [...seg.children].forEach(b => { const on = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); }); draw();
    } }, l));
  // Button shapes (trying out): Classic, Soft, Ink, Petal.
  const shp = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Button shapes') });
  const curS = T.get('shape', 'classic');
  for (const [k, l] of [['classic', tx('Classic')], ['soft', tx('Soft')], ['ink', tx('Ink')], ['petal', tx('Petal')]])
    shp.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === curS ? 'true' : 'false', 'aria-checked': k === curS ? 'true' : 'false', onclick: e => {
      T.set('shape', k); [...shp.children].forEach(b => { const on = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
    } }, l));
  // Score highlight colours (Dan 2026-12-19): highlighter bands (default) or a light accent tint on the staff.
  const hls = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Score highlight') });
  const curH = T.get('hlStyle', 'deep');
  for (const [k, l] of [['deep', tx('Highlighter')], ['tint', tx('Tinted')]])
    hls.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === curH ? 'true' : 'false', 'aria-checked': k === curH ? 'true' : 'false', onclick: e => {
      T.set('hlStyle', k); [...hls.children].forEach(b => { const on = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
    } }, l));
  draw();
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Look')), grid, seg, h('span', { class: 'muted small' }, tx('Auto follows your phone’s light or dark setting.')),
    h('span', { class: 'lbl2' }, tx('Score highlight')), hls, h('span', { class: 'muted small' }, tx('How your staff and the next point are marked on the score. Highlighter: a band in the highlight colour. Tinted: a light tint of the theme colour.')),
    h('span', { class: 'lbl2' }, tx('Shapes (trying out)')), shp, h('span', { class: 'muted small' }, tx('Soft: rounded and airy. Ink: hand-drawn edges. Petal: leaf-shaped corners with a serif touch.')));
}
function repeatCtl() {
  const c = h('input', { type: 'checkbox', id: 'expRep' }); c.checked = ls.get('expandRepeats', true);
  c.onchange = async () => { ls.set('expandRepeats', c.checked); altMd = null; vCache = null; if (piece) { await renderScore(); curIdx = -2; tick(); highlight(true); } };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Repeated sections')),
    h('label', { for: 'expRep', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show a repeated section in place')),
    h('span', { class: 'muted small' }, tx('When the lyrics have a label with no lines under it, like a second “[Chorus]”, its words are copied from the earlier section so you don’t have to scroll back up.')));
}
// To-do 65: what a tap on a line, a point or a section does while the music is paused (kept on this device).
function tapCtl() {
  const cur = ls.get('tapMove', false) ? 'move' : 'play';
  const seg = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Tapping a line or point') });
  for (const [k, l] of [['play', tx('Tap to play')], ['move', tx('Tap moves only')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: e => { ls.set('tapMove', k === 'move'); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Tapping a line or point')), seg,
    h('span', { class: 'muted small' }, tx('While paused, “Tap moves only” just goes there without playing. While playing, a tap always jumps and keeps playing.')));
}
function followCtl(compact) {
  const cur = ls.get('follow', 'needed');
  const seg = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Score scrolling') });
  for (const [k, l] of [['off', tx('Off')], ['needed', compact ? tx('When needed') : tx('Only when needed')], ['center', compact ? tx('Centered') : tx('Center each point')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: e => { ls.set('follow', k); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  const stop = h('input', { type: 'checkbox', id: 'pageStop' }); stop.checked = ls.get('pageStop', true);
  stop.onchange = () => ls.set('pageStop', stop.checked);
  if (compact) return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Follow the music')), seg, scrollCtl());
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Score scrolling')), seg,
    h('span', { class: 'muted small' }, tx('Off: the page stays where you put it. Only when needed: the page moves when the current point is about to leave the screen. Center each point: every point is brought to the middle.')),
    h('label', { for: 'pageStop', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, stop, tx('Don’t scroll past the end of the page')), scrollCtl());
}
// How fast the views scroll, and the two sideways-scrolling experiments for scores (they show with a score open, and in Settings).
function scrollCtl() {
  const cur = ls.get('scrollSpeed', 'normal'), seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Scroll speed') });
  for (const [k, l] of [['slow', tx('Slow')], ['normal', tx('Normal')], ['fast', tx('Fast')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: e => { ls.set('scrollSpeed', k); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  const opt = (k, title, sub) => { const c = h('input', { type: 'checkbox', id: 'opt-' + k }); c.checked = ls.get(k, false); c.onchange = () => ls.set(k, c.checked);
    return h('label', { class: 'opt', for: 'opt-' + k }, h('div', null, h('b', null, title), h('span', { class: 'muted' }, sub)), c); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Scroll speed')), seg,
    ...(!piece || isPages() || compPages() ? [h('span', { class: 'lbl2' }, tx('Zoomed-in score (trying out)')),
      opt('scrollAlong', tx('Scroll along the system'), tx('When the music up to the next point is wider than the screen, the page moves along with it')),
      opt('scrollDrift', tx('Drift to the next point'), tx('Moves slowly sideways shortly before the next point, then quickly the rest of the way'))] : []));
}
async function removeTrack(id) {
  const rt = piece.tracks.find(t => t.id === id); if (rt) releaseOwner(rt);
  for (const v of getVideos(piece)) if (v.track === id) delete v.track;
  piece.tracks = piece.tracks.filter(t => t.id !== id); if (piece.userTrack === id) delete piece.userTrack;
  if (piece.mapTrack === id) piece.mapTrack = firstTrack(piece)?.id || null;
  await savePiece(true); closeSheet(); await gcMedia([id, ...(rt?.more || []).map(m => m.id)]); await checkMissing(); renderTracks();
  const nt = initialTrack(); if (nt) await loadTrack(nt.id); else { audio.removeAttribute('src'); activeTrack = null; delete piece.activeTrack; updateTimes(); renderTrackRow(); }
  if (mode !== 'practice') editToolsSheet();
}
function editLyricsSheet() {
  const ta = h('textarea', { id: 'elText' }); ta.value = piece.score.text;
  openSheet(tx('Edit lyrics'),
    h('div', { class: 'field' }, h('label', { for: 'elText' }, tx('Text')), ta),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Lines that start with a time like 0:45 or 1:02:10 get that time when you save.')),
    piece.anchors.length ? h('p', { class: 'note' }, tx('Timings are tied to line and word positions. Fixing a typo is fine; adding or removing lines above synced lines will shift them.')) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => { piece.score.text = ta.value.replace(/\r\n?/g, '\n').replace(/\s+$/, ''); savePiece(); closeSheet(); renderLyrics(); applyTextTimestamps(); renderLyrics(); dropLateVerseTimings(); curIdx = -2; tick(); setMode(mode); highlight(true); } }, tx('Save lyrics'))));
}
function addScoreSheet(only) {
  const sf = scoreFields(false); const err = h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const tabs = [...sf.el.querySelectorAll('.segctl button')];
  if (only === 'lyrics') tabs.slice(1).forEach(b => b.hidden = true);
  if (only === 'sheet') { tabs[0].hidden = true; tabs[1]?.click(); }
  openSheet(only === 'lyrics' ? tx('Add lyrics') : only === 'sheet' ? tx('Add a score') : tx('Add lyrics or score'), sf.el,
    only ? null : h('p', { class: 'note' }, tx('A piece can have lyrics and a score (PDF or images) together. Adding one keeps the other; adding the same kind again replaces it and its timings.')),
    err, h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => {
      const sc = await sf.collect(); if (!sc || sc.error) { err.textContent = sc?.error || tx('Add something first.'); return; }
      undoStack = []; let old = null;
      if (!piece.score) { piece.score = sc; piece.anchors = []; clearStored(tKind(sc)); }
      else if (isSheet(piece.score) === isSheet(sc)) { old = piece.score; if (old.kind !== sc.kind || isSheet(sc)) { piece.anchors = []; clearStored(tKind(sc)); } piece.score = sc; }
      else { old = piece.alt?.score || null; const keep = old && old.kind === 'lyrics' && sc.kind === 'lyrics'; if (!keep) clearStored(tKind(sc)); piece.alt = { score: sc, anchors: keep ? piece.alt.anchors : [] }; switchView(true); }
      if (sc.kind === 'lyrics') {
        const n = (sc.found || []).length, lvw = lyricsView(piece);
        if (n) { if (lvw === piece.alt) piece.alt.anchors = sc.found; else piece.anchors = sc.found; toast(tx('Found {n} timestamps in the lyrics. Timings set from them.', { n })); }
        if (isLinked(piece)) deriveLinked(n ? 'lyrics' : 'sheet');
      } else if (isLinked(piece)) deriveLinked('lyrics');
      await savePiece(true); closeSheet(); await gcMedia(scoreMediaIds(old)); renderTracks();
      setMode(mode === 'breaks' && sc.kind !== 'lyrics' ? 'practice' : mode); await checkMissing(); await renderScore(); curIdx = -2; tick();
    } }, tx('Save'))));
}
async function deletePiece() {
  const p = piece; dead.add(p); stopAudio(); closeSheet();
  try { await removePieces([p.id]); } catch (e) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
  toast(tx('Deleted “{title}”.', { title: p.title })); goLibrary();
}
// Deletes pieces with everything only they use: their audio, score files and PDFs, and the
// "which version is on this device" note of a song from a playlist.
async function removePieces(ids) {
  const gone = [];
  for (const id of ids) { const p = await idb.get('pieces', id); if (piece?.id === id) dead.add(piece); if (!p) continue; gone.push(p); await idb.del('pieces', id); }
  await gcMedia(gone.flatMap(p => [...pieceMediaIds(p), oldId(p.id)]));
  const keys = gone.map(p => p.src?.key).filter(Boolean);
  if (keys.length) { const v = ls.get('plSongs', {}); keys.forEach(k => delete v[k]); ls.set('plSongs', v); }
  return gone;
}
const pieceMediaIds = p => [...(p.tracks || []).map(t => t.id), ...allScoreIds(p)];   // allScoreIds includes appended audio
// Clears what earlier deletes and replaced files left behind: media no piece uses, notes about
// playlists no longer in the library, and song versions of songs no longer on this device.
// Media added in the last hour is kept, in case another tab is still making a piece with it.
async function sweepOrphans() {
  const pieces = await idb.all('pieces'), used = new Set(pieces.flatMap(p => [...pieceMediaIds(p), oldId(p.id)])), keys = new Set(pieces.flatMap(p => [p.src?.key, p.pub?.key]).filter(Boolean));
  const recent = Date.now() - 3600e3; let n = 0;
  for (const id of await idb.keys('media')) if (!used.has(id)) { const m = await idb.get('media', id); if (!(m?.added > recent)) { await idb.del('media', id); n++; } }
  const v = ls.get('plSongs', null);
  if (v) { const k0 = Object.keys(v).length; for (const k of Object.keys(v)) if (!keys.has(k)) delete v[k]; if (Object.keys(v).length !== k0) ls.set('plSongs', v); }
  const mp = ls.get('plMaps', null);
  if (mp) { const k0 = Object.keys(mp).length, inPl = new Set(ls.get('playlists', []).flatMap(x => (ls.get('plCache.' + x.code, null)?.songs || []).map(s => s.key))); for (const k of Object.keys(mp)) if (!keys.has(k) && !inPl.has(k)) delete mp[k]; if (Object.keys(mp).length !== k0) ls.set('plMaps', mp); }
  const codes = new Set(ls.get('playlists', []).map(x => x.code));
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('pp.plCache.') && !codes.has(k.slice(11))) localStorage.removeItem(k); } catch {}
  return n;
}
async function gcMedia(ids) {
  if (!ids.length) return;
  const pieces = await idb.all('pieces'); const used = new Set();
  for (const p of pieces) pieceMediaIds(p).forEach(i => used.add(i));
  for (const id of ids) if (!used.has(id)) await idb.del('media', id);
}

/* ---------- Export and import ---------- */
// A copy that is not tied to an upload: new id, same files (media are shared by id).
async function duplicatePiece(id, title) {
  const src = piece?.id === id ? storedPiece(piece) : await idb.get('pieces', id); if (!src) return null;
  const c = cloneJ(src); c.id = uid(); c.title = title || tx('{title} (copy)', { title: src.title || tx('Untitled') });
  delete c.pub; delete c.sync; delete c.demo; delete c.fresh; c.created = c.updated = Date.now();
  await idb.put('pieces', c); return c;
}
// The playlist song a copy was made from (Keep both, Duplicate): a saved playlist has a song with the copy's
// map name but another id.
function playlistOrigin(p) {
  const key = p?.src?.key; if (!key || !/\.json$/.test(key)) return null;
  for (const x of ls.get('playlists', [])) for (const s of ls.get('plCache.' + x.code, null)?.songs || []) if (s.key === key && s.id && s.id !== p.id) return s;
  return null;
}
// Makes this copy the playlist's version on this device: it takes the playlist song's place (id, upload,
// version note) and counts as changed, so the Publishing page offers "Upload changes" for it.
async function replaceOrigin(s) {
  const cp = piece, orig = await idb.get('pieces', s.id);
  const c = cloneJ(storedPiece(cp));
  c.id = s.id; c.title = orig?.title || s.title || c.title; c.created = orig?.created || c.created; c.updated = Date.now();
  c.src = orig?.src || cp.src; if (orig?.pub) c.pub = orig.pub; else delete c.pub;
  c.sync = { rev: orig?.sync?.rev || null, fp: 'x', at: orig?.sync?.at || 0 };
  dead.add(cp); stopAudio(); closeSheet();
  await idb.put('pieces', c); await idb.del('pieces', cp.id);
  if (orig) await gcMedia(pieceMediaIds(orig));
  toast(window.PPX?.isAdmin?.() ? tx('“{title}” now has your copy’s content. Upload it in Online storage (Upload changes) so singers get it.', { title: c.title }) : tx('“{title}” now has your copy’s content.', { title: c.title }), 6000);
  goLibrary(); await openPiece(c.id);
}
async function setSync(id, s) {
  const cur = await idb.get('pieces', id); if (cur) { cur.sync = s; await idb.put('pieces', cur); }
  if (piece?.id === id) piece.sync = s;
}
// Export: name this version, so importing it on another device can tell whether it is new there.
async function stampForExport(p) {
  const was = p.sync?.rev; const j = PPF.stamp(p, mapJSON(p));
  if (p.sync.rev !== was) await setSync(p.id, p.sync);
  return j;
}
function mapJSON(p) { return PPF.mapJSON(p === piece ? storedPiece(p) : p, offsetMs); }
async function buildBundle(p) {
  const j = await stampForExport(p); j.format = 'practicepro-bundle'; j.files = {};
  const files = {}; const used = new Set();
  const add = async (ref, dir) => {
    const m = await idb.get('media', ref.id); if (!m) return;
    let name = (ref.name || m.name || 'file').replace(/[\\/:*?"<>|]/g, '_'); let n = name, k = 2;
    while (used.has(dir + n)) n = stripExt(name) + ' (' + (k++) + ')' + (name.match(/\.[^.]+$/)?.[0] || '');
    used.add(dir + n); j.files[ref.id] = dir + n;
    files[dir + n] = [new Uint8Array(await m.blob.arrayBuffer()), { level: 0 }];
  };
  for (const t of p.tracks) { await add(t, 'audio/'); for (const m of t.more || []) await add(m, 'audio/'); }
  for (const sc of [p.score, p.alt?.score]) {
    if (sc?.kind === 'pdf') await add(sc, 'score/');
    if (sc?.kind === 'images') for (const it of sc.items) await add(it, 'score/');
    if (sc?.kind === 'lyrics') files['score/lyrics.txt'] = [fflate.strToU8(sc.text), { level: 6 }];
  }
  files['map.json'] = [fflate.strToU8(JSON.stringify(j, null, 1)), { level: 6 }];
  return new Blob([fflate.zipSync(files)], { type: 'application/zip' });
}
async function shareSheet() {
  const p = piece; const base = slug(p.title + (p.part ? ' ' + p.part : ''));
  const ids = [...p.tracks.map(t => t.id), ...allScoreIds(p)]; let size = 0;
  for (const id of ids) size += (await idb.get('media', id))?.size || 0;
  const row = (title, desc, label, fn) => { const b = h('button', { class: 'btn primary' }, label); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { toast(tx('Could not create the file: {message}', { message: e.message })); } b.disabled = false; }; return h('div', { class: 'opt' }, h('div', null, h('b', null, title), h('span', { class: 'muted' }, desc)), b); };
  const parts = [
    row(tx('Whole piece (.zip)'), (p.tracks.length ? (p.score?.kind === 'lyrics' ? tx('Audio, lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('Audio, score and timings in one file, about {size}.', { size: fmtSize(size + 4000) })) : getVideos(p).length ? (p.score?.kind === 'lyrics' ? tx('YouTube links, lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('YouTube links, score and timings in one file, about {size}.', { size: fmtSize(size + 4000) })) : (p.score?.kind === 'lyrics' ? tx('Lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('Score and timings in one file, about {size}.', { size: fmtSize(size + 4000) }))) + ' ' + tx('The other person opens it with “Open shared file”.'), tx('Save'), async () => saveFile(base + '.zip', await buildBundle(p))),
    row(tx('Timings only (.json)'), (p.score?.kind === 'lyrics' ? tx('A small file with the timings and lyrics.') : tx('A small file with the timings.')) + ' ' + (p.score && p.score.kind !== 'lyrics' ? tx('The other person adds the same audio and score themselves.') : tx('The other person adds the same audio themselves.')), tx('Save'), async () => saveFile(base + '.timings.json', new Blob([JSON.stringify(await stampForExport(p), null, 1)], { type: 'application/json' }))),
  ];
  const sep = [];
  const lvx = lyricsView(p); if (lvx) sep.push([tx('Text'), base + '.lyrics.txt', async () => new Blob([lvx.score.text], { type: 'text/plain' })]);
  const mediaRow = ref => [stripExt(ref.name), ref.name, async () => (await idb.get('media', ref.id))?.blob];
  for (const sc of [p.score, p.alt?.score]) { if (sc?.kind === 'pdf') sep.push(mediaRow(sc)); if (sc?.kind === 'images') sc.items.forEach(it => sep.push(mediaRow(it))); }
  p.tracks.forEach(t => sep.push(mediaRow(t)));
  const sepList = h('div', { class: 'alist' });
  for (const [label, fname, get] of sep) {
    const b = h('button', { class: 'btn' }, tx('Save'));
    b.onclick = async () => { const blob = await get(); if (!blob) return toast(tx('That file is missing on this device.')); saveFile(fname, blob); };
    sepList.append(h('div', { class: 'opt' }, h('div', null, h('b', { text: label }), h('span', { class: 'muted', text: fname })), b));
  }
  openSheet(tx('Share or back up'), ...parts, h('span', { class: 'lbl2' }, tx('Separate files')), sepList,
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Nothing is uploaded anywhere. You choose where each file goes.')));
}

const cleanAnchors = l => (Array.isArray(l) ? l : []).filter(a => a && typeof a.t === 'number').map(a => ({ ...(a.page != null ? { t: a.t, page: a.page | 0, pt: [+a.pt[0], +a.pt[1]], pid: typeof a.pid === 'string' ? a.pid.slice(0, 20) : undefined } : { t: a.t, line: a.line | 0, ch: a.ch | 0 }), parts: typeof a.parts === 'string' && /^[SATB]{1,4}$/.test(a.parts) ? a.parts : undefined }));
async function importFile(f, demo, quiet, opt = {}) {
  try {
    const name = (f.name || '').toLowerCase();
    let j, files = {};
    if (name.endsWith('.json')) j = JSON.parse(await f.text());
    else {
      const z = fflate.unzipSync(new Uint8Array(await f.arrayBuffer()));
      if (!z['map.json']) throw new Error(tx('this zip is not a PracticePro piece'));
      j = JSON.parse(fflate.strFromU8(z['map.json']));
      for (const [id, path] of Object.entries(j.files || {})) if (z[path]) files[id] = z[path];
    }
    if (!j || !/^practicepro-(map|bundle)$/.test(j.format)) throw new Error(tx('this file is not a PracticePro piece'));
    const refs = new Map(); (j.tracks || []).forEach(t => { refs.set(t.id, t); (Array.isArray(t.more) ? t.more : []).forEach(m => m?.id && refs.set(m.id, m)); });
    for (const sc of [j.score, j.alt?.score]) { if (sc?.kind === 'pdf') refs.set(sc.id, sc); if (sc?.kind === 'images') sc.items.forEach(i => refs.set(i.id, i)); }
    for (const [id, u8] of Object.entries(files)) {
      const r = refs.get(id) || {}; const type = r.type || guessType(r.name);
      if (!(await idb.get('media', id))) await idb.put('media', { id, name: r.name || id, type, size: u8.byteLength, added: Date.now(), blob: new Blob([u8], { type }) });
    }
    if (demo) j.id = 'example-jingle-bells';
    let existing = j.id ? await idb.get('pieces', j.id) : null;
    const p = {
      id: j.id || uid(), demo: demo || undefined, title: j.title || stripExt(f.name), part: j.part || '', note: typeof j.note === 'string' && j.note.trim() ? j.note.trim().slice(0, 4000) : undefined, created: existing?.created || Date.now(), updated: Date.now(),
      tracks: (j.tracks || []).map(({ id, name, type, durationMs, label, parts, oneVerse, times, timingOf, more, segments }) => ({ id, name, type, durationMs, label: typeof label === 'string' ? label.slice(0, 60) : undefined, parts: Array.isArray(parts) ? sortParts(parts) : undefined, oneVerse: oneVerse === true || undefined, times: times && typeof times === 'object' ? { lyrics: cleanAnchors(times.lyrics), sheet: cleanAnchors(times.sheet) } : undefined, timingOf: typeof timingOf === 'string' ? timingOf : undefined, segments: cleanSegments(segments), more: Array.isArray(more) && more.length ? more.filter(m => m && typeof m.id === 'string').map(({ id, name, type, durationMs }) => ({ id, name, type, durationMs: +durationMs || undefined })) : undefined })), mapTrack: j.mapTrack,
      verses: Array.isArray(j.verses) && j.verses.length ? [...new Set(j.verses.filter(v => Number.isInteger(v) && v >= 0 && v < 50))].sort((a, b) => a - b) : undefined, verseRow: j.verseRow === true || undefined,
      verseCount: Number.isInteger(j.verseCount) && j.verseCount > 0 && j.verseCount < 50 ? j.verseCount : undefined,
      segments: cleanSegments(j.segments),
      linked: j.linked === false ? false : undefined, loose: Array.isArray(j.loose) ? j.loose.filter(a => typeof a.t === 'number').map(a => ({ t: a.t, ...(typeof a.pid === 'string' ? { pid: a.pid } : {}) })) : undefined,
      score: j.score ? JSON.parse(JSON.stringify(j.score)) : null,
      alt: j.alt?.score ? { score: JSON.parse(JSON.stringify(j.alt.score)), anchors: (j.alt.anchors || []).filter(a => typeof a.t === 'number') } : undefined,
      videos: (() => { const vs = (j.videos || (j.video ? [j.video] : [])).filter(v => v?.id && /^[\w-]{11}$/.test(v.id)).map((v, i) => ({ kind: 'youtube', id: v.id, url: ytUrl(v.id), name: String(v.name || tx('Video {n}', { n: i + 1 })).slice(0, 60), track: typeof v.track === 'string' && (j.tracks || []).some(t => t.id === v.track) ? v.track : undefined })); return vs.length ? vs : undefined; })(),
      anchors: cleanAnchors(j.anchors),
    };
    if (p.score?.kind === 'lyrics' && !Array.isArray(p.score.breaks)) p.score.breaks = [];
    if (p.tracks.some(t => t.segments)) delete p.segments; else migrateSegs(p);
    migrateStaves(p);
    if (demo) { p.updated = Date.now() - 1000; await idb.put('pieces', p); return; }
    // Keep the version's own last-change time, so both sides of a "two versions" question show real times.
    const at = Date.parse(j.updated) || Date.now(); p.updated = at;
    if (existing && !existing.demo) {
      const same = !!j.rev && existing.sync?.rev === j.rev, ed = PPF.edited(existing);
      if (quiet && !PPF.newer(existing, j)) return existing.id;   // the playlist's version is not newer than the one this copy started from
      if (!quiet && same && ed === false) { toast(tx('This version is already on this device.')); await openPiece(existing.id); return existing.id; }
      // From a playlist, an unchanged copy just takes the new version. A file always asks (it may be older).
      if (!quiet || ed === true || (ed === null && existing.pub)) {
        const r = await PPF.twoVersions({ title: existing.title,
          intro: quiet ? tx('The playlist has a newer version of this song, and the copy on this device was changed too.') : tx('This song is already on this device. Which version do you want?'),
          mine: { title: tx('Mine, on this device'), label: tx('Keep mine'), at: existing.updated, note: ed ? tx('changed here') : null },
          other: { title: quiet ? tx('The playlist’s') : tx('The file’s'), label: quiet ? tx('Use the playlist’s') : tx('Use the file’s'), at, note: quiet ? null : f.name },
          both: tx('Keep both'), primary: quiet ? 'other' : 'mine',
          copyName: quiet ? PPF.copyName(existing.title, existing.updated) : PPF.copyName(p.title, at),
          bothNote: quiet ? tx('Mine stays as a separate copy with this name, and the playlist’s version takes its place:') : tx('The file opens as a separate copy with this name:'),
          up: quiet && opt.offerUpload ? { title: tx('Mine, for everyone'), label: tx('Upload mine, replace online'), at: existing.updated } : null });
        if (!r) { if (quiet) throw new Error(tx('kept the copy on this device for now')); return; }
        if (r.pick === 'upload') throw Object.assign(new Error(tx('kept the copy on this device for now')), { uploadMine: true });
        if (r.pick === 'mine') {
          // Kept here only. Its version name stays the one it started from, so a later upload of it
          // still sees the other version online and asks before replacing it.
          if (quiet) return existing.id;
          await openPiece(existing.id); return existing.id;
        }
        if (r.pick === 'both') {
          if (quiet) await duplicatePiece(existing.id, r.name);
          else { p.id = uid(); p.title = r.name; p.created = Date.now(); existing = null; }
        }
      }
    }
    if (existing?.pub) p.pub = { ...existing.pub, up: at };
    if (p.id === j.id) p.sync = { rev: j.rev || null, fp: PPF.fp(PPF.mapJSON(p)), at };
    await idb.put('pieces', p); askPersist();
    if (existing) await gcMedia(pieceMediaIds(existing));
    if (quiet) return p.id;
    toast(existing ? tx('Updated “{title}” with the new copy.', { title: p.title }) : tx('Added “{title}”.', { title: p.title }));
    await openPiece(p.id);
  } catch (e) { if (demo || quiet) throw e; toast(tx('Could not open that file: {error}', { error: e.message || e }), 5000); }
}

/* ---------- Example piece (synthesised, so it works offline) ---------- */
// Jingle Bells (J. Pierpont, public domain): a bundle kept inside this file, so it works offline.
async function makeExample() {
  const r = await fetch('example.zip'); if (!r.ok) throw new Error('example not found');
  const u8 = new Uint8Array(await r.arrayBuffer());
  await importFile(new File([u8], 'Jingle Bells.zip', { type: 'application/zip' }), true);
}
// Swaps the old Amazing Grace example for this one, once.
async function updateExample(keys) {
  if (ls.get('exampleV', 0) >= 2) return;
  const old = keys.includes('example-amazing-grace') ? await idb.get('pieces', 'example-amazing-grace') : null;
  if (!keys.length || old) {
    if (old) { await idb.del('pieces', old.id); await gcMedia((old.tracks || []).map(t => t.id)); }
    await makeExample();
  }
  ls.set('exampleV', 2); ls.set('exampleMade', true);
}

/* ---------- Navigation and wiring ---------- */
function goLibrary() { goLibraryNow(); navBackTo(0); }
function goLibraryNow() { let saving = null; if (dead.has(piece)) piece = null; const was = piece, upd0 = piece?.updated; commitLyricEdits(); stopAudio(); viewAwake(false); if (isEmptyPiece(piece)) idb.del('pieces', piece.id); else if (piece) { delete piece.fresh; saving = savePiece(true); } piece = null; closeSheetNow(); $('#pieceView').hidden = true; $('#libView').hidden = false; Promise.resolve(saving).catch(() => {}).then(() => { window.PP.renderLibrary(); if (was && was.updated !== upd0) window.PPX?.recheck?.([was.src?.key, was.pub?.key].filter(Boolean)); }); }   // after the save, so playlist rows see the change (sync button)
$('#backBtn').onclick = goLibrary;
$('#newBtn').onclick = newPieceSheet;
$('#importBtn').onclick = () => pickFile('.zip,.ppro,.json,application/zip,application/json', importFile);
$('#ttlBtn').onclick = () => { openTr.delete('#edit'); editToolsSheet(); };   // Edit details starts folded each time
$('#voiceBtn').onclick = () => sourceSheet(true);
$('#skinBtn').onclick = () => sourceSheet(true);
$('#trackBtn').onclick = () => sourceSheet('track');
$('#rwBtn').onclick = () => skip(-5);
$('#ffBtn').onclick = () => skip(5);
$('#settingsBtn').onclick = settingsSheet;
$('#playBtn').onclick = togglePlay;
$('#loopBtn').onclick = loopClick;
// Previous / next timed point (or lyric line). Previous goes to the start of the current one first.
function jumpPoint(dir) {
  const a = piece?.anchors || []; if (!a.length) return skip(dir * 5);
  const t = nowMs(), i = findIdx(t + 30);
  const md = isLyrics() ? model : null, p = partIn(md);
  let k = dir > 0 ? nextFor(a, i, md) : (i >= 0 && t - a[i].t > 1500 ? i : i - 1);
  if (dir < 0) while (k >= 0 && !forPart(a[k], p, md)) k--;
  if (dir < 0 && k < 0) return seekTo(0);
  if (k >= a.length) return toast(tx('That was the last timing.'));
  lastUserScroll = 0; compUserScroll = 0; seekTo(a[k].t + 5);
  // Landing on a score point: select it too, like tapping its number does.
  if (isPages() && a[k].pid) { const pi = points().findIndex(q => q.id === a[k].pid); if (pi >= 0) { selPoint = pi; updatePointCtx(); } }
}
// PDF points in practice (to-do 68): Previous / Next go point by point. A point with a timing for the singer seeks
// there (playing or not, as before); a point with no timing yet (no audio, or not timed) gets the marker by hand:
// the player pauses, the PDF scrolls to it. Timed pieces keep stepping by time (repeats play in order) until the
// timings run out, then go on through the untimed points after the last timed one.
const manPtOn = () => manPt >= 0 && mode === 'practice' && isPages() && audio.paused;
function ptTiming(q) { const a = piece.anchors, p = curPart(); return a.find(x => x.pid === q.id && forPart(x, p, null)); }
function stepPoint(dir) {
  const pts = points(), a = piece.anchors, p = curPart();
  if (!manPtOn()) manPt = -1;
  const timed = a.some(x => x.pid && forPart(x, p, null));
  if (manPt < 0 && timed) {
    // By time while there are timings ahead (or behind).
    const t = nowMs(), i = findIdx(t + 30);
    if (dir < 0 || nextFor(a, i, null) < a.length) return jumpPoint(dir);
    // Past the last timing: the untimed points after the last timed one.
    const last = [...a].reverse().find(x => x.pid && forPart(x, p, null));
    const k = pts.findIndex(q => q.id === last.pid);
    if (k + 1 >= pts.length) return toast(tx('That was the last point.'));
    return setManPt(k + 1);
  }
  let k = (manPt >= 0 ? manPt : -1) + dir;
  if (manPt < 0 && dir < 0) k = -1;
  if (k < 0) return toast(tx('This is the first point.'));
  if (k >= pts.length) return toast(tx('That was the last point.'));
  const x = ptTiming(pts[k]);
  if (x && !noAudio()) { manPt = -1; lastUserScroll = 0; compUserScroll = 0; selPoint = k; updatePointCtx(); seekTo(x.t + 5); return highlight(true); }
  setManPt(k, x?.t);
}
function setManPt(k, t) {
  if (!audio.paused) audio.pause();
  manPt = k; lastUserScroll = 0; compUserScroll = 0; selPoint = k; updatePointCtx();
  if (t != null && (activeTrack === SILENT || viewSrc)) { try { audio.currentTime = (t + 5) / 1000; } catch {} updateTimes(); }
  highlight(true);
}
// Edit points: Previous / Next select point by point, timed or not (Dan). A timed one also moves the audio to its
// time, as before; an untimed one leaves the audio alone and only scrolls into view.
function stepSel(dir) {
  const pts = points(), k = selPoint == null ? (dir > 0 ? 0 : pts.length - 1) : selPoint + dir;
  if (k < 0) return toast(tx('This is the first point.'));
  if (k >= pts.length) return toast(tx('That was the last point.'));
  const q = pts[k], x = noAudio() ? null : ptTiming(q);
  selPoint = k; renderDots(); updatePointsHint();
  if (x) { lastUserScroll = 0; compUserScroll = 0; seekTo(x.t + 5); }
  const pg = scoreEl.querySelector(`.page[data-p="${q.page}"]`); if (pg) follow(pg, true, q.pt);
}
const stepsSel = () => ptOn() && points().length > 0;
const stepPrev = () => stepsSel() ? stepSel(-1) : isPages() && mode === 'practice' && points().length ? stepPoint(-1) : jumpPoint(-1);
const stepNext = () => stepsSel() ? stepSel(1) : isPages() && mode === 'practice' && points().length ? stepPoint(1) : jumpPoint(1);
$('#prevBtn').onclick = () => navOn('skip') && navSecs.length && !stepsSel() ? navSkip(-1) : stepPrev();
// Side by side or one above the other: follows the screen until the person picks one (remembered).
const splitRow = () => getComputedStyle($('#scoreWrap')).flexDirection === 'row';
function applySplitDir() {
  const d = ls.get('splitDir', ''), w = $('#scoreWrap');
  w.classList.toggle('dir-row', d === 'row'); w.classList.toggle('dir-col', d === 'col');
  const row = splitRow(), b = $('#splitBtn');
  w.classList.toggle('is-row', row); w.classList.toggle('is-col', !row); w.classList.toggle('swap', !!ls.get('splitSwap', false));
  applySplitPos(ls.get('splitPos', 0.5));
  $('#swapBtn').setAttribute('aria-label', row ? tx('Swap left and right') : tx('Swap top and bottom'));
  $('#swapBtn').style.transform = row ? 'rotate(90deg)' : '';
  b.setAttribute('aria-label', row ? tx('Put the views one above the other') : tx('Put the views side by side'));
  b.innerHTML = row
    ? '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18" stroke="currentColor" stroke-width="2"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v18" stroke="currentColor" stroke-width="2"/></svg>';
}
// Draggable divider between the two views. pp.splitPos = share of the space for the view you edit.
function applySplitPos(p) { const on = splitOn(); $('.pane').style.flex = on ? `${p} 1 0` : ''; $('#cpane').style.flex = on ? `${1 - p} 1 0` : ''; }
(() => {
  const d = $('#divider'); let drag = null;
  const at = e => {
    const r = $('#scoreWrap').getBoundingClientRect(), row = splitRow();
    let v = row ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    v = Math.max(0.15, Math.min(0.85, v));
    return ls.get('splitSwap', false) ? 1 - v : v;
  };
  d.addEventListener('pointerdown', e => { drag = true; d.setPointerCapture(e.pointerId); d.classList.add('drag'); e.preventDefault(); });
  d.addEventListener('pointermove', e => { if (drag && !pinch) applySplitPos(at(e)); });   // a pinch that lands on the divider zooms, it doesn't resize
  const end = e => {
    if (!drag) return; drag = null; d.classList.remove('drag');
    const p = at(e); applySplitPos(p); ls.set('splitPos', p);
    if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); highlight(true); compTick(nowMs(), true);
  };
  d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
  d.addEventListener('dblclick', () => { ls.set('splitPos', 0.5); applySplitPos(0.5); });
  d.addEventListener('keydown', e => {
    const k = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (!k) return; e.preventDefault();
    const sw = ls.get('splitSwap', false) ? -1 : 1, p = Math.max(0.15, Math.min(0.85, ls.get('splitPos', 0.5) + k * sw * 0.05));
    ls.set('splitPos', p); applySplitPos(p);
  });
})();
$('#swapBtn').onclick = () => { ls.set('splitSwap', !ls.get('splitSwap', false)); applySplitDir(); };
$('#splitBtn').onclick = () => {
  ls.set('splitDir', splitRow() ? 'col' : 'row'); applySplitDir();
  clearTimeout(resizeT); resizeT = setTimeout(() => { if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); highlight(true); compTick(nowMs(), true); }, 150);
};
window.addEventListener('resize', () => { if (piece && splitOn()) applySplitDir(); if (piece) navSoon(); });
$('#fwdBtn').onclick = () => navOn('skip') && navSecs.length && !stepsSel() ? navSkip(1) : stepNext();
try { navigator.mediaSession.setActionHandler('previoustrack', stepPrev); navigator.mediaSession.setActionHandler('nexttrack', stepNext); } catch {}
$('#undoBtn').onclick = $('#undoIco').onclick = undo;
$('#recBtn').onclick = () => setRec(!recOn);
$('#rerecStop').onclick = () => stopRerec(tx('Re-recording ended.'));
$('#nextBtn').onclick = () => isPages() ? nextPoint() : nextSeg();
// Undo and Redo of point and staff edits: each step stores the state before it; stepping saves the current state
// (same parts) on the other stack. A new edit clears Redo.
function ptSnap(o) {
  const r = { pts: points(), sel: selPoint };
  if ('sys' in o) r.sys = piece.score.systems || null;
  if ('an' in o) { const lv = viewsOf(piece).lv; r.links = lv?.score.links; r.an = piece.anchors; r.aa = piece.alt?.anchors; r.loose = piece.loose; }
  return JSON.stringify(r);
}
function ptStep(from, to) { const s = from.pop(); if (!s) return; if (audio.paused) lastUserScroll = compUserScroll = Date.now();   // paused: neither view moves (to-do 76)
  const o = JSON.parse(s); to.push(ptSnap(o)); if (to.length > 100) to.shift(); piece.score.points = o.pts; selPoint = o.sel; if ('sys' in o) { if (o.sys) piece.score.systems = o.sys; else delete piece.score.systems; renderStaves(); }
  if ('an' in o) { const lv = viewsOf(piece).lv; if (lv) { if (o.links) lv.score.links = o.links; else delete lv.score.links; } piece.anchors = o.an; if (o.aa && piece.alt) piece.alt.anchors = o.aa; piece.loose = o.loose || []; forgetTimes(); vCache = null; compIdx = -2; } const byId = new Map(o.pts.map(q => [q.id, q])); for (const a of [...piece.anchors, ...(piece.alt?.anchors || [])]) { const q = a.pid && byId.get(a.pid); if (q) { a.page = q.page; a.pt = q.pt.slice(); } } deriveLinked(); curIdx = -2; savePiece(); tick(); renderDots(); updatePointsHint(); setMode(mode, true); }
$('#ptUndoBtn').onclick = () => ptStep(pointsUndo, pointsRedo);
$('#ptRedoBtn').onclick = () => ptStep(pointsRedo, pointsUndo);
$('#ptDelBtn').onclick = () => { if (selPoint == null || !points().length) return; editPoints(list => { list.splice(selPoint, 1); selPoint = list.length ? Math.max(0, Math.min(selPoint - 1, list.length - 1)) : null; }); };
// Dan (Dec 21): Edit points › "+ System starts" adds a point where the music starts on each detected system (after the
// clef and key, read from the page; else a little right of the left margin), at the middle of its top staff's lines.
// Systems that already have a point near their start, and locked pages, are skipped. New points go in reading
// order (page, system, x) before the first point that comes after them, so links to later points are renumbered.
// One Undo step takes them all away. The view does not move.
$('#ptSysBtn').onclick = e => {
  const v = pageInView(); if (!v) return;
  if (!Object.values(piece?.score?.systems || {}).some(l => l.length)) return toast(tx('No systems found yet. Detect them first: Page › Detect.'), 5000);
  // Always a menu, so one stray tap adds nothing (Dan). Every choice only fills in systems without a point at their start.
  const items = pageRanges(v, addSystemPoints, null, tx('All missing systems'));
  toolMenu(e.currentTarget, pageNums().length > 1 ? items : items.slice(-1));
};
async function addSystemPoints(every) {
  const sc = piece.score, btn = $('#ptSysBtn'), only = every.length === 1 ? every[0] : null;
  const withSys = every.filter(n => pageSystems(sc, n).length);
  if (!withSys.length) return toast(only == null ? tx('No systems found yet. Detect them first: Page › Detect.') : tx('No systems on page {n} yet. Detect them first: Page › Detect.', { n: only + 1 }), 5000);
  const pages = withSys.filter(n => !pageLocked(n)), locked = withSys.length - pages.length;
  if (!pages.length) return toast(only == null ? tx('Every page is locked.') : tx('Page {n} is locked. Tap Page › Unlock first.', { n: only + 1 }));
  btn.disabled = true;
  try {
    const add = [];
    for (const n of pages) {
      const c = cropOf(sc, n), list = pageSystems(sc, n);
      let det = null; try { det = await systemsOf(n); } catch { /* no page image: estimate x */ }
      for (const sy of list) {
        const t = sysTop(sy), b = sysBot(sy);
        // The detected system at the same height gives where the music starts.
        const d = det?.systems.find(x => Math.min(b, x[x.length - 1].b / det.H) - Math.max(t, x[0].t / det.H) > 0);
        let x = d?.[0].cx != null ? d[0].cx / det.W : c.l + (c.r - c.l) * 0.08;
        x = Math.round(Math.min(c.r - 0.01, Math.max(c.l, x)) * 1000) / 1000;
        if (points().some(q => q.page === n && systemAt(sc, n, q.pt[1]) === sy && q.pt[0] < x + 0.08)) continue;
        const l = staffLines(sy.staves[0], x), y = Math.round((l[0] + l[1]) / 2 * 1000) / 1000;
        add.push({ id: 'q' + Math.random().toString(36).slice(2, 9), page: n, pt: [x, y] });
      }
    }
    const skipped = locked ? ' ' + txn('{n} locked pages left as they were.', locked) : '';
    if (!add.length) return toast(tx('Every system already has a point at its start.') + skipped, 4000);
    // Reading order: page, then system (top to bottom), then x.
    const key = q => { const i = pageSystems(sc, q.page).indexOf(systemAt(sc, q.page, q.pt[1])); return [q.page, i < 0 ? q.pt[1] * 1000 : i, q.pt[0]]; };
    const before = (a, b) => { const A = key(a), B = key(b); for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] < B[i]; return false; };
    if (audio.paused) lastUserScroll = compUserScroll = Date.now();   // the views stay where they are
    const selId = points()[selPoint]?.id;
    editPoints(list => {
      for (const q of add) { const at = list.findIndex(o => before(q, o)); list.splice(at < 0 ? list.length : at, 0, q); }
      const i = list.findIndex(o => o.id === selId); selPoint = i >= 0 ? i : selPoint;
    });
    toast(txn('Added {n} points at the start of systems.', add.length) + skipped, 4000);
  } finally { btn.disabled = false; }
}
const seekEl = $('#seek');
// Touching the bar or the section buttons shows every button-to-mark line (when lines are on).
{ const dock = $('#dock'); let t = 0; const on = () => { clearTimeout(t); dock.classList.add('navtouch'); }, off = () => { clearTimeout(t); t = setTimeout(() => dock.classList.remove('navtouch'), 900); };
  for (const el of [seekEl, $('#navTabs')]) { el.addEventListener('pointerdown', on); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, off); }
  let st = 0; $('#navTabs').addEventListener('scroll', () => { cancelAnimationFrame(st); st = requestAnimationFrame(() => { navLines(); navMore(); }); }, { passive: true }); }
seekEl.addEventListener('input', () => { seeking = true; seekEl.style.setProperty('--p', seekEl.value / 1000); const d = (audio.duration || 0) * 1000; $('#tCur').textContent = fmt(seekEl.value / 1000 * d); });
seekEl.addEventListener('change', () => { const d = (audio.duration || 0) * 1000; seeking = false; seekTo(navSnap(seekEl.value / 1000 * d)); lastUserScroll = 0; });
const sp = $('#speedSel'); SPEEDS.forEach(v => sp.append(h('option', { value: v }, (v / 100) + '×'))); sp.value = speed;
sp.onchange = () => { speed = +sp.value; applySpeed(); };
function applySize() { document.documentElement.style.setProperty('--lyric-size', lyricRem.toFixed(3) + 'rem'); }
const isLyrics = () => piece?.score?.kind === 'lyrics';
let sizeSaveT;
function setLyricRem(r) { lyricRem = Math.max(0.9, Math.min(3.4, r)); applySize(); if (isLyrics()) wakeZoom(); else if (piece?.alt?.score) wakeCompZoom(); clearTimeout(sizeSaveT); sizeSaveT = setTimeout(() => ls.set('lyricRem', lyricRem), 300); }
const sizeUp = () => isLyrics() ? setLyricRem(lyricRem * 1.15) : setZoom(zoom * 1.25);
const sizeDown = () => isLyrics() ? setLyricRem(lyricRem / 1.15) : setZoom(zoom / 1.25);
let zoomT;
function setZoom(z, fx, fy) {
  z = Math.max(0.4, Math.min(4, Math.round(z * 100) / 100)); if (z === zoom) return;
  const mr = main.getBoundingClientRect();
  const mx = fx != null ? fx - mr.left : mr.width / 2, my = fy != null ? fy - mr.top : mr.height * 0.3;
  const cx = main.scrollLeft + mx, cy = main.scrollTop + my, r = z / zoom;
  zoom = z; scoreEl.style.setProperty('--zoom', zoom);
  main.scrollLeft = cx * r - mx; main.scrollTop = cy * r - my;
  lastUserScroll = Date.now(); updateZoomLbl(); wakeZoom();
  if (piece) { piece.zoom = zoom; saveVState(); }
  clearTimeout(zoomT); zoomT = setTimeout(() => { if (pdfDoc) drawPdfPages(++renderToken); }, 350);
}
function updateZoomLbl() {
  const pill = $('#zoomPill'); pill.hidden = !piece?.score;
  $('#zoomLbl').textContent = isLyrics() ? tx('Aa') : Math.round(zoom * 100) + '%';
  $('#zoomLbl').setAttribute('aria-label', isLyrics() ? tx('Text size') : tx('Fit to width'));
  $('#zoomOut').setAttribute('aria-label', isLyrics() ? tx('Smaller text') : tx('Zoom out'));
  $('#zoomIn').setAttribute('aria-label', isLyrics() ? tx('Bigger text') : tx('Zoom in'));
}
$('#zoomIn').onclick = sizeUp; $('#zoomOut').onclick = sizeDown;
// The zoom control stays out of the way. In practice mode it shows only while you zoom (pinch, ctrl+wheel, its own
// buttons), so follow-mode scrolling or a tap on the music never brings it back. In edit mode a touch or click
// over the score shows it too (not scrolling or hovering). It fades after 2.5 s without use.
let zoomIdleT;
function wakeZoom() { const z = $('#zoomPill'); z.classList.remove('idle'); clearTimeout(zoomIdleT); zoomIdleT = setTimeout(() => z.classList.add('idle'), 2500); }
const wakeOnTouch = fn => e => { if (mode !== 'practice' && !(e.type === 'pointerdown' && e.pointerType === 'touch')) fn(); };
['pointerdown', 'touchstart'].forEach(ev => { main.addEventListener(ev, wakeOnTouch(wakeZoom), { passive: true }); $('#zoomPill').addEventListener(ev, wakeZoom, { passive: true }); });
$('#zoomPill').addEventListener('click', wakeZoom); $('#zoomPill').classList.add('idle');
$('#zoomLbl').onclick = () => { if (isLyrics()) return; setZoom(1); if (isPages() && mode !== 'margins') alignFit(scoreEl, main, fitOf(piece.score).l); };
// The second pane (score beside the lyrics) zooms on its own: pinch, ctrl+wheel or its own − % + control.
let compZoom = 1, compZoomT;
const compPages = () => !compMain.hidden && compEl.classList.contains('pages');
function setCompZoom(z, fx, fy) {
  z = Math.max(0.4, Math.min(4, Math.round(z * 100) / 100)); if (z === compZoom) return;
  const mr = compMain.getBoundingClientRect();
  const mx = fx != null ? fx - mr.left : mr.width / 2, my = fy != null ? fy - mr.top : mr.height * 0.3;
  const cx = compMain.scrollLeft + mx, cy = compMain.scrollTop + my, r = z / compZoom;
  compZoom = z; compEl.style.setProperty('--zoom', compZoom);
  compMain.scrollLeft = cx * r - mx; compMain.scrollTop = cy * r - my;
  compUserScroll = Date.now(); updateCompZoomLbl(); wakeCompZoom();
  if (piece) { piece.compZoom = compZoom; savePiece(); }
  clearTimeout(compZoomT); compZoomT = setTimeout(() => { if (compPdf) drawCompPdf(++compToken); }, 350);
}
function updateCompZoomLbl() {
  const pill = $('#compZoomPill'); if (!pill) return;
  pill.hidden = !compPages(); $('#cZoomLbl').textContent = Math.round(compZoom * 100) + '%';
}
let cZoomIdleT;
function wakeCompZoom() { const z = $('#compZoomPill'); if (!z) return; updateCompZoomLbl(); z.classList.remove('idle'); clearTimeout(cZoomIdleT); cZoomIdleT = setTimeout(() => z.classList.add('idle'), 2500); }
['pointerdown', 'touchstart'].forEach(ev => { compMain.addEventListener(ev, wakeOnTouch(wakeCompZoom), { passive: true }); $('#compZoomPill').addEventListener(ev, wakeCompZoom, { passive: true }); });
$('#compZoomPill').addEventListener('click', wakeCompZoom); $('#compZoomPill').classList.add('idle');
$('#cZoomIn').onclick = () => setCompZoom(compZoom * 1.25);
$('#cZoomOut').onclick = () => setCompZoom(compZoom / 1.25);
$('#cZoomLbl').onclick = () => { setCompZoom(1); if (compPages()) alignFit(compEl, compMain, fitOf(piece.alt.score).l); };
compMain.addEventListener('wheel', e => {
  if (!e.ctrlKey || !piece?.alt?.score) return;
  e.preventDefault(); const f = Math.exp(-e.deltaY * 0.01);
  if (compPages()) setCompZoom(compZoom * f, e.clientX, e.clientY); else setLyricRem(lyricRem * f);
}, { passive: false });
let pinch = null, pinchEnd = 0;
const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
// Pinch is caught on the whole score area, not per pane: with two panes the second finger often lands in the
// other pane or on the divider, and the browser would then zoom the whole page. The pane under the first finger zooms.
const scoreWrapEl = $('#scoreWrap');
scoreWrapEl.addEventListener('touchstart', e => {
  if (e.touches.length !== 2 || !piece?.score) return;
  const t0 = e.touches[0].target, comp = !compMain.hidden && compMain.contains(t0 instanceof Element ? t0 : t0.parentElement);
  const pages = comp ? compPages() : !isLyrics();
  pinch = { d: dist(e.touches[0], e.touches[1]), comp, pages, z: pages ? (comp ? compZoom : zoom) : lyricRem };
}, { passive: true });
scoreWrapEl.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches, f = dist(a, b) / pinch.d, fx = (a.clientX + b.clientX) / 2, fy = (a.clientY + b.clientY) / 2;
  if (!pinch.pages) setLyricRem(pinch.z * f); else if (pinch.comp) setCompZoom(pinch.z * f, fx, fy); else setZoom(pinch.z * f, fx, fy);
}, { passive: false });
scoreWrapEl.addEventListener('touchend', e => { if (pinch && e.touches.length < 2) { pinch = null; pinchEnd = Date.now(); } });
scoreWrapEl.addEventListener('touchcancel', () => { pinch = null; });
main.addEventListener('wheel', e => {
  if (!e.ctrlKey || !piece?.score) return;
  e.preventDefault(); const f = Math.exp(-e.deltaY * 0.01);
  if (isLyrics()) setLyricRem(lyricRem * f); else setZoom(zoom * f, e.clientX, e.clientY);
}, { passive: false });
// Desktop-style Chrome (Samsung DeX, laptops) turns a pinch into ctrl+wheel: over the divider or the pane edges it must
// not zoom the whole page either.
scoreWrapEl.addEventListener('wheel', e => { if (e.ctrlKey && piece?.score && !main.contains(e.target) && !compMain.contains(e.target)) e.preventDefault(); }, { passive: false });
// Same pinch from pointer events, for browsers that send no touch events (desktop mode). Only used when no touch events came.
let touchSeen = 0, ptrs = new Map(), ppinch = null;
['touchstart', 'touchmove'].forEach(ev => scoreWrapEl.addEventListener(ev, () => { touchSeen = Date.now(); }, { passive: true, capture: true }));
scoreWrapEl.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return; ptrs.set(e.pointerId, e);
  if (ptrs.size === 2 && piece?.score) {
    const [a, b] = [...ptrs.values()], t0 = a.target, comp = !compMain.hidden && compMain.contains(t0);
    const pages = comp ? compPages() : !isLyrics();
    ppinch = { d: dist(a, b), comp, pages, z: pages ? (comp ? compZoom : zoom) : lyricRem };
  }
});
scoreWrapEl.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e);
  if (!ppinch || ptrs.size !== 2 || Date.now() - touchSeen < 800) return;
  const [a, b] = [...ptrs.values()], f = dist(a, b) / ppinch.d, fx = (a.clientX + b.clientX) / 2, fy = (a.clientY + b.clientY) / 2;
  if (!ppinch.pages) setLyricRem(ppinch.z * f); else if (ppinch.comp) setCompZoom(ppinch.z * f, fx, fy); else setZoom(ppinch.z * f, fx, fy);
});
['pointerup', 'pointercancel'].forEach(ev => scoreWrapEl.addEventListener(ev, e => { ptrs.delete(e.pointerId); if (ptrs.size < 2 && ppinch) { ppinch = null; pinchEnd = Date.now(); } }));
applySize();
let resizeT, lastW = 0; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => {
  if (piece && vsOrient && orient() !== vsOrient) { clearTimeout(vsT); restoreVState(); } if (pdfDoc) drawPdfPages(++renderToken); if (compPdf) drawCompPdf(++compToken); }, 400); });
['touchmove', 'wheel'].forEach(ev => compMain.addEventListener(ev, () => { compUserScroll = Date.now(); dropView(compMain); }, { passive: true }));
document.addEventListener('keydown', e => {
  if (!piece || !$('#sheet').hidden || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (viewOn()) {   // also what page-turner pedals send
    const go = { ArrowLeft: () => viewStep(-1), ArrowRight: () => viewStep(1), ' ': () => viewStep(1), ArrowUp: () => viewSystem(-1), PageUp: () => viewSystem(-1), ArrowDown: () => viewSystem(1), PageDown: () => viewSystem(1) }[e.key];
    if (go && !(e.key === ' ' && e.target.closest?.('button'))) { e.preventDefault(); go(); }
    return;
  }
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (recording() && (e.key === 'Enter' || e.key === 'ArrowDown' || e.key.toLowerCase() === 'n') && (piece.score?.kind === 'lyrics' || points().length)) { e.preventDefault(); isPages() ? nextPoint() : nextSeg(); }
  else if (mode === 'sync' && (e.key === 'Backspace' || e.key === 'ArrowUp')) { e.preventDefault(); undo(); }
  else if (e.key === 'ArrowLeft') skip(-5); else if (e.key === 'ArrowRight') skip(5);
});
document.addEventListener('visibilitychange', () => { if (document.hidden && piece) savePiece(true); else if (viewOn()) viewAwake(true); });
setPlayIcons();

// First visit: ask for the singer's voice part once (optional). It picks the track or video on every piece.
// Version at the bottom of the library (for checking that a reload picked up the latest app).
const shortVersion = v => 'v' + v.split('-').pop();
function showVersion() {
  const el = $('#verInfo'); if (!el) return;
  const v = window.PP_VERSION || 'dev';
  // Short form beside the app title: the HHMM part of the stamp (UTC), e.g. v1949.
  const short = $('#verShort'); if (short) short.textContent = shortVersion(v);
  // Build time in the viewer's own time zone (the version id itself is UTC).
  const m = v.match(/^(\d{4})\.(\d\d)\.(\d\d)-(\d\d)(\d\d)$/);
  const at = window.PP_BUILT ? new Date(window.PP_BUILT) : m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])) : null;
  let when = '';
  if (at && !isNaN(at)) try { when = ' · ' + tx('updated {date}', { date: PPI.date(at) }); } catch { when = ' · ' + tx('updated {date}', { date: at.toISOString() }); }
  el.textContent = tx('PracticePro {v}{when}', { v, when });
  navigator.serviceWorker?.getRegistration?.().then(r => { if (r?.waiting) el.textContent += ' · ' + tx('update ready, close and reopen the app'); }).catch(() => {});
}
// Tap on the app title: ask the site for its current version.js (app files only, no songs) and reload into a newer one.
let checking = false;
async function checkUpdate() {
  if (checking) return;
  checking = true;
  toast(tx('Checking for updates…'), 10000);
  try {
    // ?fresh goes past the service worker, so an offline copy is never mistaken for the newest version.
    const r = await fetch('version.js?fresh=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const latest = r.ok && (await r.text()).match(/PP_VERSION\s*=\s*'([\d.]+-\d+)'/)?.[1];
    if (!latest) throw new Error('no version');
    // Stamps sort as text; an older answer is only a stale server copy.
    if (latest <= (window.PP_VERSION || '')) toast(tx('Up to date ({v})', { v: shortVersion(window.PP_VERSION || latest) }));
    else await applyUpdate();
  } catch { toast(tx('Could not check for updates. Are you online?')); }
  finally { checking = false; }
}
// Waits until the new service worker has stored the complete new version, then switches to it (PPUpdate in index.html).
async function applyUpdate() {
  toast(tx('Updating…'), 60000);
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (!reg || !window.PPUpdate) return location.reload();
  let ready = null;
  try {
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (w) await Promise.race([new Promise(res => setTimeout(res, 60000)), new Promise(res => { const done = () => { if (w.state !== 'installing') res(); }; w.addEventListener('statechange', done); done(); })]);
    ready = reg.waiting;
  } catch (e) { console.warn(e); }
  if (ready) PPUpdate.apply(ready);
  else toast(tx('The new version is not ready yet. Try again in a few minutes.'), 5000);
}
$('#brandBtn').addEventListener('click', checkUpdate);
// Library footer: when this browser has stored R2 keys, a button shows whether they are unlocked in this tab
// (sessionStorage pp.r2s, set by the Online storage page) and opens that page, which asks for the password if locked.
// Nothing is decrypted here.
function showKeyState() {
  const b = $('#keyBtn'); if (!b) return;
  const st = ls.get('r2', null);
  if (!st?.enc?.ct) { b.hidden = true; return; }
  let open = false; try { open = !!sessionStorage.getItem('pp.r2s'); } catch {}
  const name = st.name || st.bucket || 'R2';
  const icon = open ? 'M8 11V7a4 4 0 0 1 7.9-.9' : 'M8 11V7a4 4 0 0 1 8 0v4';
  b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="${icon}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  b.append(h('span', { text: name }));
  b.classList.toggle('open', open);
  const lbl = open ? tx('R2 keys “{name}” are unlocked in this tab. Open Online storage.', { name }) : tx('R2 keys “{name}” are locked. Open Online storage to unlock them.', { name });
  b.title = lbl; b.setAttribute('aria-label', lbl);
  b.hidden = false;
}
function voicePrompt() {
  if (ls.get('myPart', '') || ls.get('partAsked', false)) return;
  const box = h('div', { class: 'note voiceask', role: 'region', 'aria-label': tx('Your voice part') });
  const done = (msg) => { ls.set('partAsked', true); box.textContent = ''; box.append(h('span', null, msg)); setTimeout(() => box.remove(), 3500); };
  const seg = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('My voice part') });
  for (const [k, l] of [['S', tx('Soprano')], ['A', tx('Alto')], ['T', tx('Tenor')], ['B', tx('Bass')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': 'false', onclick: () => { ls.set('myPart', k); done(tx('Pieces will open with the {part} part when there is one. You can change it any time in Settings.', { part: l })); } }, l));
  box.append(h('div', { class: 'voiceask-head' }, h('b', null, tx('Which part do you sing?')), h('button', { class: 'linkbtn', type: 'button', onclick: () => done(tx('No problem. You can pick your part later in Settings.')) }, tx('Skip'))),
    seg, h('span', { class: 'muted small' }, tx('Pieces then open with your part. You can change it later in Settings (top right).')));
  $('.lib-inner').prepend(box);
}

(async () => {
  voicePrompt(); showVersion(); showKeyState(); applyBarSkin();
  try {
    const keys = await idb.keys('pieces');
    window.PPBoot?.ok();   // index.html: the app runs, no recovery needed
    if (!keys.length && !ls.get('exampleMade', false)) ls.set('exampleV', 0);
    await updateExample(keys);
  } catch (e) { console.warn(e); }
  renderLibrary().catch(e => { console.warn(e); window.PPBoot?.fail(); });
  sweepOrphans().catch(e => console.warn(e));
  window.PPX?.start?.();
})();
// Internals shared with cloud.js (playlists and publishing).
window.PP = { updLine, advancedUI, inspectSheet, mapJSON, staffBand, partOf, nameParts, trackParts, myParts, partScore, partName, partsName, sortParts, byVoice, PART_CODES, removePieces, sweepOrphans, trackLabel, allScoreIds, checkMissing: async () => { if (piece) { await checkMissing(); renderTracks(); } }, reloadIfStreaming: async id => { if (piece && activeTrack === id && audio.src && !audioURL) { piece.src = (await idb.get('pieces', piece.id))?.src || piece.src; await loadTrack(id); } }, $, h, ls, idb, toast, openSheet, closeSheet, buildBundle, importFile, openPiece, goLibrary, renderLibrary, renderPieceList: renderLibrary, libIcon, fmtSize, slug, pickFile, isOpen: () => !!piece, current: () => piece };
})();
