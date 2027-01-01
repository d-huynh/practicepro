#!/usr/bin/env node
// Writes vendor/pdfjs/ from the published PDF.js: `node tools/vendor-pdfjs.mjs`. Run it only to change the version.
// The version and the oldest browsers are chosen for singers' phones, see "PDF.js" in docs/developers.md before raising either.
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const VERSION = '5.5.207', OLDEST = ['chrome98', 'safari15.4', 'firefox102'];
const out = join(dirname(fileURLToPath(import.meta.url)), '../vendor/pdfjs'), tmp = mkdtempSync(join(tmpdir(), 'pdfjs-'));
execFileSync('npm', ['pack', '-s', `pdfjs-dist@${VERSION}`], { cwd: tmp }); execFileSync('tar', ['xzf', `pdfjs-dist-${VERSION}.tgz`], { cwd: tmp });
const pkg = f => join(tmp, 'package', f);
// The legacy build brings the functions older browsers lack; its newest syntax is rewritten here as well.
// One change of our own: iPhones before iOS 16.4 can't measure how large a picture may be (no OffscreenCanvas). PDF.js then
// halves large JPEG 2000 scans, which makes them blurry; here it takes the size iPhones can draw, 4096 x 4096.
const measure = /(static _areGoodDims\((\w+),(\w+)\)\{)(?=try\{const \w+=new OffscreenCanvas)/;
const code = f => {
  const s = readFileSync(pkg(`legacy/build/${f}.min.mjs`), 'utf8'); if (f === 'pdf') return s;
  if (!measure.test(s)) throw new Error('PDF.js changed: _areGoodDims not found');
  return s.replace(measure, '$1if(typeof OffscreenCanvas==="undefined")return $2*$3<=16777216;');
};
for (const f of ['pdf', 'pdf.worker']) writeFileSync(join(out, f + '.min.mjs'),
  transformSync(code(f), { format: 'esm', minify: true, target: OLDEST, legalComments: 'inline', charset: 'utf8' }).code);
// Scans: black and white ones (JBIG2, fax) and JPEG 2000 are decoded by files of their own. Without WebAssembly the first
// kind is decoded by the worker itself, the second by openjpeg_nowasm_fallback.js.
for (const f of ['jbig2.wasm', 'LICENSE_JBIG2', 'LICENSE_PDFJS_JBIG2', 'openjpeg.wasm', 'openjpeg_nowasm_fallback.js', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_OPENJPEG', 'LICENSE_QCMS', 'LICENSE_PDFJS_QCMS']) copyFileSync(pkg('wasm/' + f), join(out, f));
copyFileSync(pkg('LICENSE'), join(out, 'LICENSE'));
// core-js is inside PDF.js's legacy build, without its license. After an update, compare pkg('wasm/') with tools/licenses.mjs.
const core = readFileSync(pkg('legacy/build/pdf.min.mjs'), 'utf8').match(/zloirock\/core-js\/blob\/v([\d.]+)\/LICENSE/)[1];
execFileSync('npm', ['pack', '-s', `core-js@${core}`], { cwd: tmp }); execFileSync('tar', ['xzf', `core-js-${core}.tgz`, 'package/LICENSE'], { cwd: tmp });
copyFileSync(pkg('LICENSE'), join(out, 'LICENSE_COREJS'));
rmSync(tmp, { recursive: true });
console.log(`PDF.js ${VERSION} written to vendor/pdfjs/`);
