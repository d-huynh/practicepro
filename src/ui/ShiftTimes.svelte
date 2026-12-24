<!-- Moves this time and every later one by the same amount: shiftTimes() in 16-timings.ts. -->
<script lang="ts">
  let { from, n }: { from: Anchor; n: number } = $props();
  let amount = $state('');
  function typed() {
    const m = amount.trim().replace(',', '.').replace(/^[−–]/, '-').match(/^([+-]?)(.+)$/), ms = m ? typedMs(m[2]) : null;
    if (ms == null) return toast(tx('Type seconds like -1 or +0.5.'));
    shiftTimes(from, m![1] === '-' ? -ms : ms);
  }
</script>
<p class="muted small" style="margin:0">{txn('Moves {n} timings, from this one ({time}) on, by the same amount. Untimed lines stay untimed.', n, { time: fmt(from.t, true) })}</p>
<div class="row" style="display:flex;gap:8px;flex-wrap:wrap">{#each [-1000, -500, -100, 100, 500, 1000] as d (d)}<button type="button" class="btn" onclick={() => shiftTimes(from, d)}>{(d > 0 ? '+' : '−') + Math.abs(d) / 1000 + ' s'}</button>{/each}</div>
<div class="field"><label for="shAmt">{tx('Other amount (seconds)')}</label><div class="row" style="display:flex;gap:8px;align-items:center"><input type="text" id="shAmt" autocomplete="off" placeholder="-1.5" style="width:6em" bind:value={amount} onkeydown={e => { if (e.key === 'Enter') typed(); }}><button type="button" class="btn primary" onclick={typed}>{tx('Shift')}</button></div></div>
