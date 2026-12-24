<!-- A button that turns into a question with one answer. Without its text: the question right away. -->
<script lang="ts">
  let { text, title, sub, yes, danger = false, go }: { text?: string; title: string; sub: string; yes: string; danger?: boolean; go: () => unknown } = $props();
  let asked = $state(!text);
</script>
{#if asked}
  <div class="opt"><div><b>{title}</b><span class="muted">{sub}</span></div><button class={['btn', danger ? 'danger' : 'primary']} onclick={go}>{yes}</button></div>
{:else}<button class={['btn', { danger }]} onclick={() => { asked = true; }}>{text}</button>{/if}
