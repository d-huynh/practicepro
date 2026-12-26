<!-- Notes in the text ("[! Verse 2 goes up]"), shown by default. -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  const set = (on: boolean) => { ls.set('showNotes', on); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); refresh(); };
</script>
<OptCheck id="showNotes" icon="notes" title={tx('Show notes')} checked={now(showNotes)} sub={tx('Notes like “[! Verse 2 goes up]” that the editor wrote into the text. Edit always shows them.')} onchange={set} />
