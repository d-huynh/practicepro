# PracticePro

Practice your part: audio, score and lyrics in sync. A static PWA served by GitHub Pages.
Music and scores never go in this repository: shared playlists live in a Cloudflare R2 bucket under random names.

- App: `index.html`, `app.css`, `settings.js` (settings and their defaults), `src/app/` (player, editor, library; built into `app.js`), `format.js` (piece format), `cloud.js` (playlists for singers), `sw.js` (offline), `config.js` (R2 public URL)
- Online storage (admin): `admin.html` + `admin.js`, a separate page that singers never load
- Libraries are vendored in `vendor/` (fflate 0.8.2, PDF.js 3.11.174) so the app works offline.

## How sharing works

- A playlist is `pl/<code>.json` in the bucket. The code is a readable name you choose plus 6 random characters, e.g. `advent-choir-k7f3qm` (about 30 bits of randomness on top of the name). Older playlists have 10 random characters (about 50 bits).
- Each piece is a small map `s/<name>-<12 random characters>.json` (title, lyrics, timings and the list of its files), plus one file per audio part, PDF or page image at `m/<name>-<voice part>-<12 random characters>.<ext>` (older uploads have other forms). The name is the song's title unless you choose another one while uploading, or later under **File names…** on the playlist's page: a file's link shows its name to anyone who has it. Renaming stores each file again under the new name, points the map at it and deletes the old one; an app that still knows the old name reads the map again when the file is gone. Singers download the score and timings; audio streams from R2 when they press play. Tapping the piece title › **Available offline…** keeps chosen parts on the device. Media files never change: a new version gets a new name, so updating timings only re-downloads the small map. Older one-zip uploads (`s/….zip`) still download; **Split into parts** in Online storage converts them.
- There is no list anywhere. Singers open a link like `https://d-huynh.github.io/practicepro/#pl=advent-choir-k7f3qm`, or type the code under **Playlist code**. Downloaded pieces are stored on their device and work offline.
- **Password-protected playlists** (playlist page › *Add password…*): everything is encrypted in the browser before upload (AES-256-GCM). `pl/<code>.json` holds only `{lock: {kdf, iter, salt}, iv, ct}`; its key comes from the playlist password (PBKDF2-SHA256, 600,000 rounds). Inside, each song entry carries `k`, a random key for that piece; the piece map (`format: practicepro-sealed`) and every `m/….enc` file (`PPE1` + IV + ciphertext) are encrypted with it. Turning a password on re-encrypts the playlist's pieces already in the bucket and deletes their plain files. Singers enter the password once; the app keeps the derived key (never the password) for the tab, or on the device if they tick *Remember*. Encrypted audio can't stream: it is downloaded whole and decrypted in memory when played. Still visible to anyone with the code: that the playlist exists and its encrypted size. File names and sizes are visible only to whoever can list the bucket. A piece that is also in a playlist without a password can be opened with that playlist's code. When you add a password, the sheet lists the playlist's songs, all ticked; untick the ones to keep plain, and nothing is encrypted until you save. **Add pieces** on a protected playlist has the same per-song choice. On a protected playlist's page each song also has an **Encrypted** switch: unticking it re-uploads that song's map and files unencrypted (they stream, and stay unlisted because their addresses are only inside the encrypted playlist, but anyone who once got an address can fetch it). The setting belongs to the song, so it applies in every playlist that has it. **Copy link with password** adds `&k=<key>` (the key made from the password, base64url, not the password itself) after `#`, so it never reaches a server; the app saves it on the device and opens without asking. Anyone with that link can open the playlist. Changing the password does not change the piece keys, so people who had the old password and kept their copy can still decrypt the files they know.
- The admin (you) uploads straight from the browser to R2. The API key is stored in localStorage only encrypted (AES-GCM, key derived from your password with PBKDF2-SHA256, 600,000 rounds). You unlock it once per tab; the unlocked key is kept in sessionStorage and cleared when the tab closes or you tap Lock. Online storage is its own page: `https://d-huynh.github.io/practicepro/admin.html` (`#admin` on the app redirects there).

## One-time R2 setup

1. Cloudflare dashboard > **R2 Object Storage** > **Create bucket**. Name it `practicepro`. Note the **Account ID** on the R2 overview page.
2. Bucket > **Settings** > **Public access** > **R2.dev subdomain** > **Allow**. Copy the public URL (`https://pub-….r2.dev`). A custom domain also works and is better for heavy use.
3. Bucket > **Settings** > **CORS policy** > **Add CORS policy**, paste:

```json
[
  {
    "AllowedOrigins": ["https://d-huynh.github.io"],
    "AllowedMethods": ["GET", "HEAD", "PUT", "DELETE"],
    "AllowedHeaders": ["authorization", "content-type", "cache-control", "x-amz-date", "x-amz-content-sha256"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

4. R2 overview > **Manage API tokens** > **Create API token**. Permission **Object Read & Write**, **Apply to specific buckets only** > `practicepro`. Copy the **Access Key ID** and **Secret Access Key** (shown once).
5. Put the public URL in `config.js` (`mediaBase`) so share links stay short.
6. Open `https://d-huynh.github.io/practicepro/admin.html`, enter the account ID, bucket, both keys, the public URL and a password. **Save and test** checks the connection, then saves the keys encrypted.

Security notes: the key can only touch this one bucket. It is encrypted at rest, but while unlocked it sits in the tab's sessionStorage for `d-huynh.github.io`, which every GitHub Pages site under that account shares. Use a strong password, lock when done, and only enter it on your own device. **R2 keys › Export to another browser** saves the settings with the keys still encrypted; **Import** in the other browser, then unlock with the same password. The file is only as safe as the password. The password can't be recovered; if you forget it, enter the keys again. Anyone who has a playlist code can download its pieces; to cut off a leaked code, use **Change code** and turn off "Old code keeps working".

## Tags in the text

Marks for singers and the app go into a song's text as tags in square brackets. Every tag is `[name: value]`, and most have a short form that means the same:

| Full form | Short form |
| --- | --- |
| `[Section: Gloria]` | `[Gloria]` on its own line |
| `[Voice: T+B]` | `[T+B]` |
| `[Bar: 17]` | `[#17]` |
| `[Mark: B]` | `[#B]` |
| `[Key: G]`, `[Pitch: D]` | none |
| `[Dynamic: mf]` | `[mf]` |
| `[Direction: softly]` | `[~ softly]`, `[rit.]` |
| `[Note: Goes up]`, `[Note.de: …]` | `[! Goes up]`, `[!de …]` |
| `[Same: Chorus 1]` | `[= Chorus 1]`, `[=]` |
| `[Time: above]` (same time as the line above) | `[+]` |
| `[Last: 8s]`, `[Short: Gl]`, `[Tracks: Bass]` | `[last 8s]`, `[Gloria = Gl]`, `[Gloria \| Bass]` |

All tags, their names in German and Ukrainian, and the rules: [docs/tags.md](docs/tags.md).

## Languages

The app and the Publishing page are in English, German and Ukrainian. Settings › Language picks one; Automatic follows the browser and falls back to English.

All translations live in one file, `i18n.js`. Each entry is `'English text': { de: '…', uk: '…' }`; edit the `de` / `uk` values, keep `{placeholders}` and the voice-part letters and text-format words (`[Verse 1]`, `## Tracks` …) as they are. The comment at the top of `i18n.js` explains plurals, how to add a language, and how to mark a new string in the code (`tx('…')`, `txn('…', n)` for counts). A string with no entry stays English.

## Settings and defaults

All settings and their defaults are in one file, `settings.js`. Only values that differ from the default are stored, so changing a default there reaches everyone who never changed that setting. To set something back for everyone, add a step such as `{ to: 2, reset: ['staffFollow'] }` at the end of `UPDATES` in that file; every device runs it once. Singers can do it themselves under Settings › **Reset to defaults…**, for one group or for everything. Language, voices, songs, playlists and storage keys are never part of a reset.

## Source files

The app's program is in `src/app/*.ts` (TypeScript). The files are pieces of one script: they are joined in name order into `app.js` and share one scope, so there are no imports. The types they share are in `src/globals.d.ts`. Everything else (`index.html`, `app.css`, `cloud.js`, `format.js`, `i18n.js`, `sw.js` …) is used as it is.

`npm install` once, then `npm run build`. It checks all types and builds the site into `_site/`. Built files are never committed: there is no `app.js` or `version.js` in this repository.

## Preview version (`/next/`, switched off)

A second copy of the app, for trying risky changes with songs of its own. To publish it, set `PREVIEW: 'on'` at the top of `.github/workflows/pages.yml`; `'off'` takes it down again. While it is off, a preview installed on a phone still opens, with its songs, but gets no updates.

The build always makes it, in `_site/next/`, from the same source, and the tests always run on it. It has its own storage names (see `tools/build.mjs`), because both versions share the browser's storage for the site, and it can't upload. **Copy my songs** copies the app's songs into it; nothing goes back.

## Tests

`npm test` builds the site and runs the app in a real browser (Playwright). Files in `tests/expected/` hold what the timing, point and text logic returned before the code migration; a difference there means songs are read or changed differently. After each push GitHub runs them again, also in Safari's engine as an iPhone (`IPHONE=1`).

## Releasing

Push to `main`. GitHub checks the types, builds the site and publishes it (`.github/workflows/pages.yml`; Settings › Pages › Source is **GitHub Actions**). If the build fails, the version that is online stays.

The build writes `version.js`: the version is the time of the last commit that changed the app, is shown at the bottom of the library and names the offline copy. It also holds a hash of every app file: phones switch to a new version only when all its files are downloaded and match. A new app file must be added to the lists in `tools/build.mjs`.

To go back to an earlier state, `git revert` the commits and push. Phones take it like any update. The last version before the move to TypeScript is commit `9b1303a`.
