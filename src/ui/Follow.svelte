<!-- How the score follows the music. compact: in a song (Viewing options, Info), where the finer settings are folded. -->
<script lang="ts">
  import BarFollow from './BarFollow.svelte';
  import Segment from './Segment.svelte';
  import More from './More.svelte';
  import Speed from './Speed.svelte';
  import FollowAgain from './FollowAgain.svelte';
  import LineView from './LineView.svelte';
  import NextSystem from './NextSystem.svelte';
  import Recommended from './Recommended.svelte';
  import Sideways from './Sideways.svelte';
  import StaffFollow from './StaffFollow.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
  const line = $derived(now(lineShown));
  const items = $derived<[string, string][]>([['off', tx('Off')], ['needed', compact ? tx('When needed') : tx('Only when needed')], ['center', compact ? tx('Centered') : tx('Center each point')]]);
</script>
<div class="field"><span class="lbl2">{compact ? tx('Follow the music') : tx('Score scrolling')}</span>
  <Segment pics="follow" label={tx('Score scrolling')} {items} value={now(() => ls.get('follow'))} onpick={v => { ls.set('follow', v); refresh(); }} />
  {#if !compact}<span class="muted small">{tx('Off: the page stays where you put it. Only when needed: the page moves when the current point is about to leave the screen. Center each point: every point is brought to the middle.')}</span>{/if}</div>
{#if !compact}<StaffFollow />{/if}
{#snippet fine()}
  <!-- Up and down, then sideways, next to each other (Dan 2026-12-24). -->
  <Speed k="scrollMsY" />
  <Speed />
  <FollowAgain />
  <div class="field sideways"><span class="lbl2">{tx('Zoomed-in score (trying out)')}</span><Sideways /></div>
{/snippet}
<!-- For scores: with one open, and in Settings. -->
{#if now(() => !piece || isPages() || compPages())}
  {#if compact}<StaffFollow compact />{:else}<Recommended /><LineView />{/if}
  <NextSystem {line} />
  {#if compact}<BarFollow /><More k="scroll" title={tx('More scrolling options')}>{@render fine()}</More>
  {:else}{@render fine()}<BarFollow />{/if}
{/if}
