// The shapes the timing and point logic works with, and what other files put on the page (settings.js, i18n.js, format.js, cloud.js,
// version.js, vendor/). The data shapes are the saved ones: changing them changes songs people already have.

/** Voice parts: any mix of the letters S, A, T and B; '' = everyone. */
type Parts = string;
type Vars = Record<string, unknown>;

/** One time: on a text line (line, ch) or on a point of the PDF (pid, with a copy of its page and place). In ms. */
interface Anchor {
  t: number;
  line?: number; ch?: number;
  pid?: string; page?: number; pt?: number[];
  parts?: Parts;
  /** Only while the song is open: a line and a point with the same id share one time. */
  id?: string;
  /** Follows the other side's time; never saved. */
  via?: number;
  /** The automatic 0:00 of the first line. */
  auto?: boolean | number;
}
/** A time of a text line. */
type LineAnchor = Anchor & { line: number; ch: number };

/** A row of a track's play order: a range of a file, in ms. No `to` = to the end; no `file` = the track's own file. */
interface AudioRow { from: number; to?: number; file?: string }
/** The same with what the player needs: the file's address and length. */
interface PlayRow { from?: number; to?: number; src?: string; dur?: number }
/** A row laid out on the joined timeline, starting at `at`. */
interface LaidRow { from: number; to: number; at: number; src?: string }

/** Times per kind of view: the text and the PDF each have their own list. */
interface TimingSets { lyrics?: Anchor[]; sheet?: Anchor[]; bars?: BarTime[] }
type ViewKind = 'lyrics' | 'sheet';
/** A bar's start, tapped along with the music (27a-record-bars.ts). pt: a spot in the middle of the bar, so that it still
    finds its bar when the bars are detected again. A bar sung several times has several. */
interface BarTime { t: number; page: number; pt: number[] }

interface Track {
  id: string; name?: string; type?: string; label?: string; durationMs?: number;
  /** The recording holds one verse; the others reuse its times. */
  oneVerse?: boolean;
  parts?: string[]; segments?: AudioRow[];
  more?: FileRef[];
  /** Its own timing, or the id of the track whose timing it uses. Neither = the shared one. */
  times?: TimingSets; timingOf?: string;
}
interface Point { id: string; page: number; pt: number[]; seg?: number[]; /** Lyrics positions set by hand: [middle of the line of words, x], see lxOf. */ lx?: number[][]; /** The beat it stands on, set by hand (23m-point-beat): quarter notes after beat 1 of its bar; absent = Auto. */ beat?: number; /** Older songs: staves per point. */ staves?: Staff[] }

/* Staves, systems and lines of words found on a page. All places are fractions of the page's width or height. */
/** A slant: [x where the stored place is true, how far it drops per page width]. */
type Slant = number[];
/** A line of words under or between staves. */
interface WordLine {
  y: number; h: number; sk?: Slant;
  /** The words, as [left, right]. */
  w?: number[][];
  /** Where the lines of held notes beside the words begin and end (left, right): the box covers them too. */
  ext?: number[];
  /** Ends set by hand; absent = around the words. */
  x0?: number; x1?: number;
  /** The right end Detect found: the end of the bar of the last word (23i); 0 = at the words, by hand. */
  be?: number;
  /** Who sings it; absent = by its place. sp: from x on, other voices. */
  ps?: Parts; sp?: { x: number; ps?: Parts; vs?: string[] }[];
  /** The part codes (S1, A2 …), when ps, which has their letters, can't say it all; see lineCodes. */
  vs?: string[];
  /** The verses it holds, and whether its staff was picked by hand. */
  v?: number[]; own?: boolean | number;
  /** 1 = the box was drawn or added by hand: detecting again keeps it. */
  hand?: number;
}
interface Staff {
  y: number; h: number; sk?: Slant;
  /** Kind: 'tr' treble, 'ba' bass, 'pf' piano. */
  c?: string; p?: Parts; dv?: string; vs?: string[]; px?: Parts;
  /** The five lines: [distance from y to the top line, height]. */
  l?: number[]; ly?: WordLine[];
  /** 1 = detection could not make out its clef, so its kind is a guess; 0 = the kind was set by hand since. */
  q?: number;
}
interface StaffSystem {
  staves: Staff[]; ly?: WordLine[];
  /** The left edge and the end of each bar; nc: indexes of bars that don't count. */
  bars?: number[]; nc?: number[];
  /** Barlines set (add) and taken away (del) by hand, page x: detecting again keeps them so. */
  be?: { add: number[]; del: number[] };
  /** Bars where a section, key, meter or tempo starts. */
  mt?: BarMark[];
  /** 1 = staves joined or split by hand (23f-staff-tools). ok: what is unusual here and was marked as right. */
  gr?: number; ok?: string;
  /** 1 = found as separate systems and put together by hand: detecting again keeps them together. */
  jn?: number;
  /** 1 = added by hand with Add staves: Clear leaves it. */
  hand?: number;
}
/** From bar i on: the meter, the tempo as q beats per minute of u quarter notes each, and the key k by its English name
    ("D minor"). s: a section starts at the bar, written as its label in the text ("Verse 2", "#B"). */
interface BarMark { i: number; m?: string; q?: number; u?: number; k?: string; s?: string; len?: number }
/** A bar in the count of the whole piece, for the estimated times (23a-bar-times). */
interface BarSpot { n: number; si: number; i: number; num: number; off: boolean; blk: number; x0: number; x1: number; at: number; len: number; m: string; q: number; u: number; mq: number | null; key: string; own?: number }
/** A bar where a section starts; si, i: the system on page n and its bar. */
interface BarSection { n: number; si: number; i: number; s: string }
/** tap: the time was tapped for this bar; pt: that, or a point's own time. */
interface BarEst { t: number; mq: number; pt?: boolean; tap?: boolean; off?: boolean }
interface BarPoint { q: Point; t: number; k: number; f: number; w: number; off: number; n: number; tap?: boolean; /** Its place in the bar is only a guess. */ auto?: boolean; /** Such a guess, left out of the estimates. */ soft?: boolean }
interface BarGap { a: BarPoint; b: BarPoint; dt: number; q: number; w: number; known: boolean; s: number }
/** Systems per page number. */
type Systems = Record<number, StaffSystem[]>;
/** Which staff a line of words belongs to; '' = the system. */
type LineOwner = number | '';
/** Margins; t and b are optional in older songs. */
interface Crop { l: number; r: number; t?: number; b?: number }
/** Where a singer's staff is at a point. */
interface Band { page: number; top: number; bottom: number; lines?: number[] }

/** The part of a page that shows (sc.cut, src/app/21a-crop.ts); a = page height / width, s = where its staves start and end. */
/** What shows of a page (21a-crop.ts). v: the height that lines up across the pages; rot: degrees it is turned clockwise. */
interface PageCut { l: number; r: number; t: number; b: number; a: number; s?: number[]; v?: number; rot?: number; was?: (number | null)[] }

/** A scan that was cleaned (21c-clean.ts). orig: the untouched file, which stays on this device, and what was done to its pages. */
interface FileRef { id: string; name?: string; type?: string; durationMs?: number; pages?: number; orig?: { id: string; name?: string; type?: string; clean: Record<number, CleanPage> } }
/** o: the choices. q: quarter turns to the right before anything else. mv: the grid moved by hand. g: the way back, 17 x 17
    places on the original page (x, y, x, y …, as ten-thousandths). */
interface CleanPage { o: CleanOpts; q?: number; mv?: CleanMoves; g: number[] }
interface CleanOpts { flat: boolean; light: boolean; specks: boolean; gray: boolean; white: number; ink: number }
interface CleanMoves { cols: number; rows: number; dx: number[]; dy: number[] }
interface Score extends Partial<FileRef> {
  kind: string; text?: string; breaks?: number[][]; items?: FileRef[];
  points?: Point[]; links?: { line: number; ch: number; point: number }[];
  systems?: Systems; crop?: Crop; pageCrop?: Record<number, Crop>; cut?: Record<number, PageCut>; lockedPages?: Record<number, boolean | number>;
  /** Page sizes, once drawn. */
  pages?: any;
}
interface Video { kind?: string; id: string; url?: string; name?: string; track?: string }
interface AltView { score?: Score | null; anchors?: Anchor[] }
interface Piece {
  id: string; title: string; score?: Score | null; anchors: Anchor[]; alt?: AltView;
  /** Tapped bar times of the PDF, for every voice. */
  bars?: BarTime[];
  tracks: Track[]; segments?: unknown; linked?: boolean; verseCount?: number;
  /** Times that lost to another one on the same line and point, until someone settles it. */
  loose?: { t: number; pid?: string }[];
  mapTrack?: string | null; noAutoStart?: unknown;
  part?: string; note?: string; created?: number; updated?: number; used?: number; demo?: boolean;
  videos?: Video[]; video?: Video; verses?: number[]; verseRow?: boolean; verse?: any;
  /** Where the song came from (a playlist), where it was uploaded, and the version it started from. */
  src?: any; pub?: any; sync?: { rev?: string | null; fp?: string; at?: number; vs?: string };
  /** The singer's own, only on this device: never in map.json (docs/developers.md). */
  myVerses?: number[]; myRow?: boolean; myNote?: string;
  userTrack?: string; activeTrack?: string | null; activeVideo?: string | null; showVideo?: boolean;
  split?: boolean; noViews?: boolean; layoutChosen?: boolean; zoom?: number; compZoom?: number; vstate?: Record<string, any>; fresh?: boolean; tl?: any;
  /** vp: the singer's verses are apart from the suggested ones. tidy: see format.js. */
  vp?: number; tidy?: { of: string; fp: string };
  /** Only while the song is open, never saved: see 03-track-timings and 10-linking. */
  _tOn?: string | null; _shared?: TimingSets; _tb?: Map<string, number> | null; _pair?: Set<string>;
}
/** One view of a song (text or PDF); active = shown in the main pane, its times are in piece.anchors. */
interface View { score: Score; active: boolean }

/** A part of a text line that can have its own time. */
interface Seg {
  index: number; line: number; ch: number; end: number; brk: boolean; text?: string;
  empty?: boolean; mark?: boolean;
  /** The hidden line after the last one. */
  fin?: boolean;
  /** "[+]": the seg whose time this one shares. */
  with?: number;
}
/** What lyricModel() makes of a song's text. Line numbers past the real lines are copies of repeated sections. */
interface TextModel {
  lines: string[]; segs: Seg[]; lineSegs: Seg[][]; order: number[]; labels: string[]; fin: number;
  byKey: Map<string, number>; virt: Set<number>; srcOf: Map<number, number>; alts: Map<number, number[]>;
  copies: { li: number; src: number; same: boolean; lines: number[] }[];
  repOf: Map<number, { src: number; rep: number; sec: number }>;
  repSec: Map<number, { src: number; lines: number[] }>; sameSec: Map<number, string>;
  prefixEnd: number[]; lineParts: Parts[]; timeParts: Parts[];
  /** Lines of the text itself; the ones after it are copies. */
  realCount: number;
  /** Per line: who a label is for, marks around it, the voices of a section, a section's settings and tracks. */
  partLbl: Parts[]; voiceLbl: string[]; marks: boolean[]; lblMarks: string[]; secVoice: Parts[]; secSet: any[]; secTracks: any[]; tagAt: any[];
  inhPart: boolean[]; joinPrev: boolean[]; noteOff: any; withOf: number[];
  emptySec: Set<number>; ebar: Map<number, number>; ebarOf: Map<number, number>; unused: Set<number>;
  /** "[+]" groups: the segs that share the time of this one. */
  mates: Map<number, number[]>;
  /** The last routeSegs() result. */
  _rt?: any;
}
/** How text parts and PDF points belong together (linkMaps). */
interface LinkMaps { segPt: number[]; ptSeg: number[]; ptSegs: number[][]; jumps: Map<number, number>; isStart: (seg: number) => boolean }
/** A section of the text, with the times of its lines (copySections). */
interface TextSection { name: string; lines: number[]; src: { j: number; k: number; t: number }[] }

/** An event of the page's own controls: `target` is always an element here. */
type UiEvent = MouseEvent & KeyboardEvent & PointerEvent & InputEvent & TouchEvent & WheelEvent & { readonly target: HTMLInputElement };

declare function tx(text: string, vars?: Vars): string;
declare function txn(text: string, n: number, vars?: Vars): string;
/** What "Clear times…" clears: this line, its section, this line and the ones below, or everything. */
type ClearScope = 'line' | 'section' | 'from' | 'all';

/** The menus and sheets, src/ui/. */
declare const UI: typeof import('./ui/index');
type SheetView = import('svelte').Component<any>;

/* The other scripts of the page, not in TypeScript yet. */
declare const PPS: any, PPI: any, PPF: any, PPUpdate: any, fflate: any;
declare let tpDirty: any;
interface Window { [name: string]: any }
// Handlers written for UiEvent, on the page and on elements.
interface Document {
  addEventListener(type: string, fn: (e: UiEvent) => any, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, fn: (e: UiEvent) => any, options?: boolean | EventListenerOptions): void;
}
interface HTMLElement {
  addEventListener(type: string, fn: (e: UiEvent) => any, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, fn: (e: UiEvent) => any, options?: boolean | EventListenerOptions): void;
}
