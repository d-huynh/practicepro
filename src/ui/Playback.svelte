<!-- The title sheet (verses, how the page follows). full: Display options in the player bar, also for
     when the header is hidden (phone in landscape): it also has the views and the way out. What is in it and in which order:
     Sections.svelte, the same list as Settings. The track isn't here (Dan): it has its own button in the player bar. -->
<script lang="ts">
  import Sections from './Sections.svelte';
  import { now } from './state.svelte';
  let { full = false }: { full?: boolean } = $props();
  const practice = $derived(now(() => mode === 'practice'));
</script>
<Sections song {full} />
{#if full}
  <div class="row"><button class="btn" style="flex:1" onclick={() => { closeSheet(); goLibrary(); }}>{tx('‹ Library')}</button><button class="btn" style="flex:1" onclick={() => editToolsSheet()}>{tx('Info')}</button>
    {#if practice}<button class="btn" style="flex:1" onclick={() => { closeSheet(); document.getElementById('editBtn')!.click(); }}>{tx('Edit')}</button>{/if}</div>
{/if}
