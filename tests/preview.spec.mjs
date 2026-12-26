// The preview version (next/) shares the browser's storage with the current app, and must leave that alone.
import { test, expect, song } from './helpers.mjs';

const LIVE = 'http://localhost:4173/practicepro/', NEXT = LIVE + 'next/';
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'live'); });   // needs both, runs once
const ready = page => page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
// Everything the current app keeps on the device, read without the app itself.
const everything = page => page.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('practicepro'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const all = s => new Promise(res => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
  const pieces = await all('pieces'), media = (await all('media')).map(({ blob, ...m }) => ({ ...m, bytes: blob.size }));
  const files = {}; for (const k of (await caches.keys()).filter(k => k.startsWith('pp-'))) files[k] = (await (await caches.open(k)).keys()).map(r => r.url).sort();
  const out = { version: db.version, pieces, media, files, settings: Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('pp.'))) };
  db.close(); return out;
});

test('the preview version leaves the current app alone', async ({ page }) => {
  await page.context().route(u => u.hostname !== 'localhost', r => r.abort());
  await page.goto(LIVE); await ready(page);
  await page.evaluate(async s => {
    await PP.idb.put('media', { id: 'm1', name: 'a.mp3', type: 'audio/mpeg', size: 3, added: 1, blob: new Blob(['abc']) });
    await PP.idb.put('media', { id: 'unused', name: 'b.mp3', type: 'audio/mpeg', size: 3, added: 1, blob: new Blob(['xyz']) });   // startup cleaning would delete this one
    await PP.idb.put('pieces', s); PP.ls.set('myPart', 'T'); PP.ls.set('r2', { bucket: 'b', enc: { ct: 'x' } });
    await PPF.keys.set('choir', { salt: 's', key: PPF.crypt.newKey() }, true);
    await navigator.serviceWorker.ready;
  }, song({ tracks: [{ id: 'm1', name: 'a.mp3', type: 'audio/mpeg', durationMs: 1000 }] }));
  const before = await everything(page);
  expect(before.pieces.length).toBe(2);
  expect(Object.keys(before.files).length).toBe(1);

  await page.goto(NEXT); await ready(page);
  await expect(page.locator('#previewNote')).toBeVisible();
  await expect(page.locator('#pieceList')).not.toContainText('Test song');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await ready(page);
  expect(await everything(page)).toEqual(before);

  await page.locator('#previewNote button').click();
  await page.getByRole('button', { name: /^Copy 1 song/ }).click();
  await expect(page.locator('#pieceList')).toContainText('Test song');
  await ready(page);
  const copied = await page.evaluate(async () => ({ p: await PP.idb.get('pieces', 'test-song'), m: await (await PP.idb.get('media', 'm1')).blob.text(), part: PP.ls.get('myPart', ''), r2: PP.ls.get('r2', null), password: !!(await PPF.keys.get('choir', 's'))?.key }));
  expect(copied).toEqual({ password: true, p: before.pieces.find(p => p.id === 'test-song'), m: 'abc', part: 'T', r2: null });
  // Changes and removals here stay here.
  await page.evaluate(async () => { await PP.idb.del('pieces', 'test-song'); await PP.sweepOrphans(); PP.ls.set('myPart', 'B'); await PPF.keys.forget('choir'); });
  expect(await everything(page)).toEqual(before);
  await page.goto(LIVE); await ready(page); expect(await page.evaluate(async () => !!(await PPF.keys.get('choir', 's')))).toBe(true);
});

test('opening the preview version first does not break the current app', { tag: '@key' }, async ({ page }) => {
  await page.context().route(u => u.hostname !== 'localhost', r => r.abort());
  await page.goto(NEXT); await ready(page);
  await page.locator('#previewNote button').click();
  await expect(page.locator('#toast')).toContainText('no songs');
  await page.goto(LIVE); await ready(page);
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  // The current app's own clean-up leaves the preview version's files in place.
  const n = await page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('pn-')).length);
  expect(n).toBeGreaterThan(0);
});

test('the preview version offers no uploads', async ({ page }) => {
  await page.goto(NEXT); await ready(page);
  expect(await page.locator('a[href*="admin"]').count()).toBe(0);
  expect(await page.evaluate(async () => (await (await fetch('app.js')).text() + await (await fetch('cloud.js')).text()).match(/['"`]admin\.html/))).toBe(null);
});
