<!-- The highlights on the score: a preview, and folded below it what can be changed (Dan 2026-12-29). How strong the marks on the score are and how softly they end (Dan 2026-12-25). 100% is the look the colour scheme gives
     them; theme.js passes the numbers on to app.css. The sample shows them, because the sheet covers the score. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import OptCheck from './OptCheck.svelte';
  import More from './More.svelte';
  import Range from './Range.svelte';
  import Segment from './Segment.svelte';
  import { now, refresh } from './state.svelte';
  const T = window.PPTheme, KEYS: string[] = T.marks;
  const get = (k: string): number => now(() => ls.get(k));
  const set = (k: string, v: number) => { T.set(k, v); refresh(); };
  const reset = () => { PPS.reset(KEYS); T.apply(); refresh(); };
  const whole = (on: boolean) => { ls.set('lyrSystem', on); if (piece) { highlight(true); compTick(nowMs(), true); } refresh(); };
  const pct = (n: number) => (n / 100).toLocaleString(PPI.locale, { style: 'percent' });
  const same = $derived(now(() => KEYS.every(k => !PPS.changed().includes(k))));
</script>
{#snippet slide(k: string, label: string, max: number, step: number, text = pct(get(k)), min = 0)}
  <div><label for={'opt-' + k} class="small">{label}</label><Range id={'opt-' + k} {min} {max} {step} value={get(k)} {text} oninput={v => set(k, v)} /></div>
{/snippet}
<div class="hlgroup"><span class="lbl2">{tx('Score highlight')}</span>
<div class="hlsample" aria-hidden="true">
  <div class="staffhl"></div><div class="lyhl tri"></div><div class="barhl"></div><div class="marker"></div>
  <i class="lines"></i><span>{tx('When the morning comes')}</span>
</div>
<More k="highlights" title={tx('Adjust the highlight')}>
<!-- Highlighter bands (default) or a light accent tint on the staff (Dan 2026-12-19). -->
<div class="field"><Segment pics="highlight" label={tx('Score highlight')} items={[['deep', tx('Highlighter')], ['tint', tx('Tinted')]]} value={now(() => T.get('hlStyle'))} onpick={v => { T.set('hlStyle', v); refresh(); }} />
  <span class="muted small">{tx('How your staff and the next point are marked on the score. Highlighter: a band in the highlight colour. Tinted: a light tint of the theme colour.')}</span></div>
<OptCheck id="lyrSystem" icon="words" title={tx('Light up all words of the system')} sub={tx('Your words in the whole system light up at once. Off: only the words at the current point, up to the next one.')} checked={now(() => ls.get('lyrSystem'))} onchange={whole} />
<div class="field"><span class="lbl2 ic"><Icon k="opacity" />{tx('Opacity')}</span>
  {@render slide('hlStaff', tx('My staff'), 200, 5)}
  {@render slide('hlWords', tx('Words on the score'), 200, 5)}
  {@render slide('hlPos', tx('Current point'), 200, 5)}
  <span class="muted small">{tx('100% is the normal look, 0% is invisible.')}</span></div>
<div class="field"><span class="lbl2 ic"><Icon k="barLit" />{tx('Bar being played')}</span>
  {@render slide('hlBar', tx('Border opacity'), 200, 5)}
  {@render slide('hlBarLine', tx('Border thickness'), 8, .5, tx('{n} px', { n: get('hlBarLine').toLocaleString(PPI.locale) }), .5)}
  {@render slide('hlBarFill', tx('Background opacity'), 60, 1)}
  <span class="muted small">{tx('A background of 0% leaves only the border.')}</span></div>
<div class="field"><span class="lbl2 ic"><Icon k="edges" />{tx('Soft edges')}</span>
  {@render slide('hlStaffEdge', tx('My staff'), 50, 2)}
  {@render slide('hlWordsEdge', tx('Words on the score'), 50, 2)}
  <span class="muted small">{tx('How far the colour fades out at the top and bottom. 0% is a sharp edge.')}</span>
  <button type="button" class="btn" style="align-self:flex-start" disabled={same} onclick={reset}>{tx('Reset the highlights')}</button></div>
</More></div>
