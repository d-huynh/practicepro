// Settings and their defaults (settings.js): only changes are stored, and they can be reset.
import { readFileSync, readdirSync } from 'node:fs';
import { test, expect, start, inApp, openSong, openExample, song } from './helpers.mjs';

// What is stored, by name without the prefix (the preview version has one of its own).
const kept = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^p[pn]\./.test(k)).map(([k, v]) => [k.slice(3), v])));
const put = (page, o) => page.evaluate(o => { const pre = Object.keys(localStorage).find(k => /^p[pn]\./.test(k)).slice(0, 3); for (const [k, v] of Object.entries(o)) v === null ? localStorage.removeItem(pre + k) : localStorage.setItem(pre + k, JSON.stringify(v)); }, o);
const again = async page => { await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); };
const PERSONAL = { lang: 'en', myPart: 'T', myDiv: '2', myVoices: ['T2'], partAsked: true, viewOnly: true, playlists: [{ code: 'x-1', title: 'X' }], localPls: [{ id: 'l1', title: 'Mine', songs: [] }], plKeys: { ct: 'c' }, r2: { bucket: 'b' }, dlParts: ['T'] };

test('only values that differ from the default are stored', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { PP.ls.set('follow', 'center'); PP.ls.set('pageStop', true); });
  let s = await kept(page); expect(s.follow).toBe('"center"'); expect(s.pageStop).toBeUndefined();
  await page.evaluate(() => PP.ls.set('follow', 'needed'));
  s = await kept(page); expect(s.follow).toBeUndefined();
  expect(await inApp(page, `[ls.get('follow'), ls.get('pageStop'), ls.get('nav.map'), ls.get('show.systems.clef')]`)).toEqual(['needed', true, false, true]);
});

test('the first start of this version keeps what people chose', { tag: '@key' }, async ({ page }) => {
  await start(page);
  await put(page, { ...PERSONAL, settingsV: null, follow: 'center', pageStop: true, 'nav.map': true, 'nav.tabs': true, staffFollow: false, lyricSize: 4, scrollSpeed: 'fast' });
  await again(page);
  const s = await kept(page);
  expect(s).toMatchObject({ settingsV: '6', scrollMsX: '200', scrollMsY: '200', follow: '"center"', 'nav.map': 'true', staffFollow: 'false', lyricRem: '2.05' });
  for (const k of ['pageStop', 'nav.tabs', 'lyricSize', 'scrollSpeed']) expect(s[k]).toBeUndefined();
  for (const [k, v] of Object.entries(PERSONAL)) expect(JSON.parse(s[k]), k).toEqual(v);
});

test('a later version can reset a setting for everyone, once', async ({ page }) => {
  await start(page); await put(page, { ...PERSONAL, follow: 'off', scheme: 'vespers' });
  const steps = [{ to: 6, reset: ['scheme'] }, { to: 7, reset: ['follow', 'myPart', 'playlists'] }];   // the last two are no settings
  await page.evaluate(st => PPS.update(st), steps);
  let s = await kept(page);
  expect(s.follow).toBeUndefined(); expect(s).toMatchObject({ scheme: '"vespers"', settingsV: '7' });
  for (const [k, v] of Object.entries(PERSONAL)) expect(JSON.parse(s[k]), k).toEqual(v);
  await page.evaluate(st => { PP.ls.set('follow', 'off'); PPS.update(st); }, steps);
  s = await kept(page); expect(s.follow).toBe('"off"');
  // An older app version (after going back) leaves the number alone.
  await again(page); expect((await kept(page)).settingsV).toBe('7');
});

test('Settings resets one group or everything, with Undo', async ({ page }) => {
  await start(page); await openSong(page, song());
  await put(page, { ...PERSONAL, lang: null, viewOnly: null });
  await inApp(page, `(PPTheme.set('scheme', 'vespers'), setLyricRem(2.4), setBarSkin('compact'), ls.set('follow', 'off'), ls.set('offset', 50), 0)`);
  await expect.poll(async () => (await kept(page)).lyricRem).toBe('2.4');
  await inApp(page, '(settingsSheet(), 0)');
  await page.locator('#resetBtn').click();
  const groups = page.locator('#sheet [data-group]'), html = page.locator('html');
  await expect(groups).toHaveCount(4);
  await page.locator('[data-group=look] button').click();
  await expect(groups).toHaveCount(3); await expect(html).toHaveAttribute('data-scheme', 'rubric');
  expect(await inApp(page, `[lyricRem, ls.get('follow')]`)).toEqual([1.5, 'off']);
  await page.locator('#resetAll').click();
  await expect(groups).toHaveCount(0); await expect(page.locator('#progLarge')).toBeVisible();
  expect(await inApp(page, `[offsetMs, ls.get('follow'), PPS.changed().length]`)).toEqual([150, 'needed', 0]);
  const s = await kept(page);
  for (const [k, v] of Object.entries(PERSONAL)) if (k !== 'lang' && k !== 'viewOnly') expect(JSON.parse(s[k]), k).toEqual(v);
  await expect(page.locator('#score')).toContainText('When the morning comes');
  await page.locator('#resetUndo').click();
  await expect(groups).toHaveCount(4); await expect(html).toHaveAttribute('data-scheme', 'vespers');
  expect(await inApp(page, `[lyricRem, offsetMs, ls.get('follow'), ls.get('barSkin')]`)).toEqual([2.4, 50, 'off', 'compact']);
});

test('every setting the app reads has its default in settings.js', { tag: '@key' }, async ({ page }, info) => {
  test.skip(info.project.name !== 'live'); await start(page);
  const files = [...readdirSync('src/app').map(f => 'src/app/' + f), 'cloud.js', 'admin.js', 'theme.js'];
  // Read without a default of its own: ls.get('name').
  const names = new Set(files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\b(?:ls\.|T\.|= )get\('([\w.]+)'\)/g)].map(m => m[1])));
  expect(names.size).toBeGreaterThan(25);
  expect(await page.evaluate(l => l.filter(k => PP.ls.get(k) === undefined), [...names])).toEqual([]);
});

test('the message on top of the library changes the real settings and starts folded', async ({ page }) => {
  await start(page);
  let s2; const news = page.locator('#libNews'), body = news.locator('.news-body');
  await expect(news.locator('summary')).toBeVisible(); await expect(body).toBeHidden();   // starts folded
  await news.locator('summary').click();
  await expect(page.locator('#news-staffFollow')).toHaveCount(0);   // no experiment any more
  await expect(page.locator('#news-scrollDriftFrom')).toBeHidden();
  await page.locator('#news-scrollAlong').check(); await page.locator('#news-scrollDrift').check();
  await page.locator('#news-scrollDriftFrom').fill('50');
  await expect(body.getByRole('radio', { name: 'Smart' })).toBeChecked(); await body.getByRole('radio', { name: 'Always fade' }).click(); await expect(body.locator('[id$=fadeFrom], [id$=followAgain]')).toHaveCount(0);   // only in Settings
  await body.getByRole('radio', { name: 'Fast' }).click();
  expect(await kept(page)).toMatchObject({ newSystem: '"fade"', scrollAlong: 'true', scrollDrift: 'true', scrollDriftFrom: '50', scrollMsX: '200' });
  await expect(body).not.toContainText('Vertical');
  await expect(page.locator('#news-barLit')).toBeChecked(); await page.locator('#news-barLit').uncheck(); expect((await kept(page)).barLit).toBe('false');
  // Settings shows the same values, and a change there shows in the message.
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#opt-scrollDrift')).toBeChecked(); await expect(page.locator('#opt-scrollDriftFrom')).toHaveValue('50'); await expect(page.locator('#opt-barLit')).not.toBeChecked(); await expect(page.locator('#opt-barScroll')).toBeHidden();
  await expect(page.locator('#opt-followAgain')).toHaveValue('700');
  // The two speeds have sliders under Advanced (right = faster); the buttons follow the horizontal one.
  await page.locator('#sheet details.adv summary').click(); await expect(page.locator('#sheet details.adv #opt-barScroll')).toBeChecked(); const x = page.locator('#opt-scrollMsX');
  // So are the settings of the fade, for the choices that use them. From where on Smart fades stands beside Smart.
  const fade = page.locator('#sheet details.adv').locator('.fadeset'), from = page.locator('#sheet .nextsys #opt-fadeFrom'), to = name => page.locator('#sheet .nextsys').getByRole('radio', { name, exact: true }).click();
  await expect(fade).toHaveCount(2); await expect(from).toHaveCount(0); await to('Smart'); await expect(fade).toHaveCount(2);
  await expect(from).toHaveValue('20'); await from.fill('50'); expect((await kept(page)).fadeFrom).toBe('50');
  await to('Always fade'); await expect(fade).toHaveCount(2); await to('Scroll'); await expect(fade).toHaveCount(0); await to('Smart');
  await expect(x).toHaveValue('900'); await x.fill('500');
  await expect(page.locator('.speedx [aria-selected=true]')).toHaveCount(0);
  await page.locator('#sheet .speedx').getByRole('radio', { name: 'Normal' }).click(); await expect(x).toHaveValue('720');
  await page.locator('#sheet .speedy').getByRole('radio', { name: 'Slow' }).click(); await expect(page.locator('#opt-scrollMsY')).toHaveValue('400');
  await page.locator('#opt-scrollMsY').fill('1000');
  s2 = await kept(page); expect(s2.scrollMsX).toBe('380'); expect(s2.scrollMsY).toBe('100');
  await page.locator('label[for=opt-scrollAlong]').click(); await page.locator('#sheet .sheet-head button').click();
  await expect(page.locator('#news-scrollAlong')).not.toBeChecked(); await expect(page.locator('#news-scrollDrift')).toBeChecked();
  // Folded again at the next start.
  await page.waitForFunction(() => history.state?.pp !== 'sheet');   // the closed sheet's step back is done
  await expect(body).toBeVisible(); await again(page); await expect(news.locator('summary')).toBeVisible(); await expect(body).toBeHidden();
});

test('one tap goes to the recommended scrolling settings, with Undo', async ({ page }) => {
  await start(page); await page.locator('#libNews summary').click();
  const box = page.locator('#libNews .recommend'), btn = box.getByRole('button'); await expect(btn).toHaveCount(0);   // the defaults are the recommended ones
  await page.evaluate(() => PP.ls.set('fadeMove', 30)); await page.locator('#libNews').getByRole('radio', { name: 'Fast' }).click(); await page.locator('#news-scrollDrift').check();
  await btn.click(); let s = await kept(page); expect([s.fadeMove, s.scrollMsX, s.scrollDrift]).toEqual([undefined, undefined, 'true']);   // the rest stays
  await expect(btn).toHaveText('Undo'); await btn.click(); s = await kept(page); expect([s.fadeMove, s.scrollMsX]).toEqual(['30', '200']);
  await page.locator('#settingsBtn').click(); await page.locator('#sheet .recommend button').click(); await expect(btn).toHaveCount(0); expect((await kept(page)).fadeMove).toBeUndefined();
});

test('sideways and up/down scrolling keep their own speed', async ({ page }) => {
  await start(page);
  const r = await page.evaluate(() => window.__pp(`(async () => {
    const box = h('div', { style: 'position:fixed;top:0;left:0;width:200px;height:200px;overflow:auto' }, h('div', { style: 'width:900px;height:900px' })); document.body.append(box);
    ls.set('scrollMsX', 100); ls.set('scrollMsY', 1000); glide(box, 300, 300);
    while (box.scrollLeft < 299) await new Promise(requestAnimationFrame);
    const y = box.scrollTop; while (box.scrollTop < 299) await new Promise(requestAnimationFrame);
    box.remove(); return y; })()`));
  expect(r).toBeLessThan(200);
});

test('Look › Adjust the highlight sets how strong and how soft the marks on the score are', async ({ page }) => {
  await start(page); await openSong(page, song());
  const set = (id, v) => page.locator('#opt-' + id).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const look = sel => page.locator('.hlsample ' + sel).evaluate(e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, img: s.backgroundImage, line: s.borderTopColor, px: s.borderTopWidth, mask: s.maskImage }; });
  const alpha = c => { const m = c.match(/\/ ([\d.e-]+)\)/); return m ? +m[1] : /^rgba/.test(c) ? +c.split(',')[3].slice(0, -1) : 1; };
  await inApp(page, '(settingsSheet(), 0)'); await expect(page.locator('.hlsample')).toBeVisible(); await expect(page.locator('#opt-hlStaff')).toBeHidden(); await page.getByText('Adjust the highlight').click();
  const reset = page.getByRole('button', { name: 'Reset the highlights' });
  await expect(reset).toBeDisabled();
  const was = await look('.staffhl'), words = await look('.lyhl'), bar = await look('.barhl'); expect(alpha(was.bg)).toBeCloseTo(0.45, 2); expect(was.mask).toBe('none');
  await set('hlStaff', 50); await set('hlStaffEdge', 20); await set('hlWordsEdge', 0); await set('hlPos', 0); await set('hlBar', 50); expect([bar.px, alpha(bar.bg)]).toEqual(['3px', 0]); await set('hlBarLine', 5); await set('hlBarFill', 20);
  expect(alpha((await look('.staffhl')).bg)).toBeCloseTo(0.225, 2); expect((await look('.staffhl')).mask).toContain('20%');
  expect((await look('.lyhl')).img).not.toBe(words.img);
  expect(alpha((await look('.barhl')).line)).toBeCloseTo(alpha(bar.line) / 2, 2);
  const lit = await look('.barhl'); expect(lit.px).toBe('5px'); expect(alpha(lit.bg)).toBeCloseTo(.2, 2);
  // The preview stays whole below the title while the settings scroll.
  await page.locator('#opt-hlStaffEdge').evaluate(e => e.scrollIntoView({ block: 'end' }));
  const [head, pic] = [await page.locator('#sheet .sheet-head').boundingBox(), await page.locator('.hlsample').boundingBox()]; expect(Math.abs(pic.y - head.y - head.height)).toBeLessThan(3);
  const pos = await look('.marker'); expect([alpha(pos.bg), alpha(pos.line)]).toEqual([0, 0]);
  await again(page); await openSong(page, song()); await inApp(page, '(settingsSheet(), 0)'); await page.getByText('Adjust the highlight').click();
  expect(alpha((await look('.staffhl')).bg)).toBeCloseTo(0.225, 2);
  await reset.click(); expect(await look('.staffhl')).toEqual(was); expect(await look('.lyhl')).toEqual(words);
  expect(await page.evaluate(() => PPS.changed())).toEqual([]);
});
test('a finger that scrolls the settings leaves the sliders alone, sideways moves them', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'touches come from Chrome’s own touch input');
  await start(page); await inApp(page, '(ls.set("advancedUI", true), settingsSheet(), 0)');
  const el = page.locator('#opt-scrollMsY'), panel = page.locator('#sheetPanel'); await el.evaluate(e => e.scrollIntoView({ block: 'center' }));
  const cdp = await page.context().newCDPSession(page), val = () => el.inputValue(), top = () => panel.evaluate(e => e.scrollTop);
  const swipe = async (at, dx, dy) => {
    const b = await el.boundingBox(), x = b.x + b.width * at, y = b.y + b.height / 2, to = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await to('touchStart', [{ x, y }]); for (let i = 1; i <= 8; i++) { await to('touchMove', [{ x: x + dx * i / 8, y: y + dy * i / 8 }]); await page.waitForTimeout(16); } await to('touchEnd', []);
  };
  const was = await val(), t = await top();
  await swipe(.9, 0, 0); expect(await val()).toBe(was);
  await swipe(.9, 4, -120); await expect.poll(top).toBeGreaterThan(t + 40); expect(await val()).toBe(was);
  await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
  // From anywhere on the slider: it moves on from its value, it doesn't jump to the finger.
  await swipe(.9, -60, 3); const less = +await val(); expect(less).toBeLessThan(+was); expect(less).toBeGreaterThan(+was - 400);
  // The mouse sets it where it clicks, and the arrow keys go on from there.
  const b = await el.boundingBox(); await page.mouse.click(b.x + b.width * .9, b.y + b.height / 2); const more = +await val(); expect(more).toBeGreaterThan(850);
  await page.keyboard.press('ArrowLeft'); expect(+await val()).toBe(more - 20);
});
test('advanced settings stand in a frame, in Settings and in Display options', async ({ page }) => {
  await start(page); await openExample(page); await inApp(page, '(ls.set("advancedUI", true), 0)');
  for (const [open, ids] of [['settingsSheet()', ['#pageStop', '#opt-barScroll', '#opt-scrollMsX', '.fadeset >> nth=0', '#expRep', '#offRange', '.shapepick']], ['sourceSheet(true)', ['#pageStop', '#expRep', '#debugInfo', '.shapepick']]]) {
    await inApp(page, `(${open}, 0)`); await expect(page.locator('#pageStop')).toBeVisible();
    for (const id of ids) await expect(page.locator('#sheet .advset').filter({ has: page.locator(id) }).first()).toBeVisible();
    await expect(page.locator('#sheet .advset .modepick, #sheet .advset #staffFollow')).toHaveCount(0);
  }
  await inApp(page, '(ls.set("advancedUI", false), sourceSheet(true), 0)'); await expect(page.locator('#staffFollow')).toBeVisible(); await expect(page.locator('#sheet .advset')).toHaveCount(0);
});

test('what the PDF editor showed in all tabs is where each tab starts', async ({ page }) => {
  await start(page); await put(page, { settingsV: 5, 'stShow.lybox': false, 'stShow.bars': false, barTimes: true }); await again(page);
  const s = await kept(page);
  expect(s).toMatchObject({ 'show.bar.lybox': 'false', 'show.lyrics.lybox': 'false', 'show.page.bars': 'false', 'show.point.times': 'true', 'show.bar.times': 'true' });
  for (const k of ['show.page.lybox', 'show.bar.bars', 'stShow.lybox', 'barTimes']) expect(s[k]).toBeUndefined();
});
