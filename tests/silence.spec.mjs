// Silence in a track's play order: added by hand, sized to match another track, played and shared like audio.
import { test, expect, start, inApp, openSong, song, stored } from './helpers.mjs';

const sheet = page => page.locator('#sheetPanel');
// Two tracks, 4 s and 6 s long.
async function twoTracks(page, over = {}) {
  await start(page);
  await inApp(page, `(async () => { for (const [id, s] of [['sop', 6], ['bass', 4]]) await idb.put('media', { id, name: id + '.wav', type: 'audio/wav', added: Date.now(), blob: silentWav(s) }); })()`);
  await openSong(page, song({ anchors: [], tracks: [{ id: 'sop', name: 'sop.wav', type: 'audio/wav', label: 'Soprano', parts: ['S'], durationMs: 6000 }, { id: 'bass', name: 'bass.wav', type: 'audio/wav', label: 'Bass', parts: ['B'], durationMs: 4000, ...over }] }));
  await inApp(page, `loadTrack('bass')`);
}
const rows = async page => (await stored(page, 'test-song')).tracks[1].segments;

test('silence fills a track up to the length of another one', { tag: '@key' }, async ({ page }) => {
  await twoTracks(page);
  await inApp(page, `(setMode('sync'), openTr.add('bass'), editToolsSheet())`);
  await sheet(page).getByRole('button', { name: '+ Add silence' }).click();
  await expect.poll(() => rows(page)).toEqual([{ from: 0, to: 1000, file: 'silence' }, { from: 0 }]);
  expect(await inApp(page, `Math.round(audio.duration * 10)`)).toBe(50);
  await sheet(page).getByRole('button', { name: 'Match Soprano (0:06)' }).click();
  await expect(sheet(page).getByText('✓ As long as Soprano')).toBeVisible();
  await expect.poll(async () => (await rows(page))[0].to).toBe(2000);
  if (process.env.SHOT) await sheet(page).locator('.seg-box').screenshot({ path: process.env.SHOT });
  const len = sheet(page).getByLabel('Length of silence 1');
  await len.fill('0:03.5'); await len.blur();
  await expect.poll(async () => (await rows(page))[0].to).toBe(3500);
  await sheet(page).getByRole('button', { name: 'Move down' }).first().click();
  await expect.poll(() => rows(page)).toEqual([{ from: 0 }, { from: 0, to: 3500, file: 'silence' }]);
  await sheet(page).getByRole('button', { name: 'Remove 2' }).click();
  await expect.poll(async () => (await rows(page)) ?? null).toBe(null);
});

test('silence goes in at the play position of the preview', async ({ page }) => {
  await twoTracks(page);
  await inApp(page, `(setMode('sync'), openTr.add('bass'), editToolsSheet())`);
  await inApp(page, `pvSeek('bass', 1500)`);
  await expect.poll(() => inApp(page, `Math.round(pvMs())`)).toBe(1500);
  await sheet(page).getByRole('button', { name: 'Silence here' }).click();
  await expect.poll(() => rows(page)).toEqual([{ from: 0, to: 1500 }, { from: 0, to: 1000, file: 'silence' }, { from: 1500 }]);
});

test('a track with silence plays from 0:00 through to its end', { tag: '@key' }, async ({ page }) => {
  await twoTracks(page, { segments: [{ from: 0, to: 1000, file: 'silence' }, { from: 0, to: 1000 }, { from: 0, to: 1000, file: 'silence' }, { from: 1000, to: 2000 }, { from: 0, to: 700, file: 'silence' }] });
  expect(await inApp(page, `[audio.currentTime, Math.round(audio.duration * 10), audio.fileDuration]`)).toEqual([0, 47, 4]);
  await inApp(page, `void (window.seen = [], audio.addEventListener('ended', () => window.over = true), window.watch = setInterval(() => window.seen.push(audio.currentTime), 40))`);
  await page.locator('#playBtn').click();
  await page.waitForFunction(() => window.over, null, { timeout: 20000 });
  const seen = await page.evaluate(() => { clearInterval(window.watch); return window.seen; });
  expect(seen.every((t, i) => !i || t >= seen[i - 1] - 0.05)).toBe(true);
  expect(seen.some(t => t > 0.1 && t < 0.9)).toBe(true); expect(Math.max(...seen)).toBeGreaterThan(4.5);
  // Seeking into silence and back into the audio.
  await inApp(page, `void (audio.currentTime = 2.4)`); await expect.poll(() => inApp(page, `Math.round(audio.currentTime * 10)`)).toBe(24);
  await inApp(page, `void (audio.currentTime = 3.4)`); await expect.poll(() => inApp(page, `Math.round(audio.currentTime * 10)`)).toBe(34);
});

test('silence stays in a shared file, and odd rows are dropped', async ({ page }) => {
  const segments = [{ from: 0, to: 2000, file: 'silence' }, { from: 0 }];
  await twoTracks(page, { segments });
  const back = await inApp(page, `(async () => { const p = await idb.get('pieces', 'test-song'), b = await buildBundle(p); await goLibrary(); await idb.del('pieces', p.id); await importFile(new File([b.blob || b], 'song.zip'), false, true); return (await idb.get('pieces', p.id)).tracks[1].segments; })()`);
  expect(back).toEqual(segments);
  expect(await inApp(page, `cleanSegments([{ file: 'silence' }, { file: 'silence', to: -5 }, { file: 'silence', to: 9e9 }, { from: 5 }])`)).toEqual([{ from: 0, to: 600000, file: 'silence' }, { from: 5 }]);
});
