// Continuous view (src/app/25c-line.ts): the systems of a score stand side by side in one long line.
import { test, expect, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

// The example's score with two systems of two staves and one of a single staff, a point every second, and a repeat at the end.
const sys = (y, two = true) => ({ staves: [{ c: 'tr', p: 'SA', y, h: 0.05 }, ...(two ? [{ c: 'ba', p: 'TB', y: y + 0.07, h: 0.05 }] : [])], bars: [0.1, 0.3, 0.5, 0.7, 0.9] });
const PTS = [[0, 0.12, 0.2], [1000, 0.5, 0.2], [2000, 0.12, 0.44], [3000, 0.5, 0.44], [4000, 0.12, 0.7], [5000, 0.5, 0.7]];
async function open(page, more = {}) {
  await start(page); await page.evaluate(s => { for (const k in s) PP.ls.set(k, s[k]); }, { pdfView: 'line', ...more.set }); delete more.set;
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s.kind !== 'lyrics'), text = [p.score, p.alt?.score].find(s => s.kind === 'lyrics');
  Object.assign(sc, { points: PTS.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: { 0: [sys(0.17), sys(0.41), sys(0.68, false)] } });
  const at = i => ({ page: 0, pt: PTS[i].slice(1), pid: 'q' + i });
  await openSong(page, { ...p, score: sc, alt: more.split ? { score: text, anchors: [] } : undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: [...PTS.map(([t], i) => ({ t, ...at(i) })), { t: 7000, ...at(0) }], ...more });
}
const strips = page => page.locator('.oneline .strip');
// Where point i is in the view (0 = left edge, 1 = right edge).
const spot = (page, i, root = 'scoreEl', box = 'main') => inApp(page, `(q => { const r = pageAt(${root}, 0, q.pt).getBoundingClientRect(), m = ${box}.getBoundingClientRect(); return (r.left + q.pt[0] * r.width - m.left) / m.width; })(${root === 'scoreEl' ? 'piece.score' : 'piece.alt.score'}.points[${i}])`);
const rests = page => expect.poll(() => inApp(page, `(v => !v?.anim)(rests.get(main))`)).toBe(true);

test('the systems stand side by side, a little apart, each once, and fit the height', { tag: '@key' }, async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  const r = await page.evaluate(() => [...document.querySelectorAll('.strip')].map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right, b.top, b.height]; })), view = await inApp(page, 'main.clientHeight');
  for (const i of [1, 2]) { const gap = (r[i][0] - r[i - 1][1]) / (r[i][1] - r[i][0]); expect(gap).toBeGreaterThan(0.02); expect(gap).toBeLessThan(0.08); expect(Math.abs(r[i][2] - r[0][2])).toBeLessThan(1); }
  expect(r[0][3]).toBeLessThanOrEqual(view);
  await expect(page.locator('.strip canvas[data-done]').first()).toBeVisible({ timeout: 15000 });
  expect(await inApp(page, `[...scoreEl.querySelectorAll('.dot')].map(d => d.dataset.a).sort().join()`)).toBe('0,1,2,3,4,5,6');   // each point once
  // Edit shows the line too, whole pages only for the tools that work on them; practice the line again.
  await page.locator('#editBtn').click(); await expect(strips(page)).toHaveCount(3);
  for (const t of ['Systems', 'Page']) {
    await page.locator('#ctx' + t.slice(0, t === 'Page' ? 4 : 3) + 'Btn').click(); await expect(page.locator('#score > .pclip:not(.strip)')).toHaveCount(1); await expect(strips(page)).toHaveCount(0);
    await page.locator('#ctxPointBtn').click(); await expect(strips(page)).toHaveCount(3); await expect(page.locator('#score .pnum')).toHaveCount(6);
  }
  await page.locator('#editBtn').click(); await expect(strips(page)).toHaveCount(3); await expect(page.locator('#score > .pclip:not(.strip)')).toHaveCount(0);
});
// Plays with a system twice as wide as the view; [time, where the view starts and ends in units of the view, opacity, system in front].
async function watch(page, set, until) {
  await open(page, { set: { scrollMsX: 380, barScroll: false, ...set } }); await expect(strips(page)).toHaveCount(3);
  // Every system drawn at the new size before it plays, from the middle of the line: drawing one can hold a slow machine up for seconds.
  const pics = `[...scoreEl.querySelectorAll('.strip')].map(e => (c => c?.dataset.done ? c.dataset.w : '')(e.querySelector('canvas')))`;
  const was = await inApp(page, `(() => { const w = ${pics}; setZoom(2 * main.clientWidth / scoreEl.querySelector('.strip').offsetWidth); main.scrollLeft = (main.scrollWidth - main.clientWidth) / 2; return w; })()`);
  await expect.poll(async () => (await inApp(page, pics)).every((w, i) => w && w !== was[i]), { timeout: 20000 }).toBe(true);
  await inApp(page, `(lastUserScroll = 0, letFollow(), highlight(true), 0)`); await inApp(page, `new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(1))))`); await rests(page);
  await inApp(page, `(window.seen = [], (function f() { const w = main.clientWidth, r = [...scoreEl.querySelectorAll('.strip')].map(e => { const b = e.getBoundingClientRect(), m = main.getBoundingClientRect(); return [(b.left - m.left) / w, (b.right - m.left) / w]; });
    seen.push({ t: nowMs(), x: main.scrollLeft / w, y: main.scrollTop, r, o: Math.min(...[...scoreEl.querySelectorAll('.page')].map(e => +(e.style.opacity || 1))) }); requestAnimationFrame(f); })(), 0)`);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'nowMs()'), { timeout: 20000 }).toBeGreaterThan(until);
  return page.evaluate(() => window.seen);
}
const between = (l, a, b) => l.filter(x => x.t >= a && x.t < b);
const moves = l => new Set(l.map(x => x.x.toFixed(3))).size;
test('the view rests, scrolls within a system up to its end, and fades to the next one', { tag: '@key' }, async ({ page }) => {
  const seen = await watch(page, { 'line.newSystem': 'fade' }, 7900);
  expect(moves(between(seen, 300, 600))).toBe(1);   // it doesn't move along by itself
  expect(moves(between(seen, 1250, 1900))).toBe(1);   // a slow machine draws the end of the scroll up to 200 ms late
  for (const x of between(seen, 100, 2000)) expect(x.r[0][1]).toBeGreaterThan(0.9);   // not past the end of the first system
  expect(Math.min(...between(seen, 100, 2000).map(x => x.o))).toBe(1);
  expect(Math.min(...between(seen, 2000, 2400).map(x => x.o))).toBeLessThan(0.7);
  const two = between(seen, 2600, 2950)[0]; expect(two.r[1][0]).toBeGreaterThan(0.03); expect(two.r[1][0]).toBeLessThan(0.1);   // a little room before it
  expect(two.o).toBe(1);
  expect(Math.min(...between(seen, 7000, 7400).map(x => x.o))).toBeLessThan(0.7);   // back at the repeat
  expect(Math.abs(between(seen, 7600, 7900)[0].r[0][0] - two.r[1][0])).toBeLessThan(0.02);
  expect(new Set(seen.map(x => Math.round(x.y))).size).toBe(1);   // nothing up or down
  // Scrolled by hand: it is left alone for a moment.
  await inApp(page, `(main.dispatchEvent(new Event('touchmove')), main.scrollLeft = 900, 0)`); const x = await inApp(page, 'main.scrollLeft');
  await page.waitForTimeout(400); expect(await inApp(page, 'main.scrollLeft')).toBe(x);
});
test('a fade ends before the scroll to a point soon after it starts', async ({ page }) => {
  const seen = await watch(page, { scrollMsX: 700, 'line.newSystem': 'fade' }, 3200);
  expect(Math.min(...between(seen, 2000, 2400).map(x => x.o))).toBeLessThan(0.7);
  expect(between(seen, 2300, 3000).every(x => x.r[1][0] < 0.1)).toBe(true);   // it never scrolls through the first system
});
for (const [name, set] of [['scrolling along', { scrollAlong: true }], ['drifting', { scrollDrift: true }]]) test(`${name} goes to the end of the system; the next one can scroll in`, async ({ page }) => {
  const seen = await watch(page, { ...set, 'line.newSystem': 'scroll' }, 2900), before = between(seen, 1000, 1990);
  for (const x of before) if (x.t < 1500) expect(x.r[0][1]).toBeGreaterThan(0.9);
  expect(moves(before)).toBeGreaterThan(Math.max(3, Math.min(8, before.length / 6)));   // it glides; a slow machine draws only a few pictures of it
  expect(Math.abs(Math.min(...between(seen, 1300, 1700).map(x => x.r[0][1])) - 1)).toBeLessThan(set.scrollAlong ? 0.5 : 1.1);
  expect(Math.min(...seen.map(x => x.o))).toBe(1);   // no fade
  expect(Math.abs(between(seen, 2100, 2800)[0].r[1][0] - 0.05)).toBeLessThan(0.05);   // there when the system begins
});
test('Smart scrolls to the system right beside the one that ends, and fades back to a repeat', { tag: '@key' }, async ({ page }) => {
  const seen = await watch(page, { 'line.newSystem': 'smart' }, 7900);
  expect(Math.min(...between(seen, 0, 6000).map(x => x.o))).toBe(1);
  expect(between(seen, 2100, 2900).at(-1).r[1][0]).toBeLessThan(0.1);   // it is there
  expect(Math.min(...between(seen, 7000, 7400).map(x => x.o))).toBeLessThan(0.7);
  // Past a system: its start is far out of view.
  expect(await inApp(page, `(l => { main.scrollLeft = lineX(l, l.strips[0]); l.on = l.strips[0]; return [1, 2].map(i => lineFades(l, main, l.strips[i].pg, { left: main.scrollLeft + 1.2 * main.clientWidth }).fade); })(lineIn(main))`)).toEqual([true, true]);
});
test('it has fade settings of its own, and who had chosen it before keeps it', async ({ page }) => {
  await open(page); await inApp(page, 'settingsSheet()'); await page.locator('#sheet details.adv summary').click();
  await expect(page.locator('#sheet .nextsys [aria-checked=true]')).toHaveText('Scroll'); await page.locator('#sheet .nextsys').getByRole('radio', { name: 'Always fade' }).click();
  await page.locator('#opt-fadeMove').fill('40'); await inApp(page, 'sourceSheet(true)'); const box = page.locator('#sheetPanel'); await expect(box.locator('.nextsys')).toContainText('continuous view');
  expect(await page.evaluate(() => [PP.ls.get('line.fadeMove'), PP.ls.get('fadeMove')])).toEqual([40, 5]);
  await box.locator('.pdfdisplay').getByRole('radio', { name: 'Vertical scrolling' }).click(); await expect(strips(page)).toHaveCount(0); await expect(box.locator('.nextsys')).not.toContainText('continuous view');
  await page.evaluate(() => { const pre = Object.keys(localStorage).find(k => /^p[pn]\./.test(k)).slice(0, 3); localStorage.setItem(pre + 'newSystem', '"line"'); localStorage.setItem(pre + 'settingsV', '3'); }); await page.reload();
  await page.waitForFunction(() => window.PP?.ls); expect(await page.evaluate(() => ['pdfView', 'newSystem', 'line.newSystem'].map(k => PP.ls.get(k)))).toEqual(['line', 'smart', 'fade']);
});
test('a tap in the line plays from there, and the zoom of the pages stays its own', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  await inApp(page, `(ls.set('tapMove', true), main.scrollLeft = lineX(lineIn(main), lineIn(main).strips[1]), 0)`);
  const b = await page.locator('.strip').nth(1).boundingBox();
  await page.mouse.click(b.x + 40, b.y + b.height * 0.5);
  await expect.poll(() => inApp(page, 'curIdx')).toBe(2);
  expect(await inApp(page, `lines.get(scoreEl).strips.findIndex(s => s.pg === markerEl.parentNode)`)).toBe(1);
  await rests(page); const at = await spot(page, 2); expect(at).toBeGreaterThan(0); expect(at).toBeLessThan(0.75);
  const w = b.width; await inApp(page, '(setZoom(1.5), 0)'); expect((await page.locator('.strip').nth(1).boundingBox()).width / w).toBeCloseTo(1.5, 1);
  expect(await inApp(page, 'piece.zoom')).toBe(1);
  await inApp(page, `(ls.set('pdfView', 'scroll'), syncLine(), 0)`); await expect(strips(page)).toHaveCount(0); expect(await inApp(page, 'zoom')).toBe(1);
  await inApp(page, `(ls.set('pdfView', 'line'), syncLine(), 0)`); await expect(strips(page)).toHaveCount(3); expect(await inApp(page, 'zoom')).toBe(1.5);
});
// How a system and the bottom line of its staff stand in the view, in px.
const stand = (page, i) => inApp(page, `(l => { const b = l.strips[${i}].clip.getBoundingClientRect(), m = main.getBoundingClientRect(); return { left: b.left - m.left, right: m.right - b.right, foot: b.top + l.up * lineK(l) - m.top, width: m.width }; })(lineIn(main))`);
const centred = async (page, i) => { await expect.poll(async () => { const s = await stand(page, i); return Math.abs(s.left - s.right); }).toBeLessThan(3); await rests(page); };
test('the singer puts the staff where they like it: every system comes to the middle at that height and zoom', { tag: '@key' }, async ({ page }) => {
  await open(page, { vstate: { 'line-land': { z: 0.25, x: 0, y: 0 }, 'line-port': { z: 0.28, x: 0, y: 0 } }, set: { scrollMsX: 200 } }); await expect(strips(page)).toHaveCount(3); await centred(page, 0);
  // Every staff's lowest line stands on the same line.
  const feet = await inApp(page, `lineIn(main).strips.map(s => { const r = s.pg.getBoundingClientRect(), g = staffLines(s.sys[0].staves[0], .5); return r.top + g[1] * r.height; })`);
  for (const y of feet) expect(Math.abs(y - feet[0])).toBeLessThan(1);
  // Moved up, and past the left edge of the screen: it stays there, and the next system comes at the same height.
  const was = await stand(page, 0); await inApp(page, `(main.dispatchEvent(new Event('touchmove')), main.scrollTop += 120, main.scrollLeft += main.clientWidth * .5, 0)`);
  let now = await stand(page, 0); expect(was.foot - now.foot).toBeCloseTo(120, 0); expect(now.left).toBeLessThan(was.left - was.width * 0.45);
  await inApp(page, `(lastUserScroll = 0, seekTo(2005), 0)`); await centred(page, 1);
  expect(Math.abs((await stand(page, 1)).foot - now.foot)).toBeLessThan(2);
  // Zooming keeps the staff there too; the last system can be moved past the other edge, and down.
  await inApp(page, `(setZoom(zoom * 1.2), 0)`); expect(Math.abs((await stand(page, 1)).foot - now.foot)).toBeLessThan(2);
  await inApp(page, `(lastUserScroll = 0, seekTo(4005), 0)`); await centred(page, 2);
  const h = await inApp(page, 'main.clientHeight'); await inApp(page, `(main.dispatchEvent(new Event('touchmove')), main.scrollTop -= ${h} * .25, main.scrollLeft -= main.clientWidth * .5, 0)`);
  const z = await stand(page, 2); expect(z.foot - now.foot).toBeGreaterThan(h * 0.24); expect(z.right).toBeLessThan(0);
  // The song opened again: the same height and zoom.
  await expect.poll(async () => { const v = (await stored(page, EXAMPLE)).vstate; return Object.values(v.stands || {}).some(o => Math.abs((o.at || 0) * h - z.foot) < 2); }).toBe(true);
  await page.evaluate(id => PP.openPiece(id), EXAMPLE); await expect(strips(page)).toHaveCount(3);
  await expect.poll(async () => Math.abs((await stand(page, 0)).foot - z.foot)).toBeLessThan(2);
  // Its percent button puts it back in the middle.
  await inApp(page, `(document.getElementById('zoomLbl').onclick(), 0)`); expect(await inApp(page, '[zoom, lineIn(main).y]')).toEqual([1, null]);
});
test('it works beside the text, and with View only', async ({ page }) => {
  await open(page, { split: true }); await expect(page.locator('#score .strip, #comp .strip')).toHaveCount(3);
  await inApp(page, `(setViewOnly(true), 0)`); await expect(page.locator('#vDown')).toBeVisible();
  for (const k of [1, 2]) { await page.locator('#vDown').click(); await expect.poll(() => page.locator('.sysbar').evaluate(e => [...document.querySelectorAll('.strip')].indexOf(e.closest('.strip')))).toBe(k); }
  // The text in front, the score in the second pane. The recording is loaded first: Safari's engine on Linux freezes when a song opens during that.
  await inApp(page, `setViewOnly(false)`);
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); [p.score, p.alt] = [p.alt.score, { score: p.score, anchors: p.anchors }]; p.anchors = []; p.split = true; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE);
  await expect(page.locator('#comp .strip')).toHaveCount(3);
  await inApp(page, `(seekTo(4005), 0)`);
  await expect.poll(() => spot(page, 4, 'compEl', 'compMain')).toBeLessThan(0.75); expect(await spot(page, 4, 'compEl', 'compMain')).toBeGreaterThan(0);
});
test('a score without known systems shows its pages, and the settings say why', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); delete p.score.systems; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE);
  await expect(page.locator('#score > .pclip')).toHaveCount(1); await expect(strips(page)).toHaveCount(0);
  await inApp(page, 'sourceSheet(true)'); await expect(page.locator('#sheetPanel .pdfdisplay')).toContainText('aren’t known yet');
});
// Brings system i to the middle of the view, left alone by the follow-along.
const bring = (page, i) => inApp(page, `(lastUserScroll = Infinity, (l => { main.scrollLeft = lineX(l, l.strips[${i}]); })(lineIn(main)), 0)`);
test('Edit in the line: points and bars are picked, moved and drawn in their own system', { tag: '@key' }, async ({ page }) => {
  await open(page, { vstate: { 'line-land': { z: 0.4, x: 0, y: 0 }, 'line-port': { z: 0.6, x: 0, y: 0 } } }); await page.locator('#editBtn').click(); await page.locator('#ctxPointBtn').click(); await expect(strips(page)).toHaveCount(3); await bring(page, 1);
  const num = page.locator('.strip').nth(1).locator('.pnum').first(); await expect(num).toHaveText('3'); await num.click(); await expect(page.locator('#ctxPointBtn')).toContainText('3');
  await bring(page, 1); const b = await num.boundingBox(), w = await inApp(page, 'scoreEl.querySelector(".strip .page").offsetWidth');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + w * 0.05, b.y + b.height / 2, { steps: 6 }); await page.waitForTimeout(100); await page.mouse.up();
  await expect.poll(() => inApp(page, 'piece.score.points[2].pt[0]')).toBeCloseTo(0.17, 1); expect(await inApp(page, 'piece.score.points[2].pt[0]')).toBeGreaterThan(0.14); expect(await inApp(page, 'piece.score.points[2].page')).toBe(0);
  // Each staff once, in the system it belongs to, no wider than what shows of it.
  await page.locator('#ctxBarBtn').click(); await expect(strips(page)).toHaveCount(3);
  expect(await page.evaluate(() => [...document.querySelectorAll('.strip')].map(s => s.querySelectorAll('.staff').length))).toEqual([2, 2, 1]);
  await bring(page, 1); const s = await page.locator('.strip').nth(1).boundingBox(), at = await inApp(page, `(r => [r.left + .6 * r.width, r.top + .41 * r.height])(lineIn(main).strips[1].pg.getBoundingClientRect())`);
  expect(at[0]).toBeGreaterThan(s.x); await page.mouse.click(...at);
  await expect(page.locator('.strip').nth(1).locator('.stctx')).toBeVisible(); await expect(page.locator('.stctx')).toHaveCount(1); await expect(page.locator('#ctxBarBtn')).toContainText('7');
});
test('the systems are cut at the left and right margins', async ({ page }) => {
  await open(page); await expect(strips(page)).toHaveCount(3);
  const cuts = () => inApp(page, `lineIn(main).strips.map(s => [+s.l.toFixed(3), +s.r.toFixed(3)])`), free = await cuts();
  expect(free[1]).toEqual([0.097, 0.903]); expect(free[0][0]).toBeLessThan(0.097);   // from the staves to the last bar line; the first keeps what is before it
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); p.score.crop = { l: 0.06, r: 0.95 }; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE); await expect(strips(page)).toHaveCount(3);
  await expect.poll(cuts).toEqual([[0.06, 0.95], [0.06, 0.95], [0.06, 0.95]]);
});
test('the singer’s staff stays on one line, also past systems where their part has none', async ({ page }) => {
  await open(page); await page.evaluate(async id => { const p = await PP.idb.get('pieces', id), st = (c, p, y) => ({ c, ...(p && { p }), y, h: 0.05 }), bars = [0.1, 0.5, 0.9];
    p.score.systems = { 0: [{ staves: [st('tr', 'SA', 0.15), st('ba', 'TB', 0.25)], bars }, { staves: [st('tr', 'SA', 0.45), st('ba', '', 0.5)], bars }, { staves: [st('tr', 'SA', 0.75), st('ba', 'TB', 0.87)], bars }] };
    await PP.idb.put('pieces', p); PP.ls.set('myPart', 'T'); await PP.openPiece(id); }, EXAMPLE);
  await expect(strips(page)).toHaveCount(3);
  expect(await inApp(page, 'practicePart()')).toBe('T');
  const feet = await inApp(page, `lineIn(main).strips.map(s => { const r = s.pg.getBoundingClientRect(); return r.top + staffLines(s.sys[0].staves[1], .5)[1] * r.height; })`);
  for (const y of feet) expect(Math.abs(y - feet[0])).toBeLessThan(1);
});
