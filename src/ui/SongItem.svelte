<!-- A song in the library. -->
<script lang="ts">
  import LibraryIcon from './LibraryIcon.svelte';
  import { toggleMenu } from './Menu.svelte';
  import type { SongRow } from './rows.svelte';
  let { row }: { row: SongRow } = $props();
</script>
<li class="lib-item" data-id={row.p.id} data-t={row.t}><div class="piece-item pl-head lib-head"><button class="pl-title" onclick={() => openPiece(row.p.id)}><LibraryIcon /><div class="pi-main"><div class="pi-title">{row.p.title}{#if row.p.demo}<span class="tag-demo">{tx('Example')}</span>{/if}</div><div class="pi-meta">{row.meta}</div>{#if row.updated}<span class="pi-upd">{row.updated}</span>{/if}</div></button>
  <button class="pl-ib pl-more" type="button" title={tx('Song menu')} aria-label={tx('Song menu')} aria-haspopup="menu" aria-expanded="false" onclick={e => toggleMenu(e.currentTarget, songMenu(row.p))}>⋮</button></div></li>
