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

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.zip': 'application/zip', '.webmanifest': 'application/manifest+json' };
createServer((req, res) => {
  if (/\boffline=1\b/.test(req.headers.cookie || '')) { req.socket.destroy(); return; }   // helpers.mjs: offline()
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/')) p += 'index.html';
  const file = join(site, p);
  if (!file.startsWith(site) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(file));
}).listen(+process.argv[2]);
