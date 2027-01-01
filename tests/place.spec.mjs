// The place a singer gives their staff, or a page smaller than the screen, by hand (src/app/25f-place.ts): it counts in every way of
// showing the score, upright and sideways, full screen or not, and following the music goes by it.
import { test, expect, start, inApp } from './helpers.mjs';

const N = 5;
function pdf() {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: N }, (_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${N} >>`];
  for (let i = 0; i < N; i++) { const s = `2 w 60 700 m 550 700 l 60 ${600 - 60 * i} m 550 ${600 - 60 * i} l S`; objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
const st = (c, p, y) => ({ c, p, y, h: 0.03 }), systems = Object.fromEntries(Array.from({ length: N }, (_, n) => [n, [{ staves: [st('tr', 'SA', 0.08), st('ba', 'TB', 0.14 + n * 0.01)], bars: [0.1, 0.5, 0.9] }, { staves: [st('tr', 'SA', 0.6 + n * 0.05), st('ba', 'TB', 0.68 + n * 0.05)], bars: [0.1, 0.5, 0.9] }]]));
const sung = Array.from({ length: 2 * N }, (_, i) => ({ id: 'q' + i, page: i >> 1, pt: [0.15, i % 2 ? 0.61 + (i >> 1) * 0.05 : 0.09] }));
const withSystems = { score: { kind: 'pdf', id: 'five', type: 'application/pdf', name: 'f.pdf', points: sung, systems }, anchors: sung.map((q, i) => ({ t: i * 1000, page: q.page, pt: q.pt, pid: q.id })) };

const VIEWS = ['scroll', 'page', 'pages', 'line'], SIZES = { upright: { width: 412, height: 839 }, sideways: { width: 839, height: 412 } };
async function open(page, view, set = {}, more = {}) {
  await page.addInitScript(() => { try { for (const p of ['pp.', 'pn.']) localStorage.setItem(p + 'myPart', '"B"'); } catch {} }); await start(page);
  await page.evaluate(async ([s, view, song, set]) => {
    for (const k in { pdfView: view, ...set }) PP.ls.set(k, { pdfView: view, ...set }[k]);
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'five', blob, type: blob.type, size: blob.size, name: 'f.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'five-song', title: 'Five', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], ...song });
    await PP.openPiece('five-song');
  }, [pdf(), view, { ...withSystems, ...more }, set]);
  await expect.poll(() => page.locator('#score .pclip').count()).toBeGreaterThanOrEqual(N); await expect.poll(() => inApp(page, '!vsRestoring')).toBe(true); await inApp(page, '(lastUserScroll = 0, 0)');
}
// The view starts to move with the next picture, which can take a second or more on GitHub's iPhone machine: two pictures first.
const pictures = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const still = async page => { await page.waitForTimeout(60); await pictures(page); await expect.poll(() => inApp(page, '!rests.get(main)?.anim'), { timeout: 8000 }).toBe(true); await pictures(page); };
const go = async (page, i) => { await inApp(page, `(letFollow(), lastUserScroll = 0, regrip.clear(), seekTo(${i * 1000 + 5}), curIdx = ${i}, highlight(true), 0)`); await still(page); };
// The middle of the singer's staff of system i, as a share of the view's height, and the left and right of the system, of its width.
const staff = (page, i) => inApp(page, `(() => { const a = piece.anchors[${i}], pg = pageAt(scoreEl, a.page, a.pt), r = pg.getBoundingClientRect(), m = main.getBoundingClientRect(), b = curStaff(a, piece.score), s = piece.score.systems[a.page][${i % 2}].bars;
  return { y: (r.top + (b.top + b.bottom) / 2 * r.height - m.top) / main.clientHeight, l: (r.left + s[0] * r.width - m.left) / main.clientWidth, r: (r.left + s.at(-1) * r.width - m.left) / main.clientWidth }; })()`);
const drag = async (page, dx, dy) => { await inApp(page, `(main.dispatchEvent(new Event('handmove')), main.scrollLeft -= ${Math.round(dx)}, main.scrollTop -= ${Math.round(dy)}, main.dispatchEvent(new Event('handmove')), 0)`); await page.waitForTimeout(800); await still(page); };
const full = async (page, map = false) => { await inApp(page, `(ls.set('learnMap', ${map}), setLearn(true), 0)`); await page.waitForTimeout(250); await still(page); };

const zoomIn = async (page, view, k = 1.9) => { await inApp(page, `(setZoom(1), setZoom(${view === 'line' ? 0.6 : `zoom * main.clientHeight * ${k} / pageAt(scoreEl, 0, [0.5, 0.1]).offsetHeight`}), 0)`); await page.waitForTimeout(750); };

for (const view of VIEWS) for (const [way, size] of Object.entries(SIZES)) for (const screen of ['normal', 'full']) test(`${view}, ${way}, ${screen}: the staff keeps the height the singer gave it`, async ({ page }) => {
  await page.setViewportSize(size); const wrong = []; await open(page, view); if (screen === 'full') await full(page);
  for (const follow of ['needed', 'center']) {
    await inApp(page, `(ls.set('follow', '${follow}'), 0)`); await zoomIn(page, view); await go(page, 2);
    const was = await staff(page, 2), want = was.y < 0.5 ? was.y + 0.15 : was.y - 0.15;
    await drag(page, 0, (want - was.y) * await inApp(page, 'main.clientHeight')); const put = await staff(page, 2);
    if (Math.abs(put.y - want) > 0.02) wrong.push(`${follow}: could not be moved there (${want.toFixed(2)}, is ${put.y.toFixed(2)})`);
    for (const i of [5, 0, 9]) { await go(page, i); const s = await staff(page, i); if (Math.abs(s.y - put.y) > 0.02) wrong.push(`${follow}, system ${i}: ${s.y.toFixed(2)} instead of ${put.y.toFixed(2)}`); }
  }
  expect(wrong).toEqual([]);
});
// The page (or the system in continuous view) that shows system i, and where the view ends, in px.
const paper = (page, i) => inApp(page, `(() => { const a = piece.anchors[${i}], c = clipOf(pageAt(scoreEl, a.page, a.pt)).getBoundingClientRect(), m = main.getBoundingClientRect(); return { l: c.left - m.left, r: c.right - m.left, t: c.top - m.top, b: c.bottom - m.top, W: main.clientWidth, H: main.clientHeight, sr: m.right, sb: m.bottom }; })()`);
for (const [view, zoom] of [['scroll', 0.4], ['page', 0.6], ['pages', 0.6], ['line', 0.4]]) for (const [way, size] of Object.entries(SIZES)) test(`${view}, ${way}: something smaller than the view stays where it is moved`, async ({ page }) => {
  await page.setViewportSize(size); await open(page, view); await full(page); await inApp(page, `(setZoom(${zoom}), 0)`); await page.waitForTimeout(750); await go(page, 4);
  const a = await paper(page, 4), dx = view === 'page' ? 0 : -Math.round(a.W * 0.1), dy = view === 'scroll' ? 0 : -Math.round(a.H * 0.12); await drag(page, dx, dy);
  const b = await paper(page, 4); expect(Math.abs(b.l - a.l - dx)).toBeLessThan(3); expect(Math.abs(b.t - a.t - dy)).toBeLessThan(3);
  await go(page, 6); await go(page, 9); await go(page, 5); await go(page, 4); const c = await paper(page, 4);
  if (view !== 'scroll') expect(Math.abs(c.t - b.t)).toBeLessThan(3);
  if (view === 'scroll' || view === 'page') expect(Math.abs(c.l - b.l)).toBeLessThan(3);
  if (view === 'line') expect(await inApp(page, 'standOf(main).ox')).toBeCloseTo(-0.1, 1);
  // Kept with the song, apart from the normal screen; the percent button puts it back in the middle.
  await page.waitForTimeout(600); await page.evaluate(() => PP.openPiece('five-song')); await expect.poll(() => inApp(page, '!vsRestoring')).toBe(true); expect(await inApp(page, 'learnOn')).toBe(true); await go(page, 4);
  if (view === 'scroll' || view === 'page') expect(Math.abs((await paper(page, 4)).l - b.l)).toBeLessThan(3);
  if (view !== 'scroll') expect(Math.abs((await paper(page, 4)).t - b.t)).toBeLessThan(3);
  await inApp(page, '(setLearn(false), 0)'); await page.waitForTimeout(300); expect(await inApp(page, 'standOf(main).ox ?? standOf(main).oy ?? null')).toBe(null);
  await inApp(page, '(setLearn(true), 0)'); await page.waitForTimeout(300); await page.locator('#zoomLbl').evaluate(e => e.click()); await go(page, 4);
  expect(await inApp(page, 'standOf(main).ox ?? standOf(main).oy ?? standOf(main).at ?? null')).toBe(null);
});
test('two fingers move a page that one finger would turn', async ({ page }) => {
  await page.setViewportSize(SIZES.sideways); await open(page, 'page'); await full(page); await go(page, 2); const a = await paper(page, 2);
  const two = (type, x, y) => inApp(page, `(e => { e.touches = ${type === 'touchend' ? '[]' : `[{ clientX: ${x}, clientY: ${y}, target: scoreEl }, { clientX: ${x + 100}, clientY: ${y}, target: scoreEl }]`}; e.changedTouches = [{ clientX: ${x}, clientY: ${y} }]; scoreEl.dispatchEvent(e); })(new Event('${type}', { bubbles: true, cancelable: true }))`);
  await two('touchstart', 300, 200); for (let i = 1; i <= 6; i++) await two('touchmove', 300 + i * 15, 200 - i * 5); await two('touchend', 390, 170); await page.waitForTimeout(1500); await still(page);
  const b = await paper(page, 2); expect(b.l - a.l).toBeGreaterThan(80); expect(b.l - a.l).toBeLessThan(95); expect(a.t - b.t).toBeGreaterThan(24);
  await go(page, 6); const c = await paper(page, 6); expect(Math.abs(c.l - b.l)).toBeLessThan(3); expect(Math.abs(c.t - b.t)).toBeLessThan(3);
});
test('“Center each point”: moved by hand, the point stands there from left to right too', async ({ page }) => {
  await page.setViewportSize(SIZES.upright);
  const pts = sung.map((q, i) => ({ ...q, pt: [0.5, q.pt[1]] })), more = { score: { ...withSystems.score, points: pts }, anchors: pts.map((q, i) => ({ t: i * 1000, page: q.page, pt: q.pt, pid: q.id })) };
  await open(page, 'scroll', { follow: 'center' }, more); await inApp(page, '(setZoom(2.5), 0)'); await page.waitForTimeout(750); await go(page, 2);
  const x = i => inApp(page, `(r => (r.left + 0.5 * r.width - main.getBoundingClientRect().left) / main.clientWidth)(scoreEl.querySelectorAll('.page')[${i >> 1}].getBoundingClientRect())`);
  expect(await x(2)).toBeCloseTo(0.5, 1); await drag(page, -100, 0); const put = await x(2); expect(put).toBeLessThan(0.3);
  await go(page, 5); expect(Math.abs(await x(5) - put)).toBeLessThan(0.02);
});
for (const view of VIEWS) test(`${view}: the section map and the row of section buttons take their room from the score`, async ({ page }) => {
  await page.setViewportSize(SIZES.upright);
  const text = '[Verse 1]\nOne\n[Chorus]\nTwo', sv = withSystems, bars = { ...sv.score, bars: undefined };
  await open(page, view, { 'nav.tabs': true, 'nav.map': true, follow: 'center' }, { score: { ...bars, sections: undefined }, alt: { score: { kind: 'lyrics', text, breaks: [] }, anchors: [{ t: 0, line: 1, ch: 0 }, { t: 4000, line: 3, ch: 0 }] } });
  await expect(page.locator('.navmap')).toBeVisible(); await page.waitForTimeout(200);
  const free = async () => { const m = await page.locator('.navmap').boundingBox(), p = await paper(page, 4); expect(p.sr).toBeLessThanOrEqual(m.x + 1); return p; };
  const n = await free(); if (view === 'page' || view === 'scroll') { await go(page, 4); const p = await paper(page, 4); expect(p.r).toBeLessThanOrEqual(n.W + 1); expect(p.l).toBeGreaterThanOrEqual(-1); }
  await full(page, true); await expect(page.locator('#navTabs')).toBeVisible(); await page.waitForTimeout(300);
  const f = await free(), tabs = await page.locator('#navTabs').boundingBox(); expect(f.sb).toBeLessThanOrEqual(tabs.y + 1);
  // The controls lie over it for a moment: the score doesn't move.
  await inApp(page, '(showLearnCtls(true), 0)'); await page.waitForTimeout(300); expect(await paper(page, 4)).toEqual(await paper(page, 4)); expect((await paper(page, 4)).sb).toBe(f.sb);
  await inApp(page, `(showLearnCtls(false), ls.set('learnMap', false), navRender(), 0)`); await page.waitForTimeout(300); expect((await paper(page, 4)).H).toBeGreaterThan(f.H + 30);
});
test('thrown past the first page, the score comes back to its top; put there with the finger it stays', async ({ page }) => {
  await page.setViewportSize(SIZES.upright); await open(page, 'scroll'); await go(page, 0); const top = async () => (await paper(page, 0)).t, a = await top();
  const swipe = async (dy, ms) => { await inApp(page, `(main.dispatchEvent(new Event('touchstart')), main.dispatchEvent(new Event('touchmove')), 0)`); await page.waitForTimeout(ms); await inApp(page, `(main.scrollTop -= ${dy}, main.dispatchEvent(new Event('touchmove')), main.dispatchEvent(new Event('touchend')), 0)`); await page.waitForTimeout(900); await still(page); };
  await swipe(400, 0); expect(Math.abs(await top() - 6)).toBeLessThan(3); expect(await inApp(page, 'standAt(main)')).toBe(null);
  await swipe(150, 400); expect(await top()).toBeGreaterThan(a + 100); expect(await inApp(page, 'standAt(main)')).toBeGreaterThan(0.2);
});
