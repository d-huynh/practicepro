<!-- How the score follows the music. compact: in the playback and Info sheets. children: more settings, after the first. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import BarFollow from './BarFollow.svelte';
  import Segment from './Segment.svelte';
  import Speed from './Speed.svelte';
  import FollowAgain from './FollowAgain.svelte';
  import LineView from './LineView.svelte';
  import NextSystem from './NextSystem.svelte';
  import Sideways from './Sideways.svelte';
  import { now, refresh } from './state.svelte';
  let { compact, children }: { compact?: boolean; children?: Snippet } = $props();
  // Continuous view is on, and the open score (if any) can show in it.
  const line = $derived(now(() => ls.get('lineView') && (!piece || hasSystems(isPages() ? piece.score : piece.alt?.score))));
  const items = $derived<[string, string][]>([['off', tx('Off')], ['needed', compact ? tx('When needed') : tx('Only when needed')], ['center', compact ? tx('Centered') : tx('Center each point')]]);
</script>
<div class="field"><span class="lbl2">{compact ? tx('Follow the music') : tx('Score scrolling')}</span>
  <Segment class="wrap" label={tx('Score scrolling')} {items} value={now(() => ls.get('follow'))} onpick={v => { ls.set('follow', v); refresh(); }} />
  {#if !compact}<span class="muted small">{tx('Off: the page stays where you put it. Only when needed: the page moves when the current point is about to leave the screen. Center each point: every point is brought to the middle.')}</span>{/if}</div>
{@render children?.()}
<!-- For scores: with one open, and in Settings. -->
{#if now(() => !piece || isPages() || compPages())}
  <!-- Up and down (scroll or fade), then sideways, next to each other (Dan 2026-12-24). -->
  {#if !compact}<LineView />{/if}
  {#key line}<NextSystem {line} />{/key}
  <Speed k="scrollMsY" />
  <Speed />
  <FollowAgain />
  <div class="field sideways"><span class="lbl2">{tx('Zoomed-in score (trying out)')}</span><Sideways /></div>
  <BarFollow />
{/if}
