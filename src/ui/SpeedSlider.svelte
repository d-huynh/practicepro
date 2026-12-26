<!-- The exact speed of one direction, stored as the milliseconds one scroll takes. To the right = faster, so the slider holds
     1100 minus the milliseconds: from 1000 ms to 100 ms. -->
<script lang="ts">
  import Range from './Range.svelte';
  import { now, refresh } from './state.svelte';
  let { k }: { k: 'scrollMsX' | 'scrollMsY' } = $props();
  const SUM = 1100, ms = $derived(now(() => ls.get(k)));
</script>
<Range id={'opt-' + k} min={100} max={1000} step={20} value={SUM - ms} text={tx('{offsetMs} ms', { offsetMs: ms })} oninput={v => { ls.set(k, SUM - v); refresh(); }} />
