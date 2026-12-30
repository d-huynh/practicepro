<!-- The name of a section of the text and its short name on the section tabs (19d-tag-row.ts). names: offered for its place. -->
<script lang="ts">
  let { name, short, names, repeats = 0, save }: { name: string; short: string; names: string[]; repeats?: number; save: (name: string, short: string) => void } = $props();
  let nm = $state(name), sh = $state(short);
  const clean = (s: string) => s.replace(/[\[\]|=\n]/g, '').trim(), ok = $derived(!!clean(nm)), auto = $derived(clean(nm) ? secInfo(clean(nm)).short : '');
  const go = () => { if (ok) save(clean(nm), clean(sh)); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
</script>
<div class="field"><label for="secNm">{tx('Name')}</label><input type="text" id="secNm" autocomplete="off" maxlength="60" bind:value={nm} onkeydown={key}></div>
<div class="bpop-r" role="group" aria-label={tx('Names')}>{#each names as n (n)}<button type="button" class="bpop-b" onclick={() => { nm = n; }}>{n}</button>{/each}</div>
{#if repeats}<p class="muted small" style="margin:8px 0 0">{txn('{n} repeats of this section get the new name too.', repeats)}</p>{/if}
<div class="field" style="margin-top:12px"><label for="secSh">{tx('Short name on the section tabs')}</label><input type="text" id="secSh" autocomplete="off" maxlength="8" style="width:8em" placeholder={auto} bind:value={sh} onkeydown={key}></div>
<div class="row"><button class="btn" type="button" style="flex:1" onclick={closeSheet}>{tx('Cancel')}</button><button class="btn primary" type="button" style="flex:1" disabled={!ok} onclick={go}>{tx('Save')}</button></div>
