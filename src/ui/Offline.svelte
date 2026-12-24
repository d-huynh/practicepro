<!-- Per voice part: keep a copy on the device (for rehearsals without internet), or stream it when played. -->
<script lang="ts">
  let { tracks, keep }: { tracks: { t: Track; size?: number; saved: boolean }[]; keep: (t: Track, on: boolean) => Promise<void> } = $props();
  const rows = $state(tracks.map(x => ({ saved: x.saved, busy: '' })));
  async function set(i: number, el: HTMLInputElement) {
    const on = el.checked, r = rows[i]; r.busy = on ? 'save' : 'remove';
    try { await keep(tracks[i].t, on); r.saved = on; } catch (e: any) { el.checked = !on; toast(tx('Could not save: {message}', { message: e.message }), 5000); }
    r.busy = ''; window.PP.checkMissing(); if (!piece) renderLibrary();
  }
</script>
<div class="alist">
  {#each tracks as { t, size }, i (t.id)}
    <label class="opt" for={'off-' + t.id} style="cursor:pointer"><div><b>{trackLabel(t)}</b><span class="muted">{rows[i].busy === 'save' ? tx('Saving…') : [size ? fmtSize(size) : null, rows[i].saved ? tx('Saved on this device') : tx('Plays from the internet')].filter(Boolean).join(' · ')}</span></div><input type="checkbox" id={'off-' + t.id} checked={rows[i].saved} disabled={!!rows[i].busy} onchange={e => set(i, e.currentTarget)}></label>
  {/each}</div>
<p class="muted small" style="margin:0">{tx('Parts play from the internet when you start them. Tick a part to keep it on this device, so it also plays without a connection.')}</p>
