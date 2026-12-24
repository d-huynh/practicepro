<!-- A group of settings: a small heading and its settings, set apart from the group above by a line. Without a title: only
     the spacing. A setting in it is a .field or an .opt row (OptCheck), which has no frame here. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, children }: { title?: string; children: Snippet } = $props();
</script>
<section class="set-group">{#if title}<h3>{title}</h3>{/if}{@render children()}</section>
