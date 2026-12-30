// The menu of a point in Edit: its beat (guessed, then set), the time worked out from it, and what that does to the bar times.
import { test, expect, EXAMPLE, start, inApp, stored, openSong } from './helpers.mjs';

// Two systems of four equal bars in 4/4 (bars 0–7). The first note stands a little after the barline: x0 = 0.17 in the first bar of a system, 0.325 in the second.
const sys = (y, more = {}) => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9], ...more });
const P = [[0.4125, 0.15], [0.72, 0.15], [0.18, 0.75]].map((pt, i) => ({ id: 'q' + i, page: 0, pt }));   // bar 2 on beat 3, bar 4 on beat 1, bar 5 on beat 1
const bar = (k, t) => ({ t, page: 0, pt: [0.2 + (k % 4) * 0.2, k < 4 ? 0.15 : 0.75] });
async function edit(page, over = {}, mt) {
  await start(page);
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
  Object.assign(sc, { points: structuredClone(P), systems: { 0: [sys(0.1, mt && { mt }), sys(0.7)] } });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [], ...over });
  await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible();
  await page.locator('#editBtn').click(); await inApp(page, `(setTab('point'), 0)`);
}
const anchor = (i, t) => ({ t, page: 0, pt: P[i].pt, pid: P[i].id });
const menu = page => page.locator('.ptctx'), beat = page => menu(page).getByRole('button', { name: /^Beat/ });
const tap = (page, i) => page.locator(`#score .pnum[data-q="${i}"]`).click();
const est = page => inApp(page, `liveBarTimes().est.map(l => l.map(e => Math.round(e.t / 100) / 10).join(' '))`);

test('a tap on a point opens its menu; the beat is guessed, set with two taps, and gives the point its time', { tag: '@key' }, async ({ page }) => {
  await edit(page, { bars: [bar(0, 1000), bar(1, 3000), bar(2, 5000)] });
  await expect(menu(page)).toHaveCount(0);
  await tap(page, 0); await expect(menu(page)).toContainText('Point 1'); await expect(beat(page)).toHaveText('Beat ~3');
  await expect(menu(page)).not.toContainText('0:0');   // guessed in the middle of a bar: no time
  await beat(page).click();
  await expect(page.locator('.beats .btn')).toHaveText(['1', '1&', '2', '2&', '3', '3&', '4', '4&']); await expect(page.locator('.beats .guess')).toHaveText('3');
  await page.locator('.beats .btn', { hasText: /^3$/ }).click();
  await expect(beat(page)).toHaveText('Beat 3'); await expect(menu(page)).toContainText('~0:04.0'); await expect(page.locator('#ptListBtn')).toContainText('~0:04.0');
  expect(await inApp(page, `[points()[0].beat, piece.anchors.length, mapJSON(piece).score.points[0].beat]`)).toEqual([2, 0, 2]);
  await menu(page).getByRole('button', { name: '~0:04.0' }).click(); expect(await inApp(page, 'nowMs()')).toBeCloseTo(4005, -2);
  // Smaller parts of the beat.
  await beat(page).click(); await menu(page).getByRole('button', { name: 'Smaller parts of the beat' }).click();
  await expect(page.locator('.beats .btn')).toHaveCount(24); await page.locator('.beats .btn', { hasText: '2¾' }).click(); await expect(beat(page)).toHaveText('Beat 2¾');
  // Undo, back to Auto, and closed with a second tap on the number.
  await page.locator('#ptUndoBtn').click(); await expect(beat(page)).toHaveText('Beat 3');
  await beat(page).click(); await menu(page).getByRole('button', { name: /^Auto/ }).click(); await expect(beat(page)).toHaveText('Beat ~3'); expect(await inApp(page, `'beat' in points()[0]`)).toBe(false);
  await tap(page, 0); await expect(menu(page)).toHaveCount(0);
  await tap(page, 1); await expect(menu(page)).toHaveCount(1); await inApp(page, `(setTab('bar'), 0)`); await expect(menu(page)).toHaveCount(0);
});

test('a guessed point in the middle of a bar leaves the bars around it alone, one with a beat steers them', { tag: '@key' }, async ({ page }) => {
  // Bars every two seconds; the point on beat 3 of bar 2 was recorded at 4.4 instead of 4.0.
  await edit(page, { bars: [bar(0, 1000), bar(4, 9000)], anchors: [anchor(0, 4400)] });
  expect(await est(page)).toEqual(['1', '3', '5', '7', '9', '11', '13', '15']);
  await inApp(page, 'setPointBeat(points()[0], 2)');
  expect((await est(page)).slice(0, 5)).toEqual(['1', '3.3', '5.3', '7.2', '9']);
  // Its own time stays as recorded.
  await tap(page, 0); await expect(menu(page)).toContainText('0:04.4'); await expect(menu(page)).not.toContainText('~');
});

test('without anything better the guessed points still give the bars their times', async ({ page }) => {
  await edit(page, { anchors: [anchor(0, 4000), anchor(2, 9000)] });
  expect(await est(page)).toEqual(['1', '3', '5', '7', '9', '11', '13', '15']);
});

test('a recorded time helps the guess; Previous and Next take the menu along; moving a point to another note forgets its beat', async ({ page }) => {
  await edit(page, { bars: [bar(0, 1000), bar(1, 3000), bar(2, 5000)], anchors: [anchor(0, 3750)] });
  await tap(page, 0); await expect(beat(page)).toHaveText('Beat ~2&');   // by its place alone it would be 3
  await inApp(page, 'stepNext()'); await expect(menu(page)).toContainText('Point 2'); await expect(beat(page)).toHaveText('Beat ~1'); await expect(menu(page)).toContainText('~0:07.0');
  expect(await inApp(page, `(() => { const q = { ...points()[0], beat: 2 }; return [keepsBeat(q, 0, [0.42, 0.3]), keepsBeat(q, 0, [0.46, 0.15]), keepsBeat(q, 1, q.pt)]; })()`)).toEqual([true, false, false]);
});

test('the beats follow the meter, and a pickup has the last ones', async ({ page }) => {
  await edit(page, {}, [{ i: 0, m: '3/4', len: 1 }, { i: 2, m: '6/8' }]);
  const row = (x, y = 0.15) => inApp(page, `(b => b.row.map(v => beatText(v, b.m)).join(' '))(pointBeat({ id: 'x', page: 0, pt: [${x}, ${y}] }))`);
  expect(await row(0.2)).toBe('3 3&'); expect(await row(0.4)).toBe('1 1& 2 2& 3 3&'); expect(await row(0.6)).toBe('1 2 3 4 5 6');
});

test('notes in the bar say more than the place alone', async ({ page }) => {
  await start(page);
  // Two eighths, a quarter and a half, with the room engraving gives them; two quarters and a half, evenly spaced.
  expect(await inApp(page, `[fitRhythm([0, 1.5, 3, 5.3], 8.8, 4), fitRhythm([0, 2.6, 5.2], 9.2, 4, [1.5, 1.5, 3])]`)).toEqual([[0, 0.5, 1, 2], [0, 1, 2]]);
});

test('a right click opens the menu while the Point tools are closed', async ({ page }) => {
  await edit(page); await inApp(page, '(setTab(null), 0)');
  await page.locator('#score .pnum[data-q="1"]').click({ button: 'right' });
  await expect(menu(page)).toContainText('Point 2'); expect(await inApp(page, 'activeTab()')).toBe('point');
  await menu(page).getByRole('button', { name: 'Remove' }).click(); await expect(page.locator('#score .pnum')).toHaveCount(2); await expect(menu(page)).toHaveCount(0);
});
