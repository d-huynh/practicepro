<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
</script>
<OptCheck id="pageStop" icon="pageStop" title={tx('Don’t scroll past the end of the page')} checked={now(() => ls.get('pageStop'))} onchange={on => { ls.set('pageStop', on); refresh(); }} />
