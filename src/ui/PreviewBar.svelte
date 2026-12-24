<!-- Plays one audio file on its own (the preview player in 28-info-sheet.ts). trim: the bar shows the kept part with two
     handles to drag, and buttons that set them at the play position. Times are kept to the millisecond. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { live } from './state.svelte';
  type End = 'from' | 'to';
  let { id, ms, trim, children }: { id: string; ms: number; trim?: { from: number; to?: number; set: (k: End, ms: number | undefined) => void }; children?: Snippet } = $props();
  let bar: HTMLElement, drag = $state<{ key: End; ms: number } | null>(null);
  const mine = $derived(live(() => pv.id === id && !!pv.el)), playing = $derived(live(() => pv.id === id && !!pv.el && !pv.el.paused));
  const dur = $derived(ms || live(() => (pv.id === id && pv.el?.duration * 1000) || 0)), at = $derived(live(pvMs));
  const from = $derived(drag?.key === 'from' ? drag.ms : trim?.from ?? 0), to = $derived(drag?.key === 'to' ? drag.ms : trim?.to ?? dur);
  const pc = (t: number) => dur ? Math.min(100, Math.max(0, t / dur * 100)) + '%' : '0%';
  function down(e: PointerEvent) {
    e.preventDefault();
    const r = bar.getBoundingClientRect(), px = (t: number) => r.left + t / dur * r.width;
    const msAt = (ev: PointerEvent) => dur ? Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * dur) : 0;
    if (trim && dur) {
      const ds = Math.abs(e.clientX - px(from)), de = Math.abs(e.clientX - px(to));
      if (Math.min(ds, de) < 18) drag = { key: de < ds || (de === ds && e.clientX > px(to)) ? 'to' : 'from', ms: msAt(e) };
    }
    bar.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { if (drag) drag.ms = drag.key === 'from' ? Math.min(msAt(ev), to - 100) : Math.max(msAt(ev), from + 100); else pvSeek(id, msAt(ev)); };
    bar.onpointermove = move;
    bar.onpointerup = bar.onpointercancel = () => {
      bar.onpointermove = bar.onpointerup = bar.onpointercancel = null; if (!drag) return;
      const { key, ms: t } = drag; drag = null;
      if (pv.id === id && pv.el) pv.el.currentTime = t / 1000;
      trim!.set(key, key === 'to' && t >= dur - 5 ? undefined : t);
    };
    move(e);
  }
  function setAt(key: End) { if (pv.id !== id || !pv.el) return toast(tx('Play the audio, then tap here at the right moment.')); trim!.set(key, Math.round(pvMs())); }
  function nudge(d: number) { if (pv.id !== id || !pv.el) return pvSeek(id, Math.max(0, from + d)); pv.el.currentTime = Math.max(0, pvMs() + d) / 1000; pvPaint(); }
</script>
{#snippet row()}
  <div class="pv-row"><button class="btn icon pv-play" type="button" aria-label={playing ? tx('Pause') : tx('Play')} onclick={() => pvToggle(id, trim?.from ?? 0, trim?.to)}>{@html playing ? ICON_PAUSE : ICON_PLAY}</button>
    <!-- svelte-ignore a11y_role_has_required_aria_props, a11y_interactive_supports_focus -->
    <div class={['pv-bar', { on: mine }]} role="slider" aria-label={tx('Position')} bind:this={bar} onpointerdown={down}><div class="pv-line"></div>
      <div class="pv-in" style:left={trim ? pc(from) : '0'} style:right={trim ? `calc(100% - ${pc(to)})` : '0'}></div><div class="pv-head" hidden={!mine} style:left={mine ? pc(at) : undefined}></div>
      {#if trim}<div class="pv-h s" title={tx('Start')} style:left={pc(from)}></div><div class="pv-h e" title={tx('End')} style:left={pc(to)}></div>{/if}</div>
    <span class="pv-time small">{drag ? fmtCs(drag.ms) : mine ? fmtCs(at) : dur ? fmt(dur) : ''}</span></div>
{/snippet}
{#if trim}
  <div class="pv-box">{@render row()}
    <div class="pv-tools">
      <button class="btn" type="button" title={tx('Set the start at the play position')} onclick={() => setAt('from')}>{tx('⇤ Start here')}</button>
      <button class="btn" type="button" title={tx('Back 0.1 s')} onclick={() => nudge(-100)}>−0.1</button><button class="btn" type="button" title={tx('Forward 0.1 s')} onclick={() => nudge(100)}>+0.1</button>
      <button class="btn" type="button" title={tx('Set the end at the play position')} onclick={() => setAt('to')}>{tx('End here ⇥')}</button>
      <button class="btn" type="button" title={tx('Play the last 3 seconds before the end')} onclick={() => pvPlay(id, Math.max(from, to - 3000), to)}>{tx('▶ Hear end')}</button>
      {@render children?.()}</div></div>
{:else}{@render row()}{/if}
