<!-- A YouTube link of a track, or of the piece itself. -->
<script lang="ts">
  import TwoTap from './TwoTap.svelte';
  let { v }: { v: Video } = $props();
  function remove() { piece.videos = getVideos(piece).filter(x => x !== v); if (!piece.videos.length) delete piece.videos; videosChanged(); }
</script>
<div class="fl-row"><span class="fl-kind yt">YouTube</span><button class="fl-name" type="button" title={tx('Change this link')} onclick={() => ytSheet(v.track, v)}><span>{v.track ? (v.url || ytUrl(v.id)).replace(/^https?:\/\/(www\.)?/, '') : v.name}</span>{#if !v.track}<span class="muted small">{' · ' + tx('no audio')}</span>{/if}</button><TwoTap label={tx('Remove the link {name}', { name: v.name })} go={remove} /></div>
