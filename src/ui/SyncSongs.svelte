<!-- The songs of a playlist that need different things: each with its own button; uploads can go together. -->
<script lang="ts">
  import SyncIcon, { syncLabel } from './SyncIcon.svelte';
  import type { SyncAction } from './rows.svelte';
  let { songs, pull, upload }: { songs: { s: any; a: SyncAction }[]; pull: (s: any) => Promise<boolean>; upload: (ids: string[]) => void } = $props();
  const what: Record<string, string> = { update: tx('Newer version in the playlist'), upload: tx('Changed on this device'), conflict: tx('Changed here and in the playlist') };
  let left = $state.raw(songs), busy = $state.raw<any>(null);
  const ups = songs.filter(x => x.a === 'upload').map(x => x.s.id);
  async function go(x: (typeof songs)[0]) {
    if (x.a === 'upload') return upload([x.s.id]);
    busy = x; const ok = await pull(x.s); busy = null;
    if (ok) left = left.filter(y => y !== x); if (!left.length && sheetShows(UI.SyncSongs)) closeSheet();
  }
</script>
<div class="alist">{#each left as x (x.s.id)}{const label = $derived(syncLabel(x.a, x.s.title || tx('Untitled')))}<div class="opt"><div><b>{x.s.title || tx('Untitled')}</b><span class="muted">{what[x.a]}</span></div><button class={['pl-ib pl-sync', x.a]} type="button" title={label} aria-label={label} disabled={busy === x} onclick={() => go(x)}><SyncIcon of={x.a} /></button></div>{/each}</div>
{#if ups.length > 1}<button class="btn primary" onclick={() => upload(ups)}>{txn('Upload {n} changed songs', ups.length)}</button>{/if}
