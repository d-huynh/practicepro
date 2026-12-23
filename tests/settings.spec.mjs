// Settings and their defaults (settings.js): only changes are stored, and they can be reset.
import { readFileSync, readdirSync } from 'node:fs';
import { test, expect, start, inApp, openSong, song } from './helpers.mjs';

// What is stored, by name without the prefix (the preview version has one of its own).
const kept = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^p[pn]\./.test(k)).map(([k, v]) => [k.slice(3), v])));
const put = (page, o) => page.evaluate(o => { const pre = Object.keys(localStorage).find(k => /^p[pn]\./.test(k)).slice(0, 3); for (const [k, v] of Object.entries(o)) v === null ? localStorage.removeItem(pre + k) : localStorage.setItem(pre + k, JSON.stringify(v)); }, o);
const again = async page => { await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); };
const PERSONAL = { lang: 'en', myPart: 'T', myDiv: '2', myVoices: ['T2'], partAsked: true, viewOnly: true, playlists: [{ code: 'x-1', title: 'X' }], localPls: [{ id: 'l1', title: 'Mine', songs: [] }], plKeys: { ct: 'c' }, r2: { bucket: 'b' }, dlParts: ['T'] };

test('only values that differ from the default are stored', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { PP.ls.set('follow', 'center'); PP.ls.set('pageStop', true); });
  let s = await kept(page); expect(s.follow).toBe('"center"'); expect(s.pageStop).toBeUndefined();
  await page.evaluate(() => PP.ls.set('follow', 'needed'));
  s = await kept(page); expect(s.follow).toBeUndefined();
  expect(await inApp(page, `[ls.get('follow'), ls.get('pageStop'), ls.get('nav.map'), ls.get('stShow.clef')]`)).toEqual(['needed', true, false, true]);
});

test('the first start of this version keeps what people chose', async ({ page }) => {
  await start(page);
  await put(page, { ...PERSONAL, settingsV: null, follow: 'center', pageStop: true, 'nav.map': true, 'nav.tabs': true, staffFollow: false, lyricSize: 4 });
  await again(page);
  const s = await kept(page);
  expect(s).toMatchObject({ settingsV: '1', follow: '"center"', 'nav.map': 'true', staffFollow: 'false', lyricRem: '2.05' });
  for (const k of ['pageStop', 'nav.tabs', 'lyricSize']) expect(s[k]).toBeUndefined();
  for (const [k, v] of Object.entries(PERSONAL)) expect(JSON.parse(s[k]), k).toEqual(v);
});

test('a later version can reset a setting for everyone, once', async ({ page }) => {
  await start(page); await put(page, { ...PERSONAL, follow: 'off', scheme: 'vespers' });
  const steps = [{ to: 1, reset: ['scheme'] }, { to: 2, reset: ['follow', 'myPart', 'playlists'] }];   // the last two are no settings
  await page.evaluate(st => PPS.update(st), steps);
  let s = await kept(page);
  expect(s.follow).toBeUndefined(); expect(s).toMatchObject({ scheme: '"vespers"', settingsV: '2' });
  for (const [k, v] of Object.entries(PERSONAL)) expect(JSON.parse(s[k]), k).toEqual(v);
  await page.evaluate(st => { PP.ls.set('follow', 'off'); PPS.update(st); }, steps);
  s = await kept(page); expect(s.follow).toBe('"off"');
  // An older app version (after going back) leaves the number alone.
  await again(page); expect((await kept(page)).settingsV).toBe('2');
});

test('Settings resets one group or everything, with Undo', async ({ page }) => {
  await start(page); await openSong(page, song());
  await put(page, { ...PERSONAL, lang: null, viewOnly: null });
  await inApp(page, `(PPTheme.set('scheme', 'vespers'), setLyricRem(2.4), setBarSkin('compact'), ls.set('follow', 'off'), ls.set('offset', 50), 0)`);
  await expect.poll(async () => (await kept(page)).lyricRem).toBe('2.4');
  await inApp(page, '(settingsSheet(), 0)');
  await page.locator('#resetBtn').click();
  const groups = page.locator('#sheet [data-group]'), html = page.locator('html');
  await expect(groups).toHaveCount(4);
  await page.locator('[data-group=look] button').click();
  await expect(groups).toHaveCount(3); await expect(html).toHaveAttribute('data-scheme', 'rubric');
  expect(await inApp(page, `[lyricRem, ls.get('follow')]`)).toEqual([1.5, 'off']);
  await page.locator('#resetAll').click();
  await expect(groups).toHaveCount(0); await expect(page.locator('#progLarge')).toBeVisible();
  expect(await inApp(page, `[offsetMs, ls.get('follow'), PPS.changed().length]`)).toEqual([150, 'needed', 0]);
  const s = await kept(page);
  for (const [k, v] of Object.entries(PERSONAL)) if (k !== 'lang' && k !== 'viewOnly') expect(JSON.parse(s[k]), k).toEqual(v);
  await expect(page.locator('#score')).toContainText('When the morning comes');
  await page.locator('#resetUndo').click();
  await expect(groups).toHaveCount(4); await expect(html).toHaveAttribute('data-scheme', 'vespers');
  expect(await inApp(page, `[lyricRem, offsetMs, ls.get('follow'), ls.get('barSkin')]`)).toEqual([2.4, 50, 'off', 'compact']);
});

test('every setting the app reads has its default in settings.js', async ({ page }, info) => {
  test.skip(info.project.name !== 'live'); await start(page);
  const files = [...readdirSync('src/app').map(f => 'src/app/' + f), 'cloud.js', 'admin.js', 'theme.js'];
  // Read without a default of its own: ls.get('name').
  const names = new Set(files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\b(?:ls\.|T\.|= )get\('([\w.]+)'\)/g)].map(m => m[1])));
  expect(names.size).toBeGreaterThan(25);
  expect(await page.evaluate(l => l.filter(k => PP.ls.get(k) === undefined), [...names])).toEqual([]);
});
