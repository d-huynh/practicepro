<!-- The title sheet (verses, how the page follows). full: Viewing options in the player bar, also for
     when the header is hidden (phone in landscape): it also has the views and the way out. -->
<script lang="ts">
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import Paper from './Paper.svelte';
  import SectionNav from './SectionNav.svelte';
  import ShowNotes from './ShowNotes.svelte';
  import LineView from './LineView.svelte';
  import Show from './Show.svelte';
  import Skin from './Skin.svelte';
  import Tap from './Tap.svelte';
  import ThemeMode from './ThemeMode.svelte';
  import Verses from './Verses.svelte';
  import { now } from './state.svelte';
  let { full = false }: { full?: boolean } = $props();
  const view = $derived(now(viewOn)), practice = $derived(now(() => mode === 'practice'));
  const vn = $derived(now(() => verses()?.vi.count || 1));
  const sheet = $derived(now(() => !!piece.score && (isPages() || compPages())));
  // Notes in the text can only be hidden where there are some.
  const notes = $derived(now(() => [piece.score, piece.alt?.score].some(sc => sc?.kind === 'lyrics' && /\[!/.test(sc.text || ''))));
  const tap = $derived(!view && now(() => audio.src && !videoOnly()));
</script>
<!-- The track isn't here (Dan): it has its own button in the player bar. Order: verses, then the view (what is shown and
     its colours), following the music, the player and the sections. Of the settings, only what matters while singing (Dan 2026-12-26):
     the rest is in Settings, and finer ones are folded (More). -->
{#if vn > 1}<Group><Verses {vn} label={tx('Verses')} mine /></Group>{/if}
{#if full}
  <Group title={tx('View')}><Show /><LineView />{#if window.PPTheme}{#if sheet}<Paper compact />{/if}<ThemeMode compact />{/if}{#if notes}<ShowNotes />{/if}</Group>
{/if}
{#if now(() => piece.score)}<Group title={tx('Scrolling')}><Follow compact /></Group>{/if}
{#if (full && !view) || tap}<Group title={tx('Player')}>{#if full && !view}<Skin />{/if}{#if tap}<Tap />{/if}</Group>{/if}
{#if practice}<SectionNav />{/if}
{#if full}
  <div class="row"><button class="btn" style="flex:1" onclick={() => { closeSheet(); goLibrary(); }}>{tx('‹ Library')}</button><button class="btn" style="flex:1" onclick={() => editToolsSheet()}>{tx('Info')}</button>
    {#if practice}<button class="btn" style="flex:1" onclick={() => { closeSheet(); document.getElementById('editBtn')!.click(); }}>{tx('Edit')}</button>{/if}</div>
{/if}
