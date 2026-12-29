<!-- The title sheet (verses, how the page follows). full: Display options in the player bar, also for
     when the header is hidden (phone in landscape): it also has the views and the way out. -->
<script lang="ts">
  import DebugInfo from './DebugInfo.svelte';
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import Look from './Look.svelte';
  import Paper from './Paper.svelte';
  import Practicing from './Practicing.svelte';
  import SectionNav from './SectionNav.svelte';
  import ShowNotes from './ShowNotes.svelte';
  import PdfDisplay from './PdfDisplay.svelte';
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
  const all = $derived(full && now(advancedUI));
  const tap = $derived(!view && now(() => audio.src && !videoOnly()));
</script>
<!-- The track isn't here (Dan): it has its own button in the player bar. Order: verses, then the view (what is shown and
     its colours), following the music, the player and the sections. Of the settings, only what matters while singing (Dan 2026-12-26):
     the rest is in Settings, and finer ones are folded (More). With "Show advanced UI" on: every setting about viewing. -->
{#if vn > 1}<Group><Verses {vn} label={tx('Verses')} mine /></Group>{/if}
{#if full}
  <Group title={tx('View')}><Show /><PdfDisplay />{#if all}<Practicing />{:else}{#if window.PPTheme}<ThemeMode compact />{#if sheet}<Paper compact />{/if}{/if}{#if notes}<ShowNotes />{/if}{/if}</Group>
  {#if all && window.PPTheme}<Group title={tx('Look')}><Look all /></Group>{/if}
{/if}
{#if now(() => piece.score)}<Group title={tx('Scrolling')}><Follow compact {all} />{#if all}<DebugInfo />{/if}</Group>{/if}
{#if (full && !view) || tap}<Group title={tx('Player')}>{#if full && !view}<Skin />{/if}{#if tap}<Tap />{/if}</Group>{/if}
{#if practice}<SectionNav {all} />{/if}
{#if full}
  <div class="row"><button class="btn" style="flex:1" onclick={() => { closeSheet(); goLibrary(); }}>{tx('‹ Library')}</button><button class="btn" style="flex:1" onclick={() => editToolsSheet()}>{tx('Info')}</button>
    {#if practice}<button class="btn" style="flex:1" onclick={() => { closeSheet(); document.getElementById('editBtn')!.click(); }}>{tx('Edit')}</button>{/if}</div>
{/if}
