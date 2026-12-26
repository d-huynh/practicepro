<!-- Info › Timings (Dan 2026-12-16): each timing with the tracks that use it. A track can move to another timing or get a
     new one. Tracks of about the same length on separate timings get a "Use one timing" suggestion. -->
<script lang="ts">
  import Section from './Section.svelte';
  import { now } from './state.svelte';
  const groups = $derived(now(timingGroups)), hints = $derived(timingSuggestions(groups));
  const name = (g: any) => tx('Timing {k}', { k: g.k });
  const label = (t: Track) => now(() => trackLabel(t));
  const labels = (l: Track[]) => l.map(t => trackLabel(t) + (trackLen(t) ? ' (' + fmt(trackLen(t)!) + ')' : '')).join(', ');
  // The track whose move would drop times, until someone answers.
  let warn = $state.raw<{ t: Track; v: string; el: HTMLSelectElement } | null>(null);
  const useOne = (s: any) => regroup(() => { for (const t of s.from.tracks) moveToTiming(t, s.into.o); }, tx('{a} now use {timing}.', { a: s.from.tracks.map(trackLabel).join(', '), timing: name(s.into) }));
  function options(g: any): [string, string][] {
    const out: [string, string][] = [['', name(g)], ...groups.filter(x => x !== g).map((x): [string, string] => ['g' + x.k, tx('Use {timing}', { timing: name(x) })])];
    if (g.tracks.length > 1) { if (g.n) out.push(['copy', tx('New timing, copied from this one')]); out.push(['new', g.n ? tx('New timing, empty') : tx('New timing')]); }
    return out;
  }
  function go(t: Track, g: any, v: string, el: HTMLSelectElement) {
    warn = null; el.value = '';
    if (v === 'copy' || v === 'new') return regroup(() => { const c = v === 'copy' ? cloneJ(setsOf(g.o)) : {}; releaseOwner(t); delete t.timingOf; t.times = c; }, tx('{trackLabel} has its own timing now.', { trackLabel: trackLabel(t) }) + (v === 'copy' ? ' ' + tx('Retime it in Edit; the others stay as they are.') : ''));
    const x = groups.find(y => 'g' + y.k === v); if (x) regroup(() => moveToTiming(t, x.o), tx('{trackLabel} now uses {timing}.', { trackLabel: trackLabel(t), timing: name(x) }));
  }
  function pick(t: Track, g: any, el: HTMLSelectElement) {
    const v = el.value; if (!v) return;
    // Its timing would be lost: ask first.
    if (g.tracks.length === 1 && g.n && v[0] === 'g') warn = { t, v, el }; else go(t, g, v, el);
  }
</script>
<Section title={tx('Timings')}>
  {#each hints as s}
    <div class="tm-sugg"><span class="small">{tx('{a} and {b} are about the same length. Use one timing for them?', { a: labels(s.from.tracks), b: labels(s.into.tracks) })}</span><button class="btn primary" type="button" onclick={() => useOne(s)}>{tx('Use one timing')}</button></div>
  {/each}
  {#each groups as g (g.k)}
    <div class={['tr-card tm-card', { cur: g.tracks.some((t: Track) => t.id === activeTrack) }]}>
      <div class="tm-head"><b>{name(g)}</b><span class={['small tr-tm', { none: !g.n }]}>{' · ' + (g.n ? txn('{n} times', g.n) : tx('no timing yet')) + (g.len ? ' · ' + fmt(g.len) : '')}</span></div>
      <div class="tm-body">
        {#each g.tracks as t (t.id)}
          {const len = $derived(now(() => trackLen(t)))}{const off = $derived(len && g.len ? len - g.len : 0)}{const opts = $derived(options(g))}
          <div class="fl-row"><span class="fl-name"><span>{label(t)}</span><span class="muted small">{(len ? ' · ' + fmt(len) : '') + (Math.abs(off) > 1500 ? ' · ' + (off > 0 ? '+' : '−') + fmt(Math.abs(off)) : '')}</span></span>
            {#if opts.length > 1}<select class="tm-sel" aria-label={tx('Timing of {trackLabel}', { trackLabel: label(t) })} onchange={e => pick(t, g, e.currentTarget)}>{#each opts as [v, l] (v)}<option value={v}>{l}</option>{/each}</select>{/if}</div>
          {#if warn?.t === t}
            {const w = $derived(warn!)}
            <div class="tm-warn"><span class="small">{txn('{trackLabel} is the only track on this timing. Its {n} times are dropped.', g.n, { trackLabel: label(t) })}</span><button class="btn" type="button" onclick={() => { w.el.value = ''; warn = null; }}>{tx('Cancel')}</button><button class="btn danger" type="button" onclick={() => go(t, g, w.v, w.el)}>{tx('Move')}</button></div>
          {/if}
        {/each}</div></div>
  {/each}
  <button class="btn" type="button" onclick={() => pickFile('.json,application/json,.zip,application/zip', importTimesSheet)}>{tx('Import timings…')}</button>
  <span class="muted small">{tx('Tracks on one timing follow the same times; editing it changes it for all of them. New audio within 1.5 s of a track’s length joins that track’s timing.')}</span>
</Section>
