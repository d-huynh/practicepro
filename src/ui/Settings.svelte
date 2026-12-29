<script lang="ts">
  import { tick as settled } from 'svelte';
  import DebugInfo from './DebugInfo.svelte';
  import Fade from './Fade.svelte';
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import Icon from './Icon.svelte';
  import Look from './Look.svelte';
  import MyVoices from './MyVoices.svelte';
  import OptCheck from './OptCheck.svelte';
  import Range from './Range.svelte';
  import PdfDisplay from './PdfDisplay.svelte';
  import PageStop from './PageStop.svelte';
  import Practicing from './Practicing.svelte';
  import SpeedSliders from './SpeedSliders.svelte';
  import { now, refresh } from './state.svelte';
  // With "Show advanced UI" on, every advanced setting stands in the section it belongs to (Dan 2026-12-26); else they are
  // together in Advanced, which is folded.
  const all = $derived(now(advancedUI));
  let open = $state(false);
  // The switch moves with its section: stay with it.
  async function setAll(on: boolean) {
    set('advancedUI', on, lib); open = true; await settled();
    const el = document.getElementById('advUI'); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center' });
  }
  const online = window.PPX?.settings;
  const get = (k: string) => now(() => ls.get(k));
  const set = (k: string, v: unknown, then?: () => unknown) => { ls.set(k, v); then?.(); refresh(); };
  const lib = () => { if (!piece) window.PP.renderLibrary(); };
  // The language. Automatic follows the browser; a change reloads the page so every text switches.
  const lang = PPI.langs[ls.get('lang', '')] ? ls.get('lang', '') : '';
  const setLang = (v: string) => { if (v) ls.set('lang', v); else localStorage.removeItem('pp.lang'); location.reload(); };
  const layout = $derived(now(() => ls.get('layoutDefault')));
</script>
<Group title={tx('Language and voices')}>
  <div class="field"><label class="lbl2 ic" for="langSel"><Icon k="language" />{tx('Language')}</label>
    <select id="langSel" value={lang} onchange={e => setLang(e.currentTarget.value)}><option value="">{tx('Automatic ({language})', { language: PPI.langs[PPI.browserLang()] })}</option>{#each Object.entries<string>(PPI.langs) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></div>
  <MyVoices />
</Group>
{#if window.PPTheme || layout}
  <Group title={tx('Look')}>
    {#if window.PPTheme}<Look {all} />{/if}
    {#if layout}
      <div class="opt"><Icon k="layout" /><div><b>{tx('Score and text layout')}</b><span class="muted">{tx('New pieces open as: {layout}.', { layout: LAYOUTS.find(l => l[0] === layout)?.[1] || '' })}</span></div>
        <button class="btn" onclick={() => { localStorage.removeItem('pp.layoutDefault'); refresh(); toast(tx('Pieces with a score and text will ask again.')); }}>{tx('Ask again')}</button></div>
    {/if}
  </Group>
{/if}
{#if now(() => !piece || isPages() || compPages())}<Group title={tx('PDF display')}><PdfDisplay bare /></Group>{/if}
<Group title={tx('Scrolling')}>
  <Follow {all} />
</Group>
{#snippet others()}
  <Group title={tx('Library and playlists')}>
    <OptCheck id="showUpd" icon="updated" title={tx('Show when each piece was last updated')} sub={tx('In the library and in playlists, under the title.')} checked={get('showUpdated')} onchange={on => set('showUpdated', on, lib)} />
    {#if online}
      <div class="field"><label class="lbl2 ic" for="plCheckSel"><Icon k="check" />{tx('Check playlists for updates')}</label>
        <select id="plCheckSel" value={now(online.checkMode)} onchange={e => online.setCheckMode(e.currentTarget.value)}><option value="auto">{tx('Every 15 minutes')}</option><option value="never">{tx('Never (I check by hand)')}</option></select>
        <span class="muted small">{tx('A check only loads the playlist’s song list and shows which songs have a newer version. Songs are downloaded only when you tap. ↻ and ⋮ › Check for updates always work.')}</span></div>
      {#if online.isAdmin()}
        <div class="opt"><Icon k="cloud" /><div><b>{tx('Online storage')}</b><span class="muted">{tx('Upload pieces to your R2 bucket and share playlists by code.')}</span></div><a class="btn" href="admin.html">{tx('Open')}</a></div>
      {/if}
    {/if}
  </Group>
  <Group title={tx('Editing')}>
    <div class="field"><label class="ic" for="offRange"><Icon k="tapDelay" />{tx('Tap delay correction')}</label>
      <Range id="offRange" min={0} max={400} step={10} value={now(() => offsetMs)} text={now(() => tx('{offsetMs} ms', { offsetMs }))} oninput={v => { offsetMs = v; set('offset', v); }} />
      <span class="muted small">{tx('Each tap or Next is saved this much earlier, to make up for reaction time.')}</span></div>
  </Group>
  <Group title={tx('Troubleshooting')}>
    <!-- Shows the advanced UI (View JSON in ⋮ menus) and moves the advanced settings to their sections. -->
    <OptCheck id="advUI" icon="tools" title={tx('Show advanced UI')} checked={get('advancedUI')} sub={tx('Adds “View JSON” to the ⋮ menus and puts each advanced setting in the section it belongs to, here and in a song’s Display options.')} onchange={setAll} />
    <DebugInfo />
    <!-- A read-only look at what this device has stored, for tracking down problems. -->
    <div class="field"><span class="lbl2 ic"><Icon k="data" />{tx('Inspect data')}</span>
      <button class="btn" type="button" onclick={() => inspectSheet()}>{tx('Show stored data…')}</button>
      <span class="muted small">{tx('Read only. Shows the pieces, playlists and settings stored on this device as JSON, to copy into a bug report.')}</span></div>
  </Group>
{/snippet}
{#if all}
  <Group title={tx('Practice')}><Practicing /></Group>
  {@render others()}
{:else}
  <details class="adv" bind:open><summary>{tx('Advanced')}</summary>
    <Group title={tx('Practice')}>
      <Practicing />
    </Group>
    <Group title={tx('Scrolling')}>
      <PageStop />
      <SpeedSliders />
      <Fade />
    </Group>
    {@render others()}
  </details>
{/if}
<div class="field"><button class="btn" type="button" id="resetBtn" onclick={() => resetSheet()}>{tx('Reset to defaults…')}</button></div>
