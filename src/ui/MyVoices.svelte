<!-- "My voices": in Settings and at the top of a piece's Info sheet. Tapped in order, the main one first (Dan 2026-12-23). -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import VoicePicker from './VoicePicker.svelte';
  import { now, refresh } from './state.svelte';
  let { note = true }: { note?: boolean } = $props();
  async function change(v: string[]) {
    setMyParts(v);
    if (piece && !videoOnly() && !piece.userTrack) { const t = initialTrack(); if (t && t.id !== activeTrack) await loadTrack(t.id); }
    if (piece) { renderTracks(); if (videoOnly()) setYtLink(ytMs, ytLabel); applyPartDim(); if (splitOn()) applyPartDim(compEl); curIdx = -2; highlight(true); }
    refresh();
  }
</script>
<div class="field"><span class="lbl2 ic"><Icon k="voices" />{tx('My voices')}</span>
  <VoicePicker value={now(myParts)} mode="order" div names extra={['F']} label={tx('My voices')} onChange={change} />
  {#if note}<span class="muted small">{tx('Tap the voices you sing in order, your main one first. A piece opens with the first one it has. You can still pick another track from the title of the piece.')}</span>{/if}</div>
