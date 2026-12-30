<!-- Practicing by the estimated bars of a score (25a-follow-bars.ts). Both settings are on for everyone (Dan 2026-12-29); following
     them is an advanced one: all = "Show advanced UI", else it stands in the folded Advanced part of Settings (Sections.svelte). -->
<script lang="ts">
  import Adv from './Adv.svelte';
  import BarScroll from './BarScroll.svelte';
  import ScrollOpt from './ScrollOpt.svelte';
  let { all = false }: { all?: boolean } = $props();
  const show = () => { if (piece) { highlight(true); compTick(nowMs(), true); } };
</script>
<div class="field barfollow"><span class="lbl2">{tx('Estimated bar times')}</span>
  <ScrollOpt k="barLit" icon="barLit" title={tx('Highlight the bar')} sub={tx('The bar being played lights up')} then={show} />
  {#if all}<Adv><BarScroll /></Adv>{/if}
  <span class="muted small">{tx('Tap a bar to play from there. The times are estimated from the points around it.')}</span></div>
