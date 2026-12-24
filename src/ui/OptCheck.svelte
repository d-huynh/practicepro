<!-- The same as a boxed row: title and explanation on the left, checkbox on the right. -->
<script lang="ts">
  let { id, title, sub, checked, onchange }: { id: string; title: string; sub?: string; checked: boolean; onchange: (on: boolean) => void } = $props();
</script>
<label class="opt" for={id}><div><b>{title}</b>{#if sub}<span class="muted">{sub}</span>{/if}</div><input type="checkbox" {id} {checked} onchange={e => onchange(e.currentTarget.checked)}></label>
