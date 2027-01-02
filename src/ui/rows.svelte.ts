// What the library shows. src/app/13-library.ts puts the songs in, cloud.js the playlists; Library.svelte draws them.
export interface SongRow { p: Piece; meta: string; updated: string | null; /** When it was last worked on. */ t: number; size: number; /** All its files are on this device. */ stored: boolean }
export type SyncAction = 'update' | 'upload' | 'conflict' | 'unknown';

/** A song of a playlist, in the unfolded list. */
export class ListedSong {
  readonly title: string; readonly note?: string; readonly updated?: string | null;
  open!: () => unknown;
  sync?: () => unknown;
  /** Not on this device yet: a tap downloads it. */
  missing = $state(false);
  action = $state<SyncAction | null>(null);
  /** While it downloads: how far it is. */
  progress = $state<string | null>(null);
  checking = $state(false);
  constructor(o: { title: string; note?: string; updated?: string | null; open?: () => unknown }) { this.title = o.title; this.note = o.note; this.updated = o.updated; if (o.open) this.open = o.open; }
}

/** A playlist: from online storage, or made on this device (local). */
export class Playlist {
  readonly id: string; readonly local: boolean;
  title = $state(''); meta = $state(''); open = $state(false);
  /** The line about the lock, the playlist's note, and what stands in place of songs. */
  locked = $state(false); note = $state(''); empty = $state('');
  songs = $state.raw<ListedSong[]>([]);
  /** The one sync button for all songs that need something. */
  sync = $state.raw<{ action: SyncAction | 'mixed'; label: string; n: number; go: () => unknown } | null>(null);
  syncing = $state(false); syncChecking = $state(false);
  /** ↻ */
  canCheck = $state(false); checking = $state(false);
  t = 0;
  /** Of its songs on this device; stored: it has all of them. */
  size = 0; stored = false;
  toggle!: () => unknown; menu!: () => MenuItem[]; check?: () => unknown; unlock?: () => unknown; add?: () => unknown; upload?: () => unknown;
  constructor(id: string, local = false) { this.id = id; this.local = local; }
}

class Library {
  /** null: not read yet. */
  songs = $state.raw<SongRow[] | null>(null);
  lists = $state.raw<Playlist[]>([]);
  /** Search and filter above the list; they start anew with the app. The order is the setting libSort. */
  find = $state(''); only = $state<'all' | 'songs' | 'playlists' | 'stored'>('all');
}
export const library = new Library();

export interface MenuItem { text: string; go: () => unknown; danger?: boolean }

/** A backup or a restore: waiting, running, or over with something to say (src/app/29c-backup.ts). */
export class Job {
  readonly kind: 'backup' | 'restore';
  readonly run: (j: Job) => Promise<unknown>;
  /** ready: the file is made and waits for a tap on Save. */
  state = $state<'wait' | 'run' | 'ready' | 'done' | 'failed' | 'stopped'>('wait');
  /** In bytes, and the song it is at. */
  done = $state(0); total = $state(0); now = $state('');
  /** How it ended, line by line. */
  text = $state.raw<string[]>([]);
  action = $state.raw<{ text: string; go: () => unknown } | null>(null);
  readonly off = new AbortController();
  after?: () => unknown;
  constructor(kind: 'backup' | 'restore', run: (j: Job) => Promise<unknown>) { this.kind = kind; this.run = run; }
}
class Jobs { list = $state.raw<Job[]>([]) }
export const jobs = new Jobs();

/** A song in the list to pick from (PickSongs.svelte). */
export interface PickRow {
  id: string; title: string; about?: string; size: number; files: { id: string; name: string; size: number }[];
  used: number; updated: number;
  /** A newer version of the same song is there too. */
  older?: boolean;
  /** Nothing online has it, or it was changed here since. */
  only?: boolean;
  p?: Piece;
}
/** What is ticked. song: the song itself, with its text and times; files: of its recordings and scores. */
export type Picks = Map<string, { song: boolean; files: Set<string> }>;
