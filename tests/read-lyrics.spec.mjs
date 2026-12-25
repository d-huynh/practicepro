// Read lyrics (experimental, src/app/23d-read-lyrics.ts): the words a PDF holds, per voice and verse, with syllables joined.
import { test, expect, start, inApp } from './helpers.mjs';

// Two systems of two staves. Two verses between the staves (numbers printed in the first system only), words for T+B below;
// hyphens are drawn as short strokes, one is typed; "to-day" is split between the systems.
const V1 = [['1.', 'Hal', '-', 'le', '-', 'lu', '-', 'jah,', 'sing', 'to', '-'], ['day', 'a', 'new', 'song.']], V2 = [['2.', 'Come', 'and', 'be', '-', 'hold', 'the', 'light'], ['of', 'the', 'morn', '-', 'ing.']], LOW = [['Oh', 'sing', 'a', 'song'], ['of', 'joy', 'to', 'all.']];
function pdf({ words = true, picture = false } = {}) {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`), text = (x, y, s, f = 'F1') => out.push(`BT /${f} 11 Tf ${x} ${y} Td (${s}) Tj ET`);
  const row = (y, ws) => { let x = 78; for (const [i, w] of ws.entries()) { if (w === '-') { if (i === 2) text(x - 12, y, '-'); else line(x - 12, y + 2.6, x - 8, y + 2.6); continue; } text(x, y, w); x += w.endsWith('.') && i === 0 ? 14 : 48; } };
  if (picture) out.push('q 612 0 0 792 0 0 cm /I0 Do Q');
  else [700, 450].forEach((top, k) => {
    const low = top - 90;
    for (const y of [top, low]) for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    line(60, low - 24, 60, top); for (const x of [200, 380, 550]) line(x, low - 24, x, top);
    if (!words) return;
    row(top - 45, V1[k]); row(top - 58, V2[k]); row(low - 45, LOW[k]);
    if (!k) { text(470, low - 45, 'bass melody', 'F2'); text(300, top + 14, 'Ah'); }
  });
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /XObject << /I0 7 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>', '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\nz\nendstream'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, data) {
  await start(page);
  await page.evaluate(async s => {
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'rl', blob, type: blob.type, size: blob.size, name: 'v.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'rl-song', title: 'Read', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'rl', type: blob.type, name: 'v.pdf', points: [] } });
    await PP.openPiece('rl-song');
  }, data);
  await expect(page.locator('#score .page canvas')).toBeVisible();
  await inApp(page, `setMode('points', true)`);
}
const openView = async page => { await page.locator('#ptMoreBtn').click(); await page.getByText('Read lyrics (experimental)').click(); };
const rows = page => page.locator('#readBar .readrow').evaluateAll(l => l.map(e => [e.firstChild.textContent, ...[...e.querySelectorAll('.readline')].map(x => x.textContent)]));

test('lyrics are read per voice and verse, for a system and for the page, and nothing changes', async ({ page }) => {
  await open(page, pdf()); const before = await inApp(page, 'JSON.stringify(piece.score)');
  await openView(page);
  await expect(page.locator('#readBar .readrow').first()).toBeVisible();
  expect(await rows(page)).toEqual([['S+A · 1', 'Hallelujah, sing to-'], ['S+A · 2', 'Come and behold the light'], ['T+B', 'Oh sing a song'], ['Left out', 'Ah', 'bass melody']]);
  await page.locator('.readsys').nth(1).click();
  await expect(page.locator('.readsys').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => rows(page)).toEqual([['S+A · 1', 'day a new song.'], ['S+A · 2', 'of the morning.'], ['T+B', 'of joy to all.']]);
  await page.locator('#readBar').getByRole('tab', { name: 'Page' }).click();
  await expect.poll(() => rows(page)).toEqual([['S+A · 1', 'Hallelujah, sing today', 'a new song.'], ['S+A · 2', 'Come and behold the light', 'of the morning.'], ['T+B', 'Oh sing a song', 'of joy to all.'], ['Left out', 'Ah', 'bass melody']]);
  expect(await inApp(page, 'JSON.stringify(piece.score)')).toBe(before);
  await page.locator('#readBar').getByRole('button', { name: 'Close' }).click(); await expect(page.locator('#readBar, .readlay')).toHaveCount(0); await expect(page.locator('#tabRow')).toBeVisible();
  // leaving Edit ends it too
  await openView(page); await expect(page.locator('.readlay')).toHaveCount(1); await page.locator('#editBtn').click(); await expect(page.locator('#readBar, .readlay')).toHaveCount(0);
});
test('the voices set on the lyrics boxes are used', async ({ page }) => {
  await open(page, pdf()); await inApp(page, 'detectStaves([0])');
  const r = await inApp(page, `(() => { lyAll(piece.score.systems[0][0]).forEach((o, i) => { o.l.ps = ['S', 'A', 'B'][i]; }); return readLyrics(0).then(r => r.systems[0].rows.map(x => [x.parts, readText(x.toks)])); })()`);
  expect(r).toEqual([['S', 'Hallelujah, sing to-'], ['A', 'Come and behold the light'], ['B', 'Oh sing a song']]);
});
test('a scan, and a PDF without words, say so', async ({ page }) => {
  await open(page, pdf({ picture: true })); await openView(page);
  await expect(page.locator('#readBar')).toContainText('This page is a picture (a scan or photo)');
  await open(page, pdf({ words: false })); await openView(page);
  await expect(page.locator('#readBar')).toContainText('The PDF holds no lyrics as text on this page.');
});
