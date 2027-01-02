/* ---------- Songs from MobileSheets (.msf) ----------
   One binary file, not a zip: sections that begin with FF FF and two more bytes, numbers big-endian, text = 2 bytes of length and
   UTF-8. The PDF and the recordings are inside, unchanged. There is no public description: this was worked out from files, so the
   reader takes only what it can check (text that is text, a file that ends at its closing mark) and looks for the next mark when
   something is unknown. Nothing is thrown away in silence: what can't come along is counted for the report (MsfReport.svelte). */
interface MsfFile { at: number; size: number; path: string; name: string; pages?: string; ms?: number }
interface MsfButton { label: string; page: number; action: number; s: number; x: number; y: number; track: string }
interface MsfSong { title: string; audio: MsfFile[]; scores: MsfFile[]; buttons: MsfButton[]; marks: Record<number, number>; crops: number; missing: string[] }
/** What became of one song. got / left: lines for the report. */
interface MsfResult { title: string; file: string; id?: string; state: 'new' | 'here' | 'failed'; error?: string; got: string[]; left: string[] }

const MSF_MAGIC = 0xff0f9834, MSF_PLAY = 13, MSF_WIN = 1 << 20;
const isMsf = async (f: Blob) => f.size > 8 && new DataView(await f.slice(0, 4).arrayBuffer()).getUint32(0) === MSF_MAGIC;
const baseName = (p: string) => p.split(/[\\/]/).pop()!;

// A piece of the file at a time: a file can hold a whole library and be bigger than the memory of a phone.
class MsfBytes {
  from = 0; v = new DataView(new ArrayBuffer(0));
  constructor(public f: Blob) {}
  async need(p: number, n: number) {
    if (p >= this.from && p + n <= this.from + this.v.byteLength) return;
    this.from = p; this.v = new DataView(await this.f.slice(p, p + Math.max(n, MSF_WIN)).arrayBuffer());
  }
  has(p: number, n: number) { return p >= this.from && p + n <= this.from + this.v.byteLength; }
  i32(p: number) { return this.has(p, 4) ? this.v.getInt32(p - this.from) : NaN; }
  u32(p: number) { return this.has(p, 4) ? this.v.getUint32(p - this.from) : NaN; }
  f32(p: number) { return this.has(p, 4) ? this.v.getFloat32(p - this.from) : NaN; }
  u8(p: number) { return this.has(p, 1) ? this.v.getUint8(p - this.from) : NaN; }
  bytes(p: number, n: number) { return new Uint8Array(this.v.buffer, p - this.from, n); }
  /** Text at p and where it ends; null when it isn't text. */
  str(p: number, max = 2000): { s: string; end: number } | null {
    if (!this.has(p, 2)) return null;
    const n = this.v.getUint16(p - this.from); if (n > max || !this.has(p + 2, n)) return null;
    try { const s = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes(p + 2, n)); return /[\u0000-\u0008\u000e-\u001f]/.test(s) ? null : { s, end: p + 2 + n }; } catch { return null; }
  }
}
// The next file inside, looked for from p: its size (8 bytes), its path, its bytes, then the closing mark of its section.
async function msfFile(b: MsfBytes, p: number, close: number): Promise<{ file: MsfFile; closed: boolean } | null> {
  await b.need(p, 8192); const size = b.f.size; let loose: MsfFile | null = null;
  for (let q = p; q < p + 4096 && b.has(q, 12); q++) {
    const hi = b.u32(q), lo = b.u32(q + 4); if (hi > 0xff || (!hi && !lo)) continue;
    const n = hi * 2 ** 32 + lo, path = b.str(q + 8); if (!path || !/[\w)\]]\.\w{2,8}$/.test(path.s) || path.end + n > size) continue;
    const file = { at: path.end, size: n, path: path.s, name: baseName(path.s) }, e = path.end + n;
    const end = e + 4 <= size ? new DataView(await b.f.slice(e, e + 4).arrayBuffer()).getUint32(0) : 0;
    if (end === close) return { file, closed: true };
    if (!loose && sniffType(new Uint8Array(await b.f.slice(path.end, path.end + 16).arrayBuffer()))) loose = file;
  }
  return loose && { file: loose, closed: false };
}
async function readMsf(f: Blob): Promise<MsfSong[]> {
  if (!await isMsf(f)) throw new Error(tx('this file is not a MobileSheets song'));
  const b = new MsfBytes(f), songs: MsfSong[] = []; let song: MsfSong | null = null, p = 4;
  while (p + 4 <= f.size) {
    await b.need(p, Math.min(8192, f.size - p));
    const to = b.from + b.v.byteLength - 3; let q = p;
    while (q < to && !(b.v.getUint16(q - b.from) === 0xffff && /^(120|124|126|140|158|501)$/.test(b.v.getUint16(q - b.from + 2).toString(16)))) q++;
    if (q >= to) { p = q; continue; }
    await b.need(q, Math.min(8192, f.size - q));
    const tag = b.u32(q) & 0xffff, a = q + 4; p = q + 2;
    if (tag === 0x120) {
      const t = b.str(a, 1000); if (!t || !t.s.trim()) continue;
      songs.push(song = { title: t.s.trim().slice(0, 300), audio: [], scores: [], buttons: [], marks: {}, crops: 0, missing: [] }); p = t.end;
    } else if (!song) continue;
    else if (tag === 0x124) { if (b.i32(a) > 0 || b.i32(a + 4) > 0) song.crops++; p = a + 16; }
    else if (tag === 0x126) { const k = b.u8(a + 4); if (b.f32(a + 18) > 0 && b.f32(a + 22) > 0) { song.marks[k] = (song.marks[k] || 0) + 1; p = a + 26; } }
    else if (tag === 0x158) {
      const l = b.str(a), e = l?.end ?? 0, sx = b.f32(e + 24), sy = b.f32(e + 28);
      if (!l || !(sx > 0) || !(sy > 0)) continue;
      song.buttons.push({ label: l.s, page: b.i32(e), action: b.i32(e + 4), s: b.i32(e + 8), x: b.f32(e + 16) / sx, y: b.f32(e + 20) / sy, track: b.str(e + 40)?.s || '' }); p = e + 40;
    } else {   // a recording (140) or a file of the score (501)
      const audio = tag === 0x140, name = audio ? b.str(a + 4)?.s : undefined, tEnd = audio ? b.str(a + 4)?.end : 0, pages = audio ? undefined : b.str(a + 8, 400)?.s;
      const ms = tEnd ? b.i32(tEnd + 4) : 0; let at = a, n = 0;
      for (;;) {
        const r = await msfFile(b, at, audio ? 0xffff0144 : 0xffff0529); if (!r) break;
        const x = r.file; if (!n) { if (audio && name?.trim()) x.name = name.trim() + (x.path.match(/\.\w{2,5}$/)?.[0] || ''); x.pages = pages; if (ms > 500 && ms < 36e6) x.ms = ms; }
        (audio ? song.audio : song.scores).push(x); n++; at = p = x.at + x.size; if (r.closed) break;
      }
      if (!n) song.missing.push(name || (!audio && b.str(b.str(a + 8, 400)?.end ?? -1)?.s) || (audio ? tx('a recording') : tx('a score file')));
    }
  }
  return songs;
}
// "1-3,5" → [1, 2, 3, 5]: the pages of the file that the song shows, in its order.
function msfPages(s: string | undefined, max: number) {
  const out: number[] = [];
  for (const x of (s || '').split(',')) { const m = x.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) continue; const a = +m[1], z = Math.min(+(m[2] || a), max); for (let k = a; k <= z && out.length < 5000; k++) if (k >= 1) out.push(k); }
  return out.length ? out : Array.from({ length: max }, (_, i) => i + 1);
}
const msfMark = (k: number, n: number) => k === 0 ? txn('{n} text notes', n) : k === 1 ? txn('{n} pen drawings', n) : k === 2 ? txn('{n} boxes', n) : k === 3 ? txn('{n} stamps', n) : k === 6 ? txn('{n} lines drawn', n) : txn('{n} other marks', n);

async function saveMsfSong(f: File, s: MsfSong): Promise<MsfResult> {
  const res: MsfResult = { title: s.title, file: f.name, state: 'new', got: [], left: [] }, mine: string[] = [];
  const p: Piece = { vp: 1, id: '', title: s.title, part: '', created: Date.now(), updated: Date.now(), tracks: [], score: null, anchors: [], mapTrack: null };
  const take = async (x: MsfFile) => {
    const blob = f.slice(x.at, x.at + x.size), id = await sha256(await blob.arrayBuffer()), had = await idb.get('media', id);
    const m = await addMedia(blob as File, x.name, guessType(x.path)); if (!had) mine.push(m.id);
    return m;
  };
  try {
    // The score: one PDF, or all pictures; a text becomes the song's text.
    const kinds = new Map<MsfFile, string>(), head = async (x: MsfFile) => sniffType(new Uint8Array(await f.slice(x.at, x.at + 16).arrayBuffer())) || guessType(x.path);
    for (const x of s.scores) kinds.set(x, await head(x));
    const pdf = s.scores.find(x => kinds.get(x) === 'application/pdf'), pics = pdf ? [] : s.scores.filter(x => kinds.get(x)!.startsWith('image/')), text = s.scores.find(x => /\.txt$/i.test(x.path));
    let sc: Score | null = null, sizes: (n: number) => Promise<number[] | null> = async () => null;
    if (pdf) {
      const m = await take(pdf); sc = { kind: 'pdf', id: m.id, name: m.name, type: m.type };
      let n = 0;
      try {
        const doc = await openPdf((await idb.get('media', m.id)).blob), from = msfPages(pdf.pages, n = doc.numPages);
        // Buttons count the pages the song shows; points count the pages of the PDF.
        for (const b of s.buttons) b.page = b.page in from ? from[b.page] - 1 : -1;
        const all = new Map<number, number[]>(); for (const k of new Set(s.buttons.map(b => b.page))) if (k >= 0) { const v = (await doc.getPage(k + 1)).getViewport({ scale: 1 }); all.set(k, [v.width, v.height]); }
        sizes = async k => all.get(k) || null; doc.destroy();
        if (from.length !== n || from.some((k, i) => k !== i + 1)) res.left.push(tx('Only pages {pages} were shown. PracticePro shows the whole PDF.', { pages: pdf.pages! }));
      } catch { res.left.push(tx('The PDF is included, but it could not be opened to check it.')); }
      res.got.unshift(n ? txn('PDF with {n} pages', n) : 'PDF');
    } else if (pics.length) {
      const items: FileRef[] = []; for (const x of pics) { const m = await take(x); items.push({ id: m.id, name: m.name, type: m.type }); }
      sc = { kind: 'images', items };
      sizes = async k => { const m = items[k] && await idb.get('media', items[k].id); if (!m) return null; try { const i = await createImageBitmap(m.blob), v = [i.width, i.height]; i.close(); return v; } catch { return null; } };
      res.got.push(txn('{n} pictures of the score', pics.length));
    }
    p.score = sc;
    if (text) {
      const r = parseLyricLines(foldDashes((await f.slice(text.at, text.at + Math.min(text.size, 1e6)).text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n')));
      if (r.text.trim()) { const t: Score = { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links, name: text.name }; if (sc) { p.alt = { score: t, anchors: r.anchors }; p.split = true; } else { p.score = t; p.anchors = r.anchors; } res.got.push(tx('Text')); }
    }
    for (const x of s.scores) if (x !== pdf && x !== text && !pics.includes(x)) res.left.push(tx('{name}: a song here has one score file', { name: x.name }));

    // The recordings, named without the song's title: "My Song - Bass" → "Bass". "no Bass" is not a track for basses.
    const ids = new Map<MsfFile, string>();
    for (const x of s.audio) {
      const m = await take(x); ids.set(x, m.id); if (p.tracks.some(t => t.id === m.id)) continue;
      const t: Track = { id: m.id, name: m.name, type: m.type }, full = stripExt(m.name), cut = full.toLowerCase().startsWith(s.title.toLowerCase()) ? full.slice(s.title.length).replace(/^[\s_.\-–—:]+/, '') : '';
      const own = cut || full, minus = /(^|[^a-z])(no|without|w\/o|minus|ohne|без)[^a-z]/i.test(own), pc = minus ? [] : nameParts(own);
      if (cut) t.label = cut.slice(0, 60);
      if (minus) t.parts = []; else if (pc.length) { const first = !p.tracks.some(y => partsName(trackParts(y)) === partsName(pc)); t.parts = storeParts(pc); if (first && pc[0] !== 'P' && partsName(pc).toLowerCase() === own.toLowerCase()) t.label = partsName(pc); }
      const d = x.ms || await audioDur((await idb.get('media', m.id)).blob) as number; if (d) t.durationMs = d;
      p.tracks.push(t);
    }
    if (p.tracks.length) res.got.push(txn('{n} tracks', p.tracks.length) + ': ' + p.tracks.map(trackLabel).join(', '));

    // Smart buttons that play a recording from a time: a point there, with that time in the timing of that recording.
    const pts: Point[] = [], hits: { tr: Track; a: Anchor }[] = []; let other = 0, lost = 0, names = 0;
    for (const b of s.buttons) {
      if (b.action !== MSF_PLAY) { other++; continue; }
      const x = s.audio.find(y => b.track && (y.path === b.track || y.path.endsWith('/' + b.track))) || s.audio.find(y => b.track && baseName(y.path) === baseName(b.track)), tr = p.tracks.find(t => x && t.id === ids.get(x));
      const z = sc && b.page >= 0 ? await sizes(b.page) : null;
      if (!tr || !z || b.s < 0 || (tr.durationMs && b.s * 1000 > tr.durationMs)) { lost++; continue; }
      const pt = [b.x / z[0], b.y / z[1]].map(v => Math.round(Math.min(1, Math.max(0, v)) * 1e5) / 1e5), t = b.s * 1000;
      // Buttons for several recordings at the same place and time are one point.
      let q = pts.find(o => o.page === b.page && Math.hypot(o.pt[0] - pt[0], o.pt[1] - pt[1]) < 0.04 && hits.some(h => h.a.pid === o.id && h.a.t === t));
      if (!q) pts.push(q = { id: 'q' + uid(), page: b.page, pt });
      hits.push({ tr, a: { t, page: q.page, pt: q.pt, pid: q.id } }); if (b.label.trim()) names++;
    }
    if (sc && pts.length) {
      const when = new Map<string, number>(); for (const h of hits) when.set(h.a.pid!, Math.min(h.a.t, when.get(h.a.pid!) ?? Infinity));
      sc.points = pts.sort((a, b) => when.get(a.id)! - when.get(b.id)! || a.page - b.page);
      const list = [...when.values()].sort((a, b) => a - b), few = list.slice(0, 8).map(t => fmt(t)).join(', ') + (list.length > 8 ? ' …' : '');
      res.got.push(txn('{n} smart buttons, now timed points', hits.length) + ': ' + few);
    }
    // Recordings of the same length (within 1.5 s) share their times; any other has its own, as when tracks are added by hand.
    const num = (t: Track) => hits.filter(h => h.tr === t).length, lead = p.tracks.reduce<Track | null>((a, t) => !a || num(t) > num(a) ? t : a, null);
    const groups: Track[][] = lead ? [[lead]] : [];
    for (const t of p.tracks) if (t !== lead) { const g = groups.find(x => x[0].durationMs && t.durationMs && Math.abs(x[0].durationMs - t.durationMs) <= 1500); if (g) g.push(t); else groups.push([t]); }
    groups.forEach((g, i) => {
      const seen = new Set<string>(), l = hits.filter(h => g.includes(h.tr)).map(h => h.a).filter(a => !seen.has(a.pid!) && seen.add(a.pid!)).sort((a, b) => a.t - b.t);
      if (!i) { if (sc) p.anchors = l; } else { g[0].times = l.length ? { sheet: l } : {}; for (const t of g.slice(1)) t.timingOf = g[0].id; }
    });
    p.mapTrack = lead?.id || null;

    // What stays behind.
    const marks = Object.entries(s.marks).map(([k, n]) => msfMark(+k, n)); if (marks.length) res.left.unshift(tx('Drawn on the score') + ': ' + marks.join(', '));
    if (other) res.left.push(txn('{n} smart buttons that do something other than play a track', other));
    if (lost) res.left.push(txn('{n} smart buttons whose track or page was not found', lost));
    if (names) res.left.push(txn('The names of {n} smart buttons', names));
    if (s.crops) res.left.push(txn('The crop of {n} pages', s.crops));
    for (const m of s.missing) res.left.push(tx('{name}: could not be read', { name: m }));
    if (!p.score && !p.tracks.length) throw new Error(tx('no score and no recording found in it'));

    // The same song again is found by what is in it. The copy here may have been edited since, so it stays.
    p.id = 'ms' + (await sha256(new TextEncoder().encode(JSON.stringify([p.title, p.tracks.map(t => t.id), sc?.id || sc?.items?.map(i => i.id) || p.score?.text || '', hits.map(h => [h.a.t, h.a.page, h.a.pt])])))).slice(0, 24);
    if (await idb.get('pieces', p.id)) { res.state = 'here'; res.id = p.id; return res; }
    await idb.put('pieces', p); res.id = p.id;
  } catch (e: any) {
    await gcMedia(mine).catch(() => {}); res.state = 'failed'; res.got = []; res.left = [];
    res.error = e?.name === 'QuotaExceededError' ? tx('there is no space left on this device') : e?.message || String(e);
  }
  return res;
}
let msfBusy = false;
async function importMsf(fs: File[]) {
  if (msfBusy) return toast(tx('An import is still running.'));
  msfBusy = true; const out: MsfResult[] = [];
  try {
    for (const [i, f] of fs.entries()) {
      try {
        toast(tx('Reading {name}…', { name: f.name }), 6e5);
        if (/\.msb$/i.test(f.name) && !await isMsf(f)) throw new Error(tx('this is a backup of MobileSheets. Share the songs there as .msf instead'));
        const songs = await readMsf(f); if (!songs.length) throw new Error(tx('no song found in it'));
        for (const [k, s] of songs.entries()) {
          toast(tx('Importing “{title}” ({a} of {b})…', { title: s.title, a: (fs.length > 1 ? i : k) + 1, b: fs.length > 1 ? fs.length : songs.length }), 6e5);
          out.push(await saveMsfSong(f, s));
        }
      } catch (e: any) { out.push({ title: f.name, file: f.name, state: 'failed', error: e?.message || String(e), got: [], left: [] }); }
    }
  } finally { msfBusy = false; $('#toast').classList.remove('show'); }
  if (!piece) await renderLibrary();
  showSheet(tx('Import from MobileSheets'), UI.MsfReport, { list: out });
}
// "Open shared file": PracticePro songs one by one, as each may ask something; MobileSheets songs together, with one report.
async function openFiles(fs: File[]) {
  const ms: File[] = [], own: File[] = [], backups: File[] = [];
  for (const f of fs) ((await isMsf(f)) || /\.ms[fb]$/i.test(f.name) ? ms : await isBackup(f) ? backups : own).push(f);
  for (const f of own) await importFile(f, false);
  if (ms.length) await importMsf(ms);
  if (backups.length) restoreSheet(backups);
}
