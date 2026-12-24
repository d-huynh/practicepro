// What the library shows. src/app/13-library.ts puts the songs in, cloud.js the playlists; Library.svelte draws them.
export interface SongRow { p: Piece; meta: string; updated: string | null; /** When it was last worked on. */ t: number }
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
  toggle!: () => unknown; menu!: () => MenuItem[]; check?: () => unknown; unlock?: () => unknown; add?: () => unknown; upload?: () => unknown;
  constructor(id: string, local = false) { this.id = id; this.local = local; }
}

class Library {
  /** null: not read yet. */
  songs = $state.raw<SongRow[] | null>(null);
  lists = $state.raw<Playlist[]>([]);
}
export const library = new Library();

export interface MenuItem { text: string; go: () => unknown; danger?: boolean }
