<!-- A slider with its value beside it. -->
<script lang="ts">
  let { id, min, max, step, value, text, width = '4.5em', oninput }: { id: string; min: number; max: number; step: number; value: number; text: string; width?: string; oninput: (v: number) => void } = $props();
</script>
<div class="range-row"><input type="range" {id} {min} {max} {step} {value} aria-valuetext={text} oninput={e => oninput(+e.currentTarget.value)}><span class="small" style:min-width={width} style:text-align="right">{text}</span></div>
