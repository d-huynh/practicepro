<!-- Experiment (Dan 2026-12-25): practicing by the estimated bars of a score (25a-follow-bars.ts). -->
<script lang="ts">
  import ScrollOpt from './ScrollOpt.svelte';
  import { now } from './state.svelte';
  // Said only once it matters: something is on, and the open song has no bars to follow.
  const none = $derived(now(() => (ls.get('barLit') || ls.get('barScroll')) && !!piece && barsOn() && !barsPlayed()?.seq.length));
  const show = () => { if (piece) { highlight(true); compTick(nowMs(), true); } };
</script>
<div class="field barfollow"><span class="lbl2">{tx('Estimate time for bars (trying out)')}</span>
  <ScrollOpt k="barLit" icon="barLit" title={tx('Highlight the bar')} sub={tx('The bar being played lights up')} then={show} />
  <ScrollOpt k="barScroll" icon="barScroll" title={tx('Follow the bars')} sub={tx('The score scrolls bar by bar instead of point by point')} then={show} />
  <span class="muted small">{none ? tx('This score has no bars with times yet. Find its bars in Edit and time a few points.') : tx('With either one on, tap a bar to play from there. The times are estimated from the points around it.')}</span></div>
