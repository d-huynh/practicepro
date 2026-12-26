<!-- What the text of a song shows while practicing: in Settings, and in Display options with "Show advanced UI" on. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import OptCheck from './OptCheck.svelte';
  import ShowNotes from './ShowNotes.svelte';
  import { now, refresh } from './state.svelte';
  async function setRepeats(on: boolean) {
    ls.set('expandRepeats', on); altMd = null; vCache = null;
    if (piece) { await renderScore(); curIdx = -2; tick(); highlight(true); }
    refresh();
  }
  // How far before the end the "Last 5 s" button of a section without words starts (0 hides it).
  function setLast(el: HTMLInputElement) {
    const v = Math.round(+el.value); if (!(v >= 0 && v <= 120)) { el.value = String(lastDefault()); return; }
    ls.set('lastSec', v); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); refresh();
  }
</script>
<OptCheck id="expRep" icon="repeat" title={tx('Show a repeated section in place')} checked={now(() => ls.get('expandRepeats'))}
  sub={tx('When the lyrics have a label with no lines under it, like a second “[Chorus]”, its words are copied from the earlier section so you don’t have to scroll back up.')} onchange={setRepeats} />
<ShowNotes />
<div class="field"><label class="lbl2 ic" for="lastSec"><Icon k="last" />{tx('Sections without words')}</label>
  <label class="small" style="display:flex;gap:8px;align-items:center;font-weight:400">{tx('Play the end from')}<input type="number" id="lastSec" min="0" max="120" step="1" value={now(lastDefault)} style="width:5em" onchange={e => setLast(e.currentTarget)}>{tx('seconds before the words')}</label>
  <span class="muted small">{tx('A long [Intro] or [Interlude] gets a button that skips to its last seconds. 0 hides it. “[Interlude] [last 8s]” in the text sets it for one section.')}</span></div>
