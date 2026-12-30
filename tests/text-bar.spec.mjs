// The text editor's toolbar: Join, Undo and Redo of text and times (src/app/19c-text-bar.ts).
import { test, expect, start, inApp, openSong, stored, song } from './helpers.mjs';

const TEXT = '[Verse 1]\n[A] Another [#15] hero,\n[B] oh nah\n[A] another [#16] mindless | crime.\n[B] hold the line\n[A] last one\n\n[Chorus]\n[A] Refrain';
async function edit(page, text = TEXT, anchors = []) {
  await start(page); await openSong(page, song({ score: { kind: 'lyrics', text, breaks: [] }, anchors })); await page.locator('#editBtn').click();
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true'); await expect(page.locator('#txBar')).toBeVisible();
}
const caret = (page, find, off) => page.evaluate(([f, o]) => {
  const root = document.querySelector('#score'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); root.focus({ preventScroll: true });
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(f); if (i >= 0) return getSelection().collapse(n, i + o); }
}, [find, off]);
const text = async page => (await stored(page, 'test-song')).score.text;
const is = (page, t) => expect.poll(() => text(page)).toBe(t);
const shown = page => inApp(page, `readEditedLines().map(l => l.raw).join('\\n')`);

test('Ctrl+J joins the next line of the same voice, over lines of other voices', { tag: '@key' }, async ({ page }) => {
  const t = [{ t: 1000, line: 1, ch: 4 }, { t: 2000, line: 2, ch: 4 }, { t: 3000, line: 3, ch: 4 }, { t: 4000, line: 5, ch: 4 }];
  await edit(page, TEXT.replace(' | ', ' '), t); await caret(page, 'hero', 1); await page.keyboard.press('ControlOrMeta+j');
  const one = '[Verse 1]\n[A] Another [#15] hero, another [#16] mindless crime.\n[B] oh nah\n[B] hold the line\n[A] last one\n\n[Chorus]\n[A] Refrain';
  await is(page, one);
  const own = async () => (await stored(page, 'test-song')).anchors.filter(a => a.t && !a.via).map(a => [a.t, a.line]);
  expect(await own()).toEqual([[1000, 1], [2000, 2], [4000, 4]]);
  await page.keyboard.type('X'); expect(await shown(page)).toContain('hero,X another');   // the caret stands where the lines meet
  await page.keyboard.press('ControlOrMeta+z'); await page.keyboard.press('ControlOrMeta+z');
  await is(page, TEXT.replace(' | ', ' ')); expect(await own()).toEqual(t.map(a => [a.t, a.line]));
  await page.keyboard.press('ControlOrMeta+y'); await is(page, one);
  // The other button, as on a phone; then nothing is left in this section.
  await page.locator('#txJoinBtn').click(); await is(page, one.replace('crime.', 'crime. last one').replace('\n[A] last one', ''));
  await page.locator('#txJoinBtn').click(); await expect(page.locator('#toast')).toContainText('no later line of the same voice');
});

test('joining keeps breaks inside the line and takes a soft break away', async ({ page }) => {
  await edit(page, '[A] one\n[B] two\n[A] three |\nfour\n[B] five'); await caret(page, 'one', 1); await page.keyboard.press('ControlOrMeta+j');
  await is(page, '[A] one three |\nfour\n[B] two\n[B] five');
  await page.keyboard.press('ControlOrMeta+j'); await is(page, '[A] one three four\n[B] two\n[B] five');
});

test('Undo takes typing back word by word, then splits and joins, and Redo brings them again', { tag: '@key' }, async ({ page }) => {
  await edit(page, '[A] one two\n[B] three', [{ t: 5000, line: 1, ch: 4 }]); await caret(page, 'two', 3);
  await page.keyboard.type(' red green'); await page.keyboard.press('ControlOrMeta+z');
  await is(page, '[A] one two red\n[B] three');
  await page.keyboard.type(' blue'); await caret(page, 'one two', 4); await page.locator('#txSplitBtn').click(); await is(page, '[A] one\n[A] two red blue\n[B] three');
  await page.keyboard.press('ControlOrMeta+j'); await expect(page.locator('#toast')).toContainText('no later line');
  await page.locator('#txUndoBtn').click(); await is(page, '[A] one two red blue\n[B] three');
  await page.keyboard.press('ControlOrMeta+z'); await is(page, '[A] one two red\n[B] three');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  await is(page, '[A] one two\n[B] three'); expect((await stored(page, 'test-song')).anchors.find(a => a.t === 5000)).toMatchObject({ line: 1, ch: 4 });
  await expect(page.locator('#txUndoBtn')).toBeDisabled();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+Shift+z');
  await is(page, '[A] one\n[A] two red blue\n[B] three'); await expect(page.locator('#txRedoBtn')).toBeDisabled();
});

test('Undo puts text and time changes back in the order they were made', async ({ page }) => {
  await edit(page, '[A] one two\n[B] three', [{ t: 5000, line: 1, ch: 4 }]);
  await inApp(page, `(pushUndo(), piece.anchors.find(a => a.t === 5000).t = 6000, savePiece(), 0)`);
  await caret(page, 'three', 5); await page.keyboard.type(' four'); await caret(page, 'one', 1);
  await is(page, '[A] one two\n[B] three four');
  const t = async () => (await stored(page, 'test-song')).anchors.filter(a => a.line === 1).map(a => a.t);
  await page.keyboard.press('ControlOrMeta+z'); await is(page, '[A] one two\n[B] three'); expect(await t()).toEqual([6000]);
  await page.keyboard.press('ControlOrMeta+z'); await expect.poll(t).toEqual([5000]);
});

test('the view with the codes: Join, Split and Undo', async ({ page }) => {
  await edit(page, TEXT, [{ t: 1000, line: 1, ch: 4 }, { t: 3000, line: 3, ch: 4 }]); await page.locator('#rawBtn').click();
  const ta = page.locator('.rawta'), was = await ta.inputValue();
  await ta.evaluate(el => { el.focus(); const i = el.value.indexOf('hero'); el.setSelectionRange(i, i); });
  await page.keyboard.press('ControlOrMeta+j');
  await expect(ta).toHaveValue(/\[A\] Another \[#15\] hero, another \[#16\] mindless \| crime\.\n\[B\] oh nah\n\[B\] hold/);
  await page.locator('#txUndoBtn').click(); await expect(ta).toHaveValue(was);
  await page.locator('#txRedoBtn').click(); await page.locator('#rawBtn').click();
  await expect.poll(() => text(page)).toContain('hero, another [#16] mindless crime.\n[B] oh nah');
  await page.locator('#txUndoBtn').click(); await expect.poll(() => text(page)).toContain('[A] Another [#15] hero,\n[B] oh nah\n[A] another');
});

test('the toolbar shows only over the text and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await edit(page);
  expect(await page.locator('#txBar').evaluate(b => [b.scrollWidth <= b.clientWidth, b.firstElementChild.scrollWidth <= b.firstElementChild.clientWidth])).toEqual([true, true]);
  await page.locator('#txPrevBtn').click(); await expect(page.locator('#txJoinBtn')).toBeDisabled(); await page.locator('#txPrevBtn').click(); await expect(page.locator('#txJoinBtn')).toBeEnabled();
  await page.locator('#editBtn').click(); await expect(page.locator('#txBar')).toBeHidden();
});
