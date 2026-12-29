// Dragging the score with the mouse (src/app/25d-mouse-drag.ts).
import { test, expect, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

const PTS = [[0, 0.3, 0.2], [2000, 0.5, 0.25], [4000, 0.5, 0.3]];
const sys = { staves: [{ c: 'tr', p: 'SA', y: 0.17, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.24, h: 0.05 }], bars: [0.1, 0.5, 0.9] };
async function open(page, more = {}) {
  await start(page); if (more.line) await page.evaluate(() => PP.ls.set('pdfView', 'line'));
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s.kind !== 'lyrics'), text = [p.score, p.alt?.score].find(s => s.kind === 'lyrics');
  Object.assign(sc, { points: PTS.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [sys, { ...sys, bars: [0.1, 0.4, 0.9], staves: sys.staves.map(s => ({ ...s, y: s.y + 0.24 })) }] } });
  const anchors = PTS.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i }));
  await openSong(page, { ...p, ...(more.split ? { score: text, anchors: [], alt: { score: sc, anchors } } : { score: sc, anchors, alt: undefined }), split: !!more.split, layoutChosen: true, vstate: undefined, zoom: 1 });
}
const at = (page, box = 'main') => inApp(page, `[${box}.scrollLeft, ${box}.scrollTop].map(Math.round)`);
async function drag(page, box, dx, dy) {
  const b = await page.locator(box).boundingBox(), x = b.x + b.width * 0.55, y = b.y + b.height * 0.6;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 6 });
}

test('a mouse drag moves the pages both ways and is no tap; a click still is', { tag: '@key' }, async ({ page }) => {
  await open(page); await inApp(page, `(ls.set('tapMove', true), setZoom(2), main.scrollLeft = 100, main.scrollTop = 100, 0)`);
  const a = await at(page), t = await inApp(page, 'nowMs()');
  await drag(page, '#scoreMain', -60, -80); await expect(page.locator('#scoreMain')).toHaveClass(/panning/);
  await page.mouse.up(); await expect(page.locator('#scoreMain')).not.toHaveClass(/panning/);
  const b = await at(page); expect(Math.abs(b[0] - a[0] - 60)).toBeLessThan(3); expect(Math.abs(b[1] - a[1] - 80)).toBeLessThan(3);
  await page.waitForTimeout(100); expect(await inApp(page, 'nowMs()')).toBe(t); expect(await inApp(page, 'fingers')).toBe(0);
  // Only a little shaking: a click, which goes to the point.
  await inApp(page, `(setZoom(1), main.scrollTop = 0, main.scrollLeft = 0, 0)`);
  const g = await page.locator('#score .page').first().boundingBox();
  await page.mouse.move(g.x + g.width * 0.5, g.y + g.height * 0.3); await page.mouse.down(); await page.mouse.move(g.x + g.width * 0.5 + 2, g.y + g.height * 0.3 + 1); await page.mouse.up();
  await expect.poll(() => inApp(page, 'curIdx')).toBeGreaterThan(0);
});
test('while the mouse holds the score, follow-along waits', async ({ page }) => {
  await open(page, { line: true }); await expect(page.locator('.oneline .strip')).toHaveCount(2); await inApp(page, `(ls.set('follow', 'center'), 0)`);
  await page.locator('#playBtn').click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(300);
  await drag(page, '#scoreMain', -150, 0); const a = await at(page); expect(a[0]).toBeGreaterThan(100);
  await page.waitForTimeout(1500); expect(await at(page)).toEqual(a);   // longer than followAgain
  await page.mouse.up(); await expect.poll(async () => (await at(page))[0] !== a[0], { timeout: 5000 }).toBe(true);
});
test('the score beside the text can be dragged too', async ({ page }) => {
  await open(page, { split: true }); await expect(page.locator('#comp .page').first()).toBeVisible();
  await inApp(page, `(setCompZoom(2.5), compMain.scrollLeft = 50, compMain.scrollTop = 50, 0)`); const a = await at(page, 'compMain');
  await drag(page, '#compMain', -40, -50); await page.mouse.up(); const b = await at(page, 'compMain');
  expect(Math.abs(b[0] - a[0] - 40)).toBeLessThan(3); expect(Math.abs(b[1] - a[1] - 50)).toBeLessThan(3);
});
test('in Edit a drag moves the page, but a point is still moved and a text box still drawn', async ({ page }) => {
  await open(page); await page.locator('#editBtn').click(); await inApp(page, `(setTab('point'), ptAdd = true, setZoom(2), main.scrollLeft = 0, main.scrollTop = 60, 0)`);
  let a = await at(page); await drag(page, '#scoreMain', -50, -50); await page.mouse.up();
  let b = await at(page); expect(Math.abs(b[0] - a[0] - 50)).toBeLessThan(3); expect(Math.abs(b[1] - a[1] - 50)).toBeLessThan(3);
  expect(await inApp(page, 'points().length')).toBe(3);   // no point added
  await inApp(page, `(setZoom(1), main.scrollTop = 0, main.scrollLeft = 0, 0)`); a = await at(page);
  const n = await page.locator('#score .pnum').first().boundingBox();
  await page.mouse.move(n.x + n.width / 2, n.y + n.height / 2); await page.mouse.down(); await page.mouse.move(n.x + 60, n.y + 40, { steps: 4 }); await page.mouse.up();
  expect(await inApp(page, 'points()[0].pt[0]')).not.toBe(0.3); expect(await at(page)).toEqual(a);
  // Bar tab: the page moves. Lyrics tab: a box is drawn.
  const boxes = `(piece.score.systems[0].flatMap(s => [...(s.ly || []), ...s.staves.flatMap(k => k.ly || [])]).length)`;
  await inApp(page, `(setTab('bar'), setZoom(2), main.scrollTop = 60, 0)`); a = await at(page); await drag(page, '#scoreMain', 0, -50); await page.mouse.up();
  b = await at(page); expect(Math.abs(b[1] - a[1] - 50)).toBeLessThan(3); expect(await inApp(page, boxes)).toBe(0);
  await inApp(page, `(setTab('lyrics'), setZoom(1), main.scrollTop = 0, 0)`); a = await at(page);
  const g = await page.locator('#score .page').first().boundingBox();
  await page.mouse.move(g.x + g.width * 0.3, g.y + g.height * 0.31); await page.mouse.down(); await page.mouse.move(g.x + g.width * 0.7, g.y + g.height * 0.35, { steps: 4 }); await page.mouse.up();
  expect(await at(page)).toEqual(a); await expect.poll(() => inApp(page, boxes)).toBe(1);
});
