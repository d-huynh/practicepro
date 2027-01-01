<!-- The score as a new PDF, cropped as it shows, with the size known before it is saved. size: of the files it is made from.
     See 21b-save-pdf.ts. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import Segment from './Segment.svelte';
  let { sc, size, title }: { sc: Score; size: number; title: string } = $props();
  let dpi = $state(300), at = $state([0, 0]), error = $state(''), scans = $state(0), run = 0;
  let done = $state.raw<Record<number, SavedPdf>>({});
  const r = $derived<SavedPdf | undefined>(done[dpi]), name = slug(title) + '.pdf';
  const names: Record<number, string> = { 0: tx('Original'), 300: '300', 200: '200', 150: '150' };
  const about: Record<number, string> = { 0: tx('Scans keep their full sharpness. Their hidden edges can’t be seen, but stay in the file.'), 300: tx('Good for printing.'), 200: tx('Fine on a phone or tablet.'), 150: tx('The smallest file. Small notes can look soft.') };
  async function make() {
    const me = ++run, d = dpi; error = ''; if (done[d]) return; at = [0, 0];
    try { const x = await savedPdf(sc, d, title, (i, n) => { if (me !== run) return false; at = [i + 1, n]; return true; }); if (x) { done = { ...done, [d]: x }; scans = x.scans; } }
    catch (e: any) { if (me === run) error = e.message || String(e); }
  }
  make(); onDestroy(() => { run++; });
</script>
<p style="margin:0">{sc.cut ? tx('A new PDF with the pages cropped, straightened and lined up as they are here.') : tx('A new PDF with the pages as they are here. To hide ugly edges or line up the staves, use Crop in the editor first.')}</p>
{#if scans}
  <div class="field"><span class="lbl2">{tx('Sharpness of the scanned pages (dpi)')}</span>
    <Segment label={tx('Sharpness of the scanned pages (dpi)')} class="wrap" items={DPIS.map(d => [d, names[d]] as [number, string])} value={dpi} onpick={v => { dpi = v; make(); }} />
    <p class="muted small" style="margin:6px 0 0">{about[dpi]}</p></div>
{/if}
{#if error}<p role="alert">{tx('Could not create the file: {message}', { message: error })}</p>
{:else if r}<p role="status" style="margin:0"><b>{fmtSize(r.blob.size)}</b>{' · '}{txn('{n} pages', r.pages)}<span class="muted">{' · '}{tx('before: {size}', { size: fmtSize(size) })}</span></p>
  {#if dpi && r.scans > r.redrawn}<p class="muted small" style="margin:0">{txn('{n} scanned pages stay as they are, because they would only get larger.', r.scans - r.redrawn)}</p>{/if}
{:else}<p class="muted" role="status" style="margin:0">{at[1] ? tx('Preparing page {n} of {m}…', { n: at[0], m: at[1] }) : tx('Preparing…')}</p>{/if}
<button class="btn primary" type="button" disabled={!r} title={tx('Save the new PDF on this device or send it')} onclick={() => saveFile(name, r!.blob)}>{tx('Save PDF')}</button>
<p class="muted small" style="margin:0">{tx('The song keeps its own file.')}</p>
