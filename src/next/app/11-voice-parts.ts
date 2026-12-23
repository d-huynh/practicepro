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
// Part codes: S A T B, divisi S1 S2 A1 … B2, F = Tutti (all parts together, the full mix) and P = pronunciation (the
// words spoken): a track type beside the voices, never opened by itself while the piece has another track.
const PART_CODES = ['S', 'S1', 'S2', 'A', 'A1', 'A2', 'T', 'T1', 'T2', 'B', 'B1', 'B2', 'F', 'P'];
for (const c of 'SATB') for (const n of '12') PART_NAMES[c + n] = PART_NAMES[c] + ' ' + n;
const partName = (c: string) => c === 'F' ? 'Tutti' : PART_NAMES[c] || c;
// The same name in the chosen language, for display only (track labels keep the English names above).
const partNameT = (c: string) => { const m = /^([SATB])([12])$/.exec(c); return m ? tx(PART_NAMES[m[1]]) + ' ' + m[2] : tx(partName(c)); };
const sortParts = (l: any[]) => [...new Set(l || [])].filter(c => PART_CODES.includes(c)).sort((a, b) => PART_CODES.indexOf(a) - PART_CODES.indexOf(b));
const partsName = (l: any[]) => { l = sortParts(l); return l.length === 1 ? partName(l[0]) : l.map((c: string) => c === 'F' ? 'Tutti' : c).join(' + '); };
// Divisi in a name: "Tenor 1", "T2", "Bass II", "Sopran1" give T1, T2, B2, S1.
function divOf(name: string) {
  const k = partOf(name); if (!k || k === 'F' || k === 'P') return null;
  const toks = (name || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], m = t.match(/^([a-z]+)([12])$/);
    if (m && (m[1] === k.toLowerCase() || PART_WORDS[k].includes(m[1]))) return k + m[2];
    if (PART_WORDS[k].includes(t) || t === k.toLowerCase()) { const n = toks[i + 1]; const d = n === '1' || n === 'i' ? '1' : n === '2' || n === 'ii' ? '2' : null; if (d) return k + d; }
  }
  return null;
}
// Voice parts named by a track or video name; "T + B" or "S1 + Tutti" (as the app writes them) give several.
function nameParts(name: string) {
  const n = String(name || '').trim();
  if (/^(?:tutti|[satb][12]?)(?:\s*\+\s*(?:tutti|[satb][12]?))+$/i.test(n)) return sortParts(n.split('+').map(x => { x = x.trim().toUpperCase(); return x === 'TUTTI' ? 'F' : x; }));
  const k = partOf(n); return k ? [divOf(n) || k] : [];
}
// A track's voice parts: chosen in Info › Tracks (an empty list = none), else read from its name.
const trackParts = (t: Track | undefined) => Array.isArray(t?.parts) ? sortParts(t.parts) : nameParts(t ? t.label || stripExt(t.name!) : '');
// Tracks in voice order for display: Tutti, then S A T B (divisi after their part), tracks with no part, pronunciation last; ties keep their order.
// The stored order (piece.tracks) is not changed.
const VOICE_ORDER = ['F', 'S', 'S1', 'S2', 'A', 'A1', 'A2', 'T', 'T1', 'T2', 'B', 'B1', 'B2'];
const voiceRank = (codes: any[]) => { if ((codes || []).includes('P')) return VOICE_ORDER.length + 1; const r = (codes || []).map((c: string) => VOICE_ORDER.indexOf(c)).filter((i: number) => i >= 0); return r.length ? Math.min(...r) : VOICE_ORDER.length; };
const byVoice = (list: Track[], partsOf = trackParts) => (list || []).map((x: any, i: any) => ({ x, i, r: voiceRank(partsOf(x)) })).sort((a: any, b: any) => a.r - b.r || a.i - b.i).map((o: any) => o.x);
// The singer's part from Settings, with divisi (e.g. T1) when set.
function myParts() { const my = ls.get('myPart', ''); if (!my) return []; if (my === 'F') return ['F']; const d = ls.get('myDiv', ''); return [d ? my + d : my]; }
// 2: exactly one of mine; 1: same section (Tenor for a Tenor 1 singer, or Tenor 1 for a Tenor); 0: not mine.
function partScore(codes: any, mine = myParts()) {
  let s = 0;
  for (const c of codes || []) for (const m of mine) { if (c === m) return 2; if (c !== 'F' && m !== 'F' && c[0] === m[0] && (c.length === 1 || m.length === 1)) s = 1; }
  return s;
}
function pickMine(list: any, codesOf: any) { const mine = myParts(); if (!mine.length) return undefined; let best, bs = 0; for (const x of list) { const s = partScore(codesOf(x), mine); if (s > bs) { bs = s; best = x; } } return best; }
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

