<!-- Which tracks have a section ("[Pitches | Bass, Tenor]"). now: as written in the text, when no track fits. -->
<script lang="ts">
  let { tracks, now, save }: { tracks: { t: Track; name: string; on: boolean }[]; now?: string; save: (names: string[]) => void } = $props();
  const on = $state(tracks.map(x => x.on));
</script>
<p class="muted" style="margin-top:0">{tx('Pick the tracks that have this section, for example starting pitches that only one track plays. Singers on other tracks won’t see it. None picked = all tracks.')}</p>
<div class="alist">{#each tracks as x, i (x.t.id)}<label class="opt"><div><b>{trackLabel(x.t)}</b></div><input type="checkbox" bind:checked={on[i]}></label>{/each}</div>
{#if now && !tracks.length}<p class="muted small">{tx('Now: {join}', { join: now })}</p>{/if}
<div class="row"><button class="btn" style="flex:1" onclick={() => save([])}>{tx('All tracks')}</button><button class="btn primary" style="flex:1" onclick={() => save(tracks.filter((_, i) => on[i]).map(x => x.name))}>{tx('Save')}</button></div>
