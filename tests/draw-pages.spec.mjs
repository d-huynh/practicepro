// Only the pages near the view have a picture (src/app/17a-draw-pages.ts), on a PDF of 14 pages drawn here, each a small scan.
import { test, expect, hiding, start, inApp } from './helpers.mjs';

const N = 14;
function pdf() {
  const px = 40, objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: N }, (_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${N} >>`];
  for (let i = 0; i < N; i++) {
    const s = `q 612 0 0 792 0 0 cm /I Do Q`, img = Array.from({ length: px * px }, (_, k) => ((k * (i + 3)) % 251).toString(16).padStart(2, '0')).join('') + '>';
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 ${i === 5 ? 500 : 792}] /Contents ${4 + 3 * i} 0 R /Resources << /XObject << /I ${5 + 3 * i} 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`,
      `<< /Type /XObject /Subtype /Image /Width ${px} /Height ${px} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${img.length} >>\nstream\n${img}\nendstream`);
  }
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, more = {}) {
  await start(page);
  await page.evaluate(async ([s, more]) => {
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'long', blob, type: blob.type, size: blob.size, name: 'l.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'long-song', title: 'Long', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'long', type: blob.type, name: 'l.pdf', points: [] }, ...more });
    await PP.openPiece('long-song');
  }, [pdf(), more]);
}
// The numbers of the pages that have a picture; the others hold no memory.
const drawn = page => inApp(page, `[...scoreEl.querySelectorAll('.page')].flatMap((p, i) => p.querySelector('canvas').dataset.done ? [i] : p.querySelector('canvas').width * p.querySelector('canvas').height && p.querySelector('canvas').hasAttribute('width') ? ['not freed: ' + i] : [])`);
const settled = (page, want) => expect.poll(() => drawn(page), { timeout: 15000 }).toEqual(want);
// Scrolls so that the top of page n is at the top of the view, one page or a little more in view.
const goTo = (page, n) => inApp(page, `(p => { main.scrollTop += p.getBoundingClientRect().top - main.getBoundingClientRect().top + 5; lastUserScroll = Date.now(); return 0; })(scoreEl.querySelectorAll('.pclip')[${n}])`);
const oneInView = page => page.setViewportSize({ width: 700, height: 800 });

test('pages near the view are drawn, those far away give their memory back, and nothing moves', { tag: '@key' }, async ({ page }) => {
  await oneInView(page); await open(page); await settled(page, [0, 1, 2]);
  const size = () => inApp(page, `[...scoreEl.querySelectorAll('.pclip')].map(p => Math.round(p.offsetHeight))`), was = await size();
  expect(was[5] / was[4]).toBeCloseTo(500 / 792, 1);   // pages not drawn yet have their own size
  await goTo(page, 8); await settled(page, [7, 8, 9, 10]);
  await goTo(page, 9); await settled(page, [7, 8, 9, 10, 11]);   // one more behind stays a while
  await goTo(page, 0); await settled(page, [0, 1, 2]);
  expect(await size()).toEqual(was);
  expect(await inApp(page, `[...pageCvs.keys()].sort()`)).toEqual(['long:1', 'long:2', 'long:3']);
});
test('after a zoom only the pages near the view are drawn again', async ({ page }) => {
  await oneInView(page); await open(page); await settled(page, [0, 1, 2]);
  await inApp(page, `(window.sizes = [], (p => { const get = p.getContext; p.getContext = function (...a) { if (this.width > 400) sizes.push(this.width); return get.apply(this, a); }; })(HTMLCanvasElement.prototype), setZoom(1.5), 0)`);
  const w = await inApp(page, `Math.round(scoreEl.clientWidth * Math.min(2, devicePixelRatio))`);
  await expect.poll(() => inApp(page, `[...scoreEl.querySelectorAll('canvas[data-done]')].map(c => c.width).join()`), { timeout: 15000 }).toBe([w, w, w].join());
  expect(await page.evaluate(() => new Set(window.sizes).size)).toBe(1); expect(await page.evaluate(() => window.sizes.length)).toBeLessThanOrEqual(6);   // PDF.js may ask for it once more
});
test('the page a repeat goes back to is drawn before the music gets there', async ({ page }) => {
  await oneInView(page); const at = (t, n) => ({ t, page: n, pt: [0.2, 0.2], pid: 'q' + t });
  await open(page, { anchors: [at(0, 9), at(5000, 2)] });
  await settled(page, [0, 1, 2]);
  await inApp(page, `(curIdx = 0)`); await goTo(page, 9); await settled(page, [2, 8, 9, 10, 11]);
});
test('back from another app, the page with the music is drawn before the others', async ({ page }) => {
  await hiding(page); await oneInView(page); const at = (t, n) => ({ t, page: n, pt: [0.2, 0.05], pid: 'q' + t });
  await start(page); await page.evaluate(() => PP.ls.set('pageStop', false)); await open(page, { anchors: [at(0, 0), at(1000, 9), at(60000, 10)] }); await settled(page, [0, 1, 2]);
  await inApp(page, `(audio.play(), setHidden(true), 0)`); await expect.poll(() => inApp(page, 'nowMs()'), { timeout: 15000 }).toBeGreaterThan(1300);
  const first = await inApp(page, `new Promise(done => { const list = () => [...scoreEl.querySelectorAll('.page')].flatMap((p, i) => p.querySelector('canvas').dataset.done ? [i] : []), was = list(); setHidden(false);
    (function f() { const n = list().filter(i => !was.includes(i)); n.length ? done([n[0], nearPages(main, pageViewOf(main)).now.map(t => t.n - 1)]) : setTimeout(f, 1); })(); })`);
  expect(first).toEqual([9, [9, 8]]); await settled(page, [7, 8, 9, 10, 11]);
});
test('what the PDF reader holds of the pages goes after a while, and all of it when the song is closed', async ({ page }) => {
  await oneInView(page); await open(page); await settled(page, [0, 1, 2]);
  expect(await inApp(page, 'held.size')).toBe(3);
  await expect.poll(() => inApp(page, 'held.size'), { timeout: 20000 }).toBe(0); await settled(page, [0, 1, 2]);
  // Detect reads every page: only the last few are held.
  await inApp(page, `(async () => { for (let i = 0; i < ${N}; i++) { await vectorOf(i); await pageGray(i); } return 0; })()`);
  expect(await inApp(page, 'held.size')).toBeLessThanOrEqual(6);
  await inApp(page, `(goLibrary(), freeHeld(), 0)`);
  expect(await inApp(page, `[held.size, pageCvs.size, pdfDocs.size, [...scoreEl.querySelectorAll('canvas')].reduce((a, c) => a + (c.dataset.done ? 1 : 0), 0)]`)).toEqual([0, 0, 0, 0]);
  await page.evaluate(() => PP.openPiece('long-song')); await settled(page, [0, 1, 2]);
});
test('Edit draws the same few pages, and switching back and forth keeps them', async ({ page }) => {
  await oneInView(page); await open(page); await settled(page, [0, 1, 2]);
  await page.locator('#editBtn').click(); await goTo(page, 5); await expect.poll(async () => (await drawn(page)).includes(5), { timeout: 15000 }).toBe(true);
  await expect.poll(async () => (await drawn(page)).length).toBeLessThanOrEqual(7);
  await page.locator('#editBtn').click(); await expect.poll(async () => (await drawn(page)).length).toBeGreaterThan(2);
});
