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
