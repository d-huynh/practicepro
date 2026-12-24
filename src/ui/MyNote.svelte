<!-- The singer's own note (piece.myNote, Dan 2026-12-24): stays on this device, never in exports, uploads or versions. -->
<script lang="ts">
  const p = piece;
  let open = $state(!!p.myNote), ta: HTMLTextAreaElement;
  function write() { const v = ta.value; if (v.trim()) p.myNote = v; else delete p.myNote; noteCue(); savePiece(); }
  function add() { open = true; UI.flushSync(); ta.focus(); }
</script>
<div class="field"><button class="btn" type="button" hidden={open} onclick={add}>{tx('+ My note')}</button>
  <section class="info-sect" hidden={!open}><h3>{tx('My note')}</h3><textarea id="myNote" rows="3" maxlength="4000" aria-label={tx('My note')} style="min-height:0;font-family:var(--f-ui)" bind:this={ta} value={p.myNote || ''} oninput={write}></textarea><span class="muted small">{tx('Only you see this. It stays on this device.')}</span></section></div>
