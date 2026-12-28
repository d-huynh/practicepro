// Tooltips for mouse and pen (src/app/26b-tooltips.ts).
import { test, expect, start, inApp, EXAMPLE } from './helpers.mjs';

test('a button says what it does while a mouse or pen is over it, not on touch', async ({ page }) => {
  await start(page); await page.evaluate(id => PP.openPiece(id), EXAMPLE); const tip = page.locator('#tip');
  const over = (id, pointerType) => page.evaluate(([id, pointerType]) => document.querySelector(id).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType })), [id, pointerType]);
  const away = () => page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })));
  await expect(page.locator('#rwBtn')).toBeVisible();
  // An icon says its name; the same with a pen.
  for (const kind of ['mouse', 'pen']) { await over('#rwBtn', kind); await expect(tip).toBeVisible(); await expect(tip).toHaveText('Back 5 seconds'); await away(); await expect(tip).toBeHidden(); }
  await over('#ffBtn', 'touch'); await page.waitForTimeout(700); await expect(tip).toBeHidden();
  // A title is taken off while ours shows, and comes back; a click hides it. It stays on the screen.
  await inApp(page, "(setMode('sync'), setRec(true))"); await expect(page.locator('#nextBtn')).toBeVisible();
  const title = await page.locator('#nextBtn').getAttribute('title'); await over('#nextBtn', 'mouse'); await expect(tip).toHaveText(title); await expect(tip).toBeVisible();
  expect(await page.locator('#nextBtn').getAttribute('title')).toBeNull();
  const b = await tip.boundingBox(), v = page.viewportSize(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(v.width); expect(b.y + b.height).toBeLessThanOrEqual(v.height);
  await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await expect(tip).toBeHidden(); await expect(page.locator('#nextBtn')).toHaveAttribute('title', title);
});
