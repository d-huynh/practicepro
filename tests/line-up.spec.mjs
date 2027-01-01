// Lining up two tracks by their waveforms: found by the app, moved by hand, saved as silence or a trim at the start.
import { test, expect, start, inApp, openSong, song, stored } from './helpers.mjs';

const sheet = page => page.locator('#sheetPanel');
// A "recording": short notes at irregular moments, the same in both tracks, `late` seconds in, at a tempo, with its own noise.
const RECORDING = `(late, tempo = 1, seed = 1, sec = 24) => {
  const rate = 11025, n = Math.round((sec * tempo + Math.max(0, late)) * rate), v = new DataView(new ArrayBuffer(44 + n * 2)), str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647, r = rnd(7), noise = rnd(seed + 99), x = new Float32Array(n);
  for (let t = 1; t < sec - 1; t += 0.2 + r() * 0.5) { const f = 150 * 2 ** (r() * 3), a = Math.round((t * tempo + late) * rate); for (let i = 0; i < rate * 0.3; i++) if (x[a + i] != null) x[a + i] += 0.4 * Math.exp(-i / rate * 9) * Math.sin(2 * Math.PI * f * i / rate); }
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i] + 0.02 * (noise() - 0.5))) * 32000, true);
  return new Blob([v.buffer], { type: 'audio/wav' });
}`;
async function twoTracks(page, late, tempo = 1, over = {}) {
  await start(page);
  const ms = await inApp(page, `(async () => { const rec = ${RECORDING}, l = []; for (const [id, b] of [['sop', rec(0)], ['bass', rec(${late}, ${tempo}, 2)]]) { await idb.put('media', { id, name: id + '.wav', type: 'audio/wav', added: Date.now(), blob: b }); l.push(await audioDur(b)); } return l; })()`);
  await openSong(page, song({ anchors: [{ t: 0, line: 0, ch: 0 }, { t: 4000, line: 4, ch: 0 }], tracks: [{ id: 'sop', name: 'sop.wav', type: 'audio/wav', label: 'Soprano', parts: ['S'], durationMs: ms[0] }, { id: 'bass', name: 'bass.wav', type: 'audio/wav', label: 'Bass', parts: ['B'], durationMs: ms[1], ...over }] }));
  await inApp(page, `(setMode('sync'), openTr.add('bass'), editToolsSheet())`);
  await sheet(page).getByRole('button', { name: 'Line up with a track…' }).click();
}
const track = async page => (await stored(page, 'test-song')).tracks[1];
const save = page => sheet(page).getByRole('button', { name: 'Save', exact: true });
const shown = async page => parseFloat((await sheet(page).locator('output').textContent()).replace('−', '-'));

test('a track that starts late is found and trimmed; shared times stay', { tag: '@key' }, async ({ page }) => {
  await twoTracks(page, 1.3);
  await expect(sheet(page).getByText('Lined up automatically.')).toBeVisible({ timeout: 15000 });
  expect(Math.abs(await shown(page) + 1.3)).toBeLessThan(0.011);
  await sheet(page).getByRole('button', { name: '+0.01' }).click(); await sheet(page).getByRole('button', { name: '−0.01' }).click();
  await save(page).click();
  await expect(sheet(page).getByRole('button', { name: 'Line up with a track…' })).toBeVisible();   // back in Info
  await expect.poll(async () => (await track(page)).segments?.length).toBe(1);
  const s = (await track(page)).segments; expect(Math.abs(s[0].from - 1300)).toBeLessThan(10);
  expect((await stored(page, 'test-song')).anchors.map(a => a.t)).toEqual([0, 4000]);
  // Now they fit.
  await sheet(page).getByRole('button', { name: 'Line up with a track…' }).click();
  await expect(sheet(page).getByText('They already start together.')).toBeVisible({ timeout: 15000 });
  await expect(save(page)).toBeDisabled();
});

test('a track that starts early gets silence, and its own times move along', async ({ page }) => {
  await twoTracks(page, -0.8, 1, { times: { lyrics: [{ t: 0, line: 0, ch: 0 }, { t: 3000, line: 4, ch: 0 }] } });
  await expect(sheet(page).getByText('Lined up automatically.')).toBeVisible({ timeout: 15000 });
  await save(page).click();
  await expect.poll(async () => (await track(page)).segments?.[0].file).toBe('silence');
  const t = await track(page); expect(Math.abs(t.segments[0].to - 800)).toBeLessThan(10); expect(t.segments[1]).toEqual({ from: 0 });
  expect(t.times.lyrics.map(a => a.t)).toEqual([0, 3000 + t.segments[0].to]);
});

test('another tempo is named', async ({ page }) => {
  await twoTracks(page, 0.5, 1.02);
  await expect(sheet(page).getByText(/the tempo differs: at the end, Bass is 0\.[45]\d s late/)).toBeVisible({ timeout: 20000 });
});

test('dragging moves the track, the other waveform scrolls, and both play together', async ({ page }) => {
  await twoTracks(page, 1);
  await expect(sheet(page).getByText('Lined up automatically.')).toBeVisible({ timeout: 15000 });
  await sheet(page).getByRole('button', { name: 'Reset' }).click(); expect(await shown(page)).toBe(0);
  const w = sheet(page).locator('.lu-wave'), b = await w.boundingBox(), ms = 15000 / b.width;
  const drag = async (y, dx) => { await page.mouse.move(b.x + 200, b.y + y); await page.mouse.down(); await page.mouse.move(b.x + 200 + dx / 2, b.y + y); await page.mouse.move(b.x + 200 + dx, b.y + y); await page.mouse.up(); };
  await drag(130, 40); expect(Math.abs(await shown(page) - 40 * ms / 1000)).toBeLessThan(0.06);
  const at = await shown(page); await drag(40, -60); expect(await shown(page)).toBe(at);
  const head = () => w.locator('.lu-head').evaluate(e => parseFloat(e.style.left));
  await page.mouse.click(b.x + b.width / 2, b.y + 40); await expect.poll(async () => Math.round(await head())).toBe(50);
  await sheet(page).getByRole('button', { name: 'Play both' }).click(); await expect.poll(head, { timeout: 10000 }).toBeGreaterThan(53);
  await sheet(page).getByRole('button', { name: 'Pause' }).click(); const h = await head(); await page.waitForTimeout(200); expect(await head()).toBe(h);
});

test('a song that is only online is downloaded after a tap', async ({ page }) => {
  await twoTracks(page, 1);
  await expect(sheet(page).getByText('Lined up automatically.')).toBeVisible({ timeout: 15000 });
  const got = () => page.evaluate(() => window.got.length);
  await inApp(page, `(async () => { closeSheet(); window.got = []; const kept = {}, real = window.fetch;
    for (const id of ['sop', 'bass']) { kept[id + '.wav'] = new Blob([await (await idb.get('media', id)).blob.arrayBuffer()]); await idb.del('media', id); }
    window.fetch = (u, o) => { const k = String(u).split('/online/')[1]; if (!k) return real(u, o); window.got.push(k); return Promise.resolve(new Response(kept[k])); };
    window.PPX.mediaUrl = k => new URL('online/' + k, location.href).href; piece.src = { files: { sop: 'sop.wav', bass: 'bass.wav' } }; lineUpSheet(piece.tracks[1]); })()`);
  const go = sheet(page).getByRole('button', { name: 'Download and compare' }); await expect(go).toBeVisible(); expect(await got()).toBe(0);
  await go.click(); await expect(sheet(page).getByText('Lined up automatically.')).toBeVisible({ timeout: 15000 }); expect(await got()).toBe(2);
});
