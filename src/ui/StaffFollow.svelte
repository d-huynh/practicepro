<!-- Follow the singer's own staff on PDF points that have staves. compact: in Viewing options, with a short explanation. -->
<script lang="ts">
  import OptCheck from './OptCheck.svelte';
  import { now, refresh } from './state.svelte';
  let { compact }: { compact?: boolean } = $props();
  const set = (on: boolean) => { ls.set('staffFollow', on); if (piece) { highlight(true); compTick(nowMs(), true); } refresh(); };
</script>
<OptCheck id="staffFollow" icon="myStaff" title={tx('Follow my staff')} checked={now(() => ls.get('staffFollow'))}
  sub={tx('Scroll to my voice’s staff in the score') + (compact ? '' : '. ' + tx('Works on score points whose staves were set in Edit. The staff of your voice part gets a thin outline. Other points follow as usual.'))} onchange={set} />
