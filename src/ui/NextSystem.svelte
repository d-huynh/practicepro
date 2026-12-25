<!-- How the score gets to the next system while practicing (Dan 2026-12-24 and 25). The settings of the fade: Fade.svelte. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const get = (k: string) => now(() => ls.get(k)), set = (k: string, v: unknown) => { ls.set(k, v); refresh(); };
  const items: [string, string][] = [['scroll', tx('Scroll')], ['smart', tx('Smart')], ['fade', tx('Always fade')], ['line', tx('Continuous horizontal scrolling')]];
  const how = $derived(get('newSystem'));
  const about: Record<string, string> = { scroll: tx('The score scrolls to every new system.'), smart: tx('Short ways scroll, long ones fade.'), fade: tx('The music fades out and in again at every new system.'),
    line: tx('Continuous horizontal scrolling: one system fits on the screen, all systems stand side by side, and the music moves along sideways. Edit still shows the pages.') };
  const unknown = $derived(now(() => !!piece && [piece.score, piece.alt?.score].some(sc => isSheet(sc) && !hasSystems(sc))));
</script>
<div class="field nextsys"><span class="lbl2">{tx('To the next system')}</span>
  <Segment class="wrap" label={tx('To the next system')} {items} value={how} onpick={v => { set('newSystem', v); syncLine(); }} />
  <span class="muted small">{about[how]}</span>
  {#if how === 'line' && unknown}<span class="small">{tx('The systems of this score aren’t known yet, so it shows as pages. Find them in Edit › Systems.')}</span>{/if}
  {#if how === 'smart' || how === 'fade'}<span class="muted small">{tx('The settings of the fade are in Settings, under Advanced.')}</span>{/if}
</div>
