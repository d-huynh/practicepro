<!-- How the score gets to the next system while practicing (Dan 2026-12-24 and 25). The settings of the fade: Fade.svelte.
     From where on Smart fades stands right here (Dan 2026-12-26). line: the same for continuous view, which has settings of
     its own. short: without that distance (the message in the library). -->
<script lang="ts">
  import Range from './Range.svelte';
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { line, short }: { line?: boolean; short?: boolean } = $props();
  const key = $derived(line ? 'line.newSystem' : 'newSystem'), title = $derived(line ? tx('To the next system in continuous view') : tx('To the next system'));
  const items: [string, string][] = [['scroll', tx('Scroll')], ['smart', tx('Smart')], ['fade', tx('Always fade')]];
  const how = $derived(now(() => ls.get(key)));
  const from = $derived(line ? 'line.fadeFrom' : 'fadeFrom'), far = $derived(now(() => ls.get(from)));
  const about: Record<string, string> = { scroll: tx('The score scrolls to every new system.'), smart: line ? tx('Scrolls to a system right beside the one on the screen. Longer ways, such as back to a repeat, fade.') : tx('Scrolls while at least half of the page’s width is in view. Closer up, short ways scroll and long ones fade.'), fade: tx('The music fades out and in again at every new system.') };
</script>
<div class="field nextsys"><span class="lbl2">{title}</span>
  <Segment pics="nextSystem" label={title} {items} value={how} onpick={v => { ls.set(key, v); refresh(); }} />
  <span class="muted small">{about[how]}</span>
  {#if how === 'smart' && !short}
    <div><label for="opt-fadeFrom" class="small">{line ? tx('Fade when the way there is longer than') : tx('Closer up, fade when the page moves back to the left by more than')}</label>
      <Range id="opt-fadeFrom" min={5} max={100} step={5} value={far} text={tx('{n}% of the screen', { n: far })} width="9.5em" oninput={v => { ls.set(from, v); refresh(); }} /></div>
  {/if}
  {#if (how === 'smart' || how === 'fade') && !now(advancedUI)}<span class="muted small">{tx('The settings of the fade are in Settings, under Advanced.')}</span>{/if}
</div>
