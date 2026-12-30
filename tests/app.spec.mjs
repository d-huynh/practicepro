// The app as a singer uses it.
import { test, expect, offline, ownSite, start, inApp, openSong, openExample, stored, song, EXAMPLE } from './helpers.mjs';

test('first start shows the example song', { tag: '@key' }, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  await expect(page.locator('#bootFail')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('plays, follows the text and pauses', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.currentTime'), { timeout: 15000 }).toBeGreaterThan(1);
  expect(await inApp(page, 'curIdx')).toBeGreaterThanOrEqual(0);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.paused')).toBe(true);
});

for (const fails of [1, 2]) test(`audio that can't be opened ${fails === 1 ? 'at first is tried again' : 'is loaded again when Play is tapped'}`, async ({ page }) => {
  await start(page);
  await page.evaluate(n => { const real = URL.createObjectURL; URL.createObjectURL = b => { const u = real.call(URL, b); if (/^audio/.test(b.type) && n-- > 0) URL.revokeObjectURL(u); return u; }; }, fails);
  await openExample(page);
  expect(await inApp(page, '!!audio.error')).toBe(fails > 1);
  await page.locator('#playBtn').click();
  await expect.poll(() => inApp(page, 'audio.currentTime'), { timeout: 15000 }).toBeGreaterThan(0.3);
});

test('draws the PDF with its points', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  await expect(page.locator('.page canvas').first()).toBeVisible();
  await expect.poll(() => page.locator('.dot').count()).toBeGreaterThan(5);
});

test('an edited text is still there after a reload', { tag: '@key' }, async ({ page }) => {
  await start(page); await openSong(page, song());
  await page.locator('#editBtn').click();
  await page.locator('#rawBtn').click();
  const ta = page.locator('#scoreMain textarea'); await expect(ta).toBeVisible();
  await ta.fill((await ta.inputValue()) + '\n\n[Outro]\n0:50 One last line');
  await page.locator('#rawBtn').click();
  await expect.poll(async () => (await stored(page, 'test-song')).score.text).toContain('One last line');
  await page.reload();
  await page.waitForFunction(() => window.PPBoot?.started());
  const p = await stored(page, 'test-song');
  expect(p.score.text).toContain('One last line');
  expect(p.anchors.some(a => a.t === 50000)).toBe(true);
  expect(p.anchors.filter(a => a.t < 50000).map(a => a.t)).toEqual([0, 4000, 8000, 8500, 12000, 16000, 20000]);
});

test('opening and closing a song leaves its content alone', async ({ page }) => {
  await start(page); await openSong(page, song());
  const content = p => ({ title: p.title, score: p.score, anchors: p.anchors, tracks: p.tracks });
  await page.evaluate(() => PP.goLibrary());
  await expect(page.locator('#libView')).toBeVisible();
  await expect(page.locator('#pieceList')).toContainText('Test song');
  expect(content(await stored(page, 'test-song'))).toEqual(content(song()));
});

test('a shared file brings the whole song back', { tag: '@key' }, async ({ page }) => {
  await start(page); await openExample(page);
  const r = await page.evaluate(async id => {
    const p = await PP.idb.get('pieces', id), before = PP.mapJSON(p);
    const made = await PP.buildBundle(p), blob = made.blob || made;
    for (const t of p.tracks) await PP.idb.del('media', t.id);
    await PP.goLibrary(); await PP.idb.del('pieces', id);
    await PP.importFile(new File([blob], 'song.zip'), false, true);
    const q = await PP.idb.get('pieces', before.id), m = await PP.idb.get('media', p.tracks[0].id);
    const strip = j => { const { updated, rev, tapOffsetMs, ...x } = j; return JSON.parse(JSON.stringify(x)); };
    return { before: strip(before), after: strip(PP.mapJSON(q)), audio: m.blob.size };
  }, EXAMPLE);
  expect(r.after).toEqual(r.before);
  expect(r.audio).toBeGreaterThan(100000);
});

test('starts and opens a song without a connection', { tag: '@key' }, async ({ page, context }) => {
  await start(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();   // now under the service worker's control
  await page.waitForFunction(() => navigator.serviceWorker.controller && window.PPBoot?.started());
  await offline(context);
  expect(await page.evaluate(() => fetch('version.js?fresh=1').then(() => 'online', () => 'offline'))).toBe('offline');
  await page.reload();
  await expect(page.locator('#pieceList')).toContainText('Jingle Bells');
  await openExample(page);
  await expect(page.locator('.page canvas').first()).toBeVisible();
});

test('loads only the language it shows, and switches to a new one without a connection', { tag: '@key' }, async ({ page, context }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  expect(await page.evaluate(() => [...document.scripts].filter(s => /\/lang\//.test(s.src)).length)).toBe(0);   // English needs none
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller && window.PPBoot?.started());
  await offline(context);
  for (const [lang, word] of [['de', 'Neues Stück'], ['uk', 'Новий твір'], ['en', 'New piece']]) {
    await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
    await expect(page.locator('#newBtn')).toHaveText(word);
    expect(await page.evaluate(() => Object.keys(window.PP_TEXTS || {}))).toEqual(lang === 'en' ? [] : [lang]);
  }
  expect(errors).toEqual([]);
});

test('an update never mixes two versions and leaves the songs alone', { tag: '@key' }, async ({ page, baseURL }) => {
  const site = await ownSite(baseURL);
  await start(page, site.url);
  await page.evaluate(s => PP.idb.put('pieces', s), song());
  const saved = () => page.evaluate(async () => ({ pieces: await PP.idb.all('pieces'), media: (await PP.idb.all('media')).map(m => [m.id, m.blob.size]) }));
  await page.evaluate(() => navigator.serviceWorker.ready); const was = await saved();
  // Which version the page and its program come from: both old or both new, never one of each.
  const runs = () => page.evaluate(() => !window.PPBoot?.started() ? 'loading' : [document.querySelector('meta[name=release]')?.content || 'old', self.__release || 'old'].join('+')).catch(() => 'loading');
  const ready = () => page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
  await page.reload(); await ready(); expect(await runs()).toBe('old+old');

  site.release('half');
  await page.reload(); await ready();
  // The half-published version is tried and refused.
  expect(await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {});
    const w = r.installing; if (w) await new Promise(ok => { const look = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', look); look(); });
    return !!r.waiting;
  })).toBe(false);
  await page.reload(); await ready(); expect(await runs()).toBe('old+old');

  site.release('new');
  const seen = new Set();
  // The ring beside the version turns from the look for an update until the page reloads.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const el = document.querySelector('#verBusy'), l = [];
    new MutationObserver(() => { const s = el.hidden ? '' : el.title; if (s !== l.at(-1)) { l.push(s); if (!document.querySelector('meta[name=release]')) sessionStorage.setItem('ring', l.join('|')); } }).observe(el, { attributes: true });
    const t = document.querySelector('#toast');
    new MutationObserver(() => { if (t.classList.contains('show')) sessionStorage.setItem('said', t.textContent); }).observe(t, { attributes: true });
  }));
  await page.reload();
  await expect.poll(async () => { const v = await runs(); seen.add(v); return v; }, { intervals: [50], timeout: 20000 }).toBe('new+new');
  expect([...seen].filter(v => !['old+old', 'new+new', 'loading'].includes(v))).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem('ring'))).toMatch(/(^|\|)Updating…$/);   // the browser can be quicker than the look
  expect(await page.evaluate(() => sessionStorage.getItem('said'))).toBe('New version available');
  await ready(); await expect(page.locator('#verBusy')).toBeHidden(); expect(await saved()).toEqual(was);
  await page.close(); site.close();
});

test('a new version waits when something is tapped after its message', async ({ page, baseURL }) => {
  const site = await ownSite(baseURL);
  await start(page, site.url); await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
  site.release('new'); await page.reload();
  await expect(page.locator('#toast.show')).toHaveText('New version available', { timeout: 20000 });
  await page.locator('#settingsBtn').click(); await page.waitForTimeout(2500);
  await expect(page.locator('#sheet')).toBeVisible(); await expect(page.locator('meta[name=release]')).toHaveCount(0);
  await page.close(); site.close();
});

// Black and white scans and JPEG 2000 scans are decoded by files of their own, which have to be in the offline copy.
const JP2 = 'AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAEAAAABAAAQcHAAAAAAAPY29scgEAAAAAABEAAACyanAyY/9P/1EAKQAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAQcBAf9SAAwAAAABAAQEBAAB/1wAEEBASEhQSEhQSEhQSEhQ/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAAANAAB/5PPtAgHH8/ACABpz8AUCPFLXSXPwCQXLKiJOiYWV63H2ggAIW4H+v/Z';
test('a scanned PDF opens without a connection', { tag: '@key' }, async ({ page, context }) => {
  await start(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller && window.PPBoot?.started());
  await offline(context);
  // A page whose picture (16 x 16) has a black left half and a white right half.
  await page.evaluate(async b64 => {
    const pic = atob(b64), body = 'q 160 0 0 160 0 0 cm /I Do Q', objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 160 160] /Contents 4 0 R /Resources << /XObject << /I 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
      `<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /JPXDecode /Length ${pic.length} >>\nstream\n${pic}\nendstream`];
    let s = '%PDF-1.5\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
    s += `xref\n0 6\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
    const blob = new Blob([Uint8Array.from(s, c => c.charCodeAt(0))], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'scan', blob, type: blob.type, size: blob.size, name: 's.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'scan-song', title: 'Scan', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'scan', type: blob.type, name: 's.pdf', points: [] } });
    await PP.openPiece('scan-song');
  }, JP2);
  await expect(page.locator('.page canvas[data-done]')).toBeVisible();
  const ink = await page.evaluate(() => { const c = document.querySelector('.page canvas[data-done]'), at = f => c.getContext('2d').getImageData(Math.round(c.width * f), Math.round(c.height / 2), 1, 1).data; return [at(.2)[0], at(.8)[0], at(.2)[3]]; });
  expect(ink[0]).toBeLessThan(40); expect(ink[1]).toBeGreaterThan(215); expect(ink[2]).toBe(255);
  expect(await page.evaluate(async () => Promise.all(Object.keys(PP_FILES).filter(f => f.endsWith('.wasm')).map(f => fetch(f).then(r => r.ok, () => false))))).toEqual([true, true]);
});
