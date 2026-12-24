<!-- "This song has [N] verses": counted from the text; the editor can type another number, "Auto" goes back. -->
<script lang="ts">
  let { vi }: { vi: { count: number; auto: number; set?: boolean; textCount: number } } = $props();
  const n = $derived(vi.count);
  function apply(v: number | undefined) {
    if (v !== undefined) { v = Math.round(v); if (!(v >= 1 && v < 50) || (v === vi.auto && !piece.verseCount)) return; }
    if (v === undefined || v === vi.auto) delete piece.verseCount; else piece.verseCount = v;
    vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); editToolsSheet();
  }
</script>
<div><div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span>{tx('Verses in this song')}</span><button type="button" class="btn icon" aria-label={tx('One verse less')} disabled={n <= 1} onclick={() => apply(n - 1)}>−</button><input type="number" min="1" max="49" inputmode="numeric" value={n} style="width:4.5em" aria-label={tx('Number of verses')} onchange={e => apply(+e.currentTarget.value)}><button type="button" class="btn icon" aria-label={tx('One more verse')} disabled={n >= 49} onclick={() => apply(n + 1)}>+</button>
    {#if vi.set}<button type="button" class="btn" onclick={() => apply(undefined)}>{tx('Auto ({n})', { n: vi.auto })}</button>{/if}</div>
  <span class="muted small">{vi.set ? tx('Set by hand. Counted, it would be {n}.', { n: vi.auto })
    : n === 1 && vi.textCount > 1 ? tx('The audio has timings for all {n} verses of the text, so it plays them in one go.', { n: vi.textCount })
    : n > 1 ? tx('Counted from the text; editing the text counts again. Type another number if it is wrong.')
    : tx('This song has one verse. Label the verses in the text, like [Verse 2], or leave an empty line between them.')}</span></div>
