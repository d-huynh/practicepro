// The score saved as a PDF (src/app/21b-save-pdf.ts). Every page here has one black square at the same place: drawn, drawn on
// a page lying on its side, as a note on the page, and as a grey scan. It has to be where the crop puts it.
import { createCipheriv } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { test, expect, start, inApp } from './helpers.mjs';

const AT = [0.3, 0.25], HALF = 20, [X, Y] = [AT[0] * 612, AT[1] * 792];
function scan() {   // 300 dpi, with the grain of a scan; its paper is grey
  const w = 2550, h = 3300, b = createCipheriv('aes-128-ctr', Buffer.alloc(16), Buffer.alloc(16)).update(Buffer.alloc(w * h));   // the same noise every time
  for (let i = 0; i < b.length; i++) b[i] = 224 + b[i] % 12;
  for (let y = Math.round((Y - HALF) / 792 * h); y < (Y + HALF) / 792 * h; y++) for (let x = Math.round((X - HALF) / 612 * w); x < (X + HALF) / 612 * w; x++) b[y * w + x] = 10;
  return { w, h, z: deflateSync(b, { level: 1 }) };
}
function pdf() {
  const img = scan(), sq = (x, y) => `0 g ${x - HALF} ${y - HALF} ${2 * HALF} ${2 * HALF} re f`, stream = (d, s) => Buffer.concat([Buffer.from(`<< ${d} /Length ${s.length} >>\nstream\n`), Buffer.from(s), Buffer.from('\nendstream')]);
  const page = (c, more = '', box = '0 0 612 792') => `<< /Type /Page /Parent 2 0 R /MediaBox [${box}] /Contents ${c} 0 R /Resources << /Font << /F1 3 0 R >> /XObject << /Scan 12 0 R >> >> ${more} >>`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 5 0 R 6 0 R 7 0 R] /Count 4 >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>',
    page(8), page(9, '/Rotate 90', '0 0 792 612'), page(10, '/Annots [13 0 R 15 0 R]'), page(11),
    stream('', `${sq(X, 792 - Y)} BT /F1 20 Tf 300 400 Td (Sing along) Tj ET`), stream('', sq(Y, X)), stream('', 'q'), stream('', 'q 612 0 0 792 0 0 cm /Scan Do Q'),
    stream(`/Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, img.z),
    `<< /Type /Annot /Subtype /Stamp /F 4 /Rect [${X - HALF} ${792 - Y - HALF} ${X + HALF} ${792 - Y + HALF}] /AP << /N 14 0 R >> >>`, stream('/Type /XObject /Subtype /Form /BBox [0 0 10 10]', '0 g 0 0 10 10 re f'),
    '<< /Type /Annot /Subtype /Link /Rect [0 0 50 50] /Dest [7 0 R /Fit] >>'].map(o => Buffer.from(o));
  const out = [Buffer.from('%PDF-1.4\n')]; let n = out[0].length; const at = objs.map((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]), p = n; out.push(b); n += b.length; return p; });
  out.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${n}\n%%EOF`));
  return Buffer.concat(out);
}
async function open(page, cut) {
  await start(page);
  await page.evaluate(async ([b, cut]) => {
    const blob = new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'sp', blob, type: blob.type, size: blob.size, name: 's.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'sp-song', title: 'Square', tracks: [], anchors: [], score: { kind: 'pdf', id: 'sp', name: 's.pdf', type: blob.type, pages: 4, ...(cut && { cut }) }, layoutChosen: true, created: 1, updated: 1, used: 1 });
    await PP.openPiece('sp-song');
  }, [pdf().toString('base64'), cut]);
  await expect(page.locator('#pieceView')).toBeVisible();
}
// Saves the PDF and reads it again: its size, and of each page the size, the middle of the square, the color of a corner and the words.
const saved = (page, dpi) => inApp(page, `(async () => {
  const r = await savedPdf(piece.score, ${dpi}, 'Square', () => true), doc = await openPdf(r.blob), pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), vp = p.getViewport({ scale: 1 }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
    await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let k = 0, x = 0, y = 0;
    for (let i = 0; i < cv.height / 2; i++) for (let j = 0; j < cv.width; j++) if (d[(i * cv.width + j) * 4] < 100) { k++; x += j + 0.5; y += i + 0.5; }
    pages.push({ w: vp.width, h: vp.height, x: x / k, y: y / k, k, corner: d[(3 * cv.width + 3) * 4], text: (await p.getTextContent()).items.map(t => t.str).join(''), notes: (await p.getAnnotations()).length });
  }
  const size = (await idb.get('media', 'sp')).blob.size; doc.destroy();
  return { pages, scans: r.scans, redrawn: r.redrawn, size: r.blob.size, before: size };
})()`);

test('pages are cropped, straightened and keep what they are made of', { tag: '@key' }, async ({ page }) => {
  const c = { l: 0.1, r: 0.9, t: 0.05, b: 0.85, a: 792 / 612, rot: 5 }; await open(page, { 0: c, 1: c, 2: c, 3: c });
  const k = 5 * Math.PI / 180, dx = X - 306, dy = Y - 396, x = 306 + dx * Math.cos(k) - dy * Math.sin(k) - 61.2, y = 396 + dx * Math.sin(k) + dy * Math.cos(k) - 39.6;
  for (const dpi of [150, 0]) {
    const r = await saved(page, dpi); expect(r.pages.length).toBe(4);
    for (const p of r.pages) {
      expect(p.w).toBeCloseTo(612 * 0.8, 0); expect(p.h).toBeCloseTo(792 * 0.8, 0); expect(p.notes).toBe(0);
      expect(Math.abs(p.x - x)).toBeLessThan(1); expect(Math.abs(p.y - y)).toBeLessThan(1); expect(Math.abs(p.k - 1600)).toBeLessThan(160);
    }
    expect(r.pages[0].text).toBe('Sing along'); expect(r.scans).toBe(1); expect(r.redrawn).toBe(dpi ? 1 : 0);
    if (dpi) expect(r.size).toBeLessThan(r.before / 4); else expect(r.size).toBeLessThan(r.before * 1.01);
  }
});

test('aligned pages are equally wide, blank space has the color of the paper', async ({ page }) => {
  const a = 792 / 612; await open(page, { 0: { l: 0, r: 1, t: 0, b: 1, a, s: [0.1, 0.9], v: 0.1 }, 3: { l: 0.2, r: 0.8, t: 0.1, b: 0.9, a, s: [0.25, 0.75], v: 0.2 } });
  const { pages: p } = await saved(page, 150);
  expect(p[3].w).toBeCloseTo(p[0].w, 0); expect(p[3].corner).toBeGreaterThan(215); expect(p[3].corner).toBeLessThan(240); expect(p[0].corner).toBe(255);
});

test('the sheet shows the new size, and a locked PDF works too', async ({ page }) => {
  test.slow();   // making it takes 4 to 20 seconds on GitHub's iPhone machine
  await open(page); await inApp(page, 'savePdfSheet()');
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeEnabled({ timeout: 45000 });
  await expect(page.getByRole('status').filter({ hasText: '4 pages' })).toContainText('before:');
  await page.getByRole('radio', { name: '150' }).click(); await expect(page.getByRole('button', { name: 'Save PDF' })).toBeEnabled({ timeout: 45000 });
  // Locked against changes: it opens without a password.
  expect(await inApp(page, `(async () => {
    const L = await loadPdfLib(), m = await idb.get('media', 'sp'), d = await L.PDFDocument.load(new Uint8Array(await m.blob.arrayBuffer()));
    await d.encrypt({ ownerPassword: 'x', userPassword: '', permissions: {} }); m.blob = new Blob([await d.save()], { type: m.type }); await idb.put('media', m);
    const r = await savedPdf(piece.score, 0, 'x', () => true), doc = await openPdf(r.blob), text = (await (await doc.getPage(1)).getTextContent()).items.map(t => t.str).join(''); doc.destroy(); return text;
  })()`)).toBe('Sing along');
});
