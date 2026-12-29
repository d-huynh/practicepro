<!-- Settings. What is in it and in which order: Sections.svelte. -->
<script lang="ts">
  import Sections from './Sections.svelte';
</script>
<Sections />
<div class="field"><button class="btn" type="button" id="resetBtn" onclick={() => resetSheet()}>{tx('Reset to defaults…')}</button></div>
