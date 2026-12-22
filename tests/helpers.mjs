import { expect } from '@playwright/test';

export const EXAMPLE = 'example-jingle-bells';

// Opens the library with the voice question already answered. Nothing outside the test server is loaded.
export async function start(page) {
  await page.context().route(u => u.hostname !== 'localhost', r => r.abort());
  await page.goto('./');
  await page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
}
// Runs code inside the app's scope and returns its (JSON) value.
export const inApp = (page, code) => page.evaluate(c => window.__pp(c), code);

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
