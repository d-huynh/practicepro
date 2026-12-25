<!-- Every setting of the fade to the next system (experimental), in Settings › Advanced (Dan 2026-12-25). Which way the score
     gets there is chosen in NextSystem.svelte; what does not apply to it is hidden.
     Continuous view has settings of its own: they show here while it is on. -->
<script lang="ts">
  import Range from './Range.svelte';
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const pre = 'opt-', line = $derived(now(lineShown)), name = (k: string) => (line ? 'line.' : '') + k;
  const get = (k: string) => now(() => ls.get(name(k))), set = (k: string, v: unknown) => { ls.set(name(k), v); refresh(); };
  const how = $derived(get('newSystem'));
  const when = (ms: number) => ms < 0 ? tx('{n} ms before', { n: -ms }) : ms > 0 ? tx('{n} ms after', { n: ms }) : tx('When it starts');
  const eases: [string, string][] = [['none', tx('Even')], ['in', tx('Slow start')], ['out', tx('Slow end')], ['both', tx('Both')]];
  const halves: { k: string; title: string; dir: string; dirs: [string, string][] }[] = [
    { k: 'fadeOut', title: tx('Old system fades out'), dir: tx('Moves'), dirs: [['none', tx('Stays')], ['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→']] },
    { k: 'fadeIn', title: tx('New system fades in'), dir: tx('Comes from'), dirs: [['none', tx('Stays')], ['up', tx('above')], ['down', tx('below')], ['left', tx('left')], ['right', tx('right')]] }];
  const reset = () => { PPS.reset(FADE_KEYS.map(name)); refresh(); };
</script>
{#snippet slide(k: string, label: string, min: number, max: number, step: number, text: string)}
  <div><label for={pre + k} class="small">{label}</label><Range id={pre + k} {min} {max} {step} value={get(k)} {text} width="9.5em" oninput={v => set(k, v)} /></div>
{/snippet}
{#if line && how !== 'scroll'}<span class="muted small">{tx('These fade settings are for continuous view.')}</span>{/if}
{#if how === 'smart'}<div class="field">{@render slide('fadeFrom', line ? tx('Fade when the way there is longer than') : tx('Fade when the page moves back to the left by more than'), 5, 100, 5, tx('{n}% of the screen', { n: get('fadeFrom') }))}</div>{/if}
{#if how === 'smart' || how === 'fade'}
  {#each halves as x (x.k)}
    <div class="field fadeset"><span class="lbl2">{x.title}</span>
      {@render slide(x.k + 'At', tx('Starts'), -2000, 1000, 50, when(get(x.k + 'At')))}
      {@render slide(x.k + 'Ms', tx('Takes'), 0, 1500, 50, tx('{offsetMs} ms', { offsetMs: get(x.k + 'Ms') }))}
      <span class="small">{x.dir}</span><Segment class="wrap" label={x.title + ': ' + x.dir} items={x.dirs} value={get(x.k + 'Dir')} onpick={v => set(x.k + 'Dir', v)} />
      <span class="small">{tx('Easing')}</span><Segment class="wrap" label={x.title + ': ' + tx('Easing')} items={eases} value={get(x.k + 'Ease')} onpick={v => set(x.k + 'Ease', v)} /></div>
  {/each}
  <div class="field">{@render slide('fadeMove', tx('How far they move'), 0, 50, 5, tx('{n}% of the screen', { n: get('fadeMove') }))}
    <span class="muted small">{tx('The start is counted from the moment the new system begins in the music. If the new one starts before the old one is gone, they blend.')}</span>
    <button type="button" class="btn" style="align-self:flex-start" onclick={reset}>{tx('Reset the fade')}</button></div>
{/if}
