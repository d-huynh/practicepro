<!-- Slow / Normal / Fast for one direction: scrollMsX (sideways) or scrollMsY (up and down).
     Settings › Advanced has a slider for each. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { PICS } from './icons';
  import { now, refresh } from './state.svelte';
  let { k = 'scrollMsX' }: { k?: 'scrollMsX' | 'scrollMsY' } = $props();
  const items: [number, string][] = [[SCROLL_MS.slow, tx('Slow')], [SCROLL_MS.normal, tx('Normal')], [SCROLL_MS.fast, tx('Fast')]];
  const pics = $derived.by(() => { const p = PICS[k === 'scrollMsX' ? 'speedX' : 'speedY']; return { [SCROLL_MS.slow]: p.slow, [SCROLL_MS.normal]: p.normal, [SCROLL_MS.fast]: p.fast }; });
  const label = $derived(k === 'scrollMsX' ? tx('Horizontal scroll speed') : tx('Vertical scroll speed'));
</script>
<div class="field"><span class="lbl2">{label}</span>
  <Segment {pics} class={k === 'scrollMsX' ? 'speedx' : 'speedy'} {label} {items} value={now(() => ls.get(k))} onpick={ms => { ls.set(k, ms); refresh(); }} /></div>
