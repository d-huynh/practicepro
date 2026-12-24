<!-- Which verses to sing. mine: the singer's own pick; else the suggestion that is part of the song. -->
<script lang="ts">
  import { now, refresh } from './state.svelte';
  let { vn, label, mine = false, note }: { vn: number; label: string; mine?: boolean; note?: string } = $props();
  const every = $derived(Array.from({ length: vn }, (_, k) => k));
  const sel = $derived(now(() => mine ? chosenVerses(vn) : verseList(piece.verses, vn)));
  const row = $derived(now(() => !!(mine ? piece.myRow ?? piece.verseRow : piece.verseRow)));
  const cur = $derived(now(() => mine ? (piece.verse || 0) % vn : -1));
  const own = $derived(now(() => mine && (piece.myVerses !== undefined || piece.myRow !== undefined)));
  const done = () => { savePiece(); renderTracks(); refresh(); };
  function pick(l: number[]) {
    const v = l.length === vn ? [] : l.sort((a, b) => a - b);
    if (!mine) { if (v.length) piece.verses = v; else delete piece.verses; }
    else if (verseList(v, vn).join() === verseList(piece.verses, vn).join()) delete piece.myVerses; else piece.myVerses = v;
  }
  function toggle(k: number) {
    const on = sel.includes(k), shown = k === cur, next = on ? sel.filter(x => x !== k) : [...sel, k]; if (!next.length) return;
    pick(next);
    if (mine && !on) setVerse(k); else if (shown) setVerse(chosenVerses(vn)[0]);
    done();
  }
  function setRow(on: boolean) { if (!mine) piece.verseRow = on || undefined; else if (on === !!piece.verseRow) delete piece.myRow; else piece.myRow = on; done(); }
</script>
<div class="field"><span class="lbl2">{label}</span>
  <div class="segctl wrap" role="group" aria-label={label}>
    {#each every as k (k)}<button type="button" aria-pressed={sel.includes(k)} aria-selected={sel.includes(k)} class={{ curverse: k === cur }} title={k === cur ? tx('Showing this verse') : ''} onclick={() => toggle(k)}>{k + 1}</button>{/each}
    <button type="button" aria-pressed={sel.length === vn} aria-selected={sel.length === vn} onclick={() => { pick([...every]); done(); }}>{tx('All')}</button>
  </div>
  <label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" checked={row} onchange={e => setRow(e.currentTarget.checked)}>{tx('Play the chosen verses in a row (the track repeats for each one)')}</label>
  {#if mine}<button type="button" class="btn" hidden={!own} onclick={() => { delete piece.myVerses; delete piece.myRow; done(); }}>{tx('Use the suggested verses')}</button>{/if}
  {#if note}<span class="muted small">{note}</span>{/if}</div>
