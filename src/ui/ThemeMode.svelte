<!-- Light or dark. compact: in Viewing options, without the explanation. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
</script>
<div class="field modepick"><span class="lbl2">{tx('Light or dark')}</span>
  <Segment pics="theme" label={tx('Light or dark')} items={[['auto', tx('Auto')], ['light', tx('Light')], ['dark', tx('Dark')]]} value={now(() => window.PPTheme.get('themeMode'))} onpick={v => { window.PPTheme.set('themeMode', v); refresh(); }} />
  {#if !compact}<span class="muted small">{tx('Auto follows your phone’s light or dark setting.')}</span>{/if}</div>
