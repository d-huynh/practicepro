<!-- The frame around advanced settings (Dan 2026-12-30), so that they stand out from the others where "Show advanced UI" puts
     them. The folded Advanced part of Settings has the same look (details.adv in app.css). -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();
</script>
<div class="advset">{@render children()}</div>
