// Continuous horizontal scrolling (src/app/25c-line.ts): in practice the systems of a score stand side by side in one long line.
import { test, expect, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

// The example's score with two systems of two staves and one of a single staff, a point every second, and a repeat at the end.
const sys = (y, two = true) => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.05 }, ...(two ? [{ c: 'ba', p: 'TB', y: y + 0.07, h: 0.05 }] : [])], bars: [0.1, 0.3, 0.5, 0.7, 0.9] });
const PTS = [[0, 0.12, 0.2], [1000, 0.5, 0.2], [2000, 0.12, 0.44], [3000, 0.5, 0.44], [4000, 0.12, 0.7], [5000, 0.5, 0.7]];
async function open(page, more = {}) {
  await start(page); await page.evaluate(() => PP.ls.set('newSystem', 'line'));
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s.kind !== 'lyrics'), text = [p.score, p.alt?.score].find(s => s.kind === 'lyrics');
  Object.assign(sc, { points: PTS.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [sys(0.17), sys(0.41), sys(0.68, false)] } });
  const at = i => ({ page: 0, pt: PTS[i].slice(1), pid: 'q' + i });
  await openSong(page, { ...p, score: sc, alt: more.split ? { score: text, anchors: [] } : undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [...PTS.map(([t], i) => ({ t, ...at(i) })), { t: 7000, ...at(0) }], ...more });
}
const strips = page => page.locator('.oneline .strip');
// Where point i is in the view (0 = left edge, 1 = right edge).
const spot = (page, i, root = 'scoreEl', box = 'main') => inApp(page, `(q => { const r = pageAt(${root}, 0, q.pt).getBoundingClientRect(), m = ${box}.getBoundingClientRect(); return (r.left + q.pt[0] * r.width - m.left) / m.width; })(${root === 'scoreEl' ? 'piece.score' : 'piece.alt.score'}.points[${i}])`);
const rests = page => expect.poll(() => inApp(page, `(v => !v?.anim)(rests.get(main))`)).toBe(true);

test('the systems stand side by side, each once, and fit the height', { tag: '@key' }, async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  const r = await page.evaluate(() => [...document.querySelectorAll('.strip')].map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right, b.top, b.height]; })), view = await inApp(page, 'main.clientHeight');
  for (const i of [1, 2]) { expect(Math.abs(r[i][0] - r[i - 1][1])).toBeLessThan(1); expect(Math.abs(r[i][2] - r[0][2])).toBeLessThan(1); }
  expect(r[0][3]).toBeLessThanOrEqual(view);
  await expect(page.locator('.strip canvas[data-done]').first()).toBeVisible();
  expect(await inApp(page, `[...scoreEl.querySelectorAll('.dot')].map(d => d.dataset.a).sort().join()`)).toBe('0,1,2,3,4,5,6');   // each point once
  // Editing shows the pages, practice the line again; the song itself is as it was.
  await page.locator('#editBtn').click(); await expect(page.locator('#score > .pclip:not(.strip)')).toHaveCount(1); await expect(strips(page)).toHaveCount(0);
  await expect(page.locator('#score .pnum')).toHaveCount(6);
  await page.locator('#editBtn').click(); await expect(strips(page)).toHaveCount(3); await expect(page.locator('#score > .pclip:not(.strip)')).toHaveCount(0);
});
test('the line moves along with the music, also back at a repeat, and comes back after a finger moved it', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  await inApp(page, `(window.seen = [], (function f() { seen.push([nowMs(), main.scrollLeft, main.scrollTop]); requestAnimationFrame(f); })(), 0)`);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'nowMs()'), { timeout: 20000 }).toBeGreaterThan(5800);
  const seen = (await page.evaluate(() => window.seen)).filter(x => x[0] > 1200 && x[0] < 5500);
  expect(new Set(seen.map(x => x[2])).size).toBe(1);   // nothing up or down
  expect(seen.every((x, i) => !i || x[1] >= seen[i - 1][1] - 1)).toBe(true);   // always onwards, over the ends of systems too
  expect(new Set(seen.map(x => Math.round(x[1]))).size).toBeGreaterThan(20);   // in small steps
  await expect.poll(() => inApp(page, 'nowMs()'), { timeout: 20000 }).toBeGreaterThan(8000);
  const w = await inApp(page, 'main.clientWidth'); expect((await page.evaluate(() => window.seen)).some(x => x[0] > 7000 && x[1] < w)).toBe(true);   // the repeat
  // It is there when the repeat begins, not on its way.
  const back = (await page.evaluate(() => window.seen)).filter(x => x[0] >= 7000 && x[0] < 7300).map(x => x[1]); expect(Math.max(...back) - Math.min(...back)).toBeLessThan(w * 0.3);
  // Scrolled by hand: it is left alone.
  await inApp(page, `(main.dispatchEvent(new Event('touchmove')), main.scrollLeft = 900, 0)`); const x = await inApp(page, 'main.scrollLeft');
  await page.waitForTimeout(400); expect(await inApp(page, 'main.scrollLeft')).toBe(x);
  await expect.poll(() => spot(page, 0), { timeout: 5000 }).toBeGreaterThan(-0.7);   // once the zoom control would be gone, it follows again
});
test('a tap in the line plays from there, and the zoom of the pages stays its own', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  await inApp(page, `(ls.set('tapMove', true), main.scrollLeft = lines.get(scoreEl).strips[1].at * lines.get(scoreEl).lw, 0)`);
  const b = await page.locator('.strip').nth(1).boundingBox();
  await page.mouse.click(b.x + 40, b.y + b.height * 0.5);
  await expect.poll(() => inApp(page, 'curIdx')).toBe(2);
  expect(await inApp(page, `lines.get(scoreEl).strips.findIndex(s => s.pg === markerEl.parentNode)`)).toBe(1);
  await rests(page); const at = await spot(page, 2); expect(at).toBeGreaterThan(0); expect(at).toBeLessThan(0.75);
  const w = b.width; await inApp(page, '(setZoom(1.5), 0)'); expect((await page.locator('.strip').nth(1).boundingBox()).width / w).toBeCloseTo(1.5, 1);
  expect(await inApp(page, 'piece.zoom')).toBe(1);
  await inApp(page, `(ls.set('newSystem', 'scroll'), syncLine(), 0)`); await expect(strips(page)).toHaveCount(0); expect(await inApp(page, 'zoom')).toBe(1);
  await inApp(page, `(ls.set('newSystem', 'line'), syncLine(), 0)`); await expect(strips(page)).toHaveCount(3); expect(await inApp(page, 'zoom')).toBe(1.5);
});
test('it works beside the text, and with View only', async ({ page }) => {
  await open(page, { split: true }); await expect(page.locator('#score .strip, #comp .strip')).toHaveCount(3);
  await inApp(page, `(setViewOnly(true), 0)`); await expect(page.locator('#vDown')).toBeVisible();
  for (const k of [1, 2]) { await page.locator('#vDown').click(); await expect.poll(() => page.locator('.sysbar').evaluate(e => [...document.querySelectorAll('.strip')].indexOf(e.closest('.strip')))).toBe(k); }
  // The text in front, the score in the second pane.
  await inApp(page, `(setViewOnly(false), 0)`);
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); [p.score, p.alt] = [p.alt.score, { score: p.score, anchors: p.anchors }]; p.anchors = []; p.split = true; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE);
  await expect(page.locator('#comp .strip')).toHaveCount(3);
  await inApp(page, `(seekTo(4005), 0)`);
  await expect.poll(() => spot(page, 4, 'compEl', 'compMain')).toBeLessThan(0.75); expect(await spot(page, 4, 'compEl', 'compMain')).toBeGreaterThan(0);
});
test('a score without known systems shows its pages, and the settings say why', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); delete p.score.systems; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE);
  await expect(page.locator('#score > .pclip')).toHaveCount(1); await expect(strips(page)).toHaveCount(0);
  await inApp(page, 'sourceSheet(true)'); await expect(page.locator('#sheetPanel .nextsys')).toContainText('aren’t known yet');
});
