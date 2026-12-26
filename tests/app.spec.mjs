// The app as a singer uses it.
import { test, expect, offline, ownSite, start, inApp, openSong, openExample, stored, song, EXAMPLE } from './helpers.mjs';

test('first start shows the example song', { tag: '@key' }, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  await expect(page.locator('#bootFail')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('plays, follows the text and pauses', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.currentTime'), { timeout: 15000 }).toBeGreaterThan(1);
  expect(await inApp(page, 'curIdx')).toBeGreaterThanOrEqual(0);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.paused')).toBe(true);
});

for (const fails of [1, 2]) test(`audio that can't be opened ${fails === 1 ? 'at first is tried again' : 'is loaded again when Play is tapped'}`, async ({ page }) => {
  await start(page);
  await page.evaluate(n => { const real = URL.createObjectURL; URL.createObjectURL = b => { const u = real.call(URL, b); if (/^audio/.test(b.type) && n-- > 0) URL.revokeObjectURL(u); return u; }; }, fails);
  await openExample(page);
  expect(await inApp(page, '!!audio.error')).toBe(fails > 1);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.currentTime'), { timeout: 15000 }).toBeGreaterThan(0.3);
});

test('draws the PDF with its points', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  await expect(page.locator('.page canvas').first()).toBeVisible();
  await expect.poll(() => page.locator('.dot').count()).toBeGreaterThan(5);
});

test('an edited text is still there after a reload', { tag: '@key' }, async ({ page }) => {
  await start(page); await openSong(page, song());
  await page.locator('#editBtn').click();
  await page.locator('#rawBtn').click();
  const ta = page.locator('#scoreMain textarea'); await expect(ta).toBeVisible();
  await ta.fill((await ta.inputValue()) + '\n\n[Outro]\n0:50 One last line');
  await page.locator('#rawBtn').click();
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('One last line');
  await page.reload();
  await page.waitForFunction(() => window.PPBoot?.started());
  const p = await stored(page, 'test-song');
  expect(p.score.text).toContain('One last line');
  expect(p.anchors.some(a => a.t === 50000)).toBe(true);
  expect(p.anchors.filter(a => a.t < 50000).map(a => a.t)).toEqual([0, 4000, 8000, 8500, 12000, 16000, 20000]);
});

test('opening and closing a song leaves its content alone', async ({ page }) => {
  await start(page); await openSong(page, song());
  const content = p => ({ title: p.title, score: p.score, anchors: p.anchors, tracks: p.tracks });
  await page.evaluate(() => PP.goLibrary());
  await expect(page.locator('#libView')).toBeVisible();
  await expect(page.locator('#pieceList')).toContainText('Test song');
  expect(content(await stored(page, 'test-song'))).toEqual(content(song()));
});

test('a shared file brings the whole song back', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  const r = await page.evaluate(async id => {
    const p = await PP.idb.get('pieces', id), before = PP.mapJSON(p);
    const made = await PP.buildBundle(p), blob = made.blob || made;
    for (const t of p.tracks) await PP.idb.del('media', t.id);
    await PP.goLibrary(); await PP.idb.del('pieces', id);
    await PP.importFile(new File([blob], 'song.zip'), false, true);
    const q = await PP.idb.get('pieces', before.id), m = await PP.idb.get('media', p.tracks[0].id);
    const strip = j => { const { updated, rev, tapOffsetMs, ...x } = j; return JSON.parse(JSON.stringify(x)); };
    return { before: strip(before), after: strip(PP.mapJSON(q)), audio: m.blob.size };
  }, EXAMPLE);
  expect(r.after).toEqual(r.before);
  expect(r.audio).toBeGreaterThan(100000);
});

test('starts and opens a song without a connection', { tag: '@key' }, async ({ page, context }) => {
  await start(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();   // now under the service worker's control
  await page.waitForFunction(() => navigator.serviceWorker.controller && window.PPBoot?.started());
  await offline(context);
  expect(await page.evaluate(() => fetch('version.js?fresh=1').then(() => 'online', () => 'offline'))).toBe('offline');
  await page.reload();
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  await openExample(page);
  await expect(page.locator('.page canvas').first()).toBeVisible();
});

test('loads only the language it shows, and switches to a new one without a connection', { tag: '@key' }, async ({ page, context }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  expect(await page.evaluate(() => [...document.scripts].filter(s => /\/lang\//.test(s.src)).length)).toBe(0);   // English needs none
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller && window.PPBoot?.started());
  await offline(context);
  for (const [lang, word] of [['de', 'Neues Stück'], ['uk', 'Новий твір'], ['en', 'New piece']]) {
    await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
    await expect(page.locator('#newBtn')).toHaveText(word);
    expect(await page.evaluate(() => Object.keys(window.PP_TEXTS || {}))).toEqual(lang === 'en' ? [] : [lang]);
  }
  expect(errors).toEqual([]);
});

test('an update never mixes two versions and leaves the songs alone', { tag: '@key' }, async ({ page, baseURL }) => {
  const site = await ownSite(baseURL);
  await start(page, site.url);
  await page.evaluate(s => PP.idb.put('pieces', s), song());
  const saved = () => page.evaluate(async () => ({ pieces: await PP.idb.all('pieces'), media: (await PP.idb.all('media')).map(m => [m.id, m.blob.size]) }));
  await page.evaluate(() => navigator.serviceWorker.ready); const was = await saved();
  // Which version the page and its program come from: both old or both new, never one of each.
  const runs = () => page.evaluate(() => !window.PPBoot?.started() ? 'loading' : [document.querySelector('meta[name=release]')?.content || 'old', self.__release || 'old'].join('+')).catch(() => 'loading');
  const ready = () => page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
  await page.reload(); await ready(); expect(await runs()).toBe('old+old');

  site.release('half');
  await page.reload(); await ready();
  // The half-published version is tried and refused.
  expect(await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {});
    const w = r.installing; if (w) await new Promise(ok => { const look = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', look); look(); });
    return !!r.waiting;
  })).toBe(false);
  await page.reload(); await ready(); expect(await runs()).toBe('old+old');

  site.release('new');
  const seen = new Set();
  await page.reload();
  await expect.poll(async () => { const v = await runs(); seen.add(v); return v; }, { intervals: [50], timeout: 20000 }).toBe('new+new');
  expect([...seen].filter(v => !['old+old', 'new+new', 'loading'].includes(v))).toEqual([]);
  await ready(); expect(await saved()).toEqual(was);
  await page.close(); site.close();
});
