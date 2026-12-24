<!-- A scrolling setting as a row. pre: start of the id, because the message in the library (News.svelte) can be on the page
     together with Settings. -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  let { k, title, sub, pre = 'opt-' }: { k: string; title: string; sub: string; pre?: string } = $props();
</script>
<OptCheck id={pre + k} {title} {sub} checked={now(() => ls.get(k))} onchange={on => { ls.set(k, on); refresh(); }} />
