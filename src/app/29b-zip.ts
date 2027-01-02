/* ---------- Big zip files, without reading them into memory ---------- */
// Writing: the zip is put together as a Blob that only points to the stored files (a browser keeps those on disk), so a
// backup of several GB takes next to no memory. The files go in as they are: PDFs and recordings don't get smaller.
// Reading: only the list at the end of the file, then one file at a time. Above 4 GB or 65,535 files both use zip64.
interface ZipEntry { name: string; method: number; crc: number; csize: number; size: number; at: number }
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crcAdd(c: number, b: Uint8Array) { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c; }
const crcOf = (b: Uint8Array) => (crcAdd(-1, b) ^ -1) >>> 0;
const PIECE_OF_FILE = 4 << 20, ZMAX = 0xffffffff;
// Little-endian numbers, given as [value, bytes].
function zipNums(...l: [number, number][]) {
  const b = new Uint8Array(l.reduce((s, x) => s + x[1], 0)), v = new DataView(b.buffer); let o = 0;
  for (const [n, w] of l) { if (w === 2) v.setUint16(o, n, true); else if (w === 4) v.setUint32(o, n, true); else v.setBigUint64(o, BigInt(n), true); o += w; }
  return b;
}
class ZipWriter {
  parts: BlobPart[] = []; entries: ZipEntry[] = []; at = 0;
  // limit: where zip64 begins; the tests make it small.
  constructor(readonly date = new Date(), readonly limit = ZMAX) {}
  private get when(): [number, number][] { const d = this.date; return [[(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), 2], [((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), 2]]; }
  private head(e: ZipEntry, name: Uint8Array): [number, number][] { return [[0x800, 2], [e.method, 2], ...this.when, [e.crc, 4], [e.csize, 4], [e.size, 4], [name.length, 2]]; }
  private put(e: ZipEntry, data: BlobPart) {
    const name = new TextEncoder().encode(e.name);
    const h = [zipNums([0x04034b50, 4], [20, 2], ...this.head(e, name), [0, 2]), name];
    this.parts.push(...h as BlobPart[], data); this.entries.push(e); this.at += h[0].length + name.length + e.csize;
  }
  text(name: string, s: string) {
    const raw = new TextEncoder().encode(s), b: Uint8Array = fflate.deflateSync(raw);
    this.put({ name, method: 8, crc: crcOf(raw), csize: b.length, size: raw.length, at: this.at }, b as BlobPart);
  }
  // Reads the file once, for its checksum. read: called with the number of bytes read; may throw to stop.
  async file(name: string, blob: Blob, read: (n: number) => void) {
    if (blob.size >= ZMAX) throw new Error(tx('this file is too big'));
    let c = -1;
    for (let o = 0; o < blob.size; o += PIECE_OF_FILE) { const b = new Uint8Array(await blob.slice(o, o + PIECE_OF_FILE).arrayBuffer()); c = crcAdd(c, b); read(b.length); }
    this.put({ name, method: 0, crc: (c ^ -1) >>> 0, csize: blob.size, size: blob.size, at: this.at }, blob);
  }
  done() {
    const start = this.at, out = [...this.parts]; let size = 0, big = false;
    for (const e of this.entries) {
      const name = new TextEncoder().encode(e.name), far = e.at >= this.limit, x = far ? zipNums([1, 2], [8, 2], [e.at, 8]) : new Uint8Array(0);
      const h = zipNums([0x02014b50, 4], [far ? 45 : 20, 2], [far ? 45 : 20, 2], ...this.head(e, name), [x.length, 2], [0, 2], [0, 2], [0, 2], [0, 4], [far ? ZMAX : e.at, 4]);
      out.push(h as BlobPart, name as BlobPart, x as BlobPart); size += h.length + name.length + x.length; big ||= far;
    }
    const n = this.entries.length; big ||= start >= this.limit || n >= 65535;
    if (big) out.push(zipNums([0x06064b50, 4], [44, 8], [45, 2], [45, 2], [0, 4], [0, 4], [n, 8], [n, 8], [size, 8], [start, 8], [0x07064b50, 4], [0, 4], [start + size, 8], [1, 4]) as BlobPart);
    out.push(zipNums([0x06054b50, 4], [0, 2], [0, 2], [big ? 65535 : n, 2], [big ? 65535 : n, 2], [big ? ZMAX : size, 4], [big ? ZMAX : start, 4], [0, 2]) as BlobPart);
    return new Blob(out, { type: 'application/zip' });
  }
}
// The list of what is in a zip, by name. null: not a zip, or cut off.
async function zipList(f: Blob): Promise<Map<string, ZipEntry> | null> {
  const view = async (a: number, n: number) => new DataView(await f.slice(a, a + n).arrayBuffer()), big = (v: DataView, o: number) => Number(v.getBigUint64(o, true));
  const from = Math.max(0, f.size - 65557), t = await view(from, 65557); let i = t.byteLength - 22;
  while (i >= 0 && t.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) return null;
  let n = t.getUint16(i + 10, true), size = t.getUint32(i + 12, true), start = t.getUint32(i + 16, true);
  if ((n === 65535 || start === ZMAX || size === ZMAX) && from + i >= 20) {
    const l = await view(from + i - 20, 20);
    if (l.getUint32(0, true) === 0x07064b50) { const e = await view(big(l, 8), 56); if (e.byteLength < 56 || e.getUint32(0, true) !== 0x06064b50) return null; n = big(e, 32); size = big(e, 40); start = big(e, 48); }
  }
  if (start + size > f.size || size > 5e8) return null;
  const d = await view(start, size), out = new Map<string, ZipEntry>(), dec = new TextDecoder();
  for (let k = 0, o = 0; k < n; k++) {
    if (o + 46 > d.byteLength || d.getUint32(o, true) !== 0x02014b50) return null;
    const ln = d.getUint16(o + 28, true), lx = d.getUint16(o + 30, true), lc = d.getUint16(o + 32, true), name = dec.decode(new Uint8Array(d.buffer, o + 46, ln));
    const e: ZipEntry = { name, method: d.getUint16(o + 10, true), crc: d.getUint32(o + 16, true), csize: d.getUint32(o + 20, true), size: d.getUint32(o + 24, true), at: d.getUint32(o + 42, true) };
    for (let x = o + 46 + ln, end = x + lx; x + 4 <= end;) {
      const w = d.getUint16(x + 2, true);
      if (d.getUint16(x, true) === 1) { let y = x + 4; if (e.size === ZMAX) { e.size = big(d, y); y += 8; } if (e.csize === ZMAX) { e.csize = big(d, y); y += 8; } if (e.at === ZMAX) e.at = big(d, y); }
      x += 4 + w;
    }
    out.set(name, e); o += 46 + ln + lx + lc;
  }
  return out;
}
// One file out of a zip. Throws when it is damaged. max: the largest size to unpack.
async function zipRead(f: Blob, e: ZipEntry, max = 2e9): Promise<Uint8Array> {
  const bad = () => new Error(tx('{name}: could not be read', { name: e.name }));
  if (e.size > max || e.csize > max || (e.method !== 0 && e.method !== 8)) throw bad();
  const h = new DataView(await f.slice(e.at, e.at + 30).arrayBuffer()); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw bad();
  const a = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = new Uint8Array(await f.slice(a, a + e.csize).arrayBuffer());
  let b = raw; if (e.method === 8) try { b = fflate.inflateSync(raw, { out: new Uint8Array(e.size) }); } catch { throw bad(); }
  if (b.length !== e.size || crcOf(b) !== e.crc) throw bad();
  return b;
}
