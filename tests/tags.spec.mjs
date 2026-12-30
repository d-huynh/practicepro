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
  // A section and a bar have their tools in the second row; "?" there shows what they are (tag-row.spec.mjs).
  for (const [tag, says] of [['[m', 'Dynamic How loud'], ['[ri', 'Direction How to sing'], ['[oo', 'Not a tag'], ['[Pitch', 'Pitch Starting note']]) {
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

// A key or a starting note that the recording plays: a time of its own, a tap to go there, a button among the sections.
const KEYS = '[Key: G]\n[Pitch: D4]\nNote below\n[Verse 1]\n[Key: Bb minor]\nGloria in excelsis\n[Key: C]\nEt in terra\n[Key: A]\n[Chorus]\nBonae voluntatis';
const at = (t, line) => ({ t, line, ch: 0 });
const practice = async (page, anchors, text = KEYS) => { await start(page); await openSong(page, song({ score: { kind: 'lyrics', text, breaks: [] }, anchors })); };
const tabs = page => page.locator('#navTabs .navtab').evaluateAll(l => l.map(b => b.title));

test('a timed key or pitch is a stop of its own in practice', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await practice(page, [at(1000, 0), at(2000, 1), at(3000, 2), at(4000, 4), at(5000, 5), at(6000, 6), at(7000, 7), at(8000, 8), at(9000, 10)]);
  await expect.poll(() => tabs(page)).toEqual(['Key: G', 'Pitch: D4', 'Key: B♭ minor', 'Verse 1', 'Key: A', 'Chorus']);
  expect(await inApp(page, 'navSecs.map(x => [x.short, x.t])')).toEqual([['♪G', 1000], ['♪D4', 2000], ['♪B♭m', 4000], ['V1', 5000], ['♪A', 8000], ['C', 9000]]);
  for (const [what, ms] of [['Pitch D4', 2000], ['Key: G', 1000], ['Key: C', 6000]]) {
    const el = page.locator('#score .mseg', { hasText: what }); await el.click();
    await expect(el).toHaveClass(/\bcur\b/);
    expect(await inApp(page, 'piece.anchors[manSeg >= 0 ? piece.anchors.findIndex(a => segOf(a) === manSeg) : curIdx].t')).toBe(ms);
  }
  expect(errors).toEqual([]);
});

test('a key or pitch without a time stays as it was', async ({ page }) => {
  await practice(page, [at(3000, 2), at(5000, 5), at(9000, 10)]);
  await expect.poll(() => tabs(page)).toEqual(['Pitch: D4', 'Verse 1', 'Chorus']);
  await expect(page.locator('#score .mseg')).toHaveCount(0);
  await expect(page.locator('#score .sect', { hasText: 'Pitch' })).toHaveCount(1);
});

test('the time of a pitch above words survives edits, also in the raw text', async ({ page }) => {
  await edit(page, KEYS);
  await inApp(page, 'piece.anchors.push({ t: 2000, line: 1, ch: 0 }, { t: 3000, line: 2, ch: 0 }), savePiece(), renderLyrics()');
  await expect(page.locator('#score .mline.tmark', { hasText: 'Pitch' }).locator('.gtimes')).toContainText('0:02');
  const times = async () => (await stored(page, 'test-song')).anchors.filter(a => !a.auto).map(a => [a.t, a.line]);
  await caret(page, 'Note below'); await type(page, ' it'); await inApp(page, 'commitLyricEdits()');
  await expect.poll(times).toEqual([[2000, 1], [3000, 2]]);
  await page.locator('#rawBtn').click();
  const ta = page.locator('.rawta'); await expect(ta).toHaveValue(/0:02 \[Pitch: D4\]\n0:03 Note below it/);
  await ta.evaluate(t => { t.value = t.value.replace('0:02 [Pitch: D4]', '0:01.5 [Pitch: E4]'); t.dispatchEvent(new Event('input')); });
  await page.locator('#rawBtn').click();
  await expect.poll(times).toEqual([[1500, 1], [3000, 2]]);
  // The words go: the note keeps its time on the dash of its section.
  await inApp(page, "(() => { const l = [...scoreEl.children].find(x => x.textContent.includes('Note below')); l.remove(); lyrDirty = true; return commitLyricEdits(); })()");
  await expect.poll(times).toEqual([[1500, 1]]);
  // And words typed there again leave the time with the note.
  await inApp(page, "(() => { const r = scoreEl.querySelector('.erow'); r.lastChild.data += 'New words'; lyrDirty = true; return commitLyricEdits(); })()");
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('[Pitch: E4]\nNew words');
  await expect.poll(times).toEqual([[1500, 1]]);
});

test('a second pitch does not repeat the words under the first', async ({ page }) => {
  await practice(page, [at(1000, 0), at(3000, 2)], '[Pitch: D]\nNote below\n[Pitch: E]\n\n[Verse 1]\nGloria');
  await expect(page.locator('#score')).toHaveText(/Note below(?!.*Note below)/s);
  await expect.poll(() => tabs(page)).toEqual(['Pitch: D', 'Pitch: E', 'Verse 1']);
});

test('tags look like labels; letters typed beside one are words', { tag: '@key' }, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await edit(page, '[Verse 1]\n[#17] [TB] Gloria [mf] in excelsis\n[SA]\nEt in terra');
  const tags = page.locator('#score .mk-e'), all = () => tags.evaluateAll(l => l.filter(x => !x.classList.contains('open')).map(x => x.textContent));
  expect(await all()).toEqual(['[#17]', '[TB]', '[mf]', '[SA]']);
  expect(await tags.evaluateAll(l => l.map(x => x.dataset.v || ''))).toEqual(['', 'TB', '', 'SA']);
  // The brackets are faded, but not those of the tag the caret is in.
  const faded = () => page.evaluate(() => [...CSS.highlights.get('tagbr')].map(r => r.startContainer.data).filter((x, i, a) => a.indexOf(x) === i));
  await caret(page, 'Et in'); await expect.poll(faded).toEqual(['[#17]', '[TB]', '[mf]', '[SA]']);
  await caret(page, '[m'); await expect.poll(faded).toEqual(['[#17]', '[TB]', '[SA]']);
  await caret(page, '[mf]'); await type(page, 'xy z'); expect(await all()).toEqual(['[#17]', '[TB]', '[mf]', '[SA]']);
  await caret(page, '[mf]', 0); await type(page, 'ab'); expect(await all()).toEqual(['[#17]', '[TB]', '[mf]', '[SA]']);
  await expect(page.locator('#score .line').first()).toContainText('Gloria ab[mf]xy z in excelsis');
  // Without its bracket it is no tag; with the bracket back it is one again.
  await caret(page, '[mf]'); await page.keyboard.press('Backspace'); expect(await all()).toEqual(['[#17]', '[TB]', '[SA]']);
  await type(page, ']'); await expect.poll(all).toEqual(['[#17]', '[TB]', '[mf]', '[SA]']);
  await caret(page, 'Et in');
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toBe('[Verse 1]\n[#17] [TB] Gloria ab[mf]xy z in excelsis\n[SA]\nEt in terra');
  // Words typed where a tag was deleted don't keep its look.
  await caret(page, '[mf]'); for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace'); await type(page, 'new');
  await expect(page.locator('#score .line').first()).toContainText('Gloria abnewxy z in excelsis'); await expect(page.locator('#score').locator('font, b, span[style]:not([class])')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('tags are coloured in the text with timings, over the same letters', async ({ page }) => {
  await edit(page, '[Verse 1]\n[#17] [TB] Gloria [mf] in excelsis ' + 'and so on '.repeat(40) + '\nEt [oops] terra');
  await page.locator('#rawBtn').click(); const ta = page.locator('.rawta'), back = page.locator('.rawpaint');
  await expect(page.locator('.rawbox')).toHaveClass(/painted/);
  expect(await back.locator('span').allTextContents()).toEqual(['[#17]', '[TB]', '[mf]']);
  await ta.evaluate(t => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await type(page, ' [! Softer]'); await page.keyboard.press('Enter');
  await expect(back.locator('.rt-note')).toHaveText('[! Softer]');
  expect((await back.textContent()).replace('\u200b', '')).toBe(await ta.inputValue());
  await expect(page.locator('.rawbox')).toHaveClass(/painted/);
  await expect.poll(() => page.evaluate(() => { const a = document.querySelector('.rawta'), b = document.querySelector('.rawpaint'); return Math.abs(a.scrollHeight - b.scrollHeight); })).toBeLessThan(3);
});
