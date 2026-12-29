<!-- The shapes of the buttons (theme.js), only with "Show advanced UI" on (Dan 2026-12-29). -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const T = window.PPTheme;
  const get = (k: string): string => now(() => T.get(k)), set = (k: string, v: string) => { T.set(k, v); refresh(); };
</script>
<div class="field shapepick"><span class="lbl2">{tx('Shapes (trying out)')}</span>
  <Segment pics="shape" label={tx('Button shapes')} items={[['classic', tx('Classic')], ['soft', tx('Soft')], ['ink', tx('Ink')], ['petal', tx('Petal')]]} value={get('shape')} onpick={v => set('shape', v)} />
  <span class="muted small">{tx('Soft: rounded and airy. Ink: hand-drawn edges. Petal: leaf-shaped corners with a serif touch.')}</span></div>
