/* ---------- Fill the text from the PDF (Dan 2026-12-30) ----------
   What is known about the score goes into the text: the sections set on its bars, the words the PDF holds in the lyrics boxes, and
   the bars its lines are sung in. Where a bar begins, its number stands in the line ("Hark! the [#18] herald"), also inside a word
   ("re[#19]joice"); the first one gives the line its time (lineBarNums). Never a copy of a time, so a line follows its bars.
   - No words in the text yet: the text is written (writtenText).
   - Words from somewhere else: they stay as they are. Each line is looked up in the words of the score (matchedText) and only
     gets its bar numbers; sections the text doesn't name are added.
   Both are shown first (FillText.svelte) and change nothing until then. One step of Undo. */
/** at: the place in the whole score, system + how far across it. k: the bar (index in bars), -1 = not known. */
/** bars: where in the word (c: letters before it) a syllable of another bar starts; the first is the word's own. */
interface SungWord { s: string; at: number; sys: number; k: number; dash: boolean; bars?: { c: number; k: number }[] }
interface ScoreSection { at: number; k: number; name: string }
interface FillSource { sc: Score; bars: BarSpot[]; max: number; systems: { voices: string[][]; rows: { codes: string[]; verse: number; words: SungWord[] }[] }[]; voices: string[]; verses: number[]; secs: ScoreSection[]; words: number; scans: number; pages: number }
/** A bar number to put into a line, before the character ch of its text. */
interface FillMark { ch: number; n: number }
/** A line of the preview. had: it has its number already (marks: the ones it lacks). li: its line in the text there was (none: new).
    bar: the first bar in it. marks: all of them. from: where its words start. */
interface FillRow { marks?: FillMark[]; from?: number; kind: 'label' | 'line' | 'gap'; text: string; tag?: string; bar: number | null; state: '' | 'sure' | 'check' | 'none' | 'had'; li?: number; add?: boolean }
interface FillPlan { fresh: boolean; rows: FillRow[]; notes: string[] }

const fillable = () => !!viewsOf(piece).sv;
const hasWords = (md: TextModel | null) => !!md?.segs.some(sg => !sg.empty);

/* ---------- What the score holds ---------- */
async function scorePages(sc: Score) {
  const out: { n: number; src: { doc: any; n: number; key: string } | null }[] = []; let p = 0;
  for (const it of scoreFiles(sc)) {
    const m = isPdfFile(it) ? await idb.get('media', it.id) : null;
    if (!m) { for (let i = 0; i < (isPdfFile(it) ? it.pages || 1 : 1); i++) out.push({ n: p++, src: null }); continue; }
    const doc = await pdfDocOf(m); for (let i = 0; i < doc.numPages; i++) out.push({ n: p++, src: { doc, n: i + 1, key: m.id + ':' + (i + 1) } });
  }
  return out;
}
// Codes of the voices of a row; the text has no tag for a mezzo or a baritone of its own.
const rowCodes = (p: Parts) => !p ? [] : (/[^SATB]/.test(p) ? p.split(' ') : [...p]).map(c => c === 'AM' ? 'A' : c === 'BR' ? 'B' : c);
async function readScore(sc: Score, step: (i: number, of: number) => Promise<boolean>): Promise<FillSource | null> {
  const bars = barLine(sc), at = new Map(bars.map((b, k): [string, number] => [`${b.n}:${b.si}:${b.i}`, k])), found = scoreBars(sc);
  const pages = await scorePages(sc), out: FillSource = { sc, bars, max: found.max, systems: [], voices: [], verses: [], secs: [], words: 0, scans: 0, pages: pages.length };
  const place = new Map<string, number>(), codes = new Set<string>(), full = new Set<string>();
  for (const [i, { n, src }] of pages.entries()) {
    if (!await step(i, pages.length)) return null;
    const list = pageSystems(sc, n), as = sameSystems(sc, n), base = out.systems.length;
    // Staves taken for systems of their own that are one (sameSystems) share its place.
    list.forEach((sy, si) => { place.set(n + ':' + si, base + si); out.systems.push({ voices: sy.staves.map(s => [...ownP(s)]), rows: [] }); for (const c of sysParts(sy)) full.add(c); });
    if (!list.length) continue;
    if (!src) { out.scans++; continue; }
    const r = await readLyrics(n, sc, src); if (r.picture) out.scans++; out.words += r.words;
    for (const s of r.systems) {
      const si = list.indexOf(s.sy), b = s.sy.bars, sys = base + as[si]; if (si < 0) continue;
      for (const row of s.rows) {
        const cs = rowCodes(row.parts); cs.forEach(c => codes.add(c));
        out.systems[sys].rows.push({ codes: cs, verse: row.verse, words: row.toks.flatMap(t => {
          const x = (t.l + t.r) / 2 / r.W, i = b && b.length > 1 ? Math.min(b.length - 2, Math.max(0, b.findLastIndex(v => v <= x))) : -1, k = i < 0 ? -1 : at.get(`${n}:${as[si]}:${i}`) ?? -1, w = t.s.replace(/[[\]|]/g, '');
          return w ? [{ s: w, at: sys + Math.min(0.999, Math.max(0, x)), sys, k: k >= 0 && bars[k].num > found.max ? -1 : k, dash: t.dash }] : [];
        }) });
      }
    }
  }
  for (const s of barSections(sc)) { const sys = place.get(s.n + ':' + s.si), k = at.get(`${s.n}:${s.si}:${s.i}`); if (sys != null && k != null) out.secs.push({ at: sys + (s.i ? bars[k].x0 - 0.03 : 0), k, name: s.s }); }
  // Where a voice is divided anywhere (S1), words for S are for all its divisions.
  const divs = (c: string) => { const l = [...codes].filter(x => x.length > 1 && x[0] === c); return !l.length ? [c] : [...new Set([...l, c + '1', c + '2'])]; };
  for (const sy of out.systems) for (const r of sy.rows) r.codes = r.codes.flatMap(c => c.length > 1 ? [c] : divs(c));
  if (codes.size) for (const c of codes) full.add(c[0]);
  out.voices = codes.size ? sortParts([...full].flatMap(divs)) : [''];
  out.verses = [...new Set(out.systems.flatMap(s => s.rows.map(r => r.verse)))].filter(Boolean).sort((a, b) => a - b);
  return out;
}
/* The words one voice sings in one verse, in order, with syllables joined, also from one system to the next. In a bar without words
   of its own, a voice sings those of the voice it shares its staff with, as the lyrics light up in practice (lyricBands); a bar
   without words for the verse has those of all verses (no number). */
function sungBy(src: FillSource, voice: string, verse: number): SungWord[] {
  const out: SungWord[] = [], barsOf = (r: { words: SungWord[] }) => new Set(r.words.map(w => w.k));
  let open = false;
  for (const sy of src.systems) {
    const ok = sy.rows.filter(r => !r.verse || r.verse === verse), own = ok.filter(r => !voice || !r.codes.length || r.codes.includes(voice));
    const mates = voice ? sy.voices.find(v => v.includes(voice[0])) || [] : [], near = ok.filter(r => !own.includes(r) && r.codes.some(c => mates.includes(c[0])));
    const take = new Map<number, typeof ok[0][]>();
    for (const l of [own.filter(r => r.verse), own.filter(r => !r.verse), near.filter(r => r.verse), near.filter(r => !r.verse)]) {
      const now = new Map<number, typeof ok[0][]>(); for (const r of l) for (const k of barsOf(r)) if (!take.has(k)) now.set(k, [...(now.get(k) || []), r]);
      for (const [k, rs] of now) take.set(k, rs);
    }
    const words = [...take].flatMap(([k, rs]) => rs.flatMap(r => r.words.filter(w => w.k === k))).sort((a, b) => a.at - b.at);
    for (const w of words) {
      const last = out.at(-1);
      if (open && last && w.sys - last.sys <= 1) { if (w.k >= 0 && w.k !== last.bars!.at(-1)?.k) last.bars!.push({ c: last.s.length, k: w.k }); last.s += w.s; }
      else out.push({ ...w, bars: w.k >= 0 ? [{ c: 0, k: w.k }] : [] });
      open = w.dash;
    }
  }
  return out;
}

/* ---------- The words as lines ---------- */
const ENDS = /[.!?;:…]["'”’»«)]*$/, COMMA = /,["'”’»«)]*$/;
// Lines end where the punctuation says so, or where nothing is sung for two bars; a line never ends in the bar it starts in, since
// two lines would then have the same time. Words without punctuation, and very long lines, are cut where a new system starts.
function phraseCuts(ws: SungWord[]) {
  const cuts = new Set<number>(), marks = ws.filter(w => ENDS.test(w.s) || COMMA.test(w.s)).length, plain = marks < ws.length / 25; let s = 0;
  const cut = (i: number) => { cuts.add(i); s = i; };
  for (let i = 1; i < ws.length; i++) {
    const p = ws[i - 1], w = ws[i], rest = w.k >= 0 && p.k >= 0 && w.k - p.k > 2; if (rest) { cut(i); continue; }
    if (w.k >= 0 ? w.k === ws[s].k : i - s < 3) continue;
    if (ENDS.test(p.s)) { cut(i); continue; }
    if (COMMA.test(p.s) && i - s >= 4) { let e = i; while (e < ws.length - 1 && !ENDS.test(ws[e].s) && !COMMA.test(ws[e].s)) e++; if (e - i >= 2) cut(i); continue; }
    if (plain && w.sys !== p.sys && i - s >= 2 && ws.length - i >= 2) cut(i);
  }
  const all = [0, ...cuts, ws.length].sort((a, b) => a - b);
  all.slice(1).forEach((e, j) => { let a = all[j]; for (let i = a + 3; i <= e - 3; i++) if (e - a > 10 && ws[i].sys !== ws[i - 1].sys && ws[i].k !== ws[a].k) { cuts.add(i); a = i; } });
  return cuts;
}
// Where a section's words start: at its bar, or a few words before it where a line begins in the bar before (a pickup).
function sectionStarts(src: { secs: ScoreSection[] }, ws: SungWord[], cuts: Set<number>) {
  return src.secs.map(sec => {
    const i = ws.findIndex(w => w.k >= 0 ? w.k >= sec.k : w.at >= sec.at); if (i < 0) return ws.length;
    if (ws[i].k > sec.k + 1) return i;
    for (let j = i; j > 0 && j > i - 5 && (j === i || ws[j].k === sec.k - 1); j--) if (cuts.has(j) || ENDS.test(ws[j - 1].s) || COMMA.test(ws[j - 1].s)) return j;
    return i;
  });
}
const FOLD: Record<string, string> = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l' };
const plainLetters = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßæœøł]/g, c => FOLD[c]).replace(/[^\p{L}\p{N}]/gu, '');
// Voices as a tag of the text: "" = everyone.
function voiceTag(codes: string[], all: string[]) {
  if (all.every(v => codes.includes(v))) return '';
  return [...'SATB'].flatMap(b => { const mine = codes.filter(c => c[0] === b), of = all.filter(c => c[0] === b); return !mine.length ? [] : mine.length === of.length ? [b] : mine; }).join('+');
}
// Where bars begin in the words a to e (not included) of what a voice sings: w = word, c = letters of it before the bar. A line that
// starts in the bar the words before it end in gets its first number at the next bar; when no other bar begins in it, that one.
function barStarts(ws: SungWord[], a: number, e: number) {
  const out: { w: number; c: number; k: number }[] = []; let k = ws[a - 1]?.bars?.at(-1)?.k ?? -1;
  for (let w = a; w < e; w++) for (const b of ws[w].bars || []) if (b.k !== k) { out.push({ w, c: b.c, k: b.k }); k = b.k; }
  return out.length || !(ws[a].k >= 0) ? out : [{ w: a, c: 0, k: ws[a].k }];
}
interface FillLine { ws: SungWord[]; codes: string[]; starts: ReturnType<typeof barStarts> }
// The lines of one section in one verse: voices with the same words in the same bar share a line.
function sectionLines(src: FillSource, i: number, verse: number, sung: (v: string, n: number) => { ws: SungWord[]; cuts: Set<number>; from: number[] }): FillLine[] {
  const out = new Map<string, FillLine>();
  for (const v of src.voices) {
    const { ws, cuts, from } = sung(v, verse), a = i < 0 ? 0 : from[i], e = Math.min(...from.slice(i + 1), ws.length);
    for (let s = a, j = a + 1; j <= e; j++) if (j === e || cuts.has(j)) {
      const from0 = s, l = ws.slice(s, j), key = plainLetters(l.map(w => w.s).join('')) + '|' + (l[0].k >= 0 ? l[0].k : l[0].sys); s = j; if (key[0] === '|') continue;
      const o = out.get(key); if (o) o.codes.push(v); else out.set(key, { ws: l, codes: [v], starts: barStarts(ws, from0, j).map(b => ({ ...b, w: b.w - from0 })) });
    }
  }
  return [...out.values()].sort((x, y) => (x.ws[0].k - y.ws[0].k) || (src.voices.indexOf(x.codes[0]) - src.voices.indexOf(y.codes[0])) || x.ws[0].at - y.ws[0].at);
}
// Sections as they go into the text: the ones set on the bars, and what comes before the first. multi: the verses printed under
// the same notes there; sectionless scores get Verse 1, 2 … from them, and a Chorus where the words of all verses follow.
function fillSections(src: FillSource) {
  const secs = src.secs.slice(), rows = src.systems.flatMap(s => s.rows), span = (i: number) => [i < 0 ? -1 : secs[i].at, secs[i + 1]?.at ?? Infinity];
  const inside = (r: { words: SungWord[] }, [a, b]: number[]) => r.words.filter(w => w.at >= a && w.at < b).length;
  const versesIn = (i: number) => [...new Set(rows.filter(r => r.verse && inside(r, span(i)) > 1).map(r => r.verse))].sort((a, b) => a - b);
  if (versesIn(-1).length > 1) {
    const sp = span(-1), last = Math.max(...rows.filter(r => r.verse).flatMap(r => r.words.map(w => w.at)).filter(x => x < sp[1])), tail = rows.filter(r => !r.verse).flatMap(r => r.words).filter(w => w.at > last && w.at < sp[1]).sort((a, b) => a.at - b.at);
    if (tail.length >= 8 && tail[0].k >= 0) secs.unshift({ at: tail[0].at, k: tail[0].k, name: sectionWord('chorus') });
  }
  return { secs, versesIn };
}
const sectionWord = (id: string) => { const x = PPI.sections.find((y: any) => y.id === id); return x ? x[PPI.lang] || x.en : id; };
// "Verse 1" with three verses under it: Verse 1, Verse 2, Verse 3. A rehearsal letter stays on the first one.
function verseLabel(name: string, verse: number) {
  if (!verse) return name && '[' + name + ']';
  const s = name ? seriesName(name) : null, id = name ? secInfo(name).id : 'verse';
  if (name && !s) return `[${sectionWord('verse')} ${verse}]` + (verse === 1 ? ` [${name}]` : '');
  return '[' + (s && id === 'verse' ? seriesText({ ...s, n: verse, letter: '' }) : s ? s.base + ' ' + verse : sectionWord('verse') + ' ' + verse) + ']';
}
// What each voice sings in each verse, cut into lines. Verses under the same notes are cut at the same places: where at least half of
// them have a cut, if a word starts there. So they get as many lines, and "Deity," doesn't end one when the others go on.
const sungCache = (src: FillSource & { secs: ScoreSection[] }) => {
  type Sung = { ws: SungWord[]; cuts: Set<number>; from: number[] };
  const kept = new Map<string, Map<number, Sung>>(), near = (ws: SungWord[], at: number) => { let i = -1; ws.forEach((w, j) => { if (j && Math.abs(w.at - at) < 0.035 && (i < 0 || Math.abs(w.at - at) < Math.abs(ws[i].at - at))) i = j; }); return i; };
  return (v: string, n: number): Sung => {
    let o = kept.get(v);
    if (!o) {
      const all = (src.verses.length ? src.verses : [n]).map(verse => { const ws = sungBy(src, v, verse); return { verse, ws, cuts: phraseCuts(ws) }; }), spots: number[][] = [];
      for (const x of all) for (const i of x.cuts) { const at = x.ws[i].at, l = spots.find(p => Math.abs(p[0] - at) < 0.035); if (l) l.push(at); else spots.push([at]); }
      kept.set(v, o = new Map(all.map(({ verse, ws, cuts }): [number, Sung] => {
        const both = new Set(spots.flatMap(p => { const i = near(ws, p[0]); if (i < 0) return []; const here = all.filter(x => near(x.ws, p[0]) >= 0).length; return p.length * 2 >= here ? [i] : []; }));
        let k = ws[0]?.k; const c = all.length > 1 ? new Set([...both].sort((x, y) => x - y).filter(i => ws[i].k < 0 || (ws[i].k !== k && ((k = ws[i].k), true)))) : cuts; return [verse, { ws, cuts: c, from: sectionStarts(src, ws, c) }];
      })));
    }
    return o.get(n) || o.values().next().value!;
  };
};
/* The text of a score, section by section. A run of sections with verses under the same notes, with the chorus after it, is sung
   once for each verse: Verse 1, Chorus, Verse 2, Chorus. The chorus is written once; "[Chorus]" alone repeats it. */
function writtenText(src: FillSource): FillRow[] {
  const { secs, versesIn } = fillSections(src), all = { ...src, secs }, sung = sungCache(all), rows: FillRow[] = [];
  const num = (k: number) => k >= 0 ? src.bars[k].num : null;
  const block = (i: number, verse: number, again: boolean) => {
    const name = i < 0 ? '' : secs[i].name, label = verseLabel(name, versesIn(i).length > 1 ? verse : 0), lines = again ? [] : sectionLines(all, i, verse || versesIn(i)[0] || 1, sung);
    if (!label && !lines.length) return;
    if (rows.length) rows.push({ kind: 'gap', text: '', bar: null, state: '' });
    if (label) rows.push({ kind: 'label', text: label, bar: null, state: '' });
    if (again) return;
    if (!lines.length) { rows.push({ kind: 'line', text: '', bar: num(secs[i].k), state: 'sure' }); return; }   // a section without words: a dash at its bar
    for (const l of lines) {
      const at: number[] = []; let n = 0; for (const w of l.ws) { at.push(n); n += w.s.length + 1; }
      const marks = l.starts.map(b => ({ ch: at[b.w] + b.c, n: src.bars[b.k].num }));
      rows.push({ kind: 'line', text: l.ws.map(w => w.s).join(' '), tag: voiceTag(l.codes, src.voices), bar: marks[0]?.n ?? null, marks, from: 0, state: marks.length ? 'sure' : 'none' });
    }
  };
  const isChorus = (i: number) => secInfo(secs[i].name).id === 'chorus';
  for (let i = -1; i < secs.length; i++) {
    if (versesIn(i).length < 2) { block(i, 0, false); continue; }
    let e = i + 1; while (e < secs.length && versesIn(e).length > 1) e++;
    if (e < secs.length && isChorus(e)) e++;
    const run = Array.from({ length: e - i }, (_, j) => i + j), vs = [...new Set(run.flatMap(versesIn))].sort((a, b) => a - b);
    vs.forEach((v, n) => run.forEach(j => { const many = versesIn(j).length > 1; if (!many) block(j, 0, n > 0); else if (versesIn(j).includes(v)) block(j, v, false); }));
    i = e - 1;
  }
  return rows;
}
// The numbers a row puts into its line. A bar typed in the preview stands alone, at the start: the places found belong to another bar.
const rowMarks = (r: FillRow): FillMark[] => r.kind !== 'line' ? [] : r.marks?.length && (r.state === 'had' || r.bar === r.marks[0].n) ? r.marks : r.bar != null && r.state !== 'had' ? [{ ch: r.from || 0, n: r.bar }] : [];
// "[#18] " before a word, "[#18]" inside one.
const markText = (text: string, m: FillMark) => `[#${m.n}]` + (text && (!m.ch || m.ch === text.length || /\s/.test(text[m.ch - 1])) ? ' ' : '');
const withMarks = (r: FillRow) => { let out = '', at = 0; for (const m of rowMarks(r)) { out += r.text.slice(at, m.ch) + markText(r.text, m); at = m.ch; } return out + r.text.slice(at); };
// The rows as the lines of a text. base: the text there was, whose lines (li) only get their numbers. Lines keep their voices: one that
// would take over others from the lines above it, or from the verse before, gets its own tag ([All] for everyone).
function rowLines(rows: FillRow[], base: TextModel | null) {
  const line = (r: FillRow, tag = r.tag) => r.kind !== 'line' ? r.text : (tag ? `[${tag}] ` : '') + withMarks(r);
  const lines = rows.map(r => line(r)), got = lyricModel({ text: lines.join('\n'), breaks: [] }).lineParts, all = (p: Parts | null | undefined) => !p || p === 'SATB' ? '' : p;
  rows.forEach((r, i) => { if (r.kind !== 'line' || !r.text) return; const v = all(r.li != null ? base!.lineParts[r.li] : partsOf(r.tag || '')); if (all(got[i]) !== v) lines[i] = line(r, r.li != null && base!.voiceLbl[r.li] || partsLabel(v)); });
  return lines;
}

/* ---------- Words from somewhere else ---------- */
// Where the letters of a line are found in what a voice sings, small differences allowed (Sellers): the best ends, each with where it
// starts and how much of the line fits (0 to 1).
interface FillFind { w0: number; w1: number; fit: number }
function findLine(pat: string, txt: string, wordAt: Int32Array): FillFind[] {
  const n = pat.length, m = txt.length, d = new Uint16Array(n + 1), from = new Int32Array(n + 1), ends: { j: number; a: number; d: number }[] = [], most = Math.floor(n * 0.45);
  for (let i = 0; i <= n; i++) d[i] = i;
  for (let j = 1; j <= m; j++) {
    let diag = d[0], df = from[0]; d[0] = 0; from[0] = j;
    for (let i = 1; i <= n; i++) {
      const up = d[i], uf = from[i], sub = diag + (pat.charCodeAt(i - 1) === txt.charCodeAt(j - 1) ? 0 : 1); let v = sub, f = df;
      if (up + 1 < v) { v = up + 1; f = uf; } if (d[i - 1] + 1 < v) { v = d[i - 1] + 1; f = from[i - 1]; }
      diag = up; df = uf; d[i] = v; from[i] = f;
    }
    if (d[n] <= most) ends.push({ j, a: from[n], d: d[n] });
  }
  const out: { a: number; j: number; d: number }[] = [];
  for (const e of ends.sort((x, y) => x.d - y.d || (y.j - y.a) - (x.j - x.a))) { if (out.length > 7) break; if (!out.some(o => e.a < o.j && o.a < e.j)) out.push(e); }
  return out.map(e => {
    let w0 = wordAt[Math.min(e.a, m - 1)]; const w1 = wordAt[e.j - 1];
    // Starting in the last letters of a word: the line begins with the next one.
    if (e.a > 0 && wordAt[e.a - 1] === w0 && w0 < w1) { let r = e.a, s = e.a; while (r < m && wordAt[r] === w0) r++; while (s > 0 && wordAt[s - 1] === w0) s--; if (r - e.a <= (r - s) / 2) w0++; }
    // "With angelic" for "With th’angelic": the word before is the one the line begins with.
    if (w0 > 0) { const word = (w: number) => { const i = wordAt.indexOf(w), j = wordAt.lastIndexOf(w); return i < 0 ? '' : txt.slice(i, j + 1); }, b = word(w0 - 1); if (b.length > 1 && pat.startsWith(b) && !pat.startsWith(word(w0))) w0--; }
    return { w0, w1, fit: 1 - e.d / n };
  });
}
/* Where the bars that begin in a line's words (starts, in what is sung) stand in the line as it is written: its letters are laid
   beside the sung ones, with the fewest differences. from: where the line's words start. */
function placeMarks(raw: string, from: number, ws: SungWord[], w0: number, w1: number, starts: ReturnType<typeof barStarts>, num: (k: number) => number | null): FillMark[] {
  const A: { x: string; ch: number }[] = [], B: { x: string; w: number; c: number }[] = [], text = raw.replace(MARK_RE, (all, inner) => markOf(inner) ? ' '.repeat(all.length) : all);
  for (let i = from; i < text.length; i++) for (const x of plainLetters(text[i])) A.push({ x, ch: i });
  for (let w = w0; w <= w1; w++) for (let c = 0; c < ws[w].s.length; c++) for (const x of plainLetters(ws[w].s[c])) B.push({ x, w, c });
  const n = A.length, m = B.length, D = Array.from({ length: n + 1 }, (_, i) => { const d = new Uint16Array(m + 1); d[0] = i; if (!i) for (let j = 1; j <= m; j++) d[j] = j; return d; });
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + (A[i - 1].x === B[j - 1].x ? 0 : 1), D[i - 1][j] + 1, D[i][j - 1] + 1);
  const at = Array<number>(m).fill(-1);   // the written letter for every sung one
  for (let i = n, j = m; i && j;) { if (D[i][j] === D[i - 1][j - 1] + (A[i - 1].x === B[j - 1].x ? 0 : 1)) at[--j] = --i; else if (D[i][j] === D[i - 1][j] + 1) i--; else j--; }
  const out: FillMark[] = [], wordAt = (ch: number) => { while (ch > from && !/\s/.test(text[ch - 1])) ch--; return ch; };
  starts.forEach((b, h) => {
    let j = B.findIndex(x => x.w > b.w || (x.w === b.w && x.c >= b.c)); while (j >= 0 && j < m && at[j] < 0) j++;
    const nr = num(b.k); if (j < 0 || j >= m || nr == null) return;
    const i = at[j], ch = A[i].ch, start = wordAt(ch), to = !h && b.w === w0 && !b.c ? from : !b.c || !i || A[i - 1].ch < start ? start : ch;
    // Words the line leaves out: the bars they start would stand at one place, the last one is right.
    if (out.length && out.at(-1)!.ch >= to) out.pop(); out.push({ ch: to, n: nr });
  });
  return out;
}
interface FillPick { ws: SungWord[]; w0: number; w1: number; verse: number; codes: string[]; a: SungWord; e: SungWord; fit: number; sec: number }
// The row of the preview for every line of the text, and the sections it doesn't name yet.
function matchedText(src: FillSource, md: TextModel): FillRow[] {
  const sung = sungCache(src), streams = new Map<string, { verse: number; codes: string[]; ws: SungWord[]; from: number[]; txt: string; at: Int32Array }>(), { versesIn } = fillSections(src);
  for (const verse of src.verses.length ? src.verses : [0]) for (const v of src.voices) {
    const { ws, from } = sung(v, verse), parts = ws.map(w => plainLetters(w.s)), txt = parts.join(''), key = txt + '|' + ws.map(w => w.k).join(); if (!txt) continue;
    const o = streams.get(key); if (o) { if (!o.codes.includes(v)) o.codes.push(v); continue; }
    streams.set(key, { verse, codes: [v], ws, from, txt, at: Int32Array.from(parts.flatMap((p, i) => Array(p.length).fill(i))) });
  }
  // The lines of words, and the section each stands in.
  const L: { li: number; sg: Seg; pat: string; name: string; had: number | null; picks: (FillPick | null)[] }[] = [], typed = new Map(lineBarNums(md).map(b => [b.seg, b.n])), real = md.lines.slice(0, md.realCount); let name = '';
  real.forEach((_, li) => {
    if (md.labels[li]) { name = md.labels[li]; return; }
    const sg = md.lineSegs[li]?.[0]; if (!sg || sg.empty || sg.with != null) return;
    const pat = plainLetters(md.lineSegs[li].map(x => x.text || '').join(' ')).slice(0, 160); L.push({ li, sg, pat, name, had: typed.get(sg.index) ?? null, picks: [null] });
  });
  const secOf = (st: { from: number[] }, w: number) => st.from.findLastIndex(f => f <= w);
  for (const l of L) {
    if (l.pat.length < 2) continue;
    const seen = new Map<string, FillPick>();
    for (const st of streams.values()) for (const f of findLine(l.pat, st.txt, st.at)) {
      const p: FillPick = { ws: st.ws, w0: f.w0, w1: f.w1, verse: st.verse, codes: st.codes, a: st.ws[f.w0], e: st.ws[f.w1], fit: f.fit, sec: secOf(st, f.w0) }, key = p.a.at.toFixed(3) + '|' + (versesIn(p.sec).length > 1 ? p.verse : 0), o = seen.get(key);
      if (!o || o.fit < p.fit) seen.set(key, { ...p, codes: [...new Set([...p.codes, ...(o?.codes || [])])] }); else o.codes = [...new Set([...o.codes, ...p.codes])];
    }
    l.picks.push(...[...seen.values()].sort((a, b) => b.fit - a.fit).slice(0, 12));
  }
  const startsOf = (p: FillPick) => barStarts(p.ws, p.w0, p.w1 + 1), isHad = (l: typeof L[0], p: FillPick) => l.had != null && [p.a.k, startsOf(p)[0]?.k].some(k => k >= 0 && src.bars[k].num === l.had);
  // The best way through all lines: how well each fits, and that the song goes on from one line to the next.
  const next = (p: FillPick, q: FillPick) => q.a.at >= p.a.at - 0.02 && (q.a.k >= 0 && p.e.k >= 0 ? q.a.k - p.e.k <= 3 : q.a.sys - p.e.sys <= 1);
  const disp = (s: string) => secInfo(s).disp.toLowerCase(), own = (l: typeof L[0], p: FillPick) => {
    let v = (p.fit - 0.5) * 2 + Math.min(1, l.pat.length / 20) * 0.5; const parts = md.lineParts[l.li], num = l.name ? seriesName(l.name) : null;
    if (parts && src.voices[0]) v += p.codes.some(c => parts.includes(c[0])) ? 0.15 : -0.5;
    if (l.name && p.sec >= 0 && disp(src.secs[p.sec].name) === disp(l.name)) v += 0.4;
    if (num?.n && secInfo(l.name).id === 'verse' && versesIn(p.sec).length > 1) v += num.n === p.verse ? 0.4 : -0.2;
    if (isHad(l, p)) v += 1;
    return v;
  };
  const score: number[][] = [], back: number[][] = [];
  L.forEach((l, i) => { score[i] = []; back[i] = []; l.picks.forEach((q, j) => {
    let best = 0, from = -1;
    if (i) { best = -Infinity; L[i - 1].picks.forEach((p, h) => { const step = !p || !q ? 0 : next(p, q) ? 0.6 + (p.verse === q.verse ? 0.05 : 0) : q.a.at >= p.a.at ? (p.verse === q.verse ? 0.05 : 0) : -0.15, v = score[i - 1][h] + step; if (v > best) { best = v; from = h; } }); }
    score[i][j] = best + (q ? own(l, q) : 0); back[i][j] = from;
  }); });
  const got: (FillPick | null)[] = []; for (let i = L.length - 1, j = L.length ? score[i].indexOf(Math.max(...score[i])) : 0; i >= 0; j = back[i][j], i--) got[i] = L[i].picks[j];
  // Sure: nearly all of it is there, and either nowhere else, or it goes on from a line beside it.
  const sure = (i: number) => {
    const p = got[i]!, l = L[i], joined = (got[i - 1] && next(got[i - 1]!, p)) || (got[i + 1] && next(p, got[i + 1]!)), other = l.picks.some(q => q && q !== p && q.fit > p.fit - 0.06 && q.a.k !== p.a.k);
    return p.fit >= 0.8 && (joined || (!other && l.pat.length >= 6)) && p.a.k >= 0;
  };
  // Sections by their name, in order: for scans, and for a first line that wasn't found.
  const used = new Map<string, number>(), named = new Map<number, ScoreSection>();
  real.forEach((_, li) => { const s = md.labels[li]; if (!s) return; const d = disp(s), all = src.secs.filter(x => disp(x.name) === d), n = used.get(d) || 0; if (all[n]) named.set(li, all[n]); used.set(d, n + 1); });
  const rows: FillRow[] = [], byLine = new Map(L.map((l, i) => [l.li, i])), num = (k: number) => k >= 0 ? src.bars[k].num : null;
  let label = -1, first = false, last: { sec: number; verse: number } | null = null, fresh = false;
  real.forEach((raw, li) => {
    if (md.labels[li]) {
      label = li; first = fresh = true; rows.push({ kind: 'label', text: raw, bar: null, state: '', li });
      const s = named.get(li); if (s && md.emptySec.has(li) && !lineBarNums(md).some(b => b.seg === md.lineSegs[li][0].index) && num(s.k) != null) rows.push({ kind: 'line', text: '', bar: num(s.k), state: 'sure', add: true });
      return;
    }
    const i = byLine.get(li); if (i == null) { rows.push({ kind: 'gap', text: raw, bar: null, state: '', li }); return; }
    const l = L[i], p = got[i], ok = !!p && sure(i), here = p && ok ? { sec: p.sec, verse: versesIn(p.sec).length > 1 ? p.verse : 0 } : null;
    // A section the text doesn't name: where its lines begin, on from the ones before or in the next verse.
    if (here && here.sec >= 0 && !fresh && (!last || here.verse !== last.verse || here.sec > last.sec) && (last || !rows.some(r => r.kind === 'label'))) {
      const s = verseLabel(src.secs[here.sec].name, here.verse);
      if (rows.some(r => r.text.trim()) && rows.at(-1)!.text.trim()) rows.push({ kind: 'gap', text: '', bar: null, state: '', add: true });
      rows.push({ kind: 'label', text: s, bar: null, state: '', add: true });
    }
    if (here) last = here;
    const nm = first && !p ? named.get(label) : null; first = fresh = false;
    const from = l.sg.ch, marks = p && (l.had == null || (ok && isHad(l, p))) ? placeMarks(raw, from, p.ws, p.w0, p.w1, startsOf(p), num) : [];
    // A line that has a number gets the ones it lacks.
    const there = new Set([...raw.matchAll(MARK_RE)].map(x => markOf(x[1])).filter(d => d?.k === 'bar').map(d => parseInt(d!.text, 10))), more = l.had == null ? marks : marks.filter(x => !there.has(x.n));
    const bar = l.had ?? marks[0]?.n ?? (p ? num(p.a.k) : nm ? num(nm.k) : null);
    rows.push({ kind: 'line', text: raw, bar, marks: more, from, state: l.had != null ? 'had' : bar == null ? 'none' : ok || nm ? 'sure' : 'check', li });
  });
  return rows;
}

/* ---------- The preview, and writing it ---------- */
// null = the song was closed meanwhile.
async function fillPlan(step: (i: number, of: number) => void): Promise<FillPlan | null> {
  const id = piece.id, { lv, sv } = viewsOf(piece), md = lv ? lyricModel(lv.score) : null, fresh = !hasWords(md);
  const src = await readScore(sv!.score, async (i, of) => {
    if (piece?.id !== id) return false; step(i, of);
    await new Promise<void>(ok => setTimeout(ok, 0)); return true;   // the message shows, and the app stays usable
  });
  if (!src || piece?.id !== id) return null;
  if (fresh && md) for (const [li, s] of md.labels.entries()) {   // sections the text has without words, where their bar is known
    const sg = s && md.lineSegs[li]?.[0]; if (!sg) continue;
    const n = lineBarNums(md).find(b => b.seg === sg.index)?.n, mp = linkMaps(sv!, lv!.score, md), q = mp.jumps.has(sg.index) ? sv!.score.points?.[mp.segPt[sg.index]] : null, sy = q && systemAt(src.sc, q.page, q.pt[1], q.pt[0]);
    const no = n ?? (sy && q ? barAtPoint(src.sc, q) : null), k = no == null || no > src.max ? -1 : src.bars.findIndex(b => b.num === no); if (k < 0 || src.secs.some(x => secInfo(x.name).disp === secInfo(s).disp || x.k === k)) continue;
    const b = src.bars[k], before = Object.keys(src.sc.systems || {}).map(Number).filter(p => p < b.n).reduce((sum, p) => sum + pageSystems(src.sc, p).length, 0);
    src.secs.push({ at: before + b.si + (b.i ? b.x0 - 0.03 : 0), k, name: s }); src.secs.sort((x, y) => x.at - y.at);
  }
  const rows = fresh ? writtenText(src) : matchedText(src, md!), notes: string[] = [];
  if (!src.bars.length) notes.push(tx('The bars of this score aren’t known yet. Find them first: tap the PDF, then Systems › Detect.'));
  else {
    if (!src.words) notes.push((src.scans ? tx('This PDF is a scan: it holds no words to read.') : tx('This PDF holds no lyrics as text.')) + ' ' + (fresh ? tx('Only the sections set on its bars can be filled in.') : tx('Only section names can be matched. Type the bar numbers of the other lines here or in the text.')));
    else if (src.scans) notes.push(txn('{n} pages are scans without words to read.', src.scans));
    if (!scoreBars(src.sc).all) notes.push(src.max ? tx('Bars are counted up to {n}. After it a system has no bars, so lines from there on get no number.', { n: src.max }) : tx('The first system has no bars, so lines get no number.'));
    if (!src.secs.length) notes.push(tx('No sections are set in the score. To add them, tap a bar on the Bars tab, then Section.'));
  }
  return { fresh, rows, notes };
}
// What a filled text is linked to: a line goes to the first point in its bar, or to none, then the bar's own time counts. Lines with
// a time, and points picked by hand, stay as they were (was: the point each line had, by seg of the new text).
function fillLinks(sv: View, md: TextModel, timed: Set<number>, was: Map<number, number>, picked: Map<number, number>) {
  const pts = sv.score.points || []; if (!pts.length) return null;
  const links = new Map<number, number>([...picked]), bars = scoreBars(sv.score), nums = lineBarNums(md), num = new Map(nums.map(b => [b.seg, b])), list = () => [...links].map(([k, p]) => ({ point: p + 1, line: md.segs[k].line, ch: md.segs[k].ch }));
  for (const sg of md.segs) {
    const k = sg.index; if (sg.fin || sg.with != null || links.has(k) || sg.line >= md.realCount) continue;
    const b = num.get(k), now = linkMaps(sv, { links: list() }, md).segPt[k], want = !b || timed.has(k) ? was.get(k) : bars.of.indexOf(detectedBar(b, nums, picked, bars));
    if (want != null && now !== want) links.set(k, want);
  }
  return list();
}
async function applyFill(plan: FillPlan) {
  if (rawTa?.isConnected || lyrDirty) commitLyricEdits();
  const { lv, sv } = viewsOf(piece), old = lv ? lyricModel(lv.score) : null, lines = rowLines(plan.rows, old), text = lines.join('\n'), n = plan.rows.filter(r => rowMarks(r).length).length;
  const map: number[] = old ? old.lines.slice(0, old.realCount).map(() => -1) : [];
  plan.rows.forEach((r, i) => { if (r.li != null) map[r.li] = i; });
  // Section names that were there without words: their time goes to where that section starts now.
  if (old && plan.fresh) { const at = new Set<number>(); old.labels.forEach((s, li) => { if (!s || li >= old.realCount) return; const i = plan.rows.findIndex((r, j) => r.kind === 'label' && !at.has(j) && secInfo(lineKind(r.text)?.name || '').disp === secInfo(s).disp); if (i >= 0) { at.add(i); map[li] = i; } }); }
  const breaks = (lv?.score.breaks || []).filter(([l]) => map[l] >= 0).map(([l, c]) => {
    // What was put in before the break; a number right at it goes with the words after it.
    const r = plan.rows[map[l]], put = rowMarks(r).map(m => ({ ch: m.ch, len: markText(r.text, m).length })), all = put.reduce((s, m) => s + m.len, 0);
    return [map[l], c + lines[map[l]].length - r.text.length - all + put.filter(m => m.ch < c).reduce((s, m) => s + m.len, 0)];
  });
  const md = lyricModel({ text, breaks }), segTo = (line: number, ch: number): Seg | undefined => {
    const to = map[line]; if (!(to >= 0)) return; const l = md.lineSegs[to] || [], j = Math.max(0, (old!.lineSegs[line] || []).findIndex(x => x.ch === ch));
    return l[Math.min(j, l.length - 1)] || (md.labels[to] ? md.segs.find(x => x.line > to && !md.labels.slice(to + 1, x.line + 1).some(Boolean)) : undefined);
  };
  const mv = <T extends { line?: number; ch?: number }>(a: T): T | null => {
    if (a.line == null || a.line === END_LINE) return { ...a };
    if (a.line >= old!.realCount) return moveVirt(a as any, old!, md, map) as T | null;
    const sg = segTo(a.line, a.ch!); return sg ? { ...a, line: sg.line, ch: sg.ch } : null;
  };
  const moved = (l: Anchor[] | undefined) => ownOnly(l).filter(a => !(plan.fresh && a.auto)).map(mv).filter(a => !!a);
  const an = lv ? moved(viewAnchors(piece, lv)) : [], was = new Map<number, number>(), picked = new Map<number, number>();
  if (lv && sv) { const mp = linkMaps(sv, lv.score, old!); for (const sg of old!.segs) { const a = sg.fin ? null : mv({ line: sg.line, ch: sg.ch }), k = a ? segOf(a, md) : -1; if (k < 0) continue; if (mp.segPt[sg.index] >= 0) was.set(k, mp.segPt[sg.index]); if (mp.jumps.has(sg.index)) picked.set(k, mp.jumps.get(sg.index)!); } }
  const links = sv ? fillLinks(sv, md, new Set(an.filter(a => a.line !== END_LINE).map(a => segOf(a, md))), was, picked) : null;
  const score: any = { ...(lv?.score || { kind: 'lyrics' }), text, breaks }; if (links) score.links = links;
  // Undo: over the text its own, over the PDF the one of the score tools.
  if (lv?.active) { undoStack.push(timesSnap({ s: { text: lv.score.text, breaks: lv.score.breaks || [], links: lv.score.links || null }, sets: storedSets().map(s => s.lyrics || null), now: text })); takeActive = false; syncUndoIco(); }
  else { pointsRedo = []; pointsUndo.push(JSON.stringify({ pts: points(), sel: selPoint, links: lv?.score.links, an: piece.anchors, aa: piece.alt?.anchors, loose: piece.loose, ly: textSnap(text) })); }
  if (!lv) clearStored('lyrics');
  else for (const st of storedSets()) if (st.lyrics) st.lyrics = moved(st.lyrics);
  if (lv?.active) { piece.score = score; piece.anchors = an; } else { piece.alt = { score, anchors: an }; piece.split = true; }
  vCache = null; altMd = null; opCache = {}; forgetTimes();
  if (lv?.active) { model = lyricModel(score); deriveLinked('sheet'); await savePiece(); rawTa = null; renderLyrics(); renderComp(); curIdx = -2; tick(); highlight(true); refreshGutter(); navSoon(); } else textBesideChanged();
  toast((plan.fresh ? txn('Text filled in: {n} lines.', plan.rows.filter(r => r.kind === 'line').length) : txn('{n} lines got their bar number.', n)) + ' ' + tx('Undo takes it back.'), 5000);
}
const fillSheet = () => { commitLyricEdits(); audio.pause(); showSheet(tx('Fill from PDF'), UI.FillText); };
$('#txFillBtn').addEventListener('click', fillSheet);
