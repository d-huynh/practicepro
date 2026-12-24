<!-- Lyrics or a score for a piece that has none. -->
<script lang="ts">
  let kind = $state('lyrics'), text = $state(''), files = $state.raw<FileList | null>(null), error = $state(''), input = $state<HTMLInputElement>();
  const kinds = [['lyrics', tx('Text')], ['pdf', 'PDF'], ['images', tx('Photos of pages')]];
  const set = (k: string) => { kind = k; if (input) input.value = ''; files = null; };
  async function save() { error = await addScore(kind, text, [...(files || [])]) || ''; }
</script>
<div class="field"><span class="lbl2">{tx('Score')}</span>
  <div class="segctl" role="tablist">{#each kinds as [k, l] (k)}<button type="button" role="tab" aria-selected={k === kind} onclick={() => set(k)}>{l}</button>{/each}</div>
  <div class="field" hidden={kind !== 'lyrics'}><label for="sfLyrics">{tx('Text')}</label><textarea id="sfLyrics" placeholder={tx('Paste the lyrics here. Line breaks are kept exactly as you paste them.\n\nTimestamps from YouTube comments work too:\n0:12 Kyrie eleison\n0:45 Christe eleison')} bind:value={text}></textarea></div>
  <div class="field" hidden={kind === 'lyrics'}><label for="sfFile" id="sfFileLbl">{kind === 'images' ? tx('Page images, in order') : tx('PDF file')}</label><input type="file" id="sfFile" multiple={kind === 'images'} accept={kind === 'pdf' ? 'application/pdf,.pdf' : 'image/*'} bind:this={input} onchange={e => { files = e.currentTarget.files; }}></div></div>
<p class="note">{tx('A piece can have lyrics and a score (PDF or images) together. Adding one keeps the other; adding the same kind again replaces it and its timings.')}</p>
<p class="small" style="color:var(--danger);margin:0">{error}</p>
<div class="actions"><button class="btn primary" onclick={save}>{tx('Save')}</button></div>
