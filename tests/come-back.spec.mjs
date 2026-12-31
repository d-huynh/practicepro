// Back from another tab, app or the lock screen while the music plays: the views stand where following would have them by now
// (backInView in src/app/25-follow.ts), and the screen stays on again.
import { test, expect, hiding, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

const PTS = [[0, 0.125, 0.1], [1000, 0.5, 0.1], [2500, 0.13, 0.8], [30000, 0.5, 0.8]];
async function open(page, set) {
  await hiding(page); await start(page); await page.evaluate(s => { for (const k in s) PP.ls.set(k, s[k]); }, { barScroll: false, ...set });
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics');
  Object.assign(sc, { points: PTS.map(([, x, y], i) => ({ id: 'q' + i, page: 0, pt: [x, y] })), systems: undefined });
  await openSong(page, { ...p, score: sc, alt: undefined, split: false, layoutChosen: true, vstate: undefined, zoom: 1, anchors: PTS.map(([t, x, y], i) => ({ t, page: 0, pt: [x, y], pid: 'q' + i })) });
  const wide = () => page.locator('.page[data-p="0"] canvas').evaluate(c => c.dataset.done ? c.width : 0);
  await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(0); const w = await wide();
  await inApp(page, '(setZoom(2), 0)'); await expect.poll(wide, { timeout: 15000 }).toBeGreaterThan(w * 1.3);
  await inApp(page, '(lastUserScroll = 0, highlight(true), 0)'); await expect.poll(() => resting(page)).toBe(true);
}
const resting = page => inApp(page, `(v => !!v?.pk && !v.anim)(rests.get(main))`);
const now = page => inApp(page, 'nowMs()');
// What each picture shows from the return on: how far down, and how clear the page is.
const comeBack = page => inApp(page, `new Promise(done => { const seen = []; setHidden(false); (function f() { requestAnimationFrame(() => setTimeout(() => {
  seen.push([Math.round(main.scrollTop), +(scoreEl.querySelector('.page').style.opacity || 1)]); seen.length < 12 ? f() : done(seen); })); })(); })`);

for (const how of ['scroll', 'fade']) test(`the score is at the music in the first picture after coming back (${how})`, { tag: '@key' }, async ({ page }) => {
  await open(page, { newSystem: how }); const top = await inApp(page, 'Math.round(main.scrollTop)');
  await page.locator('#playBtn').click(); await expect.poll(() => now(page)).toBeGreaterThan(300);
  await inApp(page, '(setHidden(true), 0)'); await expect.poll(() => now(page), { timeout: 15000 }).toBeGreaterThan(2800);
  expect(await inApp(page, 'Math.round(main.scrollTop)')).toBe(top);
  const seen = await comeBack(page);
  expect(seen[0][0]).toBeGreaterThan(top + 100); expect(new Set(seen.map(String)).size).toBe(1); expect(seen[0][1]).toBe(1);
  expect(await inApp(page, 'landing')).toBe(false);
  // Following goes on as usual: back to the start it moves in steps or fades again.
  await inApp(page, '(seekTo(0), 0)'); expect(await inApp(page, `new Promise(ok => { let n = 0; (function f() { if (rests.get(main)?.anim) return ok(true); ++n > 60 ? ok(false) : requestAnimationFrame(f); })(); })`)).toBe(true);
});
test('hidden in the middle of a fade: nothing of it is left', async ({ page }) => {
  await open(page, { newSystem: 'fade' });
  await inApp(page, `(turnTo(main, 700, 0), new Promise(ok => { (function f() { +scoreEl.querySelector('.page').style.opacity < 1 && scoreEl.querySelector('.page').style.opacity ? (setHidden(true), ok(0)) : requestAnimationFrame(f); })(); }))`);
  const seen = await comeBack(page); expect(new Set(seen.map(x => x[1]))).toEqual(new Set([1])); expect(new Set(seen.map(x => x[0])).size).toBe(1);
  await expect(page.locator('.fadesnap')).toHaveCount(0);
});
test('with following off, or paused after scrolling by hand, the score stays where it was', async ({ page }) => {
  await open(page, {}); const top = await inApp(page, '(PP.ls.set("follow", "off"), main.scrollTop = 50, Math.round(main.scrollTop))');
  await page.locator('#playBtn').click(); await inApp(page, '(setHidden(true), 0)'); await expect.poll(() => now(page), { timeout: 15000 }).toBeGreaterThan(2800);
  expect(new Set((await comeBack(page)).map(x => x[0]))).toEqual(new Set([top]));
  await inApp(page, `(audio.pause(), PP.ls.set('follow', 'needed'), main.dispatchEvent(new Event('touchmove')), main.scrollTop = 80, setHidden(true), 0)`);
  await page.waitForTimeout(100); expect(new Set((await comeBack(page)).map(x => x[0]))).toEqual(new Set([80]));
});
test('the screen stays on again after coming back, only while the music plays', { tag: '@key' }, async ({ page }) => {
  await open(page, {}); const on = () => page.evaluate(() => locks.filter(l => !l.released).length);
  await page.locator('#playBtn').click(); await expect.poll(on).toBe(1);
  await inApp(page, '(setHidden(true), 0)'); expect(await on()).toBe(0);
  await inApp(page, '(setHidden(false), 0)'); await expect.poll(on).toBe(1);
  await expect.poll(() => now(page)).toBeGreaterThan(300); await inApp(page, '(audio.pause(), 0)'); await expect.poll(on).toBe(0);
  await inApp(page, '(setHidden(true), setHidden(false), 0)'); await page.waitForTimeout(200); expect(await on()).toBe(0);
});
test('the text beside the score is at its line too, and a view scrolled by hand goes back to the music', async ({ page }) => {
  await hiding(page); await start(page); await page.evaluate(() => { PP.ls.set('followAgain', 1000); PP.ls.set('barScroll', false); });
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics'), text = Array.from({ length: 80 }, (_, i) => 'Line ' + i).join('\n');
  Object.assign(sc, { points: [{ id: 'q0', page: 0, pt: [0.2, 0.1] }], systems: undefined });
  await openSong(page, { ...p, score: { kind: 'lyrics', text, breaks: [] }, anchors: [{ t: 0, line: 0, ch: 0 }, { t: 1500, line: 60, ch: 0 }], linked: false, alt: { score: sc, anchors: [{ t: 0, page: 0, pt: [0.2, 0.1], pid: 'q0' }] }, split: true, layoutChosen: true, vstate: undefined, zoom: 1 });
  const seen = () => inApp(page, `new Promise(done => { const l = []; setHidden(false); (function f() { requestAnimationFrame(() => setTimeout(() => { l.push(Math.round(main.scrollTop)); l.length < 10 ? f() : done(l); })); })(); })`);
  await page.locator('#playBtn').click(); await expect.poll(() => now(page)).toBeGreaterThan(200); await inApp(page, '(setHidden(true), 0)');
  await expect.poll(() => now(page), { timeout: 15000 }).toBeGreaterThan(1800);
  const l = await seen(); expect(l[0]).toBeGreaterThan(300); expect(new Set(l).size).toBe(1);
  await inApp(page, `(main.dispatchEvent(new Event('touchmove')), main.scrollTop = 0, setHidden(true), 0)`); await page.waitForTimeout(1200);
  const back = await seen(); expect(new Set(back)).toEqual(new Set([l[0]]));
});
