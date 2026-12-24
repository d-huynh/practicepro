<!-- The whole piece as text. What the text can say: docs/tags.md. -->
<script lang="ts">
  const start = pieceToPower(piece), save = powerSave(start);
  let ta: HTMLTextAreaElement, shown = $state(start), error = $state(''), timer: ReturnType<typeof setTimeout>;
  // Read from the box, not bound: hashInBox writes into it too.
  const typed = () => { clearTimeout(timer); timer = setTimeout(() => { shown = ta.value; }, 150); };
  $effect(() => () => clearTimeout(timer));
  const audio = piece.tracks.length > 0;
  const help = [
    tx('“# ” is the title. “subtitle:” adds a line under it (optional).'),
    tx('“## Tracks”: the audio files of the piece, with the voice part before each (“Alto: alto.mp3”). “Play order: 0:00–2:10 ×2, 0:00–1:05” under a track repeats parts of its audio one after another (above all the tracks: every track the same way); timings follow that joined order.'),
    tx('“## Videos”: one YouTube link per line, with the voice part before it. A link named like a track goes with that track.'),
    tx('“## Lyrics”: the words. Empty lines only add space. “[Verse 2]” or “[Chorus]” on its own line names a section.'),
    tx('A section name with no words under it (“[Chorus]” again) repeats the words of the one before. Give its first line a time and the other lines take the same gaps. “[Chorus] [=]” keeps the same times, so Next skips its lines; “[Chorus] [= Chorus 1]” says which one it repeats.'),
    tx('Section names show in each singer’s language: [Verse 2], [Strophe 2] and [Куплет 2] are the same. “[Gloria = G]” gives a section its own short name on the section tabs.'),
    tx('“[#A]” on its own line is a rehearsal section A (a boxed letter, “A” on the tabs). “[Pitch: D]” (or [Ton: D], [Тон: D]) gives the starting note or chord; add “| Bass, Tenor” for some tracks only.'),
    tx('“[Key: G]” (or [Tonart: G], [Тональність: G]) shows the key; a later one marks a key change, on its own line, after a section name (“[Verse 3] [Key: A]”) or inside a line.'),
    tx('Every tag is “[name: value]”: [Section: Gloria], [Voice: T+B], [Bar: 17], [Mark: B], [Key: G], [Pitch: D], [Dynamic: mf], [Direction: softly], [Note: …], [Same: Chorus 1], [Last: 8s], [Short: Gl], [Tracks: Bass]. The short forms below mean the same. Tags at the start of a line can stand in any order.'),
    tx('Notes in several languages: “[! Softer] [!de Leiser]” (or “[Note.de: Leiser]”). Each singer sees the note in the app’s language, else the one without a language.'),
    tx('A section line can carry marks after the name: “[Verse 2] [! Goes up a tone] [m.33] [#B]”.'),
    tx('“[Interlude] [last 8s]”: in practice, the section without words gets a button that plays its last 8 seconds (Settings › Advanced sets the default, 5 s). “[last off]” hides the button.'),
    tx('Marks change no timing: [#17] or [m.17] bar number (shown in the left margin; typing #17 and a space writes it), [mf] [p] dynamics, [cresc.] [rit.] [a tempo], [↑] [↓], [~ any direction] in italics. Words like [hum] or [slower] work inside a line.'),
    tx('“[! Verse 2 goes up]” (or “[Note: …]”) shows a note to the singers. On its own line it is a note box; inside a line a small note.'),
    tx('“[Starting pitches | Bass, Tenor]”: a section only for those tracks (track names or voice parts). Singers on other tracks don’t see it. In Edit, the ♪ chip next to a section picks the tracks.'),
    tx('A time like 0:12 or [1:02:10] at the start of a line sets when it starts. Times are taken out of the text when you save and kept as the piece’s timings.'),
    tx('“|” splits a long line into two highlighted parts. A time after it times the second part.'),
    tx('With a score: each lyric line takes the next score point in order. “@5” at the start of a line jumps to point 5; lines after it continue from there. “@-” marks a line with no point of its own: it keeps its own timing and the score stays on the point before.'),
    tx('Voice parts: “[T+B] And the waters rise” marks one line for tenors and basses. “[S+A]” (or [T], [Alto]…) on its own line marks the lines below it, until “[All]”, an empty line or a new section. Only those singers follow the timings of those lines.'),
    tx('A labelled verse with no timings left reuses the timings of the verse before it, so one recorded verse can be practised with every verse’s words.')];
</script>
<details class="pw-help"><summary>{tx('How the format works')}</summary><pre>{PW_EXAMPLE}</pre><ul class="small" style="margin:0;padding-left:1.2em">{#each help as line}<li>{line}</li>{/each}</ul></details>
<div class="field"><label for="pwText">{tx('Piece as text')}</label><textarea id="pwText" class="pw-ta" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder={PW_EXAMPLE} value={start} bind:this={ta} oninput={typed} {@attach hashInBox}></textarea></div>
<span class="lbl2">{tx('Preview')}</span><div class="pw-prev" aria-live="polite" {@attach el => { el.replaceChildren(...powerPreview(shown)); }}></div>
{#if audio}<p class="muted small" style="margin:0">{tx('Audio files stay as they are. Add or remove them from the ⋯ menu.')}</p>{/if}
<p class="small" style="color:var(--danger);margin:0">{error}</p>
<div class="actions"><button class="btn primary" onclick={async () => { error = await save(ta.value) || ''; }}>{tx('Save changes')}</button></div>
