<!-- The colour schemes (theme.js). -->
<script lang="ts">
  import { now, refresh } from './state.svelte';
  const T = window.PPTheme;
  const get = (k: string): string => now(() => T.get(k)), set = (k: string, v: string) => { T.set(k, v); refresh(); };
  const schemes = $derived(now(() => Object.entries<any>(T.schemes).map(([k, s]) => ({ k, name: s.name as string, colours: (T.isDark() ? s.swd : s.sw) as string[] }))));
</script>
<div class="field"><span class="lbl2">{tx('Colour scheme')}</span>
  <div class="schemes" role="radiogroup" aria-label={tx('Colour scheme')}>
    {#each schemes as s (s.k)}
      <button type="button" class="schemebtn" role="radio" aria-checked={s.k === get('scheme')} onclick={() => set('scheme', s.k)}><span class="sw" aria-hidden="true">{#each s.colours as c}<i style:background={c}></i>{/each}</span>{s.name}</button>
    {/each}
  </div></div>
