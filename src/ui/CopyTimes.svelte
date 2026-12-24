<!-- Copies the timings of another section to this one (tgt). all: every section; src: the one to start with. -->
<script lang="ts">
  let { all, tgt, src: first }: { all: TextSection[]; tgt: TextSection; src: TextSection } = $props();
  const srcs = all.filter(b => b !== tgt && b.src.length), name = sectionNamer(all), tname = name(tgt), own = tgt.src.length ? tgt.src[0].t : null, parts = editFor;
  let src = $state.raw(first), start = $state(fmtTs(own ?? nowMs()));
  const snip = (b: TextSection) => (model.lines[b.lines[0]] || '').slice(model.prefixEnd[b.lines[0]] || 0).trim().slice(0, 40);
  const note = $derived.by(() => {
    const more = src.lines.length - tgt.lines.length;
    return tx('Keeps the gaps between the lines of {name} and moves them to start at this time. Line 1 goes to line 1, line 2 to line 2, and so on.', { name: name(src) })
      + (more > 0 ? ' ' + txn('{name} has {n} more lines; those are left out.', more, { name: name(src) }) : more < 0 ? ' ' + txn('{name} has {n} more lines; they stay without a time.', -more, { name: tname }) : '')
      + (tgt.src.length ? ' ' + (parts ? tx('The times {name} has now for {parts} are replaced.', { name: tname, parts: partsLabel(parts) }) : tx('The times {name} has now are replaced.', { name: tname })) : '');
  });
  function copy() { const ms = typedMs(start.trim()); if (ms == null) return toast(tx('Type a start time like 1:23 or 1:23.4.')); if (copyTimings(src, tgt, ms)) closeSheet(); }
</script>
<div class="field"><span class="lbl2">{tx('Copy from')}</span>
  <div class="col" style="display:flex;flex-direction:column;gap:6px">
    {#each srcs as b}<button type="button" class={['opt', { sel: b === src }]} style="text-align:left;background:var(--surface);width:100%" onclick={() => { src = b; }}><span class="check"></span><div><b>{name(b)}</b><span class="muted small" style="display:block">{fmt(b.src[0].t, true) + ' · ' + txn('{n} lines', b.lines.length) + (snip(b) ? ' · ' + snip(b) : '')}</span></div></button>{/each}</div></div>
<div class="field"><label for="cpStart">{tx('Start {nm} at', { nm: tname })}</label><div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="text" id="cpStart" autocomplete="off" style="width:7em" bind:value={start}><button type="button" class="btn" onclick={() => { start = fmtTs(nowMs()); }}>{tx('Now')}</button>{#if own != null}<button type="button" class="btn" onclick={() => { start = fmtTs(own); }}>{tx('Its own ({time})', { time: fmt(own, true) })}</button>{/if}</div><span class="muted small">{note}</span></div>
<button class="btn primary" onclick={copy}>{tx('Copy timings')}</button>
