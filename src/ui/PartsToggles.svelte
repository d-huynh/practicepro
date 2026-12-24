<!-- The voice picker for the letters S A T B of a line, a time or words in the score: '' = All.
     Mixes: S+A, T+B and the others this song uses. -->
<script lang="ts">
  import VoicePicker from './VoicePicker.svelte';
  let { value, onChange, label }: { value: Parts; onChange: (p: Parts) => void; label?: string } = $props();
  const mixes = usedMixes();
</script>
<VoicePicker value={[...value]} {label} all={tx('All')} {mixes} onChange={v => onChange(v.length === 4 ? '' : v.join(''))} />
