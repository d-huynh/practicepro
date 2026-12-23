#!/usr/bin/env node
// Builds the preview version into next/: `npm run build:next`.
// It is the current app with the TypeScript files of src/next/app/ in place of the ones with the same name in src/app/.
// Until the switch those must stay the same program: with the types taken away, each has to match its .js file, so a bug
// fixed in one place and not in the other stops the build.
// The preview version lives on the same site as the current app, and browsers keep one storage per site. Every storage name
// is therefore renamed here, to one of the same length (the code cuts names by length) that the current app never cleans up.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'next');
process.chdir(root);
const read = f => readFileSync(f, 'utf8');
const fail = m => { console.error(m); process.exit(1); };

// 1. TypeScript: check all types, then compare with the current app.
const names = readdirSync('src/app').filter(f => f.endsWith('.js')).sort(), ts = readdirSync('src/next/app').filter(f => f.endsWith('.ts'));
for (const f of ts) if (!names.includes(f.replace(/\.ts$/, '.js'))) fail(`src/next/app/${f} has no matching file in src/app/`);
const has = f => ts.includes(f.replace(/\.js$/, '.ts'));
const cfg = '.tsconfig.build.json';
writeFileSync(cfg, JSON.stringify({ extends: './src/next/tsconfig.json', files: ['src/next/globals.d.ts', ...names.map(f => has(f) ? `src/next/app/${f.replace(/\.js$/, '.ts')}` : `src/app/${f}`)] }));
try { execFileSync('npx', ['tsc', '-p', cfg], { stdio: 'inherit' }); } catch { fail('Type errors, see above.'); } finally { rmSync(cfg); }
const strip = (code, loader) => transformSync(code, { loader, target: 'es2023', tsconfigRaw: '{}' }).code;
const parts = names.map(f => {
  if (!has(f)) return read(`src/app/${f}`);
  const a = strip(read(`src/app/${f}`), 'js'), b = strip(read(`src/next/app/${f.replace(/\.js$/, '.ts')}`), 'ts');
  if (a !== b) { const x = a.split('\n'), y = b.split('\n'), i = x.findIndex((l, n) => l !== y[n]); fail(`src/next/app/${f.replace(/\.js$/, '.ts')} no longer matches src/app/${f}:\n  current: ${x[i]}\n  preview: ${y[i]}`); }
  return b;
});

// 2. Files, with their own storage names.
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
cpSync('example.zip', join(out, 'demo-song.zip'));   // the current app's service worker would keep a file named example.zip
for (const f of ['icons', 'vendor', 'themes.css', 'app.css', 'config.js']) cpSync(f, join(out, f), { recursive: true });
// Both kinds of quotes: taking the types away turns '…' into "…".
const own = s => s.replace(/(['"`](?:k:)?)pp\./g, '$1pn.').replace(/(['"`])pp-\1/g, '$1pn-$1').replace(/indexedDB\.open\((['"`])practicepro\1/g, 'indexedDB.open($1practicenxt$1')
  .replace(/(['"`])admin\.html/g, '$1#').replace(/location\.replace\((['"`])#\1\)/g, 'void 0')
  .replace(/example(\\?)\.zip/g, 'demo-song$1.zip');   // no online storage page here
function put(f, s) {
  s = own(s);
  for (const bad of [/(localStorage|sessionStorage)[^\n]{0,40}['"`]pp\./, /caches[^\n]{0,40}['"`]pp-/, /indexedDB\s*\.\s*open\(\s*['"`]practicepro['"`]/, /['"`]admin\.html/]) if (bad.test(s)) fail(`${f} would use the current app's storage: ${bad}`);
  writeFileSync(join(out, f), s);
}
const app = "(() => {\n'use strict';\n" + parts.join('') + '})();\n';
if (!/indexedDB\.open\((['"`])practicenxt\1/.test(own(app))) fail('app.js does not open the preview version\'s own database');
put('app.js', app);
for (const f of ['theme.js', 'i18n.js', 'format.js', 'cloud.js']) put(f, read(f));
put('preview.js', read('src/next/preview.js'));
put('sw.js', read('sw.js'));
const swap = (s, a, b) => s.includes(a) ? s.replace(a, b) : fail(`index.html: "${a}" not found, update tools/build-next.mjs`);
let html = read('index.html');
html = swap(html, '<title>PracticePro</title>', '<title>PracticePro Preview</title>\n<meta name="robots" content="noindex">');
html = swap(html, 'content="PracticePro">', 'content="PP Preview">');
html = swap(html, '<a href="admin.html" style="opacity:.7">Upload to your cloud storage</a><a class="btn keybtn" id="keyBtn" href="admin.html" hidden></a>', '<a class="btn keybtn" id="keyBtn" hidden></a>');
html = swap(html, '<script src="cloud.js"></script>', '<script src="cloud.js"></script>\n<script src="preview.js"></script>');
put('index.html', html);
const mf = JSON.parse(read('manifest.webmanifest')); mf.name = 'PracticePro Preview'; mf.short_name = 'PP Preview'; delete mf.file_handlers;
writeFileSync(join(out, 'manifest.webmanifest'), JSON.stringify(mf, null, 2) + '\n');

// 3. Version stamp with the hash of every file, as tools/stamp-version.sh makes it for the current app.
const files = ['index.html', 'app.css', 'themes.css', 'theme.js', 'i18n.js', 'format.js', 'app.js', 'cloud.js', 'preview.js', 'config.js', 'vendor/fflate.js', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
const now = new Date().toISOString(), v = now.slice(0, 16).replace(/-/g, '.').replace('T', '-').replace(':', '');
writeFileSync(join(out, 'version.js'), `// Set by tools/build-next.mjs.\nself.PP_VERSION = '${v}';\nself.PP_BUILT = '${now.slice(0, 19)}Z';\nself.PP_FILES = {\n${files.map(f => existsSync(join(out, f)) ? `  '${f}': '${createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 16)}',\n` : fail('missing ' + f)).join('')}};\n`);
console.log(`preview version ${v}, ${ts.length} of ${names.length} files in TypeScript`);
