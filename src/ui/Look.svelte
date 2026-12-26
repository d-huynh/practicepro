<!-- Colour scheme and light / dark (theme.js does the work and remembers the choice). -->
<script lang="ts">
  import Segment from './Segment.svelte';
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
<div class="field"><span class="lbl2">{tx('Light or dark')}</span>
  <Segment label={tx('Light or dark')} items={[['auto', tx('Auto')], ['light', tx('Light')], ['dark', tx('Dark')]]} value={get('themeMode')} onpick={v => set('themeMode', v)} />
  <span class="muted small">{tx('Auto follows your phone’s light or dark setting.')}</span></div>
<!-- Score highlight colours (Dan 2026-12-19): highlighter bands (default) or a light accent tint on the staff. -->
<div class="field"><span class="lbl2">{tx('Score highlight')}</span>
  <Segment label={tx('Score highlight')} items={[['deep', tx('Highlighter')], ['tint', tx('Tinted')]]} value={get('hlStyle')} onpick={v => set('hlStyle', v)} />
  <span class="muted small">{tx('How your staff and the next point are marked on the score. Highlighter: a band in the highlight colour. Tinted: a light tint of the theme colour.')}</span></div>
<!-- Paper of the score (Dan 2026-12-26, experiment): app.css recolours the finished page, the file stays as it is. -->
<div class="field"><span class="lbl2">{tx('Score paper (trying out)')}</span>
  <Segment label={tx('Score paper (trying out)')} items={[['white', tx('White')], ['sepia', tx('Sepia')], ['dark', tx('Dark')]]} value={get('paper')} onpick={v => set('paper', v)} />
  <span class="muted small">{tx('Sepia: warm, yellowish paper. Dark: light notes on nearly black paper. Your file stays as it is.')}</span></div>
<div class="field"><span class="lbl2">{tx('Shapes (trying out)')}</span>
  <Segment class="wrap" label={tx('Button shapes')} items={[['classic', tx('Classic')], ['soft', tx('Soft')], ['ink', tx('Ink')], ['petal', tx('Petal')]]} value={get('shape')} onpick={v => set('shape', v)} />
  <span class="muted small">{tx('Soft: rounded and airy. Ink: hand-drawn edges. Petal: leaf-shaped corners with a serif touch.')}</span></div>
