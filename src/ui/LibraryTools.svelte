<!-- Above the library: search, order and filter (Dan 2027-01-02). Shown once there are a few songs. -->
<script lang="ts">
  import { library } from './rows.svelte';
  import { now, refresh } from './state.svelte';
  const many = $derived((library.songs?.length || 0) + library.lists.length > 3 || !!library.find || library.only !== 'all');
  const sort = (v: string) => { ls.set('libSort', v); refresh(); };
</script>
{#if many}<div class="libtools">
  <input type="search" id="libFind" placeholder={tx('Search')} aria-label={tx('Search the library')} title={tx('Find songs and playlists by name')} bind:value={library.find}>
  <select id="libSort" aria-label={tx('Order')} title={tx('Order of the library')} value={now(() => ls.get('libSort'))} onchange={e => sort(e.currentTarget.value)}><option value="used">{tx('Last used')}</option><option value="name">{tx('Name')}</option><option value="size">{tx('Size')}</option></select>
  <select id="libOnly" class={{ on: library.only !== 'all' }} aria-label={tx('Filter')} title={tx('Show only some of the library')} bind:value={library.only}><option value="all">{tx('Everything')}</option><option value="songs">{tx('Songs')}</option><option value="playlists">{tx('Playlists')}</option><option value="stored">{tx('Stored here')}</option></select>
</div>{/if}
