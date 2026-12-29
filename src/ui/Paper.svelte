<!-- Paper of the score (Dan 2026-12-26, experiment): app.css recolours the finished page, the file stays as it is. The dark
     theme can have a paper of its own (Dan 2026-12-29). compact: in Display options, without the explanation, and the one for
     the dark theme only while that is on. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
  const T = window.PPTheme;
  const get = (k: string): string => now(() => T.get(k)), set = (k: string, v: string) => { T.set(k, v); refresh(); };
  const papers: [string, string][] = [['white', tx('White')], ['sepia', tx('Sepia')], ['dark', tx('Dark')]];
</script>
<div class="field paperpick"><span class="lbl2">{tx('Paper colour (trying out)')}</span>
  <Segment pics="paper" label={tx('Paper colour (trying out)')} items={papers} value={get('paper')} onpick={v => set('paper', v)} />
  {#if !compact}<span class="muted small">{tx('Sepia: warm, yellowish paper. Dark: light notes on nearly black paper. Your file stays as it is.')}</span>{/if}</div>
{#if !compact || now(() => T.isDark())}
  <div class="field paperpick2"><span class="lbl2">{tx('Paper colour in the dark theme')}</span>
    <Segment pics="paper" label={tx('Paper colour in the dark theme')} items={[['same', tx('Same as light theme')], ...papers]} value={get('paperDark')} onpick={v => set('paperDark', v)} /></div>
{/if}
