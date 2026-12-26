<!-- The two sideways-scrolling experiments for scores. -->
<script lang="ts">
  import Range from './Range.svelte';
  import ScrollOpt from './ScrollOpt.svelte';
  import { now, refresh } from './state.svelte';
  let { pre = 'opt-' }: { pre?: string } = $props();
  const drift: [string, number, number, string, string][] = [
    ['scrollDriftFrom', 10, 70, tx('Start drifting'), '{n}% of the time left'],
    ['scrollDriftPast', 0, 70, tx('Drift past the next point'), '{n}% of the screen']];
</script>
<ScrollOpt {pre} k="scrollAlong" icon="along" title={tx('Scroll along the system')} sub={tx('When the next point or the end of the system is off the screen, the page moves along with the music')} />
<ScrollOpt {pre} k="scrollDrift" icon="drift" title={tx('Drift to the next point')} sub={tx('Moves slowly sideways shortly before the next point, then quickly the rest of the way')} />
<div style="padding:0 12px" hidden={!now(() => ls.get('scrollDrift'))}>
  {#each drift as [k, min, max, label, val] (k)}
    {const n = $derived(now(() => ls.get(k)))}
    <div><label for={pre + k} class="small">{label}</label><Range id={pre + k} {min} {max} step={5} value={n} text={tx(val, { n })} width="9.5em" oninput={v => { ls.set(k, v); refresh(); }} /></div>
  {/each}</div>
