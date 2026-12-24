<!-- The text (lyrics) as a file item: written or pasted here, opened again by tapping it in Files. preset: text from a file. -->
<script lang="ts">
  import { focusSoon } from './focus';
  let { preset, name }: { preset?: string; name?: string } = $props();
  const lv = lyricsView(piece), orig: string = lv?.score!.text || '';
  let text = $state(preset != null ? preset.replace(/\r\n?/g, '\n') : orig), sure = $state(false);
  const dirty = $derived(text.replace(/\s+$/, '') !== orig);
  async function save() {
    if (await saveLyricsText(text) === false) return;
    const nv = lyricsView(piece); if (nv && name) { nv.score!.name = name; savePiece(); }
    editToolsSheet();
  }
  function close() { if (dirty && !sure) { sure = true; setTimeout(() => { sure = false; }, 3000); } else editToolsSheet(); }
</script>
{#if preset != null && lv}<span class="muted small">{tx('This is the text from the file. Save replaces the lyrics; timings stay on the lines that match.')}</span>{/if}
<div class="field"><textarea id="rnText" class="pw-ta" spellcheck="false" placeholder={tx('Paste the lyrics here. Line breaks are kept as they are.\n\n[Verse 1]\nFirst line\nSecond line\n\nTimes at the start of a line, like 0:12, become its timing.')} bind:value={text} {@attach (!lv || preset != null) && focusSoon}></textarea></div>
{#if lv && setsCount(setsOf(timingOwner()))}<span class="muted small">{tx('Fixing words, adding or removing lines keeps the timings of the other lines.')}</span>{/if}
<div class="actions"><button class={['btn', { armed: sure }]} type="button" onclick={close}>{sure ? tx('Discard changes?') : tx('Close')}</button><button class="btn primary" type="button" disabled={!dirty} onclick={save}>{tx('Save')}</button></div>
