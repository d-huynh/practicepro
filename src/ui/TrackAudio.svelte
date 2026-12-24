<!-- Track settings › Audio: the track's files in play order, one row each (track.segments, see trackList). A row can be
     trimmed (start/end in its file), duplicated to play again, moved, or removed. Timings follow the joined order. -->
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
  const typed = (v: number | undefined) => v != null ? fmtMs(v) : '';
  /** Any change writes the whole play order as the track's explicit list. */
  async function change(fn: (l: Row[]) => void) {
    const next = rows.map(r => ({ ...r.sg })); fn(next);
    const l: Row[] = (cleanSegments(next) || []).filter((s: Row) => !s.file || t.more?.some((m: any) => m.id === s.file));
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
  async function playAt(ms: number) { pvStop(); if (t.id !== activeTrack) { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); } playFrom(ms); refresh(); }
  const swap = (i: number, d: number) => change(l => { [l[i], l[i + d]] = [l[i + d], l[i]]; });
</script>
<div class="seg-box">
  {#each rows as { sg, f, len, start, gone }, i}
    <!-- The track's own file stays in it: its last row can't be removed (remove the track instead). -->
    {const lastOwn = $derived(!sg.file && ownRows === 1)}
    <div class={['seg-item', { missing: gone }]}>
      <div class="seg-file small"><span class="fl-kind">{i + 1}</span><span class="seg-fname">{f?.name || '?'}</span><span class="muted">{(isFinite(len) ? ' · ' + fmt(len) : '') + (gone ? ' · ' + tx('missing') : '')}</span></div>
      {#if f?.id}
        <PreviewBar id={f.id} ms={isFinite(len) ? len : 0} trim={{ from: sg.from || 0, to: sg.to, set: (k, v) => set(i, k, v, true) }}>
          <button class="btn" type="button" aria-label={tx('Play from {n} ({time} in the track)', { n: i + 1, time: fmt(start) })} title={tx('Play the whole track from here ({time})', { time: fmt(start) })} onclick={() => playAt(start)}>{tx('Track from here')}</button>
        </PreviewBar>
      {/if}
      <div class="tr-row seg-row">
        <input type="text" class="seg-t" autocomplete="off" value={typed(sg.from)} placeholder="0:00" aria-label={tx('Start of {n}', { n: i + 1 })} onchange={e => type(i, 'from', e.currentTarget)}><span class="muted">–</span><input type="text" class="seg-t" autocomplete="off" value={typed(sg.to)} placeholder={isFinite(len) ? fmtMs(len) : 'end'} aria-label={tx('End of {n}', { n: i + 1 })} onchange={e => type(i, 'to', e.currentTarget)}>
        <span class="seg-btns">
          <button class="btn icon" type="button" aria-label={tx('Duplicate {n}', { n: i + 1 })} title={tx('Duplicate (plays again right after)')} onclick={() => change(l => { l.splice(i + 1, 0, { ...sg }); })}>⧉</button>
          <button class="btn icon" type="button" aria-label={tx('Move up')} disabled={i === 0} onclick={() => swap(i, -1)}>↑</button>
          <button class="btn icon" type="button" aria-label={tx('Move down')} disabled={i === rows.length - 1} onclick={() => swap(i, 1)}>↓</button>
          <button class="btn icon danger" type="button" aria-label={tx('Remove {name}', { name: i + 1 })} title={lastOwn ? tx('The track’s own audio stays in it. Remove the track instead.') : undefined} disabled={lastOwn} onclick={() => change(l => { l.splice(i, 1); })}>✕</button></span></div></div>
  {/each}
  <span class="muted small">{(isFinite(total) ? tx('Played one after another, {time} in all.', { time: fmt(total) }) : tx('Played one after another.')) + ' ' + tx('Start and end trim each one (empty end = end of the file); ⧉ plays it again. The track’s timings follow this order.')}</span>
  <div class="seg-foot"><button class="btn" type="button" onclick={() => appendSheet(t)}>{tx('+ Append audio')}</button><button class="btn" type="button" title={tx('Use another file as this track’s audio; settings and timings stay')} onclick={() => pickFile(AUDIO_FILES, (f: File) => replaceTrackAudio(t, f))}>{tx('Replace audio…')}</button></div>
</div>
