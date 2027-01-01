#!/usr/bin/env node
// Writes vendor/pdflib/ from the published @cantoo/pdf-lib: `node tools/vendor-pdflib.mjs`. Run it only to change the version.
// The app loads it only to save a PDF (src/app/21b-save-pdf.ts). Cantoo's version of pdf-lib is the one still looked after, and
// it reads PDFs that are locked against changes.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const VERSION = '2.11.1', OLDEST = ['chrome98', 'safari15.4', 'firefox102'];   // as in vendor-pdfjs.mjs
const out = join(dirname(fileURLToPath(import.meta.url)), '../vendor/pdflib'), tmp = mkdtempSync(join(tmpdir(), 'pdflib-'));
execFileSync('npm', ['install', '--prefix', tmp, '--no-save', '--ignore-scripts', '--silent', `@cantoo/pdf-lib@${VERSION}`], { cwd: tmp });
// Left out, half of its size: writing text in the standard fonts, PNG, SVG and named colors. The app uses none of them.
const UNUSED = /standard-fonts[\\/](?!all-enc).*\.json$|[\\/]upng[\\/]|[\\/]html-entities[\\/]|[\\/]node-html-better-parser[\\/]|[\\/]culori[\\/]/i;
mkdirSync(out, { recursive: true });
const made = await build({
  metafile: true,
  stdin: { contents: "export { PDFDocument, PDFPage, PDFObjectCopier, PDFName, PDFRawStream, PDFRef, PDFDict, PDFArray, PDFNumber, decodePDFRawStream } from '@cantoo/pdf-lib';", resolveDir: tmp },
  outfile: join(out, 'pdf-lib.min.mjs'), bundle: true, minify: true, format: 'esm', target: OLDEST, charset: 'utf8', legalComments: 'inline', logLevel: 'error',
  plugins: [{ name: 'unused', setup(b) {
    b.onResolve({ filter: /./ }, async a => {
      if (a.pluginData === 'own') return; const r = await b.resolve(a.path, { kind: a.kind, resolveDir: a.resolveDir, importer: a.importer, pluginData: 'own' });
      return UNUSED.test(r.path) ? { path: r.path, namespace: 'unused' } : r;
    });
    b.onLoad({ filter: /./, namespace: 'unused' }, () => ({ contents: 'module.exports = { converter: () => () => {} };', loader: 'js' }));
  } }],
});
copyFileSync(join(tmp, 'node_modules/@cantoo/pdf-lib/LICENSE.md'), join(out, 'LICENSE'));
copyFileSync(join(tmp, 'node_modules/tslib/LICENSE.txt'), join(out, 'LICENSE_TSLIB'));
// Each package inside needs its license in tools/licenses.mjs.
const inside = new Set(Object.entries(Object.values(made.metafile.outputs)[0].inputs).filter(([f, v]) => v.bytesInOutput && !f.startsWith('unused:') && f.includes('node_modules/')).map(([f]) => f.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)/)[1]));
for (const p of inside) if (!['@cantoo/pdf-lib', 'fflate', 'tslib'].includes(p)) throw new Error(`New inside pdf-lib: ${p}. Add its license to tools/licenses.mjs, then its name here.`);
await import(join(out, 'pdf-lib.min.mjs'));   // fails here if something needed was left out
rmSync(tmp, { recursive: true });
console.log(`pdf-lib ${VERSION} written to vendor/pdflib/`);
