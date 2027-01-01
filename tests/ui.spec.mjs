// The menus and sheets (src/ui/): how they open, close and stay up to date.
import { test, expect, start, inApp, openSong, song, stored } from './helpers.mjs';

const sheet = page => page.locator('#sheetPanel');
test.describe('menus and sheets', () => {
  test('a menu opens under its button and closes with Escape or a tap beside it', { tag: '@key' }, async ({ page }) => {
    await start(page);
    const more = page.locator('.pl-more').first(), menu = page.getByRole('menu');
    await more.click(); await expect(menu).toBeVisible(); await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await page.waitForTimeout(50); await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0); await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click(); await expect(menu).toBeVisible(); await page.waitForTimeout(50); await page.mouse.click(5, 500); await expect(menu).toHaveCount(0);
  });
  test('the version at the bottom of the library opens the list of changes', async ({ page }) => {
    await start(page);
    const link = page.locator('#verInfo a');
    await expect(link).toContainText('PracticePro '); await expect(link).toHaveAttribute('href', /\/CHANGELOG\.md$/); await expect(link).toHaveAttribute('target', '_blank');
    await link.scrollIntoViewIfNeeded(); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  });
  test('the open source licenses open from the bottom of the library, each with its text', async ({ page }) => {
    await start(page);
    await page.locator('#licBtn').click();
    const rows = sheet(page).locator('.lic');
    for (const name of ['PDF.js', 'Svelte', 'fflate', 'Literata']) await expect(rows.filter({ has: page.getByText(name, { exact: true }) })).toHaveCount(1);
    const pdf = rows.filter({ has: page.getByText('PDF.js', { exact: true }) });
    await pdf.locator('summary').click(); await expect(pdf.locator('pre').last()).toContainText('Apache License');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    for (const t of await rows.locator('pre').allTextContents()) expect(t.length).toBeGreaterThan(50);
    await page.goBack(); await expect(page.locator('#sheet')).toBeHidden();
  });
  test('a new name in Info shows in the header and is saved', async ({ page }) => {
    await start(page); const s = song(); await openSong(page, s);
    await inApp(page, `(setMode('sync'), editToolsSheet())`);
    const title = sheet(page).locator('input[type=text]').first();
    await title.fill('Another name'); await title.blur();
    await expect(page.locator('#pTitle')).toHaveText('Another name');
    await expect.poll(async () => (await stored(page, s.id)).title).toBe('Another name');
  });
  test('the text of a piece: the preview follows, and a sheet closed at once leaves nothing running', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await start(page); await openSong(page, song());
    await inApp(page, `powerSheet()`);
    const box = page.locator('#pwText'), text = await box.inputValue();
    await box.fill(text.replace(/^# .*/, '# Typed title')); await expect(page.locator('.pw-prev h3')).toHaveText('Typed title');
    await box.fill(text); await inApp(page, `closeSheet()`); await page.waitForTimeout(400);
    expect(errors).toEqual([]);
  });
  test('one sheet replaces another, and closing empties it', { tag: '@key' }, async ({ page }) => {
    await start(page); await openSong(page, song());
    await inApp(page, `clearTimesSheet(1)`); await expect(sheet(page).getByRole('button', { name: 'All lines' })).toBeVisible();
    await inApp(page, `powerSheet()`); await expect(sheet(page).getByRole('button', { name: 'All lines' })).toHaveCount(0); await expect(page.locator('#sheetPanel h2')).toHaveCount(1);
    await sheet(page).getByRole('button', { name: 'Close', exact: true }).click(); await expect(page.locator('#sheet')).toBeHidden(); await expect(page.locator('#pwText')).toHaveCount(0);
  });
});
