<!-- One element for every place that asks for voices. What it can show and what a tap does: 11-voice-parts.ts. -->
<script lang="ts">
  let { value, onChange, ...rest }: VoicePick = $props();
  let picked = $derived(rest.mode === 'order' ? [...value] : sortParts(value));
  let more = $state(rest.mode !== 'many' && rest.mode !== 'order' && needsMore({ ...rest, value: sortParts(value), onChange }));
  const o = $derived<VoicePick>({ ...rest, more, value: picked, onChange });
  const set = (v: string[]) => { picked = v; onChange([...v]); };
  const choices = $derived(voiceChoices(o, set)), second = $derived(choices.filter(c => c.row2));
  const mix = $derived((rest.mixes || []).length > 0 && (rest.mode || 'one') === 'one');
</script>
{#snippet choice(c: VoiceChoice)}
  <button type="button" data-k={c.k} aria-pressed={c.on} aria-selected={c.on} title={c.name} aria-label={c.name && (c.no ? tx('{name}, choice {n}', { name: c.name, n: c.no }) : c.name)} onclick={c.pick}>{c.label}{#if c.no}<span class="vno" aria-hidden="true">{c.no}</span>{/if}</button>
{/snippet}
<div class="vpick">
  <div class="segctl wrap parts" role="group" aria-label={rest.label || tx('Voice parts')}>
    {#each choices.filter(c => !c.row2) as c (c.k)}{@render choice(c)}{/each}
    {#if mix}<button type="button" class="vmore" data-k="more" aria-pressed={more} aria-selected={more} title={tx('Pick several voices')} aria-label={tx('Pick several voices')} onclick={() => { more = !more; }}>+</button>{/if}
  </div>
  {#if second.length}<div class="segctl wrap parts" role="group" aria-label={mix ? tx('Combinations') : rest.label || tx('Voice parts')}>{#each second as c (c.k)}{@render choice(c)}{/each}</div>{/if}
  {#if mix && more}<span class="muted small">{tx('Tap S, A, T and B to add or take away voices.')}</span>{/if}
  {#each rest.div ? partBases(picked) : [] as b (b)}
    {const divisions = $derived(divChoices(o, b, set))}
    {#if divisions.length}
      <div class="vdiv"><span class="muted small">{tx(PART_NAMES[b])}</span>
        <div class="segctl wrap parts" role="group" aria-label={tx('Divisi') + ': ' + tx(PART_NAMES[b])}>{#each divisions as c (c.k)}{@render choice(c)}{/each}</div></div>
    {/if}
  {/each}
</div>
