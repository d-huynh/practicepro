// Songs from MobileSheets (.msf). The files are made here, from the sections worked out in 29a-mobilesheets.ts; nothing of a real song is in them.
import { test, expect, start, inApp, stored } from './helpers.mjs';

const i32 = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; }, f32 = n => { const b = Buffer.alloc(4); b.writeFloatBE(n); return b; };
const i64 = n => Buffer.concat([i32(0), i32(n)]), str = s => { const b = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
const tag = n => Buffer.from('ffff' + n, 'hex'), cat = (...l) => Buffer.concat(l), no = i32(-1), zero = i32(0);
// A PDF of empty pages, 600 x 800.
function pdf(n) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${i + 3} 0 R`).join(' ')}] >>`, ...Array.from({ length: n }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] >>')];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return Buffer.from(s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
}
// Not music, but it begins like an MP3, and holds marks that must not be taken for sections.
const mp3 = k => cat(Buffer.from('ID3\x03\x00'), tag('0120'), str('Trap'), tag('0158'), Buffer.alloc(600, k), i32(-1));
const dir = '/storage/emulated/0/Music/';
const audio = (title, ms, data) => cat(tag('0140'), i32(1), str(title), zero, i32(ms), no, no, Buffer.from([0]), i32(ms), f32(0.75), str('Someone'), i32(-559038737), str(title + '.mp3'), zero, f32(1), i64(data.length), str(dir + title + '.mp3'), data, tag('0144'));
const button = (o) => cat(tag('0158'), str(o.label || ''), i32(o.page || 0), i32(o.action ?? 13), i32(o.s), zero, f32(o.x * 3), f32(o.y * 3), f32(3), f32(3), no, i32(1), str(o.track ? o.track + '.mp3' : ''), tag('0161'));
const score = (name, pages, data) => cat(tag('0501'), i32(1), i32(1), str(pages), str(name), str(''), i32(1), i32(-1234), no, no, i64(data.length), str(dir + name), data, tag('0529'));
const mark = kind => cat(tag('0126'), zero, Buffer.from([kind, 100]), f32(3), f32(3), i32(3), f32(600), f32(800), Buffer.alloc(20), tag('0135'));
const song = (title, ...parts) => cat(tag('0120'), str(title), Buffer.alloc(40), ...parts);
const msf = (...songs) => cat(Buffer.from('ff0f9834', 'hex'), tag('0001'), i32(29), i32(0x01010001), tag('0099'), tag('0100'), i32(1), i32(1), ...songs, tag('0999'), tag('5000'));
const pick = async (page, ...files) => {
  const choose = page.waitForEvent('filechooser'); await page.locator('#importBtn').click();
  await (await choose).setFiles(files.map(([name, buffer]) => ({ name, mimeType: 'application/octet-stream', buffer })));
};
const pieces = page => page.evaluate(async () => (await PP.idb.all('pieces')).filter(p => p.id.startsWith('ms')));

const crop = tag('0124'), full = () => song('My Song', crop, i32(13), i32(16), i32(581), i32(790), tag('0125'), mark(1), mark(1), mark(3),
  audio('My Song - Bass', 60000, mp3(1)), audio('My Song - all', 60500, mp3(2)), audio('My Song - no Bass', 60000, mp3(3)), audio('My Song - Intro', 9000, mp3(4)),
  button({ page: 1, s: 41, x: 300, y: 200, track: 'My Song - Bass' }), button({ page: 0, s: 5, x: 60, y: 400, track: 'My Song - Bass', label: 'Verse' }), button({ page: 0, s: 5, x: 66, y: 400, track: 'My Song - all' }),
  button({ page: 0, s: 2, x: 60, y: 80, track: 'My Song - Intro' }), button({ s: 0, x: 1, y: 1, action: 4 }), button({ s: 99, x: 1, y: 1, track: 'My Song - Bass' }),
  score('My Song.pdf', '2-3', pdf(4)));

test('a MobileSheets song comes in with its PDF, tracks and smart buttons, and a report', { tag: '@key' }, async ({ page }) => {
  await start(page); await pick(page, ['My Song.msf', msf(full())]);
  const sheet = page.locator('#sheetPanel'), yes = sheet.locator('.ms-yes li'), no = sheet.locator('.ms-no li');
  await expect(page.locator('#msSum')).toHaveText('1 song added');
  await expect(yes).toHaveText(['PDF with 4 pages', '4 tracks: Bass, all, no Bass, Intro', /^4 smart buttons, now timed points: 0:02, 0:05, 0:41$/]);
  await expect(no).toHaveText(['Drawn on the score: 2 pen drawings, 1 stamp', 'Only pages 2-3 were shown. PracticePro shows the whole PDF.', '1 smart button that does something other than play a track', '1 smart button whose track or page was not found', 'The name of 1 smart button', 'The crop of 1 page']);
  const [p] = await pieces(page), at = id => p.score.points.find(q => q.id === id), t = p.tracks;
  expect(p.title).toBe('My Song'); expect(p.score.points.length).toBe(3);
  // Pages 2-3 of the PDF are shown: the button on page 2 of the song is on page 3 of the PDF (counted from 0 here).
  expect(p.anchors.map(a => [a.t, a.page, a.pt, at(a.pid).pt])).toEqual([[5000, 1, [0.1, 0.5], [0.1, 0.5]], [41000, 2, [0.5, 0.25], [0.5, 0.25]]]);
  expect(t.map(x => [x.durationMs, x.parts || null, x.times ? x.times.sheet.map(a => a.t) : null])).toEqual([[60000, ['B'], null], [60500, ['F'], null], [60000, [], null], [9000, null, [2000]]]);
  // The files inside are unchanged.
  expect(await page.evaluate(async id => (await PP.idb.get('media', id)).size, t[0].id)).toBe(mp3(1).length);
  await sheet.getByRole('button', { name: 'Open song' }).click();
  await expect(page.locator('#pieceView')).toBeVisible(); await expect(page.locator('#pTitle')).toHaveText('My Song');
});

test('several files and several songs in one file; the same song twice stays as it is here', async ({ page }) => {
  await start(page);
  const two = msf(song('One', score('One.pdf', '1', pdf(1))), song('Two', audio('Two', 3000, mp3(5))));
  await pick(page, ['two.msf', two], ['bad.msf', Buffer.from('nothing like it')], ['empty.msf', msf(song('No files'))], ['all.msb', Buffer.from('a backup here')]);
  await expect(page.locator('#msSum')).toHaveText('2 songs added · 3 could not be imported');
  await expect(page.locator('.ms-song summary b')).toHaveText(['One', 'Two', 'bad.msf', 'No files', 'all.msb']);
  await expect(page.locator('.ms-bad')).toHaveText([/not a MobileSheets song/, /no score and no recording/, /is a backup/]);
  await page.locator('#sheetPanel').getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#pieceList')).toContainText('Two');
  const one = (await pieces(page)).find(p => p.title === 'One');
  await page.evaluate(async id => { const p = await PP.idb.get('pieces', id); p.note = 'mine'; await PP.idb.put('pieces', p); }, one.id);
  await pick(page, ['two.msf', two]);
  await expect(page.locator('#msSum')).toHaveText('2 songs already here');
  expect((await stored(page, one.id)).note).toBe('mine'); expect((await pieces(page)).length).toBe(2);
});

test('a cut-off file says what is missing, and PracticePro files still open from the same button', async ({ page }) => {
  await start(page); const whole = msf(song('Cut', audio('Cut - Alto', 3000, mp3(6)), score('Cut.pdf', '1', pdf(2))));
  await pick(page, ['cut.msf', whole.subarray(0, whole.length - 200)]);
  await expect(page.locator('.ms-no li')).toHaveText(['Cut.pdf: could not be read']); await expect(page.locator('.ms-yes li')).toHaveText(['1 track: Alto']);
  await page.locator('#sheetPanel').getByRole('button', { name: 'Close' }).click();
  await pick(page, ['own.json', Buffer.from(JSON.stringify({ format: 'practicepro-map', version: 1, id: 'own', title: 'Own song', tracks: [], score: { kind: 'lyrics', text: 'One\nTwo', breaks: [] }, anchors: [] }))]);
  await expect(page.locator('#pTitle')).toHaveText('Own song');
});
