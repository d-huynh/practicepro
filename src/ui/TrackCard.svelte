<!-- A track in the Info sheet: an audio file (or several, played in a row) with its voice part, timing, verses, repeat and video. -->
<script lang="ts">
  import LinkRow from './LinkRow.svelte';
  import TrackAudio from './TrackAudio.svelte';
  import TwoTap from './TwoTap.svelte';
  import VoicePicker from './VoicePicker.svelte';
  import { toggleTr } from './fold';
  import { live, now, refresh } from './state.svelte';
  let { t }: { t: Track } = $props();
  const open = $derived(now(() => openTr.has(t.id))), cur = $derived(now(() => t.id === activeTrack)), name = $derived(now(() => trackLabel(t)));
  const one = $derived(now(() => !!t.oneVerse)), vn = $derived(now(() => verses()?.vi.count || 1));
  const links = $derived(now(() => getVideos(piece).filter(v => v!.track === t.id) as Video[]));
  const n = $derived(now(() => setsCount(setsOf(ownerOf(t))))), len = $derived(now(() => trackLen(t)));
  const tags = $derived(now(() => {
    const files = 1 + (t.more || []).length, all = trackList(t), rows = all.filter(r => r.file !== GAP);
    return [timingState(t, true).replace(/^./, c => c.toUpperCase()) + (n ? ` (${n})` : ''), files > 1 ? txn('{n} files', files) : '', rows.length > files ? tx('repeats') : rows.some((r: any) => r.from || r.to != null) ? tx('trimmed') : '', all.length > rows.length ? tx('with silence') : '', t.oneVerse ? tx('one verse') : '', links.length ? 'YouTube' : ''].filter(Boolean).join(' · ');
  }));
  // Its first piece of audio, to listen to.
  const first = $derived(now(() => { const r = trackList(t).find(x => x.file !== GAP) || { from: 0 }; return { id: rowFile(t, r)?.id || t.id, from: r.from || 0, to: r.to }; }));
  const playing = $derived(live(() => pv.id === first.id && !!pv.el && !pv.el.paused));
  async function select() { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); refresh(); }
  function relabel() { savePiece(); renderTracks(); renderTrackRow(); refresh(); }
  function rename(el: HTMLInputElement) {
    let v = el.value.trim(); if (v === tx(PART_NAMES.P)) v = PART_NAMES.P;
    if (v && v !== stripExt(t.name!)) t.label = v; else if (t.parts?.length) t.label = partsName(trackParts(t)); else delete t.label;
    relabel(); el.value = trackLabel(t);
  }
  function setParts(v: string[]) {
    const old = trackParts(t); t.parts = storeParts(v);
    // The name follows the parts while it is still the automatic one.
    if (!t.label || t.label === partsName(old) || nameParts(t.label).join() === old.join()) { if (v.length) t.label = partsName(v); else delete t.label; }
    relabel();
  }
</script>
<div class={['tr-card', { open, cur }]}>
  <div class="tr-head"><button class="tr-tog" type="button" aria-expanded={open} onclick={() => toggleTr(t.id)}><span class="caret" aria-hidden="true">{open ? '▾' : '▸'}</span><span class="tr-main"><b><span class="tr-title">{name}</span>{#if len}<span class="muted small">{' · ' + fmt(len)}</span>{/if}</b><span class={['small tr-tm', { none: !n }]}>{tags}</span></span></button>
    <button class="btn icon tr-pv" type="button" aria-label={tx('Listen to {name}', { name })} title={tx('Listen')} onclick={() => pvToggle(first.id, first.from, first.to)}>{@html playing ? ICON_PAUSE : ICON_PLAY}</button>
    {#if cur}<span class="small tr-on">{tx('Selected')}</span>{:else}<button class="btn" type="button" onclick={select}>{tx('Select')}</button>{/if}</div>
  {#if open}
    <div class="tr-body">
      <!-- A voice with its divisions, a mix, Tutti (the full mix), or Pronunciation. -->
      <div class="tr-sub"><span class="lbl2">{tx('Voice parts')}</span><VoicePicker value={now(() => trackParts(t))} div mixes={['SA', 'TB']} extra={['F', 'P']} onChange={setParts} /><span class="lbl2" style="margin-top:4px">{tx('Name')}</span><input type="text" value={name} aria-label={tx('Name of {name}', { name: t.name })} class="tr-lab" onchange={e => rename(e.currentTarget)}></div>
      <div class="tr-sub"><span class="lbl2">{tx('Audio')}</span><TrackAudio {t} /></div>
      <div class="tr-sub"><span class="lbl2">{tx('Verses in this audio')}</span><div class="segctl" role="group" aria-label={tx('Verses in this audio')}>{#each [false, true] as v (v)}<button type="button" aria-pressed={one === v} aria-selected={one === v} onclick={() => setOneVerse(t, v)}>{v ? tx('One') : vn > 1 ? tx('All {vn}', { vn }) : tx('All')}</button>{/each}</div>{#if one}<span class="muted small">{tx('Every verse uses the first verse’s timings.')}</span>{/if}</div>
      <div class="tr-sub"><span class="lbl2">YouTube</span>{#each links as v (v.id)}<LinkRow {v} />{/each}<button class="btn" type="button" onclick={() => ytSheet(t.id)}>{tx('+ YouTube link')}</button></div>
      <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn" type="button" title={tx('A copy of this track with the same audio, settings and timings; replace its audio later')} onclick={() => duplicateTrack(t)}>{tx('Duplicate track')}</button><TwoTap label={tx('Remove the track {trackLabel}', { trackLabel: name })} go={() => removeTrack(t.id)} text={tx('Remove track')} ask={tx('Remove the track?')} /></div></div>
  {/if}</div>
