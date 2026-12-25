/* ---------- Per-track timings ----------
   Tracks can be different recordings of different lengths. By default every track shares the piece's timing
   (piece.anchors and piece.alt.anchors). A track with t.times = { lyrics: [...], sheet: [...] } has its own.
   While such a track is loaded, its timings sit in piece.anchors / piece.alt.anchors, so all the editing code works
   on them, and the shared ones wait in piece._shared (not enumerable). storedPiece() puts everything back in place
   for saving and export, so stored pieces always hold the shared timing in piece.anchors. */
const tKind = (sc: Score | null | undefined): ViewKind => sc && sc.kind !== 'lyrics' ? 'sheet' : 'lyrics';
const byT = (x: { t: number }, y: { t: number }) => x.t - y.t;
const cloneJ = <T>(o: T): T => JSON.parse(JSON.stringify(o));
function hideProp<K extends keyof Piece>(o: Piece, k: K, v: Piece[K]) { Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: false }); }
function liveSets(p: Piece): TimingSets { const o: TimingSets = { [tKind(p.score)]: bareTimes(p.anchors) }; if (p.alt?.score) o[tKind(p.alt.score)] = bareTimes(p.alt.anchors); if (p.bars?.length) o.bars = p.bars; return o; }
function setLive(p: Piece, o: TimingSets | null | undefined) { p.anchors = [...(o?.[tKind(p.score)] || [])].sort(byT); if (p.alt?.score) p.alt.anchors = [...(o?.[tKind(p.alt.score)] || [])].sort(byT); setBarTimes(p, o?.bars); }
// The tapped bar times are part of a timing too. The list is replaced on every change, never changed in place.
function setBarTimes(p: Piece, l: BarTime[] | null | undefined) { if (l?.length) p.bars = [...l].sort(byT); else delete p.bars; }
const timingOwner = (p: Piece | null = piece) => p?._tOn || null;
// The timing sets not loaded right now: the shared one (while a track's own is loaded) and the other tracks' own.
function storedSets(p: Piece | null = piece) { const on = timingOwner(p), out: TimingSets[] = []; if (on && p!._shared) out.push(p!._shared); for (const t of p?.tracks || []) if (t.times && t.id !== on) out.push(t.times); return out; }
function clearStored(kind: ViewKind) { for (const s of storedSets()) { delete s[kind]; if (kind === 'sheet') delete s.bars; } if (kind === 'sheet') delete piece.bars; }
function storedPiece(p: Piece): Piece {
  const c = cloneJ(p), on = timingOwner(p); c.anchors = bareTimes(c.anchors); if (c.alt?.anchors) c.alt.anchors = bareTimes(c.alt.anchors); if (!on) return c;
  const t = c.tracks.find(x => x.id === on); if (t) t.times = cloneJ(liveSets(p));
  setLive(c, cloneJ(p._shared || {})); return c;
}
// A track's timing group: its own (t.times), another track's (t.timingOf), or the shared one (null).
function ownerOf(t: Track | null | undefined, p: Piece = piece): string | null { if (!t) return null; if (t.times) return t.id; const o = t.timingOf && p.tracks.find(x => x.id === t.timingOf && x.times); return o ? o.id : null; }
// The timing sets of a group, wherever they are now.
function setsOf(owner: string | null): TimingSets { const on = timingOwner(); if (owner === on) return liveSets(piece); if (owner) return piece.tracks.find(x => x.id === owner)?.times || {}; return piece._shared || {}; }
const setsCount = (o: TimingSets | null | undefined) => (o?.lyrics?.length || 0) + (o?.sheet?.length || 0) + (o?.bars?.length || 0);
const groupTracks = (owner: string | null) => piece.tracks.filter(t => ownerOf(t) === owner);
// Before a track stops owning its timing, hand the timing to the next track of its group (if any).
function releaseOwner(t: Track) {
  if (!t.times) return;
  const heirs = piece.tracks.filter(x => x !== t && x.timingOf === t.id); if (!heirs.length) { delete t.times; return; }
  const h0 = heirs[0], on = timingOwner();
  h0.times = on === t.id ? liveSets(piece) : t.times; delete h0.timingOf;
  for (const x of heirs.slice(1)) x.timingOf = h0.id;
  if (on === t.id) hideProp(piece, '_tOn', h0.id);
  delete t.times;
}
const timingKey = (a: Anchor) => a.pid ? 'p' + a.pid : a.line + ':' + a.ch + ':' + (a.parts || '');
// Loads the timing a track uses (its own, or the shared one). Returns true when it changed.
function useTiming(id: string | null) {
  const t = piece.tracks.find(x => x.id === id), want = ownerOf(t), on = timingOwner();
  if (want === on) return false;
  const live = liveSets(piece);
  if (on) { const o = piece.tracks.find(x => x.id === on); if (o) o.times = live; } else hideProp(piece, '_shared', live);
  hideProp(piece, '_tOn', want);
  setLive(piece, want ? piece.tracks.find(x => x.id === want)!.times : piece._shared);
  autoTidy(() => { syncPointTimes(); forgetTimes(); deriveLinked(); });
  timingReset();
  return true;
}
function timingReset() { rerec = null; stretchFrom = null; undoStack = []; takeActive = false; barRun = barGoal = null; curIdx = -2; compIdx = -2; vCache = null; opCache = {}; syncUndoIco(); }
// Score-point timings keep a copy of the point's page and place: refresh them from the points (they may have moved).
function syncPointTimes() {
  const pts = viewsOf(piece).sv?.score.points; if (!pts) return;
  const byId = new Map(pts.map((q): [string, Point] => [q.id, q]));
  for (const host of [piece, piece.alt]) {
    if (!host?.anchors) continue;
    host.anchors = host.anchors.filter(a => { if (!a.pid) return true; const q = byId.get(a.pid); if (!q) return false; a.page = q.page; a.pt = q.pt.slice(); return true; });
  }
}
// The tracks whose timing is the one loaded now (for one-verse rules).
const timingTracks = () => piece ? groupTracks(timingOwner()) : [];
