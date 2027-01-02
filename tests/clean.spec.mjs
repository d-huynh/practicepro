// Cleaning scans (src/app/21c-clean.ts, scan.js), on pages drawn here: bent staves under a shadow, with a round note at every
// point, and between them a page from notation software. What is placed on the page has to stay on its notes.
import { test, expect, start, inApp, stored } from './helpers.mjs';

// The height of everything on the page is moved by this much (fractions), x from 0 to 1.
const BEND = 'x => 0.022 * Math.sin(Math.PI * x) + 0.012 * x', NOTES = [[0.3, 0.2], [0.72, 0.2], [0.5, 0.5], [0.85, 0.8]];
const setup = (kind, points = true) => `(async () => {
  const bend = ${BEND}, W = 1240, H = 1754, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = W; cv.height = H;
  g.fillStyle = '#e9e2d0'; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = '#1c1a1a';
  const sp = 13, systems = [], mid = [0.2, 0.35, 0.5, 0.65, 0.8], bars = [0.08, 0.3, 0.52, 0.74, 0.94], path = (y, x0 = bars[0], x1 = bars[4]) => { g.beginPath(); for (let i = 0; i <= 60; i++) { const x = x0 + (x1 - x0) * i / 60; g.lineTo(x * W, (y + bend(x)) * H); } g.stroke(); };
  for (const y of mid) {
    g.lineWidth = 2; for (let l = -2; l <= 2; l++) path(y + l * sp / H);
    g.lineWidth = 3; for (const x of bars) { g.beginPath(); g.moveTo(x * W, (y + bend(x)) * H - 2 * sp); g.lineTo(x * W, (y + bend(x)) * H + 2 * sp); g.stroke(); }
    for (let x = 0.12; x < 0.92; x += 0.045) { g.lineWidth = 2.5; g.beginPath(); g.moveTo(x * W, (y + bend(x)) * H); g.lineTo(x * W, (y + bend(x)) * H - 45); g.stroke(); g.beginPath(); g.ellipse(x * W - 6, (y + bend(x)) * H, 8, 6, 0, 0, 7); g.fill(); }
    const h = 6 * sp / H; systems.push({ staves: [{ y: y + 0.02 - h / 2, h, l: [sp / H, 4 * sp / H] }], bars: bars.slice(), ly: [{ y: y + 0.045, h: 0.014, w: [[0.3, 0.36], [0.5, 0.56]] }] });
  }
  for (const [x, y] of ${JSON.stringify(NOTES)}) { g.beginPath(); g.arc(x * W, (y + bend(x)) * H, 17, 0, 7); g.fill(); }
  const sh = g.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(0.5, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
  const jpg = await jpegOf(cv, 0.9); let blob = new Blob([jpg], { type: 'image/jpeg' });
  if ('${kind}' === 'pdf') {
    const L = await loadPdfLib(), d = await L.PDFDocument.create(), c = d.context, pic = c.register(c.stream(jpg, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' })), font = c.register(c.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Times-Roman' }));
    for (const k of [0, 1, 2]) { const p = d.addPage([595, 842]); p.node.normalize(); if (k === 1) { p.node.set(L.PDFName.of('Resources'), c.obj({ Font: { F1: font } })); p.node.set(L.PDFName.of('Contents'), c.register(c.stream('BT /F1 20 Tf 100 400 Td (Sing along) Tj ET'))); } else { const n = p.node.newXObject('S', pic); p.node.set(L.PDFName.of('Contents'), c.register(c.stream('q 595 0 0 842 0 0 cm ' + n + ' Do Q'))); } }
    blob = new Blob([await d.save()], { type: 'application/pdf' });
  }
  const type = blob.type, name = 'scan.' + ('${kind}' === 'pdf' ? 'pdf' : 'jpg'), file = { id: 'scan', name, type }, pages = '${kind}' === 'pdf' ? [0, 2] : [0];
  const pts = pages.flatMap(p => ${JSON.stringify(NOTES)}.map(([x, y], i) => ({ id: 'q' + p + i, page: p, pt: [x, y + bend(x)] })));
  await idb.put('media', { id: 'scan', blob, type, size: blob.size, name, added: 1 });
  await idb.put('pieces', { id: 'clean-song', title: 'Clean', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: ${points} ? pts.map((q, i) => ({ t: i * 1000, page: q.page, pt: q.pt.slice(), pid: q.id })) : [], bars: [{ t: 500, page: 0, pt: [0.3, 0.35 + bend(0.3)] }],
    score: { ...('${kind}' === 'pdf' ? { kind: 'pdf', ...file, pages: 3 } : { kind: 'images', items: [file] }), points: pts, systems: Object.fromEntries(pages.map(p => [p, systems])) } });
  await openPiece('clean-song'); return 0;
})()`;
async function open(page, kind) {
  await start(page); await inApp(page, setup(kind)); await expect(page.locator('#pieceView')).toBeVisible();
  await page.locator('#editBtn').click(); await page.locator('#ctxPageBtn').click(); await page.locator('#ctxCleanBtn').click();
  await expect(page.locator('.clean [role=status]')).toContainText('Flattened along 5 staves', { timeout: 60000 });
}
// Draws page n as it is in the song now. ink: how dark the spots around each point are (1 = black); lines: how far the staff
// boxes' middle lines are from the drawn ones at most, and how far the drawn ones bend, in heights of the page; bars: dark ones.
const look = (page, n = 0) => inApp(page, `(async () => {
  const sc = piece.score, { it, k } = fileAt(sc, ${n}), b = (await idb.get('media', it.id)).blob; let src, doc;
  if (isPdfFile(it)) { doc = await openPdf(b); const p = await doc.getPage(k + 1), v = p.getViewport({ scale: 1 }); src = { page: p, W: v.width, H: v.height }; } else { const img = await imgOf(b); src = { img, W: img.naturalWidth, H: img.naturalHeight }; }
  const cv = await drawPart(src, 0, { l: 0, r: 1, t: 0, b: 1 }, 1600 / src.H), W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data, at = (x, y) => d[(Math.round(y) * W + Math.round(x)) * 4 + 1];
  const ink = sc.points.filter(q => q.page === ${n}).map(q => { let s = 0, m = 0; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { m++; s += at(q.pt[0] * W + x, q.pt[1] * H + y) < 110; } return s / m; });
  // The middle line: where five dark lines stand around y.
  const sys = pageSystems(sc, ${n}), off = [], bend = []; let bars = 0, all = 0;
  for (const sy of sys) { const s = sy.staves[0], [top, h] = staffLines(s, 0.5), ys = [];
    for (const x of [0.15, 0.25, 0.45, 0.6, 0.8, 0.9]) { const l = staffLines(s, x), gap = (l[1] - l[0]) / 4, lean = l[0]; let best = 1e9, where = 0; for (let y = -14; y <= 14; y += 0.5) { let v = 0; for (let i = 0; i < 5; i++) for (const q of [-4, -2, 0, 2, 4]) v += at(x * W + q, (lean + i * gap) * H + y); if (v < best) { best = v; where = y; } } off.push(Math.abs(where) / H); }
    for (const x of sy.bars) { all++; const l = staffLines(s, x), y = (l[0] + l[1]) / 2 * H; let hit = 0; for (let q = -4; q <= 4; q++) if (at(Math.min(W - 1, x * W + q), y + 4) < 130 && at(Math.min(W - 1, x * W + q), y - 4) < 130) hit = 1; bars += hit; } }
  let paper = 0; for (const [x, y] of [[0.03, 0.05], [0.05, 0.9], [0.9, 0.05], [0.5, 0.27]]) paper += at(x * W, y * H) / 4;
  freeCanvas(cv); doc?.destroy(); return { ink: Math.min(...ink), off: Math.max(...off),  bars: bars + ' of ' + all, slant: Math.max(...sys.map(sy => Math.abs(sy.staves[0].sk?.[1] || 0))), paper };
})()`);

test('scanned pages get flat and clean, and everything on them stays on its notes', { tag: '@key' }, async ({ page }) => {
  test.slow(); await open(page, 'pdf'); const before = await look(page), song = await stored(page, 'clean-song'); expect(before.ink).toBe(1); expect(before.paper).toBeLessThan(200);
  await page.getByRole('button', { name: 'All pages' }).click(); await expect(page.locator('#toast')).toContainText('2 pages cleaned', { timeout: 90000 });
  await expect(page.locator('#sheet')).toBeHidden();
  for (const n of [0, 2]) { const r = await look(page, n); expect(r.ink).toBeGreaterThan(0.95); expect(r.off).toBeLessThan(0.0045); expect(r.bars).toBe('25 of 25'); expect(r.slant).toBeLessThan(0.004); expect(r.paper).toBeGreaterThan(250); }
  const p = await stored(page, 'clean-song'); expect(p.score.id).not.toBe('scan'); expect(p.score.orig.id).toBe('scan'); expect(Object.keys(p.score.orig.clean)).toEqual(['0', '2']);
  for (const a of p.anchors) expect(a.pt).toEqual(p.score.points.find(q => q.id === a.pid).pt);
  expect(Math.abs(p.bars[0].pt[1] - song.bars[0].pt[1])).toBeGreaterThan(0.0005);
  // The page that is no scan stays as it is, the scan itself stays on the device and doesn't travel along.
  expect(await inApp(page, `(async () => { const d = await openPdf((await idb.get('media', piece.score.id)).blob), t = (await (await d.getPage(2)).getTextContent()).items.map(t => t.str).join(''); d.destroy(); await sweepOrphans(); return [t, !!(await idb.get('media', 'scan')), JSON.stringify(mapJSON(piece)).includes('"orig"')]; })()`)).toEqual(['Sing along', true, false]);
  await page.locator('#ptUndoBtn').click(); await expect.poll(async () => (await stored(page, 'clean-song')).score.id).toBe('scan');
  const back = await stored(page, 'clean-song'); expect(back.score.orig).toBeUndefined(); expect(back.score.points).toEqual(song.score.points); expect(back.score.systems).toEqual(song.score.systems); expect(Math.abs(back.bars[0].pt[1] - song.bars[0].pt[1])).toBeLessThan(0.0005);
  await page.locator('#ptRedoBtn').click(); await expect.poll(async () => (await stored(page, 'clean-song')).score.id).toBe(p.score.id);
  // Back to the scan from the options: everything returns to where it was, as nearly as it can.
  await page.locator('#ctxCleanBtn').click(); await expect(page.locator('.clean [role=status]')).toContainText('Flattened along', { timeout: 60000 });
  await page.getByRole('button', { name: 'Options', exact: true }).click(); await page.getByRole('button', { name: 'On all pages' }).click(); await expect(page.locator('#toast')).toContainText('as they were scanned');
  const last = await stored(page, 'clean-song'); expect(last.score.id).toBe('scan'); expect(last.score.orig).toBeUndefined();
  for (const [i, q] of last.score.points.entries()) for (const c of [0, 1]) expect(Math.abs(q.pt[c] - song.score.points[i].pt[c])).toBeLessThan(0.001);
});

test('a photo is cleaned with the grid moved by hand, on a cropped page that was turned', async ({ page }) => {
  test.slow(); await open(page, 'photo');
  await page.getByRole('button', { name: 'Adjust by hand' }).click(); const knob = await page.locator('.clpg g').nth(17).boundingBox(), [x, y] = [knob.x + knob.width / 2, knob.y + knob.height / 2];
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 6, { steps: 3 }); await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeEnabled(); await page.getByRole('button', { name: 'Undo', exact: true }).last().click(); await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled();
  await page.locator('.sheet-head button').click();
  // Turned by its crop first, as Auto crop does.
  await inApp(page, `(editCut(cut => { cut[0] = { l: 0.03, r: 0.97, t: 0.05, b: 0.95, a: 1754 / 1240, rot: -1.5, s: [0.08, 0.94], v: 0.2 }; }), 0)`);
  await page.locator('#ctxCleanBtn').click(); await expect(page.locator('.clean [role=status]')).toContainText('Flattened along', { timeout: 60000 });
  await page.getByRole('button', { name: 'Clean up', exact: true }).last().click(); await expect(page.locator('#toast')).toContainText('1 page cleaned', { timeout: 60000 });
  const r = await look(page), p = await stored(page, 'clean-song'), c = p.score.cut[0]; expect(r.ink).toBeGreaterThan(0.95); expect(r.bars).toBe('25 of 25'); expect(r.off).toBeLessThan(0.0045);
  expect(p.score.items[0].type).toBe('image/jpeg'); expect(p.score.items[0].orig.id).toBe('scan'); expect(c.rot).toBeUndefined(); expect(Math.abs(c.s[0] - p.score.systems[0][2].bars[0])).toBeLessThan(0.006);
});

test('everything fits on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 }); await open(page, 'pdf');
  for (const sel of ['.clbar', '.clbar.foot']) expect(await page.locator(sel).first().evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  const stage = await page.locator('.clstage').boundingBox(); expect(stage.height).toBeGreaterThan(470);
  await page.getByRole('button', { name: 'Adjust by hand' }).click(); await expect(page.locator('.clpg g')).toHaveCount(35); const [k, pg] = [await page.locator('.clpg g').nth(17).boundingBox(), await page.locator('.clbox.a .clpg').boundingBox()]; expect(Math.abs(k.x + k.width / 2 - pg.x - pg.width / 2)).toBeLessThan(25);
 
  expect(await page.locator('.clbar').first().evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

// scan-steps.html: a page for finding out why a scan doesn't get clean. It reads the songs of the app and changes nothing.
const dots = page => page.evaluate(() => { const c = [...document.querySelectorAll('.pg canvas')].filter(c => getComputedStyle(c).visibility === 'visible').at(0), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 404) s = (s * 31 + d[i] + d[i + 1]) | 0; return s; });
// It is made for a computer: a large window and a mouse, also in Safari's engine.
test.describe('on a computer', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false });
  test('the steps of the cleaning show one after the other, in the same place', async ({ page }) => {
    test.slow(); await start(page); await inApp(page, setup('pdf')); const before = JSON.stringify(await stored(page, 'clean-song'));
    await page.goto('scan-steps.html?song=clean-song&page=1'); const say = page.locator('#say'), steps = page.locator('#steps button');
    await expect(steps).toHaveCount(12, { timeout: 60000 }); await expect(say).toContainText('1240 × 175'); await expect(page.locator('#busy')).toBeHidden(); await expect(page.locator('#pn')).toHaveText('1 / 3');
    await page.getByRole('button', { name: 'Instant' }).click(); const seen = new Set();
    for (let i = 0; i < 12; i++) { await steps.nth(i).click(); await expect(steps.nth(i)).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('#busy')).toBeHidden({ timeout: 20000 }); await expect(page.locator('.pg canvas')).toHaveCount(1); seen.add(await dots(page)); }
    expect(seen.size).toBeGreaterThan(10); await steps.nth(4).click(); await expect(say).toContainText('5 staves');
    // Hold: the original, or the step before; letting go brings the step back.
    await expect(page.locator('#busy')).toBeHidden(); const own = await dots(page); await page.mouse.move(500, 300); await page.mouse.down(); await expect(page.locator('#tag')).toHaveText('Scan'); expect(await dots(page)).not.toBe(own); await page.mouse.up(); await expect(page.locator('#tag')).toBeHidden(); expect(await dots(page)).toBe(own);
    await page.getByRole('button', { name: 'Step before' }).click(); await page.mouse.move(500, 300); await page.mouse.down(); await expect(page.locator('#tag')).toHaveText('Ink'); await page.mouse.up();
    // Zoomed in, the next step shows the same place. At full size a swipe goes to the next step.
    await page.mouse.wheel(0, -900); const at = () => page.locator('.pg canvas').first().evaluate(c => { const r = c.getBoundingClientRect(); return [(500 - r.left) / r.width, (300 - r.top) / r.height, r.width]; });
    const a = await at(); expect(a[2]).toBeGreaterThan(1200); await page.keyboard.press('ArrowRight'); await expect(say).toContainText('Most bent'); await expect(page.locator('#busy')).toBeHidden(); const b = await at(); for (const i of [0, 1]) expect(Math.abs(a[i] - b[i])).toBeLessThan(0.01);
    // A drag moves a line over the page: the old step on one side, the next on the other, both in the same place.
    await page.mouse.dblclick(500, 300); await page.getByRole('button', { name: 'Wipe' }).click(); const line = page.locator('#line'), pg = page.locator('.pg'), places = () => page.locator('.pg canvas').evaluateAll(l => l.map(c => Math.round(c.getBoundingClientRect().left)));
    const drag = async to => { await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(to, 300, { steps: 4 }); await expect(line).toBeVisible(); await expect(pg).toHaveCount(2); }; await drag(610);
    const x1 = (await line.boundingBox()).x, where = await places(); expect(Math.abs(where[0] - where[1])).toBeLessThan(2); await page.mouse.move(590, 300); expect((await line.boundingBox()).x).toBeLessThan(x1 - 10);
    await page.mouse.move(632, 300, { steps: 3 }); await page.mouse.up(); await expect(pg).toHaveCount(1); await expect(line).toBeHidden(); await expect(say).toContainText('Most bent');
    await drag(480); await page.mouse.up(); await expect(say).toContainText('how near the paper was'); await expect(pg).toHaveCount(1); await expect(line).toBeHidden();
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await expect(say).toContainText('Most bent'); await expect(pg).toHaveCount(1); await expect(line).toBeHidden(); expect(await pg.evaluate(d => d.style.clipPath)).toBe('');
    await page.locator('#nx').click(); await expect(page.locator('#pn')).toHaveText('2 / 3'); await expect(steps).toHaveCount(12, { timeout: 60000 });
    await page.setViewportSize({ width: 360, height: 640 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360); expect((await page.locator('#stage').boundingBox()).height).toBeGreaterThan(400);
    await page.goto('./'); await page.waitForFunction(() => window.PPBoot?.started()); expect(JSON.stringify(await stored(page, 'clean-song'))).toBe(before);
  });
});
test('without the app\'s songs the steps page says so and makes no database', async ({ page }) => {
  await page.goto('scan-steps.html'); await expect(page.locator('#say')).toContainText('no songs in this browser'); expect(await page.evaluate(async () => (await indexedDB.databases?.())?.length || 0)).toBe(0);
});
