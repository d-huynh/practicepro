# Tags in the text editor

A tag is a note to the app in square brackets, written in the text of a song: `[Key: G]`, `[T+B]`, `[#17]`. Every tag has one full form, **`[name: value]`**. Many also have a short form that means exactly the same.

What you type stays as you typed it. Names are read in English, German and Ukrainian, whatever language the app is set to: `[Note: …]`, `[Notiz: …]` and `[Примітка: …]` are the same tag.

## All tags

| Full form | Short form | What it does | German | Ukrainian |
| --- | --- | --- | --- | --- |
| `[Section: Gloria]` | `[Gloria]`, `[Verse 2]` on its own line | Starts a section. With no words below, it repeats the earlier section of that name. A line with a bar number (`[#89]`) makes it a section of its own, unless it has `[=]`. | Abschnitt | Розділ |
| `[Voice: T+B]` | `[T+B]`, `[TB]`, `[A]`, `[Tenor]`, `[All]` | Who sings | Stimme | Партія |
| `[Bar: 17]` | `[#17]` | Bar number, shown in the left margin | Takt | Такт |
| `[Mark: B]` | `[#B]` | Rehearsal letter. On its own line it starts a section. | Marke | Мітка |
| `[Key: G]` | none | Key, or a key change. On its own line it can take a time (see below). | Tonart | Тональність |
| `[Pitch: D]` | none | Starting note. On its own line it starts a section and can take a time (see below). | Ton | Тон |
| `[Dynamic: mf]` | `[mf]` | Dynamics: `ppp` to `fff`, `mp`, `mf`, `sf`, `sfz`, `fp`, `sfp`, `rfz` | Dynamik | Динаміка |
| `[Direction: softly]` | `[~ softly]`, `[rit.]`, `[a tempo]`, `[↑]` | A direction, in italics | Vortrag | Вказівка |
| `[Note: Goes up a tone]` | `[! Goes up a tone]` | A note to the singers | Notiz | Примітка |
| `[Same: Chorus 1]` | `[= Chorus 1]`, or `[=]` for the first one | This repeat keeps the times of that section | Wie | Як |
| `[Time: above]` | `[+]` | At the start of a line: it goes together with the line above, with one time for both (see below) | Zeit (`oben`) | Час (`вище`) |
| `[Last: 8s]` | `[last 8s]` | A section without words gets a button that plays its last 8 seconds. `[Last: off]` hides it. | Letzte | Останні |
| `[Short: Gl]` | `[Gloria = Gl]` | Short name of the section on the section tabs, up to 8 characters | Kurz | Коротко |
| `[Tracks: Bass, Tenor]` | `[Gloria \| Bass, Tenor]` | The section is only for those tracks | Spuren | Доріжки |

`Same`, `Last`, `Short` and `Tracks` are settings of a section. They go after its name, or on lines of their own right below it, before the words.

Put the cursor in a tag and a small bar says what the tag does and how to write it.

## Lines with a bar number

A line with `[#17]` follows bar 17 of the PDF: without a time of its own it lights up and plays from the time of that bar, which the editor shows with a `~`. When the time of the bar changes, the line goes along.

A line can hold more than one number, each where its bar begins, also inside a word: `The [#18] first No[#19]el`. The first number in the line gives the line its time. In practice the words stay whole and the margin shows `18–19`.

The magic wand button in the text editor (**Fill from PDF**) writes these numbers for you, one for every bar that begins in a line. An empty text gets the sections, the words and the voices of the score as well. A text you already have keeps its words: each line is looked up in the score. Scans hold no words to look up.

## Picking a key

After `[Key:` type one `#` for every sharp or one `b` for every flat, and tap the major or minor key: `##` offers D major and B minor, `bb` offers B♭ major and G minor. A letter such as `D` offers the keys on that note. Enter takes the first of the two.

## Where the recording plays the key or the starting note

Write `[Key: G]` or `[Pitch: D4]` on a line of its own and give it a time in the editor, like any other line:

```
0:02 [Key: G]
0:05 [Pitch: D4]
[Verse 1]
0:09 Gloria in excelsis
```

In practice, tapping the tag plays the recording from there, and it gets a button in the section buttons (`♪G`, `♪D4`).

- Without a time a `[Key: …]` line is only information: it can't be tapped, has no button, and Next skips it.
- `[Pitch: …]` starts a section, so write it above the section name it belongs to. With words right below it, the note and the words have separate times. A second `[Pitch: …]` never repeats the words of the first.
- A key between the words of a section can take a time and be tapped, but gets no button, so the section stays in one piece.
- In front of words (`[Key: G] Gloria`) or after a section name, the tag has no time of its own.

## How short forms work

A short form leaves out the name, in one of two ways:

- **A symbol replaces the name.** `#` with a number is Bar, `#` with a letter is Mark, `!` is Note, `~` is Direction, `=` is Same, `+` is Time: above.
- **The value stands alone** when it can only mean one thing: voices, dynamics and known directions. On its own line, any other value is a section name.

The full form settles any doubt. `[A]` is alto, so a section called A is `[Section: A]`.

Directions that need no name or symbol: `[cresc.]` `[decresc.]` `[dim.]` `[rit.]` `[ritard.]` `[rall.]` `[accel.]` `[riten.]` `[allarg.]` `[morendo.]` `[div.]` `[unis.]` with the full stop, `[a tempo]` `[crescendo]` `[decrescendo]` `[diminuendo]` `[ritardando]` `[rallentando]` `[accelerando]` `[fermata]` `[poco a poco]` `[subito]`, arrows such as `[↑]`, and `[,]` or `[breath]` for a breath. Words like `[hum]`, `[slower]` or `[legato]` are directions inside a line or after a section name; alone on a line they name a section, so write `[~ hum]` there.

## Where a tag applies

- **On its own line, or after a section name:** from there on. `[Verse 1] [T+B]` is a verse for tenors and basses, until an empty line, the next section or another voice tag.
- **Before the words of a line:** that line. `[#17] [T+B] words` and `[T+B] [#17] words` are the same: the order does not matter.
- **Between words:** that spot.

Leave a space after a voice tag: `[A] men` is alto. `[A]men`, with the bracket touching the word, is kept free for chords.

Times (`0:12`), score points (`@5`, `@-`) and the soft break (`|`) are written without brackets. At the start of a line they can stand before, between or after the tags.

## Lines that go together

`[+]` at the start of a line means "together with the line above". The lines share one time and light up together:

```
0:12 [S+A] Gloria in excelsis
[+] [T+B] Gloria, gloria
0:18 Et in terra pax
```

- Every further line that starts with `[+]` joins the same group. Next counts the group as one step.
- The time belongs to the first line. The others show it in grey; tapping it opens the first line's menu. A time typed on a `[+]` line goes to the first line if that has none, else it becomes an unlinked time.
- Everyone who sings one of the lines follows that time. With a voice chosen, the lines of that voice light up fully and the others faintly.
- The group uses the score point of its first line. A point typed on a `[+]` line has no effect.
- An empty line or a new section ends the group. A `[+]` with no line above it does nothing.
- With soft breaks (`|`), the first parts go together, then the second parts, and so on.

A soft break is the opposite: it splits one line into parts with a time each.

## Lines without words

A section without words, and a line with only a bar number, count as one line: a long dash that can take a time and a score point. In the editor the dash is not text. Type after it to add words, and it goes away.

In the `</>` view and in exported text, the dash is written with its time in front:

```
[Intro]
0:05 —
[Interlude]
0:48 [#17]
```

The older form, `0:05 [Intro]`, is still read.

## Voices

`S`, `A`, `T` and `B` in any combination: `[S+A]`, `[TB]`, `[Tenor, Bass]`, and `[All]` or `[Tutti]` for everyone. The names also work in German (`[Sopran]`, `[Alt]`, `[Tenöre]`, `[Bässe]`, `[Alle]`) and Ukrainian (`[Сопрано]`, `[Альти]`, `[Тенори]`, `[Баси]`, `[Усі]`).

`[S1]`, `[Tenor 2]` and so on show the number on the line, and all singers of that voice follow it: `[S1]` lines count as soprano for both S1 and S2.

## Notes in several languages

Write the same note once per language, one after another:

```
[! Softer this time] [!de Diesmal leiser] [!uk Цього разу тихіше]
```

Each singer sees one of them: the note in the app's language, else the one without a language, else the first. Lines of their own right below each other work too.

- Codes: `en`, `de`, `uk`. The full form is `[Note.de: Diesmal leiser]`.
- In the short form the code touches the `!` and a space follows. `[! de …]`, with a space after the `!`, is an ordinary note that starts with "de".
- The editor always shows all of them.

## Older forms

These are still read: `[m.17]`, `[bar 17]`, `[T.17]` (bar), `[Key G]`, `[Pitch D]`, and `TB: words` at the start of a line.

## For developers

The code calls tags *directives*. Their names are `DIRECTIVES` in `i18n.js`; `markOf`, `voiceOf`, `lineKind` and `leadVoice` in `app.js` read them. A bracket is read in this order: symbol, known name with a colon, value from a fixed list, section name on its own line, else plain text.
