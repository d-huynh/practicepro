// The keyboard in the text editor: select all, splitting a line, soft breaks.
import { test, expect, start, inApp, openSong, openExample, stored, song, EXAMPLE } from './helpers.mjs';

const TEXT = '[Intro]\n\n[Verse 1]\n[TB] One two three\nfour five\n\n[Outro]';
async function edit(page, text = TEXT, breaks = []) {
  await start(page); await openSong(page, song({ score: { kind: 'lyrics', text, breaks }, anchors: [{ t: 4000, line: text.split('\n').findIndex(l => l.includes('One')), ch: 5 }] }));
  await page.locator('#editBtn').click();
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
}
const caret = (page, find, off) => page.evaluate(([f, o]) => {
  const root = document.querySelector('#score'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); root.focus({ preventScroll: true });
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(f); if (i >= 0) return getSelection().collapse(n, i + o); }
}, [find, off]);
const leave = page => page.evaluate(() => document.activeElement.blur());
const text = async page => (await stored(page, 'test-song')).score.text;

test('select all and delete, undo brings words and times back', { tag: '@key' }, async ({ page }) => {
  await edit(page); const was = await stored(page, 'test-song');
  await caret(page, 'One', 1); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace');
  await expect.poll(() => text(page)).toBe('');
  expect((await stored(page, 'test-song')).anchors).toEqual([]);
  await inApp(page, '(undo(), 0)');
  await expect.poll(() => text(page)).toBe(TEXT);
  expect((await stored(page, 'test-song')).anchors.find(a => a.t === 4000)).toMatchObject(was.anchors.find(a => a.t === 4000));
});

test('typing over all of the text replaces it', async ({ page }) => {
  await edit(page); await caret(page, 'One', 1);
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('New words'); await page.keyboard.press('Enter'); await page.keyboard.type('more'); await leave(page);
  await expect.poll(() => text(page)).toBe('New words\nmore');
});

test('pasting over all of the text replaces it', async ({ page }) => {
  await edit(page); await page.locator('#rawBtn').click(); const raw = page.locator('.rawta');
  await raw.fill('Red\nblue'); await raw.press('ControlOrMeta+a'); await raw.press('ControlOrMeta+c'); await raw.fill(TEXT); await page.locator('#rawBtn').click();
  await caret(page, 'One', 1); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('ControlOrMeta+v'); await leave(page);
  await expect.poll(() => text(page)).toBe('Red\nblue');
});

test('deleting everything in the raw text empties the song', { tag: '@key' }, async ({ page }) => {
  await edit(page); await page.locator('#rawBtn').click(); await page.locator('.rawta').fill(''); await page.locator('#rawBtn').click();
  await expect.poll(() => text(page)).toBe('');
  await expect(page.locator('#score .line:not(.virt)')).toHaveCount(0);
  await inApp(page, '(undo(), 0)');
  await expect.poll(() => text(page)).toBe(TEXT);
});

test('a song with a score keeps its points when the text is deleted', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page); await openExample(page); await page.locator('#editBtn').click();
  const views = () => inApp(page, `(v => ({ text: v.lv?.score.text, pts: v.sv?.score.points?.length || 0 }))(viewsOf(piece))`);
  await expect.poll(async () => !!(await views()).text).toBe(true); const was = await views();
  if (!await inApp(page, 'textEdit()')) await inApp(page, 'Promise.resolve(switchView()).then(() => 0)');
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
  // The PDF beside it still loads and may redraw the text, which takes the selection away.
  await expect(async () => {
    if ((await views()).text) { await page.locator('#score').focus(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete'); }
    expect(await views()).toEqual({ text: '', pts: was.pts });
  }).toPass();
  await inApp(page, '(undo(), 0)'); await expect.poll(views).toEqual(was);
  expect(errors).toEqual([]);
});

test('Ctrl+Enter splits a line and keeps its voice', async ({ page }) => {
  await edit(page); await caret(page, 'One two', 3); await page.keyboard.press('ControlOrMeta+Enter');
  await expect.poll(() => text(page)).toBe(TEXT.replace('One two three', 'One\n[TB] two three'));
  await page.keyboard.press('End'); await page.keyboard.press('ControlOrMeta+Enter'); await page.keyboard.type('and'); await leave(page);
  await expect.poll(() => text(page)).toBe(TEXT.replace('One two three', 'One\n[TB] two three\n[TB] and'));
});

test('Ctrl+Enter at the end of a line, nothing typed: no voice tag stays behind', async ({ page }) => {
  await edit(page); await caret(page, 'One two', 3); await page.keyboard.press('End'); await page.keyboard.press('ControlOrMeta+Enter'); await leave(page);
  await expect.poll(() => text(page)).toBe(TEXT.replace('three\n', 'three\n\n'));
});

test('Ctrl+Enter in the raw text', async ({ page }) => {
  await edit(page); await page.locator('#rawBtn').click();
  await page.locator('.rawta').evaluate(t => { const i = t.value.indexOf('One') + 3; t.focus(); t.setSelectionRange(i, i); });
  await page.keyboard.press('ControlOrMeta+Enter');
  expect(await page.locator('.rawta').inputValue()).toContain('[TB] One\n[TB] two three');
});

for (const key of ['Enter', 'Shift+Enter', 'ControlOrMeta+Enter']) test(`${key} at a soft break: "|" ends the line before`, async ({ page }) => {
  await edit(page, '[TB] One two\nlast', [[0, 9]]); await caret(page, 'One', 3); await page.keyboard.press(key); await leave(page);
  await expect.poll(() => text(page)).toBe('[TB] One |\ntwo\nlast');
  const seg = page.locator('#score .line.cont .seg'); await expect(seg).toHaveText('two');
  expect(await seg.evaluate(s => getComputedStyle(s, '::before').content)).toBe('none');
});
