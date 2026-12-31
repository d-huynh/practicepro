// Between practice and Edit: the last tool opens again, and the score stays where it is.
import { test, expect, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

const sys = y => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.05 }, { c: 'ba', p: 'TB', y: y + 0.07, h: 0.05 }], bars: [0.1, 0.5, 0.9] });
const PTS = [[0, 0.12, 0.2], [2000, 0.12, 0.44], [4000, 0.12, 0.7]];
async function open(page, more = {}) {
  await start(page); if (more.line) await page.evaluate(() => PP.ls.set('pdfView', 'line'));
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s.kind !== 'lyrics'), text = [p.score, p.alt?.score].find(s => s.kind === 'lyrics');
  Object.assign(sc, { points: PTS.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [sys(0.17), sys(0.41), sys(0.68)] } });
  const anchors = PTS.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i }));
  await openSong(page, { ...p, ...(more.split ? { score: text, anchors: [], alt: { score: sc, anchors } } : { score: sc, anchors, alt: undefined }), split: !!more.split, layoutChosen: true, vstate: undefined, zoom: 1 });
  await page.waitForTimeout(700);
}
// Pages wide enough that the page scrolls past 900 px down, on a phone too.
const big = page => page.viewportSize().width > 700 ? 2 : 3.5;
const edit = page => page.locator('#editBtn').click();
// The view is counted from the corner of the first page: practice has room around the pages, Edit hasn't.
const onPage = (box, y, x) => `${box}.scrollTop += clipOf(rootOf(${box}).querySelector('.page')).getBoundingClientRect().top - ${box}.getBoundingClientRect().top + ${y}${x == null ? '' : `, ${box}.scrollLeft += clipOf(rootOf(${box}).querySelector('.page')).getBoundingClientRect().left - ${box}.getBoundingClientRect().left + ${x}`}`;
const spot = box => `(m => (lineIn(${box}) ? [${box}.scrollLeft, ${box}.scrollTop] : (r => [m.left - r.left, m.top - r.top])(clipOf(rootOf(${box}).querySelector('.page')).getBoundingClientRect())).map(Math.round))(${box}.getBoundingClientRect())`;
// Scrolled some time ago (no longer held by the hand), then Edit at once: later, practice goes back to the music by itself.
const scrollEdit = (page, code, box = 'main') => inApp(page, `(${code}, ${box === 'main' ? 'lastUserScroll' : 'compUserScroll'} = 0, (a => ($('#editBtn').click(), a))(${spot(box)}))`);
const at = (page, box = 'main') => inApp(page, spot(box));
// Longer than following waits before it moves the page (letFollow, the redraw after a change of size).
const still = async (page, was, box) => { for (let i = 0; i < 4; i++) { await page.waitForTimeout(200); const now = await at(page, box); expect(Math.abs(now[0] - was[0])).toBeLessThan(3); expect(Math.abs(now[1] - was[1])).toBeLessThan(3); } };
const tab = page => inApp(page, `mode === 'crop' ? 'crop' : activeTab()`);

test('the pages stay where they are between practice and Edit, with their zoom', async ({ page }) => {
  await open(page); const a = await scrollEdit(page, `setZoom(${big(page)}), ${onPage('main', 500, 120)}`);
  expect(a).toEqual([120, 500]); await still(page, a);
  await inApp(page, `(${onPage('main', 900, 60)}, 0)`); const b = await at(page);
  await edit(page); await still(page, b); expect(await inApp(page, 'zoom')).toBe(big(page));
  // Going somewhere still brings the place into view, also at the same time as before.
  await inApp(page, `(seekTo(5), highlight(true), 0)`); await expect.poll(async () => (await at(page))[1]).toBeLessThan(800);
});

test('the PDF beside the text stays where it is', async ({ page }) => {
  await open(page, { split: true }); const a = await scrollEdit(page, `setCompZoom(2), ${onPage('compMain', 500)}`, 'compMain');
  expect(a[1]).toBe(500); await still(page, a, 'compMain'); await edit(page); await still(page, a, 'compMain');
});

test('playing after the switch follows again', async ({ page }) => {
  await open(page); await scrollEdit(page, `setZoom(${big(page)}), ${onPage('main', 900)}`);
  await edit(page); await still(page, [(await at(page))[0], 900]);
  await inApp(page, `(audio.play(), 0)`); await expect.poll(async () => (await at(page))[1]).toBeLessThan(800);
});

test('Edit opens with the last tool of this song, until the app is loaded again', async ({ page }) => {
  await open(page); await edit(page); expect(await tab(page)).toBe(null);
  for (const t of ['bar', 'lyrics', 'point', 'page', 'systems']) {
    await page.locator(`#tabRow [data-tab="${t}"]`).click(); await edit(page); expect(await inApp(page, 'mode')).toBe('practice');
    await edit(page); expect(await tab(page)).toBe(t); await expect(page.locator(`#tabRow [data-tab="${t}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await inApp(page, `(setTab('page'), openCrop(), 0)`); await edit(page); await edit(page); expect(await tab(page)).toBe('crop');
  await page.locator('#crDoneBtn').click(); expect(await tab(page)).toBe('page');
  // Another song has its own, and coming back finds the first one's.
  const id = await inApp(page, 'piece.id'), p = await stored(page, id);
  await openSong(page, { ...p, id: 'other' }); await edit(page); expect(await tab(page)).toBe(null);
  await inApp(page, `openPiece('${id}').then(() => 0)`); await edit(page); expect(await tab(page)).toBe('page');
  // Closed by hand: it stays closed.
  await page.locator('#tabRow [data-tab="page"]').click(); await edit(page); await edit(page); expect(await tab(page)).toBe(null);
  await inApp(page, `(setTab('bar'), 0)`); expect(JSON.stringify(await stored(page, id))).not.toContain('lastTool');
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); await inApp(page, `openPiece('${id}').then(() => 0)`); await edit(page); expect(await tab(page)).toBe(null);
});

test('beside the text, the tool is open once the PDF is tapped', async ({ page }) => {
  await open(page, { split: true }); await edit(page); await inApp(page, `(isPages() || editOtherView(), 0)`); await inApp(page, `(setTab('bar'), 0)`);
  await inApp(page, `(editOtherView(), 0)`); await edit(page); await edit(page); await inApp(page, `(editOtherView(), 0)`); expect(await tab(page)).toBe('bar');
});

test('continuous view, in Edit too, and the pages of the Systems tab show the same system', async ({ page }) => {
  await open(page, { line: true }); await expect(page.locator('.strip')).toHaveCount(3);
  const goLine = i => inApp(page, `(l => { l.x = (lineX(l, l.strips[${i}]) + l.cw / 2 - l.px) / lineK(l); placeLine(l); return 0; })(lineIn(main))`);
  const seen = () => inApp(page, `systemInView(main, piece.score, lineIn(main)).y`);
  await goLine(1); await page.waitForTimeout(200); const x = await at(page), sy = await seen();
  const mid = () => inApp(page, `(l => l.strips.findIndex(s => l.x <= s.at + s.w))(lineIn(main))`);
  await edit(page); await page.waitForTimeout(600); await expect(page.locator('.strip')).toHaveCount(3); expect(await mid()).toBe(1);
  await inApp(page, `(setTab('systems'), 0)`); await expect(page.locator('.strip')).toHaveCount(0); await expect(page.locator('#score .page')).toHaveCount(1); await page.waitForTimeout(600);
  const top = await inApp(page, `scoreEl.querySelector('.page').getBoundingClientRect().top + ${sy} * scoreEl.querySelector('.page').offsetHeight - main.getBoundingClientRect().top`);
  expect(top).toBeGreaterThan(-2); expect(top).toBeLessThan(await inApp(page, 'main.clientHeight') * 0.8);
  // Not moved in Edit: the line is back exactly where it was.
  await edit(page); await expect(page.locator('.strip')).toHaveCount(3); await page.waitForTimeout(600); expect(Math.abs((await at(page))[0] - x[0])).toBeLessThan(4);
  // Moved in Edit: the line goes there.
  await edit(page); await expect(page.locator('.strip')).toHaveCount(0); await page.waitForTimeout(300);
  await inApp(page, `(main.scrollTop = 0, 0)`); await page.waitForTimeout(100); await edit(page); await expect(page.locator('.strip')).toHaveCount(3); await page.waitForTimeout(600);
  expect(await mid()).toBe(0);
});

test('beside the text, continuous view keeps its place when the other view is tapped', async ({ page }) => {
  await open(page, { split: true, line: true }); await edit(page); await inApp(page, `(isPages() || editOtherView(), 0)`); await expect(page.locator('#score .strip')).toHaveCount(3);
  await page.waitForTimeout(600);
  const mid = (box) => inApp(page, `(l => l.strips.findIndex(s => l.x <= s.at + s.w))(lineIn(${box}))`);
  await inApp(page, `(lastUserScroll = Infinity, (l => { main.scrollLeft = lineX(l, l.strips[1]); })(lineIn(main)), 0)`); await page.waitForTimeout(200); expect(await mid('main')).toBe(1); const z = await inApp(page, 'zoom');
  await inApp(page, `(editOtherView(), 0)`); await expect(page.locator('#comp .strip')).toHaveCount(3); await page.waitForTimeout(500); expect(await mid('compMain')).toBe(1);
  await inApp(page, `(editOtherView(), 0)`); await expect(page.locator('#score .strip')).toHaveCount(3); await page.waitForTimeout(500); expect(await mid('main')).toBe(1); expect(await inApp(page, 'zoom')).toBe(z);
  await expect(page.locator('#score .stbar, #comp .pnum')).toHaveCount(0); await inApp(page, `(setTab('point'), 0)`); await expect(page.locator('#score .pnum')).toHaveCount(3);
});
