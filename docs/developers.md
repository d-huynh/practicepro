# Notes for developers

PracticePro is a static PWA served by GitHub Pages. Music and scores never go in this repository: shared playlists live in a Cloudflare R2 bucket under random names (see [online-storage.md](online-storage.md)).

## What is where

- App: `index.html`, `app.css`, `settings.js` (settings and their defaults), `src/app/` (player, editor, library; built into `app.js`), `format.js` (piece format), `cloud.js` (playlists for singers), `sw.js` (offline), `config.js` (R2 public URL)
- Online storage (admin): `admin.html` + `admin.js`, a separate page that singers never load
- Libraries are vendored in `vendor/` (fflate 0.8.2, PDF.js 5.5.207, Cantoo's pdf-lib 2.11.1) so the app works offline.

## Licenses of libraries

**Open source licenses**, at the bottom of the library, lists everything the app ships that others made, with the license texts. The build writes the list (`licenses.json`) and stops when something has no license:

- An npm package that ends up in `app.js` is added by itself, with the license file in its folder. Say what it is for in `USES` in `tools/licenses.mjs`.
- A file in `vendor/` or a font needs an entry in `LIST` there, and its license text in `vendor/`. Also look for other projects inside the library, and for a NOTICE file if the license is Apache.
- Only add libraries whose license allows it here: MIT, BSD, ISC, Apache 2.0 and OFL are fine, GPL and AGPL are not without a decision about the app itself.

## PDF.js

`vendor/pdfjs/` is written by `node tools/vendor-pdfjs.mjs`: the published legacy build of the version named there, with its newest syntax rewritten for Chrome 98 and Safari 15.4 (the oldest the app itself runs on). To change the version, change it in that script and in `tools/build-preview.py`, and run the script.

- Don't go to 5.6 or later without a look at singers' phones: 5.6 to 6.1 have a security hole (GHSA-hq66-cqwq-w95j), and 6.x is made for Safari 18 and Chrome 125.
- `readVectors` in `src/app/23b-detect-vector.ts` reads PDF.js's list of drawing commands, whose form changes between versions. After an update, compare what is detected on real scores, page by page, with the version before.
- `jbig2.wasm` and `openjpeg.wasm` draw scans and are part of the offline copy.

## Saving PDFs

**Save the score as a PDF** (`src/app/21b-save-pdf.ts`) writes a new PDF with `vendor/pdflib/`, loaded only when it is used. `node tools/vendor-pdflib.mjs` makes that file from the published `@cantoo/pdf-lib` (MIT) and leaves out fonts, PNG, SVG and color names, which the app doesn't use; the script fails when something that is needed is missing.

**Clean up scans** (`src/app/21c-clean.ts`, sheet `src/ui/Clean.svelte`) bakes the cleaned pages into a new file that takes the place of the scan in the song, so nothing else has to know about it. `scan.js` does the work in a worker: it evens out the light, finds the staves, fits a smooth surface to them and redraws the page flat. It uses no library and no part of the app.

- The untouched scan stays in the `media` store. The score's file points to it with `orig` (`id`, `name`, `type`, and `clean`: what was done to each page). Cleaning again always starts from it. `pieceMediaIds` counts it as used. `mapJSON` leaves `orig` out on purpose: it is neither song data nor personal data, but something only this device needs.
- `scan-steps.html` shows what `scan.js` does to a page, step by step, for finding out why a scan doesn't get clean. It reads the songs of the app from this browser and writes nothing. With Advanced user on, **Clean up** › Options links to it with the page and the choices. It isn't part of the offline copy, and it is in English only.
- Everything stored for a page moves with it: `cleanMove` gives the new place of any spot. Something new that is stored with a place on the page has to be moved there, and in `turnPage`.

- Pages from notation software are copied with their text and lines, and only moved, turned and cut. Notes on them become part of the page, links go.
- A page is a scan when pictures cover it and next to nothing else shows (`scanDpi`). It is drawn anew as a JPEG, unless the page as it is would be smaller: black and white scans usually are.
- A PDF that pdf-lib can't read is saved as pictures of its pages.

## Backup of all songs

`src/app/29b-zip.ts` writes and reads big zip files, `29c-backup.ts` makes and restores backups.

- A backup is a Blob that points to the files in the browser's storage, so it is never in memory as a whole. Chrome and Edge, also on Android, write it straight into the file the person picks; other browsers download it.
- In the zip: a folder per song with its files and `song.json` (the whole stored record, with personal data), and `practicepro-backup.json` with the list, the playlists and the settings. Files come from `pieceMediaIds`, so a new kind of file a song keeps must be added there.
- **No keys.** Settings go in by name only (`settings.js` and `OWN_SETTINGS`), and a readable song key is replaced by its name. A new stored setting that isn't in `settings.js` must be added to `OWN_SETTINGS` to be backed up.
- Restoring goes song by song, files first. What is already here is passed over, so the same file picked again goes on after a stop.
- Jobs (`addJob`) run one at a time. While one runs, the app doesn't switch to a new version by itself.

## Lining up tracks

`src/app/28c-line-up.ts` compares two tracks by where notes begin (`onsets`: how much louder each of ten ranges of pitch gets, every 10 ms), not by their waveforms, so a single voice also matches the full mix. `matchTracks` finds the best shift for the whole song, then checks it with 7-second pieces along the way; when those don't agree it tries other tempos, up to 6 % apart. The shift is saved as silence or a trim at the start of the track's play order.

## Memory of the score

`src/app/17a-draw-pages.ts` draws only the pages near the view, and frees pictures of pages further away. When you add code that draws:

- Draw a PDF page with `renderPage`, never `page.render`: it keeps track of what PDF.js holds (for a scan, the whole picture) and drops it about 10 seconds after the last drawing.
- Give a canvas back with `freeCanvas` when it isn't needed any more. Letting go of it isn't enough, Safari above all keeps the memory.
- A page can be without a picture: check `canvas.dataset.done` before you copy from one. Its size on the screen is right all the same.
- The browser can empty a canvas while the app is in the background. `redrawLost` finds those pages on return and draws them again. A new place that keeps drawn pages must be added there.
- The canvas of a cropped page holds only the part that shows (`data-part`: left, top, right, bottom as fractions of the page), except while Crop is open. `data-w` is the width the whole page would have. Measure the page, not its canvas.

## Languages

The app and the Publishing page are in English, German and Ukrainian. Settings › Language picks one; Automatic follows the browser and falls back to English.

All translations live in one file, `i18n.js`. The build makes one file per language of it (`lang/de.js` …) and the app loads only the one it shows; the offline copy has all of them. The code (`tx`, `txn`) is in `src/i18n.js`. Each entry is `'English text': { de: '…', uk: '…' }`; edit the `de` / `uk` values, keep `{placeholders}` and the voice-part letters and text-format words (`[Verse 1]`, `## Tracks` …) as they are. The comment at the top of `i18n.js` explains plurals, how to add a language, and how to mark a new string in the code (`tx('…')`, `txn('…', n)` for counts). A string with no entry stays English.

## Settings and defaults

All settings and their defaults are in one file, `settings.js`. Only values that differ from the default are stored, so changing a default there reaches everyone who never changed that setting. To set something back for everyone, add a step such as `{ to: 2, reset: ['staffFollow'] }` at the end of `UPDATES` in that file; every device runs it once. Singers can do it themselves under Settings › **Reset to defaults…**, for one group or for everything. Language, voices, songs, playlists and storage keys are never part of a reset.

## Song data and personal data

Every stored field of a song is one or the other. Decide which before adding one.

- **Song data** is what everyone who has the song shares: title, note, text, score, points, staves, tracks, timings, number of verses, suggested verses. It is what `mapJSON` in `format.js` writes. A change to it makes a new version: it can be uploaded, and it can lead to an update or the "two versions" question.
- **Personal data** is a singer's own choice or progress: own verses (`myVerses`, `myRow`), own note (`myNote`), chosen track, layout, zoom, scroll place, when it was last opened, files saved on the device. It is never in `mapJSON`, so it never leaves the device or causes a question. Add a new field to `PERSONAL` in `src/app/29-files.ts`, so an update of the song keeps it.

Changes the app makes by itself (bringing older data up to date, filling in a repeat's times) are neither: run them through `autoTidy` (`src/app/01-base.ts`).

## Source files

The app's program is in `src/app/*.ts` (TypeScript). The files are pieces of one script: they are joined in name order into `app.js` and share one scope, so there are no imports. The types they share are in `src/globals.d.ts`. The library, the menus, Settings and all sheets are Svelte components in `src/ui/`. The build turns that folder into one object, `UI`, at the start of `app.js`. A sheet opens with `showSheet(title, UI.Name, { props })`. Components use everything in `src/app/` by its name. After a change to the piece from outside a component, `UI.refresh()` updates what is open. Values read with `now(() => …)` follow it. `src/ui/index.ts` lists the components that `src/app/` and `cloud.js` use.

Everything else (`index.html`, `app.css`, `cloud.js`, `format.js`, `sw.js` …) is used as it is, except `i18n.js` (see Languages).

The build also minifies `app.css`, `themes.css`, `format.js` and `cloud.js`. It minifies `app.js` too, but keeps the names that the files of `src/app/` share, so the tests can call those functions and errors stay readable.

`npm install` once, then `npm run build`. It checks all types and components and builds the site into `_site/`. Built files are never committed: there is no `app.js` or `version.js` in this repository.

## Tooltips

Every button in a toolbar or menu says what it does while a mouse or a pen is held over it. Give each new button a short `title` (translated, see Languages): what it does, not its name again. An icon button without a `title` shows its `aria-label`. `src/app/26b-tooltips.ts` does the rest, for all buttons, also those added later.

## Preview version (`/next/`, switched off)

A second copy of the app, for trying risky changes with songs of its own. To publish it, set `PREVIEW: 'on'` at the top of `.github/workflows/pages.yml`; `'off'` takes it down again. While it is off, a preview installed on a phone still opens, with its songs, but gets no updates.

The build always makes it, in `_site/next/`, from the same source, and the tests always run on it. It has its own storage names (see `tools/build.mjs`), because both versions share the browser's storage for the site, and it can't upload. **Copy my songs** copies the app's songs into it; nothing goes back.

## Tests

Before a push, run `npm run test:key`. It builds the site and runs the key tests in a real browser (Playwright), as desktop and Android, in about a minute. If you changed something that has tests of its own, run those too, for example `npx playwright test --project=live tests/crop.spec.mjs`. `npm test` runs everything except iPhone.

After each push GitHub runs the key tests again (`.github/workflows/tests.yml`). Every night at 3:00 (Berlin time) a scheduled task in Claude starts all tests there (GitHub's own schedule ran hours late), also in Safari's engine as an iPhone (`IPHONE=1`, `.github/workflows/nightly.yml`). To start that run by hand: Actions › Nightly tests › Run workflow.

A key test has `{ tag: '@key' }` after its title. Tag a new test only if the app would be unusable or songs would get lost without what it checks, and if it is quick.

Files in `tests/expected/` hold what the timing, point and text logic returned before the code migration; a difference there means songs are read or changed differently.

## Releasing

Push to `main`. GitHub checks the types, builds the site and publishes it (`.github/workflows/pages.yml`; Settings › Pages › Source is **GitHub Actions**). If the build fails, the version that is online stays. A push that only changes documents (`*.md` files or `docs/`) runs neither this nor the tests.

When users will notice a change, add it to [CHANGELOG.md](../CHANGELOG.md) in the same push: newest day on top, under Added, Changed or Fixed, in plain words, without technical terms or version numbers.

The build writes `version.js`: the version is the time of the last commit that changed the app, is shown at the bottom of the library and names the offline copy. It also holds a hash of every app file: phones switch to a new version only when all its files are downloaded and match. A new app file must be added to the lists in `tools/build.mjs`.

To go back to an earlier state, `git revert` the commits and push. Exception: keep `keys` in `format.js` and its use in `cloud.js` (since December 26, 2026). Playlist keys can't be turned back into the text that earlier versions read, so with those versions singers would have to enter their passwords, or open their link with the password, again. The same goes for the encrypted songs' own keys: the device only has their names (`key:…` in `src.k`, `pub.k` and the saved playlists), which earlier versions can't use. Phones take it like any update. The last version before the move to TypeScript is commit `9b1303a`.
