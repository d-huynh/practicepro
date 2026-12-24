<!-- What's new: a message on top of the library that unfolds (Dan 2026-12-23). It is folded at every start, a line of text;
     nothing is stored (Dan 2026-12-24). To announce something else: another title and body.
     Its controls are the real settings, so Settings and the playback sheet show the same values. -->
<script lang="ts">
  import ScrollOpt from './ScrollOpt.svelte';
  import Sideways from './Sideways.svelte';
  import Speed from './Speed.svelte';
</script>
<summary>{tx('New experimental scrolling settings')}</summary>
<div class="news-body">
  <span class="muted small">{tx('Try them out: they apply to all your songs. Scrolling along and drifting work while the music plays and the score is zoomed in.')}</span>
  <div class="field"><ScrollOpt pre="news-" k="staffFollow" title={tx('Follow my staff')} sub={tx('Scroll to my voice’s staff in the score')} /><Sideways pre="news-" /></div>
  <Speed />
  <span class="muted small">{tx('You can also change them later in Settings.')}</span></div>
