<!-- A part of the Info sheet. fold: the name of its fold in openTr (28-info-sheet.ts); without it, always open. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { now } from './state.svelte';
  import { toggleTr } from './fold';
  let { title, note, fold, outside, children }: { title: string; note?: string; fold?: string; outside?: boolean; children?: Snippet } = $props();
  const open = $derived(!fold || now(() => openTr.has(fold)));
</script>
<section class="info-sect">
  {#if fold}<button class="sect-tog" type="button" aria-expanded={open} onclick={() => toggleTr(fold)}><span class="caret" aria-hidden="true">{open ? '▾' : '▸'}</span><h3>{title}</h3><span class="muted small">{note}</span></button>
  {:else}<h3>{title}</h3>{/if}
  {#if open && !outside}{@render children?.()}{/if}
</section>
{#if open && outside}{@render children?.()}{/if}
