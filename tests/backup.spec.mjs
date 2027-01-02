// Backup of all songs, restoring it, and managing what is stored (src/app/29b-zip.ts, 29c-backup.ts).
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, start, inApp, song, stored } from './helpers.mjs';

// Songs with files. files: [id, size]; the bytes follow from the id. Everything but the example song goes first.
const fill = (page, list) => page.evaluate(async list => {
  const bytes = (id, n) => { const b = new Uint8Array(n); let x = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7); for (let i = 0; i < n; i++) { x = Math.imul(x, 1103515245) + 12345; b[i] = x >>> 16; } return b; };
  for (const { files = [], ...p } of list) {
    for (const [id, n] of files) await PP.idb.put('media', { id, name: id + '.mp3', type: 'audio/mpeg', size: n, added: Date.now(), blob: new Blob([bytes(id, n)], { type: 'audio/mpeg' }) });
    await PP.idb.put('pieces', { part: '', created: 1000, used: 1000, updated: 1000, anchors: [], score: null, tracks: files.map(([id]) => ({ id, name: id + '.mp3', type: 'audio/mpeg', durationMs: 1000 })), ...p });
  }
  await PP.renderLibrary();
}, list);
// Everything stored, to compare: songs as they are, files by size and checksum.
const all = page => page.evaluate(async () => ({ pieces: (await PP.idb.all('pieces')).sort((a, b) => a.id < b.id ? -1 : 1),
  media: Object.fromEntries(await Promise.all((await PP.idb.all('media')).map(async m => [m.id, [m.name, m.type, m.size, __pp('crcOf')(new Uint8Array(await m.blob.arrayBuffer()))]]))) }));
// The picked file is in the browser's private storage, which has the same kind of handle as a file on disk.
const picker = page => page.addInitScript(() => { window.showSaveFilePicker = async o => { window.suggested = o.suggestedName; const dir = await navigator.storage.getDirectory(), f = await dir.getFileHandle('backup.zip', { create: true }); f.remove ||= () => dir.removeEntry('backup.zip'); return f; }; });   // Safari has neither the picker nor remove()
const noPicker = page => page.addInitScript(() => { delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; navigator.canShare = undefined; });
const wipe = page => page.evaluate(async () => { for (const s of ['pieces', 'media']) for (const k of await PP.idb.keys(s)) await PP.idb.del(s, k); for (const k of ['playlists', 'localPls', 'myVoices', 'plSongs']) PP.ls.set(k, k === 'plSongs' ? {} : []); await PP.renderLibrary(); });
const job = page => page.locator('#libJobs .job');
const pick = async (page, button, path) => { const c = page.waitForEvent('filechooser'); await page.locator(button).click(); await (await c).setFiles(path); };
// Makes a backup by the download, and returns where it is.
async function download(page) {
  await page.locator('#backupBtn').click(); await page.locator('#backupGo').click();
  await expect(job(page)).toContainText('ready'); const d = page.waitForEvent('download'); await job(page).getByRole('button', { name: 'Save file' }).click();
  const at = join(mkdtempSync(join(tmpdir(), 'pp-')), 'b.zip'); await (await d).saveAs(at); await job(page).getByRole('button', { name: 'Close' }).click(); return at;
}
const A = { id: 'a', title: 'Ave: Maria / 1', myNote: 'breathe', files: [['fa', 5000], ['both', 7000]] }, B = { id: 'b', title: 'Ave: Maria / 1', files: [['both', 7000], ['fb', 9e6]] };

test('a backup brings everything back, and holds no keys', { tag: '@key' }, async ({ page }) => {
  await picker(page); await start(page);
  const raw = Buffer.alloc(32, 5).toString('base64');
  await fill(page, [A, { ...B, src: { key: 's/x.json', k: raw } }, song({ id: 'c', title: 'Words', used: 5 })]);
  await page.evaluate(() => { const s = PP.ls.set; s('r2', { bucket: 'x', enc: { ct: 'SECRET1' } }); s('plKeys', { ct: 'SECRET2' }); localStorage.setItem('pp.plKey.abc', 'SECRET3');
    s('playlists', [{ code: 'some-choir-abc123', title: 'Choir', used: 3 }]); s('localPls', [{ id: 'lp1', title: 'Mine', songs: ['a', 'c'], updated: 3 }]); s('myVoices', ['A1']); s('follow', 'always'); });
  const before = await all(page);
  await page.locator('#backupBtn').click();
  await expect(page.locator('.pk-foot')).toContainText('4 songs'); await page.locator('#backupGo').click();
  await expect(job(page)).toContainText('Backup saved'); await expect(job(page)).toContainText('4 songs saved');
  expect(await page.evaluate(() => suggested)).toMatch(/^PracticePro-\d{4}-\d\d-\d\d\.zip$/);
  // Any program can open it.
  const at = join(mkdtempSync(join(tmpdir(), 'pp-')), 'b.zip');
  writeFileSync(at, Buffer.from(await page.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle('backup.zip')).getFile(); return new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(',')[1]); x.readAsDataURL(f); }); }), 'base64'));
  const names = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps([z.namelist(), "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".json"))]))', at], { maxBuffer: 1e9 }).toString());
  expect(names[0]).toEqual(expect.arrayContaining(['practicepro-backup.json', 'Ave_ Maria _ 1/fa.mp3', 'Ave_ Maria _ 1/song.json', 'Ave_ Maria _ 1 (2)/fb.mp3', 'Words/song.json']));
  expect(names[0].filter(n => n.endsWith('both.mp3')).length).toBe(1);
  expect(names[1]).not.toMatch(/SECRET/); expect(names[1]).not.toContain(raw); expect(names[1]).toContain('"k":"key:');

  await wipe(page); await page.evaluate(() => PP.ls.set('follow', 'needed')); await job(page).getByRole('button', { name: 'Close' }).click();
  await pick(page, '#importBtn', at);   // "Open file" knows a backup, too
  await expect(page.locator('#sheetPanel')).toContainText('4 songs'); await expect(page.locator('#rsMode')).toHaveCount(0);
  await expect(page.locator('#rsSet')).toBeChecked(); await page.locator('#rsGo').click();
  await expect(job(page)).toContainText('4 songs restored');
  const after = await all(page); before.pieces.find(p => p.id === 'b').src.k = after.pieces.find(p => p.id === 'b').src.k;
  expect(after).toEqual(before);
  expect(await page.evaluate(() => ['playlists', 'localPls', 'myVoices', 'follow', 'restoreLeft'].map(k => PP.ls.get(k, null)))).toEqual([[{ code: 'some-choir-abc123', title: 'Choir', used: 3 }], [{ id: 'lp1', title: 'Mine', songs: ['a', 'c'], updated: 3 }], ['A1'], 'always', null]);
});

test('restoring over songs that changed: keep mine, the backup’s, or both', async ({ page }) => {
  await noPicker(page); await start(page); await fill(page, [A, B]); const at = await download(page);
  const change = () => page.evaluate(async () => { const p = await PP.idb.get('pieces', 'a'); p.title = 'Changed'; await PP.idb.put('pieces', p); });
  const restore = async mode => {
    await page.locator('#backupBtn').click(); await pick(page, '#restoreGo', at);
    await expect(page.locator('#rsMode')).toContainText('1 song is different here'); await expect(page.locator('#rsSet')).not.toBeChecked();
    await page.locator(`#rsMode input[value=${mode}]`).check(); await page.locator('#rsGo').click(); await expect(job(page)).toContainText('Backup restored');
    const t = await job(page).textContent(); await job(page).getByRole('button', { name: 'Close' }).click(); return t;
  };
  await change(); expect(await restore('mine')).toContain('1 song kept as it is here'); expect((await stored(page, 'a')).title).toBe('Changed');
  for (const n of [1, 2]) { await restore('both'); expect((await all(page)).pieces.some(p => /^Ave: Maria \/ 1 \(1970-/.test(p.title))).toBe(true); expect((await all(page)).pieces.length).toBe(4); }   // twice makes no second copy
  await restore('file'); expect((await stored(page, 'a')).title).toBe('Ave: Maria / 1');
});

test('a stopped restore goes on with the same file; a damaged file is named', async ({ page }) => {
  await noPicker(page); await start(page); await fill(page, [A, B, { id: 'z', title: 'Zed', files: [['fz', 4000]] }]); const at = await download(page), before = await all(page);
  await wipe(page);
  // Stops at the second song, as if the app were closed there.
  await inApp(page, `(() => { const put = idb.put; idb.put = async (s, v) => { const r = await put(s, v); if (s === 'pieces') UI.jobs.list[0].off.abort(); return r; }; window.putBack = () => { idb.put = put; }; })()`);
  await page.locator('#backupBtn').click(); await pick(page, '#restoreGo', at); await page.locator('#rsGo').click();
  await expect(job(page)).toContainText('Restoring stopped'); await expect(job(page)).toContainText('1 song restored'); expect((await all(page)).pieces.length).toBe(1);
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started());
  await expect(job(page)).toContainText('1 of 4 songs of “b.zip” are done');
  const c = page.waitForEvent('filechooser'); await job(page).getByRole('button', { name: 'Go on…' }).click(); await (await c).setFiles(at);
  await page.locator('#rsGo').click(); await expect(job(page)).toContainText('3 songs restored'); await expect(job(page)).toContainText('1 song already here');
  expect(await all(page)).toEqual(before);

  const b = readFileSync(at), i = b.indexOf('fz.mp3') + 200; b[i] ^= 255; writeFileSync(at, b); await wipe(page); await job(page).getByRole('button', { name: 'Close' }).click();
  await page.locator('#backupBtn').click(); await pick(page, '#restoreGo', at); await page.locator('#rsGo').click();
  await expect(job(page)).toContainText('Damaged in the backup: Zed: fz.mp3'); expect((await all(page)).pieces.length).toBe(4);
  // Cut off: the list at its end is missing.
  writeFileSync(at, b.subarray(0, b.length - 100)); await pick(page, '#importBtn', at); await expect(page.locator('#toast')).toContainText('Could not open that file');
});

test('cancelling a backup leaves no file', async ({ page }) => {
  await picker(page); await start(page); await fill(page, [A, B]);
  await inApp(page, `(() => { const f = ZipWriter.prototype.file; ZipWriter.prototype.file = async function (...a) { await new Promise(r => setTimeout(r, 400)); return f.apply(this, a); }; })()`);
  await page.locator('#backupBtn').click(); await page.locator('#backupGo').click(); await job(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(job(page)).toContainText('Backup stopped');
  expect(await page.evaluate(async () => { const l = []; for await (const k of (await navigator.storage.getDirectory()).keys()) l.push(k); return l; })).toEqual([]);
});

test('zip64: files far into a big backup are found', async ({ page }) => {
  await start(page);
  const b64 = await inApp(page, `(async () => { const z = new ZipWriter(new Date(), 50); z.text('a.txt', 'first'); await z.file('ü/b.bin', new Blob(['second file']), () => {}); z.text('c.txt', 'third');
    const f = z.done(), l = await zipList(f), out = []; for (const e of l.values()) out.push(e.name + '=' + new TextDecoder().decode(await zipRead(f, e)));
    if (out.join() !== 'a.txt=first,ü/b.bin=second file,c.txt=third') throw new Error(out.join()); let s = ''; for (const x of new Uint8Array(await f.arrayBuffer())) s += String.fromCharCode(x); return btoa(s); })()`);
  const at = join(mkdtempSync(join(tmpdir(), 'pp-')), 'z.zip'); writeFileSync(at, Buffer.from(b64, 'base64'));
  expect(execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print([z.read(n).decode() for n in z.namelist()])', at]).toString().trim()).toBe("['first', 'second file', 'third']");
});

test('Manage songs: thousands of rows, older versions, files that are shared', async ({ page }) => {
  await start(page);
  await fill(page, [A, { ...A, id: 'a2', title: A.title + ' (2026-01-02 10:00)', updated: 2000, files: [['fa', 5000]] }, B, { id: 'on', title: 'Online one', src: { key: 's/on.json' }, files: [['fo', 3000]] }]);
  await page.evaluate(async () => { for (let i = 0; i < 1500; i++) await PP.idb.put('pieces', { id: 'n' + i, title: 'Song ' + i, tracks: [], anchors: [], score: null, used: i, updated: i }); });
  await page.locator('#manageBtn').click(); const p = page.locator('#sheetPanel'), rows = p.locator('.pk-row'), row = t => rows.filter({ hasText: t });
  await expect(rows.first()).toContainText(A.title); expect(await rows.count()).toBeLessThan(40);
  await p.evaluate(e => { e.scrollTop = e.scrollHeight; }); await expect(row('Song 999')).toBeVisible(); expect(await rows.count()).toBeLessThan(40);
  await p.evaluate(e => { e.scrollTop = 0; });
  // The older version of the two; its file is used by the newer one, so only the other one's space is freed.
  await p.locator('.pk-only').selectOption('older'); await expect(rows).toHaveCount(1); await p.locator('.pk-all input').check();
  await expect(p.locator('.pk-foot')).toContainText('1 song'); await p.locator('.pk-only').selectOption('all');
  // A single file of a song that stays.
  await p.getByRole('searchbox').fill('onl'); await expect(rows).toHaveCount(1); await p.getByRole('button', { name: /^Files of/ }).click(); await p.locator('.pk-row.file input').check();
  await expect(p.locator('.pk-foot')).toContainText('1 song + 1 single file · frees 3 KB');
  await p.locator('#mgDel').click(); await expect(p.locator('.mg-l.only')).toContainText(A.title); await expect(p).toContainText('Online one: fo'); await p.locator('#mgYes').click();
  await expect(page.locator('#toast')).toContainText('Deleted');
  const now = await page.evaluate(async () => [await PP.idb.get('pieces', 'a'), !!await PP.idb.get('pieces', 'on'), (await PP.idb.keys('media')).filter(k => /^(f.|both)$/.test(k)).sort()]);
  expect(now).toEqual([undefined, true, ['both', 'fa', 'fb']]);
  // What is ticked can be backed up instead.
  await p.getByRole('searchbox').fill('onl'); await p.locator('.pk-row input').first().check(); await p.locator('#mgSave').click(); await expect(p.locator('.pk-foot')).toContainText('1 song');
});

test('the library can be searched, sorted and filtered', async ({ page }) => {
  await start(page); await page.evaluate(() => PP.ls.set('localPls', [{ id: 'lp1', title: 'Mass', songs: ['x'], updated: 1500 }]));
  await fill(page, [{ id: 'x', title: 'Österliche 10', used: 9e12, files: [['fx', 10]] }, { id: 'y', title: 'Agnus 9', used: 8e12, files: [['fy', 9e6]] }, { id: 'q', title: 'Agnus 10', used: 7e12, tracks: [{ id: 'gone', name: 'x.mp3' }] }]);
  const names = () => page.locator('#pieceList > li .pi-title').allTextContents(), set = (s, v) => page.locator(s).selectOption(v);
  const first = await names(); expect(first.slice(0, 2)).toEqual(['Mass', 'Österliche 10'].sort((a, b) => first.indexOf(a) - first.indexOf(b)));
  await set('#libSort', 'name'); expect((await names()).slice(0, 2)).toEqual(['Agnus 9', 'Agnus 10']);
  await set('#libSort', 'size'); expect((await names())[0]).toBe('Agnus 9');
  await set('#libOnly', 'playlists'); expect(await names()).toEqual(['Mass']);
  await set('#libOnly', 'stored'); expect(await names()).not.toContain('Agnus 10');
  await set('#libOnly', 'songs'); await page.locator('#libFind').fill('oster'); expect(await names()).toEqual(['Österliche 10']);
  await page.locator('#libFind').fill('nothing like it'); await page.getByRole('button', { name: 'Show everything' }).click(); expect((await names()).length).toBe(5);
  // The order stays, the filter doesn't.
  await set('#libOnly', 'playlists'); await page.reload(); await page.waitForFunction(() => window.PPBoot?.started() && document.querySelector('#pieceList li'));
  await expect(page.locator('#libSort')).toHaveValue('size'); await expect(page.locator('#libOnly')).toHaveValue('all');
});
