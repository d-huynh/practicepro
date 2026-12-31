import { test as base, expect, webkit } from '@playwright/test';
import { createServer, get } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The Safari engine can't store files (Blobs) in IndexedDB in a private window, and Playwright's normal test context is one.
// So the iPhone tests use a real profile folder, like the app on a phone.
export const test = base.extend({
  context: async ({ context, browserName, contextOptions, headless, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, serviceWorkers }, use) => {
    if (browserName !== 'webkit') return use(context);
    const dir = mkdtempSync(join(tmpdir(), 'pp-webkit-'));
    const own = await webkit.launchPersistentContext(dir, { ...contextOptions, headless, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, serviceWorkers });
    await use(own);
    await own.close(); rmSync(dir, { recursive: true, force: true });
  },
});
export { expect };

export const EXAMPLE = 'example-jingle-bells';

// Opens the library with the voice question already answered. Nothing outside the test server is loaded.
export async function start(page, url = './') {
  await page.context().route(u => u.hostname !== 'localhost', r => r.abort());
  await page.goto(url);
  await page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
}
// Runs code inside the app's scope and returns its (JSON) value.
export const inApp = (page, code) => page.evaluate(c => window.__pp(c), code);

// Hides the page and shows it again as a browser does: no pictures are drawn meanwhile, and the ones asked for come after the event.
export const hiding = page => page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), held = new Map(); let hidden = false, n = 1e9;
  Object.defineProperty(document, 'hidden', { get: () => hidden }); Object.defineProperty(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
  window.requestAnimationFrame = f => { if (!hidden) return raf(f); held.set(++n, f); return n; };
  window.cancelAnimationFrame = id => { held.delete(id); caf(id); };
  window.locks = []; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { const l = { released: false, release: async () => { l.released = true; } }; locks.push(l); return l; } } });
  window.setHidden = on => {
    hidden = on; if (on) for (const l of locks) l.released = true;
    const l = [...held.values()]; held.clear(); if (!on) raf(t => l.forEach(f => f(t)));
    document.dispatchEvent(new Event('visibilitychange'));
  };
});

// The mouse wheel over the score, where the mouse is. Playwright has none in mobile Safari, so there the app gets the event.
export const wheel = (page, dy) => base.info().project.name.startsWith('iphone') ? inApp(page, `(main.dispatchEvent(new WheelEvent('wheel', { deltaY: ${dy}, bubbles: true, cancelable: true })), 0)`) : page.mouse.wheel(0, dy);

// Where something on the score is. The score is redrawn whenever a detection behind it ends, so the place is read in one go;
// Playwright's boundingBox() finds the element first and gives null when it was replaced before it could measure.
export async function boxOf(page, sel, nth = 0) {
  let b = null;
  await expect.poll(async () => b = await page.evaluate(([s, i]) => { const r = document.querySelectorAll(s)[i]?.getBoundingClientRect(); return r?.width ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; }, [sel, nth])).toBeTruthy();
  return b;
}
// Stores a song the way the current app does, then opens it.
export async function openSong(page, song) {
  await page.evaluate(async s => { await PP.idb.put('pieces', s); await PP.openPiece(s.id); }, song);
  await expect(page.locator('#pieceView')).toBeVisible();
}
export const stored = (page, id) => page.evaluate(i => PP.idb.get('pieces', i), id);
export async function openExample(page) {
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); p.layoutChosen = true; await PP.idb.put('pieces', p); await PP.openPiece(id); }, EXAMPLE);
  await expect(page.locator('#pieceView')).toBeVisible();
}
// Two voices, verses, a repeated chorus, tags, a soft break, a group, PDF points and times on both sides.
export const TEXT = `[Intro]
[#1]

[Verse 1]
[TB] When the morning comes
[SA] Sing with me | sing again
[#5] All together now
[+] Everyone at once

[Chorus]
Hallelujah, hallelujah
[mf] Sing it louder

[Verse 2]
When the evening falls
Stay with me and stay again
All together home
Everyone at rest

[Chorus]`;
export const song = (over = {}) => ({
  id: 'test-song', title: 'Test song', part: '', created: 1000, updated: 1000, layoutChosen: true, tracks: [],
  score: { kind: 'lyrics', text: TEXT, breaks: [] },
  anchors: [{ t: 0, line: 0, ch: 0 }, { t: 4000, line: 4, ch: 0 }, { t: 8000, line: 5, ch: 0 }, { t: 8500, line: 5, ch: 0, parts: 'T' }, { t: 12000, line: 6, ch: 0 }, { t: 16000, line: 10, ch: 0 }, { t: 20000, line: 11, ch: 0 }],
  ...over,
});

// No connection: the test server drops every request of this browser (tests/server.mjs). Playwright's own offline switch
// makes the Safari engine fail the page load itself, before the service worker can answer.
export const offline = context => context.addCookies([{ name: 'offline', value: '1', domain: 'localhost', path: '/' }]);
// The site at an address of its own, for one test. release('new') publishes the app's next version there, release('half') a
// half-published one. (A cookie won't do: Safari's engine loads the service worker's version.js without cookies.)
export async function ownSite(baseURL) {
  let which = '';
  const to = new URL(baseURL), server = createServer((req, res) => {
    get({ host: to.hostname, port: to.port, path: req.url, headers: { cookie: which && 'release=' + which } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  });
  await new Promise(ok => server.listen(0, ok));
  return { url: `http://localhost:${server.address().port}${to.pathname}`, release: w => { which = w; }, close: () => { server.closeAllConnections(); server.close(); } };
}
