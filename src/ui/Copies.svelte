<!-- Copies and playlists: in the Info sheet under "Edit details". -->
<script lang="ts">
  import Confirm from './Confirm.svelte';
  const id = piece.id, origin = playlistOrigin(piece);
  let old = $state(false);
  idb.get('media', oldId(id)).then(m => { old = !!m?.record; }).catch(() => {});
  async function open(made: Promise<Piece | null>) { const c = await made; if (!c) return; closeSheet(); toast(tx('Made “{title}”.', { title: c.title })); goLibrary(); await openPiece(c.id); }
</script>
<button class="btn" onclick={() => open(duplicatePiece(id))}>{tx('Duplicate this piece')}</button>
<button class="btn" hidden={!old} onclick={() => open(restoreOld(id))}>{tx('Copy of the earlier version (before 22 Dec)')}</button>
{#if origin}
  <Confirm text={tx('Use this copy as the playlist’s version')} title={tx('Replace the playlist’s version?')} sub={tx('“{title}” on this device gets this copy’s content, and this copy is removed.', { title: origin.title || tx('Untitled') })} yes={tx('Replace')} go={() => replaceOrigin(origin)} />
{/if}
