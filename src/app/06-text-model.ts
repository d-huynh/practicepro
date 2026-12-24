/* ---------- Lyrics model ---------- */
/* ---------- Voice-specific timings ----------
   One audio file can serve every voice part: a timing (anchor) may carry parts, e.g. "TB", and then only the
   tenors and basses follow it. A lyric line takes its part from "TB: text" at its start or from a "[T+B]" … "[All]"
   label above it; its timings inherit that unless they have their own tag. No tag = everyone. */
const PART_TOK: any = { s: 'S', sop: 'S', soprano: 'S', sopranos: 'S', a: 'A', alt: 'A', alto: 'A', altos: 'A', t: 'T', ten: 'T', tenor: 'T', tenors: 'T', b: 'B', bass: 'B', basses: 'B',
  men: 'TB', man: 'TB', gents: 'TB', male: 'TB', women: 'SA', woman: 'SA', ladies: 'SA', female: 'SA', all: '', tutti: '', everyone: '' };
// The same names in the other languages, in brackets only ("TB: words" without brackets keeps to the English names).
const PART_TOK_MORE: any = { sopran: 'S', soprane: 'S', altistinnen: 'A', 'tenöre': 'T', 'bässe': 'B', 'männer': 'TB', frauen: 'SA', alle: '',
  'сопрано': 'S', 'альт': 'A', 'альти': 'A', 'тенор': 'T', 'тенори': 'T', 'бас': 'B', 'баси': 'B', 'чоловіки': 'TB', 'жінки': 'SA', 'усі': '', 'всі': '' };
const normParts = (x: string | string[]) => 'SATB'.split('').filter(c => x.includes(c)).join('');
// "TB", "T+B", "Men", "Sopranos & Altos", "Bässe", "S1", "Tenor 2", "All" -> {p: "TB" / "SA" / "", label}; anything else -> null.
// "S1" is read as soprano; label keeps the "1" for the chip.
function voiceInfo(str: string, plain?: boolean) {
  const raw = String(str || '').trim().toLowerCase(); if (!raw || raw.length > 40) return null;
  const m = raw.match(/^(?:[satb][123]?){1,4}$/) && raw.match(/[satb][123]?/g);
  const toks = m || raw.replace(/(\p{L})\s+([123])(?!\d)/gu, '$1$2').split(/\s*[+&\/,]\s*|\s+/).filter(t => t && !/^(?:and|und|та|і|й)$/.test(t));
  if (!toks.length) return null;
  let out = '', div = false; const lab = [];
  for (const t of toks) {
    const d = t.match(/^(.+?)([123])$/), w = d ? d[1] : t, v = PART_TOK[w] ?? (plain ? undefined : PART_TOK_MORE[w]);
    if (v == null || (d && (plain || v.length !== 1))) return null;
    out += v; if (d) { div = true; lab.push(v + d[2]); } else lab.push(...v);
  }
  return { p: normParts(out), label: div ? lab.join('+') : '' };
}
const partsOf = (str: string) => voiceInfo(str)?.p ?? null;
// Older "TB: text" at the start of a line still works (English names).
const PART_PREFIX = /^(\s*)([A-Za-z][A-Za-z +&\/,]{0,38}?)\s*:\s+(?=\S)/;
const partsLabel = (p: Parts) => !p || p === 'SATB' ? 'All' : p.split('').join('+');
// Parts of a timing: its own tag, else its lyric line's.
const anchorParts = (a: any, md: TextModel | null) => a.parts || (a.line != null && md?.timeParts ? md.timeParts[a.line] || '' : '');
const overlaps = (x: string | string[], p: Parts) => [...p].some(c => x.includes(c));
const forPart = (a: Anchor, p: Parts, md: TextModel | null) => { if (!a) return false; if (!p) return true; const x = anchorParts(a, md); if (x && !overlaps(x, p)) return false; return !!a.parts || !ownTimeFor(a, p); };
// A line can hold a shared time and separate times for some parts. A part with its own time there ignores the shared one.
let ownKey: Anchor[] | null = null, ownMap: any = new Map();
function ownTimeFor(a: Anchor, p: Parts) {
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
  if (bases.length === 1) return bases[0];
  // A track for several parts: mine when it is one of them. Of several voices the singer picked, the first the song has something for.
  let my = partBases(myParts()); if (bases.length > 1) my = my.filter(c => bases.includes(c));
  return my.length > 1 ? my.find(partInSong) || my[0] : my[0] || '';
}
// Whether the song has lines and staves for a part. Songs that name no voices have everything for everyone.
let songTextOf: string | undefined, songTextParts: Parts[] = [];
function partInSong(p: string) {
  const { lv, sv } = viewsOf(piece);
  if (lv) {
    const tx0 = lv.score!.text || ''; if (tx0 !== songTextOf) { const md = lyricModel(lv.score); songTextOf = tx0; songTextParts = md.segs.filter(x => !x.empty).map(x => md.timeParts[x.line] || ''); }
    if (songTextParts.length && !songTextParts.some(x => !x || x.includes(p))) return false;
  }
  const st = Object.values((sv?.score.systems || {}) as Systems).flat().flatMap(sy => sy.staves).filter(s => ownP(s));
  return !st.length || st.some(s => ownP(s).includes(p));
}
const curPart = () => pracLook() ? practicePart() : editFor;
// The full mix is playing (Tutti, or a track marked S, A, T and B). Dan 2026-12-22: the words then light up for every
// part, also when the singer has a voice set; the marker on the score stays with the singer's own staff and points.
function fullMix() { const c = piece ? playingParts() : []; return c.includes('F') || [...'SATB'].every(v => c.some(x => x[0] === v)); }
const textPart = () => pracLook() && fullMix() ? '' : curPart();
const partIn = (md: TextModel | null) => md ? textPart() : curPart();   // md = the text's model, null = the score
// Dim lyric lines meant for other parts.
function applyPartDim(root = scoreEl) {
  const tp = textPart(), sp = curPart();
  root.querySelectorAll('[data-parts]').forEach((el: HTMLElement) => { const p = el.matches('.dot') ? sp : tp; el.classList.toggle('other', !!p && !!el.dataset.parts && !overlaps(el.dataset.parts, p)); });
}
function setEditFor(p: Parts) {
  // A running re-record was heading for a line of the old choice: Next picks the next line of the new one.
  if (rerec && p !== editFor) { editFor = p; if (rerec.auto) rerec = null; else Object.assign(rerec, { seg: nextSegFor(rerec.seg - 1), hist: [], depth: undoStack.length }); }
  editFor = p; applyPartDim(); if (splitOn()) applyPartDim(compEl); renderDots(); curIdx = -2; tick(); highlight(true); refreshGutter(); closeTimePop(); renderForBtn(); }
/* ---------- Edit: which track is being timed ---------- */
// "Bass: own timing, 24 times" / "shared with Alto, Tenor" / "no timing yet".
function timingState(t: Track | undefined, short?: boolean) {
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
  const after = (msg?: string) => { vCache = null; opCache = {}; curIdx = -2; compIdx = -2; savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow(); closeSheet(); if (msg) toast(msg, 4500); };
  const list = h('div', { class: 'alist' });
  for (const x of byVoice(piece.tracks.filter(x => !missing.includes(x.id))))
    list.append(h('button', { class: 'opt' + (x === t ? ' sel' : ''), style: 'text-align:left;background:var(--surface);width:100%', onclick: async () => { closeSheet(); if (x !== t) { piece.userTrack = x.id; savePiece(); await loadTrack(x.id); } } },
      h('span', { class: 'check', 'aria-hidden': 'true' }), h('div', null, h('b', { text: trackLabel(x) }), h('span', { class: 'muted' }, timingState(x, true) + (x.durationMs ? ' · ' + fmt(x.durationMs) : '')))));
  const me = ownerOf(t), srcs: any[] = [];   // one entry per other timing group that has times
  for (const x of byVoice(piece.tracks)) { const o = ownerOf(x); if (x === t || !setsCount(setsOf(o)) || srcs.some(s => s.o === o)) continue; srcs.push({ o, x, label: byVoice(groupTracks(o)).map(trackLabel).join(', ') }); }
  const useSrcs = srcs.filter(s => s.o !== me);
  const pick = (cb: any, verb: string, l: any[]) => {
    const sel = h('select', { class: 'tm-sel', 'aria-label': tx('{verb} the timing of', { verb }) }, l.map((s: any, i) => h('option', { value: i }, s.label)));
    return h('div', { class: 'tm-row' }, sel, h('button', { class: 'btn', type: 'button', onclick: () => cb(l[+sel.value]) }, verb));
  };
  const use = (s: any) => {
    if (s.o === me) return after();
    parkLive(); releaseOwner(t);
    if (s.o) t.timingOf = s.o; else delete t.timingOf;
    useTiming(t.id); timingReset(); after(tx('{trackLabel} now uses the timing of {label}. Edits change it for all of them.', { trackLabel: trackLabel(t), label: s.label }));
  };
  const copy = (s: any) => {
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
function makeOwn(t: Track) {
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
  openSheet(tx('Timings for'), partsToggles(editFor, (v: string) => { setEditFor(v); }),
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
function tagSheet(r: any) {
  const lmd = isLyrics() ? model : r.la ? lyricModel(viewsOf(piece).lv!.score) : null;
  const a = r.la || r.pa; let cur = anchorParts(a, lmd!); if (cur === 'SATB') cur = '';
  openSheet(tx('Who follows this timing?'), partsToggles(cur, (v: string) => { cur = v; }),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('All: everyone. Pick one or more parts when only they sing here, for example T+B when the tenors and basses come in later.')),
    h('button', { class: 'btn primary', onclick: () => {
      for (const x of [r.la, r.pa]) if (x) { const inh = x.line != null && lmd ? lmd.timeParts[x.line] || '' : ''; if (cur && cur !== inh) x.parts = cur; else if (!cur && inh) x.parts = 'SATB'; else delete x.parts; }
      closeSheet(); savePiece(); renderDots(); renderTPanel(); curIdx = -2; tick(); highlight(true);
    } }, tx('Done')));
}
function partChip(p: Parts, label: string) { return h('span', { class: 'pchip', 'data-p': p || 'all', contenteditable: 'false' }, label || tx(partsLabel(p))); }

// A text line ending in "|" goes on in the next text line: a soft break written as two lines, so the second part
// can have its own voice part tag, time and score point. Practice shows them as one line. Returns where the words end.
// The hidden end-of-piece line's timings sit on this line number (see lyricModel).
const END_LINE = -1;
const isFin = (md: any, k: string | number) => !!md?.segs[k]?.fin;
const joinEnd = (line: string) => { const m = String(line || '').match(/\s*\|\s*$/); return m && /\S/.test(line.slice(0, m.index)) ? m.index : null; };
function lyricModel(sc: any): TextModel {
  const lines: any = (sc.text || '').replace(/\r\n?/g, '\n').split('\n');
  const br = new Map();
  for (const [l, c] of (sc.breaks || [])) { const line = lines[l]; if (line == null) continue; if (c > 0 && c < line.length && /\s/.test(line[c - 1]) && /\S/.test(line[c])) { if (!br.has(l)) br.set(l, new Set()); br.get(l).add(c); } }
  const segs: Seg[] = [], byKey = new Map<string, number>(), lineSegs: Seg[][] = [], labels: string[] = [];
  const realCount = lines.length, order: number[] = [], virt = new Set<number>(), srcOf = new Map<number, number>();
  const partLbl: any = [], lineParts: Parts[] = [], prefixEnd: number[] = [], underLbl: boolean[] = [];
  const secTracks: any[] = [], marks: any = [], lblMarks: string[] = [], secVoice: Parts[] = [], secSet: any[] = [], tagAt: any[] = [], voiceLbl: string[] = [], setOnly: any = [];
  lines.forEach((line: string, li: number) => { const lk = lineKind(line); if (!lk) return;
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
  { let cur: number | null = null; const take = (str: string) => { for (const x of str.matchAll(MARK_RE)) { const d = markOf(x[1]); if (SETTINGS.has(d?.k!)) secSet[cur!][d!.k] ??= d; } };
    lines.forEach((line: string, li: number) => {
      if (labels[li]) { cur = li; secSet[li] = {}; take(lblMarks[li] || ''); } else if (marks[li]) { if (cur != null) take(line); } else if (partLbl[li] == null && /\S/.test(line)) cur = null;
    });
    secSet.forEach((st, li) => { if (st.short && !labels[li].includes('=')) labels[li] += ' = ' + st.short.val; if (st.tracks) secTracks[li] = st.tracks.list; }); }
  const noteOff = notesOff(lines);
  const joinPrev: boolean[] = [], ownTag = (li: number) => !!(prefixEnd[li] || tagAt[li]);
  const textLine = (li: number) => !labels[li] && partLbl[li] == null && !marks[li] && /\S/.test(lines[li] || '');
  for (let li = 1; li < lines.length; li++) if (joinEnd(lines[li - 1]) != null && textLine(li) && textLine(li - 1)) joinPrev[li] = true;
  { let blk = '', lblSet = false, blkLbl = ''; lines.forEach((line: string, li: number) => {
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
  const inhPart: boolean[] = [];
  { const secs: any[] = []; let cur: any = null;
    lines.forEach((line: string, li: number) => { if (labels[li]) { cur = { stem: secStem(labels[li]), body: [] }; secs.push(cur); } else if (cur && partLbl[li] == null && !marks[li] && /\S/.test(line)) cur.body.push(li); });
    secs.forEach((me, i) => {
      const src = secs.slice(0, i).find(x => x.stem === me.stem && x.body.length === me.body.length && x.body.length); if (!src) return;
      me.body.forEach((li: number, j: string | number) => { const sl = src.body[j]; if (ownTag(li) || underLbl[li] || !lineParts[sl]) return; lineParts[li] = lineParts[sl]; voiceLbl[li] = voiceLbl[sl]; inhPart[li] = true; });
    }); }
  // Groups: "[+] words" goes with the line above it: one time, one step, lit together. withOf: such a line → the first line
  // of its group. The lines that a "|" joins to a line belong to the same row. Nothing above it in its section or verse
  // (blank lines end those): an ordinary line.
  const withOf: any[] = [];
  { let row: number | null = null; lines.forEach((line: string, li: number) => {
    if (labels[li] || !/\S/.test(line)) { row = null; return; }
    if (!textLine(li)) return;
    if (joinPrev[li]) { if (withOf[li - 1] != null) withOf[li] = withOf[li - 1]; return; }
    if (row != null && leadWith(line)) withOf[li] = row; else row = li;
  }); }
  // A label with no lines under it ("[Chorus]" again) repeats the earlier section of that name, shown in place.
  const expand = ls.get('expandRepeats') && labels.some(Boolean);
  const sects: any[] = []; let cs: any = null;
  lines.forEach((line: string, li: number) => { if (labels[li]) { cs = { name: labels[li], li, body: [] }; sects.push(cs); } else if (cs) cs.body.push(li); });
  const hasText = (sc_: any) => sc_.body.some((l: string | number) => /\S/.test(lines[l]) && !marks[l]);
  const sameOf = (li: number) => secSet[li]?.same || null;
  // A line with only a bar number is a line of the section's own (shown as a dash), so the section repeats nothing, unless
  // it says "[=]" (Dan 2026-12-22).
  const isBarRow = (l: string | number) => !!marks[l] && [...lines[l].matchAll(MARK_RE)].some(x => markOf(x[1])?.k === 'bar');
  // Nor does a starting note: "[Pitch: E]" is not a repeat of "[Pitch: D]".
  const isPitch = (li: number) => secInfo(labels[li]).id === 'pitch';
  const ownRows = (me: any) => !sameOf(me.li) && (isPitch(me.li) || me.body.some(isBarRow));
  const srcFor = (me: any) => ownRows(me) ? null : repeatOf(me);
  const repeatOf = (me: any) => { const prev = sects.filter(x => x.li < me.li && hasText(x)), nm = secInfo(me.name);
    const sm = sameOf(me.li);
    if (sm?.from) {   // "[= Chorus 1]": that section by name, or the n-th one of that kind
      const f = sm.from.toLowerCase(), byName = prev.find(x => x.name.toLowerCase() === f || secInfo(x.name).disp.toLowerCase() === f);
      if (byName) return byName;
      const mm = sm.from.match(/^(.*?)\s*(\d+)$/); if (mm) { const st = secStem(mm[1] || me.name), same = prev.filter(x => secStem(x.name) === st); if (same[+mm[2] - 1]) return same[+mm[2] - 1]; }
    }
    return prev.find(x => x.name.toLowerCase() === me.name.toLowerCase()) || prev.find(x => secInfo(x.name).disp.toLowerCase() === nm.disp.toLowerCase()) || prev.find(x => secStem(x.name) === nm.stem); };
  const sameSec = new Map<number, string>();   // label line → "[=]" mark: this repeat keeps the times of the section it copies
  for (const me of sects) { const sm = sameOf(me.li); if (sm) sameSec.set(me.li, sm.from || ''); }
  // A section with no words that repeats nothing ([Intro], [Interlude], [Outro]) gets one empty line, on its label line,
  // so it can be timed like any other line. Shown as a dash under the label.
  const emptySec = new Set<number>(), copies: TextModel["copies"] = [];
  for (const me of sects) if (!me.body.some((l: string | number) => /\S/.test(lines[l]) && partLbl[l] == null && !marks[l]) && !(!hasText(me) && srcFor(me))) emptySec.add(me.li);
  // Its first line, when that is a bar number or a key ("[Intro]" then "[#1]" or "[Key: G]"), goes on the dash row:
  // the dash's time is that line's.
  const ebar = new Map<number, number>(), ebarOf = new Map<number, number>();
  for (const me of sects) if (emptySec.has(me.li)) {
    const l0 = me.body.find((l: string | number) => /\S/.test(lines[l]) && !setOnly[l]);
    if (l0 != null && marks[l0] && partLbl[l0] == null && [...lines[l0].matchAll(MARK_RE)].some(x => ['bar', 'key'].includes(markOf(x[1])?.k!))) { ebar.set(me.li, l0); ebarOf.set(l0, me.li); }
  }
  const placed = new Set<number>(), cpOf = new Map<number, number[]>(), repOf: TextModel["repOf"] = new Map(), repSec: TextModel["repSec"] = new Map(), unused = new Set<number>();
  lines.forEach((line: string, li: number) => {
    if (placed.has(li)) return;
    order.push(li);
    if (!expand || !labels[li]) return;
    const me = sects.find(x => x.li === li); if (!me || hasText(me)) return;
    const src = repeatOf(me);
    if (!src) return;
    // It was shown as a repeat before: its copied lines keep their numbers (unused), so times stored on later repeats stay put.
    if (ownRows(me)) { const b = src.body.filter((l: string | number) => !marks[l]); while (b.length && !/\S/.test(lines[b[b.length - 1]])) b.pop(); b.forEach(() => { unused.add(lines.length); lines.push(''); }); return; }
    const cp: any = { li, src: src.li, same: !!sameOf(li), lines: [] }; copies.push(cp);
    // The repeat's own marks and notes ("[! Softer this time]") come before the copied words.
    for (const l of me.body) if (marks[l]) { order.push(l); placed.add(l); }
    let body = src.body.filter((l: string | number) => !marks[l]); while (body.length && !/\S/.test(lines[body[body.length - 1]])) body.pop();
    repSec.set(li, { src: src.li, lines: [] });
    let psl = -1; const cpAt = new Map();
    for (const sl of body) { const vl = lines.length; cpAt.set(sl, vl); if (withOf[sl] != null) withOf[vl] = cpAt.get(withOf[sl]); if (joinPrev[sl] && psl === sl - 1) joinPrev[vl] = true; psl = sl; if (!cpOf.has(sl)) cpOf.set(sl, []); repOf.set(vl, { src: sl, rep: cpOf.get(sl)!.length, sec: li }); cpOf.get(sl)!.push(vl); repSec.get(li)!.lines.push(vl); cp.lines.push(vl); lines.push(lines[sl]); if (br.has(sl)) br.set(vl, br.get(sl)); if (partLbl[sl] != null) partLbl[vl] = partLbl[sl]; { const sv_ = secVoice[li] != null && !ownTag(sl); lineParts[vl] = sv_ ? secVoice[li] : lineParts[sl]; voiceLbl[vl] = voiceLbl[sv_ ? li : sl]; } if (prefixEnd[sl]) prefixEnd[vl] = prefixEnd[sl]; if (tagAt[sl]) tagAt[vl] = tagAt[sl]; virt.add(vl); srcOf.set(vl, sl); order.push(vl); }
  });
  order.forEach(li => {
    lineSegs[li] = [];
    const line = lines[li];
    if (emptySec.has(li) && !virt.has(li)) { const seg: Seg = { index: segs.length, line: li, ch: 0, end: 0, brk: false, empty: true, text: labels[li] }; segs.push(seg); byKey.set(li + ':0', seg.index); lineSegs[li].push(seg); return; }
    if (ebarOf.has(li)) { const k = byKey.get(ebarOf.get(li) + ':0'); if (k != null) byKey.set(li + ':0', k); return; }   // on the dash row
    // A line of marks only ("[m.17]", "[mf]", "[#B]") can take a time too: one seg, no point in order. Notes alone don't.
    if (marks[li] && !virt.has(li) && [...line.matchAll(MARK_RE)].some(x => { const d = markOf(x[1]); return d && d.k !== 'note' && !unseen(d.k); })) { const seg: Seg = { index: segs.length, line: li, ch: 0, end: 0, brk: false, empty: true, mark: true, text: line.trim() }; segs.push(seg); byKey.set(li + ':0', seg.index); lineSegs[li].push(seg); return; }
    // "[Pitch: D]" right above words: the note has a time of its own, apart from the words. Like a line of marks, it is
    // skipped while it has none.
    if (labels[li] && !virt.has(li) && isPitch(li)) { const seg: Seg = { index: segs.length, line: li, ch: 0, end: 0, brk: false, empty: true, mark: true, text: line.trim() }; segs.push(seg); byKey.set(li + ':0', seg.index); lineSegs[li].push(seg); return; }
    if (labels[li] || partLbl[li] != null || marks[li]) return;
    const first = prefixEnd[li] || line.search(/\S/); if (first < 0) return;
    const lend = joinEnd(line) ?? line.length;
    const starts = [first, ...[...(br.get(li) || [])].filter(c => c > first && c < lend).sort((a, b) => a - b)];
    starts.forEach((s, k) => { const seg: Seg = { index: segs.length, line: li, ch: s, end: k + 1 < starts.length ? starts[k + 1] : lend, brk: k > 0 || !!joinPrev[li] }; const tg = k ? null : tagAt[li]; seg.text = stripMarks((tg ? line.slice(s, tg.i) + line.slice(tg.end, seg.end) : line.slice(seg.ch, seg.end)).trim()); segs.push(seg); byKey.set(li + ':' + s, seg.index); lineSegs[li].push(seg); });
  });
  // Each part of a "[+]" line goes with the same part of the group's first line (with: that seg's index); mates: the other
  // way round. timeParts: who follows a line's time, for a group the voices of all its lines together.
  const mates = new Map<number, number[]>(), timeParts = lineParts.slice();
  { const rows = new Map(); let row: any = null;
    for (const li of order) { if (!lineSegs[li].length || labels[li] || marks[li]) continue; if (!joinPrev[li] || !row) rows.set(li, row = { head: withOf[li], lines: [], segs: [] }); row.lines.push(li); row.segs.push(...lineSegs[li]); }
    for (const r of rows.values()) {
      const hd = r.head != null && rows.get(r.head); if (!hd) continue;
      const n = hd.segs.length, m = r.segs.length;
      r.segs.forEach((sg: Seg, k: number) => { sg.with = hd.segs[Math.min(k, n - 1)].index; });
      hd.segs.forEach((sg: Seg, k: any) => { const own = r.segs.filter((x: any) => x.with === sg.index); mates.set(sg.index, [...(mates.get(sg.index) || []), ...(own.length ? own : [r.segs[m - 1]]).map((x: any) => x.index)]); });
      for (const li of hd.lines) for (const l of r.lines) { const a = timeParts[li] || '', b = lineParts[l] || '', u = a && b ? normParts(a + b) : ''; timeParts[li] = u === 'SATB' ? '' : u; }
    } }
  // The end of the piece: one more line after the last, so the end of the last line can be timed (Dan 2026-12-20).
  // Edit shows it as an "End" row; practice never shows it, and while its time is current no line is lit.
  const fin = segs.length;
  if (fin) { const seg: Seg = { index: fin, line: END_LINE, ch: 0, end: 0, brk: false, empty: true, fin: true, text: tx('End of the piece') }; segs.push(seg); byKey.set(END_LINE + ':0', fin); lineSegs[END_LINE] = [seg]; }
  // A repeated section's lines and the lines they copy form groups: a timing on either may show at any of them.
  const alts = new Map<number, number[]>();
  for (const [vl, sl] of srcOf) (lineSegs[vl] || []).forEach(sg => { const k = byKey.get(sl + ':' + sg.ch); if (k == null) return; const g = alts.get(k) || [k]; g.push(sg.index); alts.set(k, g); alts.set(sg.index, g); });
  for (const g of new Set(alts.values())) g.sort((a: any, b: number) => a - b);
  return { lines, segs, byKey, lineSegs, labels, order, realCount, virt, srcOf, copies, alts, partLbl, lineParts, prefixEnd, inhPart, secTracks, emptySec, ebar, ebarOf, marks, lblMarks, secVoice, secSet, tagAt, voiceLbl, noteOff, repOf, repSec, sameSec, joinPrev, unused, fin, withOf, mates, timeParts };
}
// The seg that holds the time of seg k: its own, or for a "[+]" line the one of the line it goes with.
const timeSeg = (md: TextModel, k: number) => md?.segs[k]?.with ?? k;
// The segs that light up with those in ks: whole groups. cur: lines the singer sings; oth: the group's other lines.
function groupLit(md: TextModel, ks: any[]) {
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
function groupTimes(list: Anchor[], md: TextModel, lost?: any) {
  if (!md.mates.size) return list;
  const mv: any[] = [], out: any[] = [];
  for (const a of list) (a.line! >= 0 && md.segs[segOf(a, md)]?.with != null ? mv : out).push(a);
  if (!mv.length) return list;
  for (const a of mv.sort(byT)) {
    if (a.via) continue;
    const hd = md.segs[md.segs[segOf(a, md)].with!], same = out.filter(x => (x.parts || '') === (a.parts || '') && segOf(x, md) === hd.index);
    if (!same.length) { const { id, ...b } = a; out.push({ ...b, line: hd.line, ch: hd.ch }); } else if (lost && !same.some(x => x.t === a.t)) lost.push(a.t);
  }
  return out.sort(byT);
}
// The same for the open song, all tracks. A time that is taken out stays as an unlinked time.
function tidyGroups(md: TextModel) {
  const { lv, sv } = viewsOf(piece); if (!lv || !md.mates.size) return false;
  const lost: any[] = [], was = viewAnchors(piece, lv), now = groupTimes(was, md, lost);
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
function trackInList(list: any[], t: Track) {
  if (!list || !t) return true;
  const lab = trackName(t).toLowerCase(), codes = trackParts(t);
  return list.some((x: string) => {
    if (x.toLowerCase() === lab) return true;
    const d = nameParts(x)[0]; if (!d) return false;
    return d.length === 2 ? codes.includes(d) || codes.includes(d[0]) : codes.some(c => c[0] === d);   // "B1": Bass 1 or a plain bass track
  });
}
// Practice view: the lines of sections that are not for the track playing now (labels included).
function offTrackLines(md: TextModel) {
  const out = new Set(); if (!md?.secTracks?.some(Boolean) || !pracLook() || !piece) return out;
  const t = piece.tracks.find(x => x.id === activeTrack); if (!t) return out;
  let hide = false;
  for (const li of md.order) { if (md.labels[li]) hide = !trackInList(md.secTracks[li], t); if (hide) out.add(li); }
  return out;
}
// Which line each timing shows at, walking forward through the song: a timing on a section that repeats goes to
// the next copy after the line shown before it, so the view never jumps back up to the first chorus.
// With a verse picked (fwd), the verse's lines are shown first and repeated sections follow on from them.
function routeSegs(an: any[], md: TextModel, fwd: any) {
  let sig = an.length; for (const a of an) sig += a.t * 1e-6 + (a.line || 0);
  if (md._rt && md._rt.an === an && md._rt.sig === sig && md._rt.fwd === fwd) return md._rt.r;
  // Groups: a repeated section with its copies, and a timed verse with the untimed verses sung to the same music.
  const groups = new Map(md.alts || []);
  const join = (x: number, y: number) => { const g = [...new Set([...(groups.get(x) || [x]), ...(groups.get(y) || [y])])].sort((p_, q) => p_ - q); g.forEach(k => groups.set(k, g)); };
  for (const bl of verseInfo(md, an).blocks) {
    if (!bl.timed || !bl.alts.length) continue;
    for (const alt of bl.alts) bl.lines.forEach((li: number, j: string | number) => {
      const al = alt.lines[j]; if (al == null) return;
      const bs = md.lineSegs[li], as = md.lineSegs[al];
      bs.forEach((sg: Seg, k) => { if (as[k]) join(sg.index, as[k].index); });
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
function lineKind(line: string) {
  const key = String(line || '').trim(); if (key[0] !== '[' || !key.endsWith(']')) return null;
  if (kindCache.has(key)) return kindCache.get(key);
  if (kindCache.size > 5000) kindCache.clear();
  const r = readKind(key); kindCache.set(key, r); return r;
}
function readKind(line: string) {
  const toks: any = [...line.matchAll(/\[([^\[\]\n]+)\]/g)].map(m => ({ raw: m[0], s: m[1].trim() }));
  if (!toks.length || line.replace(/\[([^\[\]\n]+)\]/g, '').trim()) return null;
  let sec: any = null, voice: any = null, weak: any = null, strong = false, setOnly = true;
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
  const trail = toks.filter((t: any) => t !== sec && t !== voice).map((t: any) => t.raw).join(' ');
  if (sec) return { type: 'label', name: sec.name, raw: sec.raw, trail, voice: voice?.v || null };
  if (voice) return { type: 'voice', voice: voice.v, trail };
  return strong ? { type: 'marks', setOnly } : null;
}
// The voice tag among the directives a line of words starts with: {p, label, i, end, first}. It needs a space after "]"
// ("[A]men" stays free for a chord later).
function leadVoice(line: string) {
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
function leadWith(line: string) {
  if (!line.includes('[')) return false;
  const re = /\s*\[([^\[\]\n]+)\]/y; let m;
  while ((m = re.exec(line))) { const d = markOf(m[1]); if (d?.k === 'with') return true; if (!d && !voiceOf(m[1].trim())) return false; }
  return false;
}
