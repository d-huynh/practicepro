<!-- Add or change a YouTube link, and pick the track it goes with (or none: the piece plays from YouTube). -->
<script lang="ts">
  import { focusSoon } from './focus';
  let { trackId, v }: { trackId?: string; v?: Video } = $props();
  const all = getVideos(piece) as Video[], tracks = byVoice(piece.tracks) as Track[];
  let url = $state(v ? (v.url || ytUrl(v.id)) : ''), name = $state(v && !v.track ? v.name || '' : ''), track = $state(trackId ?? v?.track ?? (piece.tracks.find(t => !all.some(x => x.track === t.id))?.id || ''));
  function save() {
    const link = url.trim(), id = youtubeId(link); if (!id) return toast(tx('This doesn’t look like a YouTube link.'));
    const tr = piece.tracks.find(t => t.id === track);
    const nv = { kind: 'youtube', id, url: /^https?:/i.test(link) ? link : ytUrl(id), name: tr ? trackLabel(tr) : (name.trim() || 'Video ' + (all.length + 1)), track: tr?.id } as Video;
    const list = all.filter(x => x !== v && x.id !== id); list.splice(Math.min(v ? all.indexOf(v) : list.length, list.length), 0, nv); piece.videos = list;
    videosChanged(); toast(tr ? tx('YouTube link saved with {track}.', { track: trackLabel(tr) }) : tx('YouTube link saved.'));
  }
</script>
<div class="field"><label for="ytUrlIn">{tx('Link')}</label><input type="url" id="ytUrlIn" placeholder="https://youtu.be/…" autocomplete="off" bind:value={url} {@attach !v && focusSoon}></div>
<div class="field"><label for="ytTrack">{tx('Track')}</label><select id="ytTrack" bind:value={track}>{#each tracks as t (t.id)}<option value={t.id}>{trackLabel(t)}</option>{/each}<option value="">{tracks.length ? tx('No audio track (YouTube only)') : tx('Its own (YouTube only)')}</option></select></div>
<div class="field" hidden={!!track}><label for="ytName2">{tx('Voice part')}</label><input type="text" id="ytName2" placeholder={tx('e.g. Alto')} autocomplete="off" bind:value={name}></div>
<span class="muted small">{tx('A link on a track plays the same music as its audio, so it uses the track’s timings. Without audio, the piece plays from YouTube.')}</span>
<div class="actions"><button class="btn" type="button" onclick={() => editToolsSheet()}>{tx('Back')}</button><button class="btn primary" type="button" onclick={save}>{tx('Save')}</button></div>
