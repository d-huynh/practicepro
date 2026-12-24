<!-- Pick the track to time, and give it a timing: another track's (linked), a copy, or its own from scratch. -->
<script lang="ts">
  let { t }: { t: Track } = $props();
  type Source = { o: string | null; label: string };
  const tracks = byVoice(piece.tracks.filter(x => !missing.includes(x.id))) as Track[];
  const name = { trackLabel: trackLabel(t) }, me = ownerOf(t);
  const all: Source[] = [];   // one entry per other timing group that has times
  for (const x of byVoice(piece.tracks)) { const o = ownerOf(x); if (x === t || !setsCount(setsOf(o)) || all.some(s => s.o === o)) continue; all.push({ o, label: byVoice(groupTracks(o)).map(trackLabel).join(', ') }); }
  const others = all.filter(s => s.o !== me), alone = groupTracks(me).length === 1, timed = !!setsCount(setsOf(me));
  let useI = $state(0), copyI = $state(0);
  async function pick(x: Track) { closeSheet(); if (x !== t) { piece.userTrack = x.id; savePiece(); await loadTrack(x.id); } }
  function done(msg: string) { vCache = null; opCache = {}; curIdx = -2; compIdx = -2; savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow(); closeSheet(); toast(msg, 4500); }
  function use({ o, label }: Source) {
    parkLive(); releaseOwner(t);
    if (o) t.timingOf = o; else delete t.timingOf;
    useTiming(t.id); timingReset(); done(tx('{trackLabel} now uses the timing of {label}. Edits change it for all of them.', { ...name, label }));
  }
  function copy({ o, label }: Source) {
    const src = cloneJ(setsOf(o));
    makeOwn(t); pushUndoAll(); setLive(piece, src); syncPointTimes(); done(tx('Copied the timing of {label}. Retime it here; the others stay as they are. Undo brings back the times before.', { label }));
  }
  function fresh() { makeOwn(t); pushUndoAll(); setLive(piece, {}); done(tx('{trackLabel} has its own timing now, empty. Tap ●, then play and Next to sync it.', name)); }
</script>
<div class="alist">
  {#each tracks as x (x.id)}
    <button class={['opt', { sel: x === t }]} style="text-align:left;background:var(--surface);width:100%" onclick={() => pick(x)}><span class="check" aria-hidden="true"></span><div><b>{trackLabel(x)}</b><span class="muted">{timingState(x, true) + (x.durationMs ? ' · ' + fmt(x.durationMs) : '')}</span></div></button>
  {/each}</div>
{#if others.length}
  <div class="field"><span class="lbl2">{tx('Use the timing of')}</span>
    <div class="tm-row"><select class="tm-sel" aria-label={tx('{verb} the timing of', { verb: tx('Use') })} bind:value={useI}>{#each others as s, i (s.o)}<option value={i}>{s.label}</option>{/each}</select><button class="btn" type="button" onclick={() => use(others[useI])}>{tx('Use')}</button></div>
    <span class="muted small">{tx('{trackLabel} follows that timing; edits change it for all of them.', name) + (me === t.id && alone && timed ? ' ' + tx('Its own times are dropped.') : '')}</span></div>
{/if}
{#if all.length}
  <div class="field"><span class="lbl2">{tx('Copy the timing of')}</span>
    <div class="tm-row"><select class="tm-sel" aria-label={tx('{verb} the timing of', { verb: tx('Copy') })} bind:value={copyI}>{#each all as s, i (s.o)}<option value={i}>{s.label}</option>{/each}</select><button class="btn" type="button" onclick={() => copy(all[copyI])}>{tx('Copy')}</button></div>
    <span class="muted small">{tx('{trackLabel} gets its own copy to retime, for a recording with another length or tempo. Tap a time › Stretch from here to fit it quickly.', name)}</span></div>
{/if}
{#if !alone || timed}<button class="btn" type="button" onclick={fresh}>{alone ? tx('Clear and start from scratch') : tx('Start {trackLabel}’s own timing from scratch', name)}</button>{/if}
