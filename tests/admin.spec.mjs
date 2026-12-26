// Online storage (admin.html) against a bucket in memory: names of the files online, and singers whose copy still knows the old ones.
import { test, expect, start, inApp, stored } from './helpers.mjs';

test.beforeEach(({ }, info) => { test.skip(info.project.name !== 'live', 'one browser is enough; the preview version has no online storage'); });
test.use({ serviceWorkers: 'block' });   // its requests would pass the bucket by

const PUB = 'https://pub-test.r2.dev', S3 = 'acc.r2.cloudflarestorage.com';
function wav(sec = 1) {
  const n = 8000 * sec, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': 'authorization,content-type,cache-control,x-amz-date,x-amz-content-sha256' };
// files: Map key -> { body, type }. fail(method, key): this request gets an error.
async function bucket(page, files, opt = {}) {
  const answer = (route, key, write) => {
    const q = route.request(), m = q.method(), send = (status, body = '', type = 'text/plain') => route.fulfill({ status, body: m === 'HEAD' ? '' : body, headers: { ...cors, 'content-type': type } });
    if (m === 'OPTIONS') return send(204);
    if (opt.fail?.(m, key)) return send(500);
    if (write && m === 'PUT') { files.set(key, { body: q.postDataBuffer() || Buffer.alloc(0), type: q.headers()['content-type'] }); return send(200); }
    if (write && m === 'DELETE') { files.delete(key); return send(204); }
    const f = files.get(key); return f ? send(200, f.body, f.type) : send(404);
  };
  await page.context().route(u => u.hostname === S3, route => {
    const u = new URL(route.request().url()), key = decodeURIComponent(u.pathname).replace(/^\/bucket\/?/, '');
    if (!key) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/xml' }, body: `<ListBucketResult>${[...files.keys()].filter(k => k.startsWith(u.searchParams.get('prefix'))).map(k => `<Contents><Key>${k}</Key></Contents>`).join('')}</ListBucketResult>` });
    return answer(route, key, true);
  });
  await page.context().route(u => u.origin === PUB, route => answer(route, new URL(route.request().url()).pathname.slice(1), false));
}
const json = (files, key) => JSON.parse(files.get(key).body.toString());
const media = files => [...files.keys()].filter(k => k.startsWith('m/')).sort();
const R = '[a-km-np-z2-9]{12}';

// Opens the app with two songs, then Online storage with its keys unlocked.
const piece = (id, title) => ({ id, title, part: '', created: 1000, updated: 1000, layoutChosen: true, anchors: [], score: { kind: 'lyrics', text: 'One line', breaks: [] },
  tracks: [{ id: id + '-s', name: title + ' Soprano.wav', type: 'audio/wav', label: '' }, { id: id + '-b', name: 'x.wav', type: 'audio/wav', label: 'Bass' }] });
async function setUp(page, files, opt) {
  await start(page); await bucket(page, files, opt);
  await page.evaluate(async ({ pieces, bytes, pub }) => {
    for (const p of pieces) { await PP.idb.put('pieces', p); for (const t of p.tracks) await PP.idb.put('media', { id: t.id, name: t.name, type: t.type, size: bytes.length, added: Date.now(), blob: new Blob([new Uint8Array(bytes)], { type: t.type }) }); }
    PP.ls.set('r2', { account: 'acc', bucket: 'bucket', publicUrl: pub, name: 'k', enc: { ct: 'x' } }); PP.ls.set('mediaBase', pub);
    sessionStorage.setItem('pp.r2s', JSON.stringify({ keyId: 'id', secret: 'secret' }));
  }, { pieces: [piece('one', 'Let It Go'), piece('two', 'Big Hit')], bytes: [...wav()], pub: PUB });
  await page.goto('admin.html');
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function addSong(page, title, name) {
  await button(page, 'Add pieces').click(); await page.locator('button.opt', { hasText: title }).click();
  if (name != null) await page.getByLabel('File name online').fill(name);
  await button(page, 'Upload 1').click(); await expect(button(page, 'Copy link')).toBeVisible();
}
async function newPlaylist(page) {
  await button(page, 'New playlist').click(); await expect(page.locator('#plTitle')).toBeFocused(); await page.locator('#plTitle').fill('Choir'); await button(page, 'Create').click();
  await expect(button(page, 'Add pieces')).toBeVisible();
}

test('the review before an upload lists what changed', { tag: '@key' }, async ({ page }) => {
  const files = new Map(); await setUp(page, files); await newPlaylist(page); await addSong(page, 'Big Hit');
  await page.goto('./'); await page.waitForFunction(() => window.PPBoot?.started());
  await page.evaluate(async () => { const p = await PP.idb.get('pieces', 'two'); p.title = 'Bigger'; p.tracks[1].label = 'Tenor'; p.updated = Date.now(); await PP.idb.put('pieces', p); });
  await page.goto('admin.html#upload=two');
  await expect(page.locator('.song-info')).toContainText('Title: “Big Hit” → “Bigger”'); await expect(page.locator('.song-info')).toContainText('Bass → Tenor');
});
test('names are chosen while uploading, and stay out of the files added later', async ({ page }) => {
  const files = new Map(); await setUp(page, files); await newPlaylist(page);
  await addSong(page, 'Let It Go', 'Winter 1');
  expect(media(files)).toEqual([expect.stringMatching(`^m/winter-1-bass-${R}\\.wav$`), expect.stringMatching(`^m/winter-1-soprano-${R}\\.wav$`)]);
  expect([...files.keys()].join()).not.toContain('let-it-go');
  // Without a choice: the title once, and the voice part.
  await addSong(page, 'Big Hit');
  expect(media(files).filter(k => k.includes('big'))).toEqual([expect.stringMatching(`^m/big-hit-bass-${R}\\.wav$`), expect.stringMatching(`^m/big-hit-soprano-${R}\\.wav$`)]);
  // A track added later follows the chosen name.
  await page.evaluate(async () => { const p = await PPA.idb.get('pieces', 'one'), m = await PPA.idb.get('media', 'one-s'); p.tracks.push({ id: 'one-a', name: 'Let it go Alto.wav', type: 'audio/wav', label: '' }); p.updated = Date.now(); await PPA.idb.put('media', { ...m, id: 'one-a' }); await PPA.idb.put('pieces', p); });
  await page.reload(); await page.locator('.piece-item', { hasText: 'Choir' }).click();
  await button(page, 'Upload changes').click();
  await expect.poll(() => media(files).filter(k => k.includes('alto'))).toEqual([expect.stringMatching(`^m/winter-1-alto-${R}\\.wav$`)]);
});

test('a playlist made on the device asks for the names too', async ({ page }) => {
  const files = new Map(); await setUp(page, files);
  await page.evaluate(() => localStorage.setItem('pp.localPls', JSON.stringify([{ id: 'lpx', title: 'Mine', songs: ['one'], updated: 1 }])));
  await page.goto('about:blank'); await page.goto('admin.html#localpl=lpx');
  await expect(page.locator('#plTitle')).toBeFocused();   // the page puts the cursor there just after it opens
  await page.getByLabel('File name online').fill('');   // random characters only
  await expect(page.getByLabel('File name online')).toHaveValue('');
  await button(page, 'Upload 1 song').click(); await expect(button(page, 'Copy link')).toBeVisible();
  expect(media(files)).toEqual([expect.stringMatching(`^m/bass-${R}\\.wav$`), expect.stringMatching(`^m/soprano-${R}\\.wav$`)]);
});

for (const protect of [false, true]) test(`renaming keeps ${protect ? 'an encrypted' : 'a'} song playing on devices that know the old names`, async ({ page }) => {
  const files = new Map(); await setUp(page, files); await newPlaylist(page); await addSong(page, 'Let It Go');
  if (protect) {
    await button(page, 'Add password…').click(); await expect(page.locator('#plPw1')).toBeFocused(); await page.locator('#plPw1').fill('password1'); await page.locator('#plPw2').fill('password1');
    await page.locator('#panel button.primary').click(); await expect(button(page, 'Copy link with password')).toBeVisible({ timeout: 20000 });
  }
  const key = [...files.keys()].find(k => k.startsWith('s/')), before = media(files);
  // A singer's copy: a saved song without audio on the device.
  const saved = await page.evaluate(async () => (await PPA.idb.get('pieces', 'one')).pub);
  const old = await page.evaluate(() => JSON.parse(localStorage.getItem('pp.plSongs')));
  await button(page, 'File names…').click();
  await expect(button(page, 'Rename')).toBeDisabled();
  await page.getByLabel('File name online').fill('Song 7'); await button(page, 'Rename 2 files').click();
  await expect(button(page, 'Copy link')).toBeVisible();
  const ext = protect ? 'enc' : 'wav', after = media(files);
  expect(after).toEqual([expect.stringMatching(`^m/song-7-bass-${R}\\.${ext}$`), expect.stringMatching(`^m/song-7-soprano-${R}\\.${ext}$`)]);
  expect(before.some(k => files.has(k))).toBe(false);
  if (!protect) expect(Object.values(json(files, key).files).sort()).toEqual(after);
  const own = await page.evaluate(async () => (await PPA.idb.get('pieces', 'one')).pub);
  expect(Object.values(own.media).sort()).toEqual(after);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pp.plSongs')))).not.toEqual(old);
  await expect(page.getByText('Upload needed')).toHaveCount(0);

  await page.evaluate(async s => {
    const p = await PPA.idb.get('pieces', 'one'); delete p.pub; p.src = { key: s.key, files: s.media, sizes: s.sizes, k: s.k }; await PPA.idb.put('pieces', p);
    for (const id of ['one-s', 'one-b']) await PPA.idb.put('media', { id: 'gone-' + id });
    await new Promise(r => { const q = indexedDB.open('practicepro'); q.onsuccess = () => { const t = q.result.transaction('media', 'readwrite'); t.objectStore('media').delete('one-s'); t.objectStore('media').delete('one-b'); t.oncomplete = () => { q.result.close(); r(); }; }; });
  }, saved);
  // The song list: before it shows, the online part of the app hasn't started yet and nobody could open a song.
  await page.goto('./'); await expect(page.locator('#pieceList li').first()).toBeVisible();
  await page.evaluate(() => PP.openPiece('one'));
  await expect.poll(async () => Object.values((await stored(page, 'one')).src.files).sort()).toEqual(after);
  await expect.poll(() => inApp(page, 'audio.error ? "error" : audio.fileDuration')).toBeCloseTo(1, 1);
});

test('when storing the new files fails, the song keeps its old ones', async ({ page }) => {
  const files = new Map(); let broken = false;
  await setUp(page, files, { fail: (m, k) => broken && m === 'PUT' && /^m\/song-7-bass/.test(k) });
  await newPlaylist(page); await addSong(page, 'Let It Go');
  const before = media(files); broken = true;
  await button(page, 'File names…').click(); await page.getByLabel('File name online').fill('Song 7'); await button(page, 'Rename 2 files').click();
  await expect(page.locator('#toast')).toContainText('500'); await expect(button(page, 'Rename 2 files')).toBeEnabled();
  expect(media(files)).toEqual(before);
  expect(Object.values(json(files, [...files.keys()].find(k => k.startsWith('s/'))).files).sort()).toEqual(before);
});

test('a playlist made on the device is protected from the start: password and encryption per song', { tag: '@key' }, async ({ page }) => {
  const files = new Map(), puts = []; let broken = true;
  await setUp(page, files, { fail: (m, k) => { if (m === 'PUT') puts.push(k); return broken && m === 'PUT' && /^m\/big-hit/.test(k); } });
  await page.evaluate(() => localStorage.setItem('pp.localPls', JSON.stringify([{ id: 'lpx', title: 'Mine', songs: ['one', 'two'], updated: 1 }])));
  await page.goto('about:blank'); await page.goto('admin.html#localpl=lpx'); await expect(page.locator('#plTitle')).toBeFocused();
  await expect(page.locator('#plPw1')).toBeHidden();
  await page.getByLabel('Protect with a password').check(); await expect(page.locator('#plPw1')).toBeFocused();
  await page.locator('#plPw1').fill('password1'); await page.locator('#plPw2').fill('password2');
  await page.locator('#panel form button.primary').click(); await expect(page.locator('#panel [role=alert]')).toContainText('match'); expect(puts).toEqual([]);
  await page.locator('#plPw2').fill('password1'); await page.locator('#encp-two').uncheck();
  await button(page, 'Upload 2 songs · 1 song encrypted').click();
  // The second song fails: the playlist is already locked, and the next try carries on in it with the same password.
  await expect(button(page, 'Try again')).toBeEnabled({ timeout: 20000 }); await expect(page.locator('#lpProtect')).toBeDisabled(); await expect(page.locator('#plPw1')).toBeHidden();
  broken = false; await button(page, 'Try again').click();
  await expect(button(page, 'Copy link with password')).toBeVisible({ timeout: 20000 });
  const pls = [...files.keys()].filter(k => k.startsWith('pl/')); expect(pls).toHaveLength(1);
  const raw = json(files, pls[0]); expect(Object.keys(raw).sort()).toEqual(['ct', 'format', 'iv', 'lock', 'version']);
  const pl = await page.evaluate(async r => PPF.crypt.openPlaylist(r, await PPF.crypt.passKey('password1', r.lock.salt, r.lock.iter)), raw);
  expect(pl.songs.map(s => [s.title, !!s.k])).toEqual([['Let It Go', true], ['Big Hit', false]]);
  expect(media(files).map(k => k.replace(/-[a-z0-9]{12}\./, '.'))).toEqual(['m/big-hit-bass.wav', 'm/big-hit-soprano.wav', 'm/let-it-go-bass.enc', 'm/let-it-go-soprano.enc']);
  // The app in this tab opens it without asking, and its key isn't readable text.
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('plKey.');
  await page.goto('./'); await expect(page.locator('.lib-inner').first()).toContainText('Mine'); await expect(page.locator('.lib-inner').first()).not.toContainText('Enter the password');
});

/* A new password that also locks out old copies (runRekey in admin.js). */
// "Choir" (password1) with Let It Go encrypted and Big Hit plain; "Second" has Let It Go too, without a password.
async function lockedChoir(page, files, opt) {
  await setUp(page, files, opt); await newPlaylist(page); await addSong(page, 'Let It Go'); await addSong(page, 'Big Hit');
  await button(page, 'Add password…').click(); await page.locator('#plPw1').fill('password1'); await page.locator('#plPw2').fill('password1'); await page.locator('.opt', { hasText: 'Big Hit' }).getByRole('checkbox').uncheck();
  await page.locator('#panel form button.primary').click(); await expect(button(page, 'Copy link with password')).toBeVisible({ timeout: 20000 });
  await button(page, '‹ All playlists').click(); await button(page, 'New playlist').click(); await page.locator('#plTitle').fill('Second'); await button(page, 'Create').click(); await addSong(page, 'Let It Go');
  await button(page, '‹ All playlists').click(); await page.locator('.piece-item', { hasText: 'Choir' }).click();
}
async function changePw(page, pw = 'password2') {
  await button(page, 'Change…').click(); await page.locator('#plPw1').fill(pw); await page.locator('#plPw2').fill(pw); await page.locator('#plOut').check(); await page.locator('#panel form button.primary').click();
}
// Everything in the bucket, read as a singer who knows these passwords would: per playlist the password that opens it, and its
// songs with the size of each file after decrypting. Fails when a song can't be read.
const readAll = (page, files, pws) => page.evaluate(async ([all, pws]) => {
  const C = PPF.crypt, text = k => JSON.parse(new TextDecoder().decode(C.unb64(all[k]))), out = {};
  for (const key of Object.keys(all).filter(k => k.startsWith('pl/'))) {
    let j = text(key), by = null;
    if (C.isLocked(j)) { const raw = j; j = null; for (const pw of pws) try { j = await C.openPlaylist(raw, await C.passKey(pw, raw.lock.salt, raw.lock.iter)); by = pw; break; } catch {} if (!j) { out[key.replace(/^pl\/|-[^-]*$/g, '')] = 'locked'; continue; } }
    const songs = {};
    for (const s of j.songs) {
      const raw = text(s.key); let m = raw, k = null;
      if (C.isSealed(raw)) { m = null; for (const x of [s.k, s.next?.k]) if (x && !m) try { m = await C.readMap(raw, x); k = x; } catch {} if (!m) throw new Error('no key for ' + s.title); }
      const sizes = []; for (const mk of Object.values(m.files)) { if (!all[mk]) throw new Error(`${s.title}: ${mk} is gone`); const b = C.unb64(all[mk]); sizes.push(k ? (await C.openBytes(k, b)).byteLength : b.length); }
      songs[s.title] = { sealed: !!k, sizes, next: !!s.next };
    }
    out[key.replace(/^pl\/|-[^-]*$/g, '')] = { by, songs, rekey: !!j.rekey };
  }
  return out;
}, [Object.fromEntries([...files].map(([k, f]) => [k, f.body.toString('base64')])), pws]);
const ALL = { 'Let It Go': { sealed: true, sizes: [8044, 8044], next: false }, 'Big Hit': { sealed: false, sizes: [8044, 8044], next: false } };
const DONE = { choir: { by: 'password2', songs: ALL, rekey: false }, second: { by: null, songs: { 'Let It Go': ALL['Let It Go'] }, rekey: false } };

test('a new password can lock out copies already downloaded', { tag: '@key' }, async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files);
  const before = media(files), old = await page.evaluate(async () => (await PPA.idb.get('pieces', 'one')).pub);
  // Without a new password it makes no sense.
  await button(page, 'Change…').click(); await page.locator('#plOut').check(); await page.locator('#panel form button.primary').click(); await expect(page.locator('#panel [role=alert]')).toContainText('needs a new password');
  await page.getByRole('button', { name: '‹ Back' }).click();
  page.on('dialog', d => d.accept()); await changePw(page);
  await expect(page.locator('#toast')).toContainText('locked out', { timeout: 20000 });
  expect(await readAll(page, files, ['password1', 'password2'])).toEqual(DONE);
  // The encrypted song's old files are gone and its map no longer opens with the old key; the plain song was left alone.
  const after = media(files); expect(after).toHaveLength(4); expect(before.filter(k => after.includes(k))).toEqual(before.filter(k => k.includes('big-hit')));
  expect(await page.evaluate(async ([raw, k]) => PPF.crypt.readMap(raw, k).then(() => 'opens', e => e.message), [json(files, old.key), old.k])).toBe('Wrong password.');
  // This device's own copy goes on working with the new one.
  const own = await page.evaluate(async () => (await PPA.idb.get('pieces', 'one')).pub); expect(own.k).not.toBe(old.k); expect(Object.values(own.media).every(k => files.has(k))).toBe(true);
  await expect(page.getByText('Upload needed')).toHaveCount(0);
});

test.describe(() => {
test.describe.configure({ mode: 'parallel' });
for (const part of [0, 1]) test(`locking out old copies can stop at any point and be continued (${part + 1} of 2)`, async ({ page }) => {
  test.setTimeout(180000);
  const files = new Map(); let left = Infinity, n = 0;
  await lockedChoir(page, files, { fail: (m, k) => m !== 'OPTIONS' && (n++, left-- <= 0) });
  page.on('dialog', d => d.accept());
  const was = new Map(files), local = await page.evaluate(async () => [await PPA.idb.get('pieces', 'one'), localStorage.getItem('pp.plSongs')]), oldFiles = Object.values(local[0].pub.media);
  const open = async pws => {   // the browser starts again and knows no playlist password
    await page.goto('about:blank'); await page.goto('admin.html'); await expect(page.locator('.piece-item')).toHaveCount(2);
    const locked = page.locator('.piece-item', { hasText: 'Locked playlist' });
    for (const pw of pws) if (await locked.count()) { await locked.click(); await page.locator('#plPwO').fill(pw); await button(page, 'Open').click(); const ok = page.locator('.admin-title', { hasText: 'Choir' }); await expect(ok.or(page.locator('#panel [role=alert]', { hasText: 'Wrong' }))).toBeVisible(); if (await ok.count()) return pw; await button(page, '‹ All playlists').click(); await expect(page.locator('.piece-item')).toHaveCount(2); }
    throw new Error('no password opens it');
  };
  let total = 0, continued = 0;
  for (let cut = part; ; cut += 2) {
    files.clear(); for (const [k, f] of was) files.set(k, f);
    await page.evaluate(async ([p, v]) => { await PPA.idb.put('pieces', p); localStorage.setItem('pp.plSongs', v); }, local);
    await open(['password1']); await expect(button(page, 'Change…')).toBeVisible(); await page.waitForLoadState('networkidle');
    n = 0; await button(page, 'Change…').click(); await page.locator('#plPw1').fill('password2'); await page.locator('#plPw2').fill('password2'); await page.locator('#plOut').check();
    left = cut; await page.locator('#panel form button.primary').click();
    await expect(page.locator('#toast.show').or(page.locator('#panel [role=alert]', { hasText: /\w/ }))).toBeVisible({ timeout: 20000 });
    const finished = left > 0; left = Infinity; total = cut;
    const s = await readAll(page, files, ['password1', 'password2']);   // throws when a song has lost its key or a file
    expect(Object.keys(s.choir.songs)).toEqual(['Let It Go', 'Big Hit']); expect(Object.keys(s.second.songs)).toEqual(['Let It Go']);
    if (oldFiles.some(k => !files.has(k))) expect(s.choir.songs).toEqual(ALL);   // old files go last
    if (finished) { expect(s).toEqual(DONE); break; }
    const pw = await open(['password1', 'password2']); expect(pw).toBe(s.choir.by);
    if (s.choir.rekey) { continued++; await button(page, 'Continue').click(); await expect(button(page, 'Change…')).toBeVisible({ timeout: 20000 }); expect(await readAll(page, files, ['password2'])).toEqual(DONE); expect(oldFiles.filter(k => files.has(k))).toEqual([]); }
    else if (pw === 'password2') expect(s).toEqual(DONE);   // only the last look at the result failed
    else expect(media(files).sort()).toEqual([...was.keys()].filter(k => k.startsWith('m/')).sort());   // it had not begun
    expect(media(files).length, `after stopping at request ${cut}`).toBe(4);
  }
  expect(total).toBeGreaterThan(20); expect(continued).toBeGreaterThan(8);
});
});

test('switching off encryption for one song can be continued too', async ({ page }) => {
  const files = new Map(); let broken = false; await lockedChoir(page, files, { fail: (m, k) => broken && m === 'PUT' && k.startsWith('s/') }); page.on('dialog', d => d.accept());
  broken = true; await page.locator('.song-card', { hasText: 'Let It Go' }).getByLabel('Encrypted').uncheck(); await expect(button(page, 'Continue')).toBeVisible();
  // From the other playlist too: neither can be changed before it is done.
  await button(page, '‹ All playlists').click(); await expect(page.locator('.piece-item', { hasText: 'Choir' })).toContainText('Encryption not finished'); await page.locator('.piece-item', { hasText: 'Second' }).click(); await expect(button(page, 'Continue')).toBeVisible();
  broken = false; await button(page, 'Continue').click(); await expect(button(page, 'Change…')).toBeVisible();
  const s = await readAll(page, files, ['password1']); expect(s.choir.songs['Let It Go']).toEqual({ sealed: false, sizes: [8044, 8044], next: false }); expect(s.second.songs['Let It Go'].sealed).toBe(false); expect(media(files)).toHaveLength(4);
});

test('singers: the new password goes on playing, an old copy is locked out', async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files); page.on('dialog', d => d.accept());
  const code = [...files.keys()].find(k => k.startsWith('pl/choir')).slice(3, -5);
  // A singer's device: only what a download leaves there.
  const singer = await page.evaluate(async () => { const p = await PPA.idb.get('pieces', 'one'); p.src = { key: p.pub.key, files: p.pub.media, sizes: p.pub.sizes, k: p.pub.k }; delete p.pub; return p; });
  await changePw(page); await expect(page.locator('#toast')).toContainText('locked out', { timeout: 20000 });
  await page.evaluate(async ([p, code]) => {
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem('pp.partAsked', 'true'); localStorage.setItem('pp.mediaBase', JSON.stringify('https://pub-test.r2.dev')); localStorage.setItem('pp.playlists', JSON.stringify([{ code, title: 'Choir' }])); await PPF.keys.forget(code);
    await PPA.idb.put('pieces', p); await new Promise(r => { const q = indexedDB.open('practicepro'); q.onsuccess = () => { const t = q.result.transaction('media', 'readwrite'); t.objectStore('media').clear(); t.oncomplete = () => { q.result.close(); r(); }; }; });
  }, [singer, code]);
  const play = () => page.evaluate(async () => { const src = (await PP.idb.get('pieces', 'one')).src, id = 'one-s'; const get = s => PPX.streamBlob(s, id).then(b => b.size); return get(src).catch(async () => { const s = await PPX.refreshSrc('one'); return s ? get(s) : 'locked out'; }); });
  await page.goto('./'); await expect(page.locator('.lib-inner').first()).toContainText('Choir'); expect(await play()).toBe('locked out');
  await page.goto('about:blank'); await page.goto('./#pl=' + code); await page.locator('input[type=password]').first().fill('password2'); await page.locator('input[type=password]').first().press('Enter');
  await expect(page.locator('input[type=password]')).toHaveCount(0); await expect.poll(play).toBe(8044);
});

/* The encrypted songs' own keys on a device (PPF.keys in format.js): in the key store, where scripts can't read them. */
// The song's key as the playlists online have it.
const songKey = (files, name = 'second') => json(files, [...files.keys()].find(k => k.startsWith('pl/' + name))).songs[0].k;
// What a script on the page finds: does any storage have this text, and which song keys are stored (readable or not)?
const found = (page, text) => page.evaluate(async text => {
  const all = (name, store) => new Promise((ok, no) => { const r = indexedDB.open(name); r.onerror = () => no(r.error); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; });
  const keys = (await all('practicepro-keys', 'keys')).filter(k => k.id.startsWith('song:'));
  return { text: [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), JSON.stringify(await all('practicepro', 'pieces'))].map(s => s.includes(text)),
    stored: await Promise.all(keys.map(k => crypto.subtle.exportKey('raw', k.key).then(() => 'readable', () => 'hidden'))) };
}, text);
const HIDDEN = { text: [false, false, false], stored: ['hidden'] }, codeOf = (files, name) => [...files.keys()].find(k => k.startsWith('pl/' + name)).slice(3, -5);
const plays = page => page.evaluate(async () => (await PPX.streamBlob((await PP.idb.get('pieces', 'one')).src, 'one-s').catch(e => ({ size: e.message }))).size);
// A singer's device as an older version left it: the playlist and its song with the readable key, no audio.
async function oldSinger(page, files) {
  await page.goto('./'); await page.waitForFunction(() => window.PPBoot?.started());
  await page.evaluate(async ([code, j]) => {
    const p = await PP.idb.get('pieces', 'one'), s = j.songs[0]; p.src = { key: p.pub.key, files: p.pub.media, sizes: p.pub.sizes, k: s.k }; delete p.pub; await PP.idb.del('pieces', 'two'); await PP.idb.del('media', 'one-s');
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem('pp.partAsked', 'true'); localStorage.setItem('pp.mediaBase', JSON.stringify('https://pub-test.r2.dev')); localStorage.setItem('pp.playlists', JSON.stringify([{ code, title: 'Second' }]));
    localStorage.setItem('pp.plCache.' + code, JSON.stringify({ ...j, _code: code, _at: Date.now() })); await PP.idb.put('pieces', p);
    await new Promise(r => { const q = indexedDB.open('practicepro-keys'); q.onsuccess = () => { const t = q.result.transaction('keys', 'readwrite'); t.objectStore('keys').clear(); t.oncomplete = () => { q.result.close(); r(); }; }; });
  }, [codeOf(files, 'second'), json(files, 'pl/' + codeOf(files, 'second') + '.json')]);
}
const restart = async page => { await page.goto('about:blank'); await page.goto('./'); await page.waitForFunction(() => window.PPBoot?.started()); };

test('online storage: an encrypted song’s key can’t be read on the device, and changes still reach every playlist', { tag: '@key' }, async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files); const key = songKey(files);
  expect(key).toMatch(/^[\w+/]{43}=$/); expect(await found(page, key)).toEqual(HIDDEN);
  // A changed song goes online under the same key, although this device only has the key's name.
  await page.evaluate(async () => { const p = await PPA.idb.get('pieces', 'one'); p.title = 'Let It Snow'; p.updated = Date.now(); await PPA.idb.put('pieces', p); });
  await page.reload(); await page.locator('.piece-item', { hasText: 'Locked playlist' }).click(); await page.locator('#plPwO').fill('password1'); await button(page, 'Open').click(); await button(page, 'Upload changes').click();
  await expect.poll(() => json(files, 'pl/' + codeOf(files, 'second') + '.json').songs[0].title).toBe('Let It Snow'); await page.waitForLoadState('networkidle');
  expect(songKey(files)).toBe(key); const s = await readAll(page, files, ['password1']); expect(Object.keys(s.choir.songs)).toEqual(['Let It Snow', 'Big Hit']); expect(s.second.songs['Let It Snow'].sealed).toBe(true);
  // After locking out old copies the new key is hidden too.
  page.on('dialog', d => d.accept()); await changePw(page); await expect(page.locator('#toast')).toContainText('locked out', { timeout: 20000 });
  expect(songKey(files)).not.toBe(key); expect((await found(page, songKey(files))).text).toEqual([false, false, false]);
});

test('a song whose key only this device knows by name gets a new one, but not while a locked playlist may need the old one', async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files); const key = songKey(files), change = () => page.evaluate(async () => { const p = await PPA.idb.get('pieces', 'one'); p.title += '!'; p.updated = Date.now(); await PPA.idb.put('pieces', p); });
  files.delete('pl/' + codeOf(files, 'second') + '.json'); await change();
  await page.evaluate(() => localStorage.removeItem('pp.plKeys')); await page.goto('about:blank'); await page.goto('admin.html'); await expect(page.locator('.piece-item', { hasText: 'Locked playlist' })).toBeVisible();
  const was = [...files.keys()].sort();
  await button(page, 'New playlist').click(); await page.locator('#plTitle').fill('Third'); await button(page, 'Create').click();
  await button(page, 'Add pieces').click(); await page.locator('button.opt', { hasText: 'Let It Go' }).click(); await button(page, 'Upload 1').click();
  await expect(page.locator('#toast')).toContainText('locked here'); expect([...files.keys()].filter(k => !k.startsWith('pl/third')).sort()).toEqual(was);
  expect((await readAll(page, files, ['password1'])).choir.songs['Let It Go'].sealed).toBe(true);
  // Without that playlist nobody needs the old key.
  files.delete('pl/' + codeOf(files, 'choir') + '.json'); await page.goto('about:blank'); await page.goto('admin.html'); await page.locator('.piece-item', { hasText: 'Third' }).click(); await addSong(page, 'Let It Go');
  expect((await readAll(page, files, [])).third.songs).toEqual({ 'Let It Go!': { sealed: true, sizes: [8044, 8044], next: false } }); expect(songKey(files, 'third')).not.toBe(key);
});

test('a song key saved readable by an older version is moved, and the song goes on playing', { tag: '@key' }, async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files); const key = songKey(files); await oldSinger(page, files);
  expect((await found(page, key)).text).toEqual([true, false, true]);
  await restart(page); await expect.poll(() => found(page, key)).toEqual(HIDDEN); expect(await plays(page)).toBe(8044);
  await restart(page); expect(await plays(page)).toBe(8044); expect(await found(page, key)).toEqual(HIDDEN);
  // A stored key that got lost comes back with the playlist.
  await page.evaluate(async () => { await new Promise(r => { const q = indexedDB.open('practicepro-keys'); q.onsuccess = () => { const t = q.result.transaction('keys', 'readwrite'); t.objectStore('keys').clear(); t.oncomplete = () => { q.result.close(); r(); }; }; }); });
  await page.goto('about:blank'); await page.goto('./#pl=' + codeOf(files, 'second')); await page.waitForFunction(() => window.PPBoot?.started()); await expect.poll(() => plays(page)).toBe(8044);
  // Removing the playlist removes the key as well.
  await page.locator('.pl-more').first().click(); await page.getByText('Remove from this device').click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove', exact: true }).click(); await expect.poll(async () => (await found(page, key)).stored).toEqual([]);
});

for (const how of ['can’t be stored', 'is stored wrongly']) test(`when a song key ${how}, the readable one stays and works`, { tag: '@key' }, async ({ page }) => {
  const files = new Map(); await lockedChoir(page, files); const key = songKey(files); await oldSinger(page, files);
  await page.addInitScript(async wrong => {
    const bad = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['decrypt']), put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v) { if (this.name === 'keys' && !localStorage.getItem('works')) { if (!wrong) throw new Error('no room'); v = { ...v, key: bad }; } return put.call(this, v); };
  }, how === 'is stored wrongly');
  await restart(page); await page.waitForTimeout(500); expect(await found(page, key)).toEqual({ text: [true, false, true], stored: [] }); expect(await plays(page)).toBe(8044);
  await page.evaluate(() => localStorage.setItem('works', '1')); await restart(page); await expect.poll(() => found(page, key)).toEqual(HIDDEN); expect(await plays(page)).toBe(8044);
});
