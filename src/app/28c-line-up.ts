/* ---------- Line up: two tracks by their waveforms (LineUp.svelte) ----------
   Dan 2027-01-01: move one track until it matches another. The shift is stored as silence or a trim at the start of the track's
   play order, so the files stay as they are. All sounds here are one channel of floats at the same rate, laid out like the
   track plays. */
const LU_RATE = 22050, LU_HOP = 220, LU_WIN = 1024, LU_BANDS = 10;
const luWait = () => new Promise(r => setTimeout(r));
// In-place FFT of n = 2^k complex numbers.
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  const c = new Float64Array(n / 2), s = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { const a = -2 * Math.PI * i / n; c[i] = Math.cos(a); s[i] = Math.sin(a); }
  for (let len = 2; len <= n; len *= 2) {
    const h = len / 2, st = n / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
      const a = i + k, b = a + h, w = k * st, x = re[b] * c[w] - im[b] * s[w], y = re[b] * s[w] + im[b] * c[w];
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
// What can be compared between two recordings: in each of a few ranges of pitch, how much louder it gets, about every 10 ms.
// Entries and new notes stand out; held notes, and how loud a recording is, don't count.
async function onsets(x: Float32Array, rate: number): Promise<Float32Array[]> {
  const n = Math.max(0, Math.floor((x.length - LU_WIN) / LU_HOP) + 1), out = Array.from({ length: LU_BANDS }, () => new Float32Array(n));
  const win = new Float64Array(LU_WIN).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / LU_WIN)), re = new Float64Array(LU_WIN), im = new Float64Array(LU_WIN);
  const edge = Array.from({ length: LU_BANDS + 1 }, (_, i) => Math.max(i + 2, Math.round(100 * 60 ** (i / LU_BANDS) * LU_WIN / rate)));
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const gain = 1 / (peak || 1);
  for (let f = 0; f < n; f += 2) {   // two frames in one transform
    if (f % 600 === 0) await luWait();
    const o = f * LU_HOP;
    for (let i = 0; i < LU_WIN; i++) { const w = win[i] * gain; re[i] = x[o + i] * w; im[i] = (x[o + LU_HOP + i] || 0) * w; }
    fft(re, im);
    for (let b = 0; b < LU_BANDS; b++) {
      let p = 0, q = 0;
      for (let k = edge[b]; k < edge[b + 1]; k++) { const j = LU_WIN - k, ar = re[k] + re[j], ai = im[k] - im[j], br = im[k] + im[j], bi = re[j] - re[k]; p += ar * ar + ai * ai; q += br * br + bi * bi; }
      out[b][f] = Math.log(0.01 + p); if (f + 1 < n) out[b][f + 1] = Math.log(0.01 + q);
    }
  }
  for (const a of out) {   // the rise against two frames before, evened out over the song
    for (let i = n - 1; i >= 0; i--) a[i] = i < 2 ? 0 : Math.max(0, a[i] - a[i - 2]);
    let m = 0, v = 0; for (const y of a) m += y; m /= n || 1; for (const y of a) v += (y - m) ** 2; v = Math.sqrt(v / (n || 1)) || 1;
    for (let i = 0; i < n; i++) a[i] = Math.min(6, (a[i] - m) / v);
  }
  return out;
}
// How well a fits into b at every shift from lo to hi (frames). at: the best shift, sure: how far it stands out.
function bestShift(a: Float32Array[], b: Float32Array[], lo: number, hi: number) {
  const na = a[0].length, nb = b[0].length; let n = 2; while (n < na + nb) n *= 2;
  const sr = new Float64Array(n), si = new Float64Array(n), re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < a.length; k++) {   // a and b in one transform; the sum over all ranges of conj(A)·B
    re.fill(0); im.fill(0); re.set(a[k]); im.set(b[k]); fft(re, im);
    for (let i = 0; i < n; i++) {
      const j = (n - i) % n, ar = (re[i] + re[j]) / 2, ai = (im[i] - im[j]) / 2, br = (im[i] + im[j]) / 2, bi = (re[j] - re[i]) / 2;
      sr[i] += ar * br + ai * bi; si[i] -= ar * bi - ai * br;   // conjugated, so that the same transform goes back
    }
  }
  fft(sr, si);
  const val = (l: number) => sr[(l + n) % n]; lo = Math.max(lo, 1 - na); hi = Math.min(hi, nb - 1);
  let at = lo, m = 0, v = 0; const len = Math.max(1, hi - lo + 1);
  for (let l = lo; l <= hi; l++) { if (val(l) > val(at)) at = l; m += val(l); } m /= len;
  for (let l = lo; l <= hi; l++) v += (val(l) - m) ** 2;
  const y0 = val(at - 1), y1 = val(at), y2 = val(at + 1), c = y0 - 2 * y1 + y2;
  return { at: at + (c < 0 ? Math.max(-0.5, Math.min(0.5, (y0 - y2) / 2 / c)) : 0), sure: (y1 - m) / (Math.sqrt(v / len) || 1) };
}
const middle = (l: number[]) => { const s = [...l].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
// A stretch of a, from frame x on, as if it were played r times as long.
const stretched = (a: Float32Array[], x: number, n: number, r: number) => a.map(k => r === 1 ? k.subarray(x, x + n) : Float32Array.from({ length: Math.floor(n * r) }, (_, i) => { const p = x + i / r, j = Math.floor(p), f = p - j; return (k[j] || 0) * (1 - f) + (k[j + 1] || 0) * f; }));
/** How many ms later track a has to play to match b. sure: a clear match; drift: how many ms later than b it is at the end, when
    both begin together (another tempo), or null when that can't be told. */
async function matchTracks(a: Float32Array, b: Float32Array, rate: number): Promise<{ ms: number; sure: boolean; drift: number | null }> {
  const A = await onsets(a, rate), B = await onsets(b, rate), ms = LU_HOP / rate * 1000, na = A[0].length, nb = B[0].length, sec = (s: number) => Math.round(s * 1000 / ms);
  if (na < 50 || nb < 50) return { ms: 0, sure: false, drift: null };
  await luWait();
  const all = bestShift(A, B, -na, nb); await luWait();
  // The same for short pieces along the way: they tell whether one shift fits from start to end. Frame x of a belongs to r·x + c of b.
  async function along(r: number, c: number) {
    const W = sec(7), R = sec(6), from = Math.max(0, Math.round(-c / r)), to = Math.min(na, Math.round((nb - c) / r)), hits: { x: number; at: number }[] = [], slopes: number[] = [];
    const count = Math.min(16, Math.floor((to - from) / W * 2));
    for (let i = 0; i < count; i++) {
      const x = Math.round(from + (to - from - W) * (count > 1 ? i / (count - 1) : 0)), y = Math.max(0, Math.round(r * x + c) - R);
      const m = bestShift(stretched(A, x, W, r), B.map(k => k.subarray(y, y + Math.round(W * r) + 2 * R)), 0, 2 * R);
      if (m.sure > 6) hits.push({ x: x + W / 2, at: m.at + y + W * r / 2 - x - W / 2 }); if (i % 3 === 2) await luWait();
    }
    for (const p of hits) for (const q of hits) if (q.x - p.x > W) slopes.push((q.at - p.at) / (q.x - p.x));
    if (hits.length < 3 || !slopes.length) return null;
    const k = middle(slopes), base = middle(hits.map(h => h.at - k * h.x)), fits = hits.filter(h => Math.abs(h.at - k * h.x - base) < 8).length, drift = -k * (to - from) * ms;
    if (fits < Math.max(3, hits.length * 0.6)) return null;
    return Math.abs(drift) > 80 ? { ms: (base + k * from) * ms, sure: true, drift } : { ms: middle(hits.map(h => h.at)) * ms, sure: true, drift: 0 };
  }
  const same = await along(1, all.at); if (same) return same;
  // Another tempo: up to 6 % slower or faster, tried with half a minute from the middle.
  const n = Math.min(na, sec(30)), x = (na - n) >> 1, y = Math.max(0, x - sec(30)), part = B.map(k => k.subarray(y, x + n + sec(30)));
  let best = { r: 1, c: 0, sure: 0 };
  for (let i = -30; i <= 30; i++) {
    const r = 1 + i / 500, m = bestShift(stretched(A, x, n, r), part, -sec(30), part[0].length); if (i % 4 === 0) await luWait();
    if (m.sure > best.sure) best = { r, c: m.at + y - r * x, sure: m.sure };
  }
  return (best.sure > 9 && best.r !== 1 && await along(best.r, best.c)) || { ms: all.at * ms, sure: all.sure > 12, drift: null };
}
// A file of the song, as it is on this device; online: also fetched from the server.
async function songFile(id: string, online: boolean): Promise<Blob | null> {
  const m = await idb.get('media', id); if (m?.blob || !online) return m?.blob || null;
  if (piece.src?.k) return sealedBlob(id);
  for (let go = !!remoteUrl(id); go; go = await movedOnline()) try { const r = await fetch(remoteUrl(id)); if (r.ok) return await r.blob(); } catch { return null; }
  return null;
}
const trackFiles = (t: Track) => [...new Set(trackList(t).filter(r => r.file !== GAP).map(r => rowFile(t, r)?.id || t.id))];
// What a track plays, from its first sound to its last, with its silences and trims. null: a file isn't there.
async function trackSound(t: Track, online: boolean): Promise<Float32Array<ArrayBuffer> | null> {
  const files = new Map<string, Float32Array>(), rows = trackList(t).map(r => ({ ...r })), at = (ms: number) => Math.round(ms * LU_RATE / 1000);
  for (const id of trackFiles(t)) {
    const blob = await songFile(id, online); if (!blob) return null;
    const d = await new OfflineAudioContext(1, 1, LU_RATE).decodeAudioData(await blob.arrayBuffer()), one = d.getChannelData(0), n = d.numberOfChannels;
    for (let c = 1; c < n; c++) { const x = d.getChannelData(c); for (let i = 0; i < one.length; i++) one[i] += x[i]; }
    files.set(id, one);
  }
  const parts = rows.map(r => r.file === GAP ? at(r.to!) : files.get(rowFile(t, r)?.id || t.id)!.subarray(at(r.from || 0), r.to == null ? undefined : at(r.to)));
  const out = new Float32Array(parts.reduce<number>((s, p) => s + (typeof p === 'number' ? p : p.length), 0)); let o = 0;
  for (const p of parts) if (typeof p === 'number') o += p; else { out.set(p, o); o += p.length; }
  return out;
}
// The most a track can move to the front: its silence and nearly all of its first piece of audio.
function mostEarlier(t: Track) {
  let ms = 0;
  for (const r of trackList(t)) { const end = r.to ?? rowFile(t, r)?.durationMs ?? 0; if (r.file !== GAP) return ms + Math.max(0, end - r.from - 500); ms += end; }
  return ms;
}
// The play order of a track that starts ms later (or earlier): more or less silence in front, then a trim.
function movedRows(t: Track, ms: number): AudioRow[] {
  const l = trackList(t).map(r => ({ ...r })); ms = Math.round(ms);
  if (ms > 0) { if (l[0].file === GAP) l[0] = gapRow(l[0].to! + ms); else l.unshift(gapRow(ms)); return l; }
  let cut = Math.min(-ms, mostEarlier(t));
  while (cut > 0 && l[0].file === GAP) { if (l[0].to! > cut) { l[0].to! -= cut; cut = 0; } else { cut -= l[0].to!; l.shift(); } }
  if (cut) l[0].from += cut;
  return l;
}
/** Writes a whole play order as the track's own list (track settings › Audio, and Line up). */
async function saveRows(t: Track, next: AudioRow[]) {
  const l: AudioRow[] = (cleanSegments(next) || []).filter(s => !s.file || s.file === GAP || t.more?.some(m => m.id === s.file));
  // Appended files with no row left drop out of the track.
  const gone = (t.more || []).filter(m => !l.some(s => s.file === m.id)).map(m => m.id!);
  if (gone.length) { t.more = t.more!.filter(m => !gone.includes(m.id!)); if (!t.more!.length) delete t.more; }
  if (l.length === 1 && !l[0].file && !l[0].from && l[0].to == null && !t.more) delete t.segments; else t.segments = l;
  if (t.id === activeTrack) { if (gone.length) await prepExtras(t); applySegs(); }
  vCache = null; opCache = {};
  await savePiece(gone.length > 0); if (gone.length) { await gcMedia(gone); await checkMissing(); }
  updateTimes(); navSoon(); renderDots(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); UI.refresh();
}
// A timing that only this track uses was made with its audio, so it moves along. Times shared with other tracks stay.
const ownTimes = (t: Track) => !!t.times && groupTracks(t.id).length === 1 && setsCount(setsOf(t.id)) > 0;
async function moveTrack(t: Track, ms: number) {
  const rows = movedRows(t, ms);
  if (ownTimes(t)) {
    const s = cloneJ(setsOf(t.id));
    for (const k of ['lyrics', 'sheet', 'bars'] as const) for (const a of s[k] || []) if (a.t || k !== 'lyrics') a.t = Math.max(0, Math.round(a.t + ms));   // the first line's 0:00 stays
    if (timingOwner() === t.id) { setLive(piece, s); timingReset(); deriveLinked(); refreshGutter(); if (tpOpen) renderTPanel(); } else t.times = s;
  }
  await saveRows(t, rows);
}
function lineUpSheet(t: Track) { if (!audio.paused) audio.pause(); pvStop(); showSheet(tx('Line up “{name}”', { name: trackLabel(t) }), UI.LineUp, { t }); }
