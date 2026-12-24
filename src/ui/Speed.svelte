<!-- Slow / Normal / Fast for one direction: scrollMsX (sideways) or scrollMsY (up and down, and the fade to the next system).
     Settings › Advanced has a slider for each. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { k = 'scrollMsX' }: { k?: 'scrollMsX' | 'scrollMsY' } = $props();
  const items: [number, string][] = [[SCROLL_MS.slow, tx('Slow')], [SCROLL_MS.normal, tx('Normal')], [SCROLL_MS.fast, tx('Fast')]];
  const label = $derived(k === 'scrollMsX' ? tx('Horizontal scroll speed') : tx('Vertical scroll and fade speed'));
</script>
<div class="field"><span class="lbl2">{label}</span>
  <Segment class={k === 'scrollMsX' ? 'speedx' : 'speedy'} {label} {items} value={now(() => ls.get(k))} onpick={ms => { ls.set(k, ms); refresh(); }} /></div>
