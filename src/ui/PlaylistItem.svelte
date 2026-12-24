<!-- A playlist in the library: a tap unfolds its songs in place. -->
<script lang="ts">
  import LibraryIcon from './LibraryIcon.svelte';
  import SyncIcon, { syncLabel } from './SyncIcon.svelte';
  import { toggleMenu } from './Menu.svelte';
  import type { Playlist } from './rows.svelte';
  let { list }: { list: Playlist } = $props();
</script>
<li class="pl-item" id={list.id}><div class="piece-item pl-head">
    <button class="pl-title" aria-expanded={list.open} onclick={() => list.toggle()}><LibraryIcon list local={list.local} /><div class="pi-main"><div class="pi-title">{list.title}</div>{#if list.meta}<div class="pi-meta">{list.meta}</div>{/if}</div><span class="pl-chev" aria-hidden="true">›</span></button>
    {#if list.check}<button class={['pl-ib pl-check', { busy: list.checking }]} type="button" hidden={!list.canCheck && !list.checking} disabled={list.checking} title={tx('Check for updates')} aria-label={tx('Check for updates')} onclick={list.check}><SyncIcon of="check" /></button>{/if}
    <!-- One sync button for the whole playlist (hidden when nothing needs syncing). -->
    {#if !list.local}<button class={['pl-ib pl-sync-all', list.sync?.action, { busy: list.syncChecking }]} type="button" hidden={!list.sync} disabled={list.syncing || list.syncChecking} title={list.sync?.label} aria-label={list.sync?.label} onclick={() => list.sync?.go()}>{#if list.sync?.action === 'mixed'}<span class="sync-n" aria-hidden="true">{list.sync.n}</span>{:else if list.sync}<SyncIcon of={list.sync.action} />{/if}</button>{/if}
    <!-- Devices with online storage: offer the upload right on the row (same icon as a changed song's upload). -->
    {#if list.upload}<button class="pl-ib pl-sync upload" type="button" title={tx('Upload “{title}” to online storage', { title: list.title })} aria-label={tx('Upload “{title}” to online storage', { title: list.title })} onclick={list.upload}><SyncIcon of="upload" /></button>{/if}
    <button class="pl-ib pl-more" type="button" title={tx('Playlist menu')} aria-label={tx('Playlist menu')} aria-haspopup="menu" aria-expanded="false" onclick={e => toggleMenu(e.currentTarget, list.menu())}>⋮</button></div>
  <ul class="pl-songs" hidden={!list.open}>
    {#if list.locked}<li class="pl-row"><button class="pl-song" onclick={list.unlock}><span class="pl-st-t">{'🔒 ' + tx('Enter the password to see what’s new')}</span></button></li>{/if}
    {#if list.note}<li class="pl-note muted small">{list.note}</li>{/if}
    {#if list.empty}{#if list.add}<li class="pl-row"><button class="pl-song" onclick={list.add}><span class="pl-st-t muted">{list.empty}</span></button></li>{:else}<li class="pl-empty muted small">{list.empty}</li>{/if}{/if}
    {#each list.songs as s (s)}
      {@render song(s)}
    {/each}</ul></li>
{#snippet song(s: import('./rows.svelte').ListedSong)}
  <!-- Tapping the title opens the song. The sync button downloads a newer version, uploads changes made here, or lets the
       singer choose when both changed. -->
  <li class="pl-row"><button class={['pl-song', { off: s.missing }]} disabled={s.progress != null} onclick={() => s.open()}><span class="pl-st-t">{s.title}{#if s.updated}<span class="pi-upd">{s.updated}</span>{/if}{#if s.note}<span class="pl-snote">{s.note}</span>{/if}</span>{#if s.sync}<span class="pl-st">{s.missing ? s.progress ?? tx('Download') : ''}</span>{/if}</button>
    {#if s.sync}<button class={['pl-ib pl-sync', s.action, { busy: s.checking }]} type="button" hidden={!s.action} disabled={s.progress != null || s.checking} title={s.action ? syncLabel(s.action, s.title) : undefined} aria-label={s.action ? syncLabel(s.action, s.title) : undefined} onclick={() => s.sync!()}>{#if s.progress != null}{s.progress}{:else if s.action}<SyncIcon of={s.action} />{/if}</button>{/if}</li>
{/snippet}
