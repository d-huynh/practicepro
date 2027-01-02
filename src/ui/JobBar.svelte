<!-- Backups and restores, above the library: how far they are, how they ended. They go on while you use the app. -->
<script lang="ts">
  import { jobs, type Job } from './rows.svelte';
  import { now, refresh } from './state.svelte';
  // A restore that was cut off, because the app was closed for example.
  const left = $derived(now(() => ls.get('restoreLeft'))), busy = $derived(jobs.list.some(j => j.kind === 'restore'));
  const head = (j: Job) => {
    const b = j.kind === 'backup';
    return { wait: b ? tx('Backup: waiting') : tx('Restoring: waiting'), run: b ? tx('Backing up…') : tx('Restoring…'), ready: tx('The backup is ready. Save it now.'), done: b ? tx('Backup saved') : tx('Backup restored'), failed: b ? tx('The backup failed') : tx('Restoring failed'), stopped: b ? tx('Backup stopped') : tx('Restoring stopped') }[j.state];
  };
  const pc = (j: Job) => Math.min(100, Math.floor(j.done / Math.max(1, j.total) * 100));
  function forget() { localStorage.removeItem('pp.restoreLeft'); refresh(); }
  function drop(j: Job) { dropJob(j); if (j.kind === 'restore') forget(); }
</script>
{#each jobs.list as j (j)}
  <div class={['note job', j.state]}><div class="job-t"><b>{head(j)}</b>{#if j.state === 'run'}<span class="muted small">{pc(j)} %{j.now ? ' · ' + j.now : ''}</span>{/if}
    {#each j.state === 'run' ? [] : j.text as t}<span class="small">{t}</span>{/each}</div>
    {#if j.state === 'run' || j.state === 'wait'}<button class="btn" type="button" title={tx('Stop this')} disabled={j.off.signal.aborted} onclick={() => stopJob(j)}>{tx('Cancel')}</button>
    {:else}{#if j.action}<button class="btn primary" type="button" onclick={() => j.action!.go()}>{j.action.text}</button>{/if}<button class="btn icon" type="button" title={tx('Hide this message')} aria-label={tx('Close')} onclick={() => drop(j)}>✕</button>{/if}
    {#if j.state === 'run'}<progress max="100" value={pc(j)} aria-label={head(j)}></progress>{/if}</div>
{/each}
{#if left && !busy}<div class="note job"><div class="job-t"><b>{tx('A restore was cut off')}</b><span class="small">{tx('{n} of {of} songs of “{name}” are done. Pick the same file to go on.', left)}</span></div>
  <button class="btn primary" type="button" onclick={() => pickBackup(left.mode)}>{tx('Go on…')}</button><button class="btn icon" type="button" title={tx('Hide this message')} aria-label={tx('Close')} onclick={forget}>✕</button></div>{/if}
