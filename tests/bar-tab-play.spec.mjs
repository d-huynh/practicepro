import { test, expect, EXAMPLE, start, inApp, stored, openSong } from './helpers.mjs';

// Two systems of four bars; points at the start of each (timed) and one between them without a time.
const sys = y => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9] });
async function barTab(page, over = {}) {
  await start(page);
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics'), pts = [[0.1, 0.15], [0.5, 0.15], [0.1, 0.75]];
  Object.assign(sc, { points: pts.map((pt, i) => ({ id: 'q' + i, page: 0, pt })), systems: { 0: [sys(0.1), sys(0.7)] } });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [[0, 0], [8000, 2]].map(([t, i]) => ({ t, page: 0, pt: pts[i], pid: 'q' + i })), ...over });
  await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible();
  await page.locator('#editBtn').click(); await inApp(page, `setTab('bar')`);
}
const tap = (page, x, y) => page.evaluate(([x, y]) => { const pg = document.querySelector('.page[data-p="0"]'), r = pg.getBoundingClientRect(); pg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); }, [x, y]);
const lit = page => page.locator('.barhl').evaluateAll(l => l.map(e => Math.round(parseFloat(e.style.left))));
const paused = page => inApp(page, 'audio.paused');
const now = page => inApp(page, 'nowMs()');

test('Bar tab: the bar being played lights up and a tap plays from it, as set for practice', async ({ page }) => {
  await barTab(page);
  // Both settings off: a tap only picks the bar.
  await tap(page, 0.6, 0.15); await expect(page.locator('.sybarpick')).toHaveCount(1); expect(await paused(page)).toBe(true); expect(await now(page)).toBeLessThan(100);
  await tap(page, 0.6, 0.15); await expect(page.locator('.sybarpick')).toHaveCount(0);
  await inApp(page, `(ls.set('barLit', true), seekTo(3000), highlight(true))`); expect(await lit(page)).toEqual([30]);
  // Tap moves only: there, without playing.
  await inApp(page, `(ls.set('tapMove', true), 0)`); await tap(page, 0.6, 0.15);
  expect(await paused(page)).toBe(true); expect(await now(page)).toBeCloseTo(4005, -2); expect(await lit(page)).toEqual([50]); await expect(page.locator('.sybarpick')).toHaveCount(1);
  // Tap to play; the bar is picked for editing too, and stays so when tapped again.
  await inApp(page, `(ls.set('tapMove', false), 0)`);
  for (let i = 0; i < 2; i++) {
    await tap(page, 0.4, 0.15); await expect.poll(() => paused(page)).toBe(false); await inApp(page, 'audio.pause()');
    const t = await now(page); expect(t).toBeGreaterThanOrEqual(2000); expect(t).toBeLessThan(3900);
    expect(await inApp(page, 'barPick.i')).toBe(1); await expect(page.locator('.barctx')).toBeVisible();
  }
  // Only on the Bar tab, and not while bar times are recorded.
  await inApp(page, `setTab('systems')`); expect(await lit(page)).toEqual([]);
  await inApp(page, `setTab('bar')`); expect((await lit(page)).length).toBe(1);
  await page.locator('#recBtn').click(); await expect(page.locator('.barhl')).toHaveCount(0); await expect(page.locator('.barnext')).toHaveCount(1);
});

test('Bar tab: Previous and Next go by recorded times, of points and tapped bars; the Point tab takes every point', async ({ page }) => {
  await barTab(page, { bars: [{ t: 12000, page: 0, pt: [0.6, 0.75] }] });
  const next = async () => { await page.locator('#fwdBtn').click(); return Math.round(await now(page) / 100) * 100; }, prev = async () => { await page.locator('#prevBtn').click(); return Math.round(await now(page) / 100) * 100; };
  expect(await next()).toBe(8000); expect(await inApp(page, 'selPoint')).toBe(2);
  expect(await next()).toBe(12000); expect(await next()).toBe(12000);   // the last one
  expect(await prev()).toBe(8000); expect(await prev()).toBe(0);
  // The point it lands on comes into view, also while paused.
  await inApp(page, `(setZoom(Math.max(1, zoom * main.clientHeight * 3 / scoreEl.querySelector('.page').offsetHeight)), main.scrollTop = 0)`); await page.waitForTimeout(600);
  await next();
  await expect.poll(() => inApp(page, `(r => { const m = main.getBoundingClientRect(), y = r.top + 0.75 * r.height; return y > m.top && y < m.bottom; })(scoreEl.querySelector('.page').getBoundingClientRect())`)).toBe(true);
  // While recording, too; the button that records keeps its own bar.
  await page.locator('#recBtn').click(); expect(await prev()).toBe(0); expect(await next()).toBe(8000);
  await expect(page.locator('#nextLbl')).toContainText('Bar 6'); expect(await inApp(page, 'piece.bars.length')).toBe(1);
  await page.locator('#recBtn').click();
  await inApp(page, `(setTab('point'), selPoint = 0, seekTo(0))`); await page.locator('#fwdBtn').click(); expect(await inApp(page, 'selPoint')).toBe(1);
});
