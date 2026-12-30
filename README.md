# PracticePro

**Practice like a pro.**

PracticePro helps singers and musicians learn and practice their parts. It plays a recording while the score and lyrics follow along.

It's a web app designed for phones first, and it also works in the browser on a tablet or computer. It can work offline, and you don't need an account.

- **[Use PracticePro now](https://d-huynh.github.io/practicepro/)** right in your browser
- **[Install it on your device](#install-it-on-your-phone-or-computer)** (optional)

## Who it's for

- **Singers and musicians:**
  - **Follow along** in the score and lyrics while the music plays, and learn your part. The app is designed for small screens like a phone, so it's practical for practicing on the way.
  - **Use it as a digital sheet music viewer** for practicing or in rehearsals, even without a recording.
- **Anyone who helps others learn:** prepare a song once, with its timing, and share it with your friends.

## What it does

- **Follows the music.** The score, the lyrics or both scroll along, and the current spot lights up.
- **Puts your voice first.** Choose S, A, T or B to open your practice track and highlight your lines.
- **Practice the hard bits with easy navigation.** Tap a lyric line, a measure or a section to jump there, or loop a passage.
- **Slow the music down** without changing the pitch.
- **Uses your own material.** Add audio files, a PDF or photos of the score, and the lyrics. YouTube links are coming soon.
- **Works offline** with songs saved on your device.

The app is in English, German and Ukrainian.

## Getting started

**With a shared playlist:** tap the link you were given, or tap **Playlists** in the app and enter the code. Then pick a song and press play.

**With your own song:** tap **New piece** and add your files. Then tap **Edit**, start recording with **●**, and tap **Next** at each line or spot in the score. Tap **Done** when you're finished.

The editor is where you add lyrics, mark spots in the score and set the timing: see [Prepare a song in the editor](#prepare-a-song-in-the-editor).

## Questions and answers

### What is this app?

A practice tool. It connects a recording with the score and lyrics you already have.

### What is it not?

- **Not a platform for sharing songs.** There is no public list of songs to search or browse.
- **Not a notation reader.** It doesn't read the notes in your score or play them for you. The sound comes from the recording.

### Why use this app?

- **Phone first**, with easy navigation.
- **Easy to time a recording**, with bar and lyrics detection on the score.
- **Lightweight and works offline.** Everything runs on your device, without any AI.

### Where are my songs stored?

- **Files you open yourself stay on your device.** Use **Share** to save a backup: clearing your browser's data deletes them.
- **You choose whether to share a song or a playlist.** Send files, or use your private online storage.
- **Load songs from an online playlist your friends share, and make them available offline.** Get updates when your friend changes the playlist, or not at all: your choice.

### Is the online storage private?

- **Links are unlisted.** They aren't published anywhere, but anyone who has the link or code can open the playlist.
- **Playlists can be password protected.** Then people also need the password.
- **Recordings can be encrypted**, along with the scores and lyrics, when the playlist has a password.

### How can I share a song?

Send it as a file, or upload it to your own online storage and share the link. Cloudflare R2 works now. Coming soon: AWS S3, and opening a song from a link to its bundle (one file with the recording, score and timings).

### Which songs can I share?

Only share material you're allowed to share. Sheet music and recordings are often protected by copyright. You are completely responsible for what you share.

## Install it on your phone or computer

You can use PracticePro in the browser right away. Installing gives it its own icon and window, like any other app. It isn't in the app stores: [open PracticePro](https://d-huynh.github.io/practicepro/) in your browser, then follow the steps for your device.

| Device | Steps |
| --- | --- |
| **iPhone, iPad** (Safari) | Tap **Share** (on newer iPhones, tap **⋯** first), then **Add to Home Screen**. Keep **Open as Web App** on if you see it, and tap **Add**. |
| **Mac** (Safari, macOS Sonoma or later) | Choose **File › Add to Dock**. |
| **Android** (Chrome) | Tap **⋮**, then **Install and create shortcut** (or **Add to Home screen**), then **Install**. |
| **Windows, Mac, Linux** (Chrome) | Click the install icon in the address bar, or **⋮ › Cast, save, and share › Install page as app**. |
| **Windows, Mac, Linux** (Edge) | Click **⋯ › More tools › Apps › Install this site as an app**. |
| **Windows** (Firefox) | Click the web apps button in the address bar. |

**Using Safari?** Install the app before you add songs. The installed app doesn't share songs with Safari, so open your playlist inside the app: tap **Playlists** and enter the code.

## Prepare a song in the editor

Open a song and tap **Edit**.

- **Lyrics:** type or paste the text. With a PDF that isn't a scan, **Fill from PDF** can write it for you, or add bar numbers to your own text.
- **Score:** tap **Point** and **Add**, then tap the page at each spot the score should follow. The app can also detect the staves, bars and lyrics on the page.
- **Timing:** tap **●** and press play, then tap **Next** as the music reaches each line or point. **Undo** takes back a mistake.

### Tags in the lyrics

Tags are short notes in square brackets:

- `[Verse 1]` starts a section
- `[T+B]` marks lines for tenors and basses
- `[#17]` links a line to bar 17
- `[Key: D]` shows the key. Not sure which key it is? Type the sharps or flats, such as `[Key: ##`, and pick the major or minor key.
- `[mf]` or `[cresc.]` marks the dynamics
- `[! Shh, the basses have the melody!]` is a note to the singers. Add it in other languages too, such as `[!de Psst, der Bass hat die Melodie!]`, and singers see the one in their app language.

See the [full list of tags](docs/tags.md).

## More

- [What's new](CHANGELOG.md): the latest changes in the app
- [Sharing and online storage](docs/online-storage.md): for whoever uploads the playlists
- [Notes for developers](docs/developers.md)
