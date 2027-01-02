// Detection on a faint scan, drawn here as a picture: staff lines broken into pieces, barlines with gaps, and three verses of short
// words close together, with an echo below the lower staff.
import { test, expect, start, inApp } from './helpers.mjs';

const BARS = [0.08, 0.3, 0.52, 0.74, 0.94];
const scan = (faint = true) => `(async () => {
  const W = 1240, H = 1754, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = W; cv.height = H; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000';
  const sp = 12, bars = ${JSON.stringify(BARS)}, line = (y, broken) => { for (let x = bars[0] * W, i = 0; x < bars[4] * W; x += 20, i++) if (!broken || i % 9 < 2) g.fillRect(x, y, 20, 2); };
  const words = (y, at) => { g.font = '17px serif'; for (const x of at) g.fillText('home', x * W, y); };
  for (const top of [300, 800]) {
    const low = top + 200;
    for (let l = 0; l < 5; l++) { line(top + l * sp, false); line(low + l * sp, ${faint}); }
    for (const x of bars) g.fillRect(x * W, top, 2, 200 + 4 * sp + 2);
    for (const y of [top + 24, low + 24]) for (let x = 0.12; x < 0.92; x += 0.073) { g.beginPath(); g.ellipse(x * W, y, 7, 5, 0, 0, 7); g.fill(); g.fillRect(x * W + 6, y - 36, 2, 36); }
    for (let v = 0; v < 3; v++) { words(top + 105 + v * 23, [0.12, 0.19, 0.26, 0.34, 0.41, 0.48, 0.56, 0.63, 0.7, 0.78, 0.85]); words(low + 90 + v * 23, [0.34, 0.41, 0.56, 0.63, 0.78, 0.85]); }
  }
  const blob = await new Promise(r => cv.toBlob(r, 'image/png')), file = { id: 'scan', name: 'scan.png', type: 'image/png' };
  await idb.put('media', { ...file, blob, size: blob.size, added: 1 });
  await idb.put('pieces', { id: 'scan-song', title: 'Scan', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'images', items: [file], points: [] } });
  await openPiece('scan-song'); setMode('sync', true); return 0;
})()`;
const found = page => inApp(page, `(async () => { const r = await imageSystemsOf(0); return r.systems.map(s => [s.length, s[0].edges.length - 1, ...s.map(x => (x.lyr || []).length)].join('/')); })()`);

test('a faint scan: broken staff lines, and all lines of short words', { tag: '@key' }, async ({ page }) => {
  await start(page); await inApp(page, scan()); await expect(page.locator('#score .page img, #score .page canvas').first()).toBeVisible();
  // The strict settings alone miss the lower staves.
  expect(await inApp(page, `(async () => { const g = (await pageGray(0)); return findSystems(g, 0, g.w, DETECT_LEVELS[0]).map(s => s.length); })()`)).toEqual([1, 1]);
  expect(await found(page)).toEqual(['2/4/3/3', '2/4/3/3']);
});

test('after a page is cleaned, Detect reads the new picture', async ({ page }) => {
  await start(page); await inApp(page, scan()); await expect(page.locator('#score .page img, #score .page canvas').first()).toBeVisible();
  expect(await inApp(page, `(async () => { await imageSystemsOf(0); const was = sysCache.size; putFiles(piece.score, filesNow(piece.score), {}); await new Promise(r => setTimeout(r, 0)); return [was > 0, sysCache.size]; })()`)).toEqual([true, 0]);
});

test('each Detect button looks less strictly when tapped again, for the page or only the picked system', { tag: '@key' }, async ({ page }) => {
  await start(page); await inApp(page, scan()); await expect(page.locator('#score .page img, #score .page canvas').first()).toBeVisible();
  const toast = page.locator('#toast'), items = () => page.locator('#toolMenu .pl-mi').allTextContents(), pick = t => page.locator('#toolMenu .pl-mi', { hasText: t }).click();
  const bars = () => inApp(page, 'piece.score.systems[0].map(sy => (sy.bars || []).length - 1)'), words = () => inApp(page, 'piece.score.systems[0].map(sy => lyAll(sy).length)');
  await inApp(page, `setTab('systems')`); await page.locator('#stDetectBtn').click(); await expect.poll(bars).toEqual([4, 4]); expect(await words()).toEqual([6, 6]);
  // Bars: again for the page, then only for the picked system; the other one stays as it is.
  const lose = () => inApp(page, `editSystems(all => { for (const sy of all[0]) sy.bars = [sy.bars[0], sy.bars.at(-1)]; })`);
  await inApp(page, `setTab('bar')`); const bar = page.locator('#barDetectBtn');
  await expect(bar).toHaveText('Detect'); await lose(); await bar.click(); await expect.poll(bars).toEqual([4, 4]); await expect(toast).not.toContainText('looser');
  await expect(bar).toHaveText('Retry'); await bar.click(); await expect(toast).toContainText('try 2 of 3'); await bar.click(); await expect(toast).toContainText('try 3 of 3'); await bar.click(); await expect(toast).not.toContainText('looser'); expect(await bars()).toEqual([4, 4]);
  await lose(); await inApp(page, 'pickBar(0, 1, 0)'); await bar.click(); expect(await items()).toEqual(['This system', 'This page again (page 1)']);
  await pick('This system'); await expect.poll(bars).toEqual([1, 4]);
  await bar.click(); expect((await items())[0]).toBe('This system again'); await pick('This system again'); await expect(toast).toContainText('Found the bars of 1 system'); await expect(toast).toContainText('try 2 of 3');
  // The same from the tools of a picked staff.
  await inApp(page, `(setTab('systems'), stSel = { n: 0, si: 0, k: 0 }, renderStaves())`); await page.locator('.stctx .btn', { hasText: 'Detect bars' }).click(); await expect.poll(bars).toEqual([4, 4]);
  // Lyrics, in the picked line's system.
  await inApp(page, `(editSystems(all => { for (const sy of all[0]) for (const o of [sy, ...sy.staves]) if (o.ly) o.ly.splice(1); }), setTab('lyrics'))`); const was = await words(), ly = page.locator('#lyDetectBtn');
  await inApp(page, `(() => { const k = lyAll(piece.score.systems[0][0])[0].k; stSel = { n: 0, si: 0, k, j: 0 }; renderStaves(); })()`);
  await ly.click(); expect((await items())[0]).toBe('This system'); await pick('This system'); await expect.poll(words).toEqual([6, was[1]]); await expect(toast).toContainText('Found 6 lines of lyrics in this system.');
  // A locked page is left alone.
  await inApp(page, `(toggleLock(0), stSel = null, setTab('bar'), pickBar(0, 1, 0))`); await bar.click(); expect((await items())[0]).toBe('This system (locked)'); await pick('This system'); await expect(toast).toContainText('Page 1 is locked');
});

test('a barline with holes counts when it runs through all staves; one with many holes after another tap', async ({ page }) => {
  const holes = k => scan().replace('g.fillRect(x * W, top, 2, 200 + 4 * sp + 2);', `{ if (x !== bars[2]) { g.fillRect(x * W, top, 2, 200 + 4 * sp + 2); continue; } for (let y = top, i = 0; y < top + 250; y += 4, i++) if (i % ${k}) g.fillRect(x * W, y, 2, Math.min(4, top + 250 - y)); }`);
  const bars = level => inApp(page, `systemsOf(0, 0, undefined, ${level}).then(r => r.systems.map(s => s[0].edges.length - 1))`);
  await start(page); await inApp(page, holes(9)); await expect(page.locator('#score .page img, #score .page canvas').first()).toBeVisible(); expect(await bars(0)).toEqual([4, 4]);
  await inApp(page, holes(4).replaceAll('scan-song', 'scan-song2')); await expect(page.locator('#score .page img, #score .page canvas').first()).toBeVisible(); expect(await bars(0)).toEqual([3, 3]); expect(await bars(2)).toEqual([4, 4]);
});
