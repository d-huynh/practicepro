<!-- A note for one song in a playlist made here. Shown under the song and in its Info sheet. -->
<script lang="ts">
  import { focusSoon } from './focus';
  let { list, note, save, back }: { list: string; note: string; save: (text: string) => void; back: () => void } = $props();
  let text = $state(note);
</script>
<p class="muted" style="margin:0">{tx('Note for this song in “{title}”. It shows under the song in the playlist and when the song’s title is tapped.', { title: list })}</p>
<div class="field"><textarea id="plsNote" rows="4" style="min-height:0;font-family:var(--f-ui)" placeholder={tx('e.g. We sing verses 1 and 3. Altos take the descant.')} bind:value={text} {@attach focusSoon}></textarea></div>
<button class="btn primary" type="button" onclick={() => save(text.trim())}>{tx('Save')}</button><button class="linkbtn" type="button" onclick={back}>{tx('‹ Back')}</button>
