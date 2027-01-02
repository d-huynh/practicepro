const $ = (s: string, el: ParentNode = document): any => el.querySelector(s);
const PDFJS = 'vendor/pdfjs/';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15l13-7.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>';
const ICON_LOOP = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
const SPEEDS = [50, 60, 70, 75, 80, 90, 100, 110, 120];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, any> | null, ...kids: any[]): HTMLElementTagNameMap[K] {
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
const fmt = (ms: number, dec?: boolean | number) => { ms = Math.max(0, ms || 0); const s = ms / 1000, m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (dec ? r.toFixed(1).padStart(4, '0') : String(Math.floor(r)).padStart(2, '0')); };
const fmtSize = (b: number) => b > 1e6 ? (b / 1e6).toLocaleString(PPI.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const stripExt = (n: string) => (n || '').replace(/\.[a-z0-9]{2,4}$/i, '');
const slug = (s: string) => (s || 'piece').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'piece';
const ls: { get(k: string, d?: any): any; set(k: string, v: any): void } = PPS.ls;   // settings.js: also has the defaults

let toastTimer: number | undefined;
/* Dan 2026-12-21: while a staff or text box is picked in Edit › Systems, the message sits at the top or the bottom edge of
   the score pane (whichever is farther from the picked box), centred on the pane, out of the way of what is edited. */
let lastPick: any = null;   // { n, y (page fraction), t }: the staff or text box picked last in Edit › Systems
// The part of an element that is on screen: its box cut down by the window and every scrolling or clipping parent.
function visibleBox(el: Element) {
  const r = el.getBoundingClientRect(), b = { left: Math.max(r.left, 0), top: Math.max(r.top, 0), right: Math.min(r.right, innerWidth), bottom: Math.min(r.bottom, innerHeight) };
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
    // In Edit a system of continuous view lets tools and labels reach out above and below it (.strip in app.css).
    const out = e.classList.contains('strip') && mode !== 'practice' ? 90 : 0; if (!out && getComputedStyle(e).overflowY === 'visible') continue;
    const f = e.getBoundingClientRect(), q = { left: f.left, right: f.right, top: f.top - out, bottom: f.bottom + out }; b.left = Math.max(b.left, q.left); b.top = Math.max(b.top, q.top); b.right = Math.min(b.right, q.right); b.bottom = Math.min(b.bottom, q.bottom);
  }
  return b;
}
function toastPlace(t: any) {
  t.style.left = t.style.top = t.style.bottom = t.style.transform = '';
  if (!staffOn()) return;
  // The picked box; right after a pick closes it (stSel null) the one just let go.
  let cy = null; const sel = scoreEl.querySelector('.lyline.sel, .staff.sel');
  if (sel) { const r = sel.getBoundingClientRect(); cy = (r.top + r.bottom) / 2; }
  else if (lastPick && Date.now() - lastPick.t < 15000) { const r = pageAt(scoreEl, lastPick.n, [0.5, lastPick.y])?.getBoundingClientRect(); if (r) cy = r.top + lastPick.y * r.height; }
  if (cy == null) return;
  const pr = scoreEl.getBoundingClientRect(), { top, bottom: bot } = visibleBox(scoreEl);
  if (bot - top < 200 || cy < top || cy > bot) return;
  const up = cy > (top + bot) / 2;
  t.style.left = (pr.left + pr.width / 2) + 'px'; t.style.transform = 'translateX(-50%)';
  if (up) { t.style.top = (top + 8) + 'px'; t.style.bottom = 'auto'; } else { t.style.bottom = (innerHeight - bot + 8) + 'px'; t.style.top = 'auto'; }
}
function toast(msg: string, ms = 3200) { const t = $('#toast'); t.textContent = msg; toastPlace(t); t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
// Messages stay above the player bar whatever its height: skin, timing row, hint, orientation, or hidden (UI-3).
new ResizeObserver(() => { document.documentElement.style.setProperty('--dock-h', $('#dock').offsetHeight + 'px'); tabsRoom(); }).observe($('#dock'));

/* ---------- Storage: IndexedDB, with an in-memory fallback ---------- */
const idb = (() => {
  let dbp: any, mem: any = null;
  function open() {
    if (!dbp) dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('practicepro', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('pieces', { keyPath: 'id' }); d.createObjectStore('media', { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e: any) { rej(e); }
    }).catch(() => { mem = { pieces: new Map(), media: new Map() }; $('#storeNote').textContent = tx('This browser is blocking storage, so pieces will be lost when you close the page. Use Share to keep a copy.'); return null; });
    return dbp;
  }
  async function run(store: 'pieces' | 'media', mode: IDBTransactionMode, fn: any) {
    const d = await open();
    if (!d) return fn(null, mem[store]);
    return new Promise((res, rej) => { const t = d.transaction(store, mode); const r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  }
  return {
    get: (s: 'pieces' | 'media', k: string) => run(s, 'readonly', (st: any, m: any) => m ? m.get(k) : st.get(k)),
    put: (s: 'pieces' | 'media', v: any) => run(s, 'readwrite', (st: any, m: any) => m ? void m.set(v.id, v) : st.put(v)),
    // Changes a record in one step, so nothing saved meanwhile is lost. fn returns false when there is nothing to save.
    change: (s: 'pieces' | 'media', k: string, fn: (v: any) => boolean) => run(s, 'readwrite', (st: any, m: any) => { if (m) { fn(m.get(k)); return; } const q = st.get(k); q.onsuccess = () => { if (q.result && fn(q.result)) st.put(q.result); }; }),
    del: (s: 'pieces' | 'media', k: string) => run(s, 'readwrite', (st: any, m: any) => m ? void m.delete(k) : st.delete(k)),
    all: (s: 'pieces' | 'media') => run(s, 'readonly', (st: any, m: any[]) => m ? [...m.values()] : st.getAll()),
    keys: (s: 'pieces' | 'media') => run(s, 'readonly', (st: any, m: any[]) => m ? [...m.keys()] : st.getAllKeys()),
  };
})();

async function sha256(buf: BufferSource) {
  try { const d = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch { return 'x' + uid(); }
}
async function addMedia(fileOrBlob: File, name?: string, type?: string) {
  const buf = await fileOrBlob.arrayBuffer();
  const id = await sha256(buf);
  name = name || fileOrBlob.name || 'file'; type = type || fileOrBlob.type || guessType(name!);
  // Some phone file pickers give a file no extension and no or a wrong type; the first bytes tell what it is.
  const sn = sniffType(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)));
  if (sn && (sn === 'application/pdf' || !/^(audio|image)\//.test(type!) || type!.split('/')[0] !== sn.split('/')[0])) type = sn;
  const existing = await idb.get('media', id);
  if (!existing || existing.own) await idb.put('media', { id, name, type, size: buf.byteLength, added: Date.now(), blob: new Blob([buf], { type }) });
  askPersist();
  return { id, name, type, size: buf.byteLength };
}
// File type from the first bytes: PDF, common images, MP3/M4A/WAV/OGG/FLAC. null when unknown.
function sniffType(b: Uint8Array) {
  const at = (o: number, str: string) => [...str].every((c, i) => b[o + i] === c.charCodeAt(0));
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
async function sniffFile(f: any) { try { return sniffType(new Uint8Array(await f.slice(0, 16).arrayBuffer())); } catch { return null; } }
function guessType(n: string) { n = (n || '').toLowerCase(); return n.endsWith('.mp3') ? 'audio/mpeg' : n.endsWith('.m4a') ? 'audio/mp4' : n.endsWith('.wav') ? 'audio/wav' : n.endsWith('.pdf') ? 'application/pdf' : n.endsWith('.png') ? 'image/png' : /\.jpe?g$/.test(n) ? 'image/jpeg' : n.endsWith('.txt') ? 'text/plain' : 'application/octet-stream'; }
// Pieces deleted in this tab: a save still on its way must not write them back.
const dead = new WeakSet();
let persistAsked = false;
function askPersist() { if (persistAsked) return; persistAsked = true; try { navigator.storage?.persist?.().catch(() => {}); } catch {} }
// "Updated" means the content changed (what map.json carries, minus a singer's own choices such as verses),
// not that the piece was opened, zoomed or scrolled: those only set `used`, which sorts the library.
const contentFp = (p: Piece) => { try { const j = PPF.mapJSON(p); return PPF.fp(j) + PPF.versePick(j); } catch { return Math.random(); } };
// Runs a change the app makes by itself (older data brought up to date, a repeat's times filled in). A song that was
// still the version it came as stays so: practising never marks it as changed (Dan 2026-12-24).
function autoTidy<T>(fn: () => T): T {
  const p = piece, was = p?.sync?.fp && PPF.edited(p, mapJSON(p)) === false, r = fn();
  if (was) noteTidy(p);
  return r;
}
function noteTidy(p: Piece) { const j = mapJSON(p); if (PPF.edited(p, j)) p.tidy = { of: p.sync!.fp!, fp: PPF.fp(j) }; }
// copyTimes for savePiece. It makes new lists and leaves the old ones alone, so the song from before is only looked at when it did something.
function tidyCopies() {
  const p = piece, a = p.anchors, b = p.alt?.anchors; if (!copyTimes() || !p.sync?.fp) return;
  const a2 = p.anchors, b2 = p.alt?.anchors;
  p.anchors = a; if (p.alt) p.alt.anchors = b; const was = PPF.edited(p, mapJSON(p)) === false;
  p.anchors = a2; if (p.alt) p.alt.anchors = b2; if (was) noteTidy(p);
}
const savePiece = (() => { let t: number | undefined; return (now?: any) => { if (!piece || dead.has(piece)) return; try { tidyCopies(); } catch (e: any) { console.warn(e); } piece.used = Date.now(); if (window.tpDirty) tpDirty(); clearTimeout(t); const p = piece; const go = () => dead.has(p) ? Promise.resolve() : idb.get('pieces', p.id).then(cur => { if (dead.has(p)) return; if (cur?.pub) p.pub = cur.pub; if (cur?.src && !p.src) p.src = cur.src; if (cur?.sync) p.sync = cur.sync; const sp = storedPiece(p); if (!cur || (contentFp(sp) !== contentFp(cur) && PPF.edited(sp) !== false)) p.updated = sp.updated = Date.now(); return idb.put('pieces', sp); }).catch(e => toast(tx('Could not save: {message}', { message: e.message }))); if (now) return go(); t = setTimeout(go, 250); }; })();

/* ---------- Saving files: Claude download prompt, Web Share, or a plain download ---------- */
let dlCap: Promise<null> | undefined;
function downloadsCap() { if (dlCap === undefined) { try { dlCap = window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null); } catch { dlCap = Promise.resolve(null); } } return dlCap; }
async function saveFile(filename: string, blob: BlobPart | MediaSource) {
  const dl = await downloadsCap();
  if (dl) {
    try { await (dl as any).save({ filename, data: blob }); toast(tx('Saved {filename}', { filename })); return true; }
    catch (e: any) {
      if (e?.code === 'declined') return false;
      if (e?.code === 'rejected_extension') { toast(tx('This preview can only save audio inside the whole-piece .zip.')); return false; }
      if (e?.code === 'rate_limited') { toast(tx('A save prompt is already open.')); return false; }
    }
  }
  const file = new File([blob as Blob], filename, { type: (blob as Blob).type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e: any) { if (e?.name === 'AbortError') return false; }
  }
  return downloadFile(filename, blob as Blob);
}
// keep: how long the browser may take to read it, in ms.
function downloadFile(filename: string, blob: Blob, keep = 30000) {
  try { const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), keep); return true; }
  catch { toast(tx('Saving files is not available here.')); return false; }
}

