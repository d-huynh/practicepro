# PracticePro

Practice your part: audio, score and lyrics in sync. A static PWA (no build step) served by GitHub Pages.
Music and scores never go in this repository: shared playlists live in a Cloudflare R2 bucket under random names.

- App: `index.html`, `app.js` (player, editor, library), `cloud.js` (playlists and publishing), `sw.js` (offline), `config.js` (R2 public URL)
- Libraries are vendored in `vendor/` (fflate 0.8.2, PDF.js 3.11.174) so the app works offline.

## How sharing works

- A playlist is `pl/<code>.json` in the bucket, where the code is 10 random characters (about 50 bits). Each piece is `s/<20 random characters>.zip`, the same bundle as Share > Whole piece.
- There is no list anywhere. Singers open a link like `https://d-huynh.github.io/practicepro/#pl=abcde23456`, or type the code under **Playlist code**. Downloaded pieces are stored on their device and work offline.
- The admin (you) uploads straight from the browser to R2 with an API key kept in that browser's localStorage. Open the app with `#admin` once to show **Settings > Publishing**.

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
6. Open `https://d-huynh.github.io/practicepro/#admin` and enter the account ID, bucket, both keys and the public URL. **Save and test** checks the connection.

Security notes: the key can only touch this one bucket. It is stored in the browser for `d-huynh.github.io`, which every GitHub Pages site under that account shares, so only enter it on your own device and only publish sites you trust there. Anyone who has a playlist code can download its pieces; a code can't be revoked except by deleting the playlist and making a new one.
