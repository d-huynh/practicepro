<!-- Score and text display: the four layouts (when the piece has a score and text), the video, and View only. -->
<script lang="ts">
  import { now, refresh } from './state.svelte';
  const VIDEO = '<rect x="2" y="5" width="20" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9v6l5-3z" fill="currentColor"/>';
  type Choice = { k: string; label: string; svg: string; on: boolean; go: () => unknown };
  const list = $derived(now(() => {
    const out: Choice[] = []; if (!piece) return out;
    const cur = piece.noViews ? '' : splitOn() ? (splitRow() ? 'row' : 'col') : piece.score?.kind === 'lyrics' ? 'lyrics' : 'score';
    if (piece.alt?.score) for (const [k, label, svg] of LAYOUTS) out.push({ k, label, svg, on: k === cur, go: () => k === cur ? null : applyLayout(k) });
    if (!videoOnly() && getVideos(piece).length) out.push({ k: 'video', label: tx('Video'), svg: VIDEO, on: videoShown(), go: () => toggleView({ video: true }) });
    if (mode === 'practice' && piece.score && !videoOnly()) out.push({ k: 'vonly', label: tx('View only'), svg: NO_AUDIO, on: viewOn(), go: () => { closeSheet(); return setViewOnly(!viewOn()); } });
    return out;
  }));
</script>
{#if list.length}
  <div class="field"><span class="lbl2">{tx('Score and text display')}</span>
    <div class="showopts" role="group" aria-label={tx('Score and text display')}>
      {#each list as c (c.k)}<button type="button" class={['laybtn', { vonly: c.k === 'vonly' }]} aria-pressed={c.on} onclick={async () => { await c.go(); refresh(); }}><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">{@html c.svg}</svg><span>{c.label}</span></button>{/each}
    </div></div>
{/if}
