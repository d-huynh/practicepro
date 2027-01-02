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


test('diag', async ({ page }) => {
  test.setTimeout(240000); await open(page);
  const out = await inApp(page, `(async () => {
    await loadPdfJs(); const doc = await openPdf((await idb.get('media', 'sp')).blob), L = [], PX = ${X}, PY = ${Y};
    const at = (cv, s, rot, l, t, H0 = 792) => { const g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let k = 0, x = 0, y = 0; for (let i = 0; i < cv.height; i++) for (let j = 0; j < cv.width; j++) if (g[(i * cv.width + j) * 4] < 100 && g[(i * cv.width + j) * 4 + 3] > 200) { k++; x += j + .5; y += i + .5; }
      const m = turnMatrix(rot, 306 * s, 396 * s) || [1,0,0,1,0,0], X = PX * s, Y = PY * s; return [cv.width, cv.height, 'area', (k / s / s).toFixed(0), 'off', (x / k - (m[0] * X + m[2] * Y + m[4] - l * 612 * s)).toFixed(2), (y / k - (m[1] * X + m[3] * Y + m[5] - t * 792 * s)).toFixed(2)].join(' '); };
    const pg = await doc.getPage(4); let pic = null;
    for (const [rot, e, d] of [[0, 0, 150], [5, 0, 150], [5, 1, 150], [5, 1, 149], [5, 1, 151], [5, 1, 72], [5, 1, 100], [5, 1, 200], [5, 1, 250], [5, 1, 300], [2, 1, 150], [-3, 1, 150], [5, 1, 140], [5, 1, 160]]) {
      const E = e ? { l: .1, r: .9, t: .05, b: .85 } : { l: 0, r: 1, t: 0, b: 1 }, cv = await drawPart({ page: pg, W: 612, H: 792 }, rot, E, d / 72);
      L.push(['page', rot, e, d, at(cv, cv.width / 612 / (E.r - E.l), rot, E.l, E.t)].join(' '));
      if (rot === 5 && e && d === 150) { const c = document.createElement('canvas'); c.width = 340; c.height = 440; c.getContext('2d').drawImage(cv, 0, 0, 340, 440); pic = c.toDataURL('image/png'); }
    }
    { const o = CanvasRenderingContext2D.prototype.drawImage, l = []; CanvasRenderingContext2D.prototype.drawImage = function (...a) { const t = this.getTransform(); l.push([a[0].width, a[0].height, ...a.slice(1), 'T', t.a, t.b, t.c, t.d].join()); return o.apply(this, a); };
      for (const q of [150, 149.85]) { const cv = document.createElement('canvas'); cv.width = 1020; cv.height = 1320; const m = turnMatrix(5, 306 * q / 72, 396 * q / 72); m[4] -= 127; m[5] -= 82; await renderPage(pg, cv, pg.getViewport({ scale: q / 72 }), undefined, m, '#eee').promise; L.push('canvas calls ' + q + ' ' + l.join(' | ')); l.length = 0; } CanvasRenderingContext2D.prototype.drawImage = o; }
    // The same by hand: a canvas drawn turned.
    const im = document.createElement('canvas'); im.width = 2550; im.height = 3300; const c0 = im.getContext('2d'); c0.fillStyle = '#eee'; c0.fillRect(0, 0, 2550, 3300); c0.fillStyle = '#000'; c0.fillRect((PX - 20) / 612 * 2550, (PY - 20) / 792 * 3300, 40 / 612 * 2550, 40 / 792 * 3300);
    const bm = await createImageBitmap(im);
    const half = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); return c; };
    for (const [name, src] of [['halfH', half(2550, 1650)], ['halfW', half(1275, 3300)], ['both', half(1275, 1650)]]) for (const d of [150, 149, 72, 200]) for (const rot of [0, 5]) { const s = d / 72, cv = document.createElement('canvas'); cv.width = 612 * s; cv.height = 792 * s; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 9999, 9999); g.transform(...(turnMatrix(rot, 306 * s, 396 * s) || [1,0,0,1,0,0])); g.drawImage(src, 0, 0, 612 * s, 792 * s); L.push([name, d, rot, at(cv, s, rot, 0, 0)].join(' ')); }
    return [L, pic]; })()`);
  for (const l of out[0]) console.log('U ' + l); console.log('PIC ' + out[1]);
});
