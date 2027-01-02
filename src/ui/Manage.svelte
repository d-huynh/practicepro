<!-- What takes up space on this device, and deleting several songs or files at once. -->
<script lang="ts">
  import PickSongs from './PickSongs.svelte';
  import type { PickRow, Picks } from './rows.svelte';
  let { rows: first }: { rows: PickRow[] } = $props();
  let rows = $state.raw(first), picks = $state.raw<Picks>(new Map()), ask = $state(false), busy = $state(false);
  const songs = $derived(rows.filter(r => picks.get(r.id)?.song)), some = $derived(rows.filter(r => { const k = picks.get(r.id); return k && !k.song && k.files.size; }));
  const nFiles = $derived(some.reduce((n, r) => n + picks.get(r.id)!.files.size, 0)), freed = $derived([...filesToGo(rows, picks).values()].reduce((a, b) => a + b, 0));
  const only = $derived(songs.filter(r => r.only)), rest = $derived(songs.filter(r => !r.only));
  const total = $derived([...new Map(rows.flatMap(r => r.files.map(f => [f.id, f.size] as [string, number]))).values()].reduce((a, b) => a + b, 0));
  const what = $derived([songs.length && txn('{n} songs', songs.length), nFiles && txn('{n} single files', nFiles)].filter(Boolean).join(' + '));
  async function del() {
    busy = true;
    try { await deletePicks(rows, picks); toast(tx('Deleted: {what}.', { what })); rows = await pickRows(); picks = new Map(); ask = false; }
    catch (e: any) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
    busy = false;
  }
</script>
{#if ask}
  <p style="margin:0"><b>{tx('Delete {what} from this device?', { what })}</b><br><span class="muted">{tx('This frees {size} and can’t be undone. Files in online storage stay.', { size: fmtSize(freed) })}</span></p>
  {#if only.length}<div class="mg-l only"><span class="lbl2">{txn('{n} songs are only on this device, or changed here', only.length)}</span><ul>{#each only as r (r.id)}<li>{r.title}</li>{/each}</ul></div>{/if}
  {#if rest.length}<div class="mg-l"><span class="lbl2">{tx('Also online')}</span><ul>{#each rest as r (r.id)}<li>{r.title}</li>{/each}</ul></div>{/if}
  {#if some.length}<div class="mg-l"><span class="lbl2">{tx('Single files, the songs stay')}</span><ul>{#each some as r (r.id)}<li>{r.title}{r.only ? ` (${tx('only on this device')})` : ''}: {r.files.filter(f => picks.get(r.id)!.files.has(f.id)).map(f => f.name).join(', ')}</li>{/each}</ul></div>{/if}
  <div class="pk-foot"><button class="btn" type="button" title={tx('Back to the list')} onclick={() => { ask = false; }}>{tx('Back')}</button><button class="btn danger" id="mgYes" type="button" title={tx('Delete these for good')} disabled={busy} onclick={del}>{tx('Delete')}</button></div>
{:else}
  <p class="small" style="margin:0">{tx('Your songs take up {size}. Tick what you want to delete or back up.', { size: fmtSize(total) })}</p>
  <PickSongs {rows} bind:picks byFile />
  <div class="pk-foot"><span role="status">{#if what}<b>{what}</b> · {tx('frees {size}', { size: fmtSize(freed) })}{:else}<span class="muted">{tx('Nothing ticked')}</span>{/if}</span>
    <button class="btn" id="mgSave" type="button" title={tx('Save the ticked songs in a file')} disabled={!what} onclick={() => backupSheet(picks)}>{tx('Back up…')}</button>
    <button class="btn danger" id="mgDel" type="button" title={tx('Delete the ticked songs and files from this device')} disabled={!what} onclick={() => { ask = true; }}>{tx('Delete…')}</button></div>
{/if}
