<!-- One tap to the scrolling settings Dan recommends (2026-12-25). They are the defaults, so this only does something for
     someone who changed one of them. Undo, as long as this is on the screen. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import { now, refresh } from './state.svelte';
  const KEYS = ['newSystem', 'scrollMsX', 'scrollMsY', 'followAgain', ...FADE_KEYS];
  let was = $state.raw<Record<string, any> | null>(null);
  const on = $derived(now(() => { const c = PPS.changed('scroll') as string[]; return !KEYS.some(k => c.includes(k)); }));
  const use = () => { was = PPS.reset(KEYS); refresh(); };
  const undo = () => { PPS.restore(was); was = null; refresh(); };
</script>
<div class="opt recommend"><Icon k="recommended" /><div><b>{tx('Recommended scrolling')}</b><span class="muted">{on ? tx('You are using these settings.') : tx('Smart, slow scrolling and a soft fade. Replaces what you set for these.')}</span></div>
  {#if !on}<button class="btn" type="button" onclick={use}>{tx('Use recommended')}</button>
  {:else if was}<button class="btn" type="button" onclick={undo}>{tx('Undo')}</button>{/if}</div>
