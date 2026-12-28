// The experimental vector detection (src/app/23b-detect-vector.ts) and its comparison with the image detection, on a small
// score drawn here: two systems of two staves with four bars each, words under the upper staves, a copyright line.
import { test, expect, start, inApp } from './helpers.mjs';

const BARS = [[60, 180, 300, 420, 550], [60, 200, 310, 430, 550]], WORDS = ['Sing', 'a', 'new', 'song', 'to', 'day', 'my', 'friends'];
// boxes: the lines are thin filled boxes instead of strokes, as some programs draw them. outlines: the words are shapes, not text.
function pdf({ boxes = false, outlines = false, copyright = true, both = false, held = false, echo = false } = {}) {
  const out = ['0 g 0 G 0.7 w'], line = (x0, y0, x1, y1) => out.push(boxes ? `${x0 - (x0 === x1 ? 0.35 : 0)} ${y0 - (y0 === y1 ? 0.35 : 0)} ${x1 - x0 || 0.7} ${y1 - y0 || 0.7} re f` : `${x0} ${y0} m ${x1} ${y1} l S`);
  const text = (x, y, size, s) => outlines ? [...s].forEach((c, i) => out.push(`${x + i * size * 0.5} ${y} ${size * 0.4} ${size * 0.5} re ${x + i * size * 0.5 + 1} ${y + 1} ${size * 0.4 - 2} ${size * 0.5 - 2} re f*`)) : out.push(`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`);
  BARS.forEach((bars, k) => {
    const top = 700 - k * 220, low = top - (echo ? 110 : 90);
    for (const y of [top, low]) for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    line(60, low - 24, 60, top);
    for (const x of bars.slice(1)) for (const y of [top, low]) line(x, y - 24, x, y);
    // a note in the staff whose stem is as long as the staff is high
    out.push(`${bars[1] + 40} ${top - 27} 7 5 re f`); line(bars[1] + 47, top - 24, bars[1] + 47, top);
    WORDS.forEach((w, i) => text(85 + i * 57 + (held && k && !i ? 30 : 0), top - 48, 11, w));
    if (both) WORDS.slice(0, 4).forEach((w, i) => text(85 + i * 57, low - 48, 11, w));
    // Two more verses, and words of the lower staff alone: above it in the first system, below it in the second.
    if (echo) { for (const y of [60, 72]) WORDS.forEach((w, i) => text(85 + i * 57, top - y, 11, w)); WORDS.slice(0, 4).forEach((w, i) => text((k ? 85 : 339) + i * 50, k ? low - 48 : top - 84, 11, w)); }
    // held notes: a line after the last word, and one before the first, held from the system above
    if (held) { line(85 + 3 * 57 + 28, low - 49, 400, low - 49); if (k) line(84, top - 49, 100, top - 49); }
    out.push(`BT /F2 11 Tf 100 ${top + 12} Td (mf) Tj ET`);
  });
  if (copyright && !outlines) text(150, 330, 11, 'Copyright 2026 by the makers of this test');
  if (echo) text(60, 288, 11, 'Words: a maker of tests, 1719; Tune: another one, 1848');
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Times-BoldItalic >>'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, data) {
  await start(page);
  await page.evaluate(async s => {
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'vec', blob, type: blob.type, size: blob.size, name: 'v.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'vec-song', title: 'Vector', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'vec', type: blob.type, name: 'v.pdf', points: [] } });
    await PP.openPiece('vec-song');
  }, data);
  await expect(page.locator('#score .page canvas')).toBeVisible();
  await inApp(page, `setMode('points', true)`);
}
const px = x => x / 612 * 1600;
const found = page => inApp(page, `comparePage(0).then(r => ({ picture: r.picture, from: r.final.map(f => f.from), ...Object.fromEntries(['vector', 'image', 'final'].map(k => [k, r[k].map(s => s.sys || s).map(sy => ({ staves: sy.length, bars: sy[0].edges, words: sy.map(s => (s.lyr || []).map(l => (l.text || l.w).length)), text: sy.flatMap(s => (s.lyr || []).map(l => (l.text || []).join(' '))) }))])) }))`);

for (const boxes of [false, true]) test(`staves, bars and words come from the PDF's own data (${boxes ? 'filled boxes' : 'strokes'})`, async ({ page }) => {
  await open(page, pdf({ boxes }));
  const r = await found(page);
  expect(r.picture).toBe(false); expect(r.vector.map(s => s.staves)).toEqual([2, 2]);
  r.vector.forEach((s, k) => { expect(s.bars.length).toBe(5); s.bars.forEach((x, i) => expect(Math.abs(x - px(BARS[k][i]))).toBeLessThan(2.5)); expect(s.text).toEqual([WORDS.join(' ')]); });
  expect(r.image.map(s => s.staves)).toEqual([2, 2]);
  expect(r.final).toEqual(r.vector); expect(r.from).toEqual(Array(2).fill({ staves: 'vector', bars: 'vector', words: 'vector' }));
});
test('Detect takes the staves, bars and words from the PDF\'s own data', async ({ page }) => {
  await open(page, pdf()); await inApp(page, 'detectStaves([0])');
  const sys = () => inApp(page, 'piece.score.systems[0].map(sy => ({ staves: sy.staves.map(s => s.p), bars: sy.bars, words: lyAll(sy).map(o => o.l.w.length) }))');
  const r = await sys(); expect(r.map(s => [s.staves, s.words])).toEqual(Array(2).fill([['SA', 'TB'], [WORDS.length]]));
  r.forEach((s, k) => s.bars.forEach((x, i) => expect(Math.abs(x - BARS[k][i] / 612)).toBeLessThan(0.0016)));
  // Again, only the bars, and one system: the same
  await inApp(page, 'detectStaves([0], true)'); await inApp(page, 'detectBars([0])'); await inApp(page, 'redetectSystem(0, 1)');
  expect(await sys()).toEqual(r);
});
test('an echo of the lower staff is its own, the verses stay everyone\'s, and the line about the authors is not sung', { tag: '@key' }, async ({ page }) => {
  await open(page, pdf({ echo: true, copyright: false })); await inApp(page, 'detectStaves([0])');
  const r = await inApp(page, `piece.score.systems[0].map(sy => lyAll(sy).map(o => [o.k, secPN({ ps: lyBase(sy, o.k, o.l) }), o.l.w.length]))`), all = Array(3).fill(['', 'All', WORDS.length]);
  expect(r).toEqual([[...all, [1, 'T+B', 4]], [...all, [1, 'T+B', 4]]]);
  expect(await inApp(page, 'oddSystems().flatMap(o => o.why).filter(w => !/Clef/.test(w))')).toEqual([]);   // drawn without clefs
  // Practice: tenor and bass follow their own words where they have some, else the verses; soprano and alto only the verses.
  const lit = (part, k, x) => inApp(page, `(() => { const sy = piece.score.systems[0][${k}], b = lyricBands({ page: 0, pt: [${x}, staffLines(sy.staves[0])[0]], t: 0 }, piece.score, 0, null, { mix: false, part: '${part}' }); return b.map(b => lyAll(sy).findIndex(o => Math.abs(lyMid(o.l) - (b.top + b.bottom) / 2) < .002)); })()`);
  for (const p of ['T', 'B']) { expect(await lit(p, 0, .2)).toEqual([0]); expect(await lit(p, 0, .65)).toEqual([3]); expect(await lit(p, 1, .2)).toEqual([3]); expect(await lit(p, 1, .7)).toEqual([0]); }
  expect(await lit('S', 0, .65)).toEqual([0]); expect(await lit('A', 1, .2)).toEqual([0]);
});
for (const outlines of [false, true]) test(`the last staff holds its words, and boxes reach along the lines of held notes (${outlines ? 'from the picture' : 'from the PDF'})`, async ({ page }) => {
  await open(page, pdf({ both: true, held: true, outlines, copyright: false })); await inApp(page, 'detectStaves([0])');
  const r = await inApp(page, `piece.score.systems[0].map(sy => ({ shared: (sy.ly || []).length, staves: sy.staves.map(s => ({ end: s.y + s.h, ly: (s.ly || []).map(l => ({ end: l.y + l.h, box: lyWordSpan(l, cropOf(piece.score, 0)), bar: sy.bars.includes(lySpan(l, cropOf(piece.score, 0))[1]) })) })) }))`);
  expect(r.flatMap(sy => sy.staves.flatMap(s => s.ly.map(l => l.bar)))).toEqual([true, true, true, true]);   // the box itself: to the barline
  for (const sy of r) {
    expect(sy.shared).toBe(0); expect(sy.staves.map(s => s.ly.length)).toEqual([1, 1]);
    const bass = sy.staves[1]; expect(bass.end).toBeGreaterThanOrEqual(bass.ly[0].end); expect(Math.abs(bass.ly[0].box[1] - 400 / 612)).toBeLessThan(0.015);
  }
  expect(Math.abs(r[1].staves[0].ly[0].box[0] - 84 / 612)).toBeLessThan(0.015); expect(r[0].staves[0].ly[0].box[1]).toBeGreaterThan(0.8);
});
test('words drawn as shapes come from the picture of the page', async ({ page }) => {
  await open(page, pdf({ outlines: true }));
  const r = await found(page);
  expect(r.vector.map(s => s.text)).toEqual([[], []]); expect(r.image[0].words[0].length).toBe(1);
  expect(r.from[0]).toEqual({ staves: 'vector', bars: 'vector', words: 'image' }); expect(r.final[0].words).toEqual(r.image[0].words);
});
test('a scanned page has no vector systems and the final result is the image one', async ({ page }) => {
  await start(page);
  const r = await inApp(page, `PP.openPiece('example-jingle-bells').then(async () => { if (isLyrics()) switchView(); for (let i = 0; i < 100 && !pdfDoc; i++) await new Promise(f => setTimeout(f, 100)); const r = await comparePage(0); return { picture: r.picture, v: r.vector.length, i: r.image.length, f: r.final.map(f => f.from.staves) }; })`);
  expect(r.picture).toBe(true); expect(r.v).toBe(0); expect(r.i).toBeGreaterThan(0); expect(r.f).toEqual(Array(r.i).fill('image'));
});
test('Compare detection shows each method and the final result, and changes nothing', async ({ page }) => {
  await open(page, pdf());
  const before = await inApp(page, 'JSON.stringify(piece.score)');
  await page.locator('#ptMoreBtn').click(); await page.getByText('Compare detection (experimental)').click();
  const bar = page.locator('#cmpBar'), lay = page.locator('.cmplay');
  await expect(bar.locator('.cmpinfo')).toContainText('2 systems · 4 staves · 8 bars · 2 lyrics lines · 16 words');
  await expect(lay.locator('.word.vector')).toHaveCount(16); await expect(lay.locator('.image')).toHaveCount(0);
  await bar.getByRole('tab', { name: 'Image' }).click(); await expect(lay.locator('.five.image')).toHaveCount(4); await expect(lay.locator('.vector')).toHaveCount(0);
  await bar.getByRole('tab', { name: 'Vector' }).click(); await expect(lay.locator('.five.vector')).toHaveCount(4);
  await lay.click({ position: { x: 60, y: 60 } });
  expect(await inApp(page, 'JSON.stringify(piece.score)')).toBe(before);
  await bar.getByRole('button', { name: 'Close' }).click(); await expect(lay).toHaveCount(0); await expect(page.locator('#tabRow')).toBeVisible();
  // leaving Edit ends it too
  await page.locator('#ptMoreBtn').click(); await page.getByText('Compare detection (experimental)').click(); await expect(lay).toHaveCount(1);
  await page.locator('#editBtn').click(); await expect(bar).toHaveCount(0); await expect(lay).toHaveCount(0);
});
