/* ---------- Voice parts ---------- */
const PART_NAMES: any = { S: 'Soprano', A: 'Alto', T: 'Tenor', B: 'Bass', F: 'All parts', P: 'Pronunciation' };
const PART_WORDS: any = { S: ['soprano', 'sopran', 'sopr', 'sop', 'treble', 's1', 's2'], A: ['alto', 'alt', 'contralto', 'mezzo', 'a1', 'a2'], T: ['tenor', 'tenore', 'ten', 't1', 't2'], B: ['bass', 'basso', 'bas', 'baritone', 'bari', 'b1', 'b2'], F: ['full', 'all', 'tutti', 'satb', 'choir', 'complete', 'everyone', 'together', 'mix'], P: ['pronunciation', 'pronounciation', 'aussprache', 'вимова'] };
const PRON_RE = new RegExp(PART_WORDS.P.join('|'), 'i');
function partOf(name: string) {
  if (PRON_RE.test(name || '')) return 'P';   // first: "Tenor pronunciation" is not a Tenor track
  const raw = (name || '').toLowerCase(), toks = raw.split(/[^a-z0-9]+/).filter(Boolean);
  for (const k of ['S', 'A', 'T', 'B', 'F']) if (toks.some(t => PART_WORDS[k].includes(t))) return k;
  const br = raw.match(/[\[(]\s*([satb])\s*[\])]/);
  if (br) return br[1].toUpperCase();
  const single = toks.length <= 2 && toks.find(t => /^[satb]$/.test(t));
  return single ? single.toUpperCase() : null;
}
// Part codes: S A T B, divisi S1 S2 S3 A1 … B3, AM = mezzo and BR = baritone (divisions of alto and bass: the first letter
// of a code is always the part whose lines and staves it follows), F = Tutti (all parts together, the full mix) and P = pronunciation (the
// words spoken): a track type beside the voices, never opened by itself while the piece has another track.
const PART_CODES = ['S', 'S1', 'S2', 'S3', 'AM', 'A', 'A1', 'A2', 'A3', 'T', 'T1', 'T2', 'T3', 'BR', 'B', 'B1', 'B2', 'B3', 'F', 'P'];
for (const c of 'SATB') for (const n of '123') PART_NAMES[c + n] = PART_NAMES[c] + ' ' + n;
PART_NAMES.AM = 'Mezzo'; PART_NAMES.BR = 'Baritone';
const partName = (c: string) => c === 'F' ? 'Tutti' : PART_NAMES[c] || c;
// The same name in the chosen language, for display only (track labels keep the English names above).
const partNameT = (c: string) => { const m = /^([SATB])([123])$/.exec(c); return m ? tx(PART_NAMES[m[1]]) + ' ' + m[2] : tx(partName(c)); };
// Short: the code itself, or the name of a voice that has no letter of its own.
const partShort = (c: string) => c === 'AM' || c === 'BR' ? tx(PART_NAMES[c]) : c;
const sortParts = (l: any[]) => [...new Set(l || [])].filter(c => PART_CODES.includes(c)).sort((a, b) => PART_CODES.indexOf(a) - PART_CODES.indexOf(b));
const partsName = (l: any[]) => { l = sortParts(l); return l.length === 1 ? partName(l[0]) : l.map((c: string) => c === 'F' || c === 'AM' || c === 'BR' ? partName(c) : c).join(' + '); };
// Versions before 2026-12-23 don't know S3 … B3, mezzo and baritone and drop them. They are stored with their part beside
// them (['BR', 'B']), so an older version still sees a bass track; read back, the extra letter goes again.
const newCode = (c: string) => /^.[3MR]$/.test(c);
const readParts = (l: any[]) => sortParts(l).filter((c: string, _: any, all: any[]) => c.length > 1 || !all.some(x => newCode(x) && x[0] === c));
const storeParts = (l: any[]) => sortParts([...l, ...l.filter(newCode).map(c => c[0])]);
// Divisi in a name: "Tenor 1", "T2", "Bass II", "Sopran1" give T1, T2, B2, S1; "Mezzo" and "Baritone" AM and BR.
function divOf(name: string) {
  const k = partOf(name); if (!k || k === 'F' || k === 'P') return null;
  const toks = (name || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (k === 'A' && toks.includes('mezzo')) return 'AM';
  if (k === 'B' && (toks.includes('baritone') || toks.includes('bari'))) return 'BR';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], m = t.match(/^([a-z]+)([123])$/);
    if (m && (m[1] === k.toLowerCase() || PART_WORDS[k].includes(m[1]))) return k + m[2];
    if (PART_WORDS[k].includes(t) || t === k.toLowerCase()) { const n = toks[i + 1]; const d = n === '1' || n === 'i' ? '1' : n === '2' || n === 'ii' ? '2' : n === '3' || n === 'iii' ? '3' : null; if (d) return k + d; }
  }
  return null;
}
// Voice parts named by a track or video name; "T + B" or "S1 + Tutti" (as the app writes them) give several.
function nameParts(name: string) {
  const n = String(name || '').trim();
  if (/^(?:tutti|mezzo|baritone|[satb][123]?)(?:\s*\+\s*(?:tutti|mezzo|baritone|[satb][123]?))+$/i.test(n)) return sortParts(n.split('+').map(x => { x = x.trim().toUpperCase(); return ({ TUTTI: 'F', MEZZO: 'AM', BARITONE: 'BR' } as any)[x] || x; }));
  const k = partOf(n); return k ? [divOf(n) || k] : [];
}
// A track's voice parts: chosen in Info › Tracks (an empty list = none), else read from its name.
const trackParts = (t: Track | undefined) => Array.isArray(t?.parts) ? readParts(t.parts) : nameParts(t ? t.label || stripExt(t.name!) : '');
// Tracks in voice order for display: Tutti, then S A T B (divisi after their part), tracks with no part, pronunciation last; ties keep their order.
// The stored order (piece.tracks) is not changed.
const VOICE_ORDER = ['F', ...PART_CODES.filter(c => c !== 'F' && c !== 'P')];
const voiceRank = (codes: any[]) => { if ((codes || []).includes('P')) return VOICE_ORDER.length + 1; const r = (codes || []).map((c: string) => VOICE_ORDER.indexOf(c)).filter((i: number) => i >= 0); return r.length ? Math.min(...r) : VOICE_ORDER.length; };
const byVoice = (list: Track[], partsOf = trackParts) => (list || []).map((x: any, i: any) => ({ x, i, r: voiceRank(partsOf(x)) })).sort((a: any, b: any) => a.r - b.r || a.i - b.i).map((o: any) => o.x);
// The voices the singer picked in Settings, in their order (Dan 2026-12-23): the first is the main one, the next ones are
// for songs that have nothing for it. ['F'] = all parts. myPart and myDiv hold the first one as versions before
// 2026-12-23 read it; when they say something else (changed in such a version), they win.
const oldPart = (c: string) => [c?.[0] || '', /^.[12]$/.test(c || '') ? c[1] : ''];
function myParts(): string[] {
  const my = ls.get('myPart', ''), d = my && my !== 'F' ? String(ls.get('myDiv', '') || '') : ''; if (!my) return [];
  const l = ls.get('myVoices', null); if (Array.isArray(l) && l.length) { const [p, v] = oldPart(l[0]); if (p === my && v === d) return l.filter(c => PART_CODES.includes(c)); }
  return [my + d];
}
function setMyParts(l: string[]) { const [p, d] = oldPart(l[0]); ls.set('myVoices', l); ls.set('myPart', p); ls.set('myDiv', d); }
// 2: exactly one of mine; 1: same section (Tenor for a Tenor 1 singer, or Tenor 1 for a Tenor); 0: not mine.
function partScore(codes: any, mine = myParts()) {
  let s = 0;
  for (const c of codes || []) for (const m of mine) { if (c === m) return 2; if (c !== 'F' && m !== 'F' && c[0] === m[0] && (c.length === 1 || m.length === 1)) s = 1; }
  return s;
}
function pickMine(list: any, codesOf: any) { const mine = myParts(); for (const m of mine) { let best, bs = 0; for (const x of list) { const s = partScore(codesOf(x), [m]); if (s > bs) { bs = s; best = x; } } if (best) return best; } return undefined; }
const trackName = (t: Track) => t.label || stripExt(t.name!);   // as stored: for text format, section lists and matching
// For display: the name "Pronunciation" (stored in English) shows in the app's language.
const trackLabel = (t: Track | undefined) => t!.label === PART_NAMES.P ? tx(PART_NAMES.P) : trackName(t!);
const isPron = (t: any) => trackParts(t).includes('P');
const firstTrack = (p: any) => p.tracks.find((t: any) => !isPron(t)) || p.tracks[0];
// Split a file name like "Ave Verum - Bass.mp3" into its voice part (B) and the title without it ("Ave Verum").
// Only a part word at the very start or end is taken off; plain spaces count as a separator only for S/A/T/B words,
// so a title such as "O Come All" keeps its last word.
function splitPartName(name: string) {
  const base = stripExt(name || '').trim(), k = partOf(base);
  if (!k) return { part: null, title: base };
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = PART_WORDS[k].map(esc).join('|'), sp = k === 'F' ? '' : '\\s';
  let t = base, prev;
  do {
    prev = t;
    t = t.replace(new RegExp(`(?:[_.\\-–—${sp}]+|\\s*[\\[(])\\s*(?:${words})(?:\\s*(?:part|mix|track|only))?\\s*[\\])]?\\s*$`, 'i'), '')
      .replace(new RegExp(`^\\s*[\\[(]?\\s*(?:${words})\\s*[\\])]?(?:[_.\\-–—:${sp}]+)`, 'i'), '').trim();
  } while (t && t !== prev);
  return { part: k, title: t.replace(/[\s_\-–—:]+$/, '').replace(/_/g, ' ').trim() || base };
}
// Short label for a new track: the voice part name when the file name gives one.
const autoLabel = (f: any, all: any) => { const k = splitPartName(f.name).part; return k && all.filter((x: any) => splitPartName(x.name).part === k).length === 1 ? PART_NAMES[k] : ''; };

/* ---------- Voice picker ----------
   One element for every place that asks for voices (Dan 2026-12-23). The first row has the common choices: S A T B, then
   whatever the place adds (mixes such as S+A, All, Tutti). A picked voice opens a row with its divisions where the place
   has them (div). Values are part codes; [] = the choice named by `all`, or nothing.
     one    a tap picks one choice; "More…" lets taps add voices, for mixes that have no button of their own
     many   a tap adds or takes away a voice
     order  the same, and the order of the taps counts: numbers show it */
interface VoicePick {
  value: string[]; mode?: 'one' | 'many' | 'order'; label?: string;
  div?: boolean; all?: string | null; mixes?: Parts[]; extra?: string[]; names?: boolean;
  /** Only these codes (what a playlist has). */
  have?: string[];
  /** Taps add voices ("More…" is on). */
  more?: boolean;
  onChange: (v: string[]) => void;
}
interface VoiceChoice { k: string; label: string; name?: string; on: boolean; no?: number; pick: () => void }
// Divisions of a part. Mezzo stands under soprano too: choirs put it with either.
const DIVISIONS: Record<string, string[]> = { S: ['S1', 'S2', 'S3', 'AM'], A: ['A1', 'A2', 'A3', 'AM'], T: ['T1', 'T2', 'T3'], B: ['B1', 'B2', 'B3', 'BR'] };
const partBases = (v: string[]) => [...new Set(v.filter(c => c !== 'F' && c !== 'P').map(c => c[0]))];
// Whether a value needs "More…": several voices that no button stands for.
const needsMore = (o: VoicePick) => partBases(o.value).length > 1 && !(o.mixes || []).some(m => m === o.value.join(''));
// The choices of the first row. set(value, done): done = a whole choice, not one voice of several.
function voiceChoices(o: VoicePick, set: (v: string[], done: boolean) => void): VoiceChoice[] {
  const v = o.value, add = o.more || o.mode === 'many' || o.mode === 'order', alone = (c: string) => o.mode !== 'many' && (c === 'F' || c === 'P');
  const tidy = (l: string[]) => o.mode === 'order' ? [...new Set(l)] : sortParts(l), mix = (o.mixes || []).find(m => m === v.join(''));
  const no = (c: string) => { const i = v.findIndex(x => x === c || c.length === 1 && x[0] === c); return o.mode === 'order' && i >= 0 ? i + 1 : undefined; };
  const out: VoiceChoice[] = [];
  for (const b of 'SATB') {
    if (o.have && !o.have.some(c => c[0] === b)) continue;
    const on = partBases(v).includes(b) && (add || !mix);
    out.push({ k: b, label: o.names ? tx(PART_NAMES[b]) : b, name: partNameT(b), on, no: no(b), pick: () => {
      if (add) set(tidy(on ? v.filter(c => c[0] !== b) : [...v.filter(c => !alone(c)), b]), false);
      else set(o.all == null && v.join() === b ? [] : [b], true);
    } });
  }
  for (const m of o.mixes || []) out.push({ k: m, label: tx(partsLabel(m)), on: mix === m, pick: () => set([...m], true) });
  if (o.all != null) out.push({ k: '', label: o.all, on: !v.length, pick: () => set([], true) });
  for (const c of o.extra || []) { const on = v.includes(c); out.push({ k: c, label: c === 'F' && o.mode === 'order' ? tx('All parts') : partNameT(c), on, pick: () => set(on ? v.filter(x => x !== c) : alone(c) ? [c] : tidy([...v, c]), true) }); }
  return out;
}
// The divisions of picked part b: the whole part, or one (or some) of them.
function divChoices(o: VoicePick, b: string, set: (v: string[]) => void): VoiceChoice[] {
  const v = o.value, add = o.more || o.mode === 'many' || o.mode === 'order', mine = v.filter(c => c[0] === b);
  const list = DIVISIONS[b].filter(c => !o.have || o.have.includes(c) || v.includes(c)); if (!list.length) return [];
  // Put codes where the part's own codes are now, so the order of the taps stays.
  const put = (codes: string[]) => { const at = v.findIndex(c => c[0] === b), rest = v.filter(c => c[0] !== b), l = [...new Set([...rest.slice(0, at), ...codes, ...rest.slice(at)])]; set(o.mode === 'order' ? l : sortParts(l)); };
  return [{ k: b + '-', label: tx('Whole part'), on: mine.includes(b), pick: () => put([b]) },
    ...list.map(c => { const on = v.includes(c); return { k: b + c, label: c[1] > '9' ? partNameT(c) : c[1], name: partNameT(c), on, no: o.mode === 'order' && on && v.length > 1 ? v.indexOf(c) + 1 : undefined, pick: () => {
      if (!add) return set([c]);
      if (!on) return put([...mine.filter(x => x !== b), c]);
      const left = mine.filter(x => x !== c); if (c[0] !== b) return set(v.filter(x => x !== c)); put(left.length ? left : [b]);
    } }; })];
}
function voicePicker(o: VoicePick) {
  o = { ...o, value: o.mode === 'order' ? [...o.value] : sortParts(o.value) }; o.more = o.mode !== 'many' && o.mode !== 'order' && needsMore(o);
  const box = h('div', { class: 'vpick' });
  const btn = (c: VoiceChoice) => h('button', { type: 'button', 'data-k': c.k, 'aria-pressed': String(c.on), 'aria-selected': String(c.on), ...(c.name && { title: c.name, 'aria-label': c.no ? tx('{name}, choice {n}', { name: c.name, n: c.no }) : c.name }), onclick: () => { c.pick(); paint(c.k); } },
    c.label, c.no ? h('span', { class: 'vno', 'aria-hidden': 'true' }, String(c.no)) : null);
  const set = (v: string[]) => { o.value = v; o.onChange([...v]); };
  const paint = (focus?: string) => {
    const mix = (o.mixes || []).length > 0 && (o.mode || 'one') === 'one';
    box.replaceChildren(h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': o.label || tx('Voice parts') }, ...voiceChoices(o, set).map(btn),
      mix ? h('button', { type: 'button', class: 'vmore', 'data-k': 'more', 'aria-pressed': String(!!o.more), 'aria-selected': String(!!o.more), title: tx('Pick several voices'), 'aria-label': tx('Pick several voices'), onclick: () => { o.more = !o.more; paint('more'); } }, tx('More…')) : null),
      mix && o.more ? h('span', { class: 'muted small' }, tx('Tap S, A, T and B to add or take away voices.')) : '',
      ...(o.div ? partBases(o.value) : []).map(b => { const l = divChoices(o, b, set); return l.length ? h('div', { class: 'vdiv' }, h('span', { class: 'muted small' }, tx(PART_NAMES[b])), h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Divisi') + ': ' + tx(PART_NAMES[b]) }, ...l.map(btn))) : ''; }));
    if (focus != null) box.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
  };
  paint(); return box;
}
// The picker for the letters S A T B of a line, a time or words in the score: '' = All.
// Mixes: S+A, T+B and the others this song uses.
function partsToggles(cur: Parts, onChange: (p: Parts) => void, label?: string | null) {
  return voicePicker({ value: [...cur], label: label || undefined, all: tx('All'), mixes: usedMixes(), onChange: v => onChange(v.length === 4 ? '' : v.join('')) });
}
