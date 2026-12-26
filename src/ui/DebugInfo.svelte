<!-- Shows on the score how far each way to another system was, and why it scrolled or faded (25d-debug.ts; Dan 2026-12-26). -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
</script>
<OptCheck id="debugInfo" icon="measure" title={tx('Show debugging info')} checked={now(() => !!ls.get('debugInfo'))} sub={tx('While practicing, a small box on the score says how far each way to another system is, why it scrolls or fades, and how much memory the pages take.')} onchange={on => { ls.set('debugInfo', on); syncDebug(); refresh(); }} />
