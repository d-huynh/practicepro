<!-- Track settings › Audio: the track's files in play order, one row each (track.segments, see trackList). A row can be
     trimmed (start/end in its file), duplicated to play again, moved, or removed. Silence is a row too, with only a length;
     it can fill the track up to the length of another one. Timings follow the joined order. -->
<script lang="ts">
  import PreviewBar from './PreviewBar.svelte';
  import { now, refresh } from './state.svelte';
  let { t }: { t: Track } = $props();
  type Row = { file?: string; from: number; to?: number };
  const rows = $derived(now(() => {
    let at = 0;
    return (trackList(t) as Row[]).map(x => {
      const sg = { ...x }, f = rowFile(t, sg), len = (!sg.file && t.id === activeTrack && Math.round((audio.fileDuration || 0) * 1000)) || f?.durationMs || NaN, end = isFinite(len) ? len : Infinity, start = at;
      at += Math.max(0, Math.min(sg.to ?? end, end) - Math.min(sg.from, end));
      return { sg, f, len, start, after: at, gone: missing.includes(f?.id!) };
    });
  }));
  const total = $derived(rows.at(-1)?.after ?? 0), ownRows = $derived(rows.filter(r => !r.sg.file).length);
  // The lengths of the other tracks, each once, to fill this one up to with silence.
  const others = $derived(now(() => {
    const out: { ms: number; names: string[] }[] = [];
    for (const x of byVoice(piece.tracks) as Track[]) { const ms = x === t ? 0 : trackLen(x); if (!ms) continue; const o = out.find(y => Math.abs(y.ms - ms) < 50); if (o) o.names.push(trackLabel(x)); else out.push({ ms, names: [trackLabel(x)] }); }
    return out;
  }));
  const fills = (gap: number) => isFinite(total) ? others.map(o => ({ ...o, name: o.names.join(', '), same: Math.abs(o.ms - total) < 50, gap: gap + o.ms - total })).filter(o => o.same || (o.gap >= 1 && o.gap <= MAX_GAP)) : [];
  const typed = (v: number | undefined) => v != null ? fmtMs(v) : '';
  /** Any change writes the whole play order as the track's explicit list. */
  async function change(fn: (l: Row[]) => void) {
    const next = rows.map(r => ({ ...r.sg })); fn(next);
    const l: Row[] = (cleanSegments(next) || []).filter((s: Row) => !s.file || s.file === GAP || t.more?.some((m: any) => m.id === s.file));
    // Appended files with no row left drop out of the track.
    const gone = (t.more || []).filter((m: any) => !l.some(s => s.file === m.id)).map((m: any) => m.id);
    if (gone.length) { t.more = t.more!.filter((m: any) => !gone.includes(m.id)); if (!t.more!.length) delete t.more; }
    if (l.length === 1 && !l[0].file && !l[0].from && l[0].to == null && !t.more) delete t.segments; else t.segments = l as any;
    if (t.id === activeTrack) { if (gone.length) await prepExtras(t); applySegs(); }
    vCache = null; opCache = {};
    await savePiece(gone.length > 0); if (gone.length) { await gcMedia(gone); await checkMissing(); }
    updateTimes(); navSoon(); renderDots(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); refresh();
  }
  const set = (i: number, key: 'from' | 'to', v: number | undefined, strict?: boolean) => {
    const s = { ...rows[i].sg }; if (key === 'from') s.from = Math.max(0, v || 0); else if (v == null) delete s.to; else s.to = v;
    if (s.to != null && s.to <= s.from) { toast(tx('The end has to come after the start.')); if (strict) return; delete s.to; }
    return change(l => { l[i] = s; });
  };
  async function type(i: number, key: 'from' | 'to', el: HTMLInputElement) {
    const v = el.value.trim(), ms = typedMs(v);
    if (!v || /^end$/i.test(v)) await set(i, key, undefined);
    else if (ms != null) await set(i, key, ms);
    else toast(key === 'to' ? tx('Type a time in the audio file, like 2:10 or 2:10.5, or leave it empty for the end.') : tx('Type a time in the audio file, like 2:10 or 2:10.5.'));
    el.value = typed(rows[i]?.sg[key]);
  }
  const setGap = (i: number, ms: number) => change(l => { l[i] = gapRow(ms); });
  async function typeGap(i: number, el: HTMLInputElement) {
    const ms = typedMs(el.value);
    if (!ms) toast(tx('Type how long the silence is, like 5 or 0:12.5.')); else if (ms > MAX_GAP) toast(tx('Silence can be up to 10 minutes long.')); else await setGap(i, ms);
    el.value = typed(rows[i]?.sg.to);
  }
  // Splits a row at the play position of its preview and puts silence in between; at an end of the row, beside it.
  function gapHere(i: number) {
    const { sg, f, len } = rows[i]; if (pv.id !== f?.id || !pv.el) return toast(tx('Play the audio, then tap here at the right moment.'));
    const at = Math.round(pvMs()), end = Math.min(sg.to ?? len, len);
    return change(l => { l.splice(i, 1, ...(at <= sg.from ? [gapRow(1000), sg] : at >= end ? [sg, gapRow(1000)] : [{ ...sg, to: at }, gapRow(1000), { ...sg, from: at }])); });
  }
  async function playAt(ms: number) { pvStop(); if (t.id !== activeTrack) { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); } playFrom(ms); refresh(); }
  const swap = (i: number, d: number) => change(l => { [l[i], l[i + d]] = [l[i + d], l[i]]; });
</script>
{#snippet btns(i: number, sg: Row, lastOwn: boolean)}
  <span class="seg-btns">
    <button class="btn icon" type="button" aria-label={tx('Duplicate {n}', { n: i + 1 })} title={tx('Duplicate (plays again right after)')} onclick={() => change(l => { l.splice(i + 1, 0, { ...sg }); })}>⧉</button>
    <button class="btn icon" type="button" aria-label={tx('Move up')} disabled={i === 0} onclick={() => swap(i, -1)}>↑</button>
    <button class="btn icon" type="button" aria-label={tx('Move down')} disabled={i === rows.length - 1} onclick={() => swap(i, 1)}>↓</button>
    <button class="btn icon danger" type="button" aria-label={tx('Remove {name}', { name: i + 1 })} title={lastOwn ? tx('The track’s own audio stays in it. Remove the track instead.') : undefined} disabled={lastOwn} onclick={() => change(l => { l.splice(i, 1); })}>✕</button></span>
{/snippet}
<div class="seg-box">
  {#each rows as { sg, f, len, start, gone }, i}
    <!-- The track's own file stays in it: its last row can't be removed (remove the track instead). -->
    {const lastOwn = $derived(!sg.file && ownRows === 1)}
    {#if sg.file === GAP}
    <div class="seg-item seg-gap">
      <div class="tr-row seg-row"><span class="fl-kind">{i + 1}</span><span>{tx('Silence')}</span>
        <input type="text" class="seg-t" autocomplete="off" value={typed(sg.to)} aria-label={tx('Length of silence {n}', { n: i + 1 })} onchange={e => typeGap(i, e.currentTarget)}>
        {@render btns(i, sg, false)}</div>
      <div class="pv-tools">
        <button class="btn" type="button" title={tx('0.1 s shorter')} disabled={sg.to! <= 100} onclick={() => setGap(i, sg.to! - 100)}>−0.1</button><button class="btn" type="button" title={tx('0.1 s longer')} onclick={() => setGap(i, sg.to! + 100)}>+0.1</button>
        {#each fills(sg.to!) as o (o.ms)}
          {#if o.same}<span class="muted small seg-same">{tx('✓ As long as {name}', { name: o.name })}</span>
          {:else}<button class="btn" type="button" title={tx('Makes this silence {time} long, so that the track ends with {name}', { time: fmtMs(o.gap), name: o.name })} onclick={() => setGap(i, o.gap)}>{tx('Match {name} ({time})', { name: o.name, time: fmt(o.ms) })}</button>{/if}
        {/each}</div></div>
    {:else}
    <div class={['seg-item', { missing: gone }]}>
      <div class="seg-file small"><span class="fl-kind">{i + 1}</span><span class="seg-fname">{f?.name || '?'}</span><span class="muted">{(isFinite(len) ? ' · ' + fmt(len) : '') + (gone ? ' · ' + tx('missing') : '')}</span></div>
      {#if f?.id}
        <PreviewBar id={f.id} ms={isFinite(len) ? len : 0} trim={{ from: sg.from || 0, to: sg.to, set: (k, v) => set(i, k, v, true) }}>
          <button class="btn" type="button" aria-label={tx('Play from {n} ({time} in the track)', { n: i + 1, time: fmt(start) })} title={tx('Play the whole track from here ({time})', { time: fmt(start) })} onclick={() => playAt(start)}>{tx('Track from here')}</button>
          <button class="btn" type="button" title={tx('Put silence in at the play position')} onclick={() => gapHere(i)}>{tx('Silence here')}</button>
        </PreviewBar>
      {/if}
      <div class="tr-row seg-row">
        <input type="text" class="seg-t" autocomplete="off" value={typed(sg.from)} placeholder="0:00" aria-label={tx('Start of {n}', { n: i + 1 })} onchange={e => type(i, 'from', e.currentTarget)}><span class="muted">–</span><input type="text" class="seg-t" autocomplete="off" value={typed(sg.to)} placeholder={isFinite(len) ? fmtMs(len) : 'end'} aria-label={tx('End of {n}', { n: i + 1 })} onchange={e => type(i, 'to', e.currentTarget)}>
        {@render btns(i, sg, lastOwn)}</div></div>
    {/if}
  {/each}
  <span class="muted small">{(isFinite(total) ? tx('Played one after another, {time} in all.', { time: fmt(total) }) : tx('Played one after another.')) + ' ' + tx('Start and end trim each one (empty end = end of the file); ⧉ plays it again. The track’s timings follow this order.')}</span>
  <div class="seg-foot"><button class="btn" type="button" title={tx('Puts 1 s of silence at the start; set its length and move it there')} onclick={() => change(l => { l.unshift(gapRow(1000)); })}>{tx('+ Add silence')}</button><button class="btn" type="button" onclick={() => appendSheet(t)}>{tx('+ Append audio')}</button><button class="btn" type="button" title={tx('Use another file as this track’s audio; settings and timings stay')} onclick={() => pickFile(AUDIO_FILES, (f: File) => replaceTrackAudio(t, f))}>{tx('Replace audio…')}</button></div>
</div>
