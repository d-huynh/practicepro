<!-- The text filled in from the PDF, shown before anything changes. Lines of a text that was there can get another bar here. See 23l-fill-text.ts. -->
<script lang="ts">
  let plan = $state<FillPlan | null>(null), at = $state([0, 1]), error = $state(''), busy = $state(false), only = $state(false);
  fillPlan((i, of) => { at = [i, of]; }).then(p => { plan = p; if (!p) closeSheet(); }, e => { error = e.message || String(e); });
  const max = barLine(viewsOf(piece).sv!.score).at(-1)?.num || 0, name = (r: FillRow) => labelDisp(lineKind(r.text)?.name || '') || r.text;
  const lines = $derived((plan?.rows || []).filter(r => r.kind === 'line')), open = $derived(lines.filter(r => r.state === 'check' || r.state === 'none')), added = $derived((plan?.rows || []).some(r => r.add));
  const some = $derived(!!plan && (plan.fresh ? plan.rows.length > 0 : added || lines.some(r => rowMarks(r).length > 0)));
  const shown = $derived((plan?.rows || []).filter(r => !only || !open.length || r.kind === 'label' || open.includes(r)));
  function setBar(r: FillRow, v: string) { const n = parseInt(v, 10); r.bar = v.trim() === '' || !(n >= 0 && n <= max) ? null : n; }
  // The words with the bar numbers between them; the one a line starts with stands in front of it.
  function parts(r: FillRow) { const out: { s: string; n?: number }[] = []; let at = 0; for (const m of rowMarks(r)) { if (m.ch === (r.from || 0) && r.state !== 'had') continue; out.push({ s: r.text.slice(at, m.ch) }, { s: '', n: m.n }); at = m.ch; } out.push({ s: r.text.slice(at) }); return out; }
  async function go() { busy = true; const p = $state.snapshot(plan) as FillPlan; closeSheet(); await applyFill(p); }
</script>
{#if error}<p>{tx('Could not read the page: {error}', { error })}</p>
{:else if !plan}<p class="muted" role="status">{tx('Reading page {n} of {m}…', { n: at[0] + 1, m: at[1] })}</p>
{:else}
  {#each plan.notes as n}<p class="small" style="margin:0">{n}</p>{/each}
  {#if plan.rows.length}
    {#if !plan.fresh}
      <p class="small" style="margin:0">{tx('Your words stay as they are. {a} of {b} lines have their bar.', { a: lines.length - open.length, b: lines.length })}{#if open.length}{' ' + tx('Check the framed numbers, or leave them empty.')}{/if}</p>
      {#if open.length && open.length < lines.length}<label class="small"><input type="checkbox" bind:checked={only}> {txn('Show only the {n} lines to check', open.length)}</label>{/if}
    {:else}<p class="small muted" style="margin:0">{tx('The number in front is the first bar of a line. The others stand where their bar begins. You can change everything in the text afterwards.')}</p>{/if}
    <div class="fillrows">
      {#each shown as r}
        <div class={['fillrow', r.kind, r.state, { add: r.add }]}>
          {#if r.kind !== 'line' || plan.fresh || r.state === 'had' || r.add}<span class="num">{r.kind === 'line' && r.bar != null ? '#' + r.bar : ''}</span>
          {:else}<input type="number" inputmode="numeric" min="0" {max} placeholder="–" aria-label={tx('Bar of “{line}”', { line: r.text })} title={tx('The bar where this line starts')} value={r.bar} oninput={e => setBar(r, e.currentTarget.value)}>{/if}
          <span data-new={tx('new')}>{#if r.tag}<b class="pchip" data-p={partsOf(r.tag) || 'all'}>{r.tag}</b>{' '}{/if}{#if r.kind === 'label'}{name(r)}{:else if r.text}{#each parts(r) as p}{#if p.n != null}<b class="bn">#{p.n}</b>{:else}{p.s}{/if}{/each}{:else if r.kind === 'line'}—{/if}</span>
        </div>
      {/each}
    </div>
  {/if}
  <div class="actions"><button class="btn" type="button" onclick={closeSheet}>{tx('Cancel')}</button>{#if some}<button class="btn primary" type="button" disabled={busy} onclick={go}>{plan.fresh ? tx('Fill in the text') : tx('Add bar numbers')}</button>{/if}</div>
{/if}
