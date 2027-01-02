<!-- What is in a backup, what of it is here already, and what to do with songs that differ. next: after the start. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import OptCheck from './OptCheck.svelte';
  import PickSongs from './PickSongs.svelte';
  import type { Picks } from './rows.svelte';
  let { f, mode: first, next }: { f: File; mode?: RestoreMode; next: () => void } = $props();
  let b = $state.raw<Backup | null>(null), error = $state(''), free = $state(Infinity), mode = $state<RestoreMode>(first || 'mine'), settings = $state(false), picks = $state.raw<Picks>(new Map()), gone = false;
  (async () => {
    try { const x = await readBackup(f); if (gone) return; picks = new Map(x.rows.map(r => [r.id, { song: true, files: new Set(r.files.map(y => y.id)) }])); settings = x.fresh && !!x.ix.settings; b = x; }
    catch (e: any) { error = e?.message || String(e); }
    try { const s = await navigator.storage?.estimate?.(); if (s?.quota) free = s.quota - (s.usage || 0); } catch {}
  })();
  onDestroy(() => { gone = true; });
  const ids = $derived([...picks.keys()]), other = $derived(ids.filter(id => b?.other.has(id)).length);
  const ways: [RestoreMode, string, string][] = [['mine', tx('Keep mine'), tx('These songs stay as they are on this device.')], ['file', tx('Use the backup’s'), tx('The songs here are replaced. Changes made since the backup are lost.')], ['both', tx('Keep both'), tx('The backup’s version is added as a copy, with its date in the name.')]];
  function go() { startRestore(b!, ids, mode, settings); next(); }
</script>
{#if error}<p role="alert">{tx('Could not open that file: {error}', { error })}</p>
{:else if !b}<p class="muted" role="status">{tx('Reading {name}…', { name: f.name })}</p>
{:else}
  <p style="margin:0"><b>{txn('{n} songs', b.rows.length)}</b>{' · '}{fmtSize(f.size)}{b.ix.made ? ' · ' + tx('made {date}', { date: PPI.date(Date.parse(b.ix.made)) }) : ''}{#if b.same}<br><span class="muted small">{txn('{n} songs already here', b.same)}</span>{/if}</p>
  {#if other}<div class="field" id="rsMode"><span class="lbl2">{txn('{n} songs are different here', other)}</span>
    {#each ways as [v, title, sub]}<label class="opt"><div><b>{title}</b><span class="muted">{sub}</span></div><input type="radio" name="rsMode" value={v} bind:group={mode}></label>{/each}</div>{/if}
  {#if b.ix.settings}<OptCheck id="rsSet" title={tx('Settings too')} sub={tx('Look, scrolling, language and voices, as they were on the device of the backup.')} checked={settings} onchange={on => { settings = on; }} />{/if}
  <details class="pk-more"><summary title={tx('Choose what to restore')}>{tx('Choose songs')}</summary><div class="pk-body"><PickSongs rows={b.rows} bind:picks plain sort="name" /></div></details>
  {#if b.need > free}<p class="small" role="alert" style="margin:0">{tx('This may not fit: it needs {a}, and about {b} is free for the app.', { a: fmtSize(b.need), b: fmtSize(free) })}</p>{/if}
  <div class="pk-foot"><span>{txn('{n} songs', ids.length)}</span><button class="btn primary" id="rsGo" type="button" title={tx('Bring these songs back')} disabled={!ids.length} onclick={go}>{tx('Restore')}</button></div>
{/if}
