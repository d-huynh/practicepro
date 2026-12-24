<!-- A new playlist on this device. -->
<script lang="ts">
  import { focusSoon } from './focus';
  let { create }: { create: (title: string) => void } = $props();
  let title = $state('');
  const go = () => { if (title.trim()) create(title.trim()); else toast(tx('Give the playlist a name.')); };
</script>
<div class="field"><label for="lplTitle">{tx('Playlist name')}</label><input type="text" id="lplTitle" placeholder={tx('Christmas concert')} bind:value={title} onkeydown={e => { if (e.key === 'Enter') go(); }} {@attach focusSoon}></div>
<button class="btn primary" onclick={go}>{tx('Create')}</button>
<p class="muted small" style="margin:0">{tx('The playlist stays on this device. Nothing is uploaded. To share it, upload it later in Online storage.')}</p>
