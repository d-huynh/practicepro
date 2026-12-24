<!-- A button for removing something: the first tap asks, a second one within 3 seconds does it. -->
<script lang="ts">
  let { label, go, text = '✕', ask = tx('Remove?') }: { label?: string; go: () => unknown; text?: string; ask?: string } = $props();
  let armed = $state(false), timer: ReturnType<typeof setTimeout>;
  const tap = () => { if (armed) return go(); armed = true; clearTimeout(timer); timer = setTimeout(() => { armed = false; }, 3000); };
</script>
<button class={['btn danger', { icon: text === '✕' && !armed, armed }]} type="button" aria-label={label} onclick={tap}>{armed ? ask : text}</button>
