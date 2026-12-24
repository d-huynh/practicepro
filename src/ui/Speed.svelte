<!-- Slow / Normal / Fast sets the horizontal scroll speed; Settings › Advanced has a slider for each direction. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const items: [number, string][] = [[SCROLL_MS.slow, tx('Slow')], [SCROLL_MS.normal, tx('Normal')], [SCROLL_MS.fast, tx('Fast')]];
</script>
<div class="field"><span class="lbl2">{tx('Horizontal scroll speed')}</span>
  <Segment class="speedx" label={tx('Horizontal scroll speed')} {items} value={now(() => ls.get('scrollMsX'))} onpick={ms => { ls.set('scrollMsX', ms); refresh(); }} /></div>
