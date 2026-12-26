<!-- Finer settings, folded, so that a sheet in a song stays short. It stays as it was left until the app is closed. -->
<script module lang="ts">
  const left = new Set<string>();
</script>
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { k, title, children }: { k: string; title: string; children: Snippet } = $props();
  // Read when the sheet closes: the toggle event comes too late for a quick ✕.
  const keep = (el: HTMLDetailsElement) => () => { if (el.open) left.add(k); else left.delete(k); };
</script>
<details class="more" data-more={k} open={left.has(k)} {@attach keep}><summary>{title}</summary><div>{@render children()}</div></details>
