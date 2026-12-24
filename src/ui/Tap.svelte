<!-- To-do 65: what a tap on a line, a point or a section does while the music is paused (kept on this device). -->
<script lang="ts">
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
</script>
<div class="field"><span class="lbl2">{tx('Tapping a line or point')}</span>
  <Segment class="wrap" label={tx('Tapping a line or point')} items={[[false, tx('Tap to play')], [true, tx('Tap moves only')]]} value={now(() => !!ls.get('tapMove'))} onpick={v => { ls.set('tapMove', v); refresh(); }} />
  <span class="muted small">{tx('While paused, “Tap moves only” just goes there without playing. While playing, a tap always jumps and keeps playing.')}</span></div>
