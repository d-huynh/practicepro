<!-- How the score follows the music. compact: in the playback and Info sheets. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import Speed from './Speed.svelte';
  import Sideways from './Sideways.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
  const items = $derived<[string, string][]>([['off', tx('Off')], ['needed', compact ? tx('When needed') : tx('Only when needed')], ['center', compact ? tx('Centered') : tx('Center each point')]]);
</script>
<div class="field"><span class="lbl2">{compact ? tx('Follow the music') : tx('Score scrolling')}</span>
  <Segment class="wrap" label={tx('Score scrolling')} {items} value={now(() => ls.get('follow'))} onpick={v => { ls.set('follow', v); refresh(); }} />
  {#if !compact}
    <span class="muted small">{tx('Off: the page stays where you put it. Only when needed: the page moves when the current point is about to leave the screen. Center each point: every point is brought to the middle.')}</span>
    <label for="pageStop" class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="pageStop" checked={now(() => ls.get('pageStop'))} onchange={e => { ls.set('pageStop', e.currentTarget.checked); refresh(); }}>{tx('Don’t scroll past the end of the page')}</label>
  {/if}
  <!-- For scores: with one open, and in Settings. -->
  {#if now(() => !piece || isPages() || compPages())}
    <div class="field"><Speed /><span class="lbl2">{tx('Zoomed-in score (trying out)')}</span><Sideways /></div>
  {/if}</div>
