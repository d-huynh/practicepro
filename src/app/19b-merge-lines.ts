/* ---------- Text editor: identical lines of several voices become one ----------
   "[A] Another [#15] hero" and "[T] Another [#15] hero" → "[A+T] Another [#15] hero", in the place of the first (Dan
   2026-12-30). Offered, never done by itself: lines would jump while they are still being split. The words have to match,
   without capitals and punctuation, and the bar numbers with their places in the words. Only voices that sing at the same
   moment match, so a line that comes again later stays. */
interface VoiceRow { lines: number[]; segs: Seg[]; codes: string[]; key: string; bars: boolean; ord: number; t: number | null }
interface MergeGroup { rows: VoiceRow[]; label: string; sig: string }
/** A line's words end up in another line: [line, part] → [line, part]. */
type Joined = Map<number, number>;

const codesOf = (md: TextModel, li: number) => (md.voiceLbl[li] || (md.lineParts[li] || '').split('').join('+')).split('+').filter(Boolean);
const sameVoice = (a: string, b: string) => a === b || (a[0] === b[0] && (a.length === 1 || b.length === 1));   // S and S1 share singers, S1 and S2 don't
const shareVoice = (a: string[], b: string[]) => a.some(x => b.some(y => sameVoice(x, y)));
function codesLabel(codes: string[]) {
  const l = [...new Set(codes)].sort((a, b) => 'SATB'.indexOf(a[0]) - 'SATB'.indexOf(b[0]) || a.localeCompare(b));
  return l.some(c => c.length > 1) ? l.join('+') : partsLabel(normParts(l.join('')));
}
// The words of one part of a line as they are compared. Tags stay in it, at their place; the voice and "[+]" don't.
function mergeKey(raw: string) {
  return raw.replace(MARK_RE, (all, x) => { if (voiceOf(x.trim())) return ''; const d = markOf(x); return !d ? all : d.k === 'with' ? '' : '\u0001' + (d.k === 'bar' ? 'b' + parseInt(d.text, 10) : x) + '\u0002'; })
    .normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}\u0001\u0002\s]/gu, '').replace(/\s*(\u0001[^\u0002]*\u0002)\s*/g, '$1').replace(/\s+/g, ' ').trim();
}
// The lines that can become one, in the order of the text.
function mergeGroups(md: TextModel, anchors: Anchor[] = piece.anchors): MergeGroup[] {
  const out: MergeGroup[] = [], seen = new Map<string, number>(), at = new Map<number, number>();
  for (const a of anchors) if (a.line != null && !a.auto) { const k = segOf(a, md); if (k >= 0 && !(at.get(k)! <= a.t)) at.set(k, a.t); }
  let rows: VoiceRow[] = [], open: VoiceRow[][] = [];
  const head = (r: VoiceRow) => md.withOf[r.lines[0]] ?? r.lines[0];
  const alone = (r: VoiceRow) => md.withOf[r.lines[0]] == null && !r.segs.some(s => md.mates.has(s.index));
  // Nothing written says that both sing at once: then it has to be the same line of each voice, counted in this block.
  const together = (a: VoiceRow, b: VoiceRow) => {
    if (head(a) === head(b)) return true;
    if (!alone(b) || md.withOf[a.lines[0]] != null) return false;
    if (a.t != null && b.t != null) return Math.abs(a.t - b.t) <= (a.bars ? 10000 : 2000);
    return a.bars || a.ord === b.ord;
  };
  const close = () => {
    for (const g of open) if (g.length > 1) {
      const label = codesLabel(g.flatMap(r => r.codes)), s = label + '|' + g[0].key, n = seen.get(s) || 0; seen.set(s, n + 1);
      out.push({ rows: g, label, sig: s + '|' + n });
    }
    rows = []; open = [];
  };
  const add = (r: VoiceRow) => {
    r.key = r.segs.map(s => mergeKey(md.lines[s.line].slice(s.ch, s.end))).join('|'); r.bars = /\u0001b\d/.test(r.key);
    r.t = at.get(timeSeg(md, r.segs[0].index)) ?? null;
    r.ord = Math.max(0, ...r.codes.map(c => rows.filter(x => !x.codes.length || shareVoice([c], x.codes)).length)); rows.push(r);
    if (!r.codes.length || !/\p{L}/u.test(r.key.replace(/\u0001[^\u0002]*\u0002/g, ''))) return;
    const g = open.find(o => o[0].key === r.key && o.every(x => !shareVoice(x.codes, r.codes) && together(x, r)));
    if (g) g.push(r); else open.push([r]);
  };
  let row: VoiceRow | null = null, mixed = false;
  const end = () => { if (row) { if (mixed) row.codes = []; add(row); } row = null; mixed = false; };
  for (let li = 0; li < md.realCount; li++) {
    if (md.labels[li] || !/\S/.test(md.lines[li])) { end(); close(); continue; }
    const segs = md.lineSegs[li] || []; if (md.marks[li] || md.partLbl[li] != null || !segs.length) { end(); continue; }
    const codes = codesOf(md, li);
    if (md.joinPrev[li] && row) { row.lines.push(li); row.segs.push(...segs); if (codes.join() !== row.codes.join()) mixed = true; continue; }   // goes on after a soft break
    end(); row = { lines: [li], segs: [...segs], codes, key: '', bars: false, ord: 0, t: null };
  }
  end(); close();
  return out.sort((a, b) => a.rows[0].lines[0] - b.rows[0].lines[0]);
}
// Puts a voice tag on a line, in the place of the one it has.
function withVoice(md: TextModel, li: number, label: string) {
  const l = md.lines[li], t = md.tagAt[li], tag = '[' + label + '] ';
  return t ? l.slice(0, t.i) + tag + l.slice(t.end) : tag + (md.prefixEnd[li] ? l.slice(md.prefixEnd[li]) : l.trimStart());
}
/* Writes the text anew after lines were taken out. voice: line → the voice it has from now on. gone: lines that go. into: parts
   (segs of the text before) whose words now stand in another part, which takes over their time. Everything else stays as
   it was: every other line keeps its voice, its times in all tracks and its point in the PDF. One step of Undo. */
function rewriteLines(voice: Map<number, string>, gone: Set<number>, into: Joined) {
  const { lv, sv } = viewsOf(piece), sc = lv!.score, md = lyricModel(sc), drop = new Set(gone);
  // A voice label on its own line goes with the last line under it.
  for (let li = 0; li < md.realCount; li++) {
    if (md.partLbl[li] == null || md.lblMarks[li]) continue;
    const under: number[] = []; for (let k = li + 1; k < md.realCount && !md.labels[k] && md.partLbl[k] == null && /\S/.test(md.lines[k]); k++) if (!md.marks[k]) under.push(k);
    if (under.some(k => gone.has(k) || voice.has(k)) && under.every(k => gone.has(k) || voice.has(k))) drop.add(li);
  }
  const keep = md.lines.slice(0, md.realCount).map((_, li) => li).filter(li => !drop.has(li)), map = md.lines.slice(0, md.realCount).map(() => -1); keep.forEach((li, i) => { map[li] = i; });
  const lines = keep.map(li => md.lines[li]), breaks = (sc.breaks || []).filter(([l]) => map[l] >= 0).map(([l, c]) => [map[l], c]);
  const want = keep.map(li => { const v = voice.get(li), i = v ? voiceInfo(v)! : null; return i ? { p: i.p, l: i.label } : { p: md.lineParts[li] || '', l: md.voiceLbl[li] || '' }; });
  const read = () => lyricModel({ text: lines.join('\n'), breaks });
  let nm = read();
  // Lines get a tag of their own where they would otherwise change voice: the merged ones, and others that took theirs from
  // a line or label that is gone. Lines after a soft break come last, they mostly follow the line before.
  for (let n = 0; n < 40; n++) {
    const off = want.map((_, i) => i).filter(i => nm.lineSegs[i]?.some(s => !s.empty) && ((nm.lineParts[i] || '') !== want[i].p || (nm.voiceLbl[i] || '') !== want[i].l)); if (!off.length) break;
    const own = off.filter(i => !nm.joinPrev[i]);
    for (const i of own.length ? own : off.slice(0, 1)) { const was = lines[i].length; lines[i] = withVoice(nm, i, want[i].l || partsLabel(want[i].p)); for (const b of breaks) if (b[0] === i) b[1] += lines[i].length - was; }
    nm = read();
  }
  // Where each part of the old text is now, also in the copied lines of repeated sections.
  const real = (k: number): Seg | undefined => { const s = md.segs[into.get(k) ?? k], j = md.lineSegs[s.line].indexOf(s); return nm.lineSegs[map[s.line]]?.[j]; };
  const segTo = (k: number): Seg | undefined => {
    const s = md.segs[k]; if (!s) return; if (s.fin) return nm.segs[nm.fin]; if (s.line < md.realCount) return real(k);
    const r = md.repOf.get(s.line); if (!r) return; const src = md.lineSegs[r.src][md.lineSegs[s.line].indexOf(s)], to = src && real(src.index); if (!to) return;
    const vl = nm.repSec.get(map[r.sec])?.lines.find(v => nm.repOf.get(v)!.src === to.line); return vl == null ? undefined : nm.lineSegs[vl][nm.lineSegs[to.line].indexOf(to)];
  };
  const from = new Map<number, number[]>(); for (const s of md.segs) { const n = segTo(s.index); if (n) from.set(n.index, [...(from.get(n.index) || []), s.index]); }
  const mp = sv ? linkMaps(sv, sc, md) : null, ptOf = (ks: number[]) => ks.map(k => mp!.segPt[k]).find(p => p >= 0) ?? -1;
  const lost: number[] = [], pts = sv?.score.points || [];
  // The times of one track. A time that both voices share is one time; where they differ, each voice keeps its own.
  const retime = (list: Anchor[], sheet: Anchor[], main: boolean) => {
    const out: Anchor[] = [], byK = new Map<number, Anchor[]>(), put = (a: Anchor, s: Seg) => { const b: Anchor = { ...a, line: s.line, ch: s.ch }; out.push(b); return b; };
    for (const a of list) { if (a.line == null) { out.push(a); continue; } const k = segOf(a, md); byK.set(k, [...(byK.get(k) || []), a]); }
    for (const [n, ks] of from) {
      const to = nm.segs[n];
      if (ks.length < 2) { for (const a of byK.get(ks[0]) || []) if (!a.via) put(a, to); continue; }
      const pt = mp ? ptOf(ks) : -1, src = ks.map(k => { const l = byK.get(k) || [], sh = l.filter(a => !a.parts), hand = sh.filter(a => !a.auto); l.filter(a => a.parts && !a.via).forEach(a => put(a, to)); return { k, p: md.lineParts[md.segs[k].line] || '', a: hand.length ? hand : sh }; });
      const some = src.some(s => s.a.some(a => !a.auto)), sets = new Map<string, typeof src>(), none: Parts[] = [];
      for (const s of src) { const l = some ? s.a.filter(a => !a.auto) : s.a, key = l.map(a => a.t).sort((x, y) => x - y).join(); if (!l.length) none.push(s.p); else sets.set(key, [...(sets.get(key) || []), { ...s, a: l }]); }
      let taken = '';
      [...sets.values()].forEach((g, i) => {
        const one = sets.size === 1, all = normParts(g.map(s => s.p).join('') + (i ? '' : none.join(''))), ps = [...all].filter(c => !taken.includes(c)).join(''); taken += ps;
        if (!one && !ps) { if (main) lost.push(...g[0].a.map(a => a.t)); return; }   // S1 and S2 can't have a time each: the first one's counts
        const follows = (s: typeof src[0]) => s.a.every(a => a.via) && mp!.segPt[s.k] === pt, own = g.find(s => s.a.some(a => !a.via)) || g.find(s => !follows(s)), lp = nm.timeParts[to.line] || '', tag = one || ps === lp ? '' : ps;
        if (own) for (const a of own.a) { const b = put(a, to); if (a.via) { delete b.via; delete b.id; } if (tag) b.parts = tag; }
        // The point's own times: those of these voices at this moment become one too.
        const pid = pts[pt]?.id, mine = new Set(g.map(s => s.p)); if (!pid) return;
        for (const a of g[0].a) {
          const hit = sheet.filter(x => !x.via && x.pid === pid && x.t === a.t && mine.has(x.parts || '')); if (!hit.length) continue;
          const best = hit.find(x => out.some(o => o.id && o.id === x.id)) || hit[0]; for (const x of hit) if (x !== best) sheet.splice(sheet.indexOf(x), 1);
          if (tag || lp) best.parts = tag || lp; else delete best.parts;
        }
      });
    }
    return out.sort(byT);
  };
  const snap = timesSnap({ s: { text: sc.text, breaks: sc.breaks || [], links: sc.links || null }, sets: storedSets().map(s => s.lyrics || null), now: lines.join('\n') });
  const sheetNow = sv ? viewAnchors(piece, sv).map(a => ({ ...a })) : [], an = retime(viewAnchors(piece, lv!), sheetNow, true);
  // A line's point: the one it had. Only where the order no longer gives it that one, it is written down.
  const links = new Map<number, number>();
  if (mp) for (const [n, ks] of from) { const js = ks.filter(k => mp.jumps.has(k)); if (js.length) { const p = mp.jumps.get(js[0])!; links.set(n, p < 0 ? ptOf(ks) : p); } }
  const linkList = () => [...links].map(([k, p]) => ({ point: p + 1, line: nm.segs[k].line, ch: nm.segs[k].ch }));
  if (mp && pts.length) for (const s of nm.segs) {
    if (s.fin || s.with != null || links.has(s.index) || s.line >= nm.realCount || !from.has(s.index)) continue;
    const p = ptOf(from.get(s.index)!); if (p >= 0 && linkMaps(sv!, { links: linkList() }, nm).segPt[s.index] !== p) links.set(s.index, p);
  }
  undoStack.push(snap); takeActive = false; syncUndoIco();
  for (const st of storedSets()) if (st.lyrics) st.lyrics = retime(st.lyrics, st.sheet || [], false);
  lv!.score.text = nm.lines.slice(0, nm.realCount).join('\n'); lv!.score.breaks = breaks;
  if (mp) lv!.score.links = linkList();
  else if (sc.links) sc.links = sc.links.flatMap(l => { const k = segOf({ line: l.line, ch: l.ch }, md), s = k >= 0 && !into.has(k) ? segTo(k) : null; return s ? [{ ...l, line: s.line, ch: s.ch }] : []; });
  setViewAnchors(piece, lv!, an); if (sv) setViewAnchors(piece, sv, sheetNow);
  const has = new Set([...an, ...sheetNow].map(a => a.t)); for (const t of lost) if (!has.has(t)) addLoose(t);
  vCache = null; altMd = null; opCache = {}; forgetTimes(); model = lyricModel(lv!.score); deriveLinked('lyrics');
  if (audio.paused) lastUserScroll = Date.now();
  const y = main.scrollTop; savePiece(); renderLyrics(); main.scrollTop = y; renderComp(); curIdx = -2; tick(); navSoon();
}
function mergeLines(groups: MergeGroup[]) {
  if (!groups.length) return;
  closeTimePop(); closeBracketPop();
  const voice = new Map<number, string>(), gone = new Set<number>(), into: Joined = new Map();
  for (const g of groups) { const [a, ...rest] = g.rows; a.lines.forEach(l => voice.set(l, g.label)); for (const r of rest) { r.lines.forEach(l => gone.add(l)); r.segs.forEach((s, i) => into.set(s.index, a.segs[i].index)); } }
  rewriteLines(voice, gone, into);
  toast((groups.length === 1 ? tx('One line for {parts} now.', { parts: tx(groups[0].label) }) : tx('Identical lines merged in {n} places.', { n: groups.length })) + ' ' + tx('Undo takes it back.'), 5000);
}
// What was typed is read first; then the lines may no longer match, or stand elsewhere.
function mergeTap(sig?: string) {
  commitLyricEdits(); const all = mergeGroups(model), l = sig ? all.filter(g => g.sig === sig) : all;
  if (l.length) mergeLines(l); else renderLyrics();
}
// "Merge A+T" at the end of the first of the lines.
function showMerges() {
  const all = mergeGroups(model);
  for (const g of all) {
    const row = segEls[g.rows[0].segs[0].index]?.closest('.line'); if (!row) continue;
    const parts = tx(g.label), say = tx('Make one line for {parts} of the identical lines', { parts });
    const b = h('button', { type: 'button', class: 'mrgb', title: say, 'aria-label': say }, tx('Merge {parts}', { parts })), lit = (on: boolean) => g.rows.forEach(r => r.segs.forEach(s => segEls[s.index]?.closest('.line')?.classList.toggle('mrglit', on)));
    b.onclick = (e: Event) => { e.preventDefault(); e.stopPropagation(); mergeTap(g.sig); };
    b.onpointerenter = () => lit(true); b.onpointerleave = () => lit(false); b.onfocus = () => lit(true); b.onblur = () => lit(false);
    const box = h('span', { class: 'stk mrg', contenteditable: 'false' }, b); row.append(box);
    // Without a toolbar that has it: the button for the whole song stands beside each offer.
    if (all.length > 1 && !document.querySelector('#txMergeBtn')) box.append(h('button', { type: 'button', class: 'mrgb', title: tx('Merge the identical lines in the whole song'), onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); mergeTap(); } }, mergeAllText(all)));
  }
  if (!compRender) syncMergeBtn(all);
}
const mergeAllText = (l: MergeGroup[]) => l.length === 1 ? tx('Merge {parts}', { parts: tx(l[0].label) }) : tx('Merge all {n}', { n: l.length });
// The button for the whole song: only there when there is something to merge.
function syncMergeBtn(l: MergeGroup[]) {
  const b = document.querySelector<HTMLElement>('#txMergeBtn'); if (!b) return;
  b.hidden = !l.length; if (!l.length) return;
  b.querySelector('.tl')!.textContent = mergeAllText(l); b.setAttribute('aria-label', mergeAllText(l));
}
document.querySelector<HTMLElement>('#txMergeBtn')?.addEventListener('click', () => mergeTap());
// Typing in a line takes its offer away until the line is read again; the browser would carry the button to a new line.
document.addEventListener('beforeinput', e => { const c = scoreEl.contains(e.target as Node) && scoreEl.isContentEditable ? caretSpot()?.el as HTMLElement : null; c?.querySelector(':scope > .mrg')?.remove(); }, true);
