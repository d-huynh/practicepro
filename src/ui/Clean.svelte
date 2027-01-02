<!-- Cleans scanned pages (21c-clean.ts): the scan and the result side by side, the choices, and a grid to correct bends by
     hand. Nothing changes in the song before "This page" or "All pages". start: the page to open. -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import Segment from './Segment.svelte';
  let { start }: { start: number } = $props();
  type View = 'a' | 'ab' | 'b';
  const sc = piece.score!, pages = pageCount(sc), small = narrow.matches, worker = scanWorker();
  const none = (): CleanMoves => ({ ...HAND, dx: Array(HAND.cols * HAND.rows).fill(0), dy: Array(HAND.cols * HAND.rows).fill(0) }), moved = (m: CleanMoves) => m.dx.some(v => v) || m.dy.some(v => v);
  const own = new Map<number, { q: number; mv: CleanMoves }>();   // what was set for single pages in here
  const ownOf = (k: number) => own.get(k) || (c => ({ q: c?.q || 0, mv: c?.mv || none() }))(cleanOf(sc, k));
  let n = $state(untrack(() => start)), o = $state<CleanOpts>({ ...(cleanOf(sc, untrack(() => start))?.o || cleanOpts) }), view = $state<View>(small ? 'b' : 'ab');
  let hand = $state(false), opts = $state(false), zoom = $state(false), busy = $state(true), error = $state(''), work = $state(''), scan = $state(true);
  let found = $state.raw<ScanFound | null>(null), mv = $state.raw(untrack(() => ownOf(n).mv)), past = $state.raw<CleanMoves[]>([]), org = $state([1, 1]), res = $state([1, 1]);
  let A = $state<HTMLCanvasElement>(), B = $state<HTMLCanvasElement>(), boxB = $state<HTMLElement>(), wa = $state(0), ha = $state(0), wb = $state(0), hb = $state(0), cleaned = $state(untrack(() => !!cleanOf(sc, n))), any = $state((scoreFiles(sc) as FileRef[]).some(f => f.orig));
  let run = 0, alive = true, rendering = false, want: (() => Promise<void>) | null = null;
  const fit = ([w, h]: number[], W: number, H: number, k = 1) => { const s = Math.max(0, Math.min((W - 2) / w, (H - 2) / h)) * k; return `width:${w * s}px;height:${h * s}px`; };
  const wide = $derived(Math.max(1, Math.min((wa - 2) / org[0], (ha - 2) / org[1]) * org[0])), high = $derived(wide * org[1] / org[0]);
  const say = $derived(work || error || (busy && !found ? tx('Looking for the staves…') : hand ? tx('Drag the points so that the lines run along the music.') : !scan ? tx('This page isn’t a scan. It is sharp already.') : !found ? ''
    : found.how === 'staves' ? txn('Flattened along {n} staves.', found.staves) : found.how === 'edges' ? tx('No staves found, so the edges of the paper were used. If the page lies on its side, turn it.') : tx('Neither staves nor paper edges found. You can use the grid by hand.')));

  async function open(k: number) {
    const me = ++run; n = k; found = null; busy = true; error = ''; zoom = false; want = null; past = []; mv = ownOf(k).mv; cleaned = !!cleanOf(sc, k);
    try {
      const p = fileAt(sc, k)!, pic = await scanPicture(p.it, p.k, ownOf(k).q, true); if (me !== run || !pic) return;
      scan = pic.scan; const { width: w, height: h } = pic.data, s = Math.min(1, 1800 / Math.max(w, h)), full = document.createElement('canvas'); full.width = w; full.height = h; full.getContext('2d')!.putImageData(pic.data, 0, 0);
      if (A) { A.width = Math.round(w * s); A.height = Math.round(h * s); const x = A.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(full, 0, 0, A.width, A.height); } freeCanvas(full);
      org = res = [w, h]; if (B) B.width = B.height = 1;
      const f = await worker.load(pic.data); if (me !== run) return; found = f; draw();
    } catch (e: any) { if (me === run && alive) { busy = false; error = tx('Could not read the page: {error}', { error: e.message || e }); } }
  }
  // Only the newest wish is drawn. quick: small, while something is dragged.
  function draw(quick = false) {
    const me = run, c = { o: { ...o, specks: o.specks && !quick }, mv }; if (!found) return; busy = true;
    want = async () => { const p = await worker.render(c, quick ? 800 : 2300); if (me === run && alive && B) { drawScan(p, B); res = [p.width, p.height]; } };
    pump();
  }
  async function pump() {
    if (rendering || !want) return; rendering = true; const f = want; want = null;
    try { await f(); } catch (e: any) { if (alive) error = tx('Could not read the page: {error}', { error: e.message || e }); }
    rendering = false; if (want) pump(); else if (found || error) busy = false;
  }
  const set = (k: 'flat' | 'light' | 'specks' | 'gray') => { o[k] = !o[k]; draw(); };
  const keep = (m: CleanMoves) => { mv = m; own.set(n, { q: ownOf(n).q, mv: m }); };
  function turn() { own.set(n, { q: (ownOf(n).q + 1) % 4, mv: none() }); open(n); }

  const grid = $derived(found && hand ? packGrid(o.flat ? found.flat : found.plain) : null);
  const at = (u: number, v: number) => { const p = gridAt(grid!, u, v), m = handAt(mv, u, v); return [(p[0][0] + m[0]) * wide, (p[1][0] + m[1]) * high]; };
  const path = (f: (t: number) => number[]) => 'M' + Array.from({ length: 25 }, (_, i) => f(i / 24).map(v => v.toFixed(1)).join(' ')).join('L');
  const knobs = $derived(grid ? Array.from({ length: HAND.cols * HAND.rows }, (_, i) => at(i % HAND.cols / (HAND.cols - 1), Math.floor(i / HAND.cols) / (HAND.rows - 1))) : []);
  function grab(e: PointerEvent, i: number) {
    if (e.button) return; e.preventDefault(); const el = e.currentTarget as Element, from = mv; let on = false; el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { const m = { ...from, dx: from.dx.slice(), dy: from.dy.slice() }; m.dx[i] += (ev.clientX - e.clientX) / wide; m.dy[i] += (ev.clientY - e.clientY) / high; if (!on) { on = true; past = [...past, from]; } keep(m); draw(true); };
    const end = () => { el.removeEventListener('pointermove', move as EventListener); if (on) draw(); };
    el.addEventListener('pointermove', move as EventListener); el.addEventListener('pointerup', end, { once: true }); el.addEventListener('pointercancel', end, { once: true });
  }
  function look(e: MouseEvent) {
    const r = B!.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; zoom = !zoom;
    if (zoom) requestAnimationFrame(() => { if (boxB && B) { boxB.scrollLeft = u * B.clientWidth - boxB.clientWidth / 2; boxB.scrollTop = v * B.clientHeight - boxB.clientHeight / 2; } });
  }

  const all = (f: (k: number) => any) => new Map(Array.from({ length: pages }, (_, k) => [k, f(k)]));
  async function apply(list: Map<number, any>, one: boolean) {
    error = ''; opts = false; cleanOpts = { ...o };
    try {
      work = tx('Preparing…'); const back = [...list.values()].every(c => !c);
      const k = await cleanPages(list, one, (i, of) => { if (!alive || !work) return false; work = tx('Cleaning page {n} of {m}…', { n: i + 1, m: of }); return true; });
      if (!alive) return; if (!k) { if (work) error = back ? tx('This page is as it was scanned.') : tx('There are no scanned pages to clean.'); work = ''; return; }
      closeSheet(); toast(back ? txn('{n} pages are as they were scanned again.', k) : txn('{n} pages cleaned. The scan itself is kept: you can go back at any time.', k), 5000);
    } catch (e: any) { work = ''; if (alive) error = tx('Could not clean the page: {message}', { message: e.message || e }); }
  }
  const mine = (k: number) => { const { q, mv } = ownOf(k); return { o: { ...o }, q, ...(moved(mv) && { mv }) }; };
  const steps = () => 'scan-steps.html?' + new URLSearchParams({ song: piece.id, page: String(n + 1), how: JSON.stringify(mine(n)) });
  open(untrack(() => start)); onDestroy(() => { alive = false; run++; worker.stop(); freeScanDoc(); for (const c of [A, B]) if (c) freeCanvas(c); });
</script>
<div class="clean" aria-busy={busy}>
  <div class="clbar">
    <Segment label={tx('What to show')} items={([['a', tx('Scan')], ['ab', tx('Both')], ['b', tx('Result')]] as [View, string][]).filter(([v]) => v !== 'ab' || !small || !hand)} value={view} onpick={v => { view = v; zoom = false; }} />
    <span class="grow"></span>
    {#if hand}<button class="btn icon" type="button" aria-label={tx('Undo')} title={tx('Undo the last move of the grid')} disabled={!past.length} onclick={() => { keep(past.at(-1)!); past = past.slice(0, -1); draw(); }}>↶</button>
      <button class="btn icon" type="button" aria-label={tx('Reset')} title={tx('Put the grid back')} disabled={!moved(mv)} onclick={() => { past = [...past, mv]; keep(none()); draw(); }}>⟲</button>{/if}
    <button class="btn icon" type="button" aria-pressed={hand} aria-label={tx('Adjust by hand')} title={tx('Adjust by hand: drag a grid on the scan')} disabled={!found} onclick={() => { hand = !hand; opts = false; if (hand && (small || view === 'b')) view = small ? 'a' : 'ab'; }}><svg class="ti" aria-hidden="true"><use href="#i-bend"/></svg></button>
    <button class="btn icon" type="button" aria-pressed={opts} aria-expanded={opts} aria-label={tx('Options')} title={tx('What to clean, and how strongly')} onclick={() => opts = !opts}><svg class="ti" aria-hidden="true"><use href="#i-sliders"/></svg></button>
  </div>
  <div class="clstage {view}">
    <div class="clbox a" bind:clientWidth={wa} bind:clientHeight={ha}><div class="clpg" style={fit(org, wa, ha)}><canvas bind:this={A} aria-label={tx('Scan')}></canvas>
      {#if grid}<svg viewBox="0 0 {wide} {high}" aria-hidden="true">
        {#each Array(HAND.cols) as _, i}<path d={path(t => at(i / (HAND.cols - 1), t))} />{/each}
        {#each Array(HAND.rows) as _, j}<path d={path(t => at(t, j / (HAND.rows - 1)))} />{/each}
        {#each knobs as p, i (i)}<!-- svelte-ignore a11y_no_static_element_interactions --><g onpointerdown={e => grab(e, i)}><circle class="hit" cx={p[0]} cy={p[1]} r="20" /><circle cx={p[0]} cy={p[1]} r="6" /></g>{/each}
      </svg>{/if}</div></div>
    <div class="clbox b" bind:this={boxB} bind:clientWidth={wb} bind:clientHeight={hb}><div class="clpg" style={fit(res, wb, hb, zoom ? 3 : 1)}><!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions --><canvas bind:this={B} class={{ in: zoom }} aria-label={tx('Result')} title={tx('Tap to zoom')} onclick={look}></canvas></div></div>
    {#if busy || work}<div class="clbusy"><i></i></div>{/if}
    {#if opts}<div class="clopts">
      <div class="clrow">
        <button class="btn" type="button" aria-pressed={o.flat} title={tx('Make the page flat and straight')} onclick={() => { mv = none(); past = []; own.set(n, { q: ownOf(n).q, mv }); set('flat'); }}>{tx('Flatten')}</button>
        <button class="btn" type="button" aria-pressed={o.light} title={tx('Take out shadows and the color of the paper')} onclick={() => set('light')}>{tx('Even light')}</button>
        <button class="btn" type="button" aria-pressed={o.specks} disabled={!o.light} title={tx('Take out small loose dots')} onclick={() => set('specks')}>{tx('Remove specks')}</button>
        <button class="btn" type="button" aria-pressed={o.gray} title={tx('Make everything black and white')} onclick={() => set('gray')}>{tx('No color')}</button>
        <button class="btn" type="button" title={tx('Turn the page a quarter to the right')} onclick={turn}>{tx('Turn')} ↻</button>
      </div>
      <label>{tx('White paper')}<input type="range" min="0" max="100" disabled={!o.light} bind:value={o.white} oninput={() => draw(true)} onchange={() => draw()}></label>
      <label>{tx('Dark ink')}<input type="range" min="0" max="100" disabled={!o.light} bind:value={o.ink} oninput={() => draw(true)} onchange={() => draw()}></label>
      {#if any}<div class="clrow">
        <button class="btn" type="button" disabled={!cleaned || !!work} title={tx('Show this page as it was scanned')} onclick={() => apply(new Map([[n, null]]), true)}>{tx('Undo cleaning')}</button>
        {#if pages > 1}<button class="btn" type="button" disabled={!!work} title={tx('Show all pages as they were scanned')} onclick={() => apply(all(() => null), true)}>{tx('On all pages')}</button>{/if}
      </div>{/if}
      {#if advancedUI()}<a class="btn" href={steps()} target="_blank" title={tx('Shows what the cleaning does to this page, step by step')}>{tx('Show the steps')}</a>{/if}
    </div>{/if}
  </div>
  <div class="clbar foot">
    {#if pages > 1}<span class="clnav"><button class="btn icon" type="button" aria-label={tx('Previous page')} title={tx('Previous page')} disabled={n < 1 || !!work} onclick={() => open(n - 1)}>‹</button><span>{n + 1}/{pages}</span><button class="btn icon" type="button" aria-label={tx('Next page')} title={tx('Next page')} disabled={n > pages - 2 || !!work} onclick={() => open(n + 1)}>›</button></span>{/if}
    <p role="status" class={{ bad: !!error }}>{say}</p>
    {#if work}<button class="btn" type="button" title={tx('Stop without changing anything')} onclick={() => work = ''}>{tx('Stop')}</button>
    {:else}<button class="btn primary" type="button" disabled={!found || !!error} title={tx('Clean only this page')} onclick={() => apply(new Map([[n, mine(n)]]), true)}>{pages > 1 ? tx('This page') : tx('Clean up')}</button>
      {#if pages > 1}<button class="btn primary" type="button" disabled={!found} title={tx('Clean every scanned page the same way')} onclick={() => apply(all(mine), false)}>{tx('All pages')}</button>{/if}{/if}
  </div>
</div>
