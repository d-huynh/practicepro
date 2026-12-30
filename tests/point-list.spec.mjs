// Point tab: the time of the selected point, how many points have one, Previous / Next through all, the timed or the untimed
// ones, and Clear for only the times or the points, on this page, from this page on or everywhere.
import { test, expect, start, stored, openExample, inApp, EXAMPLE } from './helpers.mjs';

// The example's track with ten points on three blank pages: four, three and three; every second one has a time.
const PDF = () => `(() => { const o = '%PDF-1.4\\n1 0 obj\\n<< /Type /Catalog /Pages 2 0 R >>\\nendobj\\n2 0 obj\\n<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>\\nendobj\\n' + [3, 4, 5].map(n => n + ' 0 obj\\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\\nendobj\\n').join('') + 'trailer << /Size 6 /Root 1 0 R >>\\n%%EOF'; return o; })()`;
async function open(page, extra = {}) {
  await start(page); const p = await stored(page, EXAMPLE), pdf = await page.evaluate(PDF());
  const points = [0, 0, 0, 0, 1, 1, 1, 2, 2, 2].map((n, i) => ({ id: 'q' + i, page: n, pt: [0.1 + (i % 4) * 0.2, 0.3] }));
  await page.evaluate(async ([p, pdf, points, extra]) => {
    const blob = new Blob([pdf], { type: 'application/pdf' }); await PP.idb.put('media', { id: 'm', blob, type: blob.type, size: blob.size, name: 'm.pdf', added: Date.now() });
    await PP.idb.put('pieces', { ...p, id: 'pl', title: 'Points', layoutChosen: true, vstate: undefined, split: false, alt: undefined, score: { kind: 'pdf', id: 'm', type: blob.type, name: 'm.pdf', points }, anchors: [0, 2, 4, 6, 8].map(i => ({ t: 1000 + i * 1000, page: points[i].page, pt: points[i].pt, pid: 'q' + i })), ...extra });
    await PP.openPiece('pl');
  }, [p, pdf, points, extra]);
  await expect(page.locator('#score .page')).toHaveCount(3);
  await page.locator('#editBtn').click(); await page.locator('#ctxPointBtn').click(); await inApp(page, '(selPoint = 2, renderDots(), updatePointsHint(), 0)');
}
const menu = page => page.locator('#toolMenu .pl-mi').allTextContents();
const pick = (page, name) => page.locator('#toolMenu .pl-mi', { hasText: name }).first().click();
const sel = page => inApp(page, 'selPoint + 1');
const state = page => inApp(page, `[points().map(q => q.id.slice(1)).join(''), piece.anchors.map(a => a.pid.slice(1)).join('')].join('/')`);

test('the time of the selected point, how many have one, and going through them', { tag: '@key' }, async ({ page }) => {
  await open(page); const b = page.locator('#ptListBtn');
  await expect(b).toHaveAttribute('aria-label', 'Point 3: 0:03.0. 5 of 10 points have a time'); await expect(b).toContainText('0:03.0');
  await inApp(page, 'stepNext()'); expect(await sel(page)).toBe(4);
  await expect(b).toHaveAttribute('aria-label', 'Point 4: No time. 5 of 10 points have a time');
  // Only those with a time.
  await b.click(); expect((await menu(page)).slice(0, 5)).toEqual(['All points (10)', 'With a time (5)', 'Without a time (5)', 'Point 1 · Page 10:01.0', 'Point 2 · Page 1–']);
  await pick(page, 'With a time'); expect((await menu(page)).length).toBe(8); await expect(page.locator('#toolMenu .on')).toHaveText('With a time (5)');
  await pick(page, 'Point 5'); expect(await sel(page)).toBe(5); expect(await inApp(page, 'Math.round(nowMs() / 100)')).toBe(50);
  await inApp(page, 'stepNext()'); expect(await sel(page)).toBe(7); await inApp(page, 'stepPrev()'); await inApp(page, 'stepPrev()'); expect(await sel(page)).toBe(3);
  await b.click(); await pick(page, 'Without a time'); await inApp(page, '(closeToolMenu(), stepNext())'); expect(await sel(page)).toBe(4);
  await inApp(page, '(stepNext(), stepNext(), stepNext(), stepNext())'); expect(await sel(page)).toBe(10);
  await inApp(page, 'stepNext()'); await expect(page.locator('#toast')).toContainText('No later point without a time.'); expect(await sel(page)).toBe(10);
});

test('Clear: the times or the points, on this page, from it on or everywhere; Undo brings them back', { tag: '@key' }, async ({ page }) => {
  await open(page); const c = page.locator('#ctxClearBtn'), all = '0123456789/02468';
  await inApp(page, 'jumpPage(1)'); await expect.poll(() => inApp(page, 'pageInView().n')).toBe(1);
  const items = ['Times on this page (2)', 'Times from this page on (3)', 'All times (5)', 'Points on this page (3)', 'Points from this page on (6)', 'All points (10)'];
  await c.click(); expect(await menu(page)).toEqual(items); await pick(page, items[0]);
  for (const [i, want] of ['0123456789/028', '0123456789/02', '0123456789/', '0123789/028', '0123/02', '/'].entries()) {
    if (i) { await inApp(page, `jumpPage(1)`); await expect.poll(() => inApp(page, 'pageInView().n')).toBe(1); await c.click(); await pick(page, items[i]); }
    expect(await state(page)).toBe(want); await expect(page.locator('#toast')).toContainText('Undo brings');
    if (i === 5) { await expect(c).toBeDisabled(); await expect(page.locator('#ptListBtn')).toBeDisabled(); }
    await page.locator('#ptUndoBtn').click(); expect(await state(page)).toBe(all);
  }
  await page.locator('#ptRedoBtn').click(); expect(await state(page)).toBe('/');
});

test('Clear takes only the points chosen in the list: those without a time, or those with one', { tag: '@key' }, async ({ page }) => {
  await open(page); const c = page.locator('#ctxClearBtn'), list = page.locator('#ptListBtn');
  await list.click(); await pick(page, 'Without a time'); await inApp(page, '(closeToolMenu(), jumpPage(1))'); await expect.poll(() => inApp(page, 'pageInView().n')).toBe(1);
  await c.click(); expect(await menu(page)).toEqual(['Points without a time on this page (1)', 'Points without a time from this page on (3)', 'All points without a time (5)']);
  await pick(page, 'All points without'); expect(await state(page)).toBe('02468/02468');
  await page.locator('#ptUndoBtn').click(); expect(await state(page)).toBe('0123456789/02468');
  // A point another track has a time for stays.
  await inApp(page, `(piece.tracks.push({ id: 'x', name: 'x', times: { sheet: [{ t: 1, pid: 'q1' }] } }), 0)`); await c.click(); await expect(page.locator('#toolMenu')).toContainText('All points without a time (4)'); await inApp(page, '(piece.tracks.pop(), closeToolMenu())');
  await list.click(); await pick(page, 'With a time'); await inApp(page, 'closeToolMenu()'); await c.click(); expect((await menu(page)).length).toBe(6);
  await pick(page, 'All points with a time (5)'); expect((await state(page)).split('/')[0]).toBe('13579');
});

test('clearing the times of points linked to lines of text clears those lines too, also after opening the song again', async ({ page }) => {
  await start(page); await openExample(page); await page.locator('#editBtn').click();
  await inApp(page, `(async () => { if (!isPages()) await switchViews?.(); })()`).catch(() => {});
  const r = await inApp(page, `(() => { const { lv, sv } = viewsOf(piece); return { linked: isLinked(piece), sheet: sv.active, own: ownOnly(viewAnchors(piece, lv)).length }; })()`);
  expect(r.linked).toBe(true); expect(r.sheet).toBe(true); expect(r.own).toBeGreaterThan(3);
  await inApp(page, `(setTab('point'), clearPointTimes(points()), 0)`);
  const left = () => inApp(page, `(() => { const { lv, sv } = viewsOf(piece); return [viewAnchors(piece, sv).filter(a => a.pid).length, ownOnly(viewAnchors(piece, lv)).filter(a => linkedPoint(segOf(a, lyricModel(lv.score))) > 0).length]; })()`);
  expect(await left()).toEqual([0, 0]);
  await inApp(page, 'savePiece(true)'); await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); await openExample(page);
  expect(await left()).toEqual([0, 0]);
});
