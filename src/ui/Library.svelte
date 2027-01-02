<!-- The library is one list, newest work on top (Dan 2026-12-16): songs, with the playlists in among them. Another order, a
     search or a filter: LibraryTools.svelte. -->
<script lang="ts">
  import PlaylistItem from './PlaylistItem.svelte';
  import SongItem from './SongItem.svelte';
  import { library, type Playlist, type SongRow } from './rows.svelte';
  import { now } from './state.svelte';
  import { finds } from './find';
  const isSong = (r: SongRow | Playlist): r is SongRow => 'p' in r, name = (r: SongRow | Playlist) => isSong(r) ? r.p.title : r.title;
  const sort = $derived(now(() => ls.get('libSort')));
  const all = $derived.by(() => {
    const out: (SongRow | Playlist)[] = [], songs = library.songs || [], lists = [...library.lists]; let i = 0;
    for (const s of songs) { while (i < lists.length && lists[i].t > s.t) out.push(lists[i++]); out.push(s); }
    return out.concat(lists.slice(i));
  });
  const rows = $derived.by(() => {
    const has = finds(library.find), only = library.only;
    const out = all.filter(r => (only === 'all' || (only === 'stored' ? r.stored : (only === 'songs') === isSong(r))) && has(name(r) + ' ' + (isSong(r) ? r.p.part || '' : '')));
    if (sort === 'name') out.sort((a, b) => name(a).localeCompare(name(b), PPI.locale, { numeric: true, sensitivity: 'base' }));
    if (sort === 'size') out.sort((a, b) => b.size - a.size);
    return out;
  });
</script>
{#if library.songs && !all.length}<li class="empty">{tx('No pieces yet. Tap New piece to add a practice track and its lyrics or score.')}</li>
{:else if library.songs && !rows.length}<li class="empty">{tx('Nothing found.')} <button class="linkbtn" type="button" onclick={() => { library.find = ''; library.only = 'all'; }}>{tx('Show everything')}</button></li>{/if}
{#each rows as r (isSong(r) ? r.p.id : r.id)}{#if isSong(r)}<SongItem row={r} />{:else}<PlaylistItem list={r} />{/if}{/each}
