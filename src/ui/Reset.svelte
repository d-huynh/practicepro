<!-- Settings › Reset to defaults (Dan 2026-12-23): each group of settings, or all of them. -->
<script lang="ts">
  import { now, refresh } from './state.svelte';
  // What the resets on this sheet changed, for Undo.
  let was = $state.raw<Record<string, any> | null>(null);
  const rows = $derived(now(() => resetGroups().map(([g, title, sub]) => ({ g, title, sub, keys: PPS.changed(g) as string[] })).filter(r => r.keys.length)));
  async function go(keys: string[]) { const w = PPS.reset(keys); await applySettings(); was = { ...was, ...w }; refresh(); toast(tx('Back to the defaults.')); }
  async function undo() { PPS.restore(was); await applySettings(); was = null; refresh(); }
</script>
{#if !rows.length}<p style="margin:0">{tx('All settings are at their defaults.')}</p>{/if}
{#each rows as r (r.g)}
  <div class="opt" data-group={r.g}><div><b>{r.title}</b><span class="muted">{r.sub}</span><span class="muted">{' · ' + txn('{n} changed', r.keys.length)}</span></div>
    <button class="btn" type="button" aria-label={tx('Reset: {name}', { name: r.title })} onclick={() => go(r.keys)}>{tx('Reset')}</button></div>
{/each}
<p class="muted small" style="margin:0">{tx('Your language, your voices, songs, playlists and online storage stay as they are.')}</p>
<div class="actions">
  {#if was}<button class="btn" type="button" id="resetUndo" onclick={undo}>{tx('Undo')}</button>{/if}
  {#if rows.length}<button class="btn primary" type="button" id="resetAll" onclick={() => go(PPS.changed())}>{tx('Reset all settings')}</button>{/if}</div>
