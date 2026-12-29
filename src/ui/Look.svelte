<!-- The look of the app and of the score (theme.js does the work and remembers the choices). Order (Dan 2026-12-29): the theme, the
     paper, the highlights: a preview, and what can be changed about them folded. all: "Show advanced UI" is on. -->
<script lang="ts">
  import Highlights from './Highlights.svelte';
  import Paper from './Paper.svelte';
  import Segment from './Segment.svelte';
  import ThemeMode from './ThemeMode.svelte';
  import { now, refresh } from './state.svelte';
  let { all }: { all?: boolean } = $props();
  const T = window.PPTheme;
  const get = (k: string): string => now(() => T.get(k)), set = (k: string, v: string) => { T.set(k, v); refresh(); };
  const schemes = $derived(now(() => Object.entries<any>(T.schemes).map(([k, s]) => ({ k, name: s.name as string, colours: (T.isDark() ? s.swd : s.sw) as string[] }))));
</script>
<ThemeMode />
<div class="field"><span class="lbl2">{tx('Colour scheme')}</span>
  <div class="schemes" role="radiogroup" aria-label={tx('Colour scheme')}>
    {#each schemes as s (s.k)}
      <button type="button" class="schemebtn" role="radio" aria-checked={s.k === get('scheme')} onclick={() => set('scheme', s.k)}><span class="sw" aria-hidden="true">{#each s.colours as c}<i style:background={c}></i>{/each}</span>{s.name}</button>
    {/each}
  </div></div>
{#if all}
  <div class="field shapepick"><span class="lbl2">{tx('Shapes (trying out)')}</span>
    <Segment pics="shape" label={tx('Button shapes')} items={[['classic', tx('Classic')], ['soft', tx('Soft')], ['ink', tx('Ink')], ['petal', tx('Petal')]]} value={get('shape')} onpick={v => set('shape', v)} />
    <span class="muted small">{tx('Soft: rounded and airy. Ink: hand-drawn edges. Petal: leaf-shaped corners with a serif touch.')}</span></div>
{/if}
<Paper />
<Highlights />
