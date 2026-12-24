<!-- The library is one list, newest work on top (Dan 2026-12-16): songs, with the playlists in among them. -->
<script lang="ts">
  import PlaylistItem from './PlaylistItem.svelte';
  import SongItem from './SongItem.svelte';
  import { library, type Playlist, type SongRow } from './rows.svelte';
  const rows = $derived.by(() => {
    const out: (SongRow | Playlist)[] = [], songs = library.songs || [], lists = [...library.lists]; let i = 0;
    for (const s of songs) { while (i < lists.length && lists[i].t > s.t) out.push(lists[i++]); out.push(s); }
    return out.concat(lists.slice(i));
  });
</script>
{#if library.songs && !rows.length}<li class="empty">{tx('No pieces yet. Tap New piece to add a practice track and its lyrics or score.')}</li>{/if}
{#each rows as r ('p' in r ? r.p.id : r.id)}{#if 'p' in r}<SongItem row={r} />{:else}<PlaylistItem list={r} />{/if}{/each}
