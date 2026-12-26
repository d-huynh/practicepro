<!-- The piece sheet, the same for a new piece and for Info in Edit: Piece, Tracks, Files, then Verses and repeat.
     In practice (light) a tap on the title shows the notes, voice part, track, verses and view; the editing parts stay folded
     under "Edit details" so nothing gets removed by accident. -->
<script lang="ts">
  import Confirm from './Confirm.svelte';
  import Copies from './Copies.svelte';
  import Files from './Files.svelte';
  import Follow from './Follow.svelte';
  import Group from './Group.svelte';
  import LinkRow from './LinkRow.svelte';
  import MyNote from './MyNote.svelte';
  import MyVoices from './MyVoices.svelte';
  import Notes from './Notes.svelte';
  import Section from './Section.svelte';
  import SectionNav from './SectionNav.svelte';
  import Timings from './Timings.svelte';
  import TrackCard from './TrackCard.svelte';
  import TrackList from './TrackList.svelte';
  import VerseCount from './VerseCount.svelte';
  import Verses from './Verses.svelte';
  import { focusSoon } from './focus';
  import { now, refresh } from './state.svelte';
  let { isNew }: { isNew: boolean } = $props();
  const light = mode === 'practice' && !isNew, untitled = isNew && !piece.title;
  let title: HTMLInputElement, part: HTMLInputElement;
  const tracks = $derived(now(() => [...byVoice(piece.tracks)] as Track[]));
  const looseLinks = $derived(now(() => getVideos(piece).filter(v => !v!.track || !piece.tracks.some(t => t.id === v!.track)) as Video[]));
  const vi = $derived(now(() => verses()?.vi)), vn = $derived(vi ? vi.count : 0), sung = $derived(now(() => vn > 1 ? verseList(piece.verses, vn) : []));
  function saveNames() { piece.title = title.value.trim() || piece.title; piece.part = part.value.trim(); document.getElementById('pTitle')!.textContent = piece.title || tx('Untitled'); renderTracks(); savePiece(); refresh(); }
  function saveNote(v: string) { v = v.trim(); if (v) piece.note = v.slice(0, 4000); else delete piece.note; noteCue(); savePiece(); refresh(); }
  function done() { saveNames(); if (!piece.title) { title.focus(); return toast(tx('Give the piece a title.')); } closeSheet(); }
</script>
{#snippet details()}
  {#if !light && !isNew}<Notes />{/if}
  {#if !isNew}<div class="opt"><div><b>{tx('Share or back up')}</b><span class="muted">{tx('Save the piece as a file to send or keep.')}</span></div><button class="btn" onclick={shareSheet}>{tx('Share')}</button></div>{/if}
  {#if light}<Copies />{/if}
  <Section title={tx('Piece')}>
    <div class="field"><label for="rnTitle">{tx('Title')}</label><input type="text" id="rnTitle" value={now(() => piece.title || '')} placeholder={tx('e.g. Locus iste')} autocomplete="off" bind:this={title} onchange={saveNames} {@attach untitled && focusSoon}></div>
    <div class="field"><label for="rnPart">{tx('Subtitle')}</label><input type="text" id="rnPart" value={now(() => piece.part || '')} placeholder={tx('Optional')} autocomplete="off" bind:this={part} onchange={saveNames}></div>
    <div class="field"><label for="rnNote">{tx('Note')}</label><textarea id="rnNote" rows="3" style="min-height:0;font-family:var(--f-ui)" placeholder={tx('Optional note for singers')} value={now(() => piece.note || '')} onchange={e => saveNote(e.currentTarget.value)}></textarea><span class="muted small">{tx('Shared with the piece. Singers see it when they tap the title.')}</span></div>
  </Section>
  <Section title={tx('Tracks')}>
    {#each tracks as t (t.id)}<TrackCard {t} />{/each}
    {#each looseLinks as v (v.id)}<LinkRow {v} />{/each}
    {#if !tracks.length && !looseLinks.length}<div class="empty-tr">{tx('No tracks yet. Add audio files below: each one becomes a track. Or add a YouTube link.')}</div>{/if}
  </Section>
  {#if tracks.length}<Timings />{/if}
  <Files />
  <Section title={tx('Verses and repeat')} fold="#verses" note={vn > 1 ? (sung.length === vn ? txn('{n} verses · choir sings all', vn) : txn('{n} verses · choir sings {list}', vn, { list: sung.map(k => k + 1).join(', ') })) : vn === 1 ? tx('1 verse') : ''}>
    {#if vi}<VerseCount {vi} />{:else}<span class="muted small">{tx('Add the text to count the verses.')}</span>{/if}
    {#if vn > 1}<Verses {vn} label={tx('Verses the choir sings')} note={tx('Saved with the piece and shared with it. Singers can still change it for themselves.')} />{/if}
    <span class="muted small">{tx('How many verses each audio holds, and its play order (trims, repeats), is set per track: open a track above.')}</span>
  </Section>
  <button class="btn" type="button" onclick={() => powerSheet()}>{tx('Edit everything as text')}</button>
  {#if isNew}<div class="actions"><button class="btn primary" type="button" onclick={done}>{tx('Done')}</button></div>
  {:else}<button class="btn" onclick={settingsSheet}>{tx('Settings')}</button><Confirm text={tx('Delete piece')} title={tx('Delete this piece?')} sub={tx('Its audio, score and timings are removed from this device.')} yes={tx('Delete')} danger go={deletePiece} />{/if}
{/snippet}
{#if light}
  <Notes own /><MyNote /><MyVoices note={false} /><TrackList />
  {#if vn > 1}<Verses {vn} label={tx('Verses')} mine />{/if}
  {#if now(() => piece.score)}<Group title={tx('Scrolling')}><Follow compact /></Group>{/if}
  <SectionNav />
  <Section title={tx('Edit details')} note={tx('Title, tracks, files, share')} fold="#edit" outside>{@render details()}</Section>
{:else}{@render details()}{/if}
