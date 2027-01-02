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
