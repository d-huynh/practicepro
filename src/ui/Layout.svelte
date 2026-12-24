<!-- The first time a piece with a score and text opens: how to see it. -->
<script lang="ts">
  let keep = $state(false);
  const pick = (k: string) => { if (keep) ls.set('layoutDefault', k); closeSheet(); applyLayout(k); };
</script>
<div class="laygrid">{#each LAYOUTS as [k, label, svg] (k)}<button type="button" class="laybtn" onclick={() => pick(k)}><svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">{@html svg}</svg><span>{label}</span></button>{/each}</div>
<label for="layKeep" class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="layKeep" bind:checked={keep}>{tx('Use this for every piece')}</label>
<p class="muted small" style="margin:0">{tx('This piece has a score and lyrics. You can change the view any time with the buttons at the top, or in the Playback sheet.')}</p>
