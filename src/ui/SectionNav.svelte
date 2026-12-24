<!-- What the section navigation shows (09-section-nav.ts), for songs with sections. -->
<script lang="ts">
  import Group from './Group.svelte';
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  const opts = [
    ['tabs', tx('Section buttons'), tx('A row of buttons above the player: V1, C, V2 …')],
    ['map', tx('Section map'), tx('A strip on the right of the lyrics, sized by section')],
    ['align', tx('Line up buttons with the bar'), tx('Each section button starts above its mark; the row scrolls when they don\'t fit')],
    ['marks', tx('Marks on the position bar'), tx('Letting go of the slider near a mark lands on that section')],
    ['lines', tx('Lines from buttons to marks'), tx('For the playing section, and for all while you touch the bar')],
    ['skip', tx('⏮ ⏭ jump by section'), tx('Instead of line by line')],
    ['hold', tx('Hold a section to loop it'), tx('Hold a section button until it buzzes')]];
</script>
{#if now(() => navSecs.length)}
  <Group title={tx('Navigation (trying out)')}>
    {#each opts as [k, title, sub] (k)}<OptCheck id={'nav-' + k} {title} {sub} checked={now(() => navOn(k))} onchange={on => { ls.set('nav.' + k, on); navRender(); refresh(); }} />{/each}</Group>
{/if}
