/* ---------- Joined audio: a track can play as a list of segments ---------- */
// track.segments = [{ from, to }]: ranges of the track's audio file in ms (no `to` = to the end of the file),
// played back to back as one timeline (its "repeat"). Timings live on the joined timeline. No list = the whole
// file once. Older pieces had one list for every track in piece.segments; migrateSegs() moves it onto each track.
// A row with file GAP is silence, `to` ms long (Dan 2026-12-29: fills a track up to the length of similar ones). It is
// written like a row of an appended file, so everything that copies or saves a play order keeps it.
const GAP = 'silence', MAX_GAP = 600000;
const gapRow = (ms: number): AudioRow => ({ from: 0, to: Math.min(MAX_GAP, Math.max(1, Math.round(ms))), file: GAP });
function cleanSegments(list: unknown): AudioRow[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out = list.filter(s => s && typeof s === 'object' && (s.file !== GAP || +s.to > 0)).slice(0, 100).map((s: Record<string, any>) => {
    if (s.file === GAP) return gapRow(+s.to);
    const from = Math.max(0, Math.round(+s.from || 0)), to = s.to == null || s.to === '' ? undefined : Math.round(+s.to);
    const o: AudioRow = to != null && isFinite(to) && to > from ? { from, to } : { from };
    if (typeof s.file === 'string' && s.file) o.file = s.file;
    return o;
  });
  return out.length ? out : undefined;
}
// The segments laid out on the timeline, for a file of fileMs (unknown: NaN). Touching segments are merged.
// A segment may name another file (src, appended audio) and its length (dur); otherwise it is the track's own file.
function segLayout(list: PlayRow[] | null | undefined, fileMs: number): LaidRow[] {
  const end0 = isFinite(fileMs) && fileMs > 0 ? fileMs : Infinity, out: LaidRow[] = [];
  for (const s of list?.length ? list : [{ from: 0 }] as PlayRow[]) {
    const end = s.dur! > 0 ? s.dur! : end0;
    const from = Math.min(s.from || 0, end), to = Math.min(s.to ?? Infinity, end);
    if (!(to > from)) continue;
    const prev: LaidRow | undefined = out[out.length - 1];
    if (prev && prev.src === s.src && Math.abs(prev.to - from) < 1) { prev.to = to; continue; }
    out.push({ from, to, at: prev ? prev.at + prev.to - prev.from : 0, src: s.src });
  }
  if (!out.length) out.push({ from: 0, to: end0, at: 0 });
  return out;
}
const realSegs = (l: AudioRow[] | undefined) => !!(l?.length! > 1 || l?.length === 1 && (l[0].from || l[0].to != null));
function migrateSegs(p: Piece | null) {
  if (!p || !('segments' in p)) return false;
  const l = cleanSegments(p.segments);
  if (realSegs(l)) for (const t of p.tracks || []) if (!t.segments) t.segments = l!.map(x => ({ ...x }));
  delete p.segments; return true;
}
const joinedMs = (list: PlayRow[] | undefined, fileMs: number | undefined) => { if (!list?.length) return fileMs; const l = segLayout(list, fileMs!), s = l[l.length - 1]; return s.at + s.to - s.from; };
// A track's audio as one list, in play order: each row is a range of the track's own file, or (file: id) of an
// appended file in t.more. Older pieces kept appended files apart (played whole after the own file's rows): a list
// with no `file` rows and t.more set still means that. The track editor writes the explicit list.
const hasFileRows = (t: Track | null | undefined) => !!t?.segments?.some(s => s.file);
function trackList(t: Track | null | undefined): AudioRow[] {
  if (!t) return [];
  const own = t.segments?.length ? t.segments : [{ from: 0 }];
  if (!t.more?.length || hasFileRows(t)) return own;
  return [...own, ...t.more.map(m => ({ from: 0, file: m.id }))];
}
const rowFile = (t: Track | null | undefined, s: { file?: string; to?: number }): Partial<FileRef> | null | undefined => s.file === GAP ? { durationMs: s.to } : s.file ? (t!.more || []).find(m => m.id === s.file) : t;
// The track's whole length (play order and appended files); undefined while a file's length is unknown.
function trackLen(t: Track | null | undefined) {
  const l = trackList(t);
  if (l.some(s => !rowFile(t, s)?.durationMs)) return t?.more?.length || hasFileRows(t) ? undefined : joinedMs(t?.segments, t?.durationMs);
  return joinedMs(l.map(s => ({ ...s, src: s.file, dur: rowFile(t, s)!.durationMs })), NaN);
}
