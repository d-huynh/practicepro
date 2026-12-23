import { test, expect, start, inApp, openSong, openExample, stored, song, EXAMPLE } from './helpers.mjs';

// The PDF and the text editor side by side: one tap selects in the other editor, and sections are started from PDF points.
const T = `[Verse 1]
one two
[TB] three
four

[Chorus]
five
six`;
const pt = (i, x = 0.1 + 0.1 * i) => ({ id: 'q' + i, page: 0, pt: [x, 0.2] });
async function open(page, over = {}, pts = 6) {
  await start(page); const ex = await stored(page, EXAMPLE);
  const { points, systems, ...score } = ex.score;
  await openSong(page, song({ tracks: [ex.tracks[0]], split: true, anchors: [], score: { ...score, points: Array.from({ length: pts }, (_, i) => pt(i)) }, alt: { score: { kind: 'lyrics', text: T, breaks: [[1, 4]] }, anchors: [] }, ...over }));
  await page.locator('#editBtn').click();
}
const text = page => inApp(page, 'viewsOf(piece).lv?.score.text');
// Which point each line of the text stands on: "words>point".
const onPoints = page => inApp(page, `(() => { const { lv, sv } = viewsOf(piece), md = lyricModel(lv.score), mp = linkMaps(sv, lv.score, md); return md.segs.filter(s => !s.fin).map(s => s.text + '>' + (mp.segPt[s.index] + 1)); })()`);
const section = async (page, k, name) => { await inApp(page, `(setPtEdit(true), selPoint = ${k - 1}, renderDots(), updatePointsHint())`); await page.locator('#ptSecBtn').click(); await page.getByRole('menuitem', { name, exact: true }).click(); };
// Taps in the other editor and waits until the app has finished switching: vsOrient is set again once both views are redrawn.
const switchBy = async (page, tap) => {
  await inApp(page, 'void (vsOrient = null)'); await tap();
  await expect.poll(() => inApp(page, '!!vsOrient')).toBe(true); await inApp(page, 'compReady.then(() => {})');
};
const undo = page => page.locator('#ptUndoBtn').click(), redo = page => page.locator('#ptRedoBtn').click();

test.describe('a new section from a point', () => {
  test('on a line’s point: the label goes above that line', async ({ page }) => {
    await open(page); const was = await onPoints(page);
    await section(page, 3, 'Bridge');
    await expect(page.locator('#toast')).toContainText('Bridge starts at point 3');
    expect(await text(page)).toBe(T.replace('[TB] three', '\n[Bridge]\n[TB] three')); expect(await onPoints(page)).toEqual(was);
    await undo(page); expect(await text(page)).toBe(T); expect(await onPoints(page)).toEqual(was);
    await redo(page); expect(await text(page)).toContain('[Bridge]'); await undo(page);
    // inside a line, at its soft break
    await section(page, 2, 'Bridge'); expect(await text(page)).toBe(T.replace('one two', 'one\n\n[Bridge]\ntwo')); expect(await onPoints(page)).toEqual(was);
  });
  test('after the last line, and on songs without text', async ({ page }) => {
    await open(page, {}, 9); const was = await onPoints(page);
    await section(page, 9, 'Outro'); expect(await text(page)).toBe(T + '\n\n[Outro]'); expect(await onPoints(page)).toEqual([...was, 'Outro>9']);
    // before it, though it was made later: song order, and a verse takes the next free number. Until it has words it shows
    // those of verse 1; the words typed into it start on its point
    await section(page, 8, 'Verse 2'); expect(await text(page)).toBe(T + '\n\n[Verse 2]\n\n[Outro]'); expect(await onPoints(page)).toEqual([...was, 'one>8', 'two>0', 'three>0', 'four>0', 'Outro>9']);
    await undo(page);
    // a chorus again: its copied words stand on the points from there
    await section(page, 7, 'Chorus'); expect(await onPoints(page)).toEqual([...was, 'five>7', 'six>8', 'Outro>9']);
    await inApp(page, 'savePiece(true)'); await inApp(page, `PP.openPiece('test-song')`); expect(await onPoints(page)).toEqual([...was, 'five>7', 'six>8', 'Outro>9']);
  });
  test('copied lines take points that are added later, typed words keep the start', async ({ page }) => {
    await open(page, {}, 7); const was = await onPoints(page);
    await section(page, 7, 'Verse 2'); expect(await onPoints(page)).toEqual([...was, 'one>7', 'two>0', 'three>0', 'four>0']);
    await inApp(page, `editPoints(l => l.push({ id: 'n1', page: 0, pt: [0.9, 0.3] }))`); expect(await onPoints(page)).toEqual([...was, 'one>7', 'two>8', 'three>0', 'four>0']);
    await inApp(page, `editPoints(l => l.unshift({ id: 'n2', page: 0, pt: [0.1, 0.1] }))`); expect((await onPoints(page)).slice(-4)).toEqual(['one>8', 'two>9', 'three>0', 'four>0']);
    await switchBy(page, () => page.locator('#comp .sect', { hasText: 'Verse 2' }).click());
    await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('new words', { delay: 30 }); await inApp(page, 'commitLyricEdits()');
    expect((await onPoints(page)).at(-1)).toBe('new words>8');
  });
  test('the text beside the PDF shows the new numbers at once', async ({ page }) => {
    await open(page, {}, 3); const col = () => page.locator('#comp .gpt').allTextContents();
    expect((await col()).slice(0, 4)).toEqual(['1', '2', '3', '–']);
    await inApp(page, `editPoints(l => l.push({ id: 'n1', page: 0, pt: [0.9, 0.3] }))`); expect((await col()).slice(0, 5)).toEqual(['1', '2', '3', '4', '–']);
    await inApp(page, `$('#ptUndoBtn').onclick()`); expect((await col()).slice(0, 4)).toEqual(['1', '2', '3', '–']);
  });
  test('a song without text gets one, and Undo takes it away', async ({ page }) => {
    await open(page, { alt: null, split: false });
    await section(page, 2, 'Intro'); expect(await text(page)).toBe('[Intro]'); await expect(page.locator('#cpane')).toBeVisible(); expect(await onPoints(page)).toEqual(['Intro>2']);
    await section(page, 5, 'Verse 1'); expect(await onPoints(page)).toEqual(['Intro>2', 'Verse 1>5']);
    await section(page, 1, 'Bridge'); expect(await onPoints(page)).toEqual(['Bridge>1', 'Intro>2', 'Verse 1>5']);
    await undo(page); await undo(page); await undo(page); expect(await text(page)).toBeFalsy(); await expect(page.locator('#cpane')).toBeHidden();
    await redo(page); expect(await onPoints(page)).toEqual(['Intro>2']);
  });
  test('a timed song keeps every time on its line', async ({ page }) => {
    const alt = { score: { kind: 'lyrics', text: T, breaks: [[1, 4]] }, anchors: [{ t: 1000, line: 1, ch: 0 }, { t: 3000, line: 2, ch: 5 }, { t: 4000, line: 3, ch: 0 }, { t: 5000, line: 6, ch: 0 }] };
    await open(page, { alt });
    const times = () => inApp(page, `(md => ownOnly(piece.alt.anchors).map(a => (md.segs[segOf(a, md)] || {}).text + ' ' + a.t))(lyricModel(piece.alt.score))`), was = await times(), at = await onPoints(page);
    await section(page, 1, 'Intro'); expect(await times()).toEqual(was); expect(await onPoints(page)).toEqual(['Intro>1', ...at]);
    await section(page, 5, 'Bridge'); expect(await times()).toEqual(was); expect(await onPoints(page)).toEqual(['Intro>1', ...at.slice(0, 4), 'Bridge>5', ...at.slice(4)]);
    await undo(page); await undo(page); expect(await times()).toEqual(was); expect(await text(page)).toBe(T);
  });
});

test.describe('one tap in the other editor', () => {
  const words = (page, s) => page.locator('#comp .seg, #comp .w', { hasText: s }).first();
  test('puts the caret where the words were tapped', async ({ page }) => {
    await open(page);
    await switchBy(page, () => words(page, 'four').click());
    await expect.poll(() => inApp(page, `isLyrics() && scoreEl.isContentEditable && !!caretSpot()`)).toBe(true);
    await page.keyboard.type('X'); await inApp(page, 'commitLyricEdits()');
    expect((await text(page)).split('\n')[3]).toMatch(/^f?o?u?r?X?/); expect((await text(page)).split('\n')[3].replace('X', '')).toBe('four'); expect(await text(page)).toContain('X');
  });
  test('opens the time or the point that was tapped', async ({ page }) => {
    await open(page);
    await switchBy(page, () => page.locator('#comp .gpt').nth(2).click());
    await expect(page.locator('.ppop')).toContainText('Point 3');
  });
  test('selects the PDF point that was tapped', async ({ page }) => {
    await open(page); await switchBy(page, () => words(page, 'four').click()); expect(await inApp(page, 'isLyrics()')).toBe(true);
    const b = await page.locator('#comp .pnum[data-q="1"]').boundingBox();
    await switchBy(page, () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2));
    await expect(page.locator('#score .pnum.sel')).toHaveText('2'); await expect(page.locator('#ptSecBtn')).toBeEnabled();
    expect(await inApp(page, 'points().length')).toBe(6);
    // a tap beside the points only switches
    await switchBy(page, () => words(page, 'four').click()); expect(await inApp(page, 'isLyrics()')).toBe(true);
    const pane = await page.locator('#compMain').boundingBox(); await switchBy(page, () => page.mouse.click(pane.x + pane.width / 2, pane.y + pane.height - 12));
    expect(await inApp(page, 'isPages()')).toBe(true); expect(await inApp(page, 'points().length')).toBe(6);
  });
});
