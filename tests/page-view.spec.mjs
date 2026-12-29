// PDF display (src/app/25e-page-view.ts): one page at a time, and pages side by side, on a PDF of five pages drawn here.
import { test, expect, start, inApp } from './helpers.mjs';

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
const seen = async (page, want) => { await expect.poll(() => shows(page), { timeout: 10000 }).toEqual(want); await expect.poll(() => inApp(page, `rowOf(scoreEl) !== 'page' || Math.abs(rowLeft(main, main.scrollLeft) - main.scrollLeft) < 2`)).toBe(true); };   // and at rest
const go = (page, i) => inApp(page, `(letFollow(), lastUserScroll = 0, seekTo(${i * 1000 + 5}), curIdx = ${i}, highlight(true), 0)`);

test('one page at a time: the whole page, and the next one with the wheel, a pull and the music', { tag: '@key' }, async ({ page }) => {
  await open(page, 'page'); await seen(page, ['0']);
  await expect(page.locator('#score .page canvas[data-done]').first()).toBeVisible({ timeout: 15000 });
  const b = await page.locator('#scoreMain').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.wheel(0, 100); await seen(page, ['1']);
  await page.waitForTimeout(500); await page.mouse.wheel(0, -100); await seen(page, ['0']);
  await page.mouse.down(); await page.mouse.move(x - 40, y, { steps: 3 }); await page.mouse.move(x - b.width * 0.25, y, { steps: 5 }); await page.mouse.up(); await seen(page, ['1']);
  await page.mouse.down(); await page.mouse.move(x - b.width * 0.05, y, { steps: 5 }); await page.mouse.up(); await seen(page, ['1']);   // too short: it stays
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
  const b = await page.locator('#scoreMain').boundingBox(); await page.mouse.move(b.x + 300, b.y + 300); await page.mouse.wheel(0, 200);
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
  const w = await inApp(page, 'main.clientWidth'), swipe = (by, ms) => inApp(page, `(async () => { const ev = (n, x) => { const t = new Touch({ identifier: 1, target: main, clientX: x, clientY: 200 }), e = n === 'touchend' ? [] : [t]; main.dispatchEvent(new TouchEvent(n, { touches: e, targetTouches: e, changedTouches: [t], bubbles: true, cancelable: true })); };
    ev('touchstart', 300); for (let i = 1; i <= 5; i++) { ev('touchmove', 300 + ${by} * i / 5); await new Promise(r => setTimeout(r, ${ms} / 5)); } ev('touchend', 300 + ${by}); return 0; })()`);
  await swipe(-0.3 * w, 900); await seen(page, ['1']); await swipe(-60, 60); await seen(page, ['2']); await swipe(-0.9 * w, 100); await seen(page, ['3']);
  await swipe(60, 60); await seen(page, ['2']); await swipe(40, 700); await seen(page, ['2']);
  await page.locator('#editBtn').click(); await swipe(-60, 60); await seen(page, ['3']);   // in Edit too
});
