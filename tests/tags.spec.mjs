// The bar that explains the tag at the caret, and the keys it offers.
import { test, expect, start, inApp, openSong, stored, song } from './helpers.mjs';

const TEXT = '[Verse 1]\n[#17] [mf] Gloria in excelsis\nEt in [rit.] terra [oops] pax\n[Pitch: D]\nBonae voluntatis';
const bar = page => page.locator('.tagbar');
async function edit(page, text = TEXT) {
  await start(page); await openSong(page, song({ score: { kind: 'lyrics', text, breaks: [] }, anchors: [] }));
  await page.locator('#editBtn').click();
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
}
// The caret right behind the first place where `find` stands in the edited text.
const caret = (page, find, off = find.length) => page.evaluate(([f, o]) => {
  const root = document.querySelector('#score'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  root.focus({ preventScroll: true });
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(f); if (i >= 0) { getSelection().collapse(n, i + o); return true; } }
  return false;
}, [find, off]);
const type = (page, s) => page.keyboard.type(s, { delay: 40 });

test('explains the tag at the caret', async ({ page }) => {
  await edit(page);
  for (const [tag, says] of [['[Verse', 'Section Starts a section'], ['[#1', 'Bar Bar number'], ['[m', 'Dynamic How loud'], ['[ri', 'Direction How to sing'], ['[oo', 'Not a tag'], ['[Pitch', 'Pitch Starting note']]) {
    await caret(page, tag); await expect(bar(page)).toContainText(says);
  }
  await caret(page, 'Bonae'); await expect(bar(page)).toHaveCount(0);
});

test('offers the keys for sharps and flats', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await edit(page);
  await caret(page, 'voluntatis'); await page.keyboard.press('Enter');
  await type(page, '[Key: ');
  await expect(bar(page)).toContainText('C major');
  await type(page, '##');
  await expect(bar(page).locator('button')).toHaveText(['D major 2♯', 'B minor 2♯']);
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await type(page, 'bb');
  await expect(bar(page).locator('button')).toHaveText(['B♭ major 2♭', 'G minor 2♭']);
  await bar(page).getByText('G minor').click();
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('voluntatis\n[Key: G minor]');
  await expect(bar(page)).toContainText('Key'); await expect(bar(page).locator('button')).toHaveCount(0);
  await page.keyboard.press('Enter'); await type(page, 'Next [Key: ###'); await page.keyboard.press('Enter');
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('[Key: G minor]\nNext [Key: A major]');
  await type(page, ' words'); await caret(page, 'Bonae');
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('Next [Key: A major] words');
  // typed right in front of words: a space goes between
  await caret(page, 'Bonae', 0); await type(page, '[Key: #'); await page.keyboard.press('Tab');
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('\n[Key: G major] Bonae');
  expect(errors).toEqual([]);
});

test('works in the text with timings too', async ({ page }) => {
  await edit(page, 'Gloria\n[Key: G] Et in terra');
  await page.locator('#rawBtn').click();
  const ta = page.locator('#scoreMain textarea');
  await ta.evaluate(t => { t.value = '0:05 ' + t.value.replace('[Key: G]', '[Key: ##]'); t.focus(); const i = t.value.indexOf('##') + 2; t.setSelectionRange(i, i); t.dispatchEvent(new Event('input')); });
  await page.keyboard.press('ArrowLeft');
  await bar(page).getByText('B minor').click();
  expect(await ta.inputValue()).toContain('[Key: B minor] Et in terra');
  await page.locator('#rawBtn').click();
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toBe('Gloria\n[Key: B minor] Et in terra');
});

test('knows every key', async ({ page }) => {
  await start(page);
  const at = v => inApp(page, `keyChoices(${JSON.stringify(v)}).map(k => k.name).join()`);
  expect(await at('#')).toBe('G major,E minor'); expect(await at('b')).toBe('F major,D minor');
  expect(await at('#######')).toBe('C# major,A# minor'); expect(await at('bbbbbbb')).toBe('Cb major,Ab minor');
  expect(await at('3#')).toBe('A major,F# minor'); expect(await at('♭♭♭')).toBe('Eb major,C minor');
  expect(await at('Eb')).toBe('Eb major,Eb minor'); expect(await at('D')).toBe('D major,D minor,Db major,D# minor');
  expect(await at('D major')).toBe(''); expect(await at('########')).toBe('');
});
