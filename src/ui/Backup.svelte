<!-- Back up all songs, or the ones ticked, in one file; restore them from it. See 29c-backup.ts. -->
<script lang="ts">
  import PickSongs from './PickSongs.svelte';
  import type { PickRow, Picks } from './rows.svelte';
  let { rows, start }: { rows: PickRow[]; start?: Picks } = $props();
  const whole = (l: PickRow[]): Picks => new Map(l.map(r => [r.id, { song: true, files: new Set(r.files.map(f => f.id)) }]));
  // From Manage songs: what was ticked there; a song with only some files ticked comes with those.
  let picks = $state.raw<Picks>(start?.size ? new Map([...start].map(([id, k]) => [id, { song: true, files: k.files }])) : whole(rows));
  const older = rows.filter(r => r.older).length, last = ls.get('backupAt', 0);
  const sizes = $derived.by(() => { const m = new Map<string, number>(); for (const r of rows) { const k = picks.get(r.id); if (k?.song) for (const f of r.files) if (k.files.has(f.id)) m.set(f.id, f.size); } return m; });
  const n = $derived([...picks.values()].filter(k => k.song).length), size = $derived([...sizes.values()].reduce((a, b) => a + b, 0));
  async function go() { if (await startBackup(picks, size)) closeSheet(); }
</script>
<p class="small" style="margin:0">{tx('Saves your songs with recordings, scores, texts and times in one file, also your notes, playlists and settings. Keep the file to yourself: anyone who has it can open the songs.')}{#if last}{' '}<span class="muted">{tx('Last backup: {date}', { date: PPI.date(last) })}</span>{/if}</p>
<details class="pk-more" open={!!start?.size}><summary title={tx('Choose what goes into the backup')}>{tx('Choose songs and files')}</summary>
  <div class="pk-body">{#if older}<button class="btn" type="button" title={tx('Takes the tick off older versions of the same song')} onclick={() => { picks = whole(rows.filter(r => !r.older)); }}>{tx('Latest versions only')}</button>{/if}
  <PickSongs {rows} bind:picks /></div></details>
<div class="pk-foot"><span role="status"><b>{txn('{n} songs', n)}</b> · {fmtSize(size)}</span><button class="btn primary" id="backupGo" type="button" title={tx('Save the backup file')} disabled={!n} onclick={go}>{tx('Back up…')}</button></div>
<div class="opt"><div><b>{tx('Restore a backup')}</b><span class="muted">{tx('Brings the songs of a backup file back. You see what is in it first.')}</span></div><button class="btn" id="restoreGo" type="button" title={tx('Pick a backup file')} onclick={() => pickBackup()}>{tx('Choose file…')}</button></div>
<p class="muted small" style="margin:0">{tx('Not in the backup: passwords of playlists and the keys of your online storage.')}</p>
