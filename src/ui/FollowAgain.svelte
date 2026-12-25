<!-- Experiment (Dan 2026-12-25): how soon the view follows the music again after scrolling or zooming by hand.
     pre: start of the id, as in ScrollOpt.svelte. -->
<script lang="ts">
  import Range from './Range.svelte';
  import { now, refresh } from './state.svelte';
  let { pre = 'opt-' }: { pre?: string } = $props();
  const ms = $derived(now(() => ls.get('followAgain')));
</script>
<div class="field"><label for={pre + 'followAgain'} class="lbl2">{tx('Follow again after scrolling or zooming by hand (trying out)')}</label>
  <Range id={pre + 'followAgain'} min={200} max={5000} step={100} value={ms} text={tx('{n} s', { n: (ms / 1000).toLocaleString(PPI.locale, { maximumFractionDigits: 1 }) })} width="9.5em" oninput={v => { ls.set('followAgain', v); refresh(); }} />
  <span class="muted small">{tx('Counted from the moment you let go. While your finger is on the screen, nothing moves by itself.')}</span></div>
