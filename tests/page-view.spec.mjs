// PDF display (src/app/25e-page-view.ts): one page at a time, and pages side by side, on a PDF of five pages drawn here.
import { test, expect, start, inApp, wheel } from './helpers.mjs';

const N = 5;
function pdf() {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: N }, (_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${N} >>`];
  for (let i = 0; i < N; i++) { const s = `2 w 60 700 m 550 700 l 60 ${600 - 60 * i} m 550 ${600 - 60 * i} l S`; objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
// Two points on every page, one every second.
const pts = Array.from({ length: 2 * N }, (_, i) => ({ id: 'q' + i, page: i >> 1, pt: [i % 2 ? 0.8 : 0.15, i % 2 ? 0.8 : 0.1] }));
async function open(page, view, more = {}) {
  await start(page);
  await page.evaluate(async ([s, view, pts, more]) => {
    PP.ls.set('pdfView', view);
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'five', blob, type: blob.type, size: blob.size, name: 'f.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'five-song', title: 'Five', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: pts.map((q, i) => ({ t: i * 1000, page: q.page, pt: q.pt, pid: q.id })), score: { kind: 'pdf', id: 'five', type: blob.type, name: 'f.pdf', points: pts }, ...more });
    await PP.openPiece('five-song');
  }, [pdf(), view, pts, more]);
  await expect(page.locator('#score .pclip')).toHaveCount(N); await inApp(page, '(lastUserScroll = 0, 0)');
}
// The pages of which something shows, and whether the first of them shows whole.
const shows = page => inApp(page, `(m => { const l = [...scoreEl.querySelectorAll('.pclip')].map((c, i) => [i, c.getBoundingClientRect()]).filter(([, r]) => r.right > m.left + 2 && r.left < m.right - 2 && r.bottom > m.top + 2 && r.top < m.bottom - 2);
  return l.map(([i, r]) => i + (r.left >= m.left - 2 && r.right <= m.right + 2 && r.top >= m.top - 2 && r.bottom <= m.bottom + 2 ? '' : ' part')); })(main.getBoundingClientRect())`);
const seen = async (page, want) => { await expect.poll(() => shows(page), { timeout: 10000 }).toEqual(want); await expect.poll(() => inApp(page, `rowOf(scoreEl) !== 'page' || Math.abs(rowLeft(main, main.scrollLeft) - main.scrollLeft) < 2`)).toBe(true); expect(await shows(page)).toEqual(want); };   // and at rest there
const go = (page, i) => inApp(page, `(letFollow(), lastUserScroll = 0, seekTo(${i * 1000 + 5}), curIdx = ${i}, highlight(true), 0)`);

test('one page at a time: the whole page, and the next one with the wheel, a pull and the music', { tag: '@key' }, async ({ page }) => {
  await open(page, 'page'); await seen(page, ['0']);
  await expect(page.locator('#score .page canvas[data-done]').first()).toBeVisible({ timeout: 15000 });
  const b = await page.locator('#scoreMain').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await wheel(page, 100); await seen(page, ['1']);
  await page.waitForTimeout(500); await wheel(page, -100); await seen(page, ['0']);
  await page.mouse.down(); await page.mouse.move(x - 40, y, { steps: 3 }); await page.mouse.move(x - b.width * 0.25, y, { steps: 5 }); await page.mouse.up(); await seen(page, ['1']);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - b.width * 0.05, y, { steps: 5 }); await page.mouse.up(); await seen(page, ['1']);   // too short: it stays
  await go(page, 6); await seen(page, ['3']); await go(page, 7); await seen(page, ['3']); await go(page, 0); await seen(page, ['0']);
});
test('one page at a time, zoomed in: the view stays on the page', async ({ page }) => {
  await open(page, 'page'); await seen(page, ['0']);
  await inApp(page, '(setZoom(4), 0)'); await go(page, 2); await seen(page, ['1 part']); await go(page, 3); await seen(page, ['1 part']);
  const r = await inApp(page, `(r => [r.left, r.right])(scoreEl.querySelectorAll('.pclip')[1].getBoundingClientRect())`), w = page.viewportSize().width;
  expect(r[0]).toBeLessThanOrEqual(1); expect(r[1]).toBeGreaterThanOrEqual(w - 1);
  await page.locator('#zoomLbl').evaluate(e => e.click()); await seen(page, ['1']);
});
test('pages side by side: as high as the view, and the page being sung is in it', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 }); await open(page, 'pages'); await seen(page, ['0', '1', '2 part']);
  await go(page, 3); await page.waitForTimeout(600); expect(await shows(page)).toEqual(['0', '1', '2 part']);   // in view already
  await go(page, 4); await seen(page, ['2', '3', '4 part']); await go(page, 9); await expect.poll(async () => (await shows(page)).includes('4')).toBe(true);
  await go(page, 0); await seen(page, ['0', '1', '2 part']);
  const b = await page.locator('#scoreMain').boundingBox(); await page.mouse.move(b.x + 300, b.y + 300); await wheel(page, 200);
  await expect.poll(() => inApp(page, 'main.scrollLeft')).toBeGreaterThan(150);
});
test('the choice is in Settings and Display options, keeps the page, and has a zoom of its own', { tag: '@key' }, async ({ page }) => {
  await open(page, 'scroll'); expect(await inApp(page, `scoreEl.className`)).not.toContain('row');
  await inApp(page, '(setZoom(1.5), 0)'); await inApp(page, '(jumpPage(2), 0)'); await inApp(page, '(sourceSheet(true), 0)');
  const pick = n => page.locator('#sheetPanel .pdfdisplay').getByRole('radio', { name: n }).click();
  await inApp(page, '(lastUserScroll = Infinity, 0)');
  await pick('One page at a time'); expect((await shows(page))).toEqual(['2']); expect(await inApp(page, 'zoom')).toBe(1);
  await pick('Pages side by side'); expect((await shows(page))[0]).toBe('2'); await inApp(page, '(setZoom(1.2), 0)');
  await pick('Vertical scrolling'); expect(await inApp(page, 'zoom')).toBe(1.5); expect((await shows(page))[0]).toMatch(/^[123] part/);
  await pick('Pages side by side'); expect(await inApp(page, 'zoom')).toBe(1.2);
  await inApp(page, '(settingsSheet(), 0)'); await expect(page.locator('#sheetPanel .pdfdisplay').getByRole('radio', { name: 'Pages side by side' })).toBeChecked();
});
test('Edit shows the pages the same way, Crop below each other, and the page list jumps there', async ({ page }) => {
  await open(page, 'page'); await seen(page, ['0']); await page.locator('#editBtn').click();
  expect(await inApp(page, 'rowOf(scoreEl)')).toBe('page'); await inApp(page, '(jumpPage(3), 0)'); await seen(page, ['3']); expect(await inApp(page, 'pageInView().n')).toBe(3);
  await inApp(page, '(openCrop(), 0)'); expect(await inApp(page, 'rowOf(scoreEl)')).toBe(''); expect((await shows(page))[0]).toMatch(/^3/);
  await page.locator('#crDoneBtn').click(); expect(await inApp(page, 'rowOf(scoreEl)')).toBe('page'); await seen(page, ['3']);
});
test('beside the text, the page fits its half', async ({ page }) => {
  await open(page, 'page', { split: true, alt: { score: { kind: 'lyrics', text: 'One\nTwo' }, anchors: [] } }); await seen(page, ['0']);
  await page.setViewportSize({ width: 900, height: 500 }); await seen(page, ['0']);
});
test('a finger turns one page at a time, also with a short flick; a small pull goes back', async ({ page }) => {
  await open(page, 'page'); await seen(page, ['0']); expect(await inApp(page, `getComputedStyle(main).touchAction`)).toBe('pan-y');
  const w = await inApp(page, 'main.clientWidth'), swipe = (by, ms) => inApp(page, `(async () => { const ev = (n, x) => { const t = { identifier: 1, target: main, clientX: x, clientY: 200 }, e = n === 'touchend' ? [] : [t]; main.dispatchEvent(Object.assign(new Event(n, { bubbles: true, cancelable: true }), { touches: e, targetTouches: e, changedTouches: [t] })); };   // Safari has no new Touch()
   
    ev('touchstart', 300); for (let i = 1; i <= 5; i++) { ev('touchmove', 300 + ${by} * i / 5); await new Promise(r => setTimeout(r, ${ms} / 5)); } ev('touchend', 300 + ${by}); return 0; })()`);
  await swipe(-0.3 * w, 900); await seen(page, ['1']); await swipe(-60, 60); await seen(page, ['2']); await swipe(-0.9 * w, 100); await seen(page, ['3']);
  await swipe(60, 60); await seen(page, ['2']); await swipe(40, 700); await seen(page, ['2']);
  await page.locator('#editBtn').click(); await swipe(-60, 60); await seen(page, ['3']);   // in Edit too
});
// Two systems on every page, the second one lower on each further page, with the bass staff not equally far below the other one.
const st = (c, p, y) => ({ c, p, y, h: 0.03 }), systems = Object.fromEntries(Array.from({ length: N }, (_, n) => [n, [{ staves: [st('tr', 'SA', 0.08), st('ba', 'TB', 0.14 + n * 0.01)], bars: [0.1, 0.5, 0.9] }, { staves: [st('tr', 'SA', 0.6 + n * 0.05), st('ba', 'TB', 0.68 + n * 0.05)], bars: [0.1, 0.5, 0.9] }]]));
const sung = Array.from({ length: 2 * N }, (_, i) => ({ id: 'q' + i, page: i >> 1, pt: [0.15, i % 2 ? 0.61 + (i >> 1) * 0.05 : 0.09] }));
const withSystems = { score: { kind: 'pdf', id: 'five', type: 'application/pdf', name: 'f.pdf', points: sung, systems }, anchors: sung.map((q, i) => ({ t: i * 1000, page: q.page, pt: q.pt, pid: q.id })) };
// Where the bottom line of the bass staff of system i is in the view, in px.
const foot = (page, i, root = 'scoreEl', box = 'main') => inApp(page, `(r => r.top + staffLines((${root} === scoreEl ? piece.score : piece.alt.score).systems[${i >> 1}][${i % 2}].staves[1], .5)[1] * r.height - ${box}.getBoundingClientRect().top)(${root}.querySelectorAll('.page')[${i >> 1}].getBoundingClientRect())`);
const at = async (page, i, y) => { await go(page, i); await expect.poll(async () => Math.abs(await foot(page, i) - y), { timeout: 8000 }).toBeLessThan(3); await expect.poll(() => inApp(page, '!rests.get(main)?.anim')).toBe(true); expect(Math.abs(await foot(page, i) - y)).toBeLessThan(3); };   // and at rest there, sideways too
test('side by side and zoomed in, the singer’s staff keeps the height where they put it', { tag: '@key' }, async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 }); await page.addInitScript(() => { try { for (const p of ['pp.', 'pn.']) localStorage.setItem(p + 'myPart', '"B"'); } catch {} });
  await open(page, 'pages', withSystems); expect(await inApp(page, 'practicePart()')).toBe('B');
  // Whole pages fit: nothing moves up or down.
  const top0 = await inApp(page, 'main.scrollTop'); await go(page, 1); await page.waitForTimeout(500); expect(await inApp(page, 'main.scrollTop')).toBe(top0);
  // Zoomed in with the button: one height for every system, on every page, also the first and the last one of a page.
  await go(page, 0); await page.waitForTimeout(700); await inApp(page, '(setZoom(2), 0)'); const h = await inApp(page, 'main.clientHeight'), home = await foot(page, 0); expect(home).toBeGreaterThan(h * 0.3); expect(home).toBeLessThan(h * 0.8);
  for (const i of [1, 2, 9, 0]) await at(page, i, home);
  // Moved by hand: from now on there, also past the edge of the page, after zooming, and when the song is opened again.
  await page.waitForTimeout(300); await inApp(page, `(main.dispatchEvent(new Event('handmove')), main.scrollTop += ${Math.round(home - h * 0.42)}, 0)`); const put = await foot(page, 0); expect(Math.abs(put - h * 0.42)).toBeLessThan(6);
  await expect.poll(() => inApp(page, '(rowChosen(main) || 0) * main.clientHeight')).toBeCloseTo(put, 0);
  for (const i of [3, 4]) await at(page, i, put);
  await inApp(page, '(setZoom(2.5), 0)'); expect(Math.abs(await foot(page, 4) - put)).toBeLessThan(3); await at(page, 5, put);
  await page.waitForTimeout(900); await page.evaluate(() => PP.openPiece('five-song')); await expect(page.locator('#score .pclip')).toHaveCount(N); await page.waitForTimeout(700);
  await expect.poll(() => inApp(page, '!vsRestoring')).toBe(true); expect(await inApp(page, 'zoom')).toBe(2.5);   // where it was left
  for (const i of [8, 1]) await at(page, i, put);
  // Its percent button: whole pages, and no height of its own.
  await page.locator('#zoomLbl').evaluate(e => e.click()); expect(await inApp(page, `[zoom, standAt(main), Math.abs(main.scrollTop - homeTop(main, scoreEl.querySelector('.pclip'))) < 2]`)).toEqual([1, null, true]);
});
test('side by side in the second view, the staff keeps its height there', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 }); await open(page, 'pages', { split: true, ...withSystems });
  await page.evaluate(async () => { const p = await PP.idb.get('pieces', 'five-song'); p.alt = { score: p.score, anchors: p.anchors }; p.score = { kind: 'lyrics', text: 'One\nTwo' }; p.anchors = []; p.vstate = { compRow: { z: 2 } }; await PP.idb.put('pieces', p); await PP.openPiece('five-song'); });
  await expect(page.locator('#comp .pclip')).toHaveCount(N); await page.waitForTimeout(500);
  const foot = i => inApp(page, `(r => r.top + staffLines(singerStaves([piece.alt.score.systems[${i >> 1}][${i % 2}].staves])[0], .5)[1] * r.height - compMain.getBoundingClientRect().top)(compEl.querySelectorAll('.page')[${i >> 1}].getBoundingClientRect())`);
  // One height for all of them, a part of the view's (which changes once more while the song opens).
  const off = async i => { const y = await inApp(page, `rowGoalY(compMain, compEl.querySelectorAll('.page')[${i >> 1}], rowSystems(piece.alt.score)[${i}])`); expect(y).toBeGreaterThan(100); return Math.abs(await foot(i) - y); };
  for (const i of [0, 1, 6]) {
    await inApp(page, `(compUserScroll = 0, seekTo(${i * 1000 + 5}), 0)`); await expect.poll(() => off(i), { timeout: 10000 }).toBeLessThan(3);
    await expect.poll(() => inApp(page, '!rests.get(compMain)?.anim')).toBe(true); expect(await off(i)).toBeLessThan(3);
  }
});
// How system i shows: its top, bottom, left and right in the view, in px.
const box4 = (page, i) => inApp(page, `((r, m, x) => [r.top + x.top * r.height - m.top, r.top + x.bot * r.height - m.top, r.left + x.l * r.width - m.left, r.left + x.r * r.width - m.left])(scoreEl.querySelectorAll('.page')[${i >> 1}].getBoundingClientRect(), main.getBoundingClientRect(), rowSystems(piece.score)[${i}])`);
const drag = (page, dy, dx = 0) => inApp(page, `(main.dispatchEvent(new Event('handmove')), main.scrollTop += ${dy}, main.scrollLeft += ${dx}, 0)`);
test('side by side, a system that fits always shows whole, up and down and sideways', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 }); await open(page, 'pages', withSystems);
  await go(page, 0); await page.waitForTimeout(700); await inApp(page, '(setZoom(2.2), 0)'); const [w, h] = await inApp(page, '[main.clientWidth, main.clientHeight]');
  // The staff put near the top edge: the systems still come with their top.
  await page.waitForTimeout(300); await drag(page, Math.round(await foot(page, 0) - h * 0.1)); await expect.poll(() => inApp(page, 'rowChosen(main)')).toBeLessThan(0.15);
  for (const i of [1, 2, 7, 8]) { await go(page, i); await page.waitForTimeout(1300); await expect.poll(() => inApp(page, '!rests.get(main)?.anim')).toBe(true); const [t, b, l, r] = await box4(page, i); expect(t).toBeGreaterThan(-1); expect(b).toBeLessThan(h + 1); if (r - l < w) { expect(l).toBeGreaterThan(-2); expect(r).toBeLessThan(w + 2); } }
});
test('side by side, the place set by hand is kept while the bars lead, also after a swipe that rolls on', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 }); await open(page, 'pages', withSystems);
  await go(page, 0); await inApp(page, '(setZoom(1.5), 0)'); await go(page, 0); await page.waitForTimeout(1200);
  // The bar being played is on a later page than the last timed point (points only at the start, as with estimated bar times).
  await inApp(page, `(lastUserScroll = 0, follow(scoreEl.querySelectorAll('.page')[2], true, [0.1, 0.12], main, 0.5, null, true), curIdx = 0, 0)`); await page.waitForTimeout(1200);
  const was = await box4(page, 4), x0 = was[2];
  await drag(page, 60, -40); for (let i = 0; i < 5; i++) { await page.waitForTimeout(250); await inApp(page, '(main.scrollTop += 12, 0)'); }   // rolling, without a finger
  const now = await box4(page, 4); expect(was[0] - now[0]).toBeGreaterThan(100); expect(now[2] - x0).toBeGreaterThan(30);
  await expect.poll(() => inApp(page, `(s => s && Math.abs(rowGoalY(main, s.pg, s.x) - s.y) < 2)(rowStaff(main))`), { timeout: 5000 }).toBe(true);
  // The next page comes to the same place, sideways too.
  await inApp(page, `(lastUserScroll = 0, follow(scoreEl.querySelectorAll('.page')[3], true, [0.1, 0.12], main, 0.5, null, true), 0)`); await page.waitForTimeout(1200);
  const next = await box4(page, 6), feet = await inApp(page, `[2, 3].map(n => rowSystems(piece.score)[2 * n].foot)`); expect(Math.abs(next[2] - now[2])).toBeLessThan(4);
  const ph = await inApp(page, `scoreEl.querySelector('.page').offsetHeight`), y = (b, k) => b[0] + (feet[k] - 0.08) * ph; expect(Math.abs(y(next, 1) - y(now, 0))).toBeLessThan(25);
});
