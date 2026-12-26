<!-- Times from a file for one of this song's timings: what fits, and what is replaced. See 16a-import-timings.ts. -->
<script lang="ts">
  let { f, name }: { f: TimesFile; name: string } = $props();
  const groups = timingGroups();
  let from = $state(0), to = $state(Math.max(0, groups.findIndex(g => g.tracks.some((t: Track) => t.id === activeTrack)))), busy = $state(false);
  const ft = $derived(f.timings[from]), g = $derived(groups[to]), plan = $derived(planTimes(f, ft, g.len));
  const off = $derived(ft.len && g.len ? g.len - ft.len : 0), title = (i: number) => f.timings[i].label || tx('Timing {k}', { k: i + 1 });
  async function go() { busy = true; try { await importTimes(g.tracks.find((t: Track) => t.id === activeTrack) || g.tracks[0], plan); } finally { busy = false; } }
</script>
<p class="small" style="margin:0"><b>{f.title || name}</b></p>
{#if f.timings.length > 1}
  <div class="field"><label for="itFrom">{tx('Timing in the file')}</label><select id="itFrom" class="tm-sel" bind:value={from}>{#each f.timings as x, i}<option value={i}>{title(i) + ' · ' + txn('{n} times', x.n)}</option>{/each}</select></div>
{/if}
{#if groups.length > 1}
  <div class="field"><label for="itTo">{tx('Import for')}</label><select id="itTo" class="tm-sel" bind:value={to}>{#each groups as x, i}<option value={i}>{x.tracks.map(trackLabel).join(', ')}</option>{/each}</select></div>
{/if}
<div class="alist" id="itPlan">
  {#each plan.rows as r (r.what)}<div class="fl-row"><span class="fl-name"><span>{r.what}</span></span><span class={['small tr-tm', { none: !r.fit }]}>{tx('{a} of {b} times fit', { a: r.fit, b: r.n })}</span></div>{/each}
</div>
{#if plan.late}<span class="muted small">{txn('{n} times come after the end of this track and are left out.', plan.late)}</span>{/if}
{#if Math.abs(off) > 1500}<span class="muted small">{tx('The recording in the file is {a} long, this one {b}. If the times drift, tap a time in Edit › Stretch from here.', { a: fmt(ft.len), b: fmt(g.len) })}</span>{/if}
<span class="muted small">{plan.fit ? tx('Only times are imported. Your text, points and bars stay as they are.') + (g.n ? ' ' + tx('The times of this timing are replaced. Undo in Edit brings them back.') : '') : tx('None of these times fit this song: they need the same words, points or bars.')}</span>
<div class="actions"><button class="btn" type="button" onclick={closeSheet}>{tx('Cancel')}</button><button class="btn primary" type="button" disabled={busy || !plan.fit} onclick={go}>{tx('Import')}</button></div>
