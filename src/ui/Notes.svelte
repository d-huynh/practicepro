<!-- The notes for the singers: of the piece (own) and of the playlists it is in. See songNotes() in 28-info-sheet.ts. -->
<script lang="ts">
  import Section from './Section.svelte';
  import { now } from './state.svelte';
  let { own = false }: { own?: boolean } = $props();
  const list = $derived(now(() => songNotes().filter((n: any) => own || n.from)));
</script>
{#if list.length}
  <Section title={list.length > 1 ? tx('Notes') : tx('Note')}>
    {#each list as n}<div class="note pnote">{#if n.from}<span class="muted small pnote-from">{tx('In the playlist “{title}”', { title: n.from })}</span>{/if}<div class="pnote-t">{n.text}</div></div>{/each}
  </Section>
{/if}
