<!-- The first start: which voice the singer sings. gone: takes the box away. -->
<script lang="ts">
  import VoicePicker from './VoicePicker.svelte';
  let { gone }: { gone: () => void } = $props();
  let picked = $state(false), msg = $state('');
  function done() {
    const [m] = myParts(); ls.set('partAsked', true); setTimeout(gone, 3500);
    msg = m ? tx('Pieces will open with the {part} part when there is one. You can change it any time in Settings.', { part: partNameT(m) }) : tx('No problem. You can pick your part later in Settings.');
  }
</script>
<div class="note voiceask" role="region" aria-label={tx('Your voice part')}>
  {#if msg}<span>{msg}</span>
  {:else}
    <div class="voiceask-head"><b>{tx('Which part do you sing?')}</b><button class={['linkbtn', { set: picked }]} type="button" onclick={done}>{picked ? tx('Done') : tx('Skip')}</button></div>
    <VoicePicker value={[]} mode="order" div names label={tx('My voices')} onChange={v => { setMyParts(v); picked = v.length > 0; }} />
    <span class="muted small">{tx('Sing more than one? Tap them in order, your main one first. You can change it later in Settings (top right).')}</span>
  {/if}
</div>
