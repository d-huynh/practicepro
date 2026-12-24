<!-- The tracks (or videos) to pick from. No title (Dan): the names say what it is. always: also with a single one. -->
<script lang="ts">
  import OfflineMark from './OfflineMark.svelte';
  import { now } from './state.svelte';
  let { always = false }: { always?: boolean } = $props();
  const video = videoOnly(), online = now(hasOnline);
  const list = $derived(now(() => (sources() as { id: string; label: string; cur: boolean; own?: boolean; offline?: boolean }[]).map(s => ({ ...s, note: s.own && mode !== 'practice' ? timingState(piece.tracks.find(x => x.id === s.id), true) : '', cloud: online && !video && piece.src.files[s.id] }))));
  async function pick(id: string) {
    closeSheet();
    if (video) { piece.activeVideo = id; savePiece(); renderTracks(); setYtLink(ytMs, ytLabel); }
    else { piece.userTrack = id; savePiece(); await loadTrack(id); }
  }
</script>
{#if always || list.length > 1 || (online && list.length)}
  <div class="alist" role="group" aria-label={video ? tx('Video') : tx('Track')}>
    {#each list as s (s.id)}
      <div class={['opt trk', { sel: s.cur }]}><button class="trkpick" type="button" aria-pressed={s.cur} onclick={() => pick(s.id)}><span class="check" aria-hidden="true"></span><b>{s.label}</b>{#if s.note}<span class="muted">{s.note}</span>{/if}</button>{#if s.cloud}<OfflineMark {s} />{/if}</div>
    {/each}
  </div>
{/if}
