<!-- Tap on a staff label: its kind (treble, bass, piano) and the voices that sing from it. -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import VoicePicker from './VoicePicker.svelte';
  import { now, refresh } from './state.svelte';
  let { n, si, k }: { n: number; si: number; k: number } = $props();
  const staff = () => piece.score!.systems?.[n]?.[si]?.staves?.[k];
  // Detection only guesses kinds and voices: fix one system, then give every system with as many staves the same.
  const cnt = $derived(piece.score!.systems![n][si].staves.length), others = $derived(Object.values(piece.score!.systems!).flat().filter(sy => sy.staves.length === cnt).length - 1);
  function change(fn: (x: any) => void) { editStaff(n, si, (st: Staff[]) => fn(st[k])); if (staff()) refresh(); else closeSheet(); }
  const setKind = (c: string) => change(x => {
    const was = staffKind(x); x.c = c; clefSaid(x);
    if (c === 'pf' && was !== 'pf') x.h = r3(Math.min(0.3, x.h * 2.6));   // a grand staff is two staves high
    if (was === 'pf' && c !== 'pf') x.h = r3(Math.max(0.01, x.h / 2.6));
  });
  function add(at: number) { closeSheet(); editStaff(n, si, (st: Staff[]) => { insertStaff(st, at); stSel = { n, si, k: at }; }); }
  function remove() { closeSheet(); stSel = null; delStaff(n, si, k); }
</script>
<div class="field"><span class="lbl2">{tx('Kind of staff')}</span><Segment label={tx('Kind of staff')} items={STAFF_KINDS.map((c: string): [string, string] => [c, kindName(c)])} value={now(() => staffKind(staff()!))} onpick={setKind} /></div>
<!-- Dan 2026-12-23: the same picker as everywhere; no voices = accompaniment. -->
<div class="field"><span class="lbl2">{tx('Voices')}</span><VoicePicker value={now(() => staffCodes(staff()!))} div all={tx('None')} mixes={['SA', 'TB', 'SATB']} label={tx('Voices')} onChange={v => change(x => { setStaffCodes(x, v); delete x.px; clefSaid(x); })} /><span class="muted small">{tx('Who sings from this staff. None = accompaniment. Follow mode uses it to find your line.')}</span></div>
{#if others > 0}<div class="row"><button class="btn" type="button" onclick={() => copyVoices(n, si)}>{txn('Same voices on {n} other systems like this one', others)}</button></div>{/if}
<div class="row"><button class="btn" type="button" onclick={() => { closeSheet(); addLyricLine(n, si, k); }}>{tx('Add a line of text under this staff')}</button></div>
<div class="row"><button class="btn" type="button" onclick={() => add(k)}>{tx('Add staff above')}</button><button class="btn" type="button" onclick={() => add(k + 1)}>{tx('Add staff below')}</button><button class="btn" type="button" onclick={e => askArrange(e.currentTarget, 'split', n, si, k)}>{tx('Split in two')}</button>{#if pianoMate(piece.score!.systems![n][si].staves, k) >= 0}<button class="btn" type="button" onclick={e => askArrange(e.currentTarget, 'merge', n, si, k)}>{tx('Piano staff')}</button>{/if}{#if groupChoices(n, si, true).length}<button class="btn" type="button" title={tx('Put staves found separately together as one system')} onclick={e => groupMenu(e.currentTarget, n, si, true)}>{tx('Group')}</button>{/if}<button class="btn danger" type="button" onclick={remove}>{tx('Remove staff')}</button></div>
<div class="row"><span style="flex:1"></span><button class="btn primary" type="button" onclick={closeSheet}>{tx('Done')}</button></div>
