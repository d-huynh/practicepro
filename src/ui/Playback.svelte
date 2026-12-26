<!-- The title sheet (verses, how the page follows). full: Viewing options in the player bar, also for
     when the header is hidden (phone in landscape): it also has the views and the way out. -->
<script lang="ts">
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import SectionNav from './SectionNav.svelte';
  import LineView from './LineView.svelte';
  import Show from './Show.svelte';
  import Skin from './Skin.svelte';
  import Tap from './Tap.svelte';
  import Verses from './Verses.svelte';
  import { now } from './state.svelte';
  let { full = false }: { full?: boolean } = $props();
  const view = $derived(now(viewOn)), practice = $derived(now(() => mode === 'practice'));
  const vn = $derived(now(() => verses()?.vi.count || 1));
  const tap = $derived(!view && now(() => audio.src && !videoOnly()));
</script>
<!-- The track isn't here (Dan): it has its own button in the player bar. Order: verses, then the view (Show + follow the music), then the player and the sections. -->
{#if vn > 1}<Group><Verses {vn} label={tx('Verses')} mine /></Group>{/if}
{#if full || now(() => piece.score)}
  <Group title={tx('View')}>{#if full}<Show /><LineView />{/if}{#if now(() => piece.score)}<Follow compact />{/if}</Group>
{/if}
{#if (full && !view) || tap}<Group title={tx('Player')}>{#if full && !view}<Skin />{/if}{#if tap}<Tap />{/if}</Group>{/if}
{#if practice}<SectionNav />{/if}
{#if full}
  <div class="row"><button class="btn" style="flex:1" onclick={() => { closeSheet(); goLibrary(); }}>{tx('‹ Library')}</button><button class="btn" style="flex:1" onclick={() => editToolsSheet()}>{tx('Info')}</button>
    {#if practice}<button class="btn" style="flex:1" onclick={() => { closeSheet(); document.getElementById('editBtn')!.click(); }}>{tx('Edit')}</button>{/if}</div>
{/if}
