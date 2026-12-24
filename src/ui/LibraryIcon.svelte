<!-- Type icon at the start of a library row: a note for a song, a list for a playlist (with a cloud: it comes from online storage). -->
<script lang="ts">
  let { list = false, local = false }: { list?: boolean; local?: boolean } = $props();
</script>
<span class={['lib-ic', list ? 'lib-ic-playlist' : 'lib-ic-song']} title={!list ? tx('Song on this device') : local ? tx('Playlist on this device') : tx('Playlist from online storage')}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{#if list}<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h11M4 11h11M4 16h6"/><path fill="currentColor" d="M17 9v7.6a2.6 2.6 0 1 0 1.8 2.4V12h2.4V9z"/>{:else}<path fill="currentColor" d="M9 3v11.3A3.5 3.5 0 1 0 11 17.5V8h6V3z"/>{/if}</svg>{#if list && !local}<svg viewBox="0 0 24 24" class="lib-cloud" aria-hidden="true"><path fill="currentColor" d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 8.6 4.6 4.6 0 0 1 17.6 19z"/></svg>{/if}</span>
