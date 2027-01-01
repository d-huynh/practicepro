<!-- Export: the whole piece, its timings, or its files one by one. size: of all its media. -->
<script lang="ts">
  let { p, size }: { p: Piece; size: number } = $props();
  const base = slug(p.title + (p.part ? ' ' + p.part : '')), about = { size: fmtSize(size + 4000) }, text = p.score?.kind === 'lyrics';
  const whole = p.tracks.length ? (text ? tx('Audio, lyrics and timings in one file, about {size}.', about) : tx('Audio, score and timings in one file, about {size}.', about))
    : getVideos(p).length ? (text ? tx('YouTube links, lyrics and timings in one file, about {size}.', about) : tx('YouTube links, score and timings in one file, about {size}.', about))
    : text ? tx('Lyrics and timings in one file, about {size}.', about) : tx('Score and timings in one file, about {size}.', about);
  const timings = (text ? tx('A small file with the timings and lyrics.') : tx('A small file with the timings.')) + ' ' + (p.score && !text ? tx('The other person adds the same audio and score themselves.') : tx('The other person adds the same audio themselves.'));
  const parts: [string, string, () => Promise<unknown>][] = [
    [tx('Whole piece (.zip)'), whole + ' ' + tx('The other person opens it with “Open shared file”.'), async () => saveFile(base + '.zip', await buildBundle(p))],
    [tx('Timings only (.json)'), timings, async () => saveFile(base + '.timings.json', new Blob([JSON.stringify(await stampForExport(p), null, 1)], { type: 'application/json' }))]];
  let busy = $state(-1);
  async function make(i: number) { busy = i; try { await parts[i][2](); } catch (e: any) { toast(tx('Could not create the file: {message}', { message: e.message })); } busy = -1; }
  const file = (ref: Score | FileRef) => ({ label: stripExt(ref.name!), name: ref.name!, get: async (): Promise<Blob> => (await idb.get('media', ref.id!))?.blob });
  const lv = lyricsView(p);
  const files = [...(lv ? [{ label: tx('Text'), name: base + '.lyrics.txt', get: async () => new Blob([lv.score!.text!], { type: 'text/plain' }) }] : []),
    ...[p.score, p.alt?.score].flatMap(sc => sc?.kind === 'pdf' ? [file(sc)] : sc?.kind === 'images' ? sc.items!.map(file) : []), ...p.tracks.map(file)];
  async function save(f: (typeof files)[0]) { const blob = await f.get(); if (!blob) return toast(tx('That file is missing on this device.')); saveFile(f.name, blob); }
</script>
{#each parts as [title, desc], i (title)}
  <div class="opt"><div><b>{title}</b><span class="muted">{desc}</span></div><button class="btn primary" disabled={busy === i} onclick={() => make(i)}>{tx('Save')}</button></div>
{/each}
{#if sheetOf(p)}<div class="opt"><div><b>{tx('Score as a PDF')}</b><span class="muted">{tx('Cropped and lined up as it is here. Scans can be made smaller.')}</span></div><button class="btn primary" onclick={savePdfSheet}>{tx('Save…')}</button></div>{/if}
<span class="lbl2">{tx('Separate files')}</span>
<div class="alist">{#each files as f}<div class="opt"><div><b>{f.label}</b><span class="muted">{f.name}</span></div><button class="btn" onclick={() => save(f)}>{tx('Save')}</button></div>{/each}</div>
<p class="muted small" style="margin:0">{tx('Nothing is uploaded anywhere. You choose where each file goes.')}</p>
