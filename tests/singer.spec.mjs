// The two ways singers use the app (Dan, 2026-12-23): learning at home with the audio, and viewing the music in rehearsal.
import { test, expect, start, inApp, openSong, openExample, stored, song, EXAMPLE, boxOf } from './helpers.mjs';

const now = page => inApp(page, 'nowMs()');
// Plays from ms at a quarter of the speed until check passes: GitHub's iPhone machine sometimes draws nothing for 3 seconds, longer
// than a line of the test is lit at full speed.
const slowly = async (page, ms, check) => {
  await inApp(page, `(seekTo(${ms}), audio.playbackRate = 0.25, audio.play(), 0)`); await expect(check).toPass({ timeout: 15000, intervals: [100] });
  await inApp(page, '(audio.pause(), audio.playbackRate = 1, 0)');
};
// One tap on the step button; the next one comes after the jump is done (Safari still gives the old time until then).
const step = (page, dir) => inApp(page, `new Promise(ok => { const done = () => setTimeout(ok, 50); audio.addEventListener('seeked', done, { once: true }); setTimeout(done, 1000); viewStep(${dir}); })`);

test.describe('at home, with the audio', () => {
  test('a singer’s own part opens', { tag: '@key' }, async ({ page }) => {
    await start(page);
    await page.evaluate(() => PP.ls.set('myPart', 'B')); await openExample(page);
    expect(await inApp(page, `trackLabel(piece.tracks.find(t => t.id === activeTrack))`)).toBe('Bass');
  });
  test('only the lines of the singer’s voice light up', { tag: '@key' }, async ({ page }) => {
    await start(page);
    await page.evaluate(() => PP.ls.set('myPart', 'T')); await openSong(page, song());
    expect(await inApp(page, `practicePart()`)).toBe('T');
    // At 8.5 s the tenors have their own time on the line of the women.
    expect(await inApp(page, `piece.anchors.filter(a => forPart(a, 'T', model)).map(a => a.t)`)).toEqual([0, 4000, 8500, 12000, 16000, 20000]);
  });
  test('5 seconds back and forward, and jumping by timing', async ({ page }) => {
    await start(page); await openExample(page);
    await inApp(page, 'seekTo(10000)'); await expect.poll(() => now(page)).toBeCloseTo(10000, -2);
    await page.locator('#ffBtn').click(); await expect.poll(() => now(page)).toBeCloseTo(15000, -2);
    await page.locator('#rwBtn').click(); await page.locator('#rwBtn').click(); await expect.poll(() => now(page)).toBeCloseTo(5000, -2);
    await page.locator('#fwdBtn').click(); await expect.poll(() => now(page)).toBeGreaterThan(5100);
  });
  test('slower playback', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#speedSel').selectOption('70');
    expect(await inApp(page, 'audio.playbackRate')).toBeCloseTo(0.7);
  });
  test('a loop goes back to its start', async ({ page }) => {
    await start(page); await openExample(page);
    await inApp(page, '(loopA = 2000, loopB = 3000, updateLoopBtn(), seekTo(2500))');
    await page.locator('#playBtn').click();
    // Somewhere the time has to jump back from the loop's end to its start.
    let last = 0, back = null;
    await expect.poll(async () => { const t = await now(page); if (back == null && t < last - 400) back = t; last = t; return back; }, { intervals: [60], timeout: 12000 }).not.toBeNull();
    expect(back).toBeGreaterThan(1800); expect(back).toBeLessThan(2700);
  });
  test('the score follows the singer’s staff unless that is turned off', { tag: '@key' }, async ({ page }) => {
    await start(page);
    await page.evaluate(() => PP.ls.set('myPart', 'B'));
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: [{ id: 'q0', page: 0, pt: [0.2, 0.38] }], systems: { 0: [{ staves: [{ c: 'tr', p: 'SA', y: 0.36, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.42, h: 0.05 }] }] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [{ t: 0, page: 0, pt: [0.2, 0.38], pid: 'q0' }] });
    const band = page.locator('#score .staffhl');
    await expect(band).toBeVisible();
    await inApp(page, '(settingsSheet(), 0)');
    const box = page.locator('#staffFollow'); await expect(box).toBeChecked();
    await box.evaluate(b => b.click()); await expect(band).toBeHidden();
    await page.reload(); await page.waitForFunction(() => window.PPBoot?.started());
    expect(await inApp(page, `ls.get('staffFollow', true)`)).toBe(false);
  });
  test('a zoomed-in score scrolls along the system and drifts past the next point', async ({ page }) => {
    // The first two points sit on different staves of one system, the third on a system below.
    const pts = [[0, 0.125, 0.38], [4000, 0.36, 0.44], [8000, 0.13, 0.57]];
    await start(page);
    await page.evaluate(() => { PP.ls.set('scrollAlong', true); PP.ls.set('scrollDrift', true); });
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [{ staves: [{ c: 'tr', p: 'SA', y: 0.36, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.42, h: 0.05 }] }] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: pts.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
    expect(await inApp(page, 'phraseEnd(piece.anchors, 0, piece.score)')).toBeCloseTo(0.36);
    expect(await inApp(page, 'phraseEnd(piece.anchors, 1, piece.score)')).toBe(1);
    await expect(page.locator('.page[data-p="0"]')).toBeVisible();
    // Zoomed in, and the sharper page drawn before it plays: drawing it can hold a slow machine up for seconds.
    const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0);
    await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const w0 = await wide();
    await inApp(page, 'setZoom(2.5)'); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(w0 * 1.5);
    // Where a page position is in the view (0 = left edge, 1 = right edge), noted while each point is the current one.
    // (Not by the time: a slow machine may draw no picture within a short stretch.)
    await inApp(page, `(window.seen = [], (function f() { const m = main.getBoundingClientRect(), g = scoreEl.querySelector('.page').getBoundingClientRect(), at = x => (g.left + x * g.width - m.left) / main.clientWidth; seen.push([curIdx, at(0.36), at(1)]); requestAnimationFrame(f); })(), 0)`);
    await page.locator('#playBtn').click(); await expect.poll(() => now(page), { timeout: 20000 }).toBeGreaterThan(8000);
    const seen = await page.evaluate(() => window.seen), last = i => seen.filter(x => x[0] === i).at(-1);
    expect(last(0)[1]).toBeLessThan(0.85);   // music past the next point shows before it comes
    expect(Math.min(...seen.filter(x => x[0] === 1).map(x => x[2]))).toBeLessThan(1.1);   // the end of the system is reached before the view goes on to the next one
  });
  for (const how of ['fade', 'slide']) test(`the score can ${how === 'fade' ? 'fade' : 'fade and move'} to the next system instead of scrolling`, async ({ page }) => {
    // Two points on the first system, the third on one far below.
    const pts = [[0, 0.125, 0.1], [1000, 0.5, 0.1], [2500, 0.13, 0.8]];
    await start(page); await page.evaluate(h => { PP.ls.set('newSystem', 'fade'); PP.ls.set('fadeInDir', h === 'fade' ? 'none' : 'left'); }, how);
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: undefined });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: pts.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
    // Zoomed in, drawn, and resting at the first point before it plays. Otherwise Play first brings the
    // view back there from the zoom, which can be a fade too, and on a slow machine that one lasts into the second point.
    const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0);
    await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const w0 = await wide();
    await inApp(page, '(setZoom(2), 0)'); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(w0 * 1.3);
    await inApp(page, '(lastUserScroll = 0, highlight(true), 0)');
    const rests = () => inApp(page, `(v => !!v?.pk && !v.anim)(rests.get(main))`);
    await expect.poll(rests).toBe(true);
    await inApp(page, `(window.seen = [], (function f() { const g = scoreEl.querySelector('.page'); seen.push([curIdx, Math.round(main.scrollTop), +(g.style.opacity || 1), g.style.getPropertyValue('--turn')]); requestAnimationFrame(f); })(), 0)`);
    await page.locator('#playBtn').click(); await expect.poll(() => now(page), { timeout: 20000 }).toBeGreaterThan(4000); await expect.poll(rests).toBe(true);
    const seen = (await page.evaluate(() => window.seen)).filter(x => x[0] >= 1), tops = [...new Set(seen.map(x => x[1]))];
    expect(tops).toHaveLength(2);   // one jump, nothing in between
    expect(seen.some(x => x[2] < 1)).toBe(true); expect(seen.filter(x => x[0] === 1).every(x => x[2] === 1)).toBe(true);
    expect(seen.some(x => parseFloat(x[3]))).toBe(how === 'slide');
    expect(await inApp(page, `(g => [g.style.opacity, g.style.getPropertyValue('--turn')])(scoreEl.querySelector('.page'))`)).toEqual(['', '']);   // nothing of the fade is left
    // By hand it scrolls as always, also while fading.
    await inApp(page, `(turnTo(main, 0, 0), main.dispatchEvent(new Event('touchmove')), 0)`);
    expect(await inApp(page, `[scoreEl.querySelector('.page').style.opacity, main.scrollTop]`)).toEqual(['', tops[1]]);
  });
  test('a score that fits on the screen as a whole stays still', async ({ page }) => {
    const pts = [[0, 0.13, 0.1], [2000, 0.13, 0.9]];
    await start(page); await page.evaluate(() => { PP.ls.set('follow', 'center'); PP.ls.set('pageStop', false); });
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: undefined });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: pts.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
    await expect.poll(() => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done), { timeout: 15000 }).toBe('1');
    // Where follow-along would put the view for each point.
    const tops = () => inApp(page, `[0, 1].map(i => Math.round(followSpot(main, scoreEl.querySelector('.page'), true, piece.anchors[i].pt, restOf(main), null, null).top))`);
    await inApp(page, `(setZoom(main.clientHeight * 0.9 / scoreEl.querySelector('.page').offsetHeight), toTop(main), 0)`);
    const home = await inApp(page, 'Math.round(main.scrollTop)'); for (const t of await tops()) expect(Math.abs(t - home)).toBeLessThan(2);
    // Moved by hand: it stays there while what is sung shows, else it comes back as a whole.
    await inApp(page, `(main.scrollTop += 200, 0)`); const back = await tops(); expect(Math.abs(back[0] - home)).toBeLessThan(10); expect(back[1]).toBe(home + 200);
    // Larger than the screen: it follows again.
    await inApp(page, `(setZoom(2), toTop(main), 0)`); expect((await tops())[1]).toBeGreaterThan(home + 100);
  });
  test('the fade can start before the new system, and blend the two', async ({ page }) => {
    const pts = [[0, 0.13, 0.1], [3000, 0.13, 0.8]];
    await start(page); await page.evaluate(() => { const s = { newSystem: 'fade', fadeOutAt: -1200, fadeInAt: -1000, fadeOutMs: 800, fadeInMs: 400 }; for (const k in s) PP.ls.set(k, s[k]); });
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: undefined });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: pts.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
    const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0);
    await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const w0 = await wide();
    await inApp(page, '(setZoom(2), 0)'); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(w0 * 1.3);
    await inApp(page, '(lastUserScroll = 0, highlight(true), 0)');
    const rests = () => inApp(page, `(v => !!v?.pk && !v.anim)(rests.get(main))`); await expect.poll(rests).toBe(true);
    await inApp(page, `(window.seen = [], (function f() { seen.push([curIdx, Math.round(main.scrollTop), !!document.querySelector('.fadesnap canvas')]); requestAnimationFrame(f); })(), 0)`);
    await page.locator('#playBtn').click(); await expect.poll(() => now(page), { timeout: 20000 }).toBeGreaterThan(3600); await inApp(page, '(audio.pause(), 0)');
    const seen = await page.evaluate(() => window.seen), top = seen.at(-1)[1];
    expect(top).toBeGreaterThan(seen[0][1]);
    expect(seen.some(x => x[0] === 0 && x[1] === top)).toBe(true);   // there while the first point is still the current one
    expect(seen.some(x => x[2])).toBe(true); await expect(page.locator('.fadesnap')).toHaveCount(0);
    expect(new Set(seen.map(x => x[1])).size).toBe(2);   // one jump: it neither scrolls nor goes back
    // Back to before the fade: the first system again.
    await inApp(page, `(lastUserScroll = 0, seekTo(200), 0)`); await expect.poll(() => inApp(page, 'Math.round(main.scrollTop)')).toBeLessThan((seen[0][1] + top) / 2);
  });
  for (const bars of [false, true]) test(`the view is at the next ${bars ? 'bar' : 'point'} by the time it begins, and takes over again after zooming by hand`, async ({ page }) => {
    // Sideways to the second point, down and back to the third, sideways to the fourth.
    const pts = [[0, 0.12, 0.2], [2000, 0.7, 0.2], [4000, 0.12, 0.7], [6000, 0.7, 0.7], [30000, 0.8, 0.7]], sys = y => ({ staves: [{ c: 'tr', p: '', y, h: 0.06 }], bars: [0.1, 0.4, 0.68, 0.9] });
    await start(page); await page.evaluate(b => { const s = { newSystem: 'scroll', followAgain: 1000, follow: 'center', barScroll: b }; for (const k in s) PP.ls.set(k, s[k]); }, bars);
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [sys(0.17), sys(0.67)] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, bars: undefined, anchors: pts.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
    const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0);
    await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const w0 = await wide();
    await inApp(page, '(setZoom(3), 0)'); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(w0 * 1.3);
    await inApp(page, '(lastUserScroll = 0, highlight(true), 0)'); await expect.poll(() => inApp(page, `(v => !!v?.pk && !v.anim)(rests.get(main))`)).toBe(true);
    const cur = bars ? 'barNow' : 'curIdx';
    await inApp(page, `(window.seen = [], (function f() { seen.push([${cur}, Math.round(main.scrollLeft), Math.round(main.scrollTop), nowMs()]); requestAnimationFrame(f); })(), 0)`);
    await page.locator('#playBtn').click(); await expect.poll(() => now(page), { timeout: 20000 }).toBeGreaterThan(7500);
    const seen = await page.evaluate(() => window.seen), ids = [...new Set(seen.map(x => x[0]))].filter(i => i > 0); expect(ids.length).toBeGreaterThanOrEqual(3);
    for (const i of ids) {
      const own = seen.filter(x => x[0] === i), was = seen.filter(x => x[0] === i - 1), rest = own.find(x => x[3] > own[0][3] + 80) || own.at(-1);
      expect(Math.abs(own[0][1] - rest[1]) + Math.abs(own[0][2] - rest[2]), JSON.stringify([...was.slice(-12), ['starts'], ...own.slice(0, 8)])).toBeLessThan(10);   // there when it begins
      expect(Math.abs(was[0][1] - rest[1]) + Math.abs(was[0][2] - rest[2])).toBeGreaterThan(50);   // and it had a way to go
    }
    // Zoomed and scrolled away by hand: the music is back in view after the time in the settings, still at the same point; not while a finger is down.
    const at = await inApp(page, `curIdx`), touch = (ev, n) => `scoreEl.dispatchEvent(Object.assign(new Event('${ev}', { bubbles: true }), { touches: Array(${n}).fill({}) }))`;
    const big = await wide(); await inApp(page, `(${touch('touchstart', 1)}, setZoom(2.5), toTop(main), 0)`); const home = await inApp(page, 'main.scrollTop');
    if (big < 2400) await expect.poll(wide, { timeout: 15000 }).not.toBe(big);   // drawn first (2400 is the largest): that can hold a slow machine up
    await page.waitForTimeout(1500);
    expect(await inApp(page, 'main.scrollTop')).toBe(home);
    const ms = await inApp(page, `new Promise(done => { const t = performance.now(); ${touch('touchend', 0)}; (function f() { main.scrollTop > ${home} ? done(performance.now() - t) : requestAnimationFrame(f); })(); })`);
    expect(ms).toBeGreaterThan(900); expect(ms).toBeLessThan(2000);
    await expect.poll(() => inApp(page, 'main.scrollTop'), { timeout: 4000 }).toBeGreaterThan(home + 300);
    expect(await inApp(page, 'curIdx')).toBe(at);
  });
  test('a short way back to the left scrolls, a longer one fades', async ({ page }) => {
    await start(page); await openExample(page);
    await page.evaluate(() => { PP.ls.set('newSystem', 'smart'); PP.ls.set('fadeFrom', 30); });
    // back: how far the view goes back to the left, up: how far up or down, in parts of the view.
    const fades = (back, up = 0.5, width = 900) => inApp(page, `(() => {
      const box = h('div', { style: 'position:fixed;top:0;left:0;width:200px;height:200px;overflow:auto' }, h('div', { 'data-p': '0', style: 'width:${width}px;height:900px' }), h('div', { style: 'width:900px;height:1px' })); document.body.append(box);
      box.scrollLeft = 300; const v = restOf(box), r = newSystem(box, box.firstChild, [0.1, 0.8], v, { top: box.clientHeight * ${up}, left: 300 - box.clientWidth * ${back} }); box.remove(); return r; })()`);
    expect([await fades(0.25), await fades(0.35), await fades(0), await fades(0, 1.2)]).toEqual([false, true, false, true]);
    await page.evaluate(() => PP.ls.set('fadeFrom', 60)); expect([await fades(0.5), await fades(0.7)]).toEqual([false, true]);
    // Zoomed out, half of the page's width (inside the 200 of the view) is in view: a long way back scrolls too, a far one down still fades.
    expect([await fades(0.9, 0.5, 390), await fades(0.9, 0.5, 410), await fades(0.9, 1.2, 390)]).toEqual([false, true, true]);
    await page.evaluate(() => PP.ls.set('newSystem', 'fade')); expect(await fades(0)).toBe(true);
  });
  test('the debugging info says how far the way to the next system was, and why it scrolled or faded', async ({ page }) => {
    await start(page); await page.setViewportSize({ width: 390, height: 844 });
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1 });
    const box = page.locator('.pane .dbginfo .box'), drawn = () => expect.poll(() => inApp(page, `rests.get(main)?.anim ? 0 : +(scoreEl.querySelector('.page canvas')?.dataset.done || 0)`), { timeout: 15000 }).toBe(1);
    // From just before the last point of the first system on; the way the view then really went, in percent of its width.
    const go = async (zoom, word) => {
      await inApp(page, `(audio.pause(), setZoom(${zoom}), 0)`); await page.waitForTimeout(500); await drawn();
      const t = await inApp(page, `(() => { const a = piece.anchors.filter(a => a.pt), i = a.findIndex((x, i) => i && x.pt[0] < a[i - 1].pt[0] - 0.2); lastUserScroll = 0; window.far = window.near = 0; (function f() { const x = main.scrollLeft; if (x > window.far + 1) window.far = window.near = x; else window.near = Math.min(window.near, x); requestAnimationFrame(f); })(); seekPlay(a[i].t - 2500); return a[i].t; })()`);
      await expect.poll(() => now(page), { timeout: 15000 }).toBeGreaterThan(t + 900);
      await expect(box).toContainText(word); const text = await box.textContent(), [, n] = text.match(/Back to the left: ([\d.]+)%/);
      await expect.poll(async () => Math.abs(+n - await inApp(page, `(window.far - window.near) / main.clientWidth * 100`))).toBeLessThan(5);   // near: before the view goes on along the new system
      return text;
    };
    await expect(box).toHaveCount(0);
    await page.evaluate(() => { PP.ls.set('newSystem', 'smart'); PP.ls.set('fadeFrom', 20); PP.ls.set('debugInfo', true); });
    expect(await go(1.6, 'Scrolled: half of the page’s width or more is in view')).toContain('(limit 20%)');
    await go(2.5, 'Faded: the way back to the left is over the limit');
    // The memory of the drawn pages, while paused too: four bytes for each pixel. The script's only where the browser tells it.
    await inApp(page, `(audio.pause(), 0)`);
    const mb = await inApp(page, `[...scoreEl.querySelectorAll('.page canvas')].reduce((a, c) => a + c.width * c.height * 4, 0) / 1e6`);
    await expect(box).toContainText('Drawn pages: 1, ' + mb.toFixed(1) + ' MB'); await expect(box).toContainText(await page.evaluate(() => !!performance.memory) ? /Script memory: [\d.]+ MB/ : 'this browser doesn’t tell');
    await page.evaluate(() => PP.ls.set('debugInfo', false)); await expect(box).toHaveCount(0);
  });
  test('the first system of the next page is a short way: smart scrolls there', async ({ page }) => {
    // The last system of page 1, the first one of page 2, and one two pages further. The pages have margins, which the view keeps to.
    const sys = y => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.08 }] }), at = [[0, 0.88], [1, 0.1], [3, 0.1]];
    await start(page); await page.evaluate(() => PP.ls.set('newSystem', 'smart'));
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: at.map(([n, y], i) => ({ id: 'q' + i, page: n, pt: [0.13, y] })), crop: { l: 0, r: 1, t: 0.05, b: 0.93 }, systems: { 0: [sys(0.84)], 1: [sys(0.06)], 3: [sys(0.06)] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: at.map(([n, y], i) => ({ t: i * 3000, page: n, pt: [0.13, y], pid: 'q' + i })) });
    await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible();
    await expect.poll(() => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done), { timeout: 15000 }).toBe('1');
    const r = await inApp(page, `(() => {
      // The example has one page: copies of it below stand in for the others.
      dropView(main); main.scrollTop = 0;   // following may have set off for the first point already
      const clip = scoreEl.querySelector('.pclip'); for (const n of [1, 2, 3]) { const c = clip.cloneNode(true); c.querySelector('.page').dataset.p = n; scoreEl.append(c); }
      const pg = n => scoreEl.querySelector('.page[data-p="' + n + '"]'), a = piece.anchors, go = (i, v) => followSpot(main, pg(a[i].page), true, a[i].pt, v, null, null);
      setZoom(1.2 * main.clientHeight / pg(0).offsetHeight * zoom); const v = restOf(main), one = go(0, v); main.scrollTop = one.top; main.scrollLeft = one.left;
      const w = Object.assign(restOf(main), { top: main.scrollTop, left: main.scrollLeft, pk: spotKey('0', a[0].pt) }), two = go(1, w), far = go(2, w);
      return { way: (two.top - main.scrollTop) / main.clientHeight, next: newSystem(main, pg(1), a[1].pt, w, two), far: newSystem(main, pg(3), a[2].pt, w, far) }; })()`);
    expect(r.way).toBeGreaterThan(1);   // the views of the two pages are a whole screen apart, the systems are not
    expect([r.next, r.far]).toEqual([false, true]);
  });
  test('the whole system is in view when it fits, otherwise the singer’s part where they like it', async ({ page }) => {
    // Two systems of four staves; the singer is the bass, on the lowest staff.
    const sys = y => ({ staves: ['S', 'A', 'T', 'B'].map((p, i) => ({ c: i > 1 ? 'ba' : 'tr', p, y: y + i * 0.1, h: 0.09 })) });
    await start(page); await page.evaluate(() => PP.ls.set('myPart', 'B'));
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: [{ id: 'q0', page: 0, pt: [0.15, 0.12] }, { id: 'q1', page: 0, pt: [0.15, 0.62] }], systems: { 0: [sys(0.05), sys(0.55)] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [{ t: 0, page: 0, pt: [0.15, 0.12], pid: 'q0' }, { t: 3000, page: 0, pt: [0.15, 0.62], pid: 'q1' }] });
    await expect.poll(() => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done), { timeout: 15000 }).toBe('1');
    // Page 1 made k times as high as the view, then: where the second system (0 = top of the view, 1 = bottom) and the bass go.
    const at = k => inApp(page, `(setZoom(Math.min(4, zoom * ${k} * main.clientHeight / scoreEl.querySelector('.page').offsetHeight)), main.scrollTop = 0, (() => {
      const pg = scoreEl.querySelector('.page'), y0 = pg.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop, a = piece.anchors[1];
      const top = followSpot(main, pg, true, a.pt, restOf(main), null, curStaff(a, piece.score)).top, y = f => (y0 + f * pg.offsetHeight - top) / main.clientHeight;
      return { sys: [y(0.55), y(0.94)], bass: [y(0.85), y(0.94)], H: pg.offsetHeight / main.clientHeight }; })())`);
    const fits = await at(2);
    expect(fits.sys[0]).toBeGreaterThanOrEqual(0); expect(fits.sys[1]).toBeLessThanOrEqual(1);
    // Too large for the view: the bass is in view, and the rest of the view shows its system.
    const big = await at(5.5); expect(big.H * 0.39).toBeGreaterThan(1);
    expect(big.bass[0]).toBeGreaterThan(0); expect(big.bass[1]).toBeLessThanOrEqual(1); expect(big.sys[1]).toBeGreaterThan(0.97);
    // The place where the bass was left after zooming counts at the next system.
    await inApp(page, `(setStand(main, null), curIdx = 0, setZoom(0.7), toTop(main), 0)`);
    await expect.poll(() => inApp(page, `standAt(main) != null`)).toBe(true);
    const [want, got] = await inApp(page, `(() => { const g = scoreEl.querySelector('.page').getBoundingClientRect(), m = main.getBoundingClientRect(); return [(g.top + 0.395 * g.height - m.top) / main.clientHeight, standAt(main)]; })()`);
    expect(got).toBeCloseTo(want, 1);
  });
  test('“Tap moves only” does not start the audio', async ({ page }) => {
    await start(page); await openExample(page);
    await page.evaluate(() => PP.ls.set('tapMove', true)); await inApp(page, 'seekPlay(9000)');
    await expect.poll(() => now(page)).toBeCloseTo(9000, -2);
    expect(await inApp(page, 'audio.paused')).toBe(true);
    await page.evaluate(() => PP.ls.set('tapMove', false)); await inApp(page, 'seekPlay(12000)');
    await expect.poll(() => inApp(page, 'audio.paused')).toBe(false);
  });
});

test.describe('in rehearsal, without sound', () => {
  test('view only steps through the music and loads no audio', { tag: '@key' }, async ({ page }) => {
    await start(page); await openExample(page);
    await inApp(page, 'setViewOnly(true)');
    await expect(page.locator('#viewRow')).toBeVisible(); await expect(page.locator('#playBtn')).toBeHidden();
    expect(await inApp(page, 'viewSrc')).toBe(true);
    const seen = [await now(page)];
    for (let i = 0; i < 4; i++) { await step(page, 1); seen.push(await now(page)); }
    expect(seen).toEqual([...new Set(seen)].sort((a, b) => a - b));
    await step(page, -1); expect(await now(page)).toBeLessThan(seen[4]);
    await inApp(page, 'setViewOnly(false)'); await expect(page.locator('#playBtn')).toBeVisible();
  });
  test('choosing the track in view only lights up its part', async ({ page }) => {
    await start(page); await page.evaluate(() => PP.ls.set('myPart', 'S'));
    const p = await stored(page, EXAMPLE), [a, b] = p.tracks;
    await openSong(page, song({ tracks: [{ ...a, label: 'Soprano', parts: ['S'] }, { ...b, label: 'Tenor', parts: ['T'] }] }));
    await inApp(page, 'setViewOnly(true)');
    const btn = page.locator('#viewRow #trackBtn'), part = () => inApp(page, 'practicePart()');
    await expect(btn).toBeVisible(); expect(await part()).toBe('S');
    await step(page, 1); await step(page, 1); const at = await now(page);
    await btn.click(); await page.getByRole('button', { name: 'Tenor' }).click();
    await expect.poll(part).toBe('T');
    expect(await inApp(page, 'viewSrc && audio.paused')).toBe(true); await expect.poll(() => now(page)).toBeCloseTo(at, -2);
    const other = await inApp(page, `[...document.querySelectorAll('[data-parts]:not(.dot)')].filter(e => e.dataset.parts).map(e => [e.dataset.parts.includes('T'), e.classList.contains('other')])`);
    expect(other.length).toBeGreaterThan(0); for (const [mine, dim] of other) expect(dim).toBe(!mine);
    // Back with the audio, the button is in the player again and the choice stays.
    await inApp(page, 'setViewOnly(false)'); await expect(page.locator('.prog #trackBtn')).toBeVisible(); expect(await part()).toBe('T');
  });
  test('view only works when the audio is not on the device', async ({ page }) => {
    await start(page);
    await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); for (const t of p.tracks) await PP.idb.del('media', t.id); PP.ls.set('viewOnly', true); }, EXAMPLE);
    await openExample(page);
    await expect(page.locator('.page canvas').first()).toBeVisible();
    const a = await now(page); await step(page, 1); expect(await now(page)).toBeGreaterThan(a);
  });
});

test.describe('preparing a song', () => {
  test('recording times with Next, and Undo', { tag: '@key' }, async ({ page }) => {
    await start(page);
    const ex = await stored(page, EXAMPLE);
    await openSong(page, song({ tracks: [ex.tracks[0]], anchors: [] }));
    await page.locator('#editBtn').click(); await inApp(page, `setRec(true)`);
    const own = () => inApp(page, `piece.anchors.filter(a => !a.via).length`), n0 = await own();
    await inApp(page, 'seekTo(3000)'); await page.locator('#nextBtn').click(); await inApp(page, 'seekTo(6000)'); await page.locator('#nextBtn').click();
    const n = await own(); expect(n).toBeGreaterThan(n0);
    await inApp(page, 'undo()'); expect(await own()).toBe(n - 1);
  });
  test('removing a point and undoing it', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    const n = await inApp(page, 'points().length');
    await inApp(page, `(setPtEdit(true), selPoint = 2)`);
    await page.locator('#ctxPointBtn').isVisible();
    await inApp(page, `$('#ptDelBtn').onclick()`); expect(await inApp(page, 'points().length')).toBe(n - 1);
    await inApp(page, `$('#ptUndoBtn').onclick()`); expect(await inApp(page, 'points().length')).toBe(n);
  });
  test('staves and bars are found on the example score', { tag: '@key' }, async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    await inApp(page, `detectStaves([0])`);
    const sys = await inApp(page, `pageSystems(piece.score, 0).map(s => [s.staves.length, (s.bars?.length || 1) - 1])`);
    expect(JSON.stringify(sys) + '\n').toMatchSnapshot('example-systems.json');
  });
  test('meter and tempo of a bar, and estimated bar times', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    const times = await inApp(page, `JSON.stringify(piece.anchors)`);
    await inApp(page, `detectStaves([0])`); await inApp(page, `setTab('bar')`);
    expect(await page.locator('.btime.est, .btime.known').count()).toBe(0);   // the points' own times show
    await inApp(page, `pickBar(0, 0, 1)`);
    await page.locator('.barctx .btn', { hasText: 'Meter' }).click();
    await page.locator('#sheetPanel [role=radio]', { hasText: '2/4' }).click();
    await page.locator('#barTempo').fill('104'); await page.locator('#barTempo').blur();
    const mt = () => inApp(page, `piece.score.systems[0][0].mt`);
    expect(await mt()).toEqual([{ i: 1, m: '2/4', q: 104, u: 1 }]);
    await inApp(page, `closeSheet()`);
    // They stay when the bars are found again.
    await inApp(page, `detectBars([0])`); expect(await mt()).toEqual([{ i: 1, m: '2/4', q: 104, u: 1 }]);
    await page.locator('#stShowBtn').click(); await page.getByRole('menuitemcheckbox', { name: 'Estimated bar times' }).click(); await inApp(page, 'closeToolMenu()');
    // Above the system, left of its barline (clear of printed bar numbers); the first bar has its number too; tenths of a second.
    const lab = await inApp(page, `(() => { const y = e => e.getBoundingClientRect(), sy = piece.score.systems[0][0], pg = y(scoreEl.querySelector('.page')); return [...scoreEl.querySelectorAll('.btime.est, .btime.known')].slice(0, 3).map((e, i) => [e.textContent, y(e).bottom < pg.top + staffLines(sy.staves[0], 0.3)[0] * pg.height, i > 0 || (y(e).right < pg.left + sy.bars[0] * pg.width && y(scoreEl.querySelector('.sybars')).right < y(e).left)]); })()`);
    for (const l of lab) { expect(l[0]).toMatch(/^~?\d+:\d\d\.\d( \+\d)?$/); expect(l.slice(1)).toEqual([true, true]); }
    expect(await page.locator('.btime.est').count()).toBeGreaterThan(10); expect(await page.locator('.btime.set').count()).toBeGreaterThan(5);
    // Without room beside the system, the labels stop at the margin.
    const room = await inApp(page, `(() => { const sc = piece.score, was = sc.crop, l = sc.systems[0][0].bars[0] - 0.01; sc.crop = { l, r: 1 }; renderStaves(); const pg = scoreEl.querySelector('.page').getBoundingClientRect(), x = scoreEl.querySelector('.sybars').getBoundingClientRect().left - pg.left - l * pg.width; sc.crop = was; renderStaves(); return x; })()`);
    expect(room).toBeCloseTo(2, 0);
    expect(await inApp(page, `JSON.stringify(piece.anchors)`)).toBe(times);
    await page.locator('#doneBtn, #editBtn').first().click(); await expect(page.locator('.btime')).toHaveCount(0);
  });
  test('practice by estimated bars: the bar lights up, the score follows it, a tap plays from it', async ({ page }) => {
    // Two systems of four bars, sung twice: points at the start of each system only, 8 s apart, used again for verse 2.
    const sys = y => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9] }), pts = [[0.1, 0.15], [0.1, 0.75]];
    await start(page);
    const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
    Object.assign(sc, { points: pts.map((pt, i) => ({ id: 'q' + i, page: 0, pt })), systems: { 0: [sys(0.1), sys(0.7)] } });
    await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [0, 8000, 16000, 24000].map((t, i) => ({ t, page: 0, pt: pts[i % 2], pid: 'q' + i % 2 })) });
    await expect(page.locator('.page[data-p="0"] canvas')).toBeVisible();
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), highlight(true))`); return page.locator('.barhl').evaluateAll(l => l.map(e => [Math.round(parseFloat(e.style.left)), parseFloat(e.style.top) > 50 ? 2 : 1])); };
    await inApp(page, `(ls.set('barLit', false), ls.set('barScroll', false), 0)`); expect(await lit(3000)).toEqual([]);
    expect(await inApp(page, 'barLeads(main)')).toBeNull();
    await inApp(page, '(settingsSheet(), 0)'); await page.locator('#opt-barLit').evaluate(b => b.click()); await inApp(page, 'closeSheet()');
    expect(await lit(1000)).toEqual([[10, 1]]); expect(await lit(3000)).toEqual([[30, 1]]); expect(await lit(13000)).toEqual([[50, 2]]);
    expect(await lit(19000)).toEqual([[30, 1]]);   // verse 2
    // A tap plays from the start of the bar, in the verse that is playing.
    const tap = async (x, y) => { await page.evaluate(([x, y]) => { const pg = document.querySelector('.page[data-p="0"]'), r = pg.getBoundingClientRect(); pg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); }, [x, y]); await expect.poll(() => inApp(page, 'audio.paused')).toBe(false);
      const t = await now(page); await expect.poll(() => now(page)).toBeGreaterThan(t + 50); await inApp(page, 'audio.pause()'); await expect.poll(() => inApp(page, 'audio.paused')).toBe(true); return t; };   // paused once it runs: Safari's engine on Linux drops a jump it is still making
    const near = (t, want) => { expect(t).toBeGreaterThanOrEqual(want); expect(t).toBeLessThan(want + 1500); };
    near(await tap(0.6, 0.15), 20000);
    await inApp(page, `new Promise(r => { audio.addEventListener('seeked', () => r(), { once: true }); seekTo(1000); })`);   // there before the next jump
    near(await tap(0.6, 0.15), 4000);
    // Following the bars: the view goes to the bar, not to the point at the start of the system.
    await inApp(page, `(ls.set('barLit', false), ls.set('barScroll', true), setZoom(3), 0)`);
    const at = x => inApp(page, `(() => { const m = main.getBoundingClientRect(), g = scoreEl.querySelector('.page').getBoundingClientRect(); return (g.left + ${x} * g.width - m.left) / main.clientWidth; })()`);
    const go = async ms => { await inApp(page, `(lastUserScroll = 0, seekTo(${ms}), highlight(true))`); await expect.poll(() => inApp(page, `(v => !!v?.pk && !v.anim)(rests.get(main))`)).toBe(true); };
    await go(7000); expect(await lit(7000)).toEqual([]);
    await expect.poll(() => at(0.7)).toBeGreaterThan(0); expect(await at(0.7)).toBeLessThan(0.8);
    await inApp(page, `(ls.set('barScroll', false), 0)`); await go(7000);
    await expect.poll(() => at(0.1)).toBeGreaterThan(-0.01);
  });
  test('after the last timed point, the words, the staff and the marker go on with the estimated bars', async ({ page }) => {
    // Three systems of four bars; only the first two have a timed point, 8 s apart. Verse words under every system.
    const sys = (y, mid = 0.5) => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, mid, 0.7, 0.9], ly: [{ y: y + 0.11, h: 0.012, x0: 0.1, x1: 0.9, ps: 'SATB' }] });
    const setUp = async (split) => {
      await start(page); await page.evaluate(() => PP.ls.set('myPart', 'S'));
      const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics'), text = [p.score, p.alt?.score].find(s => s?.kind === 'lyrics');
      Object.assign(sc, { points: [0.15, 0.45].map((y, i) => ({ id: 'q' + i, page: 0, pt: [0.1, y] })), systems: { 0: [sys(0.1), sys(0.4), sys(0.7, 0.55)] } });
      const anchors = [0, 8000].map((t, i) => ({ t, page: 0, pt: sc.points[i].pt, pid: 'q' + i }));
      await openSong(page, { ...p, layoutChosen: true, vstate: undefined, zoom: 1, ...(split ? { score: text, anchors: [], alt: { score: sc, anchors }, split: true } : { score: sc, anchors, alt: undefined, split: false }) });
      await expect(page.locator('.page[data-p="0"] canvas').first()).toBeVisible();
    };
    const tops = () => page.evaluate(() => ['.staffhl', '.lyhl', '.marker'].map(c => [...document.querySelectorAll('.page ' + c)].map(e => Math.floor(parseFloat(e.style.top) / 30))));
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), highlight(true), compTick(${ms}, true))`); return tops(); };
    const on = i => [[i], [i], [i]];
    await setUp(false); await inApp(page, `(ls.set('barLit', false), ls.set('barScroll', false), 0)`);
    expect(await lit(17000)).toEqual(on(1));   // the bars lead nothing while both settings are off
    for (const k of ['barLit', 'barScroll']) {
      await inApp(page, `(ls.set('barLit', false), ls.set('barScroll', false), ls.set('${k}', true))`);
      expect(await lit(3000)).toEqual(on(0)); expect(await lit(9000)).toEqual(on(1)); expect(await lit(17000)).toEqual(on(2));
      expect(await lit(3000)).toEqual(on(0));
    }
    // While it plays, without a jump.
    await slowly(page, 15900, async () => expect(await tops()).toEqual(on(2)));
    // Beside the text.
    await setUp(true); await inApp(page, `ls.set('barLit', true)`);
    expect(await lit(9000)).toEqual(on(1)); expect(await lit(17000)).toEqual(on(2));
  });
  test('a track without timings says so when it starts to play, once', async ({ page }) => {
    await start(page); await openExample(page);
    const toast = page.locator('#toast'), said = /This track has no timings/, play = async () => { await inApp(page, `($('#toast').textContent = '', audio.play(), 0)`); await expect.poll(() => inApp(page, 'audio.paused')).toBe(false); await page.waitForTimeout(150); await inApp(page, '(audio.pause(), 0)'); };
    await play(); await expect(toast).not.toHaveText(said);   // the example has timings
    // The same track with a timing of its own that is empty, but for the automatic start of the first line.
    await inApp(page, `(() => { const t = piece.tracks.find(t => t.id === activeTrack); t.times = { lyrics: [{ t: 0, line: 0, ch: 0, auto: true }], sheet: [] }; useTiming(t.id); tick(); })()`);
    await play(); await expect(toast).toHaveText(said); await play(); await expect(toast).not.toHaveText(said);
  });
  test('text lines without a time light up at the estimated time of their bar', async ({ page }) => {
    // Two systems of four bars of 2 s; points in bars 1, 2, 5 and 7, only the first two with a time. Lines: on points 1, 2 and 3 in
    // order, on no point and no bar, on bar 6 by its number, and on point 4 picked by hand.
    const sys = (y, mid = 0.5) => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, mid, 0.7, 0.9] });
    const text = ['one', 'two', 'three', 'nowhere', '[#6] six', 'seven'].join('\n'), links = [{ line: 3, ch: 0, point: 0 }, { line: 4, ch: 0, point: 0 }, { line: 5, ch: 0, point: 4 }];
    const setUp = async textFirst => {
      await start(page); await page.evaluate(() => { PP.ls.set('myPart', 'S'); PP.ls.set('barLit', false); PP.ls.set('barScroll', false); });
      const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
      Object.assign(sc, { points: [[0.16, 0.15], [0.32, 0.15], [0.16, 0.45], [0.57, 0.45]].map((pt, i) => ({ id: 'q' + i, page: 0, pt })), systems: { 0: [sys(0.1), sys(0.4, 0.55)] } });
      const anchors = [0, 2000].map((t, i) => ({ t, page: 0, pt: sc.points[i].pt, pid: 'q' + i })), ly = { score: { kind: 'lyrics', text, links }, anchors: [] }, pdf = { score: sc, anchors };
      const [a, b] = textFirst ? [ly, pdf] : [pdf, ly];
      await openSong(page, { ...p, ...a, alt: b, split: true, linked: true, layoutChosen: true, vstate: undefined, zoom: 1, loose: [], verse: 0 });
      await expect(page.locator('.page[data-p="0"] canvas').first()).toBeVisible();
    };
    const now = () => page.evaluate(() => [...document.querySelectorAll('.seg.cur')].map(e => e.textContent.trim()).join('/'));
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), 0)`); return now(); };
    for (const textFirst of [true, false]) {
      await setUp(textFirst);
      expect(await lit(9000)).toBe('two');   // both settings off: only lines with a time
      const saved = await inApp(page, 'JSON.stringify([piece.anchors, piece.alt.anchors])');
      await inApp(page, `(ls.set('barLit', true), refollow(nowMs()))`);
      for (const [ms, words] of [[1000, 'one'], [3000, 'two'], [7500, 'two'], [8800, 'three'], [10800, 'six'], [12900, 'seven'], [3000, 'two']]) expect(await lit(ms)).toContain(words);
      // While it plays; nothing is stored.
      await slowly(page, 9900, async () => expect(await now()).toContain('six'));
      expect(await inApp(page, 'JSON.stringify([piece.anchors, piece.alt.anchors])')).toBe(saved);
      // A line that has a time of its own later on limits the ones above it.
      const t = await inApp(page, `lineEstimates(barsPlayed(), [{ t: 0, line: 0, ch: 0 }, { t: 9000, line: 4, ch: 0 }], altModel() || model, viewsOf(piece).lv, viewsOf(piece).sv, verses()).map(a => a.line)`);
      expect(t).toEqual([1, 2, 5]);
    }
    // The text alone.
    await setUp(true); await inApp(page, `(ls.set('barLit', true), piece.split = false, renderScore(), renderComp(), 0)`);
    await expect(page.locator('.page:visible')).toHaveCount(0); expect(await lit(10800)).toContain('six');
  });
  test('a tap on a bar’s estimated time goes there without scrolling the score; the next point is followed again', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    // Two far apart points, with bars between them, on a page much taller than the view.
    await inApp(page, `(() => { const pdf = [piece.score, piece.alt?.score].find(isSheet), sy = (y, n) => ({ staves: [{ y, h: .05, p: 'SATB' }], bars: [.1, .3, .5, .7, .9].slice(0, n) });
      piece.score = { ...pdf, points: [[.12, .12], [.12, .92]].map((pt, i) => ({ id: 'q' + i, page: 0, pt })), systems: { 0: [.1, .3, .5, .7, .9].map((y, i) => sy(y, 5 - i % 2)) } };
      piece.anchors = [[0, .12], [16000, .92]].map(([t, y], i) => ({ t, page: 0, pt: [.12, y], pid: 'q' + i })); piece.alt = null; piece.split = false; vCache = null; for (const t of ['page', 'point', 'bar', 'systems']) ls.set('show.' + t + '.times', true); })()`);
    await inApp(page, `renderScore()`); await inApp(page, `setTab('bar')`);
    const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const before = await wide();
    const zoomed = await inApp(page, `(() => { const z = zoom; setZoom(Math.max(1, z * main.clientHeight * 2 / scoreEl.querySelector('.page').offsetHeight)); return zoom > z; })()`);   // a phone shows the whole page otherwise
    if (zoomed) await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(before);
    // Starting to play brings the first point into view: only once that is over, the score stays where the test puts it.
    await inApp(page, `audio.play()`); await inApp(page, `new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(1))))`);
    await expect.poll(() => inApp(page, `(v => !v?.anim)(rests.get(main))`)).toBe(true);
    await page.locator('.btime.est').nth(8).evaluate(e => e.scrollIntoView({ block: 'center' }));
    const top = () => inApp(page, 'main.scrollTop'), was = await top(); expect(was).toBeGreaterThan(100);
    await page.locator('.btime.est').nth(8).click();
    expect(await inApp(page, 'nowMs()')).toBeGreaterThan(5000);
    await page.waitForTimeout(700); expect(Math.abs(await top() - was)).toBeLessThan(2);
    await inApp(page, `highlight(true)`); await page.waitForTimeout(500); expect(Math.abs(await top() - was)).toBeLessThan(2);   // a redraw doesn't either
    expect(await inApp(page, 'audio.paused')).toBe(false);
    await inApp(page, `audio.currentTime = 15.8`); await expect.poll(top).toBeGreaterThan(was + 20);
    // Going to a point the usual way still brings the score there.
    await inApp(page, `seekTo(5)`); await expect.poll(top).toBeLessThan(was - 20);
  });
  test('a key and a section on a bar; practice gets buttons for the sections', async ({ page }) => {
    await start(page); await openExample(page);
    // The score alone, without the sections of the text.
    await inApp(page, `(piece.score.kind === 'lyrics' && (([piece.score, piece.anchors, piece.alt] = [piece.alt.score, piece.alt.anchors, null])), piece.alt = null, piece.split = false, savePiece(true))`);
    await page.evaluate(id => PP.openPiece(id), await inApp(page, 'piece.id'));
    await page.locator('#editBtn').click();
    await inApp(page, `detectStaves([0])`); await inApp(page, `setTab('bar')`);
    const mt = (i = 0) => inApp(page, `piece.score.systems[0][${i}].mt`), btn = t => page.locator('.barctx').getByRole('button', { name: t });
    // The bar of the first and of a later timed point, and a bar without one.
    const spots = await inApp(page, `(() => { const sc = piece.score, bar = a => { const sy = systemAt(sc, a.page, a.pt[1], a.pt[0]), b = sy.bars; let i = 0; while (i + 2 < b.length && a.pt[0] >= b[i + 1] - 0.15 * (b[i + 2] - b[i + 1])) i++; return { si: sameSystems(sc, 0)[pageSystems(sc, 0).indexOf(sy)], i, t: a.t, n: b.length - 1 }; };
      const all = piece.anchors.filter(a => a.page === 0 && a.pt).map(bar), first = all[0], later = all.find(x => x.si !== first.si), has = new Set(all.map(x => x.si + ':' + x.i));
      let free = null; for (let i = first.i + 1; i < first.n && !free; i++) if (!has.has(first.si + ':' + i)) free = { si: first.si, i };
      return { first, later, free }; })()`);
    const { first, later, free } = spots; expect(first && later && free).toBeTruthy();
    const mark = async (x, name) => { await inApp(page, `pickBar(0, ${x.si}, ${x.i})`); await btn('Section').click(); await page.locator('#sheetPanel').getByRole('radio', { name, exact: true }).click(); await expect(page.locator('#sheetPanel')).toBeHidden(); };
    await mark(first, 'A'); await mark(later, 'B');
    await inApp(page, `pickBar(0, ${free.si}, ${free.i})`); await btn('Section').click(); await page.locator('#barSec').fill('[Solo]'); await page.locator('#barSec').press('Enter');
    await btn('Key').click(); await page.locator('#sheetPanel').getByRole('radio', { name: '1♭', exact: true }).click(); await page.locator('#sheetPanel').getByRole('radio', { name: 'D minor' }).click(); await inApp(page, 'closeSheet()');
    expect((await mt(free.si)).find(o => o.i === free.i)).toEqual({ i: free.i, s: 'Solo', k: 'D minor' });
    await expect(page.locator('.sybars', { hasText: 'Solo · ♪Dm' })).toBeVisible();
    // The key holds for later bars; both marks stay when the bars are found again; Undo takes the last one back.
    await inApp(page, `pickBar(0, ${later.si}, ${later.i})`); await expect(btn('Key: D minor')).toBeVisible();
    const all = await inApp(page, `JSON.stringify(piece.score.systems[0].map(s => s.mt || 0))`);
    await inApp(page, `detectBars([0])`); expect(await inApp(page, `JSON.stringify(piece.score.systems[0].map(s => s.mt || 0))`)).toBe(all);
    expect(await inApp(page, `JSON.stringify(PPF.mapJSON(piece).score.systems[0].map(s => s.mt || 0))`)).toBe(all);
    await page.locator('#doneBtn, #editBtn').first().click();
    await expect(page.locator('#navTabs .navtab', { hasText: 'Solo' })).toBeVisible();
    const secs = await inApp(page, `navSecs.map(x => [x.name, x.t ?? null, x.near ?? null])`), at = n => secs.find(s => s[0] === n);
    expect(at('A')[1]).toBe(first.t); expect(at('B')[1]).toBe(later.t); expect(at('Solo')[1]).toBeGreaterThan(first.t); expect(at('Solo')[1]).toBeLessThan(later.t); expect(at('Solo')[2]).toBeNull();
    // The estimate is for the button only: nothing is stored.
    expect(await inApp(page, `JSON.stringify(PPF.mapJSON(piece)).includes('"est"')`)).toBe(false);
    await page.locator('#navTabs .navtab', { hasText: 'B' }).first().click();
    await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThanOrEqual(later.t);
  });
  test('a pickup with its own length, a key without major or minor', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `(isLyrics() && switchView(), 1)`); await expect.poll(() => inApp(page, 'isPages()')).toBe(true);
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SATB', y: .2, h: .06 }], bars: [.1, .2, .5, .7, .9] }] }, setTab('bar'), pickBar(0, 0, 0), 1)`);
    const mt = () => inApp(page, `piece.score.systems[0][0].mt`), btn = name => page.locator('.barctx').getByRole('button', { name }), pick = name => page.locator('#sheetPanel').getByRole('radio', { name, exact: true }).click();
    await btn('Meter').click(); await pick('2/2'); await pick('1');
    expect(await mt()).toEqual([{ i: 0, m: '2/2', len: 2 }]);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-len.png' });
    await page.locator('#barLen').fill('1,5'); await page.locator('#barLen').press('Enter'); expect((await mt())[0].len).toBe(3);
    await pick('Whole bar'); expect(await mt()).toEqual([{ i: 0, m: '2/2' }]);
    await pick('1'); await inApp(page, 'closeSheet()'); await expect(btn('Meter: 2/2 · 1 of 2 beats')).toBeVisible();
    // The signs alone are a key; major or minor can follow, and go again.
    await btn('Key').click(); await pick('2♯'); expect((await mt())[0].k).toBe('2#');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-key.png' });
    await pick('B minor'); expect((await mt())[0].k).toBe('B minor'); await pick('3♭'); expect((await mt())[0].k).toBe('C minor');
    await pick('Not sure'); expect((await mt())[0].k).toBe('3b'); await pick('No sharps or flats'); expect((await mt())[0].k).toBe('0'); await pick('2♭');
    // Flats stand right under the sharps.
    const x = await page.locator('.segctl.keys button').evaluateAll(l => l.map(b => Math.round(b.getBoundingClientRect().left))); expect(x.slice(1, 8)).toEqual(x.slice(8));
    await inApp(page, 'closeSheet()'); await expect(btn('Key: 2♭')).toBeVisible();
    // Only the picked bar is short, the next ones keep the meter; a split takes the length off.
    expect(await inApp(page, `barLine(piece.score).map(b => b.len)`)).toEqual([2, 4, 4, 4]);
    expect(await inApp(page, `(editBars(0, 0, { split: 0, x: .15 }), piece.score.systems[0][0].mt)`)).toEqual([{ i: 0, m: '2/2', k: '2b' }]);
  });
  test('a section on a bar joins those of the text', async ({ page }) => {
    await start(page);
    const sys = [{ staves: [{ y: .1, h: .1, p: 'SATB' }], bars: [.1, .3, .5, .7, .9], mt: [{ i: 0, s: 'Verse 1' }, { i: 1, s: '#A' }, { i: 2, s: '#B' }] }];
    await openExample(page);
    const got = await inApp(page, `(() => { const pdf = [piece.score, piece.alt?.score].find(isSheet);
      piece.score = { ...pdf, points: [.12, .55, .75].map((x, i) => ({ id: 'q' + i, page: 0, pt: [x, .15] })), systems: { 0: ${JSON.stringify(sys)} } };
      piece.anchors = [0, 10000, 15000].map((t, i) => ({ t, page: 0, pt: [[.12, .55, .75][i], .15], pid: 'q' + i }));
      piece.alt = { score: { kind: 'lyrics', text: '[Verse 1]\\none\\n\\n[Chorus]\\ntwo', breaks: [] }, anchors: [{ t: 0, line: 1, ch: 0 }, { t: 10000, line: 4, ch: 0 }] };
      piece.split = false; vCache = null; altMd = null; const list = () => { navBuild(); return navSecs.map(x => [x.name, x.short, x.t ?? null, x.near ?? null]); }, all = list();
      piece.anchors = piece.anchors.slice(0, 1); return [all, list().find(x => x[0] === 'A')]; })()`);
    const [all, alone] = got, a = all[1][2];
    expect(all).toEqual([['Verse 1', 'V1', 0, null], ['A', 'A', a, null], ['Chorus · B', 'C·B', 10000, null]]);
    // Bar 2 has no point: its estimated time, between the points around it. One point and no tempo: no estimate.
    expect(a).toBeGreaterThan(3000); expect(a).toBeLessThan(7000); expect(alone).toEqual(['A', 'A', null, 0]);
  });
  test('sections of the text without a time start at the estimated time of their bar', async ({ page }) => {
    await start(page); await openExample(page);
    const sys = mt => [{ staves: [{ y: .1, h: .1, p: 'SATB' }], bars: [.1, .3, .5, .7, .9], mt }];
    const run = (text, mt, sheet) => inApp(page, `(() => { const pdf = [piece.score, piece.alt?.score].find(isSheet);
      const a = { score: { ...pdf, points: [.12, .75].map((x, i) => ({ id: 'q' + i, page: 0, pt: [x, .15] })), systems: { 0: ${JSON.stringify(sys(mt))} } }, anchors: [0, 15000].map((t, i) => ({ t, page: 0, pt: [[.12, .75][i], .15], pid: 'q' + i })) };
      const b = { score: { kind: 'lyrics', text: ${JSON.stringify(text)}, breaks: [] }, anchors: [{ t: 0, line: 1, ch: 0 }] }, [m, o] = ${sheet} ? [a, b] : [b, a];
      Object.assign(piece, m, { alt: o, split: false, linked: false }); vCache = null; altMd = null; return 1; })()`)
      .then(() => inApp(page, `renderScore()`)).then(() => inApp(page, `(navRender(), navSecs.map(x => [x.name, x.t ?? null]))`));
    const near = (got, name, t) => { const x = got.find(s => s[0] === name); expect(x[1], name).toBeGreaterThan(t - 1500); expect(x[1], name).toBeLessThan(t + 1500); };
    // By the number of the bar, with the text or only the score on screen; tapping the button plays from there.
    for (const sheet of [false, true]) {
      const got = await run('[Verse 1]\n[#1] one\n\n[Chorus]\n[#3] two', undefined, sheet);
      expect(got.map(x => x[0])).toEqual(['Verse 1', 'Chorus']); expect(got[0][1]).toBe(0); near(got, 'Chorus', 10000);
      const b = page.locator('#navTabs .navtab').nth(1); await expect(b).not.toHaveClass(/untimed/);
      await inApp(page, 'seekTo(0)'); await b.click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThanOrEqual(got[1][1]);
      await expect(b).toHaveClass(/on/);
    }
    // By a bar marked with the same name.
    for (const sheet of [false, true]) {
      const got = await run('[Verse 1]\none\n\n[Chorus]\ntwo', [{ i: 2, s: 'Chorus' }], sheet); expect(got).toHaveLength(2); near(got, 'Chorus', 10000);
      await inApp(page, 'seekTo(0)'); await page.locator('#navTabs .navtab').nth(1).click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThanOrEqual(got[1][1]);
    }
  });
  test('the same bars are found when the page is drawn a little lighter, darker or softer', async ({ page }) => {
    // Browsers draw a PDF page slightly differently; Safari's engine once lost a bar this way.
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    const found = await inApp(page, `(async () => {
      const g0 = await pageGray(0), { w, h, gray } = g0, c = cropOf(piece.score, 0), out = [];
      for (const f of [i => gray[i] + 12, i => gray[i] - 12, i => (gray[i] + gray[Math.min(gray.length - 1, i + w)]) / 2]) {
        sysCache.clear(); grayKeep = { k: piece.id + ':0:' + c.l + ':' + c.r, g: { w, h, gray: Uint8Array.from(gray, (_, i) => Math.max(0, Math.min(255, f(i)))) } };
        out.push(JSON.stringify((await systemsOf(0)).systems.map(s => [s.length, s[0].edges.length - 1])));
      }
      return out;
    })()`);
    for (const f of found) expect(f + '\n').toMatchSnapshot('example-systems.json');
  });
  test('a tilted system has leaning boxes, and a point belongs to the system it stands in at its x', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    await inApp(page, `(piece.score.systems = { 0: [0.3, 0.4].map(y => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1, sk: [0.5, 0.03] }] })) }, staffEdit = true, setMode('points', true), 1)`);
    const lean = await page.locator('.staff').first().evaluate(e => getComputedStyle(e, '::before').transform.match(/[-\d.]+/g).map(Number)[1]);
    expect(lean).toBeGreaterThan(0.02);
    expect(await inApp(page, `[[0.9, 0.405], [0.1, 0.395], [0.5, 0.405]].map(([x, y]) => pageSystems(piece.score, 0).indexOf(systemAt(piece.score, 0, y, x)))`)).toEqual([0, 1, 1]);
  });
  test('all of the singer’s text boxes that start before the next point light up', async ({ page }) => {
    await start(page); await page.evaluate(() => { PP.ls.set('myPart', 'B'); PP.ls.set('lyrSystem', false); }); await openExample(page);
    // Points on this system at x 0.125, 0.377 and 0.625. The box at 0.36 starts at the second point; the second row is verse 2.
    const box = (x0, x1, more) => ({ y: 0.45, h: 0.012, x0, x1, ps: 'TB', ...more });
    const ly = [box(0.1, 0.2), box(0.22, 0.32), box(0.225, 0.33, { y: 0.465 }), box(0.24, 0.3, { y: 0.4, ps: 'SA' }), box(0.36, 0.5), box(0.64, 0.8), box(0.85, 0.95)];
    await inApp(page, `(${(b => { piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: 0.35, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.41, h: 0.035 }], ly: b }] }; }).toString()})(${JSON.stringify(ly)})`);
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), highlight(true))`); return page.locator('.page .lyhl').evaluateAll(els => els.map(e => [Math.round(parseFloat(e.style.left)), e.classList.contains('tri')]).sort((a, b) => a[0] - b[0])); };
    expect(await lit(5300)).toEqual([[10, true], [22, false]]);
    expect(await lit(7200)).toEqual([[36, true]]);
    expect(await lit(9700)).toEqual([[64, true], [85, false]]);
  });
  test('all of the singer’s words in the system light up at once, unless that is turned off', { tag: '@key' }, async ({ page }) => {
    await start(page); await page.evaluate(() => PP.ls.set('myPart', 'B')); await openExample(page);
    // The same points; a row for verse 2, words for S+A only, a line that changes voices, and a second system below.
    const box = (x0, x1, more) => ({ y: 0.45, h: 0.012, x0, x1, ps: 'TB', ...more });
    const ly = [box(0.1, 0.2), box(0.22, 0.32), box(0.225, 0.33, { y: 0.465 }), box(0.24, 0.3, { y: 0.4, ps: 'SA' }), box(0.36, 0.6, { ps: 'S', sp: [{ x: 0.5, ps: 'SATB' }] }), box(0.64, 0.8), box(0.85, 0.95)];
    await inApp(page, `(${(b => { const st = d => [{ c: 'tr', p: 'SA', y: 0.35 + d, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.41 + d, h: 0.035 }]; piece.score.systems = { 0: [{ staves: st(0), ly: b }, { staves: st(0.2), ly: [{ ...b[0], y: 0.65 }] }] }; }).toString()})(${JSON.stringify(ly)})`);
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), highlight(true))`); return page.locator('.page .lyhl').evaluateAll(els => els.map(e => [Math.round(parseFloat(e.style.left)), e.classList.contains('tri')]).sort((a, b) => a[0] - b[0])); };
    const all = tri => [10, 22, 50, 64, 85].map(x => [x, x === tri]);
    expect(await lit(5300)).toEqual(all(10)); expect(await lit(7200)).toEqual(all()); expect(await lit(9700)).toEqual(all(64));
    // Another voice: only its words. The full mix: only the triangle.
    const track = parts => inApp(page, `(piece.tracks.find(t => t.id === activeTrack).parts = ${JSON.stringify(parts)}, 1)`);
    await track(['S']);
    expect((await lit(5300)).map(x => x[0])).toEqual([24, 36, 50]);
    await track(['F']); expect(await lit(5300)).toEqual([[10, true]]);
    await track(['B']);
    await inApp(page, '(settingsSheet(), 0)'); const opt = page.locator('#lyrSystem'); await expect(opt).toBeChecked();
    await opt.evaluate(b => b.click()); expect(await lit(5300)).toEqual([[10, true], [22, false]]);
  });
  test('all parts and the full mix: only triangles, one on each line of words', async ({ page }) => {
    await start(page); await page.evaluate(() => PP.ls.set('myPart', 'F')); await openExample(page);
    await inApp(page, `(${(() => { const w = (y, ps) => ({ y, h: 0.012, x0: 0.1, x1: 0.9, ps }); piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: 0.35, h: 0.05, ly: [w(0.4, 'SA')] }, { c: 'ba', p: 'TB', y: 0.41, h: 0.035, ly: [w(0.45, 'TB')] }] }] }; }).toString()})()`);
    const seen = parts => inApp(page, `(piece.tracks.find(t => t.id === activeTrack).parts = ${JSON.stringify(parts)}, seekTo(5300), highlight(true), [...document.querySelectorAll('.page .lyhl')].map(e => [e.classList.contains('tri'), getComputedStyle(e).backgroundImage !== 'none']))`);
    expect(await seen([])).toEqual([[true, false], [true, false]]);
    expect(await seen(['F'])).toEqual([[true, false], [true, false]]);   // the full mix too, also with a voice picked
    await page.evaluate(() => PP.ls.set('myPart', 'S')); expect(await seen(['F'])).toEqual([[true, false], [true, false]]); expect((await seen([]))[0]).toEqual([true, true]);
  });
  test('the staff’s highlight stops at the words, and the words are lit in the same color in every color scheme', async ({ page }) => {
    await start(page); await page.evaluate(() => PP.ls.set('myPart', 'S')); await openExample(page); await inApp(page, `(piece.tracks.find(t => t.id === activeTrack).parts = ['S'], 0)`);
    // Two verses inside the staff's box, under its lines.
    const put = ly => inApp(page, `(${(b => { piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SATB', y: 0.35, h: 0.1, l: [0.02, 0.02], ly: b }] }] }; }).toString()})(${JSON.stringify(ly)}), seekTo(5300), highlight(true)`);
    const band = () => page.locator('#score .staffhl').evaluate(e => [parseFloat(e.style.top), parseFloat(e.style.top) + parseFloat(e.style.height)].map(v => +v.toFixed(1)));
    await put([]); expect(await band()).toEqual([35, 45]);
    await put([{ y: 0.41, h: 0.012 }, { y: 0.425, h: 0.012 }]); expect(await band()).toEqual([35, 41]);
    await expect(page.locator('#score .lyhl')).toHaveCount(1);
    // The words' soft edge reaches into the staff's band: no darker strip there (Dan 2026-12-24). The page itself is hidden.
    const darkest = await (async () => {
      await page.addStyleTag({ content: '#score .page canvas, #score .page img, #score .marker, #score .dot { visibility: hidden !important; } #score .lyhl::after { display: none; }' });
      const boxes = () => Promise.all(['.staffhl', '.lyhl'].map(c => page.locator('#score ' + c).boundingBox()));
      // The view is still scrolling to the point: wait until the bands stand still.
      let was = ''; await expect.poll(async () => { const now = JSON.stringify(await boxes()), same = now === was; was = now; return same; }, { intervals: [250] }).toBe(true);
      const [s, l] = await boxes();
      expect(l.y).toBeLessThan(s.y + s.height - 2);
      const x = Math.round(l.x + l.width / 2), top = Math.round(s.y + 6), png = await page.screenshot({ clip: { x, y: top, width: 1, height: Math.round(l.y + l.height - top) } });
      return page.evaluate(async b => {
        const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
        const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data, sum = k => d[k] + d[k + 1] + d[k + 2];
        let min = 765; for (let k = 0; k < d.length; k += 4) min = Math.min(min, sum(k)); return sum(0) - min;
      }, png.toString('base64'));
    })();
    expect(darkest).toBeLessThan(4);
    // Each tint as it looks on white paper.
    const tints = () => page.evaluate(() => ['.staffhl', '.lyhl'].map(s => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), st = getComputedStyle(document.querySelector('#score ' + s));
      c.fillStyle = '#fff'; c.fillRect(0, 0, 1, 1); c.fillStyle = s === '.lyhl' ? st.backgroundImage.match(/color\([^)]*\)|rgba?\([^)]*\)/g).find(x => x !== 'rgb(255, 255, 255)') : st.backgroundColor; c.fillRect(0, 0, 1, 1);
      return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }));
    for (const scheme of ['vespers', 'evergreen', 'rubric', 'nocturne']) for (const tint of [false, true]) {
      await page.evaluate(([s, t]) => { const r = document.documentElement; r.dataset.scheme = s; if (t) r.dataset.hlstyle = 'tint'; else delete r.dataset.hlstyle; }, [scheme, tint]);
      const [staff, words] = await tints();
      expect(Math.min(...staff), scheme).toBeLessThan(245);
      staff.forEach((v, i) => expect(Math.abs(v - words[i]), scheme).toBeLessThanOrEqual(2));
    }
  });
  test('words for other voices light up from the point where they start', async ({ page }) => {
    await start(page); await page.evaluate(() => { PP.ls.set('myPart', 'S'); PP.ls.set('lyrSystem', false); }); await openExample(page);
    // Points at x 0.125, 0.377 and 0.625: the words for S+A+T start just after the second one.
    const box = (x0, x1, ps, more) => ({ y: 0.45, h: 0.012, x0, x1, ps, ...more });
    const put = ly => inApp(page, `(${(b => { piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: 0.35, h: 0.05 }, { c: 'ba', p: 'TB', y: 0.41, h: 0.035 }], ly: b }] }; }).toString()})(${JSON.stringify(ly)})`);
    const lit = async ms => { await inApp(page, `(seekTo(${ms}), highlight(true))`); return page.locator('.page .lyhl').evaluateAll(els => els.map(e => parseFloat(e.style.left)).sort((a, b) => a - b)); };
    for (const parts of [['S'], ['F']]) {
      await inApp(page, `(piece.tracks.find(t => t.id === activeTrack).parts = ${JSON.stringify(parts)}, 1)`);
      expect(await inApp(page, 'fullMix()')).toBe(parts[0] === 'F');
      const tb = parts[0] === 'F' ? [10] : [];
      for (const [ly, first] of [
        [[box(0.1, 0.8, 'S', { sp: [{ x: 0.385, ps: 'SAT' }] })], [10]],
        [[box(0.1, 0.8, 'TB', { sp: [{ x: 0.385, ps: 'SAT' }] })], tb],
        [[box(0.1, 0.38, 'S'), box(0.385, 0.8, 'SAT')], [10]],
        [[box(0.1, 0.38, 'SAT'), box(0.385, 0.8, 'SAT')], [10]],
      ]) {
        await put(ly);
        expect(await lit(5300)).toEqual(first); expect(await lit(7200)).toEqual([38.5]); expect(await lit(9700)).toEqual([38.5]);
      }
      // A section that is not the singer's leaves the one before it lit.
      await put([box(0.1, 0.8, 'S', { sp: [{ x: 0.385, ps: 'TB' }] })]);
      expect(await lit(7200)).toEqual(parts[0] === 'F' ? [38.5] : [10]);
    }
  });
  test('page locks and margins stay after edits', async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    await inApp(page, `(toggleLock(0), editCut(() => {}, { 0: { l: 0.1, r: 0.9, t: 0.05, b: 0.95 } }))`);
    const kept = async () => { const sc = (await stored(page, EXAMPLE)).score; return { locks: sc.lockedPages, crop: sc.crop, staves: sc.systems?.[0] }; };
    await expect.poll(async () => (await kept()).crop?.l).toBe(0.1);
    const was = await kept(); expect(was.locks).toEqual({ 0: 1 }); expect(was.crop).toEqual({ l: 0.1, r: 0.9, t: 0.05, b: 0.95 });
    // Detection leaves a locked page alone; a moved point is a normal edit.
    await inApp(page, `detectStaves([0])`); await expect(page.locator('#toast')).toContainText('locked');
    await inApp(page, `(setPtEdit(true), selPoint = 2)`); await inApp(page, `$('#ptDelBtn').onclick()`);
    await inApp(page, `savePiece(true)`); expect(await kept()).toEqual(was);
    await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); await openExample(page);
    expect(await kept()).toEqual(was); expect(await inApp(page, `[pageLocked(0), cropOf(piece.score, 0).l]`)).toEqual([true, 0.1]);
    // They also travel with a shared song.
    expect(await inApp(page, `(j => [j.score.lockedPages, j.score.crop])(mapJSON(piece))`)).toEqual([was.locks, was.crop]);
  });
});

// The online storage, played by the test: one playlist with the example song.
const CODE = 'test-choir-abc234';
async function online(page, lock) {
  const made = await page.evaluate(async ([id, code, pw]) => {
    const p = await PP.idb.get('pieces', id), j = PP.mapJSON(p); j.id = 'online-song'; j.title = 'Online song'; j.files = {}; j.sizes = {}; j.rev = 'r1';
    for (const m of [...p.tracks, p.score, p.alt?.score].filter(x => x?.id)) { j.files[m.id] = 'm/' + m.id + '.bin'; j.sizes[m.id] = 1000; }
    let pl = { format: 'practicepro-playlist', version: 1, title: 'Test choir', songs: [{ id: j.id, key: 's/online-song.json', title: j.title, v: 'v1', updated: Date.parse(j.updated) }] };
    if (pw) { const C = PPF.crypt, salt = C.newSalt(), key = await C.passKey(pw, salt, 1000); pl = await C.lockPlaylist({ key, salt, iter: 1000 }, pl); }
    const files = {}; for (const mid of Object.keys(j.files)) { const b = (await PP.idb.get('media', mid)).blob; files[mid] = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); }
    return { pl, j, files };
  }, [EXAMPLE, CODE, lock]);
  const asked = [];
  await page.context().route(/r2\.dev/, r => {
    const path = new URL(r.request().url()).pathname.slice(1), headers = { 'access-control-allow-origin': '*' }; asked.push(r.request().method() + ' ' + path);
    if (path === `pl/${CODE}.json`) return r.fulfill({ json: made.pl, headers });
    if (path === 's/online-song.json') return r.fulfill({ json: made.j, headers });
    const id = path.match(/^m\/(.+)\.bin$/)?.[1];
    return id && made.files[id] ? r.fulfill({ body: Buffer.from(made.files[id], 'base64'), headers }) : r.fulfill({ status: 404, headers });
  });
  return { ...made, asked };
}

test.describe('playlists', () => {
  test.use({ serviceWorkers: 'block' });   // in Safari's engine, requests of a page under a service worker can't be answered by the test
  test('open by link, download a song with its score', { tag: '@key' }, async ({ page }) => {
    await start(page); const o = await online(page);
    await page.goto('about:blank'); await page.goto('./#pl=' + CODE);
    await expect(page.locator('#pieceList, .lib-inner').first()).toContainText('Test choir');
    await expect(page.locator('.lib-inner').first()).toContainText('Online song');
    expect(o.asked.filter(x => x.includes('m/'))).toEqual([]);   // songs never come without a tap
    await page.getByText('Online song').first().click();
    await expect.poll(async () => (await stored(page, 'online-song'))?.title).toBe('Online song');
    expect((await stored(page, 'online-song')).anchors.length).toBeGreaterThan(5);
    expect(o.asked.every(x => x.startsWith('GET '))).toBe(true);
  });
  test('the voices to download are picked with the voice picker', async ({ page }) => {
    await start(page); await online(page);
    await page.goto('about:blank'); await page.goto('./#pl=' + CODE + '&dl=1');
    const b = page.locator('#sheet .vpick [data-k="B"]'); await expect(b).toBeVisible();
    await page.evaluate(() => PP.ls.set('dlParts', [])); const was = await b.getAttribute('aria-pressed');
    await b.click(); await expect(b).toHaveAttribute('aria-pressed', was === 'true' ? 'false' : 'true');
    expect((await page.evaluate(() => PP.ls.get('dlParts', []))).includes('B')).toBe(was !== 'true');
  });
  test('a password-protected one asks for its password', { tag: '@key' }, async ({ page }) => {
    await start(page); await online(page, 'secret');
    await page.goto('about:blank'); await page.goto('./#pl=' + CODE);
    const pw = page.locator('input[type=password]').first(); await expect(pw).toBeVisible();
    await pw.fill('wrong'); await pw.press('Enter'); await expect(page.locator('body')).toContainText('Wrong password');
    await pw.fill('secret'); await pw.press('Enter');
    await expect(page.locator('.lib-inner').first()).toContainText('Online song');
  });
  // The stored keys as a script on the page sees them.
  const keysOf = page => page.evaluate(async () => {
    const all = await new Promise(ok => { const r = indexedDB.open(location.pathname.includes('/next/') ? 'practicenxt-keys' : 'practicepro-keys', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys', { keyPath: 'id' });
      r.onsuccess = () => { const q = r.result.transaction('keys').objectStore('keys').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; });
    const text = [localStorage, sessionStorage].flatMap(s => Object.keys(s).filter(k => /^p[pn]\.plKey/.test(k)));
    return { text, stored: await Promise.all(all.map(async k => ({ code: k.code, visit: !!k.visit, salt: !!k.salt, readable: await crypto.subtle.exportKey('raw', k.key).then(() => true, () => false) }))) };
  });
  // Reads the playlist online again. A key that doesn't fit would ask for the password.
  const opens = async (page, o) => {
    const n = o.asked.length; await page.goto('about:blank'); await page.goto('./#pl=' + CODE);
    await expect.poll(() => o.asked.length).toBeGreaterThan(n); await expect(page.locator('.lib-inner').first()).toContainText('Online song'); await expect(page.locator('input[type=password]')).toHaveCount(0);
  };
  const oldKey = (page, o, where, salt = true) => page.evaluate(async ([env, code, where, salt]) => { const key = await PPF.crypt.passKey('secret', env.lock.salt, env.lock.iter);
    window[where].setItem((location.pathname.includes('/next/') ? 'pn' : 'pp') + '.plKey.' + code, JSON.stringify(salt ? { salt: env.lock.salt, key } : { key })); return key; }, [o.pl, CODE, where, salt]);
  for (const [where, salt] of [['localStorage', true], ['localStorage', false], ['sessionStorage', true]]) test(`a password saved as text (${where}${salt ? '' : ', from a link'}) is moved, and nobody is asked again`, { tag: '@key' }, async ({ page }) => {
    await start(page); const o = await online(page, 'secret'); await oldKey(page, o, where, salt);
    await opens(page, o);
    await expect.poll(() => keysOf(page)).toEqual({ text: [], stored: [{ code: CODE, visit: where === 'sessionStorage', salt: true, readable: false }] });
    await opens(page, o);
  });
  test('when a saved password can’t be moved, the readable copy stays and works', { tag: '@key' }, async ({ page }) => {
    await start(page); const o = await online(page, 'secret'); await oldKey(page, o, 'localStorage');
    await page.addInitScript(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { if (this.name === 'keys' && !sessionStorage.getItem('works')) throw new Error('no room'); return put.call(this, v); }; });
    await opens(page, o); await opens(page, o);
    const k = await keysOf(page); expect(k.text).toHaveLength(1); expect(k.stored).toEqual([]);
    // It moves the next time it can.
    await page.evaluate(() => sessionStorage.setItem('works', '1')); await opens(page, o);
    await expect.poll(async () => (await keysOf(page)).text).toEqual([]); await opens(page, o);
  });
  test('a stored password that turns out not to work is not trusted', async ({ page }) => {
    await start(page); const o = await online(page, 'secret'); await oldKey(page, o, 'localStorage');
    // The browser stores something, but not this key.
    await page.evaluate(async () => { window.__bad = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['decrypt']); const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { return put.call(this, this.name === 'keys' ? { ...v, key: window.__bad } : v); }; await PPF.keys.tidy(); });
    const k = await keysOf(page); expect(k.text).toHaveLength(1); expect(k.stored).toEqual([]);
    await opens(page, o);
  });
  test('a password typed in is remembered on the device, or for this visit only', async ({ page, context }) => {
    await start(page); const o = await online(page, 'secret'), type = async (p, keep) => { const pw = p.locator('input[type=password]').first(); await pw.fill('secret'); if (keep) await p.locator('#plPwKeep').check(); await pw.press('Enter'); await expect(pw).toHaveCount(0); await expect(p.locator('.lib-inner').first()).toContainText('Online song'); };
    await page.goto('about:blank'); await page.goto('./#pl=' + CODE); await type(page, false);
    expect((await keysOf(page)).text).toEqual([]); await opens(page, o);   // the same tab
    const other = await context.newPage(); await other.goto('./#pl=' + CODE); await type(other, true);   // a new one asks
    await opens(other, o); const third = await context.newPage(); await opens(third, o); await opens(page, o);
    expect((await keysOf(page)).stored.map(k => k.visit).sort()).toEqual([false, true]);
    await third.evaluate(c => PPF.keys.forget(c), CODE); expect((await keysOf(page)).stored.map(k => k.visit)).toEqual([true]);
  });
});

// Changes the downloaded song on the device. old: a copy from before versions had names.
const changeHere = (page, old) => page.evaluate(async o => { const p = await PP.idb.get('pieces', 'online-song'); p.title = 'Mine now'; p.updated = Date.now(); if (o) delete p.sync; await PP.idb.put('pieces', p); }, !!old);
test.describe('a newer version of a playlist song', () => {
  test.use({ serviceWorkers: 'block' });
  // The song on the device, then a new version of it online (another title), and the playlist opened again.
  async function newer(page, change, { admin, all, here, there } = {}) {
    await start(page); if (admin) await page.evaluate(() => PP.ls.set('r2', { enc: { ct: 'x' } })); const o = await online(page), open = async () => { await page.goto('about:blank'); await page.goto('./#pl=' + CODE); await expect(page.locator('.lib-inner').first()).toContainText('Online song'); };
    await open(); await page.getByText('Online song').first().click();
    await expect.poll(async () => (await stored(page, 'online-song'))?.title).toBe('Online song');
    await expect(page.locator('#toast')).toContainText('is ready');
    if (change) await changeHere(page, change === 'old');
    if (here) await page.evaluate(async f => { const p = await PP.idb.get('pieces', 'online-song'); Object.assign(p, f); if (f.old) delete p.sync.vs; await PP.idb.put('pieces', p); }, here);
    Object.assign(o.j, there);
    const at = Date.now() + 60000;
    Object.assign(o.j, { title: 'Second version', rev: 'r2', updated: new Date(at).toISOString() }); Object.assign(o.pl.songs[0], { v: 'v2', updated: at });
    await open(); const sync = page.locator(all ? '.pl-sync-all' : '.pl-row .pl-sync').first(); await expect(sync).toBeVisible();
    expect((await stored(page, 'online-song')).title).toBe(change ? 'Mine now' : 'Online song');   // nothing changes without a tap
    await sync.click();
    return o;
  }
  const titles = page => page.evaluate(async () => (await PP.idb.all('pieces')).filter(p => !p.demo).map(p => p.title).sort());
  test('replaces an unchanged copy after a tap', { tag: '@key' }, async ({ page }) => {
    const o = await newer(page);
    await expect.poll(() => titles(page)).toEqual(['Second version']);
    expect((await stored(page, 'online-song')).anchors.length).toBe(o.j.anchors.length);
  });
  for (const [what, here, want] of [['the singer’s own verses stay', { myVerses: [0] }, [0]], ['they stay on a copy from before 24 Dec', { verses: [0], vp: 0 }, [0]], ['they stay on a copy without the note of the playlist’s pick', { verses: [0], vp: 0, old: true }, [0]], ['unchanged verses follow the playlist', undefined, undefined]]) test(`an update without a question: ${what}`, async ({ page }) => {
    await newer(page, false, { here, there: { verses: [1] } });
    await expect.poll(() => titles(page)).toEqual(['Second version']);
    const p = await stored(page, 'online-song'); expect([p.verses, p.myVerses]).toEqual([[1], want]);
  });
  test('an update without a question: track, layout, zoom, place and own note stay', async ({ page }) => {
    const mine = { layoutChosen: true, split: true, zoom: 2, compZoom: 1.5, vstate: { land: { z: 2, x: 0, y: 0.5 } }, used: 5, myNote: 'Breathe here' };
    await newer(page, false, { here: mine });
    await expect.poll(() => titles(page)).toEqual(['Second version']);
    expect(await stored(page, 'online-song')).toMatchObject(mine);
  });
  test('new suggested verses alone are an update', async ({ page }) => {
    await newer(page, false, { there: { verses: [0] } });
    await expect.poll(async () => (await stored(page, 'online-song')).verses).toEqual([0]);
  });
  test('the playlist’s own button asks too', async ({ page }) => {
    await newer(page, 'old', { all: true });
    const sheet = page.locator('.sheet', { hasText: 'Two versions of' });
    for (const b of ['Keep mine', 'Use the playlist’s', 'Keep both']) await expect(sheet.getByRole('button', { name: b, exact: true })).toBeVisible();
    await expect(sheet).not.toContainText('Upload'); expect(await titles(page)).toEqual(['Mine now']);
  });
  test('a device that can upload gets all four choices, also for an unchanged copy', async ({ page }) => {
    await newer(page, false, { admin: true });
    const sheet = page.locator('.sheet', { hasText: 'Two versions of' });
    for (const b of ['Keep mine', 'Use the playlist’s', 'Upload mine, replace online', 'Keep both']) await expect(sheet.getByRole('button', { name: b, exact: true })).toBeVisible();
    expect(await titles(page)).toEqual(['Online song']);
  });
  test('an older copy that was changed is not replaced without asking', { tag: '@key' }, async ({ page }) => {
    await newer(page, 'old');
    await expect(page.locator('.sheet button', { hasText: 'Keep both' })).toBeVisible();
    expect(await titles(page)).toEqual(['Mine now']);
    await page.locator('.sheet', { hasText: 'Two versions of' }).getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.sheet', { hasText: 'Two versions of' })).toHaveCount(0);
    expect(await titles(page)).toEqual(['Mine now']);
  });
  for (const [pick, want] of [['Keep mine', ['Mine now']], ['Use the playlist’s', ['Online song']], ['Keep both', ['Mine now', 'Online song']]]) test(`Download songs offers the versions when only the copy changed: ${pick}`, async ({ page }) => {
    await start(page); await online(page);
    const open = async more => { await page.goto('about:blank'); await page.goto('./#pl=' + CODE + more); await expect(page.locator('.lib-inner').first()).toContainText('Online song'); };
    await open(''); await page.getByText('Online song').first().click(); await expect(page.locator('#toast')).toContainText('is ready');
    await changeHere(page);
    await open('&dl=1'); const row = page.locator('#sheet .dl-song').first();
    await expect(row).toContainText('Changed on this device');
    await row.getByRole('button', { name: 'Choose version…' }).click();
    const sheet = page.locator('.sheet', { hasText: 'Two versions of' });
    await expect(sheet).toContainText('Title: “Online song” → “Mine now”'); await expect(sheet).not.toContainText('Upload');
    await sheet.getByRole('button', { name: pick, exact: true }).click();
    await expect.poll(async () => (await titles(page)).map(t => t.replace(/ \(\d{4}-\d\d-\d\d \d\d:\d\d\)$/, ''))).toEqual(want);
    if (pick === 'Keep mine') await expect(row).toContainText('Changed on this device'); else await expect(row).not.toContainText('Changed on this device');
  });
  for (const [pick, want] of [['Keep mine', ['Mine now']], ['Keep both', ['Mine now', 'Second version']]]) test(`asks when the copy was changed: ${pick}`, async ({ page }) => {
    await newer(page, true);
    const sheet = page.locator('.sheet', { hasText: 'Two versions of' });
    await expect(sheet).toContainText('Title: “Second version” → “Mine now”');
    await expect(sheet).not.toContainText('Upload');   // singers can't upload
    await page.locator('.sheet button', { hasText: pick }).first().click();
    await expect(page.locator('#sheet')).toBeHidden();
    // The own copy gets the date in its name.
    await expect.poll(async () => (await titles(page)).map(t => t.replace(/ \(\d{4}-\d\d-\d\d \d\d:\d\d\)$/, ''))).toEqual(want);
  });
});

for (const [lang, word] of [['en', 'New piece'], ['de', 'Neues Stück'], ['uk', '']]) test(`opens in ${lang}`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page); await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
  await page.waitForFunction(() => window.PPBoot?.started());
  expect(await page.evaluate(() => document.documentElement.lang)).toBe(lang);
  if (word) await expect(page.locator('#newBtn')).toHaveText(word); else await expect(page.locator('#newBtn')).not.toHaveText('New piece');
  expect(errors).toEqual([]);
});

// Song data makes a new version of a song; a singer's own choices never do (docs/developers.md).
test.describe('song data and personal data', () => {
  const POINTS = [1, 2, 3, 4, 5, 6].map(i => ({ id: 'q' + i, page: 1, pt: [0.1 * i, 0.2] }));
  // A song as downloaded: unchanged since its version r1.
  const shared = async (page, s) => { await start(page); await page.evaluate(async p => { p.sync = { rev: 'r1', fp: PPF.fp(PPF.mapJSON(p)), at: 1000, vs: PPF.versePick(p) }; await PP.idb.put('pieces', p); await PP.openPiece(p.id); }, s); await expect(page.locator('#pieceView')).toBeVisible(); };
  const edited = page => inApp(page, `savePiece(true).then(async () => { const p = await idb.get('pieces', piece.id), j = PPF.mapJSON(p); return [PPF.edited(p), j.rev || null, p.updated]; })`);
  for (const [what, over] of [
    ['times of linked points are filled in', { alt: { score: { kind: 'images', items: [], points: POINTS }, anchors: [{ t: 100, pid: 'q1', page: 1, pt: [0.1, 0.2] }, { t: 12700, pid: 'q5', page: 1, pt: [0.5, 0.2] }] } }],
    ['times of a repeat are filled in', { anchors: [...song().anchors, { t: 40000, line: 19, ch: 0 }] }]]) test(`practising an older song leaves it unchanged: ${what}`, async ({ page }) => {
    const s = song(over); await shared(page, s);
    expect(await edited(page)).toEqual([false, 'r1', 1000]);
    expect(await inApp(page, 'PPF.fp(mapJSON(piece)) !== piece.sync.fp')).toBe(true);   // the app did fill something in
    await inApp(page, `setMode('sync')`); expect((await edited(page))[0]).toBe(false);
    await inApp(page, `setMode('practice')`); await page.reload(); await page.waitForFunction(() => window.PPBoot?.started());
    await page.evaluate(() => PP.openPiece('test-song')); expect((await edited(page))[0]).toBe(false);
    await inApp(page, 'piece.anchors[1].t += 100'); const e = await edited(page); expect(e.slice(0, 2)).toEqual([true, null]); expect(e[2]).toBeGreaterThan(1000);
  });
  test('own verses and an own note stay on the device; suggested verses are a change', async ({ page }) => {
    await shared(page, song({ verses: [0] }));
    await page.locator('#ttlBtn').click(); const sheet = page.locator('#sheet');
    await expect(page.locator('#myNote')).toBeHidden(); await sheet.getByRole('button', { name: '+ My note' }).click();
    await page.locator('#myNote').fill('Breathe here');
    const mine = sheet.getByRole('group', { name: 'Verses', exact: true }), back = sheet.getByRole('button', { name: 'Use the suggested verses' });
    await expect(back).toBeHidden(); await mine.getByRole('button', { name: 'All' }).click(); await expect(back).toBeVisible();
    expect(await edited(page)).toEqual([false, 'r1', 1000]);
    const map = await inApp(page, 'JSON.stringify(mapJSON(piece))'); expect(map).not.toMatch(/Breathe|myVerses|myNote|tapOffset/); expect(JSON.parse(map).verses).toEqual([0]);
    expect(await inApp(page, '[piece.myNote, chosenVerses(2)]')).toEqual(['Breathe here', [0, 1]]);
    await back.click(); await expect(back).toBeHidden(); expect(await inApp(page, 'chosenVerses(2)')).toEqual([0]);
    await sheet.getByRole('button', { name: 'Edit details' }).click(); await sheet.getByRole('button', { name: 'Verses and repeat' }).click();
    await sheet.getByRole('group', { name: 'Verses the choir sings' }).getByRole('button', { name: 'All' }).click();
    expect((await edited(page)).slice(0, 2)).toEqual([true, null]);
  });
  test('an own copy of a missing audio file leaves the song unchanged', async ({ page }) => {
    await shared(page, song({ tracks: [{ id: 'original-audio', name: 'Choir.mp3', type: 'audio/mpeg', durationMs: 60000 }] }));
    const pick = page.waitForEvent('filechooser'); await page.locator('#banner').getByRole('button', { name: 'Add file' }).click();
    const data = await page.evaluate(async id => { const p = await PP.idb.get('pieces', id), b = (await PP.idb.get('media', p.tracks[0].id)).blob; return [...new Uint8Array(await b.arrayBuffer())]; }, EXAMPLE);
    await (await pick).setFiles({ name: 'my recording.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from(data) });
    await expect(page.locator('#banner')).toBeHidden(); await expect.poll(() => inApp(page, 'activeTrack')).toBe('original-audio');
    expect((await edited(page))[0]).toBe(false);
    expect((await stored(page, 'test-song')).tracks[0]).toMatchObject({ id: 'original-audio', name: 'Choir.mp3' });
  });
});
test.describe('nothing gets lost', () => {
  test('dragging a point moves it and keeps its time', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a mouse drag; phones move points with the same code');
    await start(page); await openExample(page);
    await page.locator('#editBtn').click(); await inApp(page, 'setPtEdit(true)');
    const at = () => inApp(page, `(q => ({ id: q.id, pt: q.pt, t: piece.anchors.find(a => a.pid === q.id)?.t }))(points()[1])`), was = await at();
    const b = await page.locator('.pnum[data-q="1"]').first().boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 30, { steps: 4 }); await page.mouse.up();
    const now2 = await at(); expect(now2.id).toBe(was.id); expect(now2.t).toBe(was.t); expect(now2.pt).not.toEqual(was.pt);
    await inApp(page, `$('#ptUndoBtn').onclick()`); expect((await at()).pt).toEqual(was.pt);
  });
  test('taps on the page add points only while Add is on', { tag: '@key' }, async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `isLyrics() && switchView()`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page .pnum')`)).toBe(true);
    const n = () => inApp(page, 'points().length'), was = await n(), tap = () => inApp(page, `(p => { const r = p.getBoundingClientRect(); p.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * .5, clientY: r.top + r.height * .5 })); })(document.querySelector('.page'))`);
    const add = page.locator('#ptAddBtn');
    await page.locator('#ctxPointBtn').click(); await expect(add).toHaveAttribute('aria-pressed', 'false'); await tap(); expect(await n()).toBe(was);
    await add.click(); await tap(); await tap(); expect(await n()).toBe(was + 2); await expect(add).toHaveAttribute('aria-pressed', 'true');
    await add.click(); await tap(); expect(await n()).toBe(was + 2);
    // Closing the tab turns it off.
    await add.click(); await page.locator('#ctxPointBtn').click(); await page.locator('#ctxPointBtn').click(); await expect(add).toHaveAttribute('aria-pressed', 'false');
  });
  for (const where of ['practice', 'edit', 'points']) test(`Previous at the first point and Next at the last one scroll back to it: ${where}`, async ({ page }) => {
    await start(page); await openExample(page); await inApp(page, `isLyrics() && switchView()`);
    if (where !== 'practice') await page.locator('#editBtn').click();
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    if (where === 'points') await inApp(page, `setTab('point')`);
    await inApp(page, 'setZoom(3)');
    const last = await inApp(page, 'points().length - 1'), top = () => inApp(page, 'main.scrollTop');
    const seen = k => inApp(page, `(q => { const p = document.querySelector('.page[data-p="' + q.page + '"]').getBoundingClientRect(), m = main.getBoundingClientRect(), y = p.top + q.pt[1] * p.height; return y > m.top && y < m.bottom; })(points()[${k}])`);
    const scroll = y => inApp(page, `(main.scrollTop = ${y}, lastUserScroll = Date.now(), 1)`);
    // To the last point, away from it, and Next again.
    if (where === 'points') await inApp(page, `(selPoint = ${last}, renderDots(), 1)`); else await inApp(page, `seekTo(Math.max(...piece.anchors.filter(a => a.pid === points()[${last}].id).map(a => a.t)) + 5)`);
    await page.waitForTimeout(1500); await scroll(0); await page.waitForTimeout(200); expect(await seen(last)).toBe(false);
    await inApp(page, 'stepNext()'); await expect.poll(() => seen(last)).toBe(true);
    if (where === 'points') await inApp(page, `(selPoint = 0, renderDots(), 1)`); else await inApp(page, 'seekTo(piece.anchors[0].t + 5)');
    await page.waitForTimeout(1500); await scroll(99999); await page.waitForTimeout(200); expect(await seen(0)).toBe(false);
    await inApp(page, 'stepPrev()'); await expect.poll(() => seen(0)).toBe(true); expect(await top()).toBeLessThan(3000);
  });
  test('duplicating, replacing and removing a track keeps the times', { tag: '@key' }, async ({ page }) => {
    await start(page); await openExample(page);
    const times = () => inApp(page, `piece.anchors.map(a => a.t)`), was = await times(), n = await inApp(page, 'piece.tracks.length');
    await inApp(page, 'duplicateTrack(piece.tracks[0])'); expect(await inApp(page, 'piece.tracks.length')).toBe(n + 1);
    await inApp(page, `(async () => { const b = (await idb.get('media', piece.tracks[0].id)).blob; await replaceTrackAudio(piece.tracks[1], new File([b, new Uint8Array(64)], 'Tenor.mp3', { type: b.type })); })()`);
    expect(await inApp(page, 'piece.tracks.length')).toBe(n + 1); expect(await times()).toEqual(was);
    await inApp(page, 'removeTrack(piece.tracks[1].id)');
    expect(await inApp(page, 'piece.tracks.length')).toBe(n); expect(await times()).toEqual(was);
    expect((await stored(page, EXAMPLE)).tracks.length).toBe(n);
  });
  test('re-recording replaces only the marked line', async ({ page }) => {
    await start(page); const ex = await stored(page, EXAMPLE);
    await openSong(page, song({ tracks: [ex.tracks[0]] }));
    await page.locator('#editBtn').click();
    const list = () => inApp(page, 'piece.anchors.map(a => [a.line, a.parts || "", a.t])'), was = await list();
    await inApp(page, 'startRerec(segOf({ line: 6, ch: 0 }))');
    await inApp(page, 'audio.pause()'); await inApp(page, 'seekTo(12600)'); await page.locator('#nextBtn').click();
    const now2 = await list(); expect(now2.length).toBe(was.length);
    const changed = now2.filter(x => !was.some(y => JSON.stringify(y) === JSON.stringify(x)));
    expect(changed.length).toBe(1); expect(changed[0][0]).toBe(6);
  });
  for (const [pick, title, count] of [['Keep mine', 'Mine now', 1], ['Use the file’s', 'Test song', 1], ['Keep both', 'Mine now', 2]]) test(`a changed song asks which version to keep: ${pick}`, async ({ page }) => {
    await start(page); await openSong(page, song());
    const f = await inApp(page, 'JSON.stringify(mapJSON(piece))');
    await page.evaluate(async () => { const p = await PP.idb.get('pieces', 'test-song'); p.title = 'Mine now'; p.updated = Date.now(); await PP.idb.put('pieces', p); });
    await page.reload(); await page.waitForFunction(() => window.PPBoot?.started());
    page.evaluate(j => window.__pp('importFile')(new File([j], 'song.json', { type: 'application/json' })), f).catch(() => {});
    await page.locator('.sheet button', { hasText: pick }).first().click();
    await expect(page.locator('#pieceView')).toBeVisible();
    const all = await page.evaluate(async () => (await PP.idb.all('pieces')).filter(p => !p.demo).map(p => [p.id, p.title]));
    expect(all.length).toBe(count); expect(all.find(x => x[0] === 'test-song')[1]).toBe(title);
  });
});

test.describe('the voice picker', () => {
  const settings = page => inApp(page, 'settingsSheet()');
  const k = (page, key) => page.locator(`#sheet .vpick [data-k="${key}"]`);
  test('voices are tapped in order, with divisions', async ({ page }) => {
    await start(page); await settings(page);
    const mine = () => page.evaluate(() => [PP.ls.get('myVoices', null), PP.ls.get('myPart', ''), PP.ls.get('myDiv', '')]);
    await k(page, 'S').click(); await k(page, 'A').click(); await k(page, 'SS2').click();
    expect(await mine()).toEqual([['S2', 'A'], 'S', '2']);
    await k(page, 'B').click(); await k(page, 'BBR').click(); await k(page, 'S').click();
    expect(await mine()).toEqual([['A', 'BR'], 'A', '']);
    // Changed in an older version, which knows one voice only: that one counts.
    await page.evaluate(() => { PP.ls.set('myPart', 'T'); PP.ls.set('myDiv', '1'); });
    expect(await inApp(page, 'myParts()')).toEqual(['T1']);
    await k(page, 'F').click(); expect(await mine()).toEqual([['F'], 'F', '']);
  });
  test('the next voice is used when a song has nothing for the first', async ({ page }) => {
    await start(page);
    await page.evaluate(() => { PP.ls.set('myVoices', ['S1', 'BR', 'T']); PP.ls.set('myPart', 'S'); PP.ls.set('myDiv', '1'); });
    expect(await inApp(page, `[['A', 'T', 'B'], ['T', 'S'], ['A', 'T'], ['A']].map(l => pickMine(l, x => [x]) ?? null)`)).toEqual(['B', 'S', 'T', null]);
    await openSong(page, song({ score: { kind: 'lyrics', text: '[T+B] Low words\n[B] Lower words', breaks: [] }, anchors: [] }));
    expect(await inApp(page, 'practicePart()')).toBe('B');
    await openSong(page, song({ id: 'song-2' }));
    expect(await inApp(page, 'practicePart()')).toBe('S');
  });
  test('mezzo, baritone and third voices stay readable for older versions', async ({ page }) => {
    await start(page);
    expect(await inApp(page, `(() => { const out = {}; for (const l of [['BR'], ['B3', 'B1'], ['AM', 'S'], ['T', 'B2']]) out[l] = [storeParts(l), readParts(storeParts(l))]; return out; })()`))
      .toEqual({ BR: [['BR', 'B'], ['BR']], 'B3,B1': [['B', 'B1', 'B3'], ['B1', 'B3']], 'AM,S': [['S', 'AM', 'A'], ['S', 'AM']], 'T,B2': [['T', 'B2'], ['T', 'B2']] });
    expect(await inApp(page, `['Mezzo.mp3', 'Song - Baritone.mp3', 'Bass 3', 'Mezzo + S', partsName(['S', 'AM'])].map(nameParts)`)).toEqual([['AM'], ['BR'], ['B3'], ['S', 'AM'], ['S', 'AM']]);
    expect(await inApp(page, `[['S', 'A'], ['S1'], ['S1', 'A1'], ['BR'], ['S1', 'S2'], []].map(l => { const s = {}; setStaffCodes(s, l); return [s, staffCodes(s)]; })`)).toEqual([
      [{ p: 'SA' }, ['S', 'A']], [{ p: 'S', dv: '1' }, ['S1']], [{ p: 'SA', dv: '1' }, ['S1', 'A1']], [{ p: 'B', vs: ['BR'] }, ['BR']], [{ p: 'S', vs: ['S1', 'S2'] }, ['S1', 'S2']], [{ p: '' }, []]]);
  });
  test('one tap picks a voice, + adds others', { tag: '@key' }, async ({ page }) => {
    await start(page); await openSong(page, song());
    await inApp(page, `(window.got = [], showSheet('x', UI.PartsToggles, { value: '', onChange: v => got.push(v) }))`);
    await k(page, 'S').click(); await k(page, 'T').click(); await k(page, 'SA').click(); await k(page, 'more').click(); await k(page, 'B').click(); await k(page, 'T').click(); await k(page, '').click();
    expect(await page.evaluate(() => window.got)).toEqual(['S', 'T', 'SA', 'SAB', '', '']);
    // Quick choices on the first line, combinations on the next.
    expect(await page.locator('#sheet .vpick > .segctl').evaluateAll(l => l.map(g => [...g.children].map(b => b.dataset.k)))).toEqual([['', 'S', 'A', 'T', 'B', 'more'], ['SA', 'TB']]);
  });
  test('who sings a line of words in the score', async ({ page }) => {
    await start(page); await openExample(page);
    await inApp(page, `(isLyrics() && switchView(), setMode('points'))`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await inApp(page, `(staffEdit = true, piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06, ly: [{ y: .23, h: .015 }] }, { c: 'ba', p: 'TB', y: .25, h: .06 }] }] }, partsBar(0, 0, 0, 0))`);
    const parts = () => inApp(page, `piece.score.systems[0][0].staves.flatMap(s => s.ly || []).concat(piece.score.systems[0][0].ly || []).map(l => l.ps ?? null)`);
    const tap = async name => { await page.locator('.lybar .tog', { hasText: new RegExp('^' + name + '$') }).dispatchEvent('click'); };
    await tap('S'); expect(await parts()).toEqual(['S']); await expect(page.locator('.lybar')).toHaveCount(0);
    await inApp(page, `partsBar(0, 0, 0, 0)`); await tap('\\+'); await tap('A'); await tap('T');
    expect(await parts()).toEqual(['SAT']); await expect(page.locator('.lybar')).toHaveCount(1);
  });
  test('a split opens the voices of its right part, and can be removed and undone', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `(isLyrics() && switchView(), setTab('systems'))`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06, ly: [{ y: .23, h: .015 }] }, { c: 'ba', p: 'TB', y: .25, h: .06 }] }] }, pickSt({ n: 0, si: 0, k: 0, j: 0, tx: .6 }))`);
    const sp = () => inApp(page, `piece.score.systems[0][0].staves.concat(piece.score.systems[0][0]).flatMap(s => s.ly || []).map(l => l.sp || null)`), btn = name => page.locator('.stctx .btn', { hasText: name });
    await btn(/^Split$/).click(); expect(await sp()).toEqual([[{ x: .6, ps: 'SA' }]]);
    await expect(page.locator('.lybar')).toContainText('After split 1'); await btn(/^S$/).click(); expect(await sp()).toEqual([[{ x: .6, ps: 'S' }]]);
    await inApp(page, `pickSt({ n: 0, si: 0, k: 0, j: 0, tx: .7 })`); await btn('Remove split').click(); expect(await sp()).toEqual([null]);
    await page.locator('#ptUndoBtn').click(); expect(await sp()).toEqual([[{ x: .6, ps: 'S' }]]);
  });
  test('in the Lyrics tab only the words are picked, and the picked box is dragged by itself', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `isLyrics() && switchView()`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await page.locator('#ctxLyrBtn').click();
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06 }, { c: 'ba', p: 'TB', y: .27, h: .06 }], ly: [{ y: .24, h: .015, x0: .2, x1: .8, sp: [{ x: .6, ps: 'S' }] }] }] }, renderStaves())`);
    const line = () => inApp(page, `(({ y, h, x0, x1, sp }) => ({ y, h, x0, x1, sp }))(lyAll(piece.score.systems[0][0])[0].l)`), mid = async sel => { const b = await boxOf(page, sel); return [b.x + b.width / 4, b.y + b.height / 2]; };
    const drag = async (x, y, dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2); await page.mouse.move(x + dx, y + dy); await page.mouse.up(); };
    await page.mouse.click(...await mid('.staff')); await expect(page.locator('.stctx')).toHaveCount(0);
    await page.mouse.click(...await mid('.lyline')); await expect(page.locator('.lyline.sel')).toHaveCount(1);
    const was = await line();
    await drag(...await mid('.lyline'), 4, 8);   // up and down: the ends stay
    let l = await line(); expect(l.y).toBeGreaterThan(was.y); expect([l.x0, l.x1, l.h]).toEqual([was.x0, was.x1, was.h]);
    await expect(page.locator('.lyline.sel')).toHaveCount(1); await expect(page.locator('#sheetPanel')).toBeHidden();
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth);
    await drag(...await mid('.lyline'), Math.round(w * .15), 0);   // sideways: the split goes along
    l = await line(); expect(l.x0).toBeGreaterThan(was.x0 + .08); expect(l.x1 - l.x0).toBeCloseTo(.6, 2); expect(l.sp[0].x - l.x0).toBeCloseTo(.4, 2);
    await page.locator('#ptUndoBtn').click(); expect((await line()).x0).toBe(was.x0); await expect(page.locator('.lyline.sel')).toHaveCount(0);
  });
  test('Show colors all lyrics by voice and hides the staves’ boxes', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `isLyrics() && switchView()`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await page.locator('#ctxLyrBtn').click();
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06, ly: [{ y: .23, h: .015, sp: [{ x: .6, ps: 'S' }] }] }, { c: 'ba', p: 'TB', y: .27, h: .06, ly: [{ y: .34, h: .015, ps: 'T' }] }], ly: [{ y: .25, h: .015 }] }] }, renderStaves())`);
    const fills = page.locator('.lyfill:visible'), box = () => page.evaluate(() => getComputedStyle(document.querySelector('.staff'), '::before').opacity);
    const choose = async name => { await page.locator('#stShowBtn').click(); await page.getByRole('menuitemcheckbox', { name }).click(); await inApp(page, 'closeToolMenu()'); };
    await expect(fills).toHaveCount(0); expect(await box()).not.toBe('0');
    await choose('Color all lyrics by voice'); await expect(fills).toHaveCount(4);   // the split line has two parts
    await choose('Staff highlights'); expect(await box()).toBe('0');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-color.png' });
    // Each tab remembers its own.
    await inApp(page, `setTab('systems')`); await expect(fills).toHaveCount(0); expect(await box()).not.toBe('0');
    await choose('Color all lyrics by voice'); await choose('Staff highlights'); await expect(fills).toHaveCount(4); expect(await box()).toBe('0');
    // All boxes of the lyrics can go too, except the picked one and those edited along with it; the choices about lyrics stand together.
    const seen = () => page.locator('.lyline').evaluateAll(l => l.filter(e => getComputedStyle(e).opacity !== '0').length);
    await page.locator('#stShowBtn').click(); const names = await page.getByRole('menuitemcheckbox').allTextContents(), at = names.indexOf('Lyrics boxes'); await inApp(page, 'closeToolMenu()');
    expect(names.slice(at, at + 3)).toEqual(['Lyrics boxes', 'Lyrics labels', 'Color all lyrics by voice']);
    expect(await seen()).toBe(3); await choose('Lyrics boxes'); expect(await seen()).toBe(0); await expect(page.locator('.lylbl:visible, .lyps:visible')).toHaveCount(0);
    await inApp(page, `setTab('lyrics')`); expect(await seen()).toBe(3); await choose('Lyrics boxes'); await inApp(page, `(pickSt({ n: 0, si: 0, k: '', j: 0 }), 1)`); expect(await seen()).toBe(await page.locator('.lyline:is(.sel, .with)').count());
    if (process.env.SHOT) { await page.locator('#stShowBtn').click(); await page.screenshot({ path: process.env.SHOT + '-show.png' }); await inApp(page, 'closeToolMenu()'); }
    await choose('Lyrics boxes'); expect(await seen()).toBe(3); await inApp(page, `(stSel = null, setTab('systems'), 1)`);
    await inApp(page, `setTab('page')`); await expect(fills).toHaveCount(0); expect(await box()).not.toBe('0');
    await inApp(page, `setTab('lyrics')`); await choose('Color all lyrics by voice'); await choose('Staff highlights'); await expect(fills).toHaveCount(0); expect(await box()).not.toBe('0');
  });
  test('the picked box keeps its label and handles in view', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `(isLyrics() && switchView(), setTab('lyrics'))`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06 }], ly: [{ y: .24, h: .015 }] }] }, setZoom(2.5), pickSt({ n: 0, si: 0, k: '', j: 0 }), 1)`);
    for (const at of [0, 0.4, 1]) {
      await inApp(page, `(main.scrollLeft = ${at} * (main.scrollWidth - main.clientWidth), main.scrollTop = scoreEl.querySelector('.lyline').offsetTop - 120, 1)`);
      // They follow with the next scroll event, which takes GitHub's iPhone machine a moment.
      await expect.poll(() => inApp(page, `(() => { const v = visibleBox(scoreEl.querySelector('.page')); return [...scoreEl.querySelectorAll('.lylbl, .lygrip:not(.side)')].filter(e => { const r = e.getBoundingClientRect(); return r.left < v.left || r.right > v.right || r.top < v.top || r.bottom > v.bottom; }).map(e => e.className); })()`)).toEqual([]);
    }
  });
  test('a selected point lights up the words of the track’s voices', async ({ page }) => {
    await start(page); await openExample(page); await page.locator('#editBtn').click();
    await inApp(page, `isLyrics() && switchView()`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    const lit = async parts => { await inApp(page, `(piece.tracks.find(t => t.id === activeTrack).parts = ${JSON.stringify(parts)}, renderDots())`); return inApp(page, `[...scoreEl.querySelectorAll('.ptlit')].map(e => +(parseFloat(e.style.top) / 100).toFixed(2))`); };
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .04 }, { c: 'ba', p: 'TB', y: .3, h: .04 }], ly: [{ y: .21, h: .01, ps: 'S' }, { y: .25, h: .01, ps: 'SA' }, { y: .36, h: .01, ps: 'TB' }] }] }, piece.score.points = [{ id: 'z', page: 0, pt: [.4, .18] }], piece.anchors = [], setPtEdit(true), selPoint = 0, 1)`);
    expect(await lit(['S'])).toEqual([.2, .24]); expect(await lit(['A'])).toEqual([.24]); expect(await lit(['B'])).toEqual([.35]);
    expect(await lit(['F'])).toEqual([.2, .24, .35]); expect(await lit([])).toEqual([.2, .24, .35]);
    await page.locator('#ptPrevBtn').click(); await page.getByRole('menuitemcheckbox', { name: 'Light up the lyrics as in practice' }).click();
    await expect(page.locator('.ptlit')).toHaveCount(0);
  });
  for (const zoomed of [false, true]) test(`the tool bars on the score open at the tap${zoomed ? ', zoomed in too' : ''}`, async ({ page }) => {
    await start(page); await openExample(page);
    await page.locator('#editBtn').click();
    await inApp(page, `(isLyrics() && switchView(), setTab('systems'))`);
    await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .16, h: .06, ly: [{ y: .23, h: .015 }] }, { c: 'ba', p: 'TB', y: .25, h: .06 }] }] }, renderStaves())`);
    if (zoomed) await inApp(page, `(setZoom(2.5), main.scrollLeft = 500, renderStaves())`);
    // Taps the picked thing in the middle of the screen, then measures its tool bar.
    const at = async sel => {
      const p = await page.evaluate(q => { const el = document.querySelector(q); el.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: innerWidth * .6, y: r.top + r.height / 2 }; }, sel);
      await page.mouse.click(p.x, p.y); const b = await page.locator('.stctx').boundingBox(), W = await page.evaluate(() => innerWidth);
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(W);
      expect(b.x).toBeLessThanOrEqual(p.x); expect(b.x + b.width).toBeGreaterThanOrEqual(p.x);
      expect(Math.max(b.y - p.y, p.y - b.y - b.height)).toBeLessThanOrEqual(120);
    };
    await at('.staff[data-p="TB"]'); await inApp(page, `(stSel = null, renderStaves())`);
    await at('.lyline'); await page.locator('.stctx .btn', { hasText: 'Sung by' }).click();
    const rows = await page.locator('.lybar .lyrow').evaluateAll(l => l.map(r => [r.scrollWidth <= r.clientWidth, r.offsetHeight < 60]));
    expect(rows).toEqual([[true, true], [true, true], [true, true]]);
  });
});
test('phone in landscape: one button for Display options, with the way out of the song', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await start(page); await openExample(page);
  await expect(page.locator('#pieceView > header.bar')).toBeHidden(); await expect(page.locator('#dock .prog').getByRole('button', { name: /Display options|Playback/ })).toHaveCount(1);
  const box = page.locator('#sheetPanel');
  for (const view of [false, true]) {   // with the player, and in View only: the track has its own button, so it isn't in Display options
    await inApp(page, `setViewOnly(${view})`);
    await page.locator('#trackBtn').click(); await expect(box.locator('.trkpick')).not.toHaveCount(0); await inApp(page, 'closeSheet()'); await expect(box).toBeHidden();
    await page.locator('#skinBtn').click(); await expect(box.locator('.trkpick')).toHaveCount(0);
    for (const name of ['‹ Library', 'Info', 'Edit']) await expect(box.getByRole('button', { name, exact: true })).toBeVisible();
    await inApp(page, 'closeSheet()'); await expect(box).toBeHidden();
  }
});
test('Display options has the settings that matter while singing, the finer ones folded', async ({ page }) => {
  await start(page); await openExample(page); await inApp(page, '(sourceSheet(true), 0)'); const box = page.locator('#sheetPanel');
  await box.locator('.paperpick').getByRole('radio', { name: 'Sepia' }).click(); await box.locator('.modepick').getByRole('radio', { name: 'Dark' }).click();
  expect(await page.evaluate(() => [document.documentElement.dataset.paper, document.documentElement.dataset.theme])).toEqual(['sepia', 'dark']);
  await expect(box.locator('#staffFollow')).toBeChecked(); await expect(box.locator('.speedx')).toBeHidden(); await expect(box.locator('#nav-hold')).toBeHidden();
  await box.getByText('More scrolling options').click(); await expect(box.locator('.speedx')).toBeVisible();
  // It stays unfolded; and Settings shows the same choice.
  await inApp(page, '(closeSheet(), sourceSheet(true), 0)'); await expect(box.locator('.speedx')).toBeVisible();
  await inApp(page, '(settingsSheet(), 0)'); await expect(box.locator('.paperpick').getByRole('radio', { name: 'Sepia' })).toBeChecked();
  // Every choice that has a drawing shows one.
  await box.locator('details.adv').evaluate(d => { d.open = true; });
  expect(await box.evaluate(b => [...b.querySelectorAll('.pics svg, svg.oi')].filter(s => !s.childElementCount).length)).toBe(0);
});
test('Display options has the sections of Settings, in the same order', async ({ page }) => {
  await start(page); await openExample(page); const box = page.locator('#sheetPanel');
  const names = () => box.evaluate(b => [...b.querySelectorAll('.set-group h3')].map(h => h.textContent.trim()));
  const look = () => box.locator('.set-group').filter({ has: page.locator('h3', { hasText: /^Look$/ }) }).evaluate(g => [...g.querySelectorAll('.modepick, .schemes, .shapepick, .paperpick, .hlsample')].map(e => e.classList[0] === 'field' ? e.classList[1] : e.classList[0]));
  for (const all of [false, true]) {
    await inApp(page, `(ls.set('advancedUI', ${all}), settingsSheet(), 0)`); await expect(box.locator('#langSel')).toBeVisible();
    const settings = await names(), order = await look();
    await inApp(page, '(sourceSheet(true), 0)'); await expect(box.locator('#langSel')).toHaveCount(0); await expect(box.locator('.hlsample')).toBeVisible();
    const shared = (await names()).filter(n => settings.includes(n));
    expect(shared).toEqual(['Look', 'PDF display', 'Scrolling', ...(all ? ['Practice', 'Troubleshooting'] : [])]);
    expect([...new Set(settings)].filter(n => shared.includes(n))).toEqual(shared);
    expect(await look()).toEqual(order);
  }
});
test('Show notes is in Display options only when the text has notes', async ({ page }) => {
  await start(page); await openSong(page, song()); await inApp(page, '(sourceSheet(true), 0)'); await expect(page.locator('#sheet .showopts, #sheet .set-group').first()).toBeVisible(); await expect(page.locator('#showNotes')).toHaveCount(0);
  await inApp(page, 'closeSheet()'); const s = song({ id: 'notes-song' }); s.score.text = s.score.text.replace('[mf] Sing', '[! Softer here] [mf] Sing'); await openSong(page, s);
  await inApp(page, '(sourceSheet(true), 0)'); await page.locator('#showNotes').uncheck(); expect(await inApp(page, 'showNotes()')).toBe(false);
});
test('Show advanced UI puts the advanced settings in their sections, in Settings and in Display options', async ({ page }) => {
  await start(page); await openExample(page); const box = page.locator('#sheetPanel'), group = name => box.locator('.set-group').filter({ has: page.locator('h3', { hasText: new RegExp('^' + name + '$') }) });
  await inApp(page, '(settingsSheet(), 0)'); await box.locator('details.adv > summary').click(); await box.locator('#advUI').check();
  await expect(box.locator('details.adv')).toHaveCount(0); await expect(box.locator('#advUI')).toBeInViewport();
  for (const id of ['#pageStop', '#opt-scrollMsX', '.fadeset >> nth=0']) await expect(group('Scrolling').locator(id)).toBeVisible();
  // The highlights: the preview shows, what can be changed is folded, and stays as it was left.
  await expect(group('Look').locator('.hlsample')).toBeVisible(); await expect(group('Look').locator('#opt-hlStaff')).toBeHidden(); await group('Look').getByText('Adjust the highlight').click();
  await expect(group('Look').locator('#opt-hlStaff')).toBeVisible(); await expect(group('Look').locator('.shapepick')).toBeVisible(); await expect(group('Practice').locator('#expRep')).toBeVisible();
  const twice = () => box.evaluate(b => { const ids = [...b.querySelectorAll('[id]')].map(e => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i); });
  expect(await twice()).toEqual([]);
  await inApp(page, '(sourceSheet(true), 0)'); await expect(box.locator('details.more')).toHaveCount(1);
  for (const id of ['#pageStop', '#opt-scrollMsY', '#opt-hlStaff', '#expRep', '#nav-hold', '.fadeset >> nth=0', '.paperpick']) await expect(box.locator(id)).toBeVisible();
  expect(await twice()).toEqual([]);
  // Off again: the switch stays in sight, in the Advanced section.
  await inApp(page, '(settingsSheet(), 0)'); await box.locator('#advUI').uncheck(); await expect(box.locator('.shapepick')).toHaveCount(0); await expect(box.locator('details.adv #advUI')).toBeInViewport();
  await inApp(page, '(sourceSheet(true), 0)'); await expect(box.locator('details.more')).toHaveCount(3); await expect(box.locator('#opt-hlStaff')).toBeVisible();
});
