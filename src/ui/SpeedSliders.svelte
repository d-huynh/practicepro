<!-- The horizontal and the vertical scrolling have a speed of their own (Dan 2026-12-23): both sliders, in Settings › Advanced. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import SpeedSlider from './SpeedSlider.svelte';
</script>
<div class="field">
  {#each [['scrollMsX', 'speedX', tx('Horizontal scroll speed')], ['scrollMsY', 'speedY', tx('Vertical scroll speed')]] as const as [k, icon, label] (k)}
    <div class="field"><label class="ic" for={'opt-' + k}><Icon k={icon} />{label}</label><SpeedSlider {k} /></div>
  {/each}
  <span class="muted small">{tx('How long one scroll takes. Further to the right is faster.')}</span></div>
