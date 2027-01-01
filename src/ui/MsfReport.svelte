<!-- After an import from MobileSheets: what came along and what didn't, song by song. See 29a-mobilesheets.ts. -->
<script lang="ts">
  let { list }: { list: MsfResult[] } = $props();
  const one = list.length === 1, n = (s: MsfResult['state']) => list.filter(r => r.state === s).length;
  const sum = [n('new') && txn('{n} songs added', n('new')), n('here') && txn('{n} songs already here', n('here')), n('failed') && txn('{n} could not be imported', n('failed'))].filter(Boolean).join(' · ');
  async function open(id: string) { closeSheetNow(); await openPiece(id); }
</script>
{#snippet body(r: MsfResult)}
  {#if r.state === 'failed'}<p class="small ms-bad">{tx('Could not be imported: {error}', { error: r.error! })}</p>
  {:else}
    {#if r.state === 'here'}<p class="small">{tx('This song is already on this device. Nothing was changed.')}</p>{/if}
    <span class="lbl2">{r.state === 'here' ? tx('In the file') : tx('Imported')}</span>
    <ul class="ms-l ms-yes">{#each r.got as x}<li>{x}</li>{/each}</ul>
    {#if r.left.length}<span class="lbl2">{tx('Not imported')}</span><ul class="ms-l ms-no">{#each r.left as x}<li>{x}</li>{/each}</ul>{/if}
  {/if}
{/snippet}
<p class="small" id="msSum" style="margin:0"><b>{sum}</b></p>
{#each list as r}
  {#if one}<div class="ms-one"><b>{r.title}</b>{@render body(r)}</div>
  {:else}<details class="ms-song" open={r.state === 'failed'}><summary><b>{r.title}</b><span class="muted small">{r.state === 'failed' ? tx('not imported') : r.state === 'here' ? tx('already here') : r.left.length ? tx('partly imported') : tx('all imported')}</span></summary>
    {@render body(r)}{#if r.id}<button class="btn" type="button" title={tx('Open this song')} onclick={() => open(r.id!)}>{tx('Open')}</button>{/if}</details>{/if}
{/each}
{#if list.some(r => r.id)}<span class="muted small">{tx('Of the song details only the title is imported, not the artist, album or key, for example. Your songs in MobileSheets stay as they are.')}</span>{/if}
{#if one && list[0].id}<div class="actions"><button class="btn primary" type="button" onclick={() => open(list[0].id!)}>{tx('Open song')}</button></div>{/if}
