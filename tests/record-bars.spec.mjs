import { test, expect, EXAMPLE, start, inApp, stored, openSong } from './helpers.mjs';

// Two systems of four equal bars on the example's PDF, no points. Bars are 0–7.
const sys = y => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9] });
async function edit(page, over = {}) {
  await start(page);
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
  Object.assign(sc, { points: [], systems: { 0: [sys(0.1), sys(0.7)] } });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [], ...over });
  await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible();
  await inApp(page, `(ls.set('offset', 0), offsetMs = 0)`);
  await page.locator('#editBtn').click();
}
// The player stands still at a time while a bar is recorded there: the same as playing, but exact.
const at = async (page, ms) => { await inApp(page, `(run => { const r = barRun; audio.currentTime = ${ms} / 1000; barRun = r; tick(); })()`); };
const next = async (page, ms) => { await at(page, ms); await page.locator('#nextBtn').click(); };
const taps = page => inApp(page, `(() => { const { bars } = recBarPlan(), l = piece.bars || []; return tapBars(piece.score, bars, l).map((k, i) => [k, Math.round(l[i].t / 100) / 10]); })()`);
const spot = (page, x, y) => page.evaluate(([x, y]) => { const pg = document.querySelector('.page[data-p="0"]'), r = pg.getBoundingClientRect(); pg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); }, [x, y]);

test('Next times bar after bar, the others are estimated, a landmark bar corrects them', { tag: '@key' }, async ({ page }) => {
  await edit(page);
  await expect(page.locator('.barnext')).toHaveCount(0);
  await page.locator('#recBtn').click();
  await expect(page.locator('#nextBtn')).toBeVisible(); await expect(page.locator('#nextLbl')).toContainText('Bar 1'); await expect(page.locator('#forBtn')).toBeHidden();
  await next(page, 1000);
  await expect(page.locator('.btime.tap')).toHaveCount(1);   // shown from the first one on
  await next(page, 3000); await next(page, 5000);
  expect(await taps(page)).toEqual([[0, 1], [1, 3], [2, 5]]);
  const est = () => inApp(page, `recBarPlan().est.map(l => l.map(e => Math.round(e.t / 100) / 10).join(' '))`);
  expect(await est()).toEqual(['1', '3', '5', '7', '9', '11', '13', '15']);
  // Further on without tapping: the bar about to start by the estimates is next.
  await at(page, 12600); await expect(page.locator('#nextLbl')).toContainText('Bar 7');
  // Paused, a tap on a bar goes to just before it and makes it the next one; its time bends the estimates between.
  await spot(page, 0.4, 0.75); await expect(page.locator('#nextLbl')).toContainText('Bar 6'); expect(await inApp(page, 'nowMs()')).toBeCloseTo(9000, -2);
  await inApp(page, `(g => { audio.currentTime = 11.6; barGoal = g; tick(); })(barGoal)`); await page.locator('#nextBtn').click();
  expect(await taps(page)).toEqual([[0, 1], [1, 3], [2, 5], [5, 11.6]]);
  expect((await est()).slice(2, 6)).toEqual(['5', '7.2', '9.4', '11.6']);
  // Undo takes it back. The tapped times are the only ones stored, and they travel with the song.
  await page.locator('#undoBtn').click(); expect((await taps(page)).length).toBe(3);
  await inApp(page, 'savePiece(true)');
  expect((await stored(page, EXAMPLE)).bars.map(b => b.t)).toEqual([1000, 3000, 5000].map(t => expect.closeTo(t, -2)));
  expect(await inApp(page, `mapJSON(piece).bars.length`)).toBe(3);
  await page.locator('#recBtn').click(); await expect(page.locator('.barnext')).toHaveCount(0); await expect(page.locator('#syncRow')).toBeHidden();
});

test('a tap on a bar while playing times it, and the score stays where it was scrolled to', async ({ page }) => {
  await edit(page);
  await inApp(page, `(setZoom(Math.max(1, zoom * main.clientHeight * 3 / scoreEl.querySelector('.page').offsetHeight)), 0)`); await page.waitForTimeout(600);
  await page.locator('#recBtn').click(); await inApp(page, 'audio.play()');
  const top = () => inApp(page, 'main.scrollTop');
  await page.locator('#nextBtn').click(); await page.waitForTimeout(600);
  // Scrolled to the second system: not pulled back, also after the pause that follow-along normally waits for.
  await inApp(page, `(main.dispatchEvent(new WheelEvent('wheel')), main.scrollTop = main.scrollHeight)`); await page.waitForTimeout(3200);
  const was = await top(); expect(was).toBeGreaterThan(200);
  expect(await inApp(page, `main.scrollHeight - main.clientHeight - main.scrollTop`)).toBeLessThan(3);
  const t = await inApp(page, 'nowMs()'); await spot(page, 0.6, 0.75);
  const l = await taps(page); expect(l.length).toBe(2); expect(l[1][0]).toBe(6); expect(l[1][1] * 1000).toBeGreaterThan(t - 100); expect(l[1][1] * 1000).toBeLessThan(t + 1500);
  await expect(page.locator('#nextLbl')).toContainText('Bar 8');
});

test('recording bars again corrects them; going back after later bars is a repeat', async ({ page }) => {
  await edit(page); await page.locator('#recBtn').click();
  for (const [i, t] of [1, 3, 5, 7].entries()) { await next(page, t * 1000); expect((await taps(page)).length).toBe(i + 1); }
  // A later take, two seconds behind: the old times go as the new ones come.
  await inApp(page, `seekTo(2000)`);
  for (const [k, t] of [[0, 3], [1, 5], [2, 7], [3, 9]]) { await inApp(page, `(barRun = barRun && { ...barRun }, 0)`); await inApp(page, `(r => { audio.currentTime = ${t}; barRun = r; })(barRun)`); await inApp(page, `recordBar(${k})`); }
  expect(await taps(page)).toEqual([[0, 3], [1, 5], [2, 7], [3, 9]]);
  // The music goes back to bar 2: a second time for it, the first ones stay.
  await inApp(page, `(r => { audio.currentTime = 11; barRun = r; })(barRun)`); await inApp(page, `recordBar(1)`);
  expect(await taps(page)).toEqual([[0, 3], [1, 5], [2, 7], [3, 9], [1, 11]]);
});

test('the start time of one bar: moved, removed, set; a tapped bar gives its section the time', async ({ page }) => {
  await edit(page, { bars: [{ t: 2000, page: 0, pt: [0.2, 0.15] }, { t: 6000, page: 0, pt: [0.6, 0.15] }] });
  await inApp(page, `(setTab('bar'), pickBar(0, 0, 2), setBarMark({ s: 'Solo' }))`);
  await page.locator('.barctx').getByRole('button', { name: 'Start time: 0:06.0' }).click();
  await page.locator('#sheetPanel').getByRole('button', { name: 'Later by' }).click();
  expect(await taps(page)).toEqual([[0, 2], [2, 6.1]]);
  expect(await inApp(page, `barSectionTimes(viewsOf(piece).sv, '').map(s => [s.s, s.t, s.est])`)).toEqual([['Solo', 6100, false]]);
  await page.locator('#sheetPanel').getByRole('button', { name: 'Remove', exact: true }).click();
  expect(await taps(page)).toEqual([[0, 2]]);
  await inApp(page, `seekTo(7000)`); await page.locator('#sheetPanel').getByRole('button', { name: 'Now' }).click();
  expect(await taps(page)).toEqual([[0, 2], [2, 7]]);
  // The points still have Next to themselves in the Point tab, and in a score without bars.
  await inApp(page, `(closeSheet(), setTab('point'), setRec(true))`); expect(await inApp(page, 'recBars()')).toBe(false);
});

test('tapped bars lead: a point that disagrees gives way, each track timing has its own bars', async ({ page }) => {
  await edit(page);
  const r = await inApp(page, `(() => { const sy = ${JSON.stringify(sys(0.1))}, sc = { kind: 'pdf', points: [{ id: 'a', page: 0, pt: [0.305, 0.15] }], systems: { 0: [sy] } };
    return barTimes(sc, [{ t: 3400, pid: 'a' }], 60000, false, [{ t: 1000, page: 0, pt: [0.2, 0.15] }, { t: 3000, page: 0, pt: [0.4, 0.15] }]).est.map(l => l.map(e => e.t).join()); })()`);
  expect(r).toEqual(['1000', '3000', '5000', '7000']);
  const sets = await inApp(page, `(() => { piece.bars = [{ t: 1000, page: 0, pt: [0.2, 0.15] }]; const t = piece.tracks[0]; makeOwn(t); recordBar(1); const s = storedPiece(piece);
    return [s.bars.length, s.tracks[0].times.bars.length, mapJSON(piece).tracks[0].times.bars.length]; })()`);
  expect(sets).toEqual([1, 2, 2]);
});
