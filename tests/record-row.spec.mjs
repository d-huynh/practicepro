import { test, expect, EXAMPLE, start, inApp, stored, openSong } from './helpers.mjs';

// The compact player while recording times (Dan 2026-12-28): one line with the playback buttons, Next and Undo; tenths on the clock.
async function open(page, { lang = 'en', skin = 'compact' } = {}) {
  await start(page);
  await page.evaluate(([l, s]) => { PP.ls.set('lang', l); PP.ls.set('barSkin', s); }, [lang, skin]);
  await page.reload(); await start(page);
  const p = await stored(page, EXAMPLE);
  await openSong(page, { ...p, layoutChosen: true, tracks: [{ ...p.tracks[0], name: 'Soprano 1' }, ...p.tracks.slice(1), { ...p.tracks[0], id: 'other', name: 'Full mix' }] });
  await page.locator('#editBtn').click();
}
const box = (page, id) => page.locator(id).boundingBox();

for (const lang of ['en', 'de', 'uk']) test(`compact: Next and Undo are on the line of the playback buttons (${lang})`, async ({ page }) => {
  await open(page, { lang });
  await expect(page.locator('#navTabs')).toBeHidden();   // the section buttons go a moment after Edit opens
  const before = (await box(page, '#dock')).height, off = await box(page, '#speedSel');
  await page.locator('#recBtn').click();
  for (const w of [320, 344, 360, 412, 844, 1100]) {
    await page.setViewportSize({ width: w, height: w === 844 ? 390 : 800 });
    const play = await box(page, '#playBtn'), mid = play.y + play.height / 2;
    let right = 0;
    for (const id of ['#prevBtn', '#rwBtn', '#playBtn', '#recBtn', ...(w > 350 ? ['#ffBtn'] : []), '#fwdBtn', '#nextBtn', '#undoBtn']) {
      const b = await box(page, id);
      expect(Math.abs(b.y + b.height / 2 - mid), `${id} at ${w}`).toBeLessThan(2); expect(b.x, `${id} at ${w}`).toBeGreaterThanOrEqual(right - 0.5); right = b.x + b.width;
    }
    expect(right).toBeLessThanOrEqual(w);
    expect((await box(page, '#nextBtn')).width, `Next at ${w}`).toBeGreaterThan(70);
    expect(await page.locator('#nextBtn b').evaluate(b => b.scrollWidth <= b.parentElement.clientWidth)).toBe(true);
    expect((await box(page, '#seek')).width, `position bar at ${w}`).toBeGreaterThan(60);
    const skin = await box(page, '#skinBtn'); expect(skin.x + skin.width).toBeLessThanOrEqual(w);
    if (process.env.SHOTS) await page.locator('#dock').screenshot({ path: `${process.env.SHOTS}/${lang}-${w}.png` });
  }
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.locator('#recBtn').click();
  await expect(page.locator('#nextBtn')).toBeHidden(); await expect(page.locator('#undoBtn')).toBeHidden(); await expect(page.locator('#forBtn')).toBeHidden();
  await page.setViewportSize(test.info().project.use.viewport);
  expect((await box(page, '#dock')).height).toBeCloseTo(before, 0); expect((await box(page, '#speedSel')).x).toBeCloseTo(off.x, 0);
});

test('Next and Undo work on the compact line, and switching the player style moves them back', { tag: '@key' }, async ({ page }) => {
  await open(page); await page.locator('#recBtn').click();
  const own = () => inApp(page, `piece.anchors.filter(a => !a.via).length + ':' + undoStack.length`), n0 = await own();
  await inApp(page, 'seekTo(3210)'); await page.locator('#nextBtn').click(); expect(await own()).not.toBe(n0);
  await page.locator('#undoBtn').click(); expect(await own()).toBe(n0);
  await inApp(page, `setBarSkin('large')`);
  await expect(page.locator('#syncRow')).toBeVisible(); await expect(page.locator('#syncRow #nextBtn')).toBeVisible(); await expect(page.locator('#trackGrpL #trackBtn')).toBeVisible();
  await inApp(page, `setBarSkin('compact')`); await expect(page.locator('#syncRow')).toBeHidden(); await expect(page.locator('#progCompact .ctlrow #nextBtn')).toBeVisible();
});

test('re-recording on a narrow phone: Stop fits beside the position bar', async ({ page }) => {
  await open(page, { lang: 'de' }); await page.setViewportSize({ width: 360, height: 760 }); await page.locator('#recBtn').click();
  await page.locator('#rerecStop').evaluate(b => { b.hidden = false; });
  let right = 0;
  for (const id of ['#speedSel', '#seek', '#trackBtn', '#forBtn', '#rerecStop', '#timesBox', '#skinBtn']) { const b = await box(page, id); expect(b.x, id).toBeGreaterThanOrEqual(right - 0.5); right = b.x + b.width; }
  expect(right).toBeLessThanOrEqual(360); expect((await box(page, '#seek')).width).toBeGreaterThan(40);
});

test('the clock shows tenths only while recording', async ({ page }) => {
  await open(page, { skin: 'large' }); const t = page.locator('#tCur');
  await inApp(page, `(offsetMs = 0, audio.currentTime = 3.27, tick())`); await expect(t).toHaveText('0:03');
  await page.locator('#recBtn').click(); await expect(t).toHaveText('0:03.2');
  await inApp(page, `(audio.currentTime = 9.98, tick())`); await expect(t).toHaveText('0:09.9');
  await page.locator('#recBtn').click(); await expect(t).toHaveText('0:09');
});

test('full screen in the PDF editor keeps the player while recording, until full screen ends', async ({ page }) => {
  await open(page); const dock = page.locator('#dock');
  await inApp(page, `(isPages() || swapViews?.(), 0)`).catch(() => {});
  await inApp(page, `setTab('point')`); await page.locator('#ptFullBtn').click(); await expect(dock).toBeHidden();
  await page.locator('#ptFullBtn').click(); await page.locator('#recBtn').click(); await page.locator('#ptFullBtn').click();
  await expect(page.locator('#pieceView > header.bar')).toBeHidden(); await expect(dock).toBeVisible(); await expect(page.locator('#nextBtn')).toBeVisible();
  await page.locator('#recBtn').click(); await expect(dock).toBeVisible();   // Record can be tapped again
  await page.locator('#ptFullBtn').click(); await page.locator('#ptFullBtn').click(); await expect(dock).toBeHidden();
});
