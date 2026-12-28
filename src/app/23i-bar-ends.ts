/* Boxes of words end at a barline by themselves (Dan 2026-12-28): Detect, and the ends suggested for a new box, take the right end to
   the end of the bar in which the last word, or its held note, stops. l.be keeps it; 0 = not for this line ("Fit to the words"). An
   end set by hand (l.x1) goes first. Not with Snap off, and not without bars. The words' own end stays known (lyWordSpan). */
const lyWordSpan = (l: WordLine, c: Crop) => lySpan(l.be ? { ...l, be: undefined } : l, c);
// The end for line l of a system; undefined = at the words.
function barEnd(sy: StaffSystem, l: WordLine, c: Crop, w = l.w, ext = l.ext): number | undefined {
  if (!lySnapOn() || !(sy.bars?.length! > 1) || !w?.length) return;
  const [p, q] = w.at(-1)!, end = Math.max(q, ext?.[1] ?? 0);
  // The last syllable is centered under its note, so it may hang over the barline a little; a held note stops there.
  const from = end > q ? end - 0.006 : Math.max((p + q) / 2, q - 0.02), bar = sy.bars!.slice(1).find(x => x >= from);
  if (bar == null || end - bar > 0.006) return;
  // A box further right in the same row: up to there.
  const row = (o: WordLine) => lyMid(o) + lyRise(o, bar), next = (lyAll(sy) as { l: WordLine }[]).filter(o => o.l !== l && Math.abs(row(o.l) - row(l)) < Math.min(o.l.h, l.h) / 2).map(o => lySpan(o.l, c)[0]).filter(a => a > (p + q) / 2);
  const stop = Math.min(...next);
  return stop >= bar ? bar : stop - 0.002 > end ? r3(stop - 0.002) : undefined;
}
// All lines of a system. kept: only if it has such ends already (its bars or boxes were changed by hand).
function barEnds(sy: StaffSystem, n: number, kept = false) {
  const c = cropOf(piece.score, n), all = (lyAll(sy) as { l: WordLine }[]).map(o => o.l);
  if (kept && !all.some(l => l.be)) return;
  for (const l of all) { if (l.be === 0) continue; const x = l.x1 == null ? barEnd(sy, l, c) : undefined; if (x == null) delete l.be; else l.be = x; }
}
