// The browser can throw away what was drawn while the app is in the background (Dan 2027-01-01: the PDF was empty on return).
import { test, expect, hiding, start, openExample, openSong, stored, inApp, EXAMPLE } from './helpers.mjs';

// The pages in view that have a picture with something on it, and those without.
const look = page => inApp(page, `(() => { const m = main.getBoundingClientRect(), out = { full: 0, empty: 0 };
  for (const pg of scoreEl.querySelectorAll('.page')) { const r = pg.getBoundingClientRect(); if (r.bottom <= m.top || r.top >= m.bottom || r.right <= m.left || r.left >= m.right) continue;
    const cv = pg.querySelector('canvas'); out[cv?.width && cv.getContext('2d').getImageData(cv.width >> 1, cv.height >> 1, 1, 1).data[3] ? 'full' : 'empty']++; }
  return out; })()`);
const there = page => expect.poll(async () => { const l = await look(page); return l.full > 0 && !l.empty; }, { timeout: 15000 }).toBe(true);
const wipe = page => inApp(page, `(() => { for (const cv of scoreEl.querySelectorAll('canvas')) if (cv.width) cv.width = cv.width; return 0; })()`);

for (const line of [false, true]) test(`pages emptied in the background are drawn again on return${line ? ', continuous view' : ''}`, { tag: '@key' }, async ({ page }) => {
  await hiding(page); await start(page); if (line) await page.evaluate(() => PP.ls.set('pdfView', 'line'));
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s.kind !== 'lyrics');
  Object.assign(sc, { systems: { 0: [0.17, 0.41].map(y => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.05 }], bars: [0.1, 0.5, 0.9] })) } });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true }); expect(await inApp(page, 'isLine(scoreEl)')).toBe(line); await there(page);
  await inApp(page, `(setHidden(true), 0)`); await wipe(page); expect((await look(page)).full).toBe(0);
  await inApp(page, `(setHidden(false), 0)`); await there(page);
});
test('pictures that are still there are not drawn again on return', async ({ page }) => {
  await hiding(page); await start(page); await openExample(page); await there(page); await page.waitForTimeout(500);
  await inApp(page, `(window.was = [...scoreEl.querySelectorAll('canvas[data-done]')], setHidden(true), setHidden(false), 0)`); await page.waitForTimeout(500);
  expect(await inApp(page, `was.length > 0 && was.every(c => c.isConnected && c.dataset.done)`)).toBe(true);
});
test('pages lost while the app is open are drawn again when the browser says so', async ({ page }) => {
  await start(page); await openExample(page); await there(page); await page.waitForTimeout(500);
  await wipe(page); expect((await look(page)).full).toBe(0);
  await inApp(page, `(scoreEl.querySelectorAll('canvas').forEach(c => c.dispatchEvent(new Event('contextlost'))), 0)`); await there(page);
});
