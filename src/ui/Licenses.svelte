<!-- Open source licenses, from the bottom of the library. The list comes from tools/licenses.mjs; the build writes it as
     licenses.json, which is part of the offline copy. -->
<script lang="ts">
  type Lib = { name: string; url: string; license: string; use: string; notes?: string; texts: number[] };
  const got: Promise<{ list: Lib[]; texts: string[] }> = fetch('licenses.json').then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
</script>
<p class="small" style="margin:0">{tx('PracticePro is built with the work of these open source projects. Tap one to read its license.')}</p>
{#await got then { list, texts }}
  <div>{#each list as l (l.name)}
    <details class="lic"><summary><b>{l.name}</b><span class="muted small">{tx(l.use)} · {l.license}</span></summary>
      <a class="small" href={l.url} target="_blank" rel="noopener">{tx('Project page')}</a>
      {#if l.notes}<pre>{l.notes}</pre>{/if}
      {#each l.texts as i}<pre>{texts[i]}</pre>{/each}
    </details>
  {/each}</div>
{:catch}<p class="small">{tx('The licenses could not be loaded.')}</p>{/await}
