<!-- Info › Files: score (PDF or photos), the text, then audio. One compact line each. -->
<script lang="ts">
  import PreviewBar from './PreviewBar.svelte';
  import Section from './Section.svelte';
  import TwoTap from './TwoTap.svelte';
  import { now, refresh } from './state.svelte';
  const gone = (id: string) => now(() => missing.includes(id)) ? ' · ' + tx('missing') : '';
  const pages = $derived(now(() => (scoreFiles(viewsOf(piece).sv?.score) as FileRef[]).map(it => ({ it, pdf: isPdfFile(it) }))));
  const text = $derived(now(() => { const lv = lyricsView(piece); return lv && { name: lv.score!.name || tx('Text'), lines: lyricModel(lv.score!).segs.filter(x => !x.empty).length }; }));
  const sounds = $derived(now(() => pieceAudio().map(e => ({ ...e, open: openTr.has('pv:' + e.f.id), of: [e.main ? trackLabel(e.main) : '', ...e.more.map((t: Track) => '+' + trackLabel(t))].filter(Boolean).join(', ') }))));
  const swap = (i: number, d: number) => editScoreFiles((l: FileRef[]) => { [l[i + d], l[i]] = [l[i], l[i + d]]; });
  function listen(id: string) {
    const k = 'pv:' + id, open = openTr.has(k);
    if (open) { openTr.delete(k); if (pv.id === id) pvStop(); } else openTr.add(k);
    refresh(); if (!open) pvToggle(id);
  }
  async function removeSound(e: (typeof sounds)[0]) { if (e.main) return removeTrack(e.main.id); for (const t of e.more) await removeExtra(t, e.f.id, true); editToolsSheet(); }
</script>
<Section title={tx('Files')}>
  {#each pages as { it, pdf }, i (it.id)}
    <div class="fl-row"><span class="fl-kind">{pdf ? 'PDF' : tx('Photo')}</span><span class="fl-name"><span>{it.name}</span><span class="muted small">{(pdf && it.pages ? ' · ' + tx('{n} p.', { n: it.pages }) : '') + gone(it.id!)}</span></span>
      {#if pages.length > 1}
        <button class="btn icon" type="button" aria-label={tx('Move up')} disabled={i === 0} onclick={() => swap(i, -1)}>↑</button><button class="btn icon" type="button" aria-label={tx('Move down')} disabled={i === pages.length - 1} onclick={() => swap(i, 1)}>↓</button>
      {/if}
      <button class="btn icon" type="button" aria-label={tx('Replace {name}', { name: it.name })} title={tx('Replace')} onclick={() => pickFile(pdf ? 'application/pdf,.pdf' : 'image/*', (f: File) => replaceScoreFile(i, f))}>⇄</button>
      {#if pages.length > 1}<button class="btn icon danger" type="button" aria-label={tx('Remove {name}', { name: it.name })} onclick={() => editScoreFiles((l: FileRef[]) => { l.splice(i, 1); })}>✕</button>{:else}<TwoTap label={tx('Remove the score')} go={() => removeView(false)} />{/if}</div>
  {/each}
  {#if text}
    <div class="fl-row"><span class="fl-kind txt">{tx('Text')}</span><button class="fl-name" type="button" title={tx('Open the text')} onclick={() => textSheet()}><span>{text.name}</span><span class="muted small">{' · ' + txn('{n} lines', text.lines)}</span></button><button class="btn icon" type="button" aria-label={tx('Edit the text')} title={tx('Edit')} onclick={() => textSheet()}>✎</button><TwoTap label={tx('Remove the text')} go={() => removeView(true)} /></div>
  {/if}
  {#each sounds as e (e.f.id)}
    <div class={['fl-row', { 'pv-open': e.open }]}><span class="fl-kind">{tx('Audio')}</span><span class="fl-name"><span>{e.f.name}</span><span class="muted small">{(e.f.durationMs ? ' · ' + fmt(e.f.durationMs) : '') + ' · ' + e.of + gone(e.f.id)}</span></span>
      <button class="btn icon pv-l" type="button" aria-label={tx('Listen to {name}', { name: e.f.name })} title={tx('Listen')} aria-expanded={e.open} onclick={() => listen(e.f.id)}>{#if e.open}▾{:else}{@html ICON_PLAY}{/if}</button>
      {#if e.main}<button class="btn icon" type="button" aria-label={tx('Replace {name}', { name: e.f.name })} title={tx('Replace audio…')} onclick={() => pickFile(AUDIO_FILES, (f: File) => replaceTrackAudio(e.main, f))}>⇄</button>{/if}
      <TwoTap label={e.main ? tx('Remove {name} and its track', { name: e.f.name }) : tx('Remove {name}', { name: e.f.name })} go={() => removeSound(e)} /></div>
    {#if e.open}<div class="fl-pv"><PreviewBar id={e.f.id} ms={e.f.durationMs || 0} /></div>{/if}
  {/each}
  <div class="add-row"><button class="btn" type="button" onclick={() => pickFile(AUDIO_FILES + ',application/pdf,.pdf,image/*,text/plain,.txt', addPieceFiles, true)}>{tx('+ Add files')}</button>{#if !text}<button class="btn" type="button" onclick={() => textSheet()}>{tx('+ Add text')}</button>{/if}<button class="btn" type="button" onclick={() => ytSheet()}>{tx('+ YouTube link')}</button></div>
  {#if !pages.length && !text && !sounds.length}<span class="muted small">{tx('Audio (MP3, M4A, WAV) becomes tracks; the voice part is read from the file name, like “Ave Verum - Bass.mp3”. PDF or photos: the score. Text: the lyrics.')}</span>{/if}
</Section>
