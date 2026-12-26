// Full screen in practice (Dan 2026-12-25): only the music, controls that fade out, a few buttons on the music.
import { test, expect, start, inApp, openSong, openExample, song } from './helpers.mjs';

const dock = page => page.locator('#dock'), full = page => inApp(page, 'learnOn');
const tapScore = page => page.locator('#score .page').first().click({ position: { x: 150, y: 150 } });

test('only the music from the start; a tap on the score jumps and leaves them away', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  const before = await page.locator('#scoreMain').evaluate(e => e.clientHeight);
  await page.locator('#learnBtn').click();
  expect(await page.locator('#scoreMain').evaluate(e => e.clientHeight)).toBeGreaterThan(before + 100);
  await expect(dock(page)).toBeHidden({ timeout: 1500 });
  await page.locator('#lnPlay').click(); expect(await inApp(page, 'audio.paused')).toBe(false);
  await expect(page.locator('#pieceView > header.bar')).toBeHidden();
  await inApp(page, 'seekTo(30000)'); await tapScore(page);
  await expect.poll(() => inApp(page, 'nowMs()')).toBeLessThan(20000); await expect(dock(page)).toBeHidden();
  // One tap pauses and plays; the controls come back only with their own button, and fade again.
  await page.locator('#lnPlay').click(); expect(await inApp(page, 'audio.paused')).toBe(true); await expect(dock(page)).toBeHidden();
  await page.locator('#lnCtl').click(); await expect(dock(page)).toBeVisible();
  await expect(dock(page)).toBeHidden({ timeout: 9000 });
  // One tap leaves.
  await page.locator('#lnExit').click();
  expect(await full(page)).toBe(false); await expect(dock(page)).toBeVisible(); await expect(page.locator('#learnBar')).toBeHidden();
});
test('the sections show as chosen: buttons in a row, the list, or both', async ({ page }) => {
  await start(page); await openExample(page); await page.locator('#learnBtn').click(); await expect(dock(page)).toBeHidden();
  const map = page.locator('.navmap'), tabs = page.locator('#navTabs'), chosen = (t, m) => inApp(page, `(ls.set('nav.tabs', ${t}), ls.set('nav.map', ${m}), navRender())`);
  await page.locator('#lnMap').click(); await expect(tabs).toBeVisible(); await expect(map).toHaveCount(0); await expect(page.locator('#seek')).toBeHidden();
  await tabs.locator('.navtab').nth(1).click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(5000);
  // With the controls back, the buttons are part of the player again; afterwards they stand alone.
  await page.locator('#lnCtl').click(); await expect(page.locator('#seek')).toBeVisible(); await expect(tabs).toBeVisible();
  await page.locator('#lnCtl').click(); await expect(page.locator('#seek')).toBeHidden(); await expect(tabs).toBeVisible();
  await chosen(true, true); await expect(map).toBeVisible(); await expect(tabs).toBeVisible();
  await chosen(false, true); await expect(map).toBeVisible(); await expect(tabs).toBeHidden();
  await inApp(page, 'seekTo(0)'); await map.getByText('Chorus').first().click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(5000);
  await page.locator('#lnMap').click(); await expect(map).toHaveCount(0); await expect(dock(page)).toBeHidden();
  await chosen(false, false); await expect(page.locator('#lnMap')).toBeHidden();
  await chosen(true, false); await inApp(page, 'setLearn(false)'); await expect(tabs).toBeVisible(); await expect(page.locator('#seek')).toBeVisible();
});
test('the buttons can be dragged off the notes and stay there', async ({ page }) => {
  await start(page); await openExample(page); await page.locator('#learnBtn').click();
  const bar = page.locator('#learnBar'), size = page.viewportSize(), box = () => bar.boundingBox();
  const drag = async (sel, x, y) => { const b = await page.locator(sel).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(x, y, { steps: 6 }); await page.mouse.up(); };
  // From the leave and play buttons: only moves them.
  await drag('#lnExit', size.width / 2 + 40, 200); expect(await full(page)).toBe(true);
  const a = await box(); expect(a.y).toBeGreaterThan(150); expect(a.y).toBeLessThan(220);
  await drag('#lnPlay', 0, 0); expect(await inApp(page, 'audio.paused')).toBe(true);
  const b = await box(); expect(b.x).toBeCloseTo(8, 0); expect(b.y).toBeCloseTo(8, 0);
  await page.locator('#lnPlay').click(); expect(await inApp(page, 'audio.paused')).toBe(false); await page.locator('#lnPlay').click();
  // They keep clear of the header and the player, and go back afterwards.
  await page.locator('#lnCtl').click(); const head = await page.locator('#pieceView > header.bar').boundingBox();
  await expect.poll(async () => (await box()).y).toBeGreaterThanOrEqual(head.y + head.height);
  await page.locator('#lnCtl').click(); await expect.poll(async () => (await box()).y).toBeCloseTo(8, 0);
  await page.locator('#lnExit').click(); expect(await full(page)).toBe(false);
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); await openExample(page); await page.locator('#learnBtn').click();
  const c = await box(); expect(c.x).toBeCloseTo(8, 0); expect(c.y).toBeCloseTo(8, 0);
  await page.setViewportSize({ width: size.width, height: size.height - 150 }); await drag('#lnCtl', size.width, size.height);
  const d = await box(); expect(d.x + d.width).toBeLessThanOrEqual(size.width); expect(d.y + d.height).toBeLessThanOrEqual(size.height - 150);
});
test('Back, Escape, Edit and the library leave full screen without extra steps', async ({ page }) => {
  await start(page); await openExample(page);
  const depth = () => page.evaluate(() => history.state?.ppd || 0), enter = async () => { await page.locator('#learnBtn').click(); expect(await full(page)).toBe(true); expect(await depth()).toBe(2); };
  await enter(); await page.goBack(); await expect.poll(() => full(page)).toBe(false); await expect(page.locator('#pieceView')).toBeVisible();
  await enter(); await page.keyboard.press('Escape'); expect(await full(page)).toBe(false); await expect.poll(depth).toBe(1);
  // A sheet on top closes first.
  await enter(); await page.locator('#lnCtl').click(); await page.locator('#skinBtn').click(); await expect(page.locator('#sheet')).toBeVisible();
  await page.goBack(); await expect(page.locator('#sheet')).toBeHidden(); expect(await full(page)).toBe(true);
  // The controls hide again by themselves: a slow machine may need another try to reach Edit.
  await expect(async () => { await inApp(page, 'showLearnCtls(true)'); await page.locator('#editBtn').click({ timeout: 2000 }); }).toPass(); expect(await full(page)).toBe(false); await expect.poll(depth).toBe(1); await expect(page.locator('#learnBtn')).toBeHidden();
  await page.locator('#editBtn').click(); await enter(); await page.locator('#lnCtl').click(); await page.locator('#backBtn').click(); await expect(page.locator('#libView')).toBeVisible(); await expect.poll(depth).toBe(0);
  // Loading the page again while in full screen leaves no dead step.
  await openExample(page); await enter(); await page.reload(); await page.waitForFunction(() => window.PPBoot?.started());
  await openExample(page); await expect.poll(depth).toBe(1);
});
test('View only and songs without audio get step buttons', async ({ page }) => {
  await start(page); await openExample(page); await inApp(page, 'setViewOnly(true)'); await page.locator('#learnBtn').click();
  await expect(dock(page)).toBeHidden({ timeout: 9000 });
  await expect(page.locator('#lnPlay')).toBeHidden(); const a = await inApp(page, 'nowMs()');
  await page.locator('#lnNext').click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(a);
  await inApp(page, 'setViewOnly(false)'); await expect(page.locator('#lnPlay')).toBeVisible(); await expect(page.locator('#lnNext')).toBeHidden();
  await inApp(page, 'goLibrary()'); await openSong(page, song({ anchors: [] })); await page.locator('#learnBtn').click();
  await expect(page.locator('#lnPlay')).toBeHidden(); await page.locator('#lnNext').click(); await page.locator('#lnNext').click();
  expect(await inApp(page, 'manSeg')).toBeGreaterThan(0);
});
test('Viewing options opens where it was left', async ({ page }) => {
  await start(page); await openExample(page);
  const top = () => page.locator('#sheetPanel').evaluate(e => e.scrollTop), open = () => page.locator('#skinBtn').click();
  const close = () => page.locator('#sheetPanel .sheet-head button').evaluate(e => e.click());   // Playwright's own click scrolls the panel first
  await open(); expect(await top()).toBe(0);
  await page.locator('#sheetPanel').evaluate(e => { e.scrollTop = 150; }); await close();
  await page.locator('#playBtn').click(); await page.locator('#playBtn').click();
  await open(); expect(await top()).toBe(150); await page.goBack(); await expect(page.locator('#sheet')).toBeHidden();
  await open(); expect(await top()).toBe(150); await close();
  // Another sheet still opens at its top, and another song starts fresh.
  await inApp(page, 'settingsSheet()'); expect(await top()).toBe(0); await close();
  await inApp(page, "viewPos.piece = 'another song'"); await open(); expect(await top()).toBe(0);
});
