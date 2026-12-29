import { test, expect, start, openExample, inApp } from './helpers.mjs';

// Settings > Look > Paper colour: the finished page is recoloured, also in continuous view and while one system fades into the next.
const shot = async (page, box) => page.evaluate(async b => {
  const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data, n = new Map(); let lo = 765, hi = 0;
  for (let k = 0; k < d.length; k += 4) { const s = d[k] + d[k + 1] + d[k + 2], v = [d[k], d[k + 1], d[k + 2]].join(); lo = Math.min(lo, s); hi = Math.max(hi, s); n.set(v, (n.get(v) || 0) + 1); }
  return { paper: [...n].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number), lo: lo / 3, hi: hi / 3 };
}, (await page.screenshot({ clip: box })).toString('base64'));
const near = (a, b) => a.forEach((v, i) => expect(Math.abs(v - b[i]), `${a} is not ${b}`).toBeLessThanOrEqual(3));
const PAPER = { white: [255, 255, 255], sepia: [244, 230, 200], dark: [26, 26, 26] };

for (const line of [false, true]) test(`the score on white, sepia and dark paper${line ? ', in continuous view' : ''}`, async ({ page }) => {
  await start(page); await page.evaluate(l => PP.ls.set('pdfView', l ? 'line' : 'scroll'), line); await openExample(page);
  if (line) {
    await inApp(page, `(${(() => { piece.score.systems = { 0: [0.35, 0.55].map(y => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.05 }, { c: 'ba', p: 'TB', y: y + 0.06, h: 0.035 }] })) }; return renderScore(); }).toString()})().then(() => 0)`);
    await expect(page.locator('#score .strip').first()).toBeVisible();
  }
  await expect(page.locator('#score .page :is(canvas[data-done], img)').first()).toBeVisible({ timeout: 15000 });
  await page.addStyleTag({ content: '#score .page > :not(canvas, img) { display: none !important; }' });
  await page.waitForTimeout(1200);
  const m = await inApp(page, `(() => { const a = scoreEl.querySelector('.pclip').getBoundingClientRect(), b = main.getBoundingClientRect(), y = Math.max(a.top, b.top) + 10; return { x: Math.max(a.left, 0) + 20, y, width: 700, height: Math.min(a.bottom, b.bottom) - y - 10 }; })()`);
  for (const paper of ['white', 'sepia', 'dark']) {
    await page.evaluate(p => PPTheme.set('paper', p), paper);
    const s = await shot(page, m); near(s.paper, PAPER[paper]);
    if (paper === 'dark') { expect(s.hi).toBeGreaterThan(200); expect(s.lo).toBeGreaterThan(20); } else expect(s.lo).toBeLessThan(60);
    // The old system as a layer on top, as in the middle of a fade: the paper stays the same.
    await inApp(page, `(pictureOf(main, pagesInView(main)), 0)`); await expect(page.locator('.fadesnap canvas').first()).toBeAttached();
    near((await shot(page, m)).paper, PAPER[paper]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${line ? 'line' : 'page'}-${paper}.png` });
    await page.evaluate(() => document.querySelectorAll('.fadesnap').forEach(e => e.remove()));
  }
});
test('the paper is picked in Settings and kept', async ({ page }) => {
  await start(page); await inApp(page, '(settingsSheet(), 0)');
  const paper = () => page.evaluate(() => document.documentElement.dataset.paper || '');
  await page.getByRole('tab', { name: 'Sepia' }).or(page.getByRole('radio', { name: 'Sepia' })).or(page.getByRole('button', { name: 'Sepia' })).first().click(); expect(await paper()).toBe('sepia');
  await page.reload(); expect(await paper()).toBe('sepia');
  await page.evaluate(() => PPTheme.set('paper', 'white')); expect(await paper()).toBe('');
});
test('the dark theme can have a paper of its own', async ({ page }) => {
  await start(page); await inApp(page, '(settingsSheet(), 0)'); const box = page.locator('#sheetPanel');
  const paper = () => page.evaluate(() => document.documentElement.dataset.paper || ''), pick = (sel, name) => box.locator(sel).getByRole('radio', { name }).click();
  await pick('.paperpick', 'Sepia'); await pick('.modepick', 'Dark'); expect(await paper()).toBe('sepia');   // same as in the light theme
  await pick('.paperpick2', 'Dark'); expect(await paper()).toBe('dark'); await pick('.paperpick2', 'White'); expect(await paper()).toBe('');
  await pick('.modepick', 'Light'); expect(await paper()).toBe('sepia');
  await pick('.modepick', 'Auto'); await page.emulateMedia({ colorScheme: 'dark' }); await expect.poll(paper).toBe(''); await page.emulateMedia({ colorScheme: 'light' }); await expect.poll(paper).toBe('sepia');
  // Display options asks about the dark theme only while it is on.
  await openExample(page); await inApp(page, '(sourceSheet(true), 0)'); await expect(box.locator('.paperpick')).toBeVisible(); await expect(box.locator('.paperpick2')).toHaveCount(0);
  await pick('.modepick', 'Dark'); await expect(box.locator('.paperpick2')).toBeVisible();
});
