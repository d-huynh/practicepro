<!-- Choose songs, voice parts and single files before downloading a playlist. cloud: what cloud.js does for it. -->
<script lang="ts">
  import VoicePicker from './VoicePicker.svelte';
  interface File { id: string; label: string; codes: string[]; bytes: number }
  interface Cloud {
    manifest: (s: any) => Promise<{ tracks: File[]; score: number } | null>; editedHere: (s: any) => Promise<boolean>; wants: (codes: string[], sel: string[]) => boolean; parts: () => string[];
    get: (s: any, state: string, pick: Set<string>, progress?: ((k: number, n: number) => void) | null, opt?: object) => Promise<unknown>; done: () => unknown;
  }
  let { songs, states, cloud }: { songs: any[]; states: string[]; cloud: Cloud } = $props();
  // Per song: what it has (null: an older upload, one file), what is on this device, and what was picked by hand.
  interface Row { s: any; m: { tracks: File[]; score: number } | null; here: Set<string>; edited: boolean; state: string; on?: boolean; files: Record<string, boolean>; open: boolean }
  let rows = $state<Row[] | null>(null), sel = $state(cloud.parts()), busy = $state(false), progress = $state('');
  (async () => {
    const man = await Promise.all(songs.map(cloud.manifest)), edited = await Promise.all(songs.map(cloud.editedHere));
    const here = await Promise.all(man.map(async m => new Set(m ? (await Promise.all(m.tracks.map(async t => (await idb.get('media', t.id)) ? t.id : null))).filter(x => x != null) : [])));
    rows = songs.map((s, i) => ({ s, m: man[i], here: here[i], edited: edited[i], state: states[i], files: {}, open: false }));
  })();
  const have = $derived(sortParts((rows || []).flatMap(r => r.m ? r.m.tracks.flatMap(t => t.codes) : []))), codes = $derived(have.length ? have : ['S', 'A', 'T', 'B', 'F']);
  const fileOn = (r: Row, t: File) => r.here.has(t.id) || (r.files[t.id] ?? cloud.wants(t.codes, sel));
  function needs(r: Row) {
    const score = r.state !== 'ok'; if (!r.m) return { score, files: [], bytes: score ? r.s.size || 0 : 0 };
    const files = r.m.tracks.filter(t => fileOn(r, t) && !r.here.has(t.id));
    return { score, files, bytes: (score ? r.m.score : 0) + files.reduce((a, t) => a + t.bytes, 0) };
  }
  const songOn = (r: Row) => { if (r.on != null) return r.on; const n = needs(r); return n.score || n.files.length > 0; };
  const size = (b: number) => b > 20000 ? fmtSize(b) : null, plus = (b: number) => size(b) ? ' · ' + size(b) : '';
  const picked = $derived((rows || []).filter(songOn)), bytes = $derived(picked.reduce((a, r) => a + needs(r).bytes, 0));
  const allBytes = $derived((rows || []).reduce((a, r) => a + (r.state !== 'ok' ? (r.m ? r.m.score : r.s.size || 0) : 0) + (r.m ? r.m.tracks.filter(t => !r.here.has(t.id)).reduce((x, t) => x + t.bytes, 0) : 0), 0));
  function setParts(v: string[]) { sel = v; ls.set('dlParts', v); for (const r of rows!) { r.files = {}; r.on = undefined; } }
  function about(r: Row) {
    const n = needs(r), left = n.score || n.files.length, what = !r.m ? tx('Score and all audio') : [n.score ? tx('Score') : null, ...n.files.map(t => t.label)].filter(Boolean).join(' + ');
    return [left ? what : tx('On this device'), size(n.bytes), left && r.state === 'update' ? tx('Update') : null, r.edited ? tx('Changed on this device') : null].filter(Boolean).join(' · ');
  }
  const aboutFile = (r: Row, t: File) => [t.codes.length && partsName(t.codes) !== t.label && tx(partsName(t.codes)) !== t.label ? tx(partsName(t.codes)) : null, size(t.bytes), r.here.has(t.id) ? tx('On this device') : null].filter(Boolean).map(x => ' · ' + x).join('');
  // A song changed here: keep mine, use the playlist's, or keep both, also when the playlist has nothing newer.
  async function choose(r: Row) {
    busy = true;
    try { await cloud.get(r.s, 'update', new Set(), null, { choose: true }); r.state = 'ok'; r.edited = await cloud.editedHere(r.s); cloud.done(); }
    catch (e: any) { if (!e.kept) toast(tx('Could not download: {message}', { message: e.message }), 5000); }
    busy = false;
  }
  async function run(list: Row[], pick: (r: Row) => string[]) {
    busy = true;
    let k = 0, bad = 0; const n = list.length, picks = list.map(r => new Set(pick(r)));
    for (const r of list) {
      progress = tx('Downloading {k} of {n}…', { k: ++k, n });
      try { await cloud.get(r.s, r.state, picks[k - 1], (a, b) => { progress = tx('Downloading {k} of {n} (file {a} of {b})…', { k, n, a: a + 1, b }); }); r.state = 'ok'; }
      catch (e: any) { bad++; if (!e.kept) toast(`“${r.s.title}”: ${e.message}`, 5000); }
    }
    busy = false; cloud.done();
    if (!bad) toast(n > 1 ? txn('{n} songs are ready.', n) : tx('“{title}” is ready.', { title: list[0].s.title }));
    if (sheetShows(UI.Download)) closeSheet();
  }
</script>
<div class="field"><!-- svelte-ignore a11y_label_has_associated_control --><label>{tx('Voice parts')}</label><div inert={busy}>{#if rows}<VoicePicker value={sel} mode="many" div have={codes} extra={['F', 'P'].filter(c => codes.includes(c))} label={tx('Voice parts to download')} onChange={setParts} />{/if}</div></div>
<div class="alist">
  {#if !rows}<p class="muted">{tx('Reading the songs…')}</p>{/if}
  {#each rows || [] as r, i}
    <div><div class="opt dl-song"><label for={'dl-' + i} style="cursor:pointer;flex:1;min-width:0"><b>{r.s.title || tx('Untitled')}</b><span class="muted">{about(r)}</span></label>
        {#if r.edited && r.m}<button class="linkbtn" type="button" disabled={busy} onclick={() => choose(r)}>{tx('Choose version…')}</button>{/if}
        {#if r.m?.tracks.length}<button class="linkbtn" type="button" aria-expanded={r.open} onclick={() => { r.open = !r.open; }}>{r.open ? tx('Files ▴') : tx('Files ▾')}</button>{/if}
        <input type="checkbox" id={'dl-' + i} disabled={busy} checked={songOn(r)} onchange={e => { r.on = e.currentTarget.checked; }}></div>
      {#if r.open && r.m}
        <div class="dl-files"><div class="dl-file muted small"><span>{tx('Score and timings') + (r.m.score > 20000 ? ' · ' + fmtSize(r.m.score) : '') + (r.state === 'ok' ? ' · ' + tx('On this device') : '')}</span></div>
          {#each r.m.tracks as t (t.id)}
            <label class="dl-file" for={`dl-${i}-${t.id}`}><span><span>{t.label}</span><span class="muted small">{aboutFile(r, t)}</span></span><input type="checkbox" id={`dl-${i}-${t.id}`} disabled={busy || r.here.has(t.id)} checked={fileOn(r, t)} onchange={e => { r.files[t.id] = e.currentTarget.checked; if (e.currentTarget.checked) r.on = true; }}></label>
          {/each}</div>
      {/if}</div>
  {/each}</div>
<button class="btn primary" disabled={busy || !picked.length} onclick={() => run(picked, r => r.m ? r.m.tracks.filter(t => fileOn(r, t)).map(t => t.id) : [])}>{busy && progress ? progress : !rows ? '' : picked.length ? txn('Download {n} songs', picked.length) + plus(bytes) : tx('Pick songs to download')}</button>
<button class="btn" disabled={busy || !allBytes} onclick={() => run(rows!, r => r.m ? r.m.tracks.map(t => t.id) : [])}>{!rows ? '' : allBytes ? tx('Download all: every song and part') + plus(allBytes) : tx('Everything is on this device')}</button>
<p class="muted small" style="margin:0">{tx('Saved audio plays without a connection. Other parts still play from the internet. Change this later per piece in ⓘ › Available offline.')}</p>
