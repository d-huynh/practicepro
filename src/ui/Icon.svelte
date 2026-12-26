<!-- The drawing in front of the name of a setting (icons.ts). -->
<script lang="ts">
  import { ICONS, type IconName } from './icons';
  let { k }: { k: IconName } = $props();
</script>
<svg class="oi" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">{@html ICONS[k]}</svg>
