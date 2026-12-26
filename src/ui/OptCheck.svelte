<!-- The same as a boxed row: drawing, title and explanation on the left, checkbox on the right. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';
  let { id, icon, title, sub, checked, onchange }: { id: string; icon?: IconName; title: string; sub?: string; checked: boolean; onchange: (on: boolean) => void } = $props();
</script>
<label class="opt" for={id}>{#if icon}<Icon k={icon} />{/if}<div><b>{title}</b>{#if sub}<span class="muted">{sub}</span>{/if}</div><input type="checkbox" {id} {checked} onchange={e => onchange(e.currentTarget.checked)}></label>
