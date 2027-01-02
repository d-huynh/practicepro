<!-- THE list of the settings and their sections (Dan 2026-12-29): Settings and a song's Display options are both drawn from it,
     so they always have the same order. A new setting goes in once, below, and is marked there:
       song   it is also in Display options, when this is true
       own    it is only there, not in Settings (what belongs to the open song)
       ui     where it stands in Settings: nothing = in its section. 'adv' = in the folded Advanced part, and with "Show
              advanced UI" on in its section (Dan 2026-12-26). 'all' = only with that on. 'fold' = only in the folded part,
              because another setting of the section shows it when that is on.
     A setting with ui is an advanced one and stands in a frame (Adv.svelte).
     In Display options stands what matters while singing, the finer ones folded (More); with "Show advanced UI" on every
     setting about viewing. song: this is Display options. full: false = the small sheet behind a song's title. -->
<script lang="ts">
  import { tick as settled } from 'svelte';
  import Adv from './Adv.svelte';
  import BarScroll from './BarScroll.svelte';
  import DebugInfo from './DebugInfo.svelte';
  import Fade from './Fade.svelte';
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import Highlights from './Highlights.svelte';
  import Icon from './Icon.svelte';
  import MyVoices from './MyVoices.svelte';
  import OptCheck from './OptCheck.svelte';
  import PageStop from './PageStop.svelte';
  import Paper from './Paper.svelte';
  import PdfDisplay from './PdfDisplay.svelte';
  import Range from './Range.svelte';
  import Schemes from './Schemes.svelte';
  import SectionNav from './SectionNav.svelte';
  import Shapes from './Shapes.svelte';
  import Show from './Show.svelte';
  import ShowNotes from './ShowNotes.svelte';
  import Skin from './Skin.svelte';
  import SpeedSliders from './SpeedSliders.svelte';
  import Tap from './Tap.svelte';
  import ThemeMode from './ThemeMode.svelte';
  import Verses from './Verses.svelte';
  import { choices } from './Show.svelte';
  import { now, refresh } from './state.svelte';
  let { song = false, full = true }: { song?: boolean; full?: boolean } = $props();
  type Item = { c: any; p?: Record<string, unknown>; song?: boolean; own?: boolean; ui?: 'adv' | 'all' | 'fold' };
  type Section = { title: string; bare?: boolean; items: Item[] };
  const all = $derived(full && now(advancedUI)), T = !!window.PPTheme;
  // The open song. sheet: a score is in view; without a song Settings shows what is about scores as well.
  const view = $derived(song && now(viewOn)), practice = $derived(now(() => mode === 'practice'));
  const vn = $derived(song ? now(() => verses()?.vi.count || 1) : 1);
  const sheet = $derived(now(() => !!piece?.score && (isPages() || compPages())));
  const notes = $derived(now(() => [piece?.score, piece?.alt?.score].some(sc => sc?.kind === 'lyrics' && /\[!/.test(sc.text || ''))));
  const tap = $derived(song && !view && now(() => !!audio.src && !videoOnly()));
  const layout = $derived(now(() => ls.get('layoutDefault')));
  const sections: Section[] = $derived([
    { title: tx('Language and voices'), items: [{ c: language }, { c: MyVoices }] },
    { title: '', items: [{ c: Verses, p: { vn, label: tx('Verses'), mine: true }, own: true, song: vn > 1 }] },
    { title: tx('Score and text display'), items: [
      { c: Show, own: true, song: full && now(() => choices().length > 0) },
      ...(layout ? [{ c: newLayout }] : [])] },
    { title: tx('Look'), items: T ? [
      { c: ThemeMode, p: { compact: song }, song: full },
      { c: Schemes, song: full },
      { c: Shapes, song: all, ui: 'all' },
      { c: Paper, p: { compact: song }, song: full && sheet },
      { c: Highlights, song: full && sheet }] : [] },
    { title: tx('PDF display'), items: sheet || now(() => !piece) ? [{ c: PdfDisplay, song: full }] : [] },
    { title: tx('Scrolling'), items: [
      { c: Follow, p: { compact: song, all }, song: now(() => !!piece?.score) },
      { c: PageStop, ui: 'fold' }, { c: BarScroll, ui: 'fold' }, { c: SpeedSliders, ui: 'fold' }, { c: Fade, ui: 'fold' }] },
    { title: tx('Practice'), items: [
      { c: repeats, song: all, ui: 'adv' },
      { c: ShowNotes, song: all || (full && notes), ui: 'adv' },
      { c: lastSeconds, song: all, ui: 'adv' }] },
    { title: tx('Player'), items: [{ c: Skin, own: true, song: full && !view }, { c: Tap, own: true, song: tap }] },
    { title: '', bare: true, items: [{ c: SectionNav, p: { all }, own: true, song: practice }] },
    { title: tx('Library and playlists'), items: [{ c: storage }, { c: library, ui: 'adv' }] },
    { title: tx('Editing'), items: [{ c: tapDelay, ui: 'adv' }] },
    { title: tx('Troubleshooting'), items: [{ c: advanced, ui: 'adv' }, { c: DebugInfo, song: all && now(() => !!piece?.score), ui: 'adv' }, { c: inspect, ui: 'adv' }] }
  ]);
  const only = (ok: (i: Item) => boolean | undefined) => sections.map(s => ({ ...s, items: s.items.filter(ok) })).filter(s => s.items.length);
  const main = $derived(only(i => song ? i.song : !i.own && (!i.ui || (all && i.ui !== 'fold'))));
  const folded = $derived(song || all ? [] : only(i => i.ui === 'adv' || i.ui === 'fold'));
  // Advanced settings next to each other share one frame; in the folded part the part itself is the frame.
  const runs = (items: Item[]) => items.reduce<{ adv: boolean; items: Item[] }[]>((out, i) => {
    const adv = all && !!i.ui, last = out.at(-1);
    if (last?.adv === adv) last.items.push(i); else out.push({ adv, items: [i] });
    return out;
  }, []);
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
  async function setRepeats(on: boolean) {
    ls.set('expandRepeats', on); altMd = null; vCache = null;
    if (piece) { await renderScore(); curIdx = -2; tick(); highlight(true); }
    refresh();
  }
  // How far before the end the "Last 5 s" button of a section without words starts (0 hides it).
  function setLast(el: HTMLInputElement) {
    const v = Math.round(+el.value); if (!(v >= 0 && v <= 120)) { el.value = String(lastDefault()); return; }
    ls.set('lastSec', v); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); refresh();
  }
</script>
{#snippet language()}
  <div class="field"><label class="lbl2 ic" for="langSel"><Icon k="language" />{tx('Language')}</label>
    <select id="langSel" value={lang} onchange={e => setLang(e.currentTarget.value)}><option value="">{tx('Automatic ({language})', { language: PPI.langs[PPI.browserLang()] })}</option>{#each Object.entries<string>(PPI.langs) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></div>
{/snippet}
{#snippet newLayout()}
  <div class="opt"><Icon k="layout" /><div><b>{tx('Score and text layout')}</b><span class="muted">{tx('New pieces open as: {layout}.', { layout: LAYOUTS.find(l => l[0] === layout)?.[1] || '' })}</span></div>
    <button class="btn" onclick={() => { localStorage.removeItem('pp.layoutDefault'); refresh(); toast(tx('Pieces with a score and text will ask again.')); }}>{tx('Ask again')}</button></div>
{/snippet}
{#snippet repeats()}
  <OptCheck id="expRep" icon="repeat" title={tx('Show a repeated section in place')} checked={now(() => ls.get('expandRepeats'))}
  sub={tx('When the lyrics have a label with no lines under it, like a second “[Chorus]”, its words are copied from the earlier section so you don’t have to scroll back up.')} onchange={setRepeats} />
{/snippet}
{#snippet lastSeconds()}
  <div class="field"><label class="lbl2 ic" for="lastSec"><Icon k="last" />{tx('Sections without words')}</label>
  <label class="small" style="display:flex;gap:8px;align-items:center;font-weight:400">{tx('Play the end from')}<input type="number" id="lastSec" min="0" max="120" step="1" value={now(lastDefault)} style="width:5em" onchange={e => setLast(e.currentTarget)}>{tx('seconds before the words')}</label>
  <span class="muted small">{tx('A long [Intro] or [Interlude] gets a button that skips to its last seconds. 0 hides it. “[Interlude] [last 8s]” in the text sets it for one section.')}</span></div>
{/snippet}
{#snippet storage()}
  <div class="opt"><Icon k="data" /><div><b>{tx('Backup')}</b><span class="muted">{tx('All songs, notes and settings in one file.')}</span></div><button class="btn" type="button" title={tx('Save all songs in one file, or bring them back from one')} onclick={() => backupSheet()}>{tx('Open')}</button></div>
  <div class="opt"><Icon k="tools" /><div><b>{tx('Manage songs')}</b><span class="muted">{tx('See what takes up space, delete several songs at once')}</span></div><button class="btn" type="button" title={tx('See what takes up space, delete several songs at once')} onclick={manageSheet}>{tx('Open')}</button></div>
{/snippet}
{#snippet library()}
  <OptCheck id="showUpd" icon="updated" title={tx('Show when each piece was last updated')} sub={tx('In the library and in playlists, under the title.')} checked={get('showUpdated')} onchange={on => set('showUpdated', on, lib)} />
  {#if online}
    <div class="field"><label class="lbl2 ic" for="plCheckSel"><Icon k="check" />{tx('Check playlists for updates')}</label>
      <select id="plCheckSel" value={now(online.checkMode)} onchange={e => online.setCheckMode(e.currentTarget.value)}><option value="auto">{tx('Every 15 minutes')}</option><option value="never">{tx('Never (I check by hand)')}</option></select>
      <span class="muted small">{tx('A check only loads the playlist’s song list and shows which songs have a newer version. Songs are downloaded only when you tap. ↻ and ⋮ › Check for updates always work.')}</span></div>
    {#if online.isAdmin()}
      <div class="opt"><Icon k="cloud" /><div><b>{tx('Online storage')}</b><span class="muted">{tx('Upload pieces to your R2 bucket and share playlists by code.')}</span></div><a class="btn" href="admin.html">{tx('Open')}</a></div>
    {/if}
  {/if}
{/snippet}
{#snippet tapDelay()}
  <div class="field"><label class="ic" for="offRange"><Icon k="tapDelay" />{tx('Tap delay correction')}</label>
    <Range id="offRange" min={0} max={400} step={10} value={now(() => offsetMs)} text={now(() => tx('{offsetMs} ms', { offsetMs }))} oninput={v => { offsetMs = v; set('offset', v); }} />
    <span class="muted small">{tx('Each tap or Next is saved this much earlier, to make up for reaction time.')}</span></div>
{/snippet}
{#snippet advanced()}
  <!-- Shows the advanced UI (View JSON in ⋮ menus) and moves the advanced settings to their sections. -->
  <OptCheck id="advUI" icon="tools" title={tx('Show advanced UI')} checked={get('advancedUI')} sub={tx('Adds “View JSON” to the ⋮ menus and puts each advanced setting in the section it belongs to, here and in a song’s Display options.')} onchange={setAll} />
{/snippet}
{#snippet inspect()}
  <!-- A read-only look at what this device has stored, for tracking down problems. -->
  <div class="field"><span class="lbl2 ic"><Icon k="data" />{tx('Inspect data')}</span>
    <button class="btn" type="button" onclick={() => inspectSheet()}>{tx('Show stored data…')}</button>
    <span class="muted small">{tx('Read only. Shows the pieces, playlists and settings stored on this device as JSON, to copy into a bug report.')}</span></div>
{/snippet}
{#snippet draw(list: Section[])}
  {#each list as s (s.title + s.bare)}
    {#if s.bare}{@render rows(s.items)}{:else}<Group title={s.title}>{@render rows(s.items)}</Group>{/if}
  {/each}
{/snippet}
<!-- An item is a component, or one of the snippets above. -->
{#snippet each(items: Item[])}{#each items as i (i.c)}<i.c {...i.p} />{/each}{/snippet}
{#snippet rows(items: Item[])}{#each runs(items) as r}{#if r.adv}<Adv>{@render each(r.items)}</Adv>{:else}{@render each(r.items)}{/if}{/each}{/snippet}
{@render draw(main)}
{#if folded.length}<details class="adv" bind:open><summary>{tx('Advanced')}</summary>{@render draw(folded)}</details>{/if}
