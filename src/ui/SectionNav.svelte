<!-- What the section navigation shows (09-section-nav.ts), for songs with sections. all: nothing folded. -->
<script lang="ts">
  import Group from './Group.svelte';
  import type { IconName } from './icons';
  import More from './More.svelte';
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  let { all }: { all?: boolean } = $props();
  const opts: [string, IconName, string, string][] = [
    ['tabs', 'tabs', tx('Section buttons'), tx('A row of buttons above the player: V1, C, V2 …')],
    ['map', 'map', tx('Section map'), tx('A strip on the right of the lyrics, sized by section')],
    ['align', 'align', tx('Line up buttons with the bar'), tx('Each section button starts above its mark; the row scrolls when they don\'t fit')],
    ['marks', 'marks', tx('Marks on the position bar'), tx('Letting go of the slider near a mark lands on that section')],
    ['lines', 'links', tx('Lines from buttons to marks'), tx('For the playing section, and for all while you touch the bar')],
    ['skip', 'skip', tx('⏮ ⏭ jump by section'), tx('Instead of line by line')],
    ['hold', 'loop', tx('Hold a section to loop it'), tx('Hold a section button until it buzzes')]];
</script>
{#snippet row([k, icon, title, sub]: [string, IconName, string, string])}<OptCheck id={'nav-' + k} {icon} {title} {sub} checked={now(() => navOn(k))} onchange={on => { ls.set('nav.' + k, on); navRender(); refresh(); }} />{/snippet}
{#if now(() => navSecs.length)}
  <Group title={tx('Navigation (trying out)')}>
    {#each all ? opts : opts.slice(0, 2) as o (o[0])}{@render row(o)}{/each}
    {#if !all}<More k="nav" title={tx('More navigation options')}>{#each opts.slice(2) as o (o[0])}{@render row(o)}{/each}</More>{/if}</Group>
{/if}
