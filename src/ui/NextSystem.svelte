<!-- How the score gets to the next system while practicing (Dan 2026-12-24 and 25). The settings of the fade: Fade.svelte.
     line: the same for continuous view, which has settings of its own. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { line }: { line?: boolean } = $props();
  const key = $derived(line ? 'line.newSystem' : 'newSystem'), title = $derived(line ? tx('To the next system in continuous view') : tx('To the next system'));
  const items: [string, string][] = [['scroll', tx('Scroll')], ['smart', tx('Smart')], ['fade', tx('Always fade')]];
  const how = $derived(now(() => ls.get(key)));
  const about: Record<string, string> = { scroll: tx('The score scrolls to every new system.'), smart: tx('Short ways scroll, long ones fade.'), fade: tx('The music fades out and in again at every new system.') };
</script>
<div class="field nextsys"><span class="lbl2">{title}</span>
  <Segment pics="nextSystem" label={title} {items} value={how} onpick={v => { ls.set(key, v); refresh(); }} />
  <span class="muted small">{about[how]}</span>
  {#if how === 'smart' || how === 'fade'}<span class="muted small">{tx('The settings of the fade are in Settings, under Advanced.')}</span>{/if}
</div>
