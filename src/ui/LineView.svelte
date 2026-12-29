<!-- Continuous view (experiment, Dan 2026-12-25): all systems of the score stand side by side in one line. -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  const on = $derived(now(() => ls.get('lineView')));
  const unknown = $derived(now(() => !!piece && [piece.score, piece.alt?.score].some(sc => isSheet(sc) && !hasSystems(sc))));
</script>
{#if now(() => !piece || isPages() || compPages())}
  <div class="field lineview">
    <OptCheck id="opt-lineView" icon="lineView" title={tx('Continuous view (trying out)')} sub={tx('All systems stand side by side in one line, without pages, and one fits the height of the screen. In Edit, the Page and Systems tools show whole pages.')} checked={on} onchange={v => { ls.set('lineView', v); syncLine(); refresh(); }} />
    {#if on && unknown}<span class="small">{tx('The systems of this score aren’t known yet, so it shows as pages. Find them in Edit › Systems.')}</span>{/if}</div>
{/if}
