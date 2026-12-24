<!-- Piece ⋮ menu › Add to playlist…: tick the playlists made on this device that should have it. -->
<script lang="ts">
  let { title, lists, toggle, create }: { title: string; lists: { id: string; title: string; n: number; on: boolean }[]; toggle: (id: string, on: boolean) => void; create: () => void } = $props();
  const rows = $state(lists);
  const tap = (x: (typeof rows)[0]) => { x.on = !x.on; x.n += x.on ? 1 : -1; toggle(x.id, x.on); };
</script>
<p class="muted" style="margin:0">{title}</p>
<div class="alist">{#each rows as x (x.id)}<button class={['opt', { sel: x.on }]} type="button" style="text-align:left;background:var(--surface);width:100%" onclick={() => tap(x)}><span class="check" aria-hidden="true"></span><div><b>{x.title}</b><span class="muted">{txn('{n} songs', x.n)}</span></div></button>{/each}</div>
<button class="btn" onclick={create}>{tx('New playlist…')}</button><button class="btn primary" onclick={closeSheet}>{tx('Done')}</button>
