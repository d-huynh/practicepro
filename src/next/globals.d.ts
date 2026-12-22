// The shapes the timing and point logic works with, and what other files put on the page (i18n.js, format.js, cloud.js,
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
interface TimingSets { lyrics?: Anchor[]; sheet?: Anchor[] }
type ViewKind = keyof TimingSets;

interface Track {
  id: string; name?: string; durationMs?: number;
  parts?: string[]; segments?: AudioRow[];
  more?: { id: string; durationMs?: number }[];
  /** Its own timing, or the id of the track whose timing it uses. Neither = the shared one. */
  times?: TimingSets; timingOf?: string;
}
interface Point { id: string; page: number; pt: number[]; seg?: number[] }
interface Score {
  kind: string; text?: string; breaks?: number[][];
  points?: Point[]; links?: { line: number; ch: number; point: number }[];
}
interface AltView { score?: Score; anchors?: Anchor[] }
interface Piece {
  id: string; title: string; score?: Score; anchors: Anchor[]; alt?: AltView;
  tracks: Track[]; segments?: unknown; linked?: boolean; verseCount?: number;
  /** Times that lost to another one on the same line and point, until someone settles it. */
  loose?: { t: number; pid?: string }[];
  mapTrack?: string; noAutoStart?: unknown;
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
}
/** How text parts and PDF points belong together (linkMaps). */
interface LinkMaps { segPt: number[]; ptSeg: number[]; ptSegs: number[][]; jumps: Map<number, number>; isStart: (seg: number) => boolean }
/** A section of the text, with the times of its lines (copySections). */
interface TextSection { name: string; lines: number[]; src: { j: number; k: number; t: number }[] }

declare function tx(text: string, vars?: Vars): string;
declare function txn(text: string, n: number, vars?: Vars): string;
/** What "Clear times…" clears: this line, its section, this line and the ones below, or everything. */
type ClearScope = 'line' | 'section' | 'from' | 'all';
