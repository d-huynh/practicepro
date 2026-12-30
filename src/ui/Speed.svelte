<!-- Slow / Normal / Fast for one direction: scrollMsX (sideways) or scrollMsY (up and down).
     slider: with the exact speed below, for "Show advanced UI"; else Settings › Advanced has the sliders. -->
<script lang="ts">
  import Adv from './Adv.svelte';
  import Segment from './Segment.svelte';
  import SpeedSlider from './SpeedSlider.svelte';
  import { PICS } from './icons';
  import { now, refresh } from './state.svelte';
  let { k = 'scrollMsX', slider }: { k?: 'scrollMsX' | 'scrollMsY'; slider?: boolean } = $props();
  const items: [number, string][] = [[SCROLL_MS.slow, tx('Slow')], [SCROLL_MS.normal, tx('Normal')], [SCROLL_MS.fast, tx('Fast')]];
  const pics = $derived.by(() => { const p = PICS[k === 'scrollMsX' ? 'speedX' : 'speedY']; return { [SCROLL_MS.slow]: p.slow, [SCROLL_MS.normal]: p.normal, [SCROLL_MS.fast]: p.fast }; });
  const label = $derived(k === 'scrollMsX' ? tx('Horizontal scroll speed') : tx('Vertical scroll speed'));
</script>
<div class="field">{#if slider}<label class="lbl2" for={'opt-' + k}>{label}</label>{:else}<span class="lbl2">{label}</span>{/if}
  <Segment {pics} class={k === 'scrollMsX' ? 'speedx' : 'speedy'} {label} {items} value={now(() => ls.get(k))} onpick={ms => { ls.set(k, ms); refresh(); }} />
  {#if slider}<Adv><SpeedSlider {k} /></Adv>{/if}</div>
