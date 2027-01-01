// The list behind "Open source licenses" at the bottom of the library (src/ui/Licenses.svelte). tools/build.mjs writes it as
// licenses.json. npm packages that end up in app.js are added by the build itself; everything in vendor/ and the fonts are
// listed here. The build stops when something the app ships has no license here.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// files: what it is in vendor/. fonts: the name in the Google Fonts link. use: shown in the app, so translate it in i18n.js.
// notes: copyright lines and changes that the license texts don't hold. texts: the license files, in vendor/ as well.
const LIST = [
  { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache 2.0', use: 'Shows the score',
    files: ['pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs'], texts: ['pdfjs/LICENSE'],
    notes: 'Copyright 2024 Mozilla Foundation\n\nChanged for PracticePro: rewritten for older browsers, and large scans are measured in another way on older iPhones (tools/vendor-pdfjs.mjs).' },
  { name: 'core-js', url: 'https://github.com/zloirock/core-js', license: 'MIT', use: 'Part of PDF.js, for older browsers', texts: ['pdfjs/LICENSE_COREJS'] },
  { name: 'OpenJPEG', url: 'https://github.com/uclouvain/openjpeg', license: 'BSD 2-Clause', use: 'Part of PDF.js, for scanned scores',
    files: ['pdfjs/openjpeg.wasm', 'pdfjs/openjpeg_nowasm_fallback.js'], texts: ['pdfjs/LICENSE_OPENJPEG', 'pdfjs/LICENSE_PDFJS_OPENJPEG'] },
  { name: 'PDFium (JBIG2)', url: 'https://pdfium.googlesource.com/pdfium/', license: 'BSD 3-Clause, Apache 2.0', use: 'Part of PDF.js, for scanned scores',
    files: ['pdfjs/jbig2.wasm'], texts: ['pdfjs/LICENSE_JBIG2', 'pdfjs/LICENSE_PDFJS_JBIG2'] },
  { name: 'qcms', url: 'https://github.com/mozilla/pdf.js.qcms', license: 'MIT, BSD 2-Clause', use: 'Part of PDF.js, for colors', texts: ['pdfjs/LICENSE_QCMS', 'pdfjs/LICENSE_PDFJS_QCMS'] },
  { name: 'pdf-lib (Cantoo)', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT, Apache 2.0', use: 'Saves the score as a PDF',
    files: ['pdflib/pdf-lib.min.mjs'], texts: ['pdflib/LICENSE', 'pdfjs/LICENSE'],
    notes: 'With parts of other projects:\nPDF.js, Copyright 2012 Mozilla Foundation (Apache 2.0)\nPDFKit, Copyright (c) 2014 Devon Govett (MIT)\nbase64-arraybuffer, Copyright (c) 2012 Niklas von Hertzen (MIT)\n\nChanged for PracticePro: fonts, PNG, SVG and color names are left out (tools/vendor-pdflib.mjs).' },
  { name: 'tslib', url: 'https://github.com/microsoft/tslib', license: '0BSD', use: 'Part of pdf-lib', texts: ['pdflib/LICENSE_TSLIB'] },
  { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT', use: 'Opens and saves song files', files: ['fflate.js'], texts: ['fflate.LICENSE'] },
  { name: 'Atkinson Hyperlegible', url: 'https://github.com/googlefonts/atkinson-hyperlegible', license: 'OFL 1.1', use: 'Font', fonts: ['Atkinson Hyperlegible'], texts: ['fonts/LICENSE_ATKINSON'] },
  { name: 'Literata', url: 'https://github.com/googlefonts/literata', license: 'OFL 1.1', use: 'Font', fonts: ['Literata'], texts: ['fonts/LICENSE_LITERATA'] },
];
// What the npm packages in app.js are for. One that isn't here is listed all the same, as part of the app.
const USES = { svelte: 'Menus and settings' };

// inputs: the files esbuild put into app.js, with their size in it. pages: the HTML that loads fonts.
export function licenses(inputs, pages) {
  const bad = [], texts = [], add = f => { const s = readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, ''); const i = texts.indexOf(s); return i < 0 ? texts.push(s) - 1 : i; };
  const isText = f => /LICENSE/.test(f), all = readdirSync('vendor', { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name).replace(/\\/g, '/').slice(7));
  const files = LIST.flatMap(l => l.files || []), used = LIST.flatMap(l => l.texts), fonts = LIST.flatMap(l => l.fonts || []);
  for (const f of all) if (!(isText(f) ? used : files).includes(f)) bad.push(`vendor/${f}`);
  for (const f of [...files, ...used]) if (!all.includes(f)) bad.push(`vendor/${f} (listed, but not there)`);
  for (const [, f] of pages.matchAll(/family=([^:&"]+)/g)) if (!fonts.includes(f.replace(/\+/g, ' '))) bad.push(`font ${f}`);
  const list = LIST.map(({ name, url, license, use, notes, texts }) => ({ name, url, license, use, notes, texts: texts.map(t => add('vendor/' + t)) }));
  const dirs = new Set(Object.entries(inputs).filter(([f, v]) => v.bytesInOutput && f.includes('node_modules/')).map(([f]) => f.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)[0]));
  for (const dir of dirs) {
    const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), own = readdirSync(dir).filter(f => /^(licen[sc]e|notice|copying)/i.test(f));
    if (!own.length || !p.license) { bad.push(`npm package ${p.name}`); continue; }
    const repo = (p.repository?.url || p.repository || p.homepage || '').replace(/^git\+/, '').replace(/^git:/, 'https:').replace(/\.git$/, '');
    list.push({ name: p.name === 'svelte' ? 'Svelte' : p.name, url: /^https:/.test(repo) ? repo : `https://www.npmjs.com/package/${p.name}`, license: p.license, use: USES[p.name] || 'Part of the app', texts: own.map(f => add(join(dir, f))) });
  }
  if (bad.length) throw new Error(`No license in tools/licenses.mjs for: ${bad.join(', ')}`);
  return { list: list.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })), texts };
}
