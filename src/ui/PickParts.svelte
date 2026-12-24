<!-- Asks for the voices of a line or a time. '' = All. change: at every tap; done: with the button. -->
<script lang="ts">
  import PartsToggles from './PartsToggles.svelte';
  let { value, note, button = tx('Done'), change, done }: { value: Parts; note: string; button?: string; change?: (p: Parts) => void; done: (p: Parts) => void } = $props();
  let cur = value;
</script>
<PartsToggles {value} onChange={v => { cur = v; change?.(v); }} />
<p class="muted small" style="margin:0">{note}</p>
<button class="btn primary" onclick={() => done(cur)}>{button}</button>
