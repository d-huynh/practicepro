<!-- The picked bar: the section that starts there, its key, its meter, length and tempo, or its tapped times (what). Key, meter and tempo hold until a
     later bar has its own. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { what = 'time' }: { what?: string } = $props();
  const read = () => pickedBar()!;
  let last = read();
  const x = $derived(now(() => last = read() || last)), own = $derived(now(() => piece.score!.systems?.[x.n]?.[x.home]?.mt?.find(o => o.i === x.i)));
  let unit = $derived(x.q ? x.u : beatOf(x.m));
  // What the points say about the tempo here (part of the estimates).
  const got = $derived(now(() => {
    const live = barTimesOn() || piece.bars?.length ? liveBarTimes() : null, at = live && live.est[live.bars.findIndex(o => o.n === x.n && o.si === x.home && o.i === x.i)]?.find(o => !o.off);
    return at && live!.pts.filter(p => p.k >= 0).length > 1 ? Math.round(60000 / at.mq / unit) : 0;
  }));
  const set = (ch: Partial<BarMark>) => { setBarMark(ch); refresh(); };
  const beatLabel = (b: number) => b === 0.5 ? tx('Eighth note') : b === 1 ? tx('Quarter note') : b === 1.5 ? tx('Dotted quarter note') : tx('Half note');
  const other = $derived(x.m && !METERS.includes(x.m) ? x.m : '');
  let bpm = $state<HTMLInputElement>()!;
  // Section: a pick closes the sheet.
  const names = barSectionNames(last), start = $derived(now(() => barSectionTimes(viewsOf(piece).sv!, '').find(o => o.n === x.n && o.si === x.home && o.i === x.i)));
  const setSec = (s: string | undefined) => { if (s) s = barSectionName(s); setBarMark({ s: s || undefined }); closeSheet(); };
  // The bar's tapped times: one for each time it is sung.
  const taps = $derived(now(() => barTimesOf(x)));
  const edit = (o: BarTime, d: number | null) => { editBarTime(o, d); refresh(); };
  // Key: read off the score by its number of sharps or flats.
  // Major or minor is left open until it is picked (Dan 2026-12-28); a pick made for this bar stays when the signs change.
  const known = $derived(KEY_TABLE.find(p => p.some(k => k.en === x.key))), pair = $derived(known || KEY_TABLE.find(p => p[0].signs === signsOf(x.key)));
  const signKey = (n: number) => n ? Math.abs(n) + (n > 0 ? '#' : 'b') : '0';
  const setSigns = (n: number) => { const p = KEY_TABLE.find(p => p[0].signs === n)!; set({ k: known && own?.k === x.key ? p[known[1].en === x.key ? 1 : 0].en : signKey(n) }); };
  // This bar's own length, in the beats of its meter (0 = a whole bar).
  const meter = $derived(parseMeter(x.m) || { n: 4, d: 4, q: 4 }), beats = $derived(own?.len && own.len !== meter.q ? barBeats(x.m, own.len) : 0);
  const lens = $derived([[0, tx('Whole bar')], ...Array.from({ length: meter.n - 1 }, (_, i) => [i + 1, String(i + 1)])] as [number, string][]), otherLen = $derived(lens.some(([n]) => n === beats) ? '' : String(beats));
  const setLen = (n: number) => set({ len: n && n !== meter.n ? n * 4 / meter.d : undefined });
  function typeLen(el: HTMLInputElement) {
    const n = Math.round(+el.value.replace(',', '.') * 100) / 100;
    if (el.value.trim()) { if (n > 0 && n <= 64) setLen(n); else toast(tx('Write the number of beats, like 1.5.')); } else if (otherLen) setLen(0);
    el.value = otherLen;
  }
  function typeMeter(el: HTMLInputElement) {
    const m = parseMeter(el.value); if (!m) { if (el.value.trim()) toast(tx('Write the meter like 5/4.')); return; }
    set({ m: `${m.n}/${m.d}` }); el.value = other;
  }
  function saveTempo() {
    if (!bpm.value) { if (own?.q) set({ q: undefined }); }
    else {
      const q = Math.round(+bpm.value * 10) / 10;
      if (q >= 20 && q <= 400) set({ q, u: unit }); else toast(tx('The tempo must be between 20 and 400.'));
    }
    bpm.value = String(x.q || '');
  }
</script>
{#if what === 'section'}
<div class="field"><span class="lbl2">{tx('A section starts at this bar')}</span>
  <Segment class="wrap" label={tx('Section')} items={names.map((s: string): [string, string] => [s, labelDisp(s)])} value={x.sec} onpick={setSec} />
  <label class="small" for="barSec" style="display:flex;gap:8px;align-items:center">{tx('Another name')}<input type="text" id="barSec" maxlength="40" placeholder={tx('e.g. C2 or Solo')} value={x.sec && !names.includes(x.sec) ? labelDisp(x.sec) : ''} autocomplete="off" style="flex:1;min-width:0" onchange={e => { if (e.currentTarget.value.trim()) setSec(e.currentTarget.value); }}></label></div>
<span class="muted small">{tx('It gets a button above the player. A letter, such as B, is a rehearsal letter.')}{#if start?.est}{' ' + tx('No timed point stands in this bar, so the button starts at its estimated time, about {t}.', { t: fmt(start.t!, true) })}{:else if start && start.t == null}{' ' + tx('No timed point stands in this bar yet, so the button plays from the point before it.')}{/if}</span>
{#if x.sec}<button type="button" class="btn" onclick={() => setSec(undefined)}>{tx('Remove from this bar')}</button>{/if}
{:else if what === 'start'}
{#each taps as o (o)}<div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="min-width:4.5em;font-variant-numeric:tabular-nums">{fmt(o.t, true)}</b>
  <button type="button" class="btn" aria-label={tx('Earlier by a tenth of a second')} onclick={() => edit(o, -100)}>−0.1s</button><button type="button" class="btn" aria-label={tx('Later by a tenth of a second')} onclick={() => edit(o, 100)}>+0.1s</button>
  <button type="button" class="btn" onclick={() => edit(o, null)}>{tx('Remove')}</button></div>{/each}
<div class="row"><button type="button" class="btn primary" onclick={() => { recordBarAt(x); refresh(); }}>{tx('Now ({time})', { time: fmt(now(nowMs), true) })}</button></div>
<span class="muted small">{tx('The times of the other bars are estimated from the bars that have one. To time bars along with the music, tap ●, then play and press Next as each bar starts.')}</span>
{#if now(() => piece.bars?.length)}<button type="button" class="btn danger" onclick={() => { clearBarTimes(); closeSheet(); }}>{tx('Remove the times of all bars')}</button>{/if}
{:else if what === 'key'}
<div class="field"><span class="lbl2">{tx('Sharps or flats')}</span>
  <!-- Flats right under the sharps, the key without either beside them. -->
  <div class="segctl keys" role="radiogroup" aria-label={tx('Sharps or flats')}>{#each [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7] as n (n)}<button type="button" role="radio" aria-checked={pair?.[0].signs === n} aria-selected={pair?.[0].signs === n} aria-label={n ? undefined : tx('No sharps or flats')} title={n ? undefined : tx('No sharps or flats')} onclick={() => setSigns(n)}>{signsLabel(n)}</button>{/each}</div></div>
{#if pair}<div class="field"><span class="lbl2">{tx('Major or minor')}</span>
  <Segment class="wrap" label={tx('Major or minor')} items={[[signKey(pair[0].signs), tx('Not sure')], ...pair.map((k): [string, string] => [k.en, keyLabel(k.en)])]} value={x.key} onpick={k => set({ k })} /></div>{/if}
<span class="muted small">{tx('The key holds from this bar on, until a later bar has its own.')}</span>
{#if own?.k}<button type="button" class="btn" onclick={() => { setBarMark({ k: undefined }); closeSheet(); }}>{tx('Remove from this bar')}</button>{/if}
{:else}
<div class="field"><span class="lbl2">{tx('Meter')}</span>
  <Segment class="wrap" label={tx('Meter')} items={METERS.map((m: string): [string, string] => [m, m])} value={x.m || ''} onpick={m => set({ m })} />
  <label class="small" for="barMeter" style="display:flex;gap:8px;align-items:center">{tx('Another meter')}<input type="text" id="barMeter" placeholder="5/4" value={other} autocomplete="off" style="width:5em" onchange={e => typeMeter(e.currentTarget)}></label></div>
<div class="field"><span class="lbl2">{tx('Length of this bar, in beats')}</span>
  <Segment class="wrap" label={tx('Length of this bar, in beats')} items={lens} value={beats} onpick={setLen} />
  <label class="small" for="barLen" style="display:flex;gap:8px;align-items:center">{tx('Another length')}<input type="text" id="barLen" inputmode="decimal" placeholder="1.5" value={otherLen} autocomplete="off" style="width:5em" onchange={e => typeLen(e.currentTarget)}></label>
  <span class="muted small">{tx('For a pickup or another short bar. Only this bar changes; the meter stays.')}</span></div>
<div class="field"><label class="lbl2" for="barTempo">{tx('Tempo')}</label>
  <div class="segctl notes" role="radiogroup" aria-label={tx('Note the tempo counts')}>{#each BEATS as b (b)}<button type="button" role="radio" aria-checked={b === unit} aria-selected={b === unit} aria-label={beatLabel(b)} onclick={() => { unit = b; if (bpm.value) saveTempo(); }}>{beatName(b)}</button>{/each}</div>
  <div class="small" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">=<input type="number" id="barTempo" min="20" max="400" step="any" inputmode="decimal" value={x.q || ''} style="width:6em" bind:this={bpm} onchange={saveTempo}>{tx('per minute')}{#if got >= 20 && got <= 400}<button type="button" class="btn" onclick={() => set({ q: got, u: unit })}>{tx('From the times: {n}', { n: got })}</button>{/if}</div></div>
<span class="muted small">{tx('Meter and tempo hold from this bar on, until a later bar has its own.')}</span>
{#if own?.m || own?.q || own?.len}<button type="button" class="btn" onclick={() => { setBarMark({ m: undefined, q: undefined, len: undefined }); closeSheet(); }}>{tx('Remove from this bar')}</button>{/if}
{/if}
