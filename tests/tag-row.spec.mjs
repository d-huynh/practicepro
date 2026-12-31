// The second row of the text toolbar and the menu of a section label (src/app/19d-tag-row.ts).
import { test, expect, EXAMPLE, start, inApp, openSong, stored, song } from './helpers.mjs';

// Two systems of four bars; bar 1 at 0:00 and bar 5 at 0:08, so a bar takes two seconds.
const TEXT = '[Verse 1]\n[A] Another [#2] hero\n[#5] mindless crime\n\n[Chorus]\n[#6] Hold the line\n\n[Verse 1]\nLast words\n\n[Chorus]';
const sys = y => ({ staves: [{ c: 'tr', p: 'SATB', y, h: 0.1 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9] });
async function edit(page, text = TEXT, over = {}) {
  await start(page);
  const p = await stored(page, EXAMPLE), sc = [p.score, p.alt?.score].find(s => s && s.kind !== 'lyrics'), pts = [[0.1, 0.15], [0.1, 0.75]];
  Object.assign(sc, { points: pts.map((pt, i) => ({ id: 'q' + i, page: 0, pt })), systems: { 0: [sys(0.1), sys(0.7)] } });
  await openSong(page, { ...p, linked: false, score: { kind: 'lyrics', text, breaks: [] }, anchors: [], alt: { score: sc, anchors: pts.map((pt, i) => ({ t: i * 8000, page: 0, pt, pid: 'q' + i })) }, split: true, layoutChosen: true, vstate: undefined, bars: undefined, ...over });
  await page.locator('#editBtn').click(); await expect(page.locator('#txCtx')).toBeVisible();
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
}
const caret = (page, find, off = 1) => page.evaluate(([f, o]) => {
  const root = document.querySelector('#score'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); root.focus({ preventScroll: true });
  for (let n; (n = w.nextNode());) { const i = n.data.indexOf(f); if (i >= 0) return getSelection().collapse(n, i + o); }
}, [find, off]);
const text = async (page, id = EXAMPLE) => (await stored(page, id)).score.text;
const is = (page, t, id) => expect.poll(() => text(page, id)).toBe(t);
const row = page => page.locator('#txCtx'), btn = (page, name) => row(page).getByRole('button', { name, exact: true }), item = (page, name) => page.locator('#toolMenu').getByRole('menuitem', { name, exact: true });

test('the row follows the caret: Split and Join in words, the bar in its tag, the menu on a label', { tag: '@key' }, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await edit(page); await caret(page, 'hero');
  await expect(btn(page, 'Split')).toBeEnabled(); await expect(btn(page, 'Join')).toBeEnabled(); await expect(page.locator('.tagbar')).toHaveCount(0);
  await caret(page, '[#2]', 2); await expect(btn(page, 'Split')).toBeHidden();
  await expect(row(page)).toContainText('Bar 2'); await expect(row(page)).toContainText('~0:02.0'); await expect(page.locator('.tagbar')).toHaveCount(0);
  await btn(page, 'What this tag does').click(); await expect(page.locator('.tagbar')).toContainText('Bar number'); await btn(page, 'What this tag does').click(); await expect(page.locator('.tagbar')).toHaveCount(0);
  await caret(page, '[#5]', 2); await expect(row(page)).toContainText('▶ 0:08.0');   // recorded
  await caret(page, '[Chorus]', 3); await expect(page.locator('#txSectBtn')).toHaveText('Chorus ▾'); await expect(page.locator('.tagbar')).toHaveCount(0);
  await page.locator('#txPrevBtn').click(); await expect(row(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test('a bar tag: other number, play, show, record its time, remove', async ({ page }) => {
  await edit(page); await caret(page, '[#2]', 2);
  await btn(page, 'One bar later').click(); await is(page, TEXT.replace('#2', '#3')); await expect(row(page)).toContainText('Bar 3'); await expect(row(page)).toContainText('~0:04.0');
  await btn(page, 'One bar earlier').click(); await is(page, TEXT);
  await btn(page, 'Show').click(); await expect(page.locator('#compScore .barflash, .barflash')).toHaveCount(1);
  await row(page).getByRole('button', { name: /^▶/ }).click(); await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(2000);
  await inApp(page, 'audio.pause()'); await expect.poll(() => inApp(page, 'audio.paused')).toBe(true); await inApp(page, '(seekTo(2500), 0)'); await expect.poll(() => inApp(page, 'nowMs()')).toBe(2500); await btn(page, 'Time').click();
  await expect.poll(async () => (await stored(page, EXAMPLE)).bars?.map(b => b.t)).toEqual([2500]); await expect(row(page)).toContainText('▶ 0:02.5');
  await page.locator('#txUndoBtn').click(); await expect.poll(async () => (await stored(page, EXAMPLE)).bars?.length || 0).toBe(0);
  await caret(page, '[#2]', 2); await btn(page, 'Remove').click(); await is(page, TEXT.replace('[#2] ', ''));
  await expect(btn(page, 'Split')).toBeEnabled(); await page.keyboard.press('ControlOrMeta+z'); await is(page, TEXT);
});

test('the PDF scrolls to the bar at the cursor, unless turned off', async ({ page }) => {
  await edit(page); const top = () => inApp(page, 'compMain.scrollTop'), up = () => inApp(page, '(compMain.scrollTop = 0)'), follow = page.locator('#txFollowBtn');
  await inApp(page, "(compMain.style.maxHeight = '260px', 0)"); await up();
  await expect(follow).toHaveAttribute('aria-pressed', 'true'); await Promise.all([expect(page.locator('.barflash')).toHaveCount(1), caret(page, '[#6]', 2)]); await expect.poll(top).toBeGreaterThan(100);
  expect(await inApp(page, 'scoreEl.contains(document.activeElement)')).toBe(true); await page.keyboard.type('1'); await expect(row(page)).toContainText('Bar 16'); await page.keyboard.press('Backspace');
  await follow.click(); await expect(follow).toHaveAttribute('aria-pressed', 'false'); await caret(page, 'hero'); await page.waitForTimeout(900); await up();
  await caret(page, '[#6]', 2); await expect(row(page)).toContainText('Bar 6'); await page.waitForTimeout(600); expect(await top()).toBe(0);
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); expect(await inApp(page, "ls.get('tagScroll')")).toBe(false);
});

test('right click on a section label: its menu', { tag: '@key' }, async ({ page }) => {
  await edit(page); const label = n => page.locator('#score .sect:not(.virt)').nth(n);
  await label(1).click({ button: 'right', position: { x: 160, y: 5 } }); await expect(page.locator('#toolMenu .pl-desc')).toContainText('Chorus · ~0:10.0');
  await item(page, 'Loop this section').click(); expect(await inApp(page, 'loopA')).toBe(10000); await inApp(page, '(audio.pause(), loopA = loopB = null, updateLoopBtn())');
  // The repeat of the chorus follows the new name.
  await label(1).click({ button: 'right', position: { x: 160, y: 5 } }); await item(page, 'Name and short name…').click();
  await page.locator('#secNm').fill('Refrain'); await page.locator('#secSh').fill('Rf'); await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await is(page, TEXT.replace('[Chorus]', '[Refrain = Rf]').replace('[Chorus]', '[Refrain]'));
  await label(3).click({ button: 'right', position: { x: 160, y: 5 } }); await page.locator('#toolMenu').getByRole('menuitemradio', { name: 'Same times as Refrain' }).click();
  await expect.poll(() => text(page)).toMatch(/\[Refrain\] \[=\]$/);
  await page.locator('#txUndoBtn').click(); await page.locator('#txUndoBtn').click(); await is(page, TEXT);
  // The second "Verse 1" is offered as "Verse 2", from the button in the row, as on a phone.
  await caret(page, 'Last'); await page.keyboard.press('ArrowUp'); await page.locator('#txSectBtn').click(); await item(page, 'Name and short name…').click();
  await page.locator('#sheet').getByRole('button', { name: 'Verse 2' }).click(); await page.locator('#secNm').press('Enter'); await is(page, TEXT.replace('[Verse 1]\nLast', '[Verse 2]\nLast'));
  await label(1).click({ button: 'right', position: { x: 160, y: 5 } }); await item(page, 'Remove the label, keep the words').click(); await expect.poll(() => text(page)).toContain('crime\n\n[#6] Hold');
});

test('names that mean something else are written in full; tracks stay', async ({ page }) => {
  await start(page);
  const re = (...a) => inApp(page, `relabel(${a.map(x => JSON.stringify(x)).join()})`);
  expect(await re('[Chorus = Ch | Bass] [#4]', 'Refrain')).toBe('[Refrain = Ch | Bass] [#4]');
  expect(await re('[Chorus = Ch | Bass]', 'Refrain', '')).toBe('[Refrain | Bass]');
  expect(await re('[Chorus]', 'A')).toBe('[Section: A]'); expect(await re('[Section: A]', 'Coda')).toBe('[Coda]');
});

test('"+" adds a tag at the caret', { tag: '@key' }, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const T = '[Verse 1]\n[A] Another [#2] hero\n[B] two words\nthree';
  await start(page); await openSong(page, song({ score: { kind: 'lyrics', text: T, breaks: [] }, anchors: [] })); await page.locator('#editBtn').click();
  const add = async (...names) => { await page.locator('#txAddBtn').click(); for (const n of names) await item(page, n).click(); }, now = t => is(page, t, 'test-song'), undo = async t => { await page.locator('#txUndoBtn').click(); await now(t); };
  await expect(page.locator('#txAddBtn')).toBeDisabled(); await expect(row(page)).toContainText('Tap into the text');
  await caret(page, 'two words', 4); await add('Bar'); await now(T.replace('two words', 'two [#3] words')); await expect(row(page)).toContainText('Bar 3');
  await btn(page, 'One bar later').click(); await now(T.replace('two words', 'two [#4] words')); await undo(T.replace('two words', 'two [#3] words')); await undo(T);
  await caret(page, 'hero', 2); await add('Bar'); await now(T.replace('hero', 'he[#3]ro')); await undo(T);
  await caret(page, 'words', 5); await add('Dynamic', 'mf'); await now(T.replace('words', 'words [mf]')); await undo(T);
  await caret(page, 'words', 0); await add('Note'); await page.keyboard.type('softly', { delay: 30 }); await caret(page, 'hero'); await now(T.replace('words', '[! softly] words'));
  await caret(page, 'words', 0); await add('Section', 'Chorus'); await now(T.replace('[B] two words', '\n[Chorus]\n[B] two [! softly] words')); await expect(page.locator('#txSectBtn')).toHaveText('Chorus ▾');
  await add('Voice', 'S+A'); await expect.poll(() => inApp(page, `readEditedLines().map(l => l.raw).join('\\n')`)).toContain('[Chorus] [S+A]');
  await caret(page, 'hero', 4); await add('Key'); await expect(page.locator('.tagbar')).toContainText('C major'); await page.locator('.tagbar').getByText('C major').click(); await expect.poll(() => text(page, 'test-song')).toContain('hero [Key: C major]');
  await caret(page, 'three'); await add('Voice'); await expect(page.locator('#sheet')).toContainText('Who sings this line?');
  expect(errors).toEqual([]);
});

test('"+" in the view with the codes', async ({ page }) => {
  await edit(page, '[Verse 1]\n[A] one two', { alt: undefined, split: false, anchors: [{ t: 1000, line: 1, ch: 4 }] }); await page.locator('#rawBtn').click();
  const ta = page.locator('.rawta'), at = f => ta.evaluate((el, f) => { el.focus(); const i = el.value.indexOf(f); el.setSelectionRange(i, i); }, f);
  await at('two'); await page.locator('#txAddBtn').click(); await item(page, 'Voice').click(); await item(page, 'T').click(); await expect(ta).toHaveValue(/0:01(\.0)? \[T\] one two/);
  await at('two'); await page.locator('#txAddBtn').click(); await item(page, 'Bar').click(); await expect(ta).toHaveValue(/one \[#1\] two/); await expect(row(page)).toContainText('Bar 1');
  await btn(page, 'Remove').click(); await expect(ta).toHaveValue(/\[T\] one two/);
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await edit(page); const fits = () => page.locator('#txCtx').evaluate(b => [b.scrollWidth <= b.clientWidth, b.querySelector('.ctxscroll').scrollWidth <= b.querySelector('.ctxscroll').clientWidth, b.offsetHeight]);
  await expect(page.locator('#txFollowBtn')).toBeVisible(); expect(await page.locator('#txBar .ctxscroll').evaluate(b => b.scrollWidth <= b.clientWidth)).toBe(true);
  await caret(page, 'hero'); await expect(btn(page, 'Split')).toBeVisible(); expect(await fits()).toEqual([true, true, 38]);
  await caret(page, '[Chorus]', 3); await expect(page.locator('#txSectBtn')).toBeVisible(); expect(await fits()).toEqual([true, true, 38]);
  await caret(page, '[#2]', 2); await expect(row(page)).toContainText('~0:02.0'); expect(await fits()).toEqual([true, true, 38]);
});
