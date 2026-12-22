// The app as a singer uses it.
import { test, expect, offline, start, inApp, openSong, openExample, stored, song, EXAMPLE } from './helpers.mjs';

test('first start shows the example song', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  await expect(page.locator('#bootFail')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('plays, follows the text and pauses', async ({ page }) => {
  await start(page); await openExample(page);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.currentTime'), { timeout: 15000 }).toBeGreaterThan(1);
  expect(await inApp(page, 'curIdx')).toBeGreaterThanOrEqual(0);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.paused')).toBe(true);
});

test('draws the PDF with its points', async ({ page }) => {
  await start(page); await openExample(page);
  await expect(page.locator('.page canvas').first()).toBeVisible();
  await expect.poll(() => page.locator('.dot').count()).toBeGreaterThan(5);
});

test('an edited text is still there after a reload', async ({ page }) => {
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

test('a shared file brings the whole song back', async ({ page }) => {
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

test('starts and opens a song without a connection', async ({ page, context }) => {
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
