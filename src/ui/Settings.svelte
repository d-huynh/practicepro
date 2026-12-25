<script lang="ts">
  import Fade from './Fade.svelte';
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import Highlights from './Highlights.svelte';
  import Look from './Look.svelte';
  import MyVoices from './MyVoices.svelte';
  import OptCheck from './OptCheck.svelte';
  import Range from './Range.svelte';
  import SpeedSliders from './SpeedSliders.svelte';
  import { now, refresh } from './state.svelte';
  // Advanced is folded, unless "Show advanced UI" is on.
  const open = advancedUI(), online = window.PPX?.settings;
  const get = (k: string) => now(() => ls.get(k));
  const set = (k: string, v: unknown, then?: () => unknown) => { ls.set(k, v); then?.(); refresh(); };
  const lib = () => { if (!piece) window.PP.renderLibrary(); };
  // The language. Automatic follows the browser; a change reloads the page so every text switches.
  const lang = PPI.langs[ls.get('lang', '')] ? ls.get('lang', '') : '';
  const setLang = (v: string) => { if (v) ls.set('lang', v); else localStorage.removeItem('pp.lang'); location.reload(); };
  const layout = $derived(now(() => ls.get('layoutDefault')));
  // How far before the end the "Last 5 s" button of a section without words starts (0 hides it).
  function setLast(el: HTMLInputElement) {
    const v = Math.round(+el.value); if (!(v >= 0 && v <= 120)) { el.value = String(lastDefault()); return; }
    set('lastSec', v, () => { if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); });
  }
</script>
<Group title={tx('Language and voices')}>
  <div class="field"><label class="lbl2" for="langSel">{tx('Language')}</label>
    <select id="langSel" value={lang} onchange={e => setLang(e.currentTarget.value)}><option value="">{tx('Automatic ({language})', { language: PPI.langs[PPI.browserLang()] })}</option>{#each Object.entries<string>(PPI.langs) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></div>
  <MyVoices />
</Group>
{#if window.PPTheme || layout}
  <Group title={tx('Look')}>
    {#if window.PPTheme}<Look />{/if}
    {#if layout}
      <div class="opt"><div><b>{tx('Score and text layout')}</b><span class="muted">{tx('New pieces open as: {layout}.', { layout: LAYOUTS.find(l => l[0] === layout)?.[1] || '' })}</span></div>
        <button class="btn" onclick={() => { localStorage.removeItem('pp.layoutDefault'); refresh(); toast(tx('Pieces with a score and text will ask again.')); }}>{tx('Ask again')}</button></div>
    {/if}
  </Group>
{/if}
<Group title={tx('Scrolling')}>
  <Follow>
    <!-- Follow the singer's own staff on PDF points that have staves. -->
    <OptCheck id="staffFollow" title={tx('Follow my staff')} checked={get('staffFollow')}
      sub={tx('Scroll to my voice’s staff in the score') + '. ' + tx('Works on score points whose staves were set in Edit. The staff of your voice part gets a thin outline. Other points follow as usual.')}
      onchange={on => set('staffFollow', on, () => { if (piece) { highlight(true); compTick(nowMs(), true); } })} />
  </Follow>
</Group>
<details class="adv" {open}><summary>{tx('Advanced')}</summary>
  <Group title={tx('Practice')}>
    <OptCheck id="expRep" title={tx('Show a repeated section in place')} checked={get('expandRepeats')}
      sub={tx('When the lyrics have a label with no lines under it, like a second “[Chorus]”, its words are copied from the earlier section so you don’t have to scroll back up.')}
      onchange={on => set('expandRepeats', on, async () => { altMd = null; vCache = null; if (piece) { await renderScore(); curIdx = -2; tick(); highlight(true); } })} />
    <!-- Notes in the text ("[! Verse 2 goes up]"), shown by default. -->
    <OptCheck id="showNotes" title={tx('Show notes')} checked={now(showNotes)} sub={tx('Notes like “[! Verse 2 goes up]” that the editor wrote into the text. Edit always shows them.')}
      onchange={on => set('showNotes', on, () => { if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); })} />
    <div class="field"><label class="lbl2" for="lastSec">{tx('Sections without words')}</label>
      <label class="small" style="display:flex;gap:8px;align-items:center;font-weight:400">{tx('Play the end from')}<input type="number" id="lastSec" min="0" max="120" step="1" value={now(lastDefault)} style="width:5em" onchange={e => setLast(e.currentTarget)}>{tx('seconds before the words')}</label>
      <span class="muted small">{tx('A long [Intro] or [Interlude] gets a button that skips to its last seconds. 0 hides it. “[Interlude] [last 8s]” in the text sets it for one section.')}</span></div>
  </Group>
  <Group title={tx('Scrolling')}>
    <OptCheck id="pageStop" title={tx('Don’t scroll past the end of the page')} checked={get('pageStop')} onchange={on => set('pageStop', on)} />
    <SpeedSliders />
    <Fade />
  </Group>
  {#if window.PPTheme}<Group title={tx('Score highlights')}><Highlights /></Group>{/if}
  <Group title={tx('Library and playlists')}>
    <OptCheck id="showUpd" title={tx('Show when each piece was last updated')} sub={tx('In the library and in playlists, under the title.')} checked={get('showUpdated')} onchange={on => set('showUpdated', on, lib)} />
    {#if online}
      <div class="field"><label class="lbl2" for="plCheckSel">{tx('Check playlists for updates')}</label>
        <select id="plCheckSel" value={now(online.checkMode)} onchange={e => online.setCheckMode(e.currentTarget.value)}><option value="auto">{tx('Every 15 minutes')}</option><option value="never">{tx('Never (I check by hand)')}</option></select>
        <span class="muted small">{tx('A check only loads the playlist’s song list and shows which songs have a newer version. Songs are downloaded only when you tap. ↻ and ⋮ › Check for updates always work.')}</span></div>
      {#if online.isAdmin()}
        <div class="opt"><div><b>{tx('Online storage')}</b><span class="muted">{tx('Upload pieces to your R2 bucket and share playlists by code.')}</span></div><a class="btn" href="admin.html">{tx('Open')}</a></div>
      {/if}
    {/if}
  </Group>
  <Group title={tx('Editing')}>
    <div class="field"><label for="offRange">{tx('Tap delay correction')}</label>
      <Range id="offRange" min={0} max={400} step={10} value={now(() => offsetMs)} text={now(() => tx('{offsetMs} ms', { offsetMs }))} oninput={v => { offsetMs = v; set('offset', v); }} />
      <span class="muted small">{tx('Each tap or Next is saved this much earlier, to make up for reaction time.')}</span></div>
  </Group>
  <Group title={tx('Troubleshooting')}>
    <!-- Shows the advanced UI (View JSON in ⋮ menus) and opens this section by default. -->
    <OptCheck id="advUI" title={tx('Show advanced UI')} checked={get('advancedUI')} sub={tx('Adds “View JSON” to the ⋮ menus and opens this section by default.')} onchange={on => set('advancedUI', on, lib)} />
    <!-- A read-only look at what this device has stored, for tracking down problems. -->
    <div class="field"><span class="lbl2">{tx('Inspect data')}</span>
      <button class="btn" type="button" onclick={() => inspectSheet()}>{tx('Show stored data…')}</button>
      <span class="muted small">{tx('Read only. Shows the pieces, playlists and settings stored on this device as JSON, to copy into a bug report.')}</span></div>
  </Group>
</details>
<div class="field"><button class="btn" type="button" id="resetBtn" onclick={() => resetSheet()}>{tx('Reset to defaults…')}</button></div>
