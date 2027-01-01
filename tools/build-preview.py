#!/usr/bin/env python3
"""Builds one self-contained HTML file of the app (for the Claude artifact preview).
Inlines the CSS and scripts, embeds example.zip as base64, loads pdf.js from cdnjs, and drops the
service worker, manifest and icons. Online playlists and publishing need the hosted site."""
import base64, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent / '_site'   # run `npm run build` first
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / 'preview.html'
html = (root / 'index.html').read_text()
def css(m): return '<style>\n' + (root / m.group(1)).read_text() + '\n</style>'
def js(m):
    src = (root / m.group(1)).read_text()
    if m.group(1) == 'app.js':
        assert 'PDFJS="vendor/pdfjs/"' in src and 'fetch("example.zip")' in src, 'app.js changed: update tools/build-preview.py'
        src = src.replace('PDFJS="vendor/pdfjs/"', "PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/5.5.207/'")
        src = src.replace('fetch("example.zip")', "fetch(document.getElementById('demoZip') ? 'data:application/zip;base64,' + document.getElementById('demoZip').textContent.trim() : 'example.zip')")
    if m.group(1) == 'app.js':
        assert 'fetch("licenses.json")' in src, 'app.js changed: update tools/build-preview.py'
        src = src.replace('fetch("licenses.json")', "fetch('data:application/json;base64," + base64.b64encode((root / 'licenses.json').read_bytes()).decode() + "')")
    if m.group(1) == 'i18n.js':   # every language, as there are no files to load here
        src = ''.join(f.read_text() for f in sorted((root / 'lang').glob('*.js'))) + src
    return '<script>\n' + src.replace('</script', '<\\/script') + '\n</script>'
html = re.sub(r'<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?', '', html)
html = re.sub(r'<link rel="stylesheet" href="([\w.-]+\.css)">', css, html)
html = re.sub(r'<script src="([\w./-]+\.js)"></script>', js, html)
html = re.sub(r"<script>\s*if \('serviceWorker'.*?</script>", '', html, flags=re.S)
demo = base64.b64encode((root / 'example.zip').read_bytes()).decode()
html = html.replace('</body>', f'<script type="application/octet-stream" id="demoZip">{demo}</script>\n</body>')
out.write_text(html)
print(out, len(html))
