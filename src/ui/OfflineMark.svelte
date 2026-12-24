<!-- Right end of a track's row, for songs from a playlist: "Offline" when the track is on this device (a tap opens the
     sheet where it can be removed again), else a button that downloads it. -->
<script lang="ts">
  let { s }: { s: { id: string; label: string; offline?: boolean } } = $props();
  let saved = $derived(!!s.offline), busy = $state(false);
  const p = piece;
  async function save() {
    busy = true; let ok = false;
    try { await window.PPX.saveAudio(p.id, new Set([s.id])); ok = true; } catch (e: any) { toast(tx('Could not save: {message}', { message: e.message }), 5000); }
    if (piece === p) await checkMissing();
    busy = false; saved = ok;
  }
</script>
<button type="button" class={['trkoff', { saved }]} disabled={busy} title={saved ? tx('Saved on this device') : tx('Download')} aria-label={saved ? tx('{track}: saved on this device. Change', { track: s.label }) : tx('Download {track} to this device', { track: s.label })}
  onclick={() => saved ? window.PPX.offlineSheet(p.id) : save()}>{#if busy}{tx('Saving…')}{:else if saved}
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>{tx('Offline')}
  {:else}<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>{/if}</button>
