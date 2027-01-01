<!-- Lines up track t with another one (28c-line-up.ts): both waveforms on one time axis, the other track above. Dragging t's
     waveform moves it, dragging the other one scrolls. Nothing is saved before "Save". -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  let { t }: { t: Track } = $props();
  const STEP = 110, LANE = 84, TICKS = 18, H = LANE * 2 + TICKS;   // samples per stored peak (5 ms); px
  type Lane = { sound: Float32Array<ArrayBuffer>; peaks: Float32Array; top: number; ms: number; first: number };
  const others = untrack(() => byVoice(piece.tracks.filter(x => x !== t))) as Track[], name = untrack(() => trackLabel(t)), least = untrack(() => -mostEarlier(t));
  let refId = $state((others.find(x => x.id === activeTrack) || others.find(x => x.id === piece.mapTrack) || others[0]).id);
  const other = $derived(others.find(x => x.id === refId)!), otherName = $derived(trackLabel(other));
  let a = $state.raw<Lane | null>(null), b = $state.raw<Lane | null>(null);   // a: t, b: the other
  let busy = $state(''), error = $state(''), ask = $state(false), found = $state.raw<Awaited<ReturnType<typeof matchTracks>> | null>(null);
  let shift = $state(0), from = $state(0), span = $state(15000), head = $state(0), playing = $state(false), saving = $state(false), width = $state(320), run = 0;
  let canvas = $state<HTMLCanvasElement>();
  const total = $derived(Math.max(1000, b?.ms || 0, (a?.ms || 0) + shift)), moved = $derived(Math.round(shift)), sec = (ms: number) => (Math.abs(ms) / 1000).toLocaleString(PPI.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function lane(sound: Float32Array<ArrayBuffer>): Lane {
    const peaks = new Float32Array(Math.ceil(sound.length / STEP)); let top = 0;
    for (let i = 0; i < sound.length; i++) { const v = Math.abs(sound[i]), k = (i / STEP) | 0; if (v > peaks[k]) { peaks[k] = v; if (v > top) top = v; } }
    const first = Math.max(0, peaks.findIndex(v => v > top * 0.05));
    return { sound, peaks, top: top || 1, ms: sound.length / LU_RATE * 1000, first: first * STEP / LU_RATE * 1000 };
  }
  async function load(online: boolean) {
    const me = ++run; stop(); buffers.clear(); error = ''; ask = false; found = null; b = null; shift = 0; busy = tx('Reading the audio…');
    try {
      const x = a || await trackSound(t, online), y = x && await trackSound(other, online); if (me !== run) return;
      if (!x || !y) {
        const gone: string[] = []; for (const id of [...trackFiles(t), ...trackFiles(other)]) if (!(await idb.get('media', id))) gone.push(id);
        if (me !== run) return; busy = '';
        if (!online && gone.length && gone.every(id => remoteUrl(id))) ask = true; else error = tx('The audio of both tracks has to be on this device or online.');
        return;
      }
      a = 'peaks' in x ? x : lane(x); b = lane(y); begin(); await auto();
    } catch (e: any) { if (me === run) { busy = ''; error = tx('Could not read the audio: {message}', { message: e.message || String(e) }); } }
  }
  async function auto() {
    const me = ++run; busy = tx('Comparing the two tracks…'); found = null;
    const r = await matchTracks(a!.sound, b!.sound, LU_RATE); if (me !== run) return;
    busy = ''; found = r; if (r.sure) { move(Math.abs(r.ms) < 5 ? 0 : r.ms); begin(); }
  }

  const clampFrom = (v: number) => Math.max(0, Math.min(v, total - span));
  function begin() { from = clampFrom(Math.min(b!.first, a!.first + shift) - 1000); head = from; }
  function end() { from = clampFrom(Math.min(b!.ms, a!.ms + shift) - span * 0.9); head = from; if (playing) play(); }
  function zoom(k: number) { const c = head >= from && head <= from + span ? head : from + span / 2, s = Math.max(1000, Math.min(total, span * k)), f = (c - from) / span; span = s; from = clampFrom(c - f * s); }
  function move(ms: number) { shift = Math.max(least, Math.min(MAX_GAP, ms)); }
  const asFound = $derived(!!found && Math.abs(shift - (Math.abs(found.ms) < 5 ? 0 : found.ms)) < 1);
  function nudge(d: number) { move(Math.round(shift + d)); if (playing) play(); }

  // Both at once, one in each ear, from the line on.
  let ctx: AudioContext | null = null, nodes: AudioScheduledSourceNode[] = [], raf = 0;
  const buffers = new Map<Lane, AudioBuffer>();
  function silence() { cancelAnimationFrame(raf); for (const n of nodes) { try { n.stop(); } catch {} n.disconnect(); } nodes = []; }
  function stop() { silence(); playing = false; }
  function play() {
    if (!a || !b) return; silence(); pvStop(); if (!audio.paused) audio.pause();
    const session = (navigator as any).audioSession; if (session) session.type = 'playback';   // iPhone: also with the ringer off
    const c = ctx ||= new AudioContext(); c.resume(); if (head >= total - 50) head = 0;
    const p0 = head, t0 = c.currentTime + 0.05;
    for (const [l, at, pan] of [[b, 0, 1], [a, shift, -1]] as [Lane, number, number][]) {
      let buf = buffers.get(l); if (!buf) { buf = c.createBuffer(1, l.sound.length, LU_RATE); buf.copyToChannel(l.sound, 0); buffers.set(l, buf); }
      const into = p0 - at; if (into >= l.ms) continue;
      const src = c.createBufferSource(), gain = c.createGain(), side = c.createStereoPanner(); src.buffer = buf; gain.gain.value = 0.7 / l.top; side.pan.value = pan;
      src.connect(gain).connect(side).connect(c.destination); src.start(t0 + Math.max(0, -into) / 1000, Math.max(0, into) / 1000); nodes.push(src);
    }
    playing = true;
    const step = () => {
      head = p0 + Math.max(0, c.currentTime - t0) * 1000; if (head >= total) { head = total; return stop(); }
      if (head > from + span) from = clampFrom(head); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  onDestroy(() => { run++; stop(); ctx?.close(); const s = (navigator as any).audioSession; if (s) s.type = 'auto'; });

  // A drag on the lower half moves t, on the upper half the view; a tap puts the line there.
  function down(e: PointerEvent) {
    if (e.button || !a || !b || busy) return;
    const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), low = e.clientY - r.top > LANE, s0 = shift, f0 = from, px = span / r.width; let on = false;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = ev => { const dx = ev.clientX - e.clientX; if (!on && Math.abs(dx) < 4) return; on = true; if (low) move(s0 + dx * px); else from = clampFrom(f0 - dx * px); };
    const done = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; };
    el.onpointercancel = () => { done(); if (low) shift = s0; };
    el.onpointerup = ev => { done(); if (!on) head = Math.min(total, Math.max(0, f0 + (ev.clientX - r.left) * px)); if (playing && (low || !on)) play(); };
  }
  $effect(() => {
    if (!canvas || !a || !b) return;
    const dpr = devicePixelRatio || 1, w = Math.max(1, Math.round(width)), g = canvas.getContext('2d')!, css = getComputedStyle(canvas), color = (n: string) => css.getPropertyValue(n).trim();
    canvas.width = w * dpr; canvas.height = H * dpr; g.scale(dpr, dpr);
    const px = span / w, perPeak = STEP / LU_RATE * 1000;
    const draw = (l: Lane, at: number, y: number, c: string) => {
      g.fillStyle = c; const mid = y + LANE / 2;
      for (let x = 0; x < w; x++) {
        const i = Math.floor((from + x * px - at) / perPeak), j = Math.max(i + 1, Math.floor((from + (x + 1) * px - at) / perPeak)); if (j <= 0 || i >= l.peaks.length) continue;
        let m = 0; for (let k = Math.max(0, i); k < j && k < l.peaks.length; k++) if (l.peaks[k] > m) m = l.peaks[k];
        const half = Math.max(0.5, m / l.top * (LANE / 2 - 4)); g.fillRect(x, mid - half, 1, half * 2);
      }
    };
    draw(b, 0, 0, color('--muted')); draw(a, shift, LANE, color('--accent'));
    g.fillStyle = color('--line'); g.fillRect(0, LANE - 0.5, w, 1); g.fillRect(0, LANE * 2, w, 1);
    const every = [100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000].find(s => s / px >= 64) || 600000;
    g.font = '11px ' + css.fontFamily; g.textBaseline = 'bottom';
    for (let s = Math.ceil(from / every) * every; s < from + span; s += every) { const x = (s - from) / px; g.fillStyle = color('--line'); g.fillRect(x, 0, 1, H); g.fillStyle = color('--muted'); g.fillText(fmt(s, every < 1000), x + 3, H - 1); }
  });
  async function save() { saving = true; stop(); const ms = moved, own = ownTimes(t); await moveTrack(t, ms); editToolsSheet(); toast(tx('“{name}” now lines up with {other}.', { name, other: otherName }) + (own ? ' ' + tx('Its own times moved along.') : ''), 4000); }
  load(false);   // last: it uses everything above
</script>
<div class="field"><label for="luOther">{tx('Line up with')}</label><select id="luOther" class="tm-sel" style="flex:none" bind:value={refId} disabled={saving} onchange={() => load(false)}>{#each others as x (x.id)}<option value={x.id}>{trackLabel(x)}</option>{/each}</select></div>
<p class="small" role="status" style="margin:0">
  {#if error}{error}
  {:else if busy}{busy}
  {:else if ask}{tx('To compare them, the whole audio of both tracks has to be downloaded.')}
  {:else if found?.sure}{!asFound ? '' : Math.abs(found.ms) < 5 ? tx('They already start together.') : tx('Lined up automatically.')}{#if found.drift}{' '}<b>{found.drift > 0 ? tx('But the tempo differs: at the end, {name} is {s} s late. Give it a timing of its own.', { name, s: sec(found.drift) }) : tx('But the tempo differs: at the end, {name} is {s} s early. Give it a timing of its own.', { name, s: sec(found.drift) })}</b>{:else}{' ' + tx('Play both to check.')}{/if}
  {:else if found}{tx('No clear match found. Drag {name} until both fit, and play both to check.', { name })}{/if}</p>
{#if ask}<button class="btn primary" type="button" onclick={() => load(true)}>{tx('Download and compare')}</button>{/if}
{#if a && b}
  <div class="lu-box">
    <!-- The buttons below do the same for the keyboard. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="lu-wave" bind:clientWidth={width} onpointerdown={down}><canvas bind:this={canvas} style:height="{H}px" aria-hidden="true"></canvas>
      <span class="lu-name small">{otherName}</span><span class="lu-name mine small" style:top="{LANE + 3}px">{name}{' ↔'}</span>
      <div class="lu-head" hidden={head < from || head > from + span} style:left="{(head - from) / span * 100}%"></div></div>
    <div class="pv-tools">
      <button class="btn" type="button" title={tx('Plays both from the line on, {name} on the left and {other} on the right', { name, other: otherName })} onclick={() => playing ? stop() : play()}><span class="lu-ic">{@html playing ? ICON_PAUSE : ICON_PLAY}</span>{playing ? tx('Pause') : tx('Play both')}</button>
      <button class="btn" type="button" title={tx('Show the start')} onclick={() => { begin(); if (playing) play(); }}>{tx('Start')}</button><button class="btn" type="button" title={tx('Show the end')} onclick={end}>{tx('End')}</button>
      <button class="btn" type="button" aria-label={tx('Zoom out')} title={tx('Zoom out')} disabled={span >= total} onclick={() => zoom(2)}>−</button><button class="btn" type="button" aria-label={tx('Zoom in')} title={tx('Zoom in')} disabled={span <= 1000} onclick={() => zoom(0.5)}>+</button></div>
  </div>
  <div class="field"><span class="lbl2">{tx('Move {name}', { name })}</span>
    <div class="pv-tools lu-nudge">
      {#each [-100, -10] as d (d)}<button class="btn" type="button" title={tx('{s} s earlier', { s: sec(d) })} disabled={!!busy || shift <= least} onclick={() => nudge(d)}>−{sec(d)}</button>{/each}
      <output>{(moved > 0 ? '+' : moved < 0 ? '−' : '') + sec(moved)} s</output>
      {#each [10, 100] as d (d)}<button class="btn" type="button" title={tx('{s} s later', { s: sec(d) })} disabled={!!busy} onclick={() => nudge(d)}>+{sec(d)}</button>{/each}</div>
    <div class="pv-tools"><button class="btn" type="button" title={tx('Let the app find where both fit')} disabled={!!busy} onclick={() => { stop(); auto(); }}>{tx('Line up automatically')}</button><button class="btn" type="button" title={tx('Back to how the track is now')} disabled={!moved || !!busy} onclick={() => { move(0); if (playing) play(); }}>{tx('Reset')}</button></div>
    <span class="muted small">{moved > 0 ? tx('Adds {s} s of silence at the start of {name}.', { s: sec(moved), name }) : moved < 0 ? tx('Takes the first {s} s off {name}.', { s: sec(moved), name }) : tx('{name} stays as it is.', { name })}{' ' + (ownTimes(t) ? tx('Its own times move along.') : tx('The times stay where they are.')) + ' ' + tx('The file itself isn’t changed.')}</span></div>
  <button class="btn primary" type="button" disabled={!moved || !!busy || saving} onclick={save}>{tx('Save')}</button>
{/if}
