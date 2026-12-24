<!-- Append audio to a track: one of the piece's audio files, or a new one. -->
<script lang="ts">
  let { t }: { t: Track } = $props();
  const own = [t, ...(t.more || [])] as FileRef[], have = new Set(own.map(f => f.id));
  // Files already in this track first (to play one again), then the piece's other audio files.
  const files = [...own, ...pieceAudio().map(e => e.f as FileRef).filter(f => !have.has(f.id))];
</script>
<span class="muted small">{tx('It plays after the end of this track’s audio, as one timeline. Trim it in the track afterwards.')}</span>
<span class="lbl2">{tx('Files in this piece')}</span>
{#each files as f (f.id)}
  <button class="btn fl-pick" type="button" onclick={() => appendRef(t, f)}><span class="fl-name"><span>{f.name}</span><span class="muted small">{(f.durationMs ? ' · ' + fmt(f.durationMs) : '') + (have.has(f.id) ? ' · ' + tx('in this track') : '')}</span></span></button>
{/each}
<div class="actions"><button class="btn" type="button" onclick={() => editToolsSheet()}>{tx('Back')}</button><button class="btn" type="button" onclick={() => pickFile(AUDIO_FILES, (f: File) => appendAudio(t, f))}>{tx('Upload a file…')}</button></div>
