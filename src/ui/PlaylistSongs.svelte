<!-- Songs of a playlist made on this device: order (↑ ↓), remove (✕), and add any piece from the library. -->
<script lang="ts">
  let { ids: first, all, notes = {}, save, edit }: { ids: string[]; all: Piece[]; notes?: Record<string, string>; save: (ids: string[]) => void; edit: (pid: string, title: string) => void } = $props();
  const byId = new Map(all.map(p => [p.id, p])), title = (id: string) => byId.get(id)!.title || tx('Untitled');
  let ids = $state.raw(first.filter(x => byId.has(x)));
  const rest = $derived(all.filter(p => !ids.includes(p.id)).sort((a, b) => (a.title || '').localeCompare(b.title || '')));
  const set = (l: string[]) => { ids = l; save(l); };
  const move = (i: number, d: number) => { const l = ids.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; set(l); };
</script>
<div class="alist"><span class="lbl2">{tx('In the playlist')}</span>
  {#each ids as id, i (id)}
    <div class="opt"><div><b>{(i + 1) + '. ' + title(id)}</b>{#if notes[id]}<span class="pl-snote">{notes[id]}</span>{/if}</div><button class="btn icon" type="button" aria-label={tx('Note for {title}', { title: title(id) })} onclick={() => edit(id, title(id))}>✎</button><button class="btn icon" type="button" aria-label={tx('Move up')} disabled={i === 0} onclick={() => move(i, -1)}>↑</button><button class="btn icon" type="button" aria-label={tx('Move down')} disabled={i === ids.length - 1} onclick={() => move(i, 1)}>↓</button><button class="btn icon" type="button" aria-label={tx('Remove {title}', { title: title(id) })} onclick={() => set(ids.filter(y => y !== id))}>✕</button></div>
  {:else}<p class="muted" style="margin:0">{tx('No songs yet.')}</p>{/each}
  {#if rest.length}<span class="lbl2" style="margin-top:10px">{tx('Add from this device')}</span>{/if}
  {#each rest as p (p.id)}<button class="opt" type="button" style="text-align:left;background:var(--surface);width:100%" onclick={() => set([...ids, p.id])}><div><b>{p.title || tx('Untitled')}</b>{#if p.part}<span class="muted">{p.part}</span>{/if}</div><span aria-hidden="true">+</span></button>{/each}</div>
<button class="btn primary" onclick={closeSheet}>{tx('Done')}</button>
