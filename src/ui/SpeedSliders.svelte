<!-- The horizontal and the vertical scrolling have a speed of their own (Dan 2026-12-23), stored as the milliseconds one
     scroll takes. To the right = faster, so the sliders hold 1100 minus the milliseconds: from 1000 ms to 100 ms. -->
<script lang="ts">
  import Range from './Range.svelte';
  import { now, refresh } from './state.svelte';
  const SUM = 1100;
</script>
<div class="field">
  {#each [['scrollMsX', tx('Horizontal scroll speed')], ['scrollMsY', tx('Vertical scroll speed')]] as [k, label] (k)}
    {const ms = $derived(now(() => ls.get(k)))}
    <div class="field"><label for={'opt-' + k}>{label}</label><Range id={'opt-' + k} min={100} max={1000} step={20} value={SUM - ms} text={tx('{offsetMs} ms', { offsetMs: ms })} oninput={v => { ls.set(k, SUM - v); refresh(); }} /></div>
  {/each}
  <span class="muted small">{tx('How long one scroll takes. Further to the right is faster.')}</span></div>
