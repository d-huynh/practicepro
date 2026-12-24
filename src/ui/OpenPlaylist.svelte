<!-- "Playlists" in the library: make one, or open one with its code or link. open: gives what is wrong with the code. -->
<script lang="ts">
  let { open, create }: { open: (text: string) => Promise<string | undefined>; create: () => void } = $props();
  let text = $state(''), error = $state('');
  async function go() { error = await open(text) || ''; }
</script>
<div class="opt"><div><b>{tx('Your own playlist')}</b><span class="muted">{tx('Made from pieces on this device. Nothing is uploaded.')}</span></div><button class="btn" onclick={create}>{tx('New playlist…')}</button></div>
<span class="lbl2" style="margin-top:6px">{tx('Open a playlist')}</span>
<div class="field"><label for="plCode">{tx('Playlist code or link')}</label><input type="text" id="plCode" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder={tx('e.g. advent-choir-k7f3qm, or a link')} style="font-size:1.15rem;letter-spacing:.05em" bind:value={text} onkeydown={e => { if (e.key === 'Enter') go(); }}><span class="small" style="color:var(--danger)">{error}</span></div>
<button class="btn primary" onclick={go}>{tx('Open')}</button>
<p class="muted small" style="margin:0">{tx('Your director or section leader gives you the code. Playlists are private: only people with the code can open them.')}</p>
