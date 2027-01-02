#!/usr/bin/env node
// Builds the site into _site/: `npm run build`. Nothing of it is committed; GitHub builds and publishes it on every push to
// main (.github/workflows/pages.yml).
//   _site/       the app: src/ui/ and src/app/*.ts joined into app.js, the translations (i18n.js) as one file per
//                language, plus the files of this folder as they are
//   _site/next/  the preview version: the same source with storage names of its own and no uploads, to try changes in
// The preview version lives on the same site as the app, and browsers keep one storage per site. Every storage name is
// therefore renamed there, to one of the same length (the code cuts names by length) that the app never cleans up.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transformSync } from 'esbuild';
import { compile, compileModule } from 'svelte/compiler';
import { licenses } from './licenses.mjs';
import { LANGS, LOCALES, S, SECTIONS, DIRECTIVES } from '../i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const site = '_site', next = join(site, 'next');
const read = f => readFileSync(f, 'utf8');
const fail = m => { console.error(m); process.exit(1); };

// Files the browser gets as they are. A new app file goes in here, and in SHELL when the app needs it offline.
const PLAIN = ['index.html', 'admin.html', 'scan-steps.html', 'app.css', 'themes.css', 'settings.js', 'theme.js', 'format.js', 'cloud.js', 'scan.js', 'config.js', 'admin.js', 'sw.js', 'manifest.webmanifest', 'example.zip', 'icons', 'vendor', 'docs', '.nojekyll'];
// Files of the offline copy: the service worker checks each one against its hash in version.js, so two versions never mix.
const VENDOR = ['licenses.json', 'vendor/fflate.js', 'vendor/pdflib/pdf-lib.min.mjs', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdfjs/jbig2.wasm', 'vendor/pdfjs/openjpeg.wasm'];
// The app loads only the language it shows. The offline copy has them all, so switching works without a connection too.
const TEXTS = Object.keys(LANGS).filter(l => l !== 'en').map(l => `lang/${l}.js`);
const LAST = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
const SHELL = ['index.html', 'admin.html', 'app.css', 'themes.css', 'settings.js', 'theme.js', 'i18n.js', 'format.js', 'app.js', 'cloud.js', 'scan.js', 'config.js', 'admin.js', ...TEXTS, ...VENDOR, ...LAST];
const SHELL_NEXT = ['index.html', 'app.css', 'themes.css', 'settings.js', 'theme.js', 'i18n.js', 'format.js', 'app.js', 'cloud.js', 'scan.js', 'preview.js', 'config.js', ...TEXTS, ...VENDOR, ...LAST];

// 1. The program: check all types, take them away, and join the files in name order. They share one scope.
// The menus and sheets (src/ui/, Svelte components) become one object, UI, at the start of that scope: they can use
// everything in it by name, like the files of src/app/ use each other.
// Not problems here: a sheet is made anew with fixed props every time it opens, and app.css shows the chosen button of a row by
// its aria-selected.
const QUIET = ['state_referenced_locally', 'a11y_role_supports_aria_props', 'a11y_role_supports_aria_props_implicit'];
try { execFileSync('npx', ['svelte-check', '--tsconfig', 'src/tsconfig.json', '--fail-on-warnings', '--output', 'human', '--compiler-warnings', QUIET.map(c => c + ':ignore').join()], { stdio: 'inherit' }); } catch { fail('Errors in the source, see above.'); }
const names = readdirSync('src/app').sort(), odd = names.filter(f => !f.endsWith('.ts'));
if (odd.length) fail(`src/app/ only takes TypeScript files: ${odd.join(', ')}`);
const strip = (code, target = 'es2023') => transformSync(code, { loader: 'ts', target, tsconfigRaw: '{}' }).code;
const svelte = { name: 'svelte', setup(b) {
  const done = (r, file) => { for (const w of r.warnings) console.warn(`${file}: ${w.message}`); return { contents: r.js.code, loader: 'js' }; };
  b.onLoad({ filter: /\.svelte$/ }, a => done(compile(read(a.path), { filename: a.path, generate: 'client', runes: true, discloseVersion: false, warningFilter: w => !QUIET.includes(w.code) }), a.path));
  b.onLoad({ filter: /\.svelte\.ts$/ }, a => done(compileModule(strip(read(a.path), 'esnext'), { filename: a.path, generate: 'client' }), a.path));
} };
const bundle = await build({ entryPoints: ['src/ui/index.ts'], bundle: true, write: false, format: 'iife', globalName: 'UI', target: 'es2023', charset: 'utf8', conditions: ['svelte', 'browser', 'production'], plugins: [svelte], legalComments: 'none', minifyWhitespace: true, metafile: true, logLevel: 'error' }), ui = bundle.outputFiles[0].text;
// Shown by Open source licenses at the bottom of the library.
let legal; try { legal = JSON.stringify(licenses(Object.values(bundle.metafile.outputs)[0].inputs, read('index.html') + read('admin.html'))); } catch (e) { fail(e.message); }
const code = "'use strict';\n" + ui + names.map(f => strip(read(`src/app/${f}`))).join('');
// Made small before it is wrapped in its function: esbuild then takes the names shared by the files of src/app/ for global
// ones and keeps them. The tests call the app's functions by those names, and errors stay readable.
const small = s => '(() => {\n' + transformSync(s, { target: 'es2023', charset: 'utf8', legalComments: 'none', minify: true }).code + '})();\n';
// The styles and the scripts every singer loads: comments and spaces taken out, in the scripts also long local names.
// Styles keep their rules as written, so older browsers read the same ones.
const SMALL = ['app.css', 'themes.css', 'format.js', 'cloud.js', 'scan.js'];
const shrink = (s, f) => transformSync(s, f.endsWith('.css') ? { loader: 'css', charset: 'utf8', legalComments: 'none', minifyWhitespace: true } : { target: 'es2023', charset: 'utf8', legalComments: 'none', minify: true }).code;

// The translations: the code with the few texts every language needs, and one file per language.
const js = v => JSON.stringify(v);
const pick = l => Object.fromEntries(Object.entries(S).filter(([, e]) => e[l]).map(([k, e]) => [k, e[l]]));
const words = { 'i18n.js': "(() => {\n'use strict';\n" + Object.entries({ LANGS, LOCALES, SECTIONS, DIRECTIVES, EN: pick('en') }).map(([k, v]) => `const ${k} = ${js(v)};\n`).join('') + read('src/i18n.js') + '})();\n' };
for (const f of TEXTS) { const l = f.slice(5, -3); words[f] = `(self.PP_TEXTS ||= {}).${l} = ${js(pick(l))};\n`; }

// 2. The version: when something the app is made of last changed, so a push that only touches tests or texts for developers
// doesn't send phones an update. With changes that aren't committed yet: now.
const madeOf = [...PLAIN.filter(f => f !== 'docs'), 'i18n.js', 'src', 'tools/build.mjs', 'tools/licenses.mjs', 'package-lock.json'];
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
if (process.env.CI && git('rev-parse', '--is-shallow-repository') === 'true') fail('The version comes from the history: check out with all commits (fetch-depth: 0).');
const built = git('status', '--porcelain', '--', ...madeOf) ? new Date() : new Date(git('log', '-1', '--format=%cI', '--', ...madeOf));
const at = built.toISOString(), version = at.slice(0, 16).replace(/-/g, '.').replace('T', '-').replace(':', '');
function stamp(dir, files) {
  const hash = f => existsSync(join(dir, f)) ? createHash('sha256').update(readFileSync(join(dir, f))).digest('hex').slice(0, 16) : fail(`missing ${join(dir, f)}`);
  writeFileSync(join(dir, 'version.js'), `// Written by tools/build.mjs. Shown at the bottom of the library; also names the offline copy.\nself.PP_VERSION = '${version}';\nself.PP_BUILT = '${at.slice(0, 19)}Z';\n`
    + `// The app's files and their hashes, checked by sw.js before a new version is used.\nself.PP_FILES = {\n${files.map(f => `  '${f}': '${hash(f)}',\n`).join('')}};\n`);
}

// 3. The app.
rmSync(site, { recursive: true, force: true }); mkdirSync(next, { recursive: true });
for (const f of PLAIN) cpSync(f, join(site, f), { recursive: true });
for (const f of SMALL) writeFileSync(join(site, f), shrink(read(f), f));
if (!/indexedDB\.open\((['"`])practicepro\1/.test(code)) fail('app.js does not open the song database');
writeFileSync(join(site, 'app.js'), small(code));
mkdirSync(join(site, 'lang')); mkdirSync(join(next, 'lang'));
for (const f in words) writeFileSync(join(site, f), words[f]);
for (const d of [site, next]) writeFileSync(join(d, 'licenses.json'), legal);
stamp(site, SHELL);

// 4. The preview version, with its own storage names.
cpSync('example.zip', join(next, 'demo-song.zip'));   // the app's service worker would keep a file named example.zip
for (const f of ['icons', 'vendor', 'config.js']) cpSync(f, join(next, f), { recursive: true });
for (const f of ['themes.css', 'app.css']) cpSync(join(site, f), join(next, f));
// Both kinds of quotes: taking the types away turns '…' into "…".
const own = s => s.replace(/(['"`](?:k:)?)pp\./g, '$1pn.').replace(/(['"`])pp-\1/g, '$1pn-$1').replace(/indexedDB\.open\((['"`])practicepro(-keys)?\1/g, 'indexedDB.open($1practicenxt$2$1')
  .replace(/(['"`])admin\.html/g, '$1#').replace(/location\.replace\((['"`])#\1\)/g, 'void 0')
  .replace(/example(\\?)\.zip/g, 'demo-song$1.zip');   // no online storage page here
function put(f, s, last = x => x) {
  s = own(s);
  for (const bad of [/(localStorage|sessionStorage)[^\n]{0,40}['"`]pp\./, /caches[^\n]{0,40}['"`]pp-/, /indexedDB\s*\.\s*open\(\s*['"`]practicepro(-keys)?['"`]/, /['"`]admin\.html/]) if (bad.test(s)) fail(`next/${f} would use the app's storage: ${bad}`);
  writeFileSync(join(next, f), last(s));
}
if (!/indexedDB\.open\((['"`])practicenxt\1/.test(own(code))) fail('next/app.js does not open the preview version\'s own database');
put('app.js', code, small);   // renamed first: made small, the names could be written in other ways
for (const f in words) put(f, words[f]);
for (const f of ['settings.js', 'theme.js', 'format.js', 'cloud.js', 'scan.js', 'sw.js']) put(f, read(f), s => SMALL.includes(f) ? shrink(s, f) : s);
put('scan-steps.html', read('scan-steps.html'));
put('preview.js', read('src/preview.js'));
const swap = (s, a, b) => s.includes(a) ? s.replace(a, b) : fail(`index.html: "${a}" not found, update tools/build.mjs`);
let html = read('index.html');
html = swap(html, '<title>PracticePro</title>', '<title>PracticePro Preview</title>\n<meta name="robots" content="noindex">');
html = swap(html, 'content="PracticePro">', 'content="PP Preview">');
html = swap(html, '<a href="admin.html" style="opacity:.7">Upload to your cloud storage</a><a class="btn keybtn" id="keyBtn" href="admin.html" hidden></a>', '<a class="btn keybtn" id="keyBtn" hidden></a>');
html = swap(html, '<script src="cloud.js"></script>', '<script src="cloud.js"></script>\n<script src="preview.js"></script>');
put('index.html', html);
const mf = JSON.parse(read('manifest.webmanifest')); mf.name = 'PracticePro Preview'; mf.short_name = 'PP Preview'; delete mf.file_handlers;
writeFileSync(join(next, 'manifest.webmanifest'), JSON.stringify(mf, null, 2) + '\n');
stamp(next, SHELL_NEXT);
console.log(`version ${version}: the app in _site/, the preview version in _site/next/`);
