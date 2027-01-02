// A long tap on a phone does the app's own action (loop a section, open a menu) and never selects words (Dan 2026-12-31).
// Chrome selects words under a long tap only on a real Android phone, so the style that stops it is checked.
import { test, expect, start, openSong, openExample, song, inApp, boxOf } from './helpers.mjs';

const select = (page, sel) => page.locator(sel).first().evaluate(e => getComputedStyle(e).webkitUserSelect);

test.describe('with a finger', () => {
  test.use({ viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true });

  test('nothing but typed text can be selected, and holding a section loops it', async ({ page }) => {
    await start(page); expect(await select(page, '#pieceList')).toBe('none');
    await openSong(page, song());
    await inApp(page, `(ls.set('nav.hold', true), ls.set('nav.map', true), ls.set('nav.tabs', true), navRender(), 0)`);
    for (const s of ['#score .line', '#score .sect', '.navtab', '.navmap-b', '#pTitle', '#tCur']) await expect.poll(() => select(page, s), s).toBe('none');
    expect(await inApp(page, 'loopA')).toBeNull();
    const b = page.locator('#navTabs .navtab').nth(1); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox();
    // A real touch only works in Chrome; in Safari's engine the mouse button is held, which sends the same "pointerdown".
    const chrome = page.context().browser().browserType().name() === 'chromium', cdp = chrome && await page.context().newCDPSession(page);
    if (!chrome) { await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); }
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] });
    await expect.poll(() => inApp(page, 'loopA')).toBe(4000);
    if (!chrome) await page.mouse.up(); else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
  });

  test('the text editor: words can be selected; the long tap that opens a section menu leaves none selected', async ({ page }) => {
    await start(page); await openSong(page, song());
    await page.locator('#editBtn').click(); await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
    expect(await select(page, '#score .line')).toBe('text');
    const left = await page.evaluate(() => {
      const l = [...document.querySelectorAll('#score .sect')].find(e => /Chorus/.test(e.textContent)), r = l.getBoundingClientRect();
      document.querySelector('#score').focus(); getSelection().selectAllChildren(l);
      l.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.x + 5, clientY: r.y + 5 }));
      return String(getSelection());
    });
    expect(left).toBe(''); await expect(page.locator('#toolMenu')).toBeVisible();
  });
});

// Whether the browser's menu is stopped in a place. Chrome sends the event before it opens the menu.
const stopped = (page, sel, pointerType = 'touch') => page.locator(sel).first().evaluate((e, t) => !e.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: t })), pointerType);
test('a slow drag never opens the browser’s menu; typed text, links and the mouse keep it', async ({ page }) => {
  await start(page); await openSong(page, song());
  for (const s of ['#score .line', '#seek', '#dock', '#pTitle']) for (const by of ['touch', 'pen']) expect(await stopped(page, s, by), s + ' ' + by).toBe(true);
  expect(await stopped(page, '#score .line', 'mouse')).toBe(false);
  await page.locator('#editBtn').click(); await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
  expect(await stopped(page, '#score .line')).toBe(false); expect(await stopped(page, '#score .gtag')).toBe(true);
  await page.evaluate(() => {
    document.querySelector('#sheetPanel').innerHTML = '<input id="w"><input id="r" type="range"><img id="i"><p id="p">Words</p><a id="a" href="#x">x</a>'; document.querySelector('#sheet').hidden = false;
  });
  for (const [s, on] of [['#w', false], ['#r', true], ['#i', true], ['#p', true], ['#a', false]]) expect(await stopped(page, s), s).toBe(on);
  await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('#p'))); expect(await stopped(page, '#p')).toBe(false);
});
test('a point that is dragged slowly keeps moving when the long press comes', async ({ page }) => {
  await start(page); await openExample(page); await page.locator('#editBtn').click();
  await inApp(page, "(setTab('point'), 0)"); const b = await boxOf(page, '.ptedit .pnum'), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 12, y + 2, { steps: 4 });
  expect(await inApp(page, '!!ptDrag?.moved')).toBe(true); expect(await stopped(page, '.pnum.dragging')).toBe(true);
  expect(await inApp(page, '!!ptDrag?.moved')).toBe(true); await expect(page.locator('.ptctx')).toHaveCount(0); await page.mouse.up();
});

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false });
  test('the lyrics can still be selected', async ({ page }) => {
    await start(page); await openSong(page, song()); expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false);
    expect(await select(page, '#score .line')).not.toBe('none');
  });
});
