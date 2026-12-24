<!-- The frame of every sheet: title, ✕ and what is in it. Opened by showSheet() and openSheet() (13-library.ts). -->
<script lang="ts">
  import type { Component } from 'svelte';
  import { now } from './state.svelte';
  let { title, view: View, props }: { title: string | (() => string); view?: Component<any>; props?: Record<string, any> } = $props();
</script>
<div class="sheet-head"><h2>{now(() => typeof title === 'function' ? title() : title)}</h2><button class="btn icon" aria-label={tx('Close')} onclick={closeSheet}>✕</button></div>
{#if View}<View {...props} />{/if}
