/* ---------- Linking score points to lyric segments ---------- */
function viewsOf(p: Piece | null): { lv: View | null; sv: View | null } {
  const lv = p!.score?.kind === 'lyrics' ? { score: p!.score, active: true } : p!.alt?.score?.kind === 'lyrics' ? { score: p!.alt.score, active: false } : null;
  const sv = isSheet(p!.score) ? { score: p!.score!, active: true } : isSheet(p!.alt?.score) ? { score: p!.alt!.score!, active: false } : null;
  return { lv, sv };
}
const viewAnchors = (p: Piece, v: View): Anchor[] => v.active ? p.anchors : (p.alt!.anchors || (p.alt!.anchors = []));
function setViewAnchors(p: Piece, v: View, list: Anchor[]) { if (v.active) p.anchors = list; else p.alt!.anchors = list; }
// Lyric segments take the score points one by one, in order. "@N" jumps to point N (counting goes on from there);
// "@-" marks a line with no point of its own (it keeps its own timestamp and the score stays where it was).
function linkMaps(sv: View, lsc: Pick<Score, "links">, md: TextModel): LinkMaps {
  const pts = sv.score.points || [], n = pts.length, jumps = new Map<number, number>();
  if (lsc.links) for (const l of lsc.links) { const k = segOf({ line: l.line, ch: l.ch }, md); if (k >= 0 && l.point >= 0) jumps.set(k, l.point - 1); }
  else pts.forEach((q, i) => { if (Array.isArray(q.seg)) { const k = segOf({ line: q.seg[0], ch: q.seg[1] }, md); if (k >= 0 && !jumps.has(k)) jumps.set(k, i); } });
  const segPt: number[] = [], ptSeg: number[] = new Array(n).fill(-1), ptSegs = Array.from({ length: n }, (): number[] => []);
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
  const isStart = (k: number) => segPt[k] >= 0;
  return { segPt, ptSeg, ptSegs, jumps, isStart };
}
const isLinked = (p: Piece | null) => { if (!p || p.linked === false) return false; const v = viewsOf(p); return !!(v.lv && v.sv && (v.sv.score.points || []).length); };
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
const weakSeg = (md: TextModel, mp: LinkMaps, k: number) => { const sg = md.segs[k]; return !!sg && !!sg.empty && !sg.fin && !mp.jumps.has(k); };
const ownOnly = (l: Anchor[] | undefined) => (l || []).filter(a => !a.via);
const bareTimes = (l: Anchor[] | undefined): Anchor[] => ownOnly(l).map(({ id, ...a }) => a);
function addLoose(t: number, pid?: string) { const l = piece.loose || (piece.loose = []); if (!l.some(x => x.t === t && x.pid === pid)) { l.push(pid ? { t, pid } : { t }); l.sort(byT); } }
function forgetTimes() { if (piece) hideProp(piece, '_tb', null); }   // the lists were swapped or restored: nothing in them counts as just changed
function syncTimes(o: { from?: string; relink?: Set<number> } = {}) {
  const { lv, sv } = viewsOf(piece); compIdx = -2; vCache = null;
  if (lv) tidyGroups(lyricModel(lv.score));
  if (!isLinked(piece)) { for (const v of [lv, sv]) if (v) { const l = viewAnchors(piece, v); if (l.some(a => a.via)) setViewAnchors(piece, v, ownOnly(l)); } return; }
  const md: TextModel = lyricModel(lv!.score), pts = sv!.score.points!, mp = linkMaps(sv!, lv!.score, md);
  const was = piece._tb || null, wasT = was || new Map<string, number>(), pair = piece._pair || new Set<string>();
  const ptIx = new Map(pts.map((q, i): [string, number] => [q.id, i])), live = viewAnchors(piece, lv!), S = ownOnly(viewAnchors(piece, sv!));
  const byId = new Map(S.filter(s => s.id).map((s): [string, Anchor] => [s.id!, s])), moved = new Set<Anchor>();
  const setT = (a: Anchor, t: number) => { if (a.t !== t) { a.t = t; moved.add(a); } };
  // A followed time that was nudged or shifted in the text is the point's time.
  const vias = new Map<string, Anchor>();
  for (const v of live) if (v.via) { const s = byId.get(v.id!); if (s && s.t !== v.t && wasT.get(v.id!) !== v.t) setT(s, v.t); vias.set(v.id + ':' + segOf(v, md), v); }
  for (const v of viewAnchors(piece, sv!)) if (v.via) { const a = live.find(x => x.id === v.id && !x.via); if (a && a.t !== v.t && wasT.get(v.id!) !== v.t) a.t = v.t; }
  const L = ownOnly(live), segAt = new Map(L.map((a): [Anchor, number] => [a, segOf(a, md)]));
  const lk = (a: Anchor): Parts => anchorParts(a, md) || '', sk = (s: Anchor) => s.parts || '';
  const fresh = new Set<Anchor>();
  for (const a of [...L, ...S]) { if (!a.id) { a.id = 'n' + ++tidN; if (was) fresh.add(a); } else if (was && (wasT.has(a.id) ? wasT.get(a.id) !== a.t : true)) fresh.add(a); }
  // Timestamps on both sides: a change on one side is the change; a line and a point that no longer belong together split.
  const joined = new Set<Anchor>();
  for (const a of L) {
    const s = byId.get(a.id!); if (!s) continue;
    if (joined.has(s) || weakSeg(md, mp, segAt.get(a)!) || mp.segPt[segAt.get(a)!] !== ptIx.get(s.pid!)) { pair.delete(a.id!); if (s.t !== a.t) { if (wasT.get(a.id!) !== a.t) fresh.add(a); else fresh.delete(a); } else { fresh.delete(a); fresh.delete(s); } a.id = 'n' + ++tidN; continue; }
    if (a.t !== s.t) { const lc = wasT.get(a.id!) !== a.t, sc = wasT.get(a.id!) !== s.t; if (sc && !(lc && o.from !== 'sheet')) a.t = s.t; else s.t = a.t; }
    if (o.from === 'sheet') { if (sk(s) && sk(s) !== (md.timeParts[a.line!] || '')) a.parts = sk(s); else delete a.parts; } else if (lk(a)) s.parts = lk(a); else delete s.parts;
    joined.add(a); joined.add(s); fresh.delete(a); fresh.delete(s);
  }
  if (o.relink) for (const a of L) if (o.relink.has(segAt.get(a)!) && !joined.has(a)) fresh.add(a);
  // A point used by several lines (or by a repeat) has one time per use: its times go to its lines in text order.
  const key = (p: number, k: string) => p + '|' + k, rows = new Map<string, Anchor[]>();
  const lineOf = new Map(L.map((a): [string, number] => [a.id!, segAt.get(a)!])), rest: [number, Anchor][] = [];
  const slots = (p: number, k: string) => { const kk = key(p, k); if (!rows.has(kk)) rows.set(kk, []); return rows.get(kk)!; };
  for (const s of [...S].sort(byT)) { const p = ptIx.get(s.pid!); if (p == null) continue; if (joined.has(s)) slots(p, sk(s))[mp.ptSegs[p].indexOf(lineOf.get(s.id!)!)] = s; else rest.push([p, s]); }
  for (const [p, s] of rest) { const l = slots(p, sk(s)); let n = 0; while (l[n]) n++; l[n] = s; }
  const ownAt = (k: number, parts: Parts) => L.find(a => segAt.get(a) === k && lk(a) === parts);
  const join = (a: Anchor, s: Anchor) => { a.id = s.id; pair.add(s.id!); joined.add(a); joined.add(s); };
  const lost: [number, string][] = [];
  const drop = new Set<Anchor>(), vs: Anchor[] = [];
  // times set on a line
  for (const a of L) {
    if (joined.has(a)) continue;
    const k = segAt.get(a)!, p = k >= 0 ? mp.segPt[k] : -1; if (!(p >= 0)) continue;
    const list = mp.ptSegs[p], s = (rows.get(key(p, lk(a))) || [])[list.indexOf(k)], q = pts[p], free = s && !joined.has(s);
    if (weakSeg(md, mp, k) && !a.auto) { if (!s) vs.push({ t: a.t, page: q.page, pt: q.pt.slice(), pid: q.id, id: a.id, via: 1, ...(lk(a) ? { parts: lk(a) } : {}) }); continue; }
    if (free && s.t === a.t) { join(a, s); delete a.auto; continue; }
    if (a.auto) { if (free) drop.add(a); continue; }   // the automatic 0:00 start gives way to a point that has a time
    if (free) {
      if (!fresh.has(a) || (fresh.has(s) && o.from === 'sheet')) continue;
      if (!pair.has(s.id!)) lost.push([s.t, q.id]);
      setT(s, a.t); join(a, s);
    } else if (!s && (fresh.has(a) || (!pair.has(a.id!) && !S.some(x => x.t === a.t && sk(x) === lk(a))))) {
      const n: Anchor = { t: a.t, page: q.page, pt: q.pt.slice(), pid: q.id, id: a.id }; if (lk(a)) n.parts = lk(a);
      S.push(n); pair.add(a.id!); joined.add(a); joined.add(n);
      slots(p, lk(a))[list.indexOf(k)] = n;
    }
  }
  // times set on a point
  const vl: Anchor[] = [], late = lv!.active && model ? onePassEnd() : Infinity;
  for (const [rk, list] of rows) {
    const cut = rk.indexOf('|'), p = +rk.slice(0, cut), parts = rk.slice(cut + 1);
    list.forEach((s, n) => {
      if (!s || joined.has(s)) return;
      const k = mp.ptSegs[p][n]; if (k == null) return;
      const sg = md.segs[k], tag = parts && parts !== (md.timeParts[sg.line] || '') ? { parts } : {}, a = ownAt(k, parts);
      if (a && !drop.has(a)) {
        if (joined.has(a) || !fresh.has(s) || weakSeg(md, mp, k)) return;
        if (!pair.has(a.id!)) lost.push([a.t, s.pid!]);
        a.t = s.t; delete a.auto; join(a, s); return;
      }
      if (k >= late && !sg.fin) return;
      if (o.relink?.has(k) && mp.jumps.has(k)) { const c = { t: s.t, line: sg.line, ch: sg.ch, id: s.id, ...tag }; L.push(c); segAt.set(c, k); pair.add(s.id!); joined.add(c); joined.add(s); return; }
      const v: Partial<Anchor> = vias.get(s.id + ':' + k) || {}; delete v.parts;
      vl.push(Object.assign(v, { t: s.t, line: sg.line, ch: sg.ch, id: s.id, via: 1 }, tag));
    });
  }
  const outL = [...L.filter(a => !drop.has(a)), ...vl].sort(byT), outS = S.sort(byT);
  const all = new Set([...ownOnly(outL), ...outS].map(a => a.t));
  for (const [t, pid] of lost) if (!all.has(t)) addLoose(t, pid);
  for (const l of [outL, outS]) for (const a of l) if (!a.parts) delete a.parts;
  setViewAnchors(piece, lv!, outL); setViewAnchors(piece, sv!, [...outS, ...vs].sort(byT));
  hideProp(piece, '_tb', new Map([...outS, ...ownOnly(outL)].map((a): [string, number] => [a.id!, a.t]))); hideProp(piece, '_pair', pair);
}
function deriveLinked(from?: string) { if (piece) syncTimes({ from }); }
// The number of the point a line stands on.
function linkedPoint(seg: number) { const { lv, sv } = viewsOf(piece); return linkMaps(sv!, lv!.score, lv!.active && model ? model : lyricModel(lv!.score)).segPt[seg] + 1; }
// Conflicts of a text line: its point has another time now, or had one before this line's time took over.
function lineConflicts(a: Anchor | null | undefined): { n: number; t: number; s?: Anchor; lo?: { t: number; pid?: string } }[] {
  const { lv, sv } = viewsOf(piece); if (!a || a.via || !isLinked(piece)) return [];
  const md: TextModel = lv!.active && model ? model : lyricModel(lv!.score), k = segOf(a, md), mp = linkMaps(sv!, lv!.score, md), p = mp.segPt[k]; if (!(p >= 0) || weakSeg(md, mp, k)) return [];
  const q = sv!.score.points![p], P = anchorParts(a, md) || '', S = viewAnchors(piece, sv!).filter(s => !s.via && s.pid === q.id && (s.parts || '') === P), mine = S.find(s => s.id === a.id), used = new Set(viewAnchors(piece, lv!).map(x => x.id));
  const out: ReturnType<typeof lineConflicts> = mine ? [] : S.filter(s => s.t !== a.t && !used.has(s.id)).map(s => ({ n: p + 1, t: s.t, s }));
  if (mine) for (const l of piece.loose || []) if (l.pid === q.id && l.t !== a.t) out.push({ n: p + 1, t: l.t, lo: l });
  return out;
}

