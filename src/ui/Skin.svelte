<!-- The player bar's look. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
</script>
<div class="field"><span class="lbl2">{tx('Playback control')}</span>
  <Segment class="wrap skinpick" label={tx('Playback control')} items={[['large', tx('Comfortable')], ['compact', tx('Compact')]]} named value={now(() => ls.get('barSkin'))} onpick={k => { setBarSkin(k); refresh(); }}>
    {#snippet item(k)}{@html skinPreview(k === 'large')}{/snippet}
  </Segment>
  <span class="muted small">{tx('Comfortable: bigger buttons, speed by the position bar.')}</span></div>
