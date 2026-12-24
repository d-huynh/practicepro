<!-- Clears the times of the part being edited: this line, its section, this line and the lines below (text order), or all. -->
<script lang="ts">
  let { section, clear }: { section?: string; clear: (scope: ClearScope) => void } = $props();
  const list = $derived<[ClearScope, string][]>([['line', tx('This line')], ...(section ? [['section', tx('Section: {name}', { name: section })] as [ClearScope, string]] : []), ['from', tx('From here down')], ['all', tx('All lines')]]);
</script>
{#each list as [scope, label] (scope)}<button class={['btn', { danger: scope === 'all' }]} onclick={() => { closeSheet(); clear(scope); }}>{label}</button>{/each}
<p class="muted small" style="margin:0">{tx('Undo brings cleared times back.')}</p>
