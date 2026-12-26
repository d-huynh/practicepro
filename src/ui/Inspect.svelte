<!-- Settings › Advanced › Show stored data, and View JSON in the ⋮ menus: a read-only look at what this device has stored
     (pieces, their map.json, playlists, settings), for tracking down problems. Secrets (R2 keys, playlist passwords) are
     never shown. start: 'p:<piece id>' or 'k:<localStorage key>' to open on that item. -->
<script lang="ts">
  import { onMount } from 'svelte';
  let { pieces, start }: { pieces: any[]; start?: string } = $props();
  const isoOf = (ms: any) => { const v = typeof ms === 'number' ? ms : Date.parse(ms); return v ? new Date(v).toISOString() + ' (' + PPI.date(v) + ')' : null; };
  const SECRET = /^pp\.(r2|r2s|plKey\..*)$/;
  const lsKeys = Object.keys(localStorage).filter(k => k.startsWith('pp.')).sort();
  const lsVal = (k: string) => { if (SECRET.test(k)) return tx('(secret, not shown)'); const v = localStorage.getItem(k); try { return JSON.parse(v!); } catch { return v; } };
  const caches = lsKeys.filter(k => k.startsWith('pp.plCache.'));
  if (start?.startsWith('k:pp.plCache.') && !caches.includes(start.slice(2))) caches.push(start.slice(2));
  const rec = (p: Piece) => piece && piece.id === p.id ? storedPiece(piece) : p;
  const entriesOf = (r: any) => { const keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)); return caches.flatMap(k => (lsVal(k)?.songs || []).map((s: any, i: any) => ({ s, i, code: k.slice(11) })).filter(({ s }: any) => s.id === r.id || keys.has(s.key))); };
  // Everything about one piece that decides its dates and playlist state, in one place.
  const summary = (p: Piece) => {
    const r = rec(p), keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)), j = mapJSON(r);
    return { id: r.id, title: r.title, created: isoOf(r.created!), updated: isoOf(r.updated!), used: isoOf(r.used!),
      edited: PPF.edited(r, j), fingerprint: PPF.fp(j), rev: j.rev || null,
      sync: r.sync ? { ...r.sync, atTime: isoOf(r.sync.at!) } : null,
      src: r.src ? { ...r.src, files: undefined, sizes: undefined, k: r.src.k ? '(key)' : undefined, nFiles: Object.keys(r.src.files || {}).length } : null,
      pub: r.pub ? { ...r.pub, media: undefined, sizes: undefined, k: r.pub.k ? '(key)' : undefined, atTime: isoOf(r.pub.at), upTime: isoOf(r.pub.up), nFiles: Object.keys(r.pub.media || {}).length } : null,
      lastKnownPlaylistVersion: keys.size ? Object.fromEntries([...keys].map(k => [k, (ls.get('plSongs', {}) || {})[k] ?? null])) : undefined,
      playlistEntries: entriesOf(r).map(({ s, i, code }) => ({ playlist: code, index: i, sameId: s.id === r.id, ...s, k: s.k ? '(key)' : undefined, next: undefined, updatedAt: isoOf(s.updated) })) };
  };
  // Where the piece's map lives online: its own download or upload, else a playlist entry with its id.
  const onlineRef = (p: Piece) => { const r = rec(p), e = entriesOf(r)[0]?.s; const key = [r.src?.key, r.pub?.key, e?.key].find(k => /\.json$/.test(k || '')); return key ? { key, k: key === r.src?.key ? r.src.k : key === r.pub?.key ? r.pub.k : e?.k } : null; };
  const secretKeys = (songs: any[]) => songs.map((s: any) => ({ ...s, k: s.k ? '(key)' : undefined, next: undefined, updatedAt: isoOf(s.updated) }));
  const groups: [string, [string, string][]][] = [
    [tx('Pieces on this device'), pieces.map((p: Piece) => ['p:' + p.id, p.title || tx('Untitled')])],
    [tx('Playlists'), [['k:pp.playlists', tx('Saved playlists')], ['k:pp.localPls', tx('Playlists made on this device')], ...caches.map((k): [string, string] => ['k:' + k, tx('Playlist {code}', { code: k.slice(11) })]), ['k:pp.plSongs', tx('Last known song versions')]]],
    [tx('Settings'), [['all', tx('All settings (localStorage)')]]]];
  const all = groups.flatMap(g => g[1].map(o => o[0])), first = start && all.includes(start) ? start : piece ? 'p:' + piece.id : all[0];
  let sel = $state(first), where = $state('local'), view = $state('sum'), out = $state('');
  const p = $derived(sel.startsWith('p:') ? pieces.find(x => x.id === sel.slice(2)) : null), code = $derived(sel.startsWith('k:pp.plCache.') ? sel.slice(13) : null);
  const ref = $derived(p ? onlineRef(p) : null), canOnline = $derived(!!(ref || code) && !!window.PPX?.onlineMap);
  const got = new Map<string, Promise<any>>();   // online versions fetched while this sheet is open (only after choosing Online)
  let text = '', name = '', run = 0;
  let pre: HTMLElement;
  async function show() {
    const my = ++run;
    if (!canOnline) where = 'local';
    let o;
    try {
      if (where === 'online') {
        const id = ref ? 'm:' + ref.key : 'pl:' + code;
        if (!got.has(id)) { out = tx('Loading…'); got.set(id, ref ? window.PPX.onlineMap(ref.key, ref.k) : window.PPX.onlinePlaylist(code)); }
        name = (ref ? ref.key.replace(/^s\//, '').replace(/\.json$/, '') : 'playlist-' + code) + '-online';
        o = await got.get(id)!.catch(e => { got.delete(id); throw e; });
        if (o?.songs) o = { ...o, songs: secretKeys(o.songs) };
        if (my !== run) return;
      } else if (p) { o = view === 'map' ? mapJSON(rec(p)) : view === 'rec' ? rec(p) : summary(p); name = slug(p.title || 'piece') + '-' + view; }
      else if (sel === 'all') { o = Object.fromEntries(lsKeys.map(k => [k, lsVal(k)])); name = 'settings'; }
      else { const k = sel.slice(2); o = lsVal(k); if (code && o?.songs) o = { ...o, _atTime: isoOf(o._at), songs: secretKeys(o.songs) }; name = code ? 'playlist-' + code + '-local' : k.replace(/^pp\./, ''); }
      out = text = JSON.stringify(o ?? null, null, 2);
    } catch (e: any) { if (my === run) { text = ''; out = tx('Could not load the version online: {message}', { message: e.message }); } }
  }
  async function copy() {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast(tx('Copied.')); }
    catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); toast(tx('Selected. Copy it with your keyboard or menu.')); }
  }
  function save() { if (!text) return; const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  onMount(() => { show(); });
</script>
<div class="row" style="gap:6px;flex-wrap:wrap">
  <select id="inspSel" aria-label={tx('Show')} bind:value={sel} onchange={() => { where = 'local'; show(); }}>{#each groups as [label, opts] (label)}<optgroup {label}>{#each opts as [v, l] (v)}<option value={v}>{l}</option>{/each}</optgroup>{/each}</select>
  <select id="inspWhere" aria-label={tx('Version')} hidden={!canOnline} bind:value={where} onchange={show}><option value="local">{tx('On this device')}</option><option value="online">{tx('Online')}</option></select>
  <select id="inspView" aria-label={tx('View')} hidden={!p || where === 'online'} bind:value={view} onchange={show}><option value="sum">{tx('Summary')}</option><option value="rec">{tx('Stored record')}</option><option value="map">{tx('map.json')}</option></select></div>
<pre class="insp" bind:this={pre} style="font-size:.75rem;line-height:1.35;max-height:55vh;overflow:auto;white-space:pre-wrap;word-break:break-all;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;margin:0;user-select:text">{out}</pre>
<div class="row" style="gap:6px"><button class="btn" type="button" onclick={copy}>{tx('Copy')}</button><button class="btn" type="button" onclick={save}>{tx('Download')}</button></div>
<span class="muted small">{tx('Online versions are loaded only when you pick Online. Dates have their local time next to them. R2 keys, playlist passwords and song keys are left out.')}</span>
