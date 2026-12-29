/* ---------- App state ---------- */
const audio = makeSegAudio($('#audio'));
// What the loaded track plays: the play order of its own file, then each appended file whole.
// Silence plays from a silent file, so that it runs like any other audio (also with the screen off). One file of whole
// minutes serves every silence it is long enough for.
let gapURL = '', gapMin = 0;
function gapSrc(ms: number) {
  const min = Math.ceil(ms / 60000);
  if (min > gapMin) { gapMin = min; gapURL = URL.createObjectURL(silentWav(min * 60)); }   // the shorter one may still be playing
  return gapURL;
}
let extraURLs = new Map<string, string>();
function trackSegs() {
  const t = piece?.tracks.find(x => x.id === activeTrack);
  if (!t?.more?.length && !hasFileRows(t)) return t?.segments;
  return trackList(t).filter(s => !s.file || s.file === GAP || extraURLs.has(s.file)).map(({ from, to, file }) => {
    if (file === GAP) return { from, to, src: gapSrc(to!), dur: to };
    const o: PlayRow = { from, dur: rowFile(t, { file })?.durationMs }; if (to != null) o.to = to; if (file) o.src = extraURLs.get(file); return o;
  });
}
const applySegs = () => audio.setSegments(viewSrc ? null : trackSegs());   // view only: one silent file as long as the track
async function prepExtras(t: Track | null | undefined) {
  for (const u of extraURLs.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  extraURLs = new Map();
  for (const m of t?.more || []) { const b = (await idb.get('media', m.id))?.blob || await sealedBlob(m.id); let u = b ? URL.createObjectURL(b) : remoteUrl(m.id);
    if (u && !b && !(await fetch(u, { method: 'HEAD' }).then(r => r.ok, () => false)) && await movedOnline()) u = remoteUrl(m.id);
    if (u) extraURLs.set(m.id, new URL(u, location.href).href); }
}
const extraIds = (p: Piece | null | undefined) => (p?.tracks || []).flatMap(t => (t.more || []).map(m => m.id));
const main = $('#scoreMain');
let scoreEl = $('#score');   // renderCompEditor points it at the second pane for a moment
let piece: Piece = null!, mode = 'practice', curIdx = -2, model: TextModel = null!, segEls: HTMLElement[] = [];
let viewSrc = false;   // the loaded "audio" is View only's silent stand-in
let audioURL: string | null = null, activeTrack: string | null = null, imgURLs: string[] = [], raf = 0, seeking = false;
let rerec: any = null; // Re-recording: { seg: line to record next, last: time just recorded, hist: steps for Undo, depth }
let stretchFrom: Anchor | null = null, undoStack: any[] = [], takeActive = false, takeDepth = 0, loopA: number | null = null, loopB: number | null = null, lastUserScroll = 0;
let offsetMs = ls.get('offset'), speed = 100, lyricRem = ls.get('lyricRem'), zoom = 1, missing: string[] = [];
let pdfDoc: any = null, renderToken = 0;
const compMain = $('#compMain'), compEl = $('#comp');
let compModel: TextModel | null = null, compSegEls: HTMLElement[] = [], compPdf: any = null, compToken = 0, compIdx = -2, compCs = -1, compURLs: string[] = [], compMarker: any = null, compUserScroll = 0, altMd: any = null;

