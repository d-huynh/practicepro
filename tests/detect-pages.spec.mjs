// Detect and Clear for this page, from this page on or the unlocked pages, on the Systems, Bar and Lyrics tabs; Lyrics › Detect
// changes only the lyrics boxes, also on locked pages. On a score drawn here: a sung staff above a piano, two systems a page.
import { test, expect, start, inApp } from './helpers.mjs';

function pdf(pages) {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`), text = (x, y, s) => out.push(`BT /F1 11 Tf ${x} ${y} Td (${s}) Tj ET`);
  for (let k = 0; k < 2; k++) {
    const top = 720 - k * 330, tops = [top, top - 100, top - 170];
    for (const y of tops) for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    line(60, tops[2] - 24, 60, top); for (const x of [200, 380, 550]) { line(x, top - 24, x, top); line(x, tops[2] - 24, x, tops[1]); }
    ['Sing', 'happy', 'days', 'light', 'they', 'day', 'my', 'glory'].forEach((w, i) => text(85 + i * 57, top - 46, w));
  }
  const body = out.join('\n'), page = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 3 0 R /Resources << /Font << /F1 4 0 R >> >> >>';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${i + 5} 0 R`).join(' ')}] /Count ${pages} >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>', ...Array(pages).fill(page)];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, tab, { pages = 3, detect = true } = {}) {
  await start(page);
  await page.evaluate(async s => { const blob = new Blob([s], { type: 'application/pdf' }); await PP.idb.put('media', { id: 'm', blob, type: blob.type, size: blob.size, name: 'm.pdf', added: Date.now() }); await PP.idb.put('pieces', { id: 'm-song', title: 'M', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'm', type: blob.type, name: 'm.pdf', points: [{ id: 'q1', page: 0, pt: [0.3, 0.2] }] } }); await PP.openPiece('m-song'); }, pdf(pages));
  await expect(page.locator('#score .page')).toHaveCount(pages); await expect(page.locator('#score .page canvas').first()).toBeVisible(); await inApp(page, `setMode('sync', true)`);
  if (detect) await inApp(page, `detectStaves(pageNums(), false)`);
  await inApp(page, `setTab('${tab}')`);
}
const menu = page => page.locator('#toolMenu .pl-mi').allTextContents();
const pick = (page, name) => page.locator('#toolMenu .pl-mi', { hasText: new RegExp('^' + name.replace(/[()]/g, '\\$&')) }).click();
// The menu listens for Escape a moment after it opened.
const close = page => expect(async () => { await page.keyboard.press('Escape'); await expect(page.locator('#toolMenu')).toHaveCount(0, { timeout: 300 }); }).toPass();
const view = async (page, n) => { await inApp(page, `jumpPage(${n})`); await expect.poll(() => inApp(page, 'pageInView().n')).toBe(n); };
// Per page: systems, bars and lyrics boxes.
const sum = page => inApp(page, `pageNums().map(n => { const l = pageSystems(piece.score, n); return [l.length, l.reduce((s, y) => s + Math.max(0, (y.bars?.length || 0) - 1), 0), l.reduce((s, y) => s + lyAll(y).length, 0)].join('/'); })`);
const systems = page => inApp(page, 'JSON.stringify(piece.score.systems || {})');
const FULL = '2/6/2', NONE = '0/0/0';

test('Systems › Detect: this page, from this page on or unlocked pages, with how many pages', { tag: '@key' }, async ({ page }) => {
  await open(page, 'systems', { detect: false });
  await page.locator('#stDetectBtn').click(); expect(await menu(page)).toEqual(['This page (page 1)', 'From this page on (3 pages)', 'Unlocked pages (3)']); await close(page);
  // The message counts the pages while they are read, then says what was found.
  await page.evaluate(() => { window.said = []; new MutationObserver(() => said.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'), { childList: true }); });
  await page.locator('#stDetectBtn').click(); await pick(page, 'Unlocked pages'); await expect(page.locator('#toast')).toContainText('Staves found on 3 of 3 pages');
  expect((await page.evaluate(() => said)).slice(0, 3)).toEqual([1, 2, 3].map(n => `Detecting… page ${n} of 3`));
  await page.locator('#ptUndoBtn').click(); expect(await sum(page)).toEqual([NONE, NONE, NONE]);
  await inApp(page, 'toggleLock(2)'); await view(page, 1);
  await page.locator('#stDetectBtn').click(); expect(await menu(page)).toEqual(['This page (page 2)', 'From this page on (1 page)', 'Unlocked pages (2)']);
  await pick(page, 'From this page on'); await expect.poll(() => sum(page)).toEqual([NONE, FULL, NONE]);
  await view(page, 2); await page.locator('#stDetectBtn').click();
  expect(await menu(page)).toEqual(['This page (locked)', 'From this page on (all locked)', 'Unlocked pages (2)']);
  await pick(page, 'This page'); await expect(page.locator('#toast')).toContainText('Page 3 is locked');
  await page.locator('#stDetectBtn').click(); await pick(page, 'Unlocked pages'); await expect.poll(() => sum(page)).toEqual([FULL, FULL, NONE]);
});

test('Lyrics › Detect finds only the lyrics boxes, on locked pages when ticked, and keeps what was set by hand', { tag: '@key' }, async ({ page }) => {
  await open(page, 'lyrics');
  // Staves moved by hand, a voice and a box by hand; the other boxes are lost.
  await inApp(page, `editSystems(all => { const [a, b] = all[1]; a.staves[0].p = 'S'; a.staves[1].h -= 0.01; const l = lyAll(a)[0].l; l.ps = 'TB'; l.w = [[0.2, 0.3]]; for (const o of [b, ...b.staves]) delete o.ly;
    b.staves[0].ly = [{ y: b.staves[0].y + b.staves[0].h - 0.012, h: 0.01, hand: 1, x0: 0.7, x1: 0.8 }]; for (const sy of all[2]) for (const o of [sy, ...sy.staves]) delete o.ly; })`);
  await inApp(page, 'toggleLock(1)');
  const bare = () => inApp(page, `JSON.stringify(Object.values(piece.score.systems).map(l => l.map(({ ly, ...sy }) => ({ ...sy, staves: sy.staves.map(({ ly, ...s }) => s) }))))`), was = await bare(), before = await systems(page);
  const locked = () => inApp(page, 'JSON.stringify(piece.score.systems[1])'), l1 = await locked(), owner = await inApp(page, 'lyAll(piece.score.systems[1][0])[0].k');
  await view(page, 1); await page.locator('#lyDetectBtn').click();
  expect(await menu(page)).toEqual(['This page (locked)', 'From this page on (1 page)', 'Unlocked pages (2)', 'Locked pages too']);
  await pick(page, 'This page'); await expect(page.locator('#toast')).toContainText('tick “Locked pages too”');
  await page.locator('#lyDetectBtn').click(); await pick(page, 'Unlocked pages');
  await expect.poll(() => sum(page)).toEqual([FULL, FULL, FULL]); expect(await locked()).toBe(l1); expect(await bare()).toBe(was);
  await page.locator('#ptUndoBtn').click(); expect(await systems(page)).toBe(before);
  await page.locator('#lyDetectBtn').click(); await pick(page, 'Locked pages too');
  expect(await menu(page)).toEqual(['This page (page 2)', 'From this page on (2 pages)', 'All pages (3)', 'Locked pages too']);
  await pick(page, 'This page'); await expect(page.locator('#toast')).toContainText('lines of lyrics on this page');
  expect(await bare()).toBe(was); expect(await inApp(page, 'pageLocked(1)')).toBe(true);
  const got = await inApp(page, `piece.score.systems[1].map(sy => lyAll(sy).map(o => [o.k, o.l.ps || '', o.l.w?.length || 0, !!o.l.hand]))`);
  expect(got[0]).toEqual([[owner, 'TB', 8, false]]); expect(got[1].some(l => l[2] === 8)).toBe(true); expect(got[1].some(l => l[3])).toBe(true);
  // Off again the next time.
  await page.locator('#lyDetectBtn').click(); expect((await menu(page))[0]).toBe('This page (locked)');
});

test('Bar › Detect has the same choices, and one Undo for all pages', async ({ page }) => {
  await open(page, 'bar');
  await inApp(page, `editSystems(all => { for (const n in all) for (const sy of all[n]) delete sy.bars; })`); await inApp(page, 'toggleLock(1)');
  await page.locator('#barDetectBtn').click(); expect(await menu(page)).toEqual(['This page (page 1)', 'From this page on (2 pages)', 'Unlocked pages (2)']);
  await pick(page, 'Unlocked pages'); await expect.poll(() => sum(page)).toEqual([FULL, '2/0/2', FULL]);
  await page.locator('#ptUndoBtn').click(); expect(await sum(page)).toEqual(['2/0/2', '2/0/2', '2/0/2']);
  // The locked page in view still goes with a second tap.
  await view(page, 1); await page.locator('#barDetectBtn').click(); await pick(page, 'This page (locked)');
  await expect(page.locator('#barDetectBtn')).toHaveClass(/armed/); await page.locator('#barDetectBtn').click(); await expect.poll(async () => (await sum(page))[1]).toBe(FULL);
});

test('Clear takes away what the tab shows on the chosen pages, in one step', { tag: '@key' }, async ({ page }) => {
  await open(page, 'lyrics'); const all = await systems(page), clear = page.locator('#ctxClearBtn');
  await inApp(page, 'toggleLock(2)');
  await clear.click(); expect(await menu(page)).toEqual(['This page (page 1)', 'From this page on (2 pages)', 'Unlocked pages (2)']);
  await pick(page, 'Unlocked pages'); expect(await sum(page)).toEqual(['2/6/0', '2/6/0', FULL]);
  await clear.click(); expect(await menu(page)).toEqual(['This page (nothing to clear)', 'From this page on (nothing to clear)', 'Unlocked pages (0)']);
  await close(page); await page.locator('#ptUndoBtn').click(); expect(await systems(page)).toBe(all);
  await inApp(page, `setTab('bar')`); await clear.click(); await pick(page, 'This page'); expect(await sum(page)).toEqual(['2/0/2', FULL, FULL]);
  await page.locator('#ptUndoBtn').click(); expect(await systems(page)).toBe(all);
  await inApp(page, `setTab('systems')`); await clear.click(); await pick(page, 'From this page on'); expect(await sum(page)).toEqual([NONE, NONE, FULL]);
  await expect(page.locator('#toast')).toContainText('Cleared 2 pages'); expect(await inApp(page, 'points().length')).toBe(1);
  await page.locator('#ptUndoBtn').click(); expect(await systems(page)).toBe(all);
});

test('On a cleared page staves, bars and lyrics boxes can be made by hand, and Clear leaves them', async ({ page }) => {
  await open(page, 'systems', { pages: 1 });
  await page.locator('#ctxClearBtn').click(); expect(await menu(page)).toEqual(['This page (page 1)']); await pick(page, 'This page'); expect(await sum(page)).toEqual([NONE]);
  await page.locator('#stAddBtn').click(); expect(await sum(page)).toEqual(['1/0/0']);
  await inApp(page, `setTab('bar')`); const at = async (fx, code) => { const b = await page.locator('#score .page').boundingBox(), y = await inApp(page, code); await page.mouse.click(b.x + b.width * fx, b.y + b.height * y); };
  await at(0.5, `(s => s.y + s.h / 2)(piece.score.systems[0][0].staves[0])`); await page.getByRole('button', { name: 'Add bars by hand' }).click(); expect(await sum(page)).toEqual(['1/1/0']);
  await inApp(page, `setTab('lyrics')`); await page.locator('#lyDrawBtn').click(); await pick(page, '1 line'); await at(0.5, `(s => s.y + s.h - 0.01)(piece.score.systems[0][0].staves[0])`);
  await expect.poll(() => sum(page)).toEqual(['1/1/1']); await page.waitForTimeout(500);
  for (const tab of ['lyrics', 'bar', 'systems']) { await inApp(page, `setTab('${tab}')`); await page.locator('#ctxClearBtn').click(); expect(await menu(page)).toEqual(['This page (nothing to clear)']); await pick(page, 'This page'); await expect(page.locator('#toast')).toContainText('Nothing to clear'); }
  expect(await sum(page)).toEqual(['1/1/1']);
});
