// Serves a copy of the site under the same path as on GitHub Pages, changed in two ways for the tests:
// - the service worker also registers on http://localhost (the app asks for https);
// - window.__pp(code) runs code inside the app's own scope, so tests can call its inner functions.
import { createServer } from 'node:http';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, '.test-site'), app = join(site, 'practicepro');
rmSync(site, { recursive: true, force: true });
const SKIP = new Set(['.git', '.test-site', 'node_modules', 'tests', 'test-results', 'src', 'tools', 'docs']);
for (const f of readdirSync(root)) if (!SKIP.has(f)) cpSync(join(root, f), join(app, f), { recursive: true });

function edit(file, from, to) {
  const s = readFileSync(file, 'utf8'), i = s.lastIndexOf(from);
  if (i < 0) throw new Error(`${file}: "${from}" not found, update tests/server.mjs`);
  writeFileSync(file, s.slice(0, i) + to + s.slice(i + from.length));
}
for (const dir of [app, join(app, 'next')]) {
  if (!existsSync(join(dir, 'index.html'))) continue;
  edit(join(dir, 'index.html'), " && location.protocol === 'https:'", '');
  edit(join(dir, 'app.js'), '})();', 'window.__pp = code => eval(code);\n})();');
  // The service worker checks every file against version.js, so the changed files need their new hashes.
  let v = readFileSync(join(dir, 'version.js'), 'utf8');
  v = v.replace(/'([^']+)': '[0-9a-f]{16}'/g, (_, f) => `'${f}': '${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex').slice(0, 16)}'`);
  writeFileSync(join(dir, 'version.js'), v);
}

// A next version of the app, for a browser that asks for it (helpers.mjs: release()): index.html and app.js carry a mark.
// 'half' is a site in the middle of a push: version.js and index.html are new, app.js is still the old one.
const MARK = { 'index.html': s => s.replace('<head>', '<head><meta name="release" content="new">'), 'app.js': s => s + "\nself.__release = 'new';\n" };
function released(file, which) {
  const dir = dirname(file), name = file.slice(dir.length + 1), body = readFileSync(file);
  if (!which || ![app, join(app, 'next')].includes(dir)) return body;
  if (name === 'version.js') return Object.entries(MARK).reduce((v, [f, mark]) => v.replace(new RegExp(`'${f}': '[0-9a-f]{16}'`), `'${f}': '${createHash('sha256').update(mark(readFileSync(join(dir, f), 'utf8'))).digest('hex').slice(0, 16)}'`),
    body.toString().replace(/(PP_VERSION = '[^']+)'/, "$1-new'"));
  return MARK[name] && !(which === 'half' && name === 'app.js') ? MARK[name](body.toString()) : body;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.zip': 'application/zip', '.webmanifest': 'application/manifest+json' };
let G = ''; const LOG = [];
createServer((req, res) => {
  if (req.url.startsWith('/__set')) { G = req.url.split('=')[1] || ''; LOG.push('--- set ' + G); return res.writeHead(200).end('ok'); }
  if (req.url.startsWith('/__log')) return res.writeHead(200).end(LOG.splice(0).join('\n'));
  if (/sw\.js|version\.js|app\.js|\/$/.test(req.url)) LOG.push(req.url + ' cookie=' + (req.headers.cookie || '-') + ' sw=' + (req.headers['service-worker'] || '-') + ' dest=' + (req.headers['sec-fetch-dest'] || '-'));
  if (G) req.headers.cookie = 'release=' + G;
  if (/\boffline=1\b/.test(req.headers.cookie || '')) { req.socket.destroy(); return; }   // helpers.mjs: offline()
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/')) p += 'index.html';
  const file = join(site, p);
  if (!file.startsWith(site) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(released(file, /\brelease=(new|half)\b/.exec(req.headers.cookie || '')?.[1]));
}).listen(+process.argv[2]);
