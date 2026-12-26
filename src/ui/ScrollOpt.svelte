<!-- A scrolling setting as a row. pre: start of the id, because the message in the library (News.svelte) can be on the page
     together with Settings. -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  import type { IconName } from './icons';
  let { k, icon, title, sub, pre = 'opt-', then }: { k: string; icon?: IconName; title: string; sub: string; pre?: string; then?: () => unknown } = $props();
</script>
<OptCheck id={pre + k} {icon} {title} {sub} checked={now(() => ls.get(k))} onchange={on => { ls.set(k, on); then?.(); refresh(); }} />
