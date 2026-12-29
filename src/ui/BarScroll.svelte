<!-- Follow the bars: on for everyone, an advanced setting (Dan 2026-12-29). See BarFollow.svelte. -->
<script lang="ts">
  import ScrollOpt from './ScrollOpt.svelte';
  import { now } from './state.svelte';
  // Said only once it matters: something is on, and the open song has no bars to follow.
  const none = $derived(now(() => (ls.get('barLit') || ls.get('barScroll')) && !!piece && barsOn() && !barsPlayed()?.seq.length));
  const show = () => { if (piece) { highlight(true); compTick(nowMs(), true); } };
</script>
<div class="field"><ScrollOpt k="barScroll" icon="barScroll" title={tx('Follow the bars')} sub={tx('The score scrolls bar by bar instead of point by point')} then={show} />
  {#if none}<span class="muted small">{tx('This score has no bars with times yet. Find its bars in Edit and time a few points.')}</span>{/if}</div>
