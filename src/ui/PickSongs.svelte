<!-- Songs to tick, for Backup, Restore and Manage songs: one row per song, which opens to its files. There can be thousands, so
     only the rows in view are drawn; every row has the same height. byFile: a ticked file doesn't tick its song (deleting a file
     leaves the song); otherwise a song can't go without being ticked itself. plain: songs only, without their files. -->
<script lang="ts">
  import type { PickRow, Picks } from './rows.svelte';
  import { finds } from './find';
  let { rows, picks = $bindable(), byFile = false, plain = false, sort: first = 'size' }: { rows: PickRow[]; picks: Picks; byFile?: boolean; plain?: boolean; sort?: string } = $props();
  const H = 54;
  let find = $state(''), sort = $state(first), only = $state('all'), open = $state.raw(new Set<string>());
  const older = rows.some(r => r.older), here = rows.some(r => r.only) && rows.some(r => !r.only);
  const songs = $derived.by(() => {
    const has = finds(find), out = rows.filter(r => (only === 'all' || (only === 'older' ? r.older : only === 'here' ? r.only : only === 'online' ? !r.only : false)) && has(r.title + ' ' + (r.about || '')));
    return out.sort(sort === 'name' ? (a, b) => a.title.localeCompare(b.title, PPI.locale, { numeric: true, sensitivity: 'base' }) : sort === 'used' ? (a, b) => b.used - a.used : sort === 'old' ? (a, b) => a.used - b.used : (a, b) => b.size - a.size);
  });
  const lines = $derived(songs.flatMap(r => [{ r, f: null as PickRow['files'][0] | null }, ...(open.has(r.id) ? r.files.map(f => ({ r, f })) : [])]));
  const stateOf = (r: PickRow) => { const k = picks.get(r.id); return !k || (!k.song && !k.files.size) ? 0 : k.song && k.files.size >= r.files.length ? 2 : 1; };
  const allOn = $derived(songs.length > 0 && songs.every(r => stateOf(r) === 2)), someOn = $derived(songs.some(r => stateOf(r)));
  const whole = (r: PickRow) => ({ song: true, files: new Set(r.files.map(f => f.id)) });
  function setSongs(l: PickRow[], on: boolean) { const m = new Map(picks); for (const r of l) if (on) m.set(r.id, whole(r)); else m.delete(r.id); picks = m; }
  function setFile(r: PickRow, id: string, on: boolean) {
    const k = picks.get(r.id), files = new Set(k?.files); if (on) files.add(id); else files.delete(id);
    const m = new Map(picks), song = byFile ? !!k?.song && on : on || !!k?.song;
    if (song || files.size) m.set(r.id, { song, files }); else m.delete(r.id); picks = m;
  }
  function toggle(id: string) { const s = new Set(open); if (!s.delete(id)) s.add(id); open = s; }
  // The part of the list in view. The sheet scrolls, not the list.
  let from = $state(0), to = $state(20), box: HTMLElement;
  function look() { const p = box.closest('.sheet-panel')!.getBoundingClientRect(), y = p.top - box.getBoundingClientRect().top; from = Math.max(0, Math.floor(y / H) - 6); to = Math.ceil((y + p.height) / H) + 6; }
  function watch(el: HTMLElement) {
    box = el; const p = el.closest('.sheet-panel')!; look();
    p.addEventListener('scroll', look, { passive: true }); const ro = new ResizeObserver(look); ro.observe(p); ro.observe(el);
    return () => { p.removeEventListener('scroll', look); ro.disconnect(); };
  }
  const date = (t: number) => t ? PPI.date(t) : '';
  const about = (r: PickRow) => [fmtSize(r.size), sort === 'used' || sort === 'old' ? date(r.used) : null, r.older ? tx('older version') : null, r.only ? tx('only on this device') : null].filter(Boolean).join(' · ');
</script>
<div class="libtools">
  <input type="search" placeholder={tx('Search')} aria-label={tx('Search the songs')} title={tx('Find songs by name')} bind:value={find}>
  <select class="pk-sort" aria-label={tx('Order')} title={tx('Order of the list')} bind:value={sort}><option value="size">{tx('Size')}</option><option value="name">{tx('Name')}</option><option value="used">{tx('Last used')}</option><option value="old">{tx('Not used for longest')}</option></select>
  {#if older || here}<select class={['pk-only', { on: only !== 'all' }]} aria-label={tx('Filter')} title={tx('Show only some of the songs')} bind:value={only}><option value="all">{tx('All songs')}</option>{#if older}<option value="older">{tx('Older versions')}</option>{/if}{#if here}<option value="here">{tx('Only on this device')}</option><option value="online">{tx('Also online')}</option>{/if}</select>{/if}
</div>
<label class="pk-all"><input type="checkbox" checked={allOn} indeterminate={someOn && !allOn} disabled={!songs.length} onchange={e => setSongs(songs, e.currentTarget.checked)}>{find || only !== 'all' ? txn('All {n} songs shown', songs.length) : txn('All {n} songs', songs.length)}</label>
<div class="pk-list" role="list" style:height="{lines.length * H}px" {@attach watch}>
  {#each lines.slice(from, to) as { r, f }, i (r.id + '/' + (f?.id || ''))}
    <div class={['pk-row', { file: f }]} role="listitem" style:top="{(from + i) * H}px" style:height="{H}px">
      {#if f}<label><input type="checkbox" checked={picks.get(r.id)?.files.has(f.id) || false} onchange={e => setFile(r, f.id, e.currentTarget.checked)}><span class="pk-t"><span>{f.name}</span><span class="muted small">{fmtSize(f.size)}</span></span></label>
      {:else}{const s = $derived(stateOf(r))}<label><input type="checkbox" checked={s === 2} indeterminate={s === 1} onchange={e => setSongs([r], e.currentTarget.checked)}><span class="pk-t"><b>{r.title}</b><span class="muted small">{about(r)}</span></span></label>
        {#if !plain && r.files.length}<button class="pl-ib" type="button" title={tx('Show the files of this song')} aria-label={tx('Files of “{title}”', { title: r.title })} aria-expanded={open.has(r.id)} onclick={() => toggle(r.id)}><span class="pk-chev" aria-hidden="true">›</span></button>{/if}{/if}
    </div>
  {/each}
</div>
{#if !songs.length}<p class="muted" style="margin:0">{tx('Nothing found.')}</p>{/if}
