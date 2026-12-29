<!-- PDF display (Dan 2026-12-29): how the pages of a score stand, in practice and in Edit. bare: without its name, which is then
     the title of its section. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { bare }: { bare?: boolean } = $props();
  const on = $derived(now(() => ls.get('pdfView')));
  const unknown = $derived(now(() => !!piece && [piece.score, piece.alt?.score].some(sc => isSheet(sc) && !hasSystems(sc))));
  const items: [string, string][] = [['page', tx('One page at a time')], ['scroll', tx('Vertical scrolling')], ['pages', tx('Pages side by side')], ['line', tx('Continuous view (trying out)')]];
  const about: Record<string, string> = {
    page: tx('The whole page fits the screen. Swipe sideways or turn the mouse wheel for the next one; it also turns with the music.'),
    scroll: tx('The pages stand below each other, as wide as the screen.'),
    pages: tx('The pages stand in a row, as high as the screen. Scroll sideways.'),
    line: tx('All systems stand side by side in one line, without pages, and one fits the height of the screen. In Edit, the Page and Systems tools show whole pages.') };
</script>
{#if now(() => !piece || isPages() || compPages())}
  <div class="field pdfdisplay">{#if !bare}<span class="lbl2">{tx('PDF display')}</span>{/if}
    <Segment pics="pdfView" label={tx('PDF display')} {items} value={on} onpick={v => { setPdfView(v); refresh(); }} />
    <span class="muted small">{about[on]}</span>
    {#if on === 'line' && unknown}<span class="small">{tx('The systems of this score aren’t known yet, so it shows as pages. Find them in Edit › Systems.')}</span>{/if}</div>
{/if}
