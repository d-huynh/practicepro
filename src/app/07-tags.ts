/* ---------- Section names and bracket marks in the text ---------- */
// "[Verse 2]", "[Strophe 2]", "[Куплет 2]": a known section (PPI.sections in i18n.js), shown in the reader's language,
// with its own short form on the section tabs. "[Gloria = Gl]" names any section with its own short form.
const SEC_ALIASES = (() => {
  const L = PPI.sections || [], langs = [PPI.lang, 'en', ...Object.keys(PPI.langs)], out = [], seen = new Set();
  for (const lg of langs) for (const s of L) { const w = s[lg]; if (w && !seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push([w, s]); } }
  for (const s of L) for (const w of s.also || []) if (!seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push([w, s]); }
  return out;   // reader's language first: the first match wins
})();
const secCache = new Map();
function secInfo(label: string) {
  const key = String(label || ''); if (secCache.has(key)) return secCache.get(key);
  let raw = key.trim(), short = null;
  const eq = raw.match(/^(.*\S)\s*=\s*([^=]{1,8})$/); if (eq) { raw = eq[1].trim(); short = eq[2].trim(); }
  let id = null, rest = raw, word = null;
  const rh = raw.match(/^#\s*([A-Za-z]{1,2}\d{0,3})$/);
  if (rh) { const r = { id: 'rehearsal', name: raw, disp: rh[1], short: short || rh[1], stem: 'reh-' + rh[1].toLowerCase(), word: rh[1] }; secCache.set(key, r); return r; }
  const low = raw.toLowerCase();
  let best = null;
  for (const [w, s] of SEC_ALIASES) {
    const wl = w.toLowerCase(); if (!low.startsWith(wl)) continue;
    const nx = raw.charAt(w.length); if (nx && !/[\s\d.:#(–—-]/.test(nx)) continue;
    if (!best || w.length > best[0].length) best = [w, s];
  }
  if (best) { id = best[1].id; word = best[1][PPI.lang] || best[1].en; rest = raw.slice(best[0].length); }
  const num = (rest.match(/\d+/) || [''])[0];
  let disp = id ? word + rest : raw, value = '';
  // "[Pitch: D]", "[Ton: Dm]", "[Тон A4]": the note or chord to start on.
  if (id === 'pitch') { value = rest.replace(/^\s*[:\-–—]?\s*/, '').trim(); disp = word + (value ? ': ' + value : ''); if (!short) short = '♪' + (value.length <= 3 ? value : ''); }
  if (!short) short = id ? (best![1].short?.[PPI.lang] || best![1].short?.en || '') + num : raw.length <= 4 ? raw : raw.slice(0, 3) + '…';
  const r = { id, name: raw, disp, short, word, value, stem: id || raw.toLowerCase().replace(/[\d\s.:#-]+/g, '') };
  secCache.set(key, r); return r;
}
const labelDisp = (l: string) => l ? secInfo(l).disp : l;
// What a section header shows in practice: the name (a boxed letter for "[#A]", the note for Pitch), then its marks.
function sectBody(md: TextModel, li: number) {
  const si = secInfo(md.labels[li]), out = [];
  if (si.id === 'rehearsal') out.push(h('span', { class: 'reh' }, si.disp));
  else if (si.id === 'pitch') { out.push(si.word); if (si.value) out.push(' ', h('span', { class: 'pitchv' }, si.value)); }
  else out.push(si.disp);
  if (md.secVoice?.[li] != null) out.push(' ', partChip(md.secVoice[li], md.voiceLbl[li]));
  const tr = md.lblMarks?.[li];
  if (tr) { const sp = h('span', { class: 'strail' }); fillText(sp, tr, false, li, 0, false, null, noteOffAt(md, li)); if (sp.childNodes.length) out.push(' ', sp); }
  return out;
}
// Practice: the header of a section, with its dash row when it has no words. A starting note above words ("[Pitch: D]") that
// has a time lights up and can be tapped itself.
function sectRows(md: TextModel, li: number, els: HTMLElement[], anchors: Anchor[]) {
  const sg = md.lineSegs[li]?.[0], own = sg?.mark && anchors.some(a => a.line === li), body = sectBody(md, li);
  const box = own ? h('span', { class: 'seg mseg', 'data-i': sg.index }, ...body) : null; if (box) els[sg.index] = box;
  const hd = marginBars(h('div', { class: 'sect' }, ...(box ? [box] : body), md.secTracks[li] ? h('span', { class: 'sectfor' }, md.secTracks[li].join(', ')) : null));
  const er = md.ebar.has(li) || sg?.mark ? null : emptyRow(md, li, false, els);
  return er ? [hd, er] : [hd];
}
const secStem = (l: string) => secInfo(l).stem;
// Practice: a voice label on its own line, with the marks written beside it.
function partHead(md: TextModel, li: number) {
  const d = h('div', { class: 'sect plabel' + (md.virt.has(li) ? ' virt' : ''), 'data-p': md.partLbl[li] || 'all' }, partChip(md.partLbl[li], md.voiceLbl[li]));
  if (md.lblMarks[li]) { const sp = h('span', { class: 'strail' }); fillText(sp, md.lblMarks[li], false, li, 0, false, null, noteOffAt(md, li)); d.append(' ', sp); }
  return marginBars(d);
}
// Every directive is "[name: value]" (docs/tags.md). The names, in every language, are PPI.directives in i18n.js;
// what is typed stays as typed. Shortcuts leave the name out: a symbol ("[#17]" bar, "[#B]" mark, "[! …]" note, "[~ …]"
// direction, "[=]" same times) or a value that can only mean one thing ("[mf]", "[rit.]", "[T+B]"; see voiceOf).
// strong marks alone on a line are a mark line. The others ("[hum]", "[#A]", "[Pitch: D]") then name a section, so an
// older "[Hum]" on its own line stays one. Anything else in brackets stays as it is (chords later).
const DIR_NAMES = new Map(); for (const d of PPI.directives) for (const w of [...Object.keys(PPI.langs).map(l => d[l]), ...(d.also || [])]) if (w && !DIR_NAMES.has(w.toLowerCase())) DIR_NAMES.set(w.toLowerCase(), d.id);
const dirWord = (id: string) => { const d = PPI.directives.find((x: any) => x.id === id); return d[PPI.lang] || d.en; };
// "Note.de: text" -> {id: 'note', lang: 'de', v: 'text'}; null when the name is not a directive.
function dirName(s: string) {
  const m = s.match(/^([^:]{1,30}?)(?:\.([a-z]{2}))?\s*:\s*(\S[\s\S]*)$/i), id = m && DIR_NAMES.get(m[1].trim().toLowerCase());
  return id && (!m[2] || id === 'note') ? { id, lang: (m[2] || '').toLowerCase(), v: m[3].trim() } : null;
}
// Who sings: "T+B", "S1", "Bässe" or "Voice: T+B" -> {p, label}, else null.
function voiceOf(s: string) { const n = dirName(s); return n ? n.id === 'voice' ? voiceInfo(n.v) : null : voiceInfo(s); }
const SETTINGS = new Set(['same', 'last', 'short', 'tracks']);   // about the section, nothing to show in the text
const unseen = (k: string) => SETTINGS.has(k) || k === 'with';   // tags practice doesn't show
const trackNames = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
// A key without a colon ("[Key G]", "[Tonart Es-Dur]") has to be a real one: "[Keyboard solo]" is a section.
const KEY_RE = /^(?:[A-H](?:is|es|s|bb|b|♭|##|#|♯)?|(?:до|ре|мі|фа|соль|ля|сі)(?:[\s-]*(?:дієз|бемоль))?)(?:[\s-]*(?:flat|sharp))?(?:[\s-]*(?:m|min|minor|maj|major|moll|dur|мажор|мінор|dorian|phrygian|lydian|mixolydian|aeolian|dorisch|phrygisch|lydisch|mixolydisch))?$/i;
const DYN_RE = /^(?:p{1,3}|mp|mf|f{1,3}|sfz?|fp|sfp|rfz)$/;
const MARK_RE = /\[([^\[\]\n]{1,200})\]/g;
const DIR_WORDS = new Set(['slower', 'faster', 'softer', 'louder', 'softly', 'loud', 'hum', 'humming', 'a cappella', 'legato', 'staccato', 'marcato', 'rubato', 'unison', 'divisi', 'breathe',
  'langsamer', 'schneller', 'leiser', 'lauter', 'summen', 'gesummt', 'повільніше', 'швидше', 'тихіше', 'голосніше', 'з закритим ротом']);
const barMark = (n: string) => ({ k: 'bar', text: n, strong: true });
const rehMark = (n: string) => ({ k: 'reh', text: n, strong: false, title: tx('Rehearsal mark {name}', { name: n }) });
// "[Key: G]", "[Key: D minor]", "[Tonart: Es-Dur]", "[Тональність: A]": the key, or a key change where it comes later.
const keyMark = (x: string) => { const v = keyName(x); return { k: 'key', text: tx('Key: {key}', { key: v }), key: v, strong: true, title: tx('Key: {key}', { key: v }) }; };
// "[+]", "[Time: above]": this line shares the time of the line above it (see groups in lyricModel).
const withMark = () => ({ k: 'with', text: '', strong: true, title: tx('Same time as the line above') });
const sameMark = (x: string) => ({ k: 'same', text: '', from: x.trim(), strong: true, title: tx('Same times as {name}', { name: x.trim() || tx('the first one') }) });
const lastMark = (x: string) => { const m = x.trim().match(/^(?:(\d{1,3}(?:[.,]\d)?)\s*(?:s|sec|sek|с)?|off|aus|ні|0)$/iu); if (!m) return null; const n = m[1] ? parseFloat(m[1].replace(',', '.')) : 0; return { k: 'last', sec: n, text: '', strong: true, title: n ? tx('Play the last {n} s', { n }) : '' }; };
// The full form "[name: value]". null = the value doesn't fit the name (the bracket is then read as if it had no name).
function namedMark({ id, lang, v }: any) {
  let m;
  if (id === 'note') return { k: 'note', text: v, lang, strong: true };
  if (id === 'bar') return /^\d{1,4}[a-z]?$/i.test(v) ? barMark(v) : null;
  if (id === 'mark') return (m = v.match(/^#?\s*([A-Za-z]{1,2}\d{0,3})$/)) ? rehMark(m[1]) : null;
  if (id === 'key') return v.length <= 41 ? keyMark(v) : null;
  if (id === 'dynamic') return { k: DYN_RE.test(v) ? 'dyn' : 'dir', text: v, strong: true };
  if (id === 'direction') return { k: 'dir', text: v, strong: true };
  if (id === 'same') return sameMark(v);
  if (id === 'time') return /^(?:above|oben|вище)$/iu.test(v) ? withMark() : null;
  if (id === 'last') return lastMark(v);
  if (id === 'short') return { k: 'short', text: '', val: v.replace(/=/g, '').trim().slice(0, 8), strong: true };
  if (id === 'tracks') { const list = trackNames(v); return list.length ? { k: 'tracks', text: '', list, strong: true } : null; }
  return null;
}
// Notes in several languages, one after another ("[! Softer] [!de Leiser]", or on lines of their own): each singer sees the
// one in their language, else the one without a language, else the first. Returns line → the brackets not to show.
function notesOff(lines: string[]) {
  const off: any[] = []; let g: any[] = [], prevNotes = false;
  const close = () => {
    if (g.some(x => x.lang)) { const keep = g.find(x => x.lang === PPI.lang) || g.find(x => !x.lang) || g[0]; for (const x of g) if (x !== keep) (off[x.li] ??= new Set()).add(x.raw); }
    g = [];
  };
  lines.forEach((line: string, li: number) => {
    if (!line.includes('[')) { close(); prevNotes = false; return; }
    const ms = [...line.matchAll(MARK_RE)].map(m => ({ m, d: markOf(m[1]) })), only = ms.every(x => x.d?.k === 'note') && !line.replace(MARK_RE, '').trim();
    if (!(only && prevNotes)) close();
    let at = 0;
    for (const { m, d } of ms) {
      if (d?.k !== 'note') { if (!d) close(); continue; }
      if (line.slice(at, m.index).replace(MARK_RE, '').trim() || g.some(x => x.lang === (d as any).lang)) close();
      g.push({ li, raw: m[0], lang: (d as any).lang }); at = m.index + m[0].length;
    }
    prevNotes = only;
  });
  close(); return off;
}
const noteOffAt = (md: TextModel, li: number) => md.noteOff[md.srcOf.get(li) ?? li];
function markOf(inner: string) {
  const s = inner.trim(); let m;
  if (!s) return null;
  // "[!de Leiser]": a note for one language. The code touches the "!" and a space follows; "[! de …]" is an ordinary note.
  if ((m = s.match(/^!(?!en dehors)([a-z]{2})\s+(\S[\s\S]*)$/)) && PPI.langs[m[1]]) return { k: 'note', text: m[2].trim(), lang: m[1], strong: true };
  if ((m = s.match(/^!\s*([\s\S]+)$/))) return { k: 'note', text: m[1].trim(), lang: '', strong: true };
  const nm = dirName(s);
  if (nm) { const d = namedMark(nm); if (d) return d; }
  if (s === '+') return withMark();
  if (/^t[12]$/i.test(s)) return null;   // Tenor 1, not bar 1 ("[T.1]")
  if ((m = s.match(/^(?:m|mm|bar|measure|t|takt|т|такт)\.?\s*(\d{1,4}[a-z]?)$/iu)) || (m = s.match(/^#\s*(\d{1,4}[a-z]?)$/))) return barMark(m[1]);
  // "[#B]" after a label or in a line: a rehearsal letter. On its own line it is a section ("[#A]").
  if ((m = s.match(/^#\s*([A-Za-z]{1,2}\d{0,3})$/))) return rehMark(m[1]);
  if (/^[↑↓↗↘⬆⬇⤴⤵]/.test(s)) return { k: 'dir', text: s, strong: true };
  if ((m = s.match(/^~\s*(.+)$/))) return { k: 'dir', text: m[1].trim(), strong: true };
  if (DYN_RE.test(s)) return { k: 'dyn', text: s, strong: true };
  if (s === '·') return { k: 'dir', text: s, strong: true };   // a line with nothing to say, there to take a point or a time
  if (s === ',' || /^(?:breath|atmen|вдих)$/iu.test(s)) return { k: 'dir', text: '’', strong: true, title: tx('Breath') };
  if (/^(?:cresc|decresc|dim|rit|ritard|rall|accel|riten|allarg|morendo|div|unis)\.$|^(?:a tempo|crescendo|decrescendo|diminuendo|ritardando|rallentando|accelerando|fermata|poco a poco|subito)$/i.test(s)) return { k: 'dir', text: s, strong: true };
  if (DIR_WORDS.has(s.toLowerCase())) return { k: 'dir', text: s, strong: false };
  // "[Intro] [last 8s]": the play-the-end button of this section without words starts 8 s before it ends; "[last off]" hides it.
  if ((m = s.match(/^(?:last|letzte|останні)\s+(.+)$/iu) || s.match(/^(?:last|letzte|останні)(\d.*)$/iu)) && (m = lastMark(m[1]))) return m;
  // "[Key G]" without the colon. Not a real key: only text, and a section on its own line.
  if ((m = s.match(/^(?:key|tonart|тональність)\s*[\-–—]?\s*(\S.{0,40})$/iu))) return KEY_RE.test(m[1].trim()) || /^\S+\s*[\-–—]\s/.test(s) ? keyMark(m[1]) : { k: 'dir', text: s, strong: false };
  { const si = secInfo(s); if (si.id === 'pitch' && si.value && (s.includes(':') || /^[A-H](?:is|es|s|b|♭|#|♯)?m?\d?$/i.test(si.value))) return { k: 'pitch', text: si.disp, strong: false }; }
  // "[Chorus] [=]": this repeat keeps the times of the section it copies; "[= Chorus 1]" names which one.
  if ((m = s.match(/^=\s*(.{0,60})$/))) return sameMark(m[1]);
  return null;
}
// "Bb" → "B♭", "F#m" → "F♯m": accidentals right after the note letter.
const keyName = (v: any) => v.trim().replace(/^([A-Ga-g])(?:(bb|b|♭)|(##|#|♯))(?=$|[\s\-m(,/])/, (a: Anchor, l: string, fl: string, sh: string) => l + (fl ? '♭'.repeat(fl === 'bb' ? 2 : 1) : '♯'.repeat(sh === '##' ? 2 : 1)));
// Text without the marks: for "Next line", the timings list and other short labels.
const stripMarks = (s: string) => s.includes('[') ? s.replace(MARK_RE, (all, inner) => markOf(inner) ? '' : all).replace(/\s{2,}/g, ' ').trim() : s;
const showNotes = () => ls.get('showNotes');
function markChip(d: any, raw: any) {
  if (d.k === 'note') return h('span', { class: 'mk mk-note', title: tx('Note') }, d.text);
  if (d.k === 'bar') return h('span', { class: 'mk mk-bar', title: tx('Bar {n}', { n: d.text }), 'aria-label': tx('Bar {n}', { n: d.text }) }, d.text);
  if (d.k === 'reh') return h('span', { class: 'reh', title: d.title }, d.text);
  if (unseen(d.k)) return h('span', { class: 'mk-same', hidden: true });
  return h('span', { class: 'mk mk-' + d.k, title: d.title || raw }, d.text);
}
// Fill a line's span with its text: words (tappable in practice), marks as small chips, or in Edit the raw
// "[…]" text coloured (it stays editable text). ch0: where body starts in the line.
// tag: the line's own voice tag when it stands after other marks (its chip shows it); skip: notes in other languages.
function fillText(sp: HTMLSpanElement, body: string, ed: boolean, li: number, ch0: number, words: boolean, tag?: any, skip?: any) {
  const put = (str: string, at: number) => {
    if (!words) { sp.append(str); return; }
    const re = /\S+|\s+/g; let m;
    while ((m = re.exec(str))) { if (/\s/.test(m[0][0])) sp.append(m[0]); else sp.append(h('span', { class: 'w', 'data-line': li, 'data-ch': at + m.index }, m[0])); }
  };
  if (!body.includes('[')) return put(body, ch0);
  let last = 0; MARK_RE.lastIndex = 0; let m;
  while ((m = MARK_RE.exec(body))) {
    const isTag = tag && ch0 + m.index === tag.i, d = isTag ? { k: 'voice' } : markOf(m[1]); if (!d) continue;
    if (m.index > last) put(body.slice(last, m.index), ch0 + last);
    if (ed) sp.append(h('span', { class: 'mk-e mk-e-' + d.k, 'data-v': isTag ? voiceOf(m[1])?.p : null }, m[0]));
    else if (!isTag && (d.k !== 'note' || (showNotes() && !skip?.has(m[0])))) sp.append(markChip(d, m[0]));
    last = m.index + m[0].length;
    // A bar number goes to the left margin (marginBars): drop the space it leaves, so the words keep their place.
    if (!ed && (d.k === 'bar' || d.k === 'with' || isTag || skip?.has(m[0])) && (m.index === 0 || /\s$/.test(body.slice(0, m.index)))) { const sp_ = body.slice(last).match(/^\s*/)![0]; last += sp_.length; MARK_RE.lastIndex = last; }
  }
  if (last < body.length) put(body.slice(last), ch0 + last);
}
// Edit: the voice tag of a line that is only labels ("[TB]", "[Chorus] [TB]"), for fillText; from: where to look.
const voiceTagIn = (line: string, from = 0) => { for (const m of line.matchAll(MARK_RE)) if (m.index >= from && !markOf(m[1]) && voiceOf(m[1])) return { i: m.index }; return null; };
// Practice: bar numbers of a line sit in the left margin, outside the text, so lines stay aligned.
function marginBars(div: HTMLDivElement) {
  if (!div) return div;
  const bars = [...div.querySelectorAll<HTMLElement>('.mk-bar')]; if (!bars.length) return div;
  const nums = bars.map(b => b.textContent!), runs: string[][] = [];
  for (const n of nums) { const l = runs.at(-1); if (l && /^\d+$/.test(n) && +n === +l.at(-1)! + 1) l.push(n); else runs.push([n]); }   // "5 6 7" is "5–7"
  bars.forEach(b => b.remove());
  div.classList.add('hasbar');
  div.prepend(h('span', { class: 'barm', title: nums.map(n => tx('Bar {n}', { n })).join(', ') }, runs.map(l => l.length > 1 ? l[0] + '–' + l.at(-1) : l[0]).join(' ')));
  return div;
}
// A line of marks only ("[m.17]", "[! Higher this time]"): one row of chips, or a note box.
// sg: the line's seg (marks-only lines can take a time), els: the view's seg elements; timed: practice shows it as a
// line that lights up and can be tapped only when it has a time.
const hasBarMark = (line: string) => [...line.matchAll(MARK_RE)].some(x => markOf(x[1])?.k === 'bar');
// Edit: the dash of a line without words. It is not text: it can't be edited, the caret goes after it (into the empty
// text node), and it hides once words are typed there (dashRows).
const CARET = '\ufeff';
const roDash = (cls: string, i: null, title: string) => h('span', { class: cls + ' rodash', contenteditable: 'false', 'data-i': i, title }, '—');
function markRow(line: string, ed: boolean, vl: boolean, sg: any, els: HTMLElement[] | null, timed?: boolean, skip?: any) {
  if (ed) {
    const d = h('div', { class: 'mline' + (vl ? ' virt' : '') + (sg ? ' tmark' : '') });
    if (sg) { d.dataset.seg = sg.index; d.append(gutterFor(sg.line, [sg], '', false, true)); }
    const sp = sg ? h('span', { class: 'seg mseg', 'data-i': sg.index }) : d; fillText(sp, line.trim(), true, 0, 0, false);
    if (sg) { d.append(sp); if (els) els[sg.index] = sp; }
    if (sg && !vl && hasBarMark(line)) { d.classList.add('dashed'); sp.append(roDash('mdash', null, tx('No words on this line. Type after the dash to add some.'))); d.append(CARET); keepDash(d); }
    if (vl) d.contentEditable = 'false'; return d;
  }
  const toks = [...line.matchAll(MARK_RE)].map(m => [markOf(m[1]), m[0]]).filter((x: any) => x[0] && !unseen(x[0].k) && (x[0].k !== 'note' || (showNotes() && !skip?.has(x[1]))));
  if (!toks.length) return null;
  const onlyNotes = toks.every((x: any) => x[0]!.k === 'note');
  const d = h('div', { class: 'mline' + (onlyNotes ? ' nline' : '') + (vl ? ' virt' : '') });
  // A line with a bar number and no words: a long dash to tap, like a section without words. Its bar number sits in the margin.
  if (sg && !vl && hasBarMark(line)) {
    const sp = h('span', { class: 'seg mseg eseg', 'data-i': sg.index }, '—'); if (els) els[sg.index] = sp;
    d.classList.add('dashrow'); d.append(sp); for (const [x, raw] of toks) d.append(' ', markChip(x, raw));
    return marginBars(d);
  }
  const box = sg && timed ? h('span', { class: 'seg mseg', 'data-i': sg.index }) : d;
  for (const [x, raw] of toks) box.append((x as any).k === 'note' && onlyNotes ? h('span', { class: 'mk-notebox' }, (x as any).text) : markChip(x, raw), ' ');
  if (box !== d) d.append(box);
  marginBars(d);
  if (box !== d && els) els[sg.index] = box;
  return d;
}
// Practice: a line of marks only. The first bar or key of a section without words ("[Intro]" "[#1]" or "[Key: G]") goes on its dash row.
function practiceMarkLine(md: TextModel, li: number, oi: number, els: HTMLElement[], anchors: Anchor[]) {
  const line = md.lines[li];
  if (md.ebarOf?.has(li)) {
    const er = emptyRow(md, md.ebarOf.get(li)!, false, els); if (!er) return null;
    let at = er.querySelector<HTMLElement>('.eseg')!.nextSibling;
    for (const m of line.matchAll(MARK_RE)) { const d = markOf(m[1]); if (d && (d.k !== 'note' || (showNotes() && !noteOffAt(md, li)?.has(m[0])))) er.insertBefore(markChip(d, m[0]), at); }
    return marginBars(er);
  }
  const ms = md.lineSegs[li]?.[0];
  return markRow(line, false, md.virt.has(li), ms, els, ms && anchors.some((a: Anchor) => a.line === li), noteOffAt(md, li));
}
function segOf(a: { line?: number; ch?: number }, md: TextModel = model): number {
  if (!a || a.line == null || !md) return -1;
  const k = md.byKey.get(a.line + ':' + a.ch); if (k != null) return k;
  const ls_ = md.lineSegs[a.line] || []; for (let i = ls_.length - 1; i >= 0; i--) if (ls_[i].ch <= a.ch!) return ls_[i].index;
  return ls_.length ? ls_[0].index : -1;
}

