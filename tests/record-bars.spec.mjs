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
  // Paused, a tap on a bar makes it the next one; its time bends the estimates between.
  await spot(page, 0.4, 0.75); await expect(page.locator('#nextLbl')).toContainText('Bar 6'); expect(await inApp(page, 'nowMs()')).toBeCloseTo(12600, -2);
  await at(page, 11600); await page.locator('#nextBtn').click();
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
  await inApp(page, 'audio.pause()'); const l = await taps(page); expect(l.length).toBe(2); expect(l[1][0]).toBe(6); expect(l[1][1] * 1000).toBeGreaterThan(t - 100); expect(l[1][1] * 1000).toBeLessThan(t + 1500);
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

test('a recorded bar is never called a wrong estimate, the estimates before it are', async ({ page }) => {
  await edit(page);
  // Bars 1, 3 and 5 at a steady pace, bar 8 far too early.
  await inApp(page, `(() => { const { bars } = recBarPlan(); piece.anchors = []; piece.bars = [[0, 1000], [2, 5000], [4, 9000], [7, 10000]].map(([k, t]) => ({ t, page: bars[k].n, pt: [(bars[k].x0 + bars[k].x1) / 2, sysMid(bars[k])] })); function sysMid(b) { const sy = piece.score.systems[b.n][b.si]; return (sysTop(sy) + sysBot(sy)) / 2; } ls.set('show.bar.times', true); setTab('bar'); renderBarTimes(); })()`);
  expect(await inApp(page, `liveBarTimes().pts.map(p => !!p.off)`)).toEqual([false, false, false, true]);
  await expect(page.locator('.btime.tap')).toHaveCount(4); await expect(page.locator('.btime.tap.far')).toHaveCount(0);
  const own = page.locator('.btime.tap').last(); await expect(own).toHaveAttribute('aria-label', 'Bar 8: start');
  await expect(page.locator('.btime.est.far').first()).toHaveAttribute('aria-label', /This estimate may be wrong/);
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

const three = [[1000, 0.2, 0.15], [3000, 0.4, 0.15], [5000, 0.6, 0.15]].map(([t, x, y]) => ({ t, page: 0, pt: [x, y] }));
const left = (page, sel) => page.locator(sel).evaluateAll(l => l.map(e => [Math.round(parseFloat(e.style.left)), parseFloat(e.style.top) > 50 ? 2 : 1]));   // [x in %, system]
const playing = page => inApp(page, 'audio.paused').then(p => !p);

test('a target: the score waits there, Enter times it while the music goes on, then it follows again', { tag: '@key' }, async ({ page }) => {
  await edit(page, { bars: three });
  await inApp(page, `(setZoom(Math.max(1, zoom * main.clientHeight * 3 / scoreEl.querySelector('.page').offsetHeight)), 0)`); await page.waitForTimeout(600);
  await page.locator('#recBtn').click();
  // The bar playing and the one after it.
  await at(page, 5500); expect(await left(page, '.barplay')).toEqual([[50, 1]]); expect(await left(page, '.barnext')).toEqual([[70, 1]]);
  await inApp(page, `(main.dispatchEvent(new WheelEvent('wheel')), main.scrollTop = main.scrollHeight)`);
  await spot(page, 0.6, 0.75); await expect(page.locator('#nextLbl')).toContainText('Bar 7');
  const top = await inApp(page, 'main.scrollTop'), still = async () => expect(Math.abs(await inApp(page, 'main.scrollTop') - top)).toBeLessThan(3);
  // Rewinding keeps it. The music plays bars of the first system; the score doesn't go there, nor when it stops.
  await page.locator('#rwBtn').click(); await expect(page.locator('#nextLbl')).toContainText('Bar 7');
  await inApp(page, 'audio.play()'); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(3200);
  await expect(page.locator('#nextLbl')).toContainText('Bar 7'); expect(await left(page, '.barplay')).toEqual([[30, 1]]); await still();
  await inApp(page, 'audio.pause()'); await page.waitForTimeout(800); await still();
  await inApp(page, 'audio.play()'); await page.waitForTimeout(800); await still();
  await page.keyboard.press('Enter');
  expect(await playing(page)).toBe(true); expect(await inApp(page, 'barGoal')).toBe(null);
  const l = await taps(page); expect(l.map(x => x[0])).toContain(6); const t = l.find(x => x[0] === 6)[1];
  expect(await inApp(page, `recBarPlan().est[6][0].t / 1000`)).toBeCloseTo(t, 0);
  await expect(page.locator('#nextLbl')).toContainText('Bar 8');
  await inApp(page, 'audio.pause()');
  // Back at the start: the score comes along.
  await inApp(page, `(seekTo(1000), audio.play())`); await expect.poll(() => inApp(page, 'main.scrollTop')).toBeLessThan(top - 100); await inApp(page, 'audio.pause()');
});

test('while recording: a tap on a bar picks it and a second one lets it go, a tap on a time plays from there', async ({ page }) => {
  await edit(page, { bars: three }); await page.locator('#recBtn').click();
  const time = n => page.locator('.btime').and(page.getByRole('button', { name: new RegExp(`^Bar ${n}: `) })), goal = () => inApp(page, 'barGoal && barGoal.k');
  // Where it starts: the first time played after the tap.
  // Paused once the music really runs: Safari's engine on Linux starts again by itself when paused while it still jumps there.
  const pause = async () => { const t = await inApp(page, 'nowMs()'); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(t + 50); await inApp(page, 'audio.pause()'); await expect.poll(() => playing(page)).toBe(false); return t; };
  const from = async n => { await time(n).click(); await expect.poll(() => playing(page)).toBe(true); return pause(); };
  const near = (t, ms) => { expect(t).toBeGreaterThanOrEqual(ms - 10); expect(t).toBeLessThan(ms + 1500); };
  near(await from(6), 9000); expect(await goal()).toBe(null);   // estimated at 11 s
  near(await from(2), 3000); expect(await goal()).toBe(null);   // recorded
  // The target stays, and its own time has a lead-in too.
  await spot(page, 0.4, 0.15); expect(await goal()).toBe(1); near(await from(2), 1000); expect(await goal()).toBe(1); near(await from(6), 9000); expect(await goal()).toBe(1);
  // While it plays, a time jumps there and records nothing.
  await inApp(page, 'audio.play()'); await time(3).click(); await pause(); expect((await taps(page)).length).toBe(3);
  await spot(page, 0.4, 0.15); expect(await goal()).toBe(null);
  // The tag and Escape let it go as well.
  await spot(page, 0.6, 0.75); await page.locator('button.barnexttag').click(); expect(await goal()).toBe(null);
  await spot(page, 0.6, 0.75); await page.keyboard.press('Escape'); await expect(page.locator('button.barnexttag')).toHaveCount(0);
  // A recorded bar is timed again by picking it.
  await spot(page, 0.4, 0.15); await expect(page.locator('#nextLbl')).toContainText('Bar 2'); await at(page, 3400); await page.keyboard.press('Enter');
  expect(await taps(page)).toEqual([[0, 1], [2, 5], [1, 3.4]].sort((a, b) => a[1] - b[1]));
});

test('Next pressed just after a bar began by the estimates times that bar', async ({ page }) => {
  await edit(page, { bars: three }); await page.locator('#recBtn').click();
  expect(await inApp(page, `(p => { Object.defineProperty(audio, 'paused', { get: () => false, configurable: true }); const r = [6900, 7300, 8500].map(t => [recNow(t).next, recNow(t, true).next]); delete audio.paused; return r; })()`)).toEqual([[3, 3], [4, 3], [4, 4]]);
});

test('the recording toolbar moves and removes the last time, stops following and shows the bar playing', async ({ page }) => {
  await edit(page, { bars: three });
  await inApp(page, `(setZoom(Math.max(1, zoom * main.clientHeight * 3 / scoreEl.querySelector('.page').offsetHeight)), 0)`); await page.waitForTimeout(600);
  await expect(page.locator('#ptCtxRow')).toBeHidden(); await page.locator('#recBtn').click();
  const sel = page.locator('#recSel'), times = async () => (await taps(page)).map(x => x[1]);
  await expect(page.locator('#recEarly')).toBeDisabled(); await expect(sel).toHaveText('No time yet');
  await at(page, 3050); await expect(sel).toHaveText('Bar 2 0:03.0');
  // Moved past the player it is still the one being moved.
  await page.locator('#recLate').click(); await page.locator('#recLate').click(); await expect(sel).toHaveText('Bar 2 0:03.2'); await page.locator('#recEarly').click();
  expect(await times()).toEqual([1, 3.1, 5]);
  await page.locator('#recClear').click(); expect(await times()).toEqual([1, 5]); await expect(sel).toHaveText('Bar 1 0:01.0');
  await page.locator('#undoBtn').click(); expect(await times()).toEqual([1, 3.1, 5]);
  // Not following: the music goes on in the second system, the score stays; the button brings the bar playing into view.
  const top = () => inApp(page, 'main.scrollTop');
  await inApp(page, `(main.dispatchEvent(new WheelEvent('wheel')), main.scrollTop = 0)`); await page.locator('#recFollow').click(); await expect(page.locator('#recFollow')).toHaveAttribute('aria-pressed', 'false');
  await inApp(page, `(seekTo(9500), audio.play())`); await page.waitForTimeout(1200); expect(await top()).toBeLessThan(3);
  await page.locator('#recJump').click(); await expect.poll(top).toBeGreaterThan(200);
  await inApp(page, `(main.dispatchEvent(new WheelEvent('wheel')), main.scrollTop = 0)`); await page.locator('#recFollow').click(); await expect.poll(top).toBeGreaterThan(200);
  await inApp(page, 'audio.pause()');
  for (const b of await page.locator('#ctxScroll .btn:visible').all()) expect(await b.getAttribute('title')).toBeTruthy();
  // All of it fits on a small phone, also with long words.
  await page.setViewportSize({ width: 360, height: 740 }); await inApp(page, `$('#recSel').textContent = 'Такт 100 1:10.4'`);
  expect(await inApp(page, `$('#ctxScroll').scrollWidth - $('#ctxScroll').clientWidth`)).toBeLessThanOrEqual(0);
});

test('while recording, the music starts a little earlier after a stop, not after a seek', async ({ page }) => {
  await edit(page, { bars: three }); await page.locator('#recBtn').click();
  const stop = async () => { await inApp(page, 'audio.pause()'); await page.waitForTimeout(150); return inApp(page, 'nowMs()'); };
  await inApp(page, 'seekTo(8000)'); await page.locator('#playBtn').click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(8100);
  const a = await stop(); expect(a).toBeLessThan(11000);
  await spot(page, 0.6, 0.75); await page.locator('#playBtn').click(); const b = await stop();
  expect(b).toBeLessThan(a - 500); expect(b).toBeGreaterThanOrEqual(a - 2010); await expect(page.locator('#nextLbl')).toContainText('Bar 7');   // the target stays
  await inApp(page, 'seekTo(6000)'); await page.locator('#playBtn').click(); expect(await stop()).toBeGreaterThanOrEqual(5990);
  await page.locator('#recBtn').click(); await inApp(page, 'audio.play()'); const c = await stop(); await inApp(page, 'audio.play()'); expect(await stop()).toBeGreaterThanOrEqual(c - 5);   // only while recording
});

test('points with a time show with the bars; Previous and Next stop there only then', async ({ page }) => {
  await start(page); const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
  Object.assign(sc, { points: [{ id: 'a', page: 0, pt: [0.75, 0.15] }, { id: 'b', page: 0, pt: [0.2, 0.75] }], systems: { 0: [sys(0.1), sys(0.7)] } });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [{ t: 7500, page: 0, pt: [0.75, 0.15], pid: 'a' }], bars: three });
  await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible(); await page.locator('#editBtn').click();
  const seen = () => page.locator('.pnum:visible').allTextContents(), go = async () => { await inApp(page, 'seekTo(5100)'); await page.locator('#fwdBtn').click(); return Math.round(await inApp(page, 'nowMs()') / 100) / 10; };
  const toggle = async () => { await page.locator('#stShowBtn').click(); await page.getByRole('menuitemcheckbox', { name: 'Points with times' }).click(); await page.keyboard.press('Escape'); await inApp(page, 'closeToolMenu()'); };
  await inApp(page, `setTab('bar')`); expect(await seen()).toEqual(['1']); await expect(page.locator('.btime.set')).toHaveCount(await page.evaluate(() => document.querySelector('.page').offsetWidth < 620 ? 0 : 1)); expect(await go()).toBe(7.5);
  await toggle(); expect(await seen()).toEqual([]); await expect(page.locator('.btime.set')).toHaveCount(0); expect(await go()).toBe(5.1);   // no later stop: it stays
  // The same choice while bars are recorded, with no tab open.
  await inApp(page, `(setTab(null), setRec(true))`); expect(await seen()).toEqual([]); await toggle(); expect(await seen()).toEqual(['1']); expect(await go()).toBe(7.5);
});
