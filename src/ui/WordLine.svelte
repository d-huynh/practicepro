<!-- Tap on a line of text in the score: who sings it (per section, when the parts change along it), which verse it holds, its
     width, whose words they are (the whole system, or one staff), add another, or remove it. -->
<script lang="ts">
  import VoicePicker from './VoicePicker.svelte';
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  let { n, si, k, j, start = 0 }: { n: number; si: number; k: LineOwner; j: number; start?: number } = $props();
  let at = $state(start);
  const get = (): any => lyLine(n, si, k, j)[1];
  const read = () => {
    const sy = piece.score!.systems![n][si], line = get(), c = cropOf(piece.score, n), secs = lySecs(sy, k, line, c), [p0, p1] = lySpan(line, c);
    return { sy, line, c, secs, auto: autoPN(sy, k, line), whole: p0 <= c.l + 0.006 && p1 >= c.r - 0.006, fits: line.w?.length && (line.x0 != null || line.x1 != null || line.be),
      vs: [...(line.v || [])] as number[], own: !!line.own, nV: Math.max(4, verses()?.vi?.count || 0, ...(line.v || [])) };
  };
  // The line can go away under the sheet (Undo): then the last state stays until the sheet closes.
  let last: ReturnType<typeof read>;
  const m = $derived(now(() => get() ? last = read() : last)), sec = $derived(Math.min(at, m.secs.length - 1)), S = $derived(m.secs[sec]);
  const change = (fn: (l: any) => void) => { editStaff(n, si, () => { const l = get(); if (l) fn(l); }); refresh(); };
  const setVerse = (v: number) => change(l => { const x = new Set<number>(l.v || []); if (x.has(v)) x.delete(v); else x.add(v); if (x.size) l.v = [...x].sort((a, b) => a - b); else delete l.v; });
  const width = (fn: (l: WordLine) => void) => { if (lySug?.l === m.line) lySug = null; change(fn); };
  function split() { at = lySplit(n, si, k, j) || sec; refresh(); }
  function join() { lyUnsplit(n, si, k, j, S.i); at = sec - 1; refresh(); }
  function move(to: LineOwner) {
    if (to === k) return;
    closeSheet(); editStaff(n, si, (st: any, sy: any) => {
      const own = k === '' ? sy : st[k], l = own?.ly?.[j]; if (!l) return;
      own.ly.splice(j, 1); if (!own.ly.length) delete own.ly;
      const dst = to === '' ? sy : st[to]; dst.ly = [...(dst.ly || []), l].sort((a, b) => a.y - b.y);
      l.own = 1;   // picked by hand: moving staves doesn't move it again
      stSel = { n, si, k: to, j: dst.ly.indexOf(l) };
    });
  }
  function byPlace() { closeSheet(); editStaff(n, si, (_: Staff[], sy: StaffSystem) => { const l = get(); if (!l) return; delete l.own; stSel = { n, si, k, j }; lyResort(sy); }); }
  function remove() { closeSheet(); editStaff(n, si, (st: any, sy: any) => { const own = k === '' ? sy : st[k]; if (!own?.ly) return; own.ly.splice(j, 1); if (!own.ly.length) delete own.ly; }); }
</script>
<div class="field"><span class="lbl2">{tx('Sung by')}</span>
  <!-- Sections of the line (only when it is split): pick one to set its parts. -->
  {#if m.secs.length > 1}<Segment class="wrap" label={tx('Parts of the line')} items={m.secs.map((x: any, i: number): [number, string] => [i, (x.i ? tx('After split {n}', { n: x.i }) : tx('Start')) + ' · ' + secPN(x)])} value={sec} onpick={i => { at = i; }} />{/if}
  {#if sec === 0}<button type="button" class={['btn', { primary: S.auto }]} aria-pressed={!!S.auto} onclick={() => { setLyParts(n, si, k, j, 0, null); refresh(); }}>{k === '' ? tx('Automatic: {parts}', { parts: m.auto }) : tx('Like its staff: {parts}', { parts: m.auto })}</button>{/if}
  {#key sec}<VoicePicker value={lineCodes(S).join('') === 'SATB' ? [] : lineCodes(S)} div all={tx('All')} mixes={usedMixes()} label={tx('Sung by')} onChange={v => { setLyParts(n, si, k, j, sec, v.length ? v : 'SATB'); refresh(); }} />{/key}
  <span class="muted small">{m.secs.length > 1 ? tx('Each part of the line can have its own voices. Drag the handles on the line to where the parts change.') : tx('Pick the voices that sing these words. When the voices change along the line, use Split.')}</span>
  <div class="row"><button class="btn" type="button" onclick={split}>{tx('Split')}</button>{#if sec > 0}<button class="btn" type="button" onclick={join}>{tx('Remove split')}</button>{/if}</div></div>
<div class="field"><span class="lbl2">{tx('Verse')}</span>
  <!-- Verses this line holds: by order (top line = verse 1), or picked numbers. -->
  <div class="segctl wrap" role="group" aria-label={tx('Verse')}><button type="button" aria-pressed={!m.vs.length} aria-selected={!m.vs.length} onclick={() => change(l => { delete l.v; })}>{tx('By order')}</button>{#each { length: m.nV }, i (i)}<button type="button" aria-pressed={m.vs.includes(i + 1)} aria-selected={m.vs.includes(i + 1)} onclick={() => setVerse(i + 1)}>{i + 1}</button>{/each}</div>
  <span class="muted small">{tx('By order: the top line is verse 1, the next verse 2. Pick numbers when a line holds other verses (or several).')}</span></div>
<div class="field"><span class="lbl2">{tx('Width')}</span>
  <div class="row">
    {#if !m.whole}<button class="btn" type="button" onclick={() => width(l => { if (l.w?.length) { l.x0 = m.c.l; l.x1 = m.c.r; } else { delete l.x0; delete l.x1; } })}>{tx('Whole width')}</button>{/if}
    {#if m.fits}<button class="btn" type="button" onclick={() => width(l => { delete l.x0; delete l.x1; l.be = 0; })}>{tx('Fit to the words')}</button>{/if}</div>
  <span class="muted small">{tx('Drag the handles at the ends of the line to limit it to part of the width, e.g. words that only some voices sing later in the system.')}</span></div>
<div class="field"><span class="lbl2">{tx('Words for')}</span>
  <Segment class="wrap" label={tx('Words for')} items={[['' as LineOwner, tx('Whole system')], ...m.sy.staves.map((s: Staff, i: number): [LineOwner, string] => [i, tx('Staff {n}', { n: i + 1 }) + ' · ' + (s.p ? staffVoices(s) : kindName(staffKind(s)))])]} value={k} onpick={move} />
  <span class="muted small">{m.own ? tx('Picked by hand: stays with it when staves move.') : tx('By position: inside a staff = that staff, outside all staves = the whole system. Moving staves sorts it again.')}</span>
  {#if m.own}<button class="btn" type="button" onclick={byPlace}>{tx('Sort by position again')}</button>{/if}
  <span class="muted small">{tx('Whole system: words all staves of the system sing (lyrics between or under the staves). A staff: words only that staff sings. Lines count from the top, one per verse.')}</span></div>
<div class="row"><button class="btn" type="button" onclick={() => { closeSheet(); addLineBelow(n, si, k, j); }}>{tx('Add a line below')}</button><button class="btn danger" type="button" onclick={remove}>{tx('Remove line')}</button></div>
<div class="row"><span style="flex:1"></span><button class="btn primary" type="button" onclick={closeSheet}>{tx('Done')}</button></div>
