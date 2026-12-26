// Importing timings from a file (TIME-2), and timing lines that hold only a bar number (TIME-6).
import { test, expect, EXAMPLE, start, inApp, openSong, stored } from './helpers.mjs';

const lyr = text => ({ kind: 'lyrics', text, breaks: [] });
const pts = ids => ids.map((id, i) => ({ id, page: 0, pt: [0.1 + i / 10, 0.2] }));
const sys = (y, bars) => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars });
const map = over => ({ format: 'practicepro-map', version: 1, id: 'other', title: 'Other song', tracks: [{ id: 'a', name: 'a.mp3', durationMs: 60000 }], score: lyr('One\nTwo\nThree'), anchors: [], ...over });
// A song on the example's audio, with the text in front.
async function open(page, over = {}) {
  await start(page); const p = await stored(page, EXAMPLE);
  await openSong(page, { id: 'mine', title: 'Mine', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [p.tracks[0]], score: lyr('One\nTwo\nThree'), anchors: [], ...over });
  await inApp(page, `(ls.set('offset', 0), offsetMs = 0)`);
}
async function pick(page, json, name = 'x.timings.json') {
  await inApp(page, `importTimesSheet(new File([${JSON.stringify(typeof json === 'string' ? json : JSON.stringify(json))}], '${name}'))`);
}
const go = page => page.locator('#sheetPanel .btn.primary', { hasText: 'Import' }).click();
const times = (page, expr = 'piece.anchors') => inApp(page, `ownOnly(${expr}).map(a => [a.t, a.line ?? a.pid ?? a.page, a.parts || ''])`);

test('Next times lines that hold only a bar number', { tag: '@key' }, async ({ page }) => {
  await open(page, { score: lyr('[Intro]\n[m.1]\n[m.3]\n[m.5]\n[mf]\n\n[Verse 1]\nOne\n[m.9]\nTwo') });
  await page.locator('#editBtn').click(); await page.locator('#recBtn').click();
  for (const t of [2, 4, 6, 8, 10]) { await inApp(page, `(audio.currentTime = ${t}, tick())`); await page.locator('#nextBtn').click(); }
  // The intro's dash (with m.1) started at 0:00; [mf] alone is still passed over.
  expect((await times(page)).map(a => a[1])).toEqual([0, 2, 3, 7, 8, 9]);
  // Without a section above, the first bar line takes the automatic 0:00.
  await inApp(page, 'goLibrary()'); await openSong(page, { ...(await stored(page, 'mine')), id: 'mine2', score: lyr('[m.1]\n[m.3]\nOne'), anchors: [] });
  await page.locator('#editBtn').click();
  expect(await times(page)).toEqual([[0, 0, '']]);
});

test('times from a file go to the lines with the same words, and Undo takes them back', { tag: '@key' }, async ({ page }) => {
  await open(page, { score: lyr('[Verse 1]\n[#1] One\nNew line\nTwo\nThree'), anchors: [{ t: 500, line: 1, ch: 5 }] });
  await page.locator('#editBtn').click();
  await page.evaluate(() => window.__pp('editToolsSheet()'));
  const choose = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'Import timings…' }).click();
  await (await choose).setFiles({ name: 'other.timings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(map({ score: lyr('One\nTwo\nGone\nMissing\nThree'), anchors: [{ t: 1000, line: 0, ch: 0 }, { t: 2000, line: 1, ch: 0, parts: 'TB' }, { t: 3000, line: 2, ch: 0 }, { t: 4000, line: 4, ch: 0 }, { t: 9000, line: -1, ch: 0 }] }))) });
  await expect(page.locator('#itPlan')).toContainText('4 of 5 times fit');
  await go(page);
  const now = [[1000, 1, ''], [2000, 3, 'TB'], [4000, 4, ''], [9000, -1, '']];
  expect(await times(page)).toEqual(now);
  await inApp(page, 'savePiece(true)'); expect((await stored(page, 'mine')).anchors.length).toBe(4);
  await inApp(page, 'undo()'); expect(await times(page)).toEqual([[500, 1, '']]);
});

test('points match by id, else one by one; bars by number', async ({ page }) => {
  const sheet = (ids, y, bars) => ({ kind: 'images', items: [{ id: 'none' + y, name: y + '.png', type: 'image/png' }], points: pts(ids), systems: { 0: [sys(y, bars)] } });
  await open(page, { score: sheet(['q1', 'q2', 'q3'], 0.4, [0, 0.5, 0.7, 1]) });
  const an = ids => ids.map((pid, i) => ({ t: 1000 * (i + 1), page: 0, pt: [0.1 + i / 10, 0.2], pid }));
  await pick(page, map({ score: sheet(['q3', 'x'], 0.1, [0.1, 0.4, 0.9]), anchors: an(['q3', 'x']), bars: [{ t: 5000, page: 0, pt: [0.6, 0.15] }] }));
  await expect(page.locator('#itPlan')).toContainText('1 of 2 times fit'); await go(page);
  expect(await times(page)).toEqual([[1000, 'q3', '']]);
  expect(await inApp(page, 'piece.bars')).toEqual([{ t: 5000, page: 0, pt: [0.6, 0.45] }]);
  await pick(page, map({ score: sheet(['a', 'b', 'c'], 0.1, [0.1, 0.9]), anchors: an(['a', 'b', 'c']) })); await go(page);
  expect(await times(page)).toEqual([[1000, 'q1', ''], [2000, 'q2', ''], [3000, 'q3', '']]);
  expect(await inApp(page, 'piece.bars.length')).toBe(1);   // the file has none: they stay
});

test('a song’s own export comes back unchanged, per track', async ({ page }) => {
  await open(page);
  const p = await stored(page, EXAMPLE);
  await openSong(page, { ...p, id: 'copy', layoutChosen: true });
  const list = `JSON.stringify([liveSets(piece).lyrics, liveSets(piece).sheet].map(l => (l || []).map(a => [a.t, a.line, a.ch, a.pid, a.parts])))`;
  const was = await inApp(page, list), j = await inApp(page, 'JSON.stringify(mapJSON(piece))');
  await inApp(page, `(pushUndoAll(), setLive(piece, {}), deriveLinked(), 0)`);
  await pick(page, j); await go(page);
  expect(await inApp(page, list)).toBe(was);
  // A timing of one track only: chosen in the file.
  await pick(page, map({ tracks: [{ id: 'a', label: 'Alto' }, { id: 'b', label: 'Bass', times: { lyrics: [{ t: 7000, line: 0, ch: 0 }] } }], anchors: [{ t: 1000, line: 0, ch: 0 }] }));
  await expect(page.locator('#itFrom option')).toHaveText(['Alto · 1 time', 'Bass · 1 time']);
});

test('a broken or foreign file changes nothing', async ({ page }) => {
  await open(page, { anchors: [{ t: 500, line: 0, ch: 0 }] });
  const toast = page.locator('#toast');
  for (const [f, says] of [['{', 'Could not open'], ['null', 'not a PracticePro'], [{ format: 'x' }, 'not a PracticePro'], [map(), 'no timings'],
    [map({ score: lyr('x\n'.repeat(4000)), anchors: [{ t: 1, line: 0, ch: 0 }] }), 'too big'],
    [map({ anchors: [{ t: -5, line: 0, ch: 0 }, { t: '9', line: 0, ch: 0 }, { t: 1e12, line: 1, ch: 0 }, { t: 5, line: 0.5, ch: 0 }, null, 7], tracks: 'no', bars: [{ t: 1 }], alt: 3 }), 'no timings']]) {
    await pick(page, f); await expect(toast).toContainText(says); await expect(page.locator('#sheet')).toBeHidden();
  }
  await pick(page, map({ title: '<img src=x onerror=window.bad=1>', score: lyr('Quite\nother words\nhere now\nand more'), anchors: [{ t: 1000, line: 0, ch: 0 }, { t: 9e6, line: 1, ch: 0 }] }));
  await expect(page.locator('#sheetPanel')).toContainText('None of these times fit'); await expect(page.locator('#sheetPanel .btn.primary')).toBeDisabled();
  await expect(page.locator('#sheetPanel')).toContainText('<img src=x'); expect(await page.evaluate(() => window.bad)).toBeUndefined();
  expect(await times(page)).toEqual([[500, 0, '']]);
});
