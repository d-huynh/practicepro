<!-- A setting that is on or off: heading, checkbox with its text, explanation. -->
<script lang="ts">
  let { id, title, text, hint, checked, onchange }: { id: string; title: string; text: string; hint: string; checked: boolean; onchange: (on: boolean) => void } = $props();
</script>
<div class="field"><span class="lbl2">{title}</span>
  <label for={id} class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" {id} {checked} onchange={e => onchange(e.currentTarget.checked)}>{text}</label>
  <span class="muted small">{hint}</span></div>
