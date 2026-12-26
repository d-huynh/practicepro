<!-- Paper of the score (Dan 2026-12-26, experiment): app.css recolours the finished page, the file stays as it is.
     compact: in Viewing options, without the explanation. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
</script>
<div class="field paperpick"><span class="lbl2">{tx('Score paper (trying out)')}</span>
  <Segment pics="paper" label={tx('Score paper (trying out)')} items={[['white', tx('White')], ['sepia', tx('Sepia')], ['dark', tx('Dark')]]} value={now(() => window.PPTheme.get('paper'))} onpick={v => { window.PPTheme.set('paper', v); refresh(); }} />
  {#if !compact}<span class="muted small">{tx('Sepia: warm, yellowish paper. Dark: light notes on nearly black paper. Your file stays as it is.')}</span>{/if}</div>
