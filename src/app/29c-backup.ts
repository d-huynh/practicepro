/* ---------- Back up, restore and manage all songs (Dan 2027-01-02) ---------- */
// A backup is a zip: a folder per song with its files and song.json (the song as it is stored, with the singer's own notes
// and choices), and BACKUP with the list of it all, the playlists and the settings. What can't be read on purpose stays out:
// keys of playlists and songs (format.js, PPF.keys) and the keys of the online storage.
const BACKUP = 'practicepro-backup.json';
interface BackupIndex {
  format: string; version: number; made: string; app?: string;
  songs: { id: string; title: string; path: string; files: string[]; used?: number; updated?: number }[];
  files: Record<string, { path: string; name?: string; type?: string; size: number; own?: number }>;
  playlists?: any[]; localPls?: any[]; mediaBase?: string; plSongs?: Record<string, any>; settings?: Record<string, unknown>;
}
type Job = import('../ui/rows.svelte').Job;
type PickRow = import('../ui/rows.svelte').PickRow;
type Picks = import('../ui/rows.svelte').Picks;
// Besides the settings of settings.js. Only these names are ever written or read, so a storage key can't get in or out.
const OWN_SETTINGS = ['lang', 'myVoices', 'myPart', 'myDiv', 'partAsked', 'dlParts', 'viewOnly'], OLD_SETTINGS = ['lyricSize', 'scrollSpeed', 'lineView'];

/* One job at a time; the others wait. They go on while you use the app, and show above the library (JobBar.svelte). */
const STOP = new Error('stopped');
const jobsBusy = () => UI.jobs.list.some(j => j.state === 'run' || j.state === 'wait');
const stopIf = (j: Job) => { if (j.off.signal.aborted) throw STOP; };
const spaceOr = (e: any): string => e?.name === 'QuotaExceededError' ? tx('there is no space left on this device') : e?.message || String(e);
const stayHere = (e: BeforeUnloadEvent) => e.preventDefault();
let jobLock: WakeLockSentinel | null = null;
function keepAwake() { if (jobsBusy() && !document.hidden && (!jobLock || jobLock.released)) navigator.wakeLock?.request('screen').then(w => { if (jobsBusy()) jobLock = w; else w.release(); }).catch(() => {}); }
document.addEventListener('visibilitychange', keepAwake);
function addJob(kind: 'backup' | 'restore', run: (j: Job) => Promise<unknown>) {
  const j = new UI.Job(kind, run), idle = !jobsBusy();
  UI.jobs.list = [...UI.jobs.list, j]; $('#libMain').scrollTop = 0; if (idle) runJobs(); return j;
}
const dropJob = (j: Job) => { UI.jobs.list = UI.jobs.list.filter(x => x !== j); };
function stopJob(j: Job) { if (j.state === 'wait') dropJob(j); else j.off.abort(); }
async function runJobs() {
  window.addEventListener('beforeunload', stayHere as any);
  for (let j; (j = UI.jobs.list.find(x => x.state === 'wait'));) {
    j.state = 'run'; keepAwake();
    try { await j.run(j); if ((j.state as string) === 'run') j.state = 'done'; }
    catch (e: any) { if (e === STOP || j.off.signal.aborted) j.state = 'stopped'; else { console.warn(e); j.state = 'failed'; j.text = [spaceOr(e), ...j.text]; } }
    j.after?.();
    if (piece) toast(j.kind === 'backup' ? (j.state === 'failed' ? tx('The backup failed. See the library.') : j.state === 'stopped' ? tx('Backup stopped.') : tx('The backup is ready. See the library.')) : j.state === 'failed' ? tx('Restoring failed. See the library.') : j.state === 'stopped' ? tx('Restoring stopped.') : tx('Your songs are restored.'), 5000);
  }
  window.removeEventListener('beforeunload', stayHere as any);
  jobLock?.release().catch(() => {}); jobLock = null;
}

/* The songs with their sizes, for the lists of Backup and Manage songs. */
// Nothing online has this version: made here and not uploaded, or changed since.
function onlyHere(p: Piece) {
  if (p.demo) return false; if (!p.src?.key && !p.pub?.key) return true;
  const e = PPF.edited(p, mapJSON(p)); return e === true || (e === null && !!p.pub && (p.updated || 0) > (p.pub.up || 0));
}
// "Keep both" and "Duplicate" leave several versions of a song here. Two songs are versions of one when they have the same title,
// not counting the date or "(copy)" behind it, and come from the same song online or share a file. The title alone isn't enough:
// there are many songs called Ave Maria. Only for songs without files, one title with such an ending and one without count.
const COPY_END = (() => { const ends = ['de', 'uk', 'en'].map(l => ({ de: 'Kopie', uk: 'копія', en: 'copy' })[l]).join('|'); return new RegExp(`( \\((\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d|${ends})\\))+$`, 'i'); })();
function markOlder(rows: PickRow[]) {
  const base = (t: string) => t.replace(COPY_END, '').trim().toLowerCase(), groups = new Map<string, typeof rows>();
  for (const r of rows) { const k = base(r.title); if (k) groups.set(k, [...groups.get(k) || [], r]); }
  const key = (r: typeof rows[0]) => r.p?.src?.key || r.p?.pub?.key;
  const same = (a: typeof rows[0], b: typeof rows[0]) => (key(a) && key(a) === key(b)) || a.files.some(f => b.files.some(g => g.id === f.id)) || (!a.files.length && !b.files.length && COPY_END.test(a.title) !== COPY_END.test(b.title));
  for (const g of groups.values()) for (const r of g) r.older = g.some(x => x !== r && same(r, x) && (x.updated > r.updated || (x.updated === r.updated && x.id > r.id)));
}
async function pickRows() {
  const media = await idb.all('media') as any[], sizes = new Map<string, number>(media.map(m => [m.id, m.size || m.blob?.size || 0])), names = new Map<string, string>(media.map(m => [m.id, m.name]));
  const rows = (await idb.all('pieces') as Piece[]).map(p => {
    const files: { id: string; name: string; size: number }[] = [], add = (r: FileRef | Score, name: string) => { if (r.id && sizes.has(r.id) && !files.some(f => f.id === r.id)) files.push({ id: r.id, name, size: sizes.get(r.id)! }); };
    for (const sc of [p.score, p.alt?.score]) for (const f of scoreFiles(sc)) add(f, f.name || tx('Score'));
    for (const t of byVoice(p.tracks || [])) { add(t, trackLabel(t)); for (const m of t.more || []) add(m, trackLabel(t) + ' · ' + (m.name || '')); }
    for (const id of pieceMediaIds(p)) if (id) add({ id }, names.get(id) || '');
    return { id: p.id, title: p.title || tx('Untitled'), about: p.part || '', files, size: files.reduce((s, f) => s + f.size, 0), used: Math.max(p.used || 0, p.updated || 0), updated: p.updated || 0, only: onlyHere(p), p };
  }) as PickRow[];
  markOlder(rows); return rows;
}

/* ---------- Manage songs: delete several ---------- */
async function manageSheet() { const rows = await pickRows(); showSheet(() => tx('Manage songs'), UI.Manage, { rows }); }
// The files that go: those no song needs any more. One that another song still uses stays.
function filesToGo(rows: PickRow[], picks: Picks) {
  const out = new Map<string, number>(), stay = new Set<string>();
  for (const r of rows) { const k = picks.get(r.id); for (const f of r.files) if (k?.song || k?.files.has(f.id)) out.set(f.id, f.size); else stay.add(f.id); }
  for (const id of stay) out.delete(id);
  return out;
}
async function deletePicks(rows: PickRow[], picks: Picks) {
  if (jobsBusy()) throw new Error(tx('wait until the backup or restore is over'));
  const ids = rows.filter(r => picks.get(r.id)?.song).map(r => r.id), files = filesToGo(rows, picks);
  await removePieces(ids); for (const id of files.keys()) await idb.del('media', id);
  await window.PP.renderLibrary();
}

/* ---------- Back up ---------- */
async function backupSheet(picks?: Picks) { const rows = await pickRows(); showSheet(() => tx('Back up and restore'), UI.Backup, { rows, start: picks }); }
// A song's key that is still readable here (a browser that can't store keys) gets its name instead.
async function withoutKeys(p: any) {
  for (const x of ['src', 'pub']) if (p[x]?.k && !PPF.keys.isName(p[x].k)) { const { k, ...rest } = p[x]; try { rest.k = await PPF.keys.nameOf(k); } catch {} p[x] = rest; }
  return p;
}
function backupSettings() {
  const out: Record<string, unknown> = { settingsV: ls.get('settingsV', 0) };
  for (const k of [...PPS.changed(), ...OWN_SETTINGS]) { const v = ls.get(k); if (v !== undefined) out[k] = v; }
  return out;
}
const fileName = (s: string) => (s || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || '_';
function unused(name: string, taken: Set<string>) {
  const dot = /\.[^.]{1,5}$/.exec(name)?.[0] || '', stem = name.slice(0, name.length - dot.length); let n = name;
  for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${stem} (${k})${dot}`;
  taken.add(n.toLowerCase()); return n;
}
async function buildBackup(j: Job, picks: Picks) {
  const zip = new ZipWriter(), dirs = new Set<string>(), lost: string[] = [];
  const ix: BackupIndex = { format: 'practicepro-backup', version: 1, made: new Date().toISOString(), app: window.PP_VERSION, songs: [], files: {}, settings: backupSettings() };
  for (const [id, pick] of picks) {
    stopIf(j); if (!pick.song) continue;
    const p = await idb.get('pieces', id) as Piece | undefined; if (!p) continue;
    j.now = p.title || tx('Untitled');
    const dir = unused(fileName(j.now), dirs) + '/', names = new Set(['song.json']), refs = new Map<string, FileRef | Score>(), mine: string[] = [];
    for (const sc of [p.score, p.alt?.score]) for (const f of scoreFiles(sc)) refs.set(f.id, f);
    for (const t of p.tracks || []) { refs.set(t.id, t); for (const m of t.more || []) refs.set(m.id, m); }
    for (const fid of pieceMediaIds(p)) if (fid && !refs.has(fid)) refs.set(fid, { id: fid });   // files a song keeps besides, such as the original of a cleaned scan
    for (const [fid, ref] of refs) {
      if (!pick.files.has(fid)) continue;
      if (ix.files[fid]) { mine.push(fid); continue; }
      stopIf(j); const m = await idb.get('media', fid) as any; if (!m?.blob) { lost.push(`${j.now}: ${ref.name || fid}`); continue; }
      const path = dir + unused(fileName(ref.name || m.name || 'file'), names), was = j.done;
      try { await zip.file(path, m.blob, n => { j.done += n; stopIf(j); }); }
      catch (e) { if (e === STOP) throw e; console.warn(e); j.done = was + m.blob.size; lost.push(`${j.now}: ${ref.name || fid}`); continue; }
      ix.files[fid] = { path, name: m.name, type: m.type, size: m.blob.size, own: m.own || undefined }; mine.push(fid);
    }
    zip.text(dir + 'song.json', JSON.stringify(await withoutKeys(p)));
    ix.songs.push({ id, title: j.now, path: dir + 'song.json', files: mine, used: p.used, updated: p.updated });
  }
  const has = new Set(ix.songs.map(s => s.id));
  ix.playlists = ls.get('playlists', []).map((x: any) => ({ code: x.code, title: x.title, used: x.used }));
  ix.localPls = ls.get('localPls', []).map((x: any) => ({ ...x, songs: x.songs.filter((id: string) => has.has(id)) }));
  ix.mediaBase = ls.get('mediaBase', '') || undefined; ix.plSongs = ls.get('plSongs', {});
  zip.text(BACKUP, JSON.stringify(ix)); j.now = '';
  return { blob: zip.done(), songs: ix.songs.length, lost };
}
// Chrome and Edge, also on Android, can write straight into a file the person picks. Elsewhere the finished file is handed to
// the browser's own download. Either way it is never in memory as a whole.
async function startBackup(picks: Picks, size: number) {
  const d = new Date(), z = (n: number) => String(n).padStart(2, '0'), name = `PracticePro-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.zip`;
  let to: any = null;
  if (window.showSaveFilePicker) try { to = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'PracticePro', accept: { 'application/zip': ['.zip'] } }] }); }
  catch (e: any) { if (e?.name === 'AbortError') return false; console.warn(e); }
  const j = addJob('backup', async j => {
    let out: any = null;
    try {
      const { blob, songs, lost } = await buildBackup(j, picks), sum = [txn('{n} songs saved', songs) + ' · ' + fmtSize(blob.size), ...(lost.length ? [tx('Could not be read, so not in the backup: {names}', { names: lost.join(', ') })] : [])];
      if (to) {
        out = await to.createWritable();
        for (let o = 0; o < blob.size; o += 2 * PIECE_OF_FILE) { stopIf(j); const b = blob.slice(o, o + 2 * PIECE_OF_FILE); await out.write(b); j.done += b.size; }
        stopIf(j); await out.close(); out = null;
        if ((await to.getFile()).size !== blob.size) throw new Error(tx('the file is not complete'));
        ls.set('backupAt', Date.now()); j.text = sum; return;
      }
      j.text = sum; j.state = 'ready';
      j.action = { text: tx('Save file'), go: async () => {
        // The phone's share sheet reads the whole file into memory, so it is only for small ones.
        if (blob.size < 1e8 ? await saveFile(name, blob) : downloadFile(name, blob, 36e5)) { ls.set('backupAt', Date.now()); j.state = 'done'; }
      } };
    } catch (e) { await out?.abort?.().catch(() => {}); await to?.remove?.().catch(() => {}); throw e; }
  });
  j.total = size * (to ? 2 : 1) || 1;
  return true;
}

/* ---------- Restore ---------- */
type RestoreMode = 'mine' | 'file' | 'both';
interface Backup { f: File; list: Map<string, ZipEntry>; pre: string; ix: BackupIndex; rows: PickRow[]; other: Set<string>; same: number; need: number; fresh: boolean }
const backupAtIn = (l: Map<string, ZipEntry> | null) => l && [...l.keys()].find(k => k === BACKUP || k.endsWith('/' + BACKUP));
async function isBackup(f: File) { try { return /zip/i.test(f.type + f.name) && !!backupAtIn(await zipList(f)); } catch { return false; } }
const unzipJSON = async (b: Pick<Backup, 'f' | 'list' | 'pre'>, path: string, max: number) => { const e = b.list.get(b.pre + path); if (!e) throw new Error(tx('{name}: could not be read', { name: path })); return JSON.parse(new TextDecoder().decode(await zipRead(b.f, e, max))); };
// A song out of a backup, if it has the shape of one.
async function songIn(b: Pick<Backup, 'f' | 'list' | 'pre'>, s: BackupIndex['songs'][0]): Promise<Piece> {
  const p = await unzipJSON(b, s.path, MAP_MAX), okScore = (sc: any) => !sc || (typeof sc.kind === 'string' && (sc.kind !== 'images' || Array.isArray(sc.items)));
  if (!p || p.id !== s.id || !Array.isArray(p.tracks) || p.tracks.some((t: any) => typeof t?.id !== 'string') || !Array.isArray(p.anchors) || !okScore(p.score) || !okScore(p.alt?.score)) throw new Error(tx('{name}: could not be read', { name: s.title }));
  p.title = String(p.title ?? ''); if (p.videos) p.videos = Array.isArray(p.videos) ? p.videos.filter((v: any) => /^[\w-]{11}$/.test(v?.id)) : undefined; delete p.video;
  return p;
}
// The same song with the same content, and no note of one's own that would get lost.
const sameSong = (a: Piece, b: Piece) => contentFp(a) === contentFp(b) && (!b.myNote || !a.myNote || a.myNote === b.myNote);
async function readBackup(f: File): Promise<Backup> {
  const list = await zipList(f), at = backupAtIn(list); if (!list || !at) throw new Error(tx('this file is not a PracticePro backup, or it is cut off'));
  const b = { f, list, pre: at.slice(0, -BACKUP.length) }, ix: BackupIndex = await unzipJSON(b, BACKUP, 2e8);
  if (ix?.format !== 'practicepro-backup' || !Array.isArray(ix.songs) || !ix.files) throw new Error(tx('this file is not a PracticePro backup, or it is cut off'));
  if (ix.version > 1) throw new Error(tx('this backup was made with a newer version of the app. Update the app first'));
  ix.songs = ix.songs.filter(s => typeof s?.id === 'string' && typeof s.path === 'string' && Array.isArray(s.files));
  const here = new Map((await idb.all('pieces') as Piece[]).map(p => [p.id, p])), have = new Set(await idb.keys('media') as string[]), other = new Set<string>(); let same = 0;
  for (const s of ix.songs) { const p = here.get(s.id); if (p) try { if (sameSong(p, await songIn(b, s))) same++; else other.add(s.id); } catch { other.add(s.id); } }
  const rows = ix.songs.map(s => { const files = s.files.filter(id => ix.files[id]).map(id => ({ id, name: ix.files[id].name || '', size: +ix.files[id].size || 0 })); return { id: s.id, title: String(s.title), files, size: files.reduce((n, x) => n + x.size, 0), used: s.used || 0, updated: s.updated || 0 }; });
  const need = Object.entries(ix.files).reduce((n, [id, x]) => n + (have.has(id) ? 0 : +x.size || 0), 0);
  return { ...b, ix, rows, other, same, need, fresh: ![...here.values()].some(p => !p.demo) };
}
function restoreSheet(fs: File[], mode?: RestoreMode) { showSheet(() => tx('Restore a backup'), UI.Restore, { f: fs[0], mode, next: () => fs.length > 1 ? restoreSheet(fs.slice(1)) : closeSheet() }); }
const pickBackup = (mode?: RestoreMode) => pickFile('.zip,application/zip,application/octet-stream', (f: File) => restoreSheet([f], mode));
// Song by song: first its files, then the song itself, so what is there is always complete. Files and songs that are here
// already are passed over, so a restore that was stopped goes on where it was when the same file is picked again.
function startRestore(b: Backup, ids: string[], mode: RestoreMode, settings: boolean) {
  const j = addJob('restore', async j => {
    const have = new Set(await idb.keys('media') as string[]), picked = new Set(ids), vers = b.ix.plSongs || {}, bad: string[] = []; let added = 0, same = 0, kept = 0, n = 0;
    ls.set('restoreLeft', { name: b.f.name, n: 0, of: ids.length, mode });
    for (const s of b.ix.songs) {
      if (!picked.has(s.id)) continue; stopIf(j); j.now = String(s.title);
      const bytes = s.files.reduce((x, id) => x + (+b.ix.files[id]?.size || 0), 0), was = j.done;
      try {
        const p = await songIn(b, s), cur = await idb.get('pieces', s.id) as Piece | undefined, isSame = !!cur && sameSong(cur, p);
        if (cur && !isSame && mode === 'mine') kept++;
        else {
          for (const id of s.files) {
            const x = b.ix.files[id], e = x && b.list.get(b.pre + x.path); stopIf(j);
            if (!have.has(id)) try {
              if (!e) throw new Error(x?.path || id);
              const u8 = await zipRead(b.f, e), type = x.type || guessType(x.name || '');
              await idb.put('media', { id, name: x.name || id, type, size: u8.byteLength, added: Date.now(), ...(x.own ? { own: 1 } : {}), blob: new Blob([u8 as BlobPart], { type }) }); have.add(id);
            } catch (e: any) { if (e?.name === 'QuotaExceededError' || e?.name === 'NotReadableError') throw e; console.warn(e); bad.push(`${s.title}: ${x?.name || id}`); }
            j.done += +x?.size || 0;
          }
          stopIf(j);
          if (isSame) { same++; if (p.myNote && !cur!.myNote) await idb.change('pieces', s.id, (v: any) => { v.myNote = p.myNote; return true; }); }
          else if (cur && mode === 'both') {
            // Always the same id for the same copy, so going on with a restore doesn't make it twice.
            const c: any = p; c.title = PPF.copyName(p.title, p.updated); c.id = 'bk' + (await sha256(new TextEncoder().encode(s.id + contentFp(p)))).slice(0, 24);
            delete c.pub; delete c.sync; delete c.demo;
            if (await idb.get('pieces', c.id)) same++; else { await idb.put('pieces', c); added++; }
          } else {
            // Where it is online now counts, not where it was then.
            if (cur?.pub) p.pub = cur.pub; if (cur?.src) p.src = cur.src;
            if (cur && piece?.id === s.id) { dead.add(piece); goLibrary(); }
            await idb.put('pieces', p); added++; const k = p.src?.key;
            if (k && vers[k] !== undefined) { const v = ls.get('plSongs', {}); if (cur || v[k] === undefined) { v[k] = vers[k]; ls.set('plSongs', v); } }
            if (cur) await gcMedia(pieceMediaIds(cur));
          }
        }
      } catch (e: any) { if (e === STOP || e?.name === 'QuotaExceededError' || e?.name === 'NotReadableError') throw e; console.warn(e); bad.push(String(s.title)); }
      j.done = was + bytes; j.text = restoreSum(added, same, kept, bad);
      ls.set('restoreLeft', { name: b.f.name, n: ++n, of: ids.length, mode });
    }
    restoreLists(b.ix); if (settings) restoreSettings(b.ix.settings);
    localStorage.removeItem('pp.restoreLeft'); j.now = ''; j.text = restoreSum(added, same, kept, bad); askPersist();
    if (settings) j.action = { text: tx('Restart with the restored settings'), go: () => location.reload() };
  });
  j.total = ids.reduce((n, id) => n + (b.rows.find(r => r.id === id)?.size || 0), 0) || 1;
  // Whatever way it ends, the library shows what is there now.
  j.after = () => { if (j.state !== 'done') j.text = [...j.text, tx('To go on, pick the same file again. What is already here is passed over.')]; if (!piece) window.PP.renderLibrary(); };
}
const restoreSum = (added: number, same: number, kept: number, bad: string[]) => [added && txn('{n} songs restored', added), same && txn('{n} songs already here', same), kept && txn('{n} songs kept as they are here', kept), bad.length && tx('Damaged in the backup: {names}', { names: bad.join(', ') })].filter(Boolean) as string[];
// Playlists that aren't here yet. Ones with a password ask for it again.
function restoreLists(ix: BackupIndex) {
  const arr = (x: unknown): any[] => Array.isArray(x) ? x : [], l = ls.get('playlists', []), loc = ls.get('localPls', []);
  const add = arr(ix.playlists).filter(x => /^[a-z0-9][a-z0-9-]{4,58}[a-z0-9]$/.test(x?.code) && !l.some((y: any) => y.code === x.code)).map(x => ({ code: x.code, title: String(x.title || tx('Playlist')), used: +x.used || 0 }));
  if (add.length) ls.set('playlists', [...l, ...add]);
  const more = arr(ix.localPls).filter(x => typeof x?.id === 'string' && Array.isArray(x.songs) && !loc.some((y: any) => y.id === x.id)).map(x => ({ id: x.id, title: String(x.title || tx('Playlist')), songs: x.songs.filter((s: unknown) => typeof s === 'string'), updated: +x.updated || 0, ...(x.used ? { used: +x.used } : {}), ...(x.notes && typeof x.notes === 'object' ? { notes: x.notes } : {}) }));
  if (more.length) ls.set('localPls', [...loc, ...more]);
  if (typeof ix.mediaBase === 'string' && /^https:\/\//.test(ix.mediaBase) && !ls.get('mediaBase', '')) ls.set('mediaBase', ix.mediaBase);
}
// An older backup has settings of an older version: settings.js brings them up to date when the app opens again.
function restoreSettings(s: Record<string, unknown> | undefined) {
  if (!s || typeof s !== 'object') return;
  PPS.reset(PPS.changed());
  for (const [k, v] of Object.entries(s)) if (PPS.isSetting(k) || OWN_SETTINGS.includes(k) || OLD_SETTINGS.includes(k)) ls.set(k, v);
  ls.set('settingsV', Math.min(+(s.settingsV as number) || 0, ls.get('settingsV', 0)));
}
