<!-- Experiment (Dan 2026-12-24): how the score gets to the next system while practicing. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const items: [string, string][] = [['scroll', tx('Scroll')], ['fade', tx('Fade')], ['slide', tx('Fade sideways')]];
</script>
<div class="field nextsys"><span class="lbl2">{tx('To the next system (trying out)')}</span>
  <Segment class="wrap" label={tx('To the next system (trying out)')} {items} value={now(() => ls.get('newSystem'))} onpick={v => { ls.set('newSystem', v); refresh(); }} />
  <span class="muted small">{tx('Fade: the page doesn’t scroll to the next system, the music fades out and in again there. Scrolling by hand stays the same.')}</span></div>
