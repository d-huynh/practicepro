// A long tap on a phone does the app's own action (loop a section, open a menu) and never selects words (Dan 2026-12-31).
// Chrome selects words under a long tap only on a real Android phone, so the style that stops it is checked.
import { test, expect, start, openSong, song, inApp } from './helpers.mjs';

const select = (page, sel) => page.locator(sel).first().evaluate(e => getComputedStyle(e).webkitUserSelect);

test.describe('with a finger', () => {
  test.use({ viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true });

  test('nothing but typed text can be selected, and holding a section loops it', async ({ page }) => {
    await start(page); expect(await select(page, '#pieceList')).toBe('none');
    await openSong(page, song());
    await inApp(page, `(ls.set('nav.hold', true), ls.set('nav.map', true), ls.set('nav.tabs', true), navRender(), 0)`);
    for (const s of ['#score .line', '#score .sect', '.navtab', '.navmap-b', '#pTitle', '#tCur']) expect(await select(page, s), s).toBe('none');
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

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false });
  test('the lyrics can still be selected', async ({ page }) => {
    await start(page); await openSong(page, song()); expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false);
    expect(await select(page, '#score .line')).not.toBe('none');
  });
});
