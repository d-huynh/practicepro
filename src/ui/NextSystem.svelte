<!-- Experiment (Dan 2026-12-24 and 25): how the score gets to the next system while practicing, and every setting of the fade.
     line: the same for continuous view, which has settings of its own. pre: start of the ids, as in ScrollOpt.svelte. short: without the settings of the fade itself (the message in the library). -->
<script lang="ts">
  import Range from './Range.svelte';
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { pre = 'opt-', short, line }: { pre?: string; short?: boolean; line?: boolean } = $props();
  const name = (k: string) => (line ? 'line.' : '') + k;
  const get = (k: string) => now(() => ls.get(name(k))), set = (k: string, v: unknown) => { ls.set(name(k), v); refresh(); };
  const items: [string, string][] = [['scroll', tx('Scroll')], ['smart', tx('Smart')], ['fade', tx('Always fade')]];
  const title = $derived(line ? tx('To the next system in continuous view') : tx('To the next system (trying out)'));
  const how = $derived(get('newSystem'));
  const about: Record<string, string> = { scroll: tx('The score scrolls to every new system.'), smart: tx('Short ways scroll, long ones fade.'), fade: tx('The music fades out and in again at every new system.') };
  const sec = (ms: number) => (Math.abs(ms) / 1000).toLocaleString(PPI.locale, { maximumFractionDigits: 2 });
  const when = (ms: number) => ms < 0 ? tx('{n} s before', { n: sec(ms) }) : ms > 0 ? tx('{n} s after', { n: sec(ms) }) : tx('When it starts');
  const eases: [string, string][] = [['none', tx('Even')], ['in', tx('Slow start')], ['out', tx('Slow end')], ['both', tx('Both')]];
  const halves: { k: string; title: string; dir: string; dirs: [string, string][] }[] = [
    { k: 'fadeOut', title: tx('Old system fades out'), dir: tx('Moves'), dirs: [['none', tx('Stays')], ['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→']] },
    { k: 'fadeIn', title: tx('New system fades in'), dir: tx('Comes from'), dirs: [['none', tx('Stays')], ['up', tx('above')], ['down', tx('below')], ['left', tx('left')], ['right', tx('right')]] }];
  const reset = () => { PPS.reset(FADE_KEYS.map(name)); refresh(); };
</script>
{#snippet slide(k: string, label: string, min: number, max: number, step: number, text: string)}
  <div><label for={pre + k} class="small">{label}</label><Range id={pre + k} {min} {max} {step} value={get(k)} {text} width="9.5em" oninput={v => set(k, v)} /></div>
{/snippet}
<div class="field nextsys"><span class="lbl2">{title}</span>
  <Segment class="wrap" label={title} {items} value={how} onpick={v => set('newSystem', v)} />
  <span class="muted small">{about[how]}</span>
  {#if how === 'smart'}{@render slide('fadeFrom', line ? tx('Fade when the way there is longer than') : tx('Fade when the page moves back to the left by more than'), 5, 100, 5, tx('{n}% of the screen', { n: get('fadeFrom') }))}{/if}
</div>
{#if (how === 'smart' || how === 'fade') && !short}
  {#each halves as x (x.k)}
    <div class="field fadeset"><span class="lbl2">{x.title}</span>
      {@render slide(x.k + 'At', tx('Starts'), -2000, 1000, 50, when(get(x.k + 'At')))}
      {@render slide(x.k + 'Ms', tx('Takes'), 0, 1500, 50, tx('{n} s', { n: sec(get(x.k + 'Ms')) }))}
      <span class="small">{x.dir}</span><Segment class="wrap" label={x.title + ': ' + x.dir} items={x.dirs} value={get(x.k + 'Dir')} onpick={v => set(x.k + 'Dir', v)} />
      <span class="small">{tx('Easing')}</span><Segment class="wrap" label={x.title + ': ' + tx('Easing')} items={eases} value={get(x.k + 'Ease')} onpick={v => set(x.k + 'Ease', v)} /></div>
  {/each}
  <div class="field">{@render slide('fadeMove', tx('How far they move'), 0, 50, 5, tx('{n}% of the screen', { n: get('fadeMove') }))}
    <span class="muted small">{tx('The start is counted from the moment the new system begins in the music. If the new one starts before the old one is gone, they blend.')}</span>
    <button type="button" class="btn" style="align-self:flex-start" onclick={reset}>{tx('Reset the fade')}</button></div>
{/if}
