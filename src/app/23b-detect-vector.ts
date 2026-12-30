/* Vector detection (Dan 2026-12-24): most scores are exported by notation programs, so their PDF holds the
   staff lines, barlines and words themselves, with exact places. This reads them from the PDF instead of from a picture of
   the page and returns the same systems as findSystems (pixels of a page 1600 wide, same fields), so systemLayout and
   everything after it work on either. A scanned page has none of this: no systems, and the image detection is needed.
   Detect uses both together (systemsOf); 23c-detect-compare shows each by itself. */
interface VBox { l: number; r: number; t: number; b: number; }
/** A straight level or upright line: along from a to b, at `at` across, `th` thick. */
interface VLine { at: number; a: number; b: number; th: number }
interface VGlyph extends VBox { ch: string; x: number; y: number; end: number; size: number; font: string; music: boolean; obj: number }
interface VWord extends VBox { s: string; y: number; size: number; font: string }
interface VPage { W: number; H: number; hs: VLine[]; vs: VLine[]; boxes: (VBox & { curve?: boolean })[]; glyphs: VGlyph[]; picture: number }
const MUSIC_FONT = /bravura|leland(?![ -]?text)|maestro|opus(?![ -]?text)|petrucci|emmentaler|feta|gonville|sonata|engraver|finale|november|petaluma|sebastian|leipzig|inkpen|helsinki|reprise|norfolk|jazzperc|broadway|music|score|kousaku|chaconne|figurato/i;
const isPua = (s: string) => { const c = s.codePointAt(0) || 0; return c >= 0xe000 && c <= 0xf8ff; };

const LEGAL = /©|\(c\)|copyright|rights reserved|\bInc\b|\b(1[5-9]|20)\d\d\b/i;

// Everything drawn on a page, in pixels of the page at 1600 wide: follows the PDF's drawing commands as pdf.js lists them.
async function readVectors(page: any, turn = 0): Promise<VPage> {
  const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1600 / vp1.width }), O = window.pdfjsLib.OPS;
  const ol = await page.getOperatorList(), out: VPage = { W: Math.round(vp.width), H: Math.round(vp.height), hs: [], vs: [], boxes: [], glyphs: [], picture: 0 };
  const mul = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const at = (m: number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const scaleOf = (m: number[]) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
  const turned = turnMatrix(turn, out.W / 2, out.H / 2);
  let g: any = { m: turned ? mul(turned, vp.transform) : vp.transform, lw: 1, fill: true, stroke: true, fa: 1, sa: 1, font: null, size: 0, cs: 0, ws: 0, hz: 1, lead: 0, rise: 0, tr: 0 };
  const stack: any[] = [];
  let obj = 0;   // counts the pieces of text placed on their own
  let tm = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lx = 0, ly = 0;
  // Ink that shows: white shapes (page backgrounds, boxes behind text) are not part of the music.
  const inked = (c: any) => { const m = /^#(..)(..)(..)$/.exec(c?.[0]); return !m || parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11 < 200; };
  let subs: { p: number[][]; curve: boolean; closed: boolean }[] = [];
  const paint = (fill: boolean, stroke: boolean, close = false) => {
    fill = fill && g.fill && g.fa > 0.1; stroke = stroke && g.stroke && g.sa > 0.1;
    if (fill || stroke) for (const s of subs) shape(s.p, s.curve, s.closed || close, fill, stroke ? Math.max(1, g.lw * scaleOf(g.m)) : 0);
    subs = [];
  };
  const shape = (p: number[][], curve: boolean, closed: boolean, fill: boolean, th: number) => {
    if (p.length < 2) return;
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    if (r < 0 || b < 0 || l > out.W || t > out.H || (r - l > out.W * 0.9 && b - t > out.H * 0.5)) return;
    if (fill) {
      // A long thin shape is a line: staff lines and barlines are often drawn as filled boxes, some with round ends.
      const w = r - l, h = b - t, box = curve || p.every((q, i) => { const o = p[(i + 1) % p.length]; return Math.abs(q[0] - o[0]) < 0.4 || Math.abs(q[1] - o[1]) < 0.4; });
      if (box && h <= 5 && w > h * 4) out.hs.push({ at: (t + b) / 2, a: l, b: r, th: h });
      else if (box && w <= 10 && h > w * 2.5) out.vs.push({ at: (l + r) / 2, a: t, b, th: w });
      else out.boxes.push({ l, r, t, b, curve });
      return;
    }
    if (curve) { out.boxes.push({ l: l - th / 2, r: r + th / 2, t: t - th / 2, b: b + th / 2, curve }); return; }
    const q = closed ? [...p, p[0]] : p;
    for (let i = 1; i < q.length; i++) {
      const [x0, y0] = q[i - 1], [x1, y1] = q[i], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
      // A thick stroke along its short side is a box drawn with one line (beams, thick barlines).
      if (dy <= 0.4 + dx * 0.001 && dx >= th) out.hs.push({ at: (y0 + y1) / 2, a: Math.min(x0, x1), b: Math.max(x0, x1), th });
      else if (dx <= 0.4 + dy * 0.001 && dy >= th) out.vs.push({ at: (x0 + x1) / 2, a: Math.min(y0, y1), b: Math.max(y0, y1), th });
      else if (dy <= 0.4 && dx <= th && th > 10) out.vs.push({ at: (x0 + x1) / 2, a: y0 - th / 2, b: y0 + th / 2, th: dx });   // one short step of a line as thick as a staff is high
      else out.boxes.push({ l: Math.min(x0, x1) - th / 2, r: Math.max(x0, x1) + th / 2, t: Math.min(y0, y1) - th / 2, b: Math.max(y0, y1) + th / 2 });
    }
  };
  // pdf.js gives a path as one row of numbers: a step (0 move, 1 line, 2 curve, 3 curve with one handle, 4 close), then its places.
  const path = (c: ArrayLike<number> | null) => {
    let i = 0; const m = g.m, cur = () => subs[subs.length - 1] || (subs.push({ p: [], curve: false, closed: false }), subs[0]);
    const add = () => { let s = cur(); if (s.closed) { s = { p: [s.p[0]], curve: false, closed: false }; subs.push(s); } s.p.push(at(m, c![i++], c![i++])); return s; };
    subs = [];
    while (c && i < c.length) {
      const step = c[i++];
      if (step === 0) subs.push({ p: [at(m, c[i++], c[i++])], curve: false, closed: false });
      else if (step === 1) add();
      else if (step === 2) { add(); add(); add().curve = true; }
      else if (step === 3) { add(); add().curve = true; }
      else if (step === 4) cur().closed = true;
      else throw new Error('unknown path step ' + step);
    }
  };
  // The ink of a glyph around its origin, per em: measured with the PDF's own font (loaded by pdf.js), else guessed.
  const cx = document.createElement('canvas').getContext('2d')!, fonts = new Map<string, any>();
  const fontOf = (name: string) => {
    let f = fonts.get(name);
    if (!f) {
      let o: any = null; try { o = page.commonObjs.get(name); } catch { /* not loaded */ }
      f = { name: String(o?.name || name).replace(/^[A-Z]{6}\+/, ''), css: o?.loadedName && !o.missingFile ? `100px "${o.loadedName}"` : null, unit: Math.abs(o?.fontMatrix?.[0] || 0.001), vertical: !!o?.vertical, ink: new Map() };
      f.music = MUSIC_FONT.test(f.name); fonts.set(name, f);
    }
    return f;
  };
  const inkOf = (f: any, gl: any) => {
    const k = gl.fontChar || gl.unicode; let v = f.ink.get(k);
    if (!v) {
      if (f.css && k) { cx.font = f.css; const q = cx.measureText(k); v = [-q.actualBoundingBoxLeft / 100, q.actualBoundingBoxRight / 100, q.actualBoundingBoxDescent / 100, q.actualBoundingBoxAscent / 100]; }
      if (!v || !(v[1] > v[0] || v[3] > -v[2]) || !v.every((n: number) => Number.isFinite(n) && Math.abs(n) < 12)) v = gl.isSpace ? [0, 0, 0, 0] : f.music || isPua(gl.unicode || '') ? [0, 0.3, 0.13, 0.13] : [0, (gl.width || 500) * f.unit, 0.02, 0.6];
      f.ink.set(k, v);
    }
    return v;
  };
  const show = (gls: any[]) => {
    const f = fontOf(g.font); if (f.vertical) return;
    const vis = g.tr % 4 !== 3 && (g.tr % 4 === 1 ? g.stroke : g.fill) && g.fa > 0.1;
    for (const gl of gls) {
      if (typeof gl === 'number') { x -= gl * g.size / 1000 * g.hz; continue; }
      if (!gl) continue;
      const adv = ((gl.width || 0) * f.unit * g.size + g.cs + (gl.isSpace ? g.ws : 0)) * g.hz, m = mul(g.m, tm), ch = gl.unicode || '';
      if (vis) {
        const [l, r, d, a] = inkOf(f, gl), sx = g.size * g.hz, base = y + g.rise;
        const c = [at(m, x + l * sx, base - d * g.size), at(m, x + r * sx, base - d * g.size), at(m, x + l * sx, base + a * g.size), at(m, x + r * sx, base + a * g.size)], o = at(m, x, base), e = at(m, x + adv, base);
        const xs = c.map(q => q[0]), ys = c.map(q => q[1]);
        // Text running up or down the page (a copyright line along the edge) is no line of words.
        if (Math.abs(e[1] - o[1]) <= Math.abs(e[0] - o[0]) * 0.2 || !adv) out.glyphs.push({ ch: gl.isSpace || !ch.trim() ? ' ' : ch, x: o[0], y: o[1], end: e[0], size: Math.abs(g.size) * scaleOf(m), font: f.name, music: f.music || isPua(ch), obj, l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) });
      }
      x += adv;
    }
  };
  const move = (dx: number, dy: number) => { x = lx += dx; y = ly += dy; };
  // How the path just read is painted. Anything else (a clip, the end of a path) draws nothing.
  const draw = (op: number) => {
    if (op === O.fill || op === O.eoFill) paint(true, false);
    else if (op === O.stroke || op === O.closeStroke) paint(false, true, op === O.closeStroke);
    else if (op === O.fillStroke || op === O.eoFillStroke) paint(true, true);
    else if (op === O.closeFillStroke || op === O.closeEOFillStroke) paint(true, true, true);
  };
  ol.fnArray.forEach((op: number, i: number) => {
    const a = ol.argsArray[i];
    switch (op) {
      case O.save: stack.push({ ...g }); break;
      case O.restore: if (stack.length) g = stack.pop(); break;
      case O.transform: g.m = mul(g.m, a); break;
      case O.paintFormXObjectBegin: stack.push({ ...g }); if (a?.[0]) g.m = mul(g.m, a[0]); break;
      case O.paintFormXObjectEnd: if (stack.length) g = stack.pop(); break;
      case O.setLineWidth: g.lw = a[0]; break;
      case O.setFillRGBColor: g.fill = inked(a); break;
      case O.setStrokeRGBColor: g.stroke = inked(a); break;
      case O.setFillColorN: case O.shadingFill: g.fill = true; break;
      case O.setStrokeColorN: g.stroke = true; break;
      case O.setGState: for (const [k, v] of a[0] || []) { if (k === 'ca') g.fa = v; else if (k === 'CA') g.sa = v; else if (k === 'LW') g.lw = v; else if (k === 'Font') { g.font = v[0]; g.size = v[1]; } } break;
      case O.constructPath: path(a[1][0]); draw(a[0]); break;
      case O.setFillTransparent: g.fill = false; break;
      case O.setStrokeTransparent: g.stroke = false; break;
      case O.beginText: obj++; tm = [1, 0, 0, 1, 0, 0]; x = y = lx = ly = 0; break;
      case O.setFont: g.font = a[0]; g.size = a[1]; break;
      case O.setCharSpacing: g.cs = a[0]; break;
      case O.setWordSpacing: g.ws = a[0]; break;
      case O.setHScale: g.hz = a[0] / 100; break;
      case O.setLeading: g.lead = a[0]; break;
      case O.setTextRise: g.rise = a[0]; break;
      case O.setTextRenderingMode: g.tr = a[0]; break;
      case O.setTextMatrix: obj++; tm = [...a[0]]; x = y = lx = ly = 0; break;
      case O.moveText: move(a[0], a[1]); break;
      case O.setLeadingMoveText: g.lead = -a[1]; move(a[0], a[1]); break;
      case O.nextLine: move(0, -g.lead); break;
      case O.showText: case O.showSpacedText: show(a[0]); break;
      case O.paintImageXObject: case O.paintInlineImageXObject: case O.paintImageMaskXObject: case O.paintImageXObjectRepeat: out.picture = Math.max(out.picture, scaleOf(g.m) ** 2 / (out.W * out.H)); break;
    }
  });
  return out;
}
// Pieces of one line, drawn bar by bar or twice, as one: lines at the same place across whose ends touch.
function joinLines(ls: VLine[], gap: number, off: number) {
  const out: VLine[] = [], s = [...ls].sort((p, q) => p.at - q.at || p.a - q.a);
  for (let i = 0; i < s.length;) {
    let j = i + 1; while (j < s.length && s[j].at - s[j - 1].at <= off && s[j].at - s[i].at <= off * 3) j++;
    let c: VLine | null = null;
    for (const v of s.slice(i, j).sort((p, q) => p.a - q.a)) {
      if (c && v.a <= c.b + gap) { c.b = Math.max(c.b, v.b); c.th = Math.max(c.th, v.th); } else { c = { ...v }; out.push(c); }
    }
    i = j;
  }
  return out;
}
// The page's words: glyphs on one baseline, split at spaces and wider gaps, left to right.
function vectorWords(glyphs: VGlyph[]) {
  const gs = glyphs.filter(g => !g.music).sort((p, q) => p.y - q.y || p.x - q.x), out: VWord[] = [];
  for (let i = 0; i < gs.length;) {
    let j = i + 1; while (j < gs.length && gs[j].y - gs[j - 1].y <= 0.6 && gs[j].y - gs[i].y <= gs[i].size * 0.12) j++;
    let w: VWord | null = null, end = 0, obj = 0;
    for (const g of gs.slice(i, j).sort((p, q) => p.x - q.x)) {
      if (g.ch === ' ') { w = null; continue; }
      // Syllables under a close row of notes nearly touch, but each is placed on its own: a smaller gap splits those.
      // Bold words drawn as the same letters twice, a hair apart, count once.
      if (w && Math.abs(g.size - w.size) < w.size * 0.1 && g.x - end <= g.size * (g.obj === obj ? 0.17 : /[,.!?;:]$/.test(w.s) ? 0 : 0.04) && g.x >= w.l - 1) {
        if (g.end <= end + g.size * 0.08) continue;
        w.s += g.ch; w.l = Math.min(w.l, g.l); w.r = Math.max(w.r, g.r); w.t = Math.min(w.t, g.t); w.b = Math.max(w.b, g.b); end = g.end; obj = g.obj;
      } else { w = { s: g.ch, y: g.y, size: g.size, font: g.font, l: g.l, r: g.r, t: g.t, b: g.b }; end = g.end; obj = g.obj; out.push(w); }
    }
    i = j;
  }
  return out;
}
function vectorStaves(p: VPage, hs: VLine[], x0: number, x1: number) {
  const L = hs.filter(l => l.b - l.a > p.W * 0.1 && (l.a + l.b) / 2 > x0 && (l.a + l.b) / 2 < x1 && l.th <= 6).sort((a, b) => a.at - b.at), used = new Set<VLine>(), staves: any[] = [];
  for (let i = 0; i < L.length; i++) {
    if (used.has(L[i])) continue;
    for (let j = i + 1; j < L.length; j++) {
      const sp = L[j].at - L[i].at; if (sp < 4 || used.has(L[j])) continue; if (sp > p.H * 0.03) break;
      const same = (l: VLine) => Math.abs(l.a - L[i].a) <= sp * 1.5 && Math.abs(l.b - L[i].b) <= sp * 1.5; if (!same(L[j])) continue;
      const five = [L[i], L[j]];
      for (let k = 2; k < 5; k++) { const l = L.find(o => !used.has(o) && same(o) && Math.abs(o.at - L[i].at - k * sp) <= sp * 0.12); if (l) five.push(l); else break; }
      if (five.length < 5) continue;
      five.forEach(l => used.add(l));
      staves.push({ t: five[0].at - five[0].th / 2, b: five[4].at + five[4].th / 2, sp: (five[4].at - five[0].at) / 4, rows: five.map(l => l.at), lx: Math.min(...five.map(l => l.a)), rx: Math.max(...five.map(l => l.b)) });
      break;
    }
  }
  // Two staves side by side (a gap before a coda) are one staff, as in the image detection.
  staves.sort((a, b) => a.t - b.t || a.lx - b.lx);
  for (let i = staves.length - 1; i > 0; i--) { const A = staves[i - 1], B = staves[i]; if (Math.abs(A.t - B.t) < A.sp * 0.3) { A.lx = Math.min(A.lx, B.lx); A.rx = Math.max(A.rx, B.rx); staves.splice(i, 1); } }
  return { staves, used };
}
// The systems of a page as findSystems gives them, read from its drawing. x0, x1: the margins, in pixels.
function vectorSystems(p: VPage, x0: number, x1: number, groups: number[][] = []) {
  const hs = joinLines(p.hs, 3, 0.4), vs = joinLines(p.vs, 2, 0.6);
  // Barlines set as signs of a music font.
  for (const g of p.glyphs) { const c = g.ch.codePointAt(0) || 0; if (c >= 0xe030 && c <= 0xe03b && g.b > g.t) vs.push({ at: (g.l + g.r) / 2, a: g.t, b: g.b, th: Math.min(4, g.r - g.l) }); }
  const { staves, used } = vectorStaves(p, hs, x0, x1), words = vectorWords(p.glyphs).filter(w => w.r > x0 && w.l < x1);
  // Short level strokes: between two syllables one is a hyphen (23d-read-lyrics); most programs draw it instead of typing it.
  const dashes = [...hs.map(l => ({ l: l.a, r: l.b, t: l.at - l.th / 2, b: l.at + l.th / 2 })), ...p.boxes].filter(b => b.r - b.l < 40 && b.b - b.t < 8 && b.r - b.l > b.b - b.t);
  if (!staves.length) return { systems: [], words, dashes };
  // Staves are one system when an upright line runs from one to the next: at their left end or a barline through both.
  const joined = (A: any, B: any) => vs.some(v => v.a <= A.b + A.sp * 0.3 && v.b >= B.t - B.sp * 0.3 && v.at >= Math.min(A.lx, B.lx) - A.sp * 3 && v.at <= Math.max(A.rx, B.rx) + A.sp);
  const systems: any[][] = [];
  staves.forEach((st, i) => { if (i && (grouped(staves[i - 1], st, groups, p.H) || joined(staves[i - 1], st))) systems[systems.length - 1].push(st); else systems.push([st]); });
  // All ink except the staff lines, for the splits between staves and for where the music starts.
  const music = p.glyphs.filter(g => g.music && g.ch !== ' ' && g.r > g.l), ink: (VBox & { curve?: boolean })[] = [
    ...p.boxes, ...music, ...hs.filter(l => !used.has(l)).map(l => ({ l: l.a, r: l.b, t: l.at - l.th / 2, b: l.at + l.th / 2 })), ...vs.map(v => ({ l: v.at - v.th / 2, r: v.at + v.th / 2, t: v.a, b: v.b }))
  ].filter(b => b.r > x0 && b.l < x1);
  for (const st of staves) {
    const near = ink.filter(b => b.b > st.t && b.t < st.b && b.r > st.lx + st.sp * 2.5).sort((a, b) => a.l - b.l);
    st.cx = st.lx + st.sp * 4;
    let end = st.lx + st.sp * 2.5;
    for (const b of near) { if (b.l > st.lx + st.sp * 18) break; if (b.l - end >= st.sp * 0.7) { st.cx = Math.max(end, b.l - st.sp * 0.8); break; } end = Math.max(end, b.r); }
    st.bars = [];
  }
  vectorLyrics(systems, words, p, hs.filter(l => !used.has(l)));
  const plain = words.filter(w => !systems.some(sy => sy.some(st => [...(st.lyr || []), ...(st.lyrUp || [])].some((l: any) => l.words.includes(w)))));
  vectorCuts(systems, [...ink, ...plain]);
  for (const sys of systems) sys[0].edges = vectorBars(sys, vs, [...p.boxes, ...music]);
  return { systems, words, dashes };
}
// Where the lines of held notes beside a row of words (l to r) end: [left, right], or null without any. After the last word
// one starts close by; before the first word it comes from the system above, so it starts where the music does, or is
// longer than a ledger line.
function heldLines(l: number, r: number, lines: VLine[], sp: number, cx: number) {
  let a = l, b = r;
  for (const v of [...lines].sort((p, q) => p.a - q.a)) if (v.a >= r - sp * 0.5 && v.a <= b + sp * 3) b = Math.max(b, v.b);
  for (const v of lines) if (v.b <= l + sp * 0.5 && (v.a <= cx + sp * 3 || v.b - v.a > sp * 2.2)) a = Math.min(a, v.a);
  return a < l || b > r ? [a, b] : null;
}
// The room a line of words takes around its baseline, tall letters and tails included: the same for every line of one size,
// whichever letters it has (PDF-27).
const lineTop = (ws: VWord[], size: number) => Math.min(...ws.map(w => w.t), ws[0].y - size * 0.72);
const lineEnd = (ws: VWord[], size: number) => Math.max(...ws.map(w => w.b), ws[0].y + size * 0.22);
const OCTAVE = /^\(?(8|15|22)(v[ab]|m[ab])\)?$/i;   // 8va, 15ma … belong to the notes, also in the lyrics' lettering
/* The lines of words. A lyric line is a row of words on one baseline below a staff, in the lettering (font and size) most
   of the words between the staves have; that keeps out dynamics, tempo marks, chord symbols, page numbers and the like,
   and finds a lone "Yes!" as surely as a full line. Belonging as in lyricCuts: to the staff above; under a system's last
   staff to that system. Between two staves a lower row clearly apart from the one above it, and nearer to the staff below,
   is that staff's (Dan 2026-12-25): the upper voice's words (st.lyrUp), as are words right above a system's first staff. */
// level: the page's level lines that are no staff lines; one at the foot of the words is a held note's.
function vectorLyrics(systems: any[][], words: VWord[], p: VPage, level: VLine[]) {
  const letters = (s: string) => /\p{L}/u.test(s) && !OCTAVE.test(s) && !/^x$/i.test(s) /* a lone x marks notes, it is not sung */, chord = /^[A-H](#|b|♯|♭)?(maj|min|m|M|dim|aug|sus|add)?[0-9]*([#b♯♭][0-9]+)?(\/[A-H][#b♯♭]?)?$/;
  const gaps: { A: any; a: number; e: number; below: boolean; sys: any[] }[] = [];
  systems.forEach((sys, si) => sys.forEach((A, i) => {
    const B = sys[i + 1] || systems[si + 1]?.[0];
    gaps.push({ A, a: A.b, e: B ? B.t : Math.min(p.H, A.b + A.sp * 24), below: !sys[i + 1], sys });
  }));
  const key = (w: VWord) => w.font + '|' + Math.round(w.size * 2) / 2, count = new Map<string, number>();
  const rows = gaps.map(g => {
    const inn = words.filter(w => w.y > g.a + g.A.sp * 0.7 && w.t < g.e && w.y - w.size * 0.4 < g.e - g.A.sp * 0.3).sort((a, b) => a.y - b.y), rs: VWord[][] = [];
    for (const w of inn) { const r = rs[rs.length - 1]; if (r && w.y - r[0].y <= g.A.sp * 0.25) r.push(w); else rs.push([w]); }
    return rs;
  });
  // Weighed by rows of several words: one row of lyrics has many short words, a direction ("with feeling") few.
  for (const rs of rows) for (const r of rs) { const m = new Map<string, number>(); for (const w of r) if (letters(w.s) && !chord.test(w.s)) m.set(key(w), (m.get(key(w)) || 0) + 1); for (const [k, n] of m) if (n >= 3) count.set(k, (count.get(k) || 0) + n); }
  const main = [...count].sort((a, b) => b[1] - a[1])[0]; if (!main) return;
  const size = +main[0].split('|')[1], isLy = (w: VWord) => key(w) === main[0];
  // Under verses that start together, one more row that starts much later, its syllables under none of theirs: the lower staff's own
  // words, an echo, though the rows are equally far apart.
  const late = (ly: VWord[][]) => {
    const own = ly.map(r => r.filter(w => letters(w.s) && isLy(w))), last = own.at(-1)!, up = own.slice(0, -1); if (up.length < 2 || last.length < 3) return false;
    const from = (r: VWord[]) => Math.min(...r.map(w => w.l)), a = up.map(from), all = up.flat(), W = Math.max(...all.map(w => w.r)) - Math.min(...a);
    const mid = (w: VWord) => (w.l + w.r) / 2, under = last.filter(w => all.some(o => Math.abs(mid(o) - mid(w)) < size * 0.35 || Math.abs(o.l - w.l) < size * 0.25));
    return Math.max(...a) - Math.min(...a) < size * 2 && from(last) - Math.max(...a) > W * 0.2 && under.length <= last.length * 0.75;
  };
  // Of the rows above staff B (down to it), the lowest ones that are B's own; A: the staff above them, if any.
  const upper = (rs: VWord[][], A: any, B: any, only: boolean) => {
    const ly = rs.filter(r => r.some(w => letters(w.s) && !chord.test(w.s) && isLy(w)));
    if (!ly.length || ly.some(r => r.some(w => /^\d{1,2}[.)]$/.test(w.s)))) return [];   // printed verse numbers
    if (late(ly) && B.t - ly.at(-1)![0].y < B.sp * 8) return ly.slice(-1);
    const y = (r: VWord[]) => r[0].y, wide = ly.map((r, i) => i > 0 && y(r) - y(ly[i - 1]) > size * 1.7);
    // Rows all equally far apart are verses in a loose layout, not words of another voice.
    if (ly.length > 2 && wide.filter(Boolean).length > 1) { const d = ly.slice(1).map((r, i) => y(r) - y(ly[i])); if (Math.max(...d) - Math.min(...d) < size * 0.3) return []; }
    const i = wide.lastIndexOf(true), at = i > 0 ? i : only ? 0 : -1; if (at < 0) return [];
    const down = B.t - y(ly[ly.length - 1]), up = A ? y(ly[at]) - size * 0.6 - A.b : Infinity;
    return down < up * (i > 0 ? 1 : 0.6) && down < B.sp * 8 ? ly.slice(at) : [];
  };
  const inPiano = (sys: any[], i: number) => (sys.length === 3 || sys.length === 6) && i >= sys.length - 2;
  systems.forEach((sys, si) => sys.forEach((B, i) => {
    if (inPiano(sys, i)) return;
    const gi = gaps.findIndex(g => g.A === B) - 1, first = !i && !si;
    let rs: VWord[][] = first ? [] : rows[gi];
    if (first) for (const w of words.filter(w => w.y < B.t - B.sp * 0.3 && w.y > B.t - B.sp * 8 && w.l > B.lx).sort((a, b) => a.y - b.y)) { const r = rs[rs.length - 1]; if (r && w.y - r[0].y <= B.sp * 0.25) r.push(w); else rs.push([w]); }
    const mine = upper(rs, first ? null : gaps[gi].A, B, !i); if (!mine.length) return;
    if (!first) rows[gi] = rs.filter(r => !mine.includes(r));
    B.lyrUp = mine.map(r => {
      const ws = r.filter(w => isLy(w) && !/^x$/i.test(w.s)).sort((a, b) => a.l - b.l), w = ws.filter(o => /[\p{L}\p{N}]/u.test(o.s)), pad = B.sp * 0.25;
      return { a: lineTop(ws, size) - pad, e: Math.min(B.t - 1, lineEnd(ws, size) + pad), w: w.map(o => [o.l, o.r]), text: w.map(o => o.s), words: ws };
    });
    if (first) B.high = B.lyrUp[0].a;
  }));
  gaps.forEach((g, gi) => {
    const sp = g.A.sp, out: any[] = []; let end = g.a;
    for (const r of rows[gi]) {
      if (g.below && LEGAL.test([...r].sort((p, q) => p.l - q.l).map(w => w.s).join(' '))) break;   // copyright lines can have the lyrics' lettering
      const real = r.filter(w => letters(w.s) && !chord.test(w.s)), own = real.filter(isLy);
      // Another lettering (a verse in italics, a second language) only as a real line: many words across the page.
      const other = !own.length && real.length >= 5 && Math.abs(real[0].size - size) <= size * 0.2 && Math.max(...real.map(w => w.r)) - Math.min(...real.map(w => w.l)) > p.W * 0.35;
      if (!own.length && !other) continue;
      const main1 = (other ? r.filter(w => Math.abs(w.size - real[0].size) < 1) : r.filter(w => Math.abs(w.size - size) <= size * 0.06)).filter(w => !OCTAVE.test(w.s)).sort((a, b) => a.l - b.l), lsize = other ? real[0].size : size, t = lineTop(main1, lsize), b = lineEnd(main1, lsize);
      if (g.below && t - end > (out.length ? Math.min(sp * 6, lsize * 1.3) : sp * 6)) break;   // what follows further down (copyright, page number) is not sung
      end = b;
      const w = main1.filter(o => /[\p{L}\p{N}]/u.test(o.s));
      const ext = w.length ? heldLines(w[0].l, w[w.length - 1].r, [
        ...level.filter(v => v.at >= w[0].y - size * 0.12 && v.at <= w[0].y + size * 0.35),
        ...main1.filter(o => /^_+$/.test(o.s)).map(o => ({ at: o.y, a: o.l, b: o.r, th: 1 }))
      ].filter(v => v.b - v.a >= sp && v.b > g.A.lx && v.a < g.A.rx), sp, g.A.cx) : null;
      if (w.length) out.push({ a: t, e: b, ...(ext && { ext }), w: w.map(o => [o.l, o.r]), text: w.map(o => o.s), words: main1 });
    }
    // The same little room around each line as in the image detection, short of its neighbours.
    out.forEach((l, i) => { l.a = Math.max(g.a + 1, out[i - 1] ? out[i - 1].e : 0, l.a - sp * 0.25); l.e = Math.min(g.e - 1, out[i + 1] ? (l.e + out[i + 1].a) / 2 : l.e + sp * 0.25, l.e + sp * 0.25); });
    if (out.length) { g.A.lyr = out; if (g.below) g.A.lyrBelow = true; }
  });
}
// Where to split between neighbouring staves (st.cut, st.up / down / low / high as lyricCuts sets them): every shape
// goes with the staff it touches, also through others (a notehead on a stem on a beam), else with the nearer one.
function vectorCuts(systems: any[][], ink: (VBox & { curve?: boolean })[]) {
  const split = (A: any, B: any, end: number) => {
    const a = Math.round(A.b) + 1, n = Math.round(B.t) - a, sp = (A.sp + B.sp) / 2;
    if (n < 2) return { cut: (A.b + B.t) / 2, endA: A.b, startB: B.t };
    const el = ink.filter(b => b.b > A.b + 0.5 && b.t < B.t - 0.5 && !(b.r - b.l <= sp && b.t <= A.b + sp * 0.3 && b.b >= B.t - sp * 0.3));   // a line through the whole gap: neither
    const own = el.map(b => { const up = b.t <= A.b + sp * 0.5, dn = b.b >= B.t - sp * 0.5; return up && dn ? ((b.t + b.b) / 2 < (A.b + B.t) / 2 ? 1 : 2) : up ? 1 : dn ? 2 : 0; }), under = A.lyr?.length ? A.lyr[A.lyr.length - 1].e : Infinity;
    const pad = sp * 0.15, touch = (p: VBox, q: VBox) => p.l <= q.r + pad && q.l <= p.r + pad && p.t <= q.b + pad && q.t <= p.b + pad;
    // Slurs and hairpins cover a wide box of mostly nothing: they get an owner but pass none on.
    const link = el.map(b => !(b.curve && b.r - b.l > sp * 3)), todo = el.map((_, i) => i).filter(i => own[i] && link[i]);
    while (todo.length) { const i = todo.pop()!; for (let j = 0; j < el.length; j++) if (!own[j] && touch(el[i], el[j])) { own[j] = own[i]; if (link[j]) todo.push(j); } }
    const hA = new Float64Array(n), hB = new Float64Array(n);
    const add = (h: Float64Array, b: VBox) => { for (let y = Math.max(0, Math.floor(b.t) - a); y <= Math.min(n - 1, Math.ceil(b.b) - a); y++) h[y] += Math.max(1, b.r - b.l); };
    el.forEach((b, i) => add((own[i] || (b.t > under ? 2 : (b.t + b.b) / 2 < (A.b + B.t) / 2 ? 1 : 2)) === 1 ? hA : hB, b));   // loose below the upper staff's words (8va, cresc.): the lower staff's (PDF-8)
    for (const l of A.lyr || []) add(hA, { l: 0, r: 1e4, t: l.a, b: l.e });
    for (const l of B.lyrUp || []) add(hB, { l: 0, r: 1e4, t: l.a, b: l.e });
    const run = bestCut(hA, hB); let endA = A.b, startB = B.t;
    for (let y = 0; y < n; y++) { if (hA[y]) endA = a + y; if (hB[y] && startB === B.t) startB = a + y; }
    return { cut: Math.min(B.lyrUp ? Math.max(end + 1, B.lyrUp[0].a - 1) : Infinity, Math.max(end + 1, a + (run[0] + run[1]) / 2)), endA, startB };
  };
  systems.forEach((sys, si) => {
    const endOf = (A: any) => A.lyr?.length ? A.lyr[A.lyr.length - 1].e : A.b;
    sys.forEach((A, i) => { const B = sys[i + 1]; if (B) A.cut = Math.min(B.t - 1, split(A, B, endOf(A)).cut); });
    const L = sys[sys.length - 1], N = systems[si + 1]?.[0];
    if (N) { const g = split(L, N, endOf(L)); L.down = N.up = Math.min(N.t - 1, g.cut); if (g.endA > L.b) L.low = g.endA; if (g.startB < N.t) N.high = g.startB; return; }
    // The page's last staff: its notes and words below.
    let low = L.b; for (const b of ink.filter(b => b.b > L.b && b.t <= L.b + L.sp * 12 && b.r > L.lx && b.l < L.rx).sort((p, q) => p.t - q.t)) if (b.t <= low + L.sp * 0.6) low = Math.max(low, Math.min(b.b, L.b + L.sp * 12));
    low = Math.max(low, endOf(L)); if (low > L.b) L.low = low;
  });
}
// The barlines of a system: upright lines from a staff's top line to its bottom line, with no notehead beside them (a
// stem) and not sticking out of the staff, at the same x on most staves, or running through to the next staff.
function vectorBars(sys: any[], vs: VLine[], heads: VBox[]) {
  const n = sys.length, sp = sys.reduce((s, A) => s + A.sp, 0) / n, marks: any[] = [];
  sys.forEach((A, k) => {
    const up = sys[k - 1], down = sys[k + 1], tol = A.sp * 0.2;
    const near = heads.filter(b => b.b > A.t - A.sp * 0.6 && b.t < A.b + A.sp * 0.6 && b.r - b.l > A.sp * 0.7 && b.r - b.l < A.sp * 3 && b.b - b.t > A.sp * 0.5 && b.b - b.t < A.sp * 1.7);
    for (const v of vs) {
      if (v.a > A.t + tol || v.b < A.b - tol || v.th > sp * 1.1 || v.at < A.lx - sp || v.at > A.rx + sp) continue;
      const thru = !!down && v.b >= down.t - tol, thruUp = !!up && v.a <= up.b + tol;
      const over = (!thruUp && v.a < A.t - A.sp * 0.4) || (!thru && v.b > A.b + A.sp * 0.4), l = v.at - v.th / 2, r = v.at + v.th / 2;
      marks.push({ x: v.at, k, thru, clean: !over && !near.some(b => b.l <= r + A.sp * 0.1 && b.r >= l - A.sp * 0.1) });
    }
  });
  marks.sort((p, q) => p.x - q.x);
  const groups: { x: number; m: any[] }[] = [];
  for (const m of marks) { const g = groups[groups.length - 1]; if (g && m.x - g.x <= sp * 0.3) g.m.push(m); else groups.push({ x: m.x, m: [m] }); }
  const bars = groups.filter(g => {
    const clean = new Set(g.m.filter(m => m.clean).map(m => m.k)), on = new Set(g.m.map(m => m.k));
    return (n > 1 && clean.size && g.m.some(m => m.thru && m.clean)) || (on.size >= Math.ceil(n * 0.75) && clean.size >= Math.ceil(n / 2));
  });
  const mid = (l: number[]) => l.sort((p, q) => p - q)[l.length >> 1];
  return barEdges(bars.map(g => g.x), mid(sys.map(A => A.lx)), mid(sys.map(A => A.rx)), sp, Math.min(...sys.map(A => A.cx)));
}
// What a page's own data gives, inside its margins; picture = the page is (mostly) a scan or photo.
/** heads: what can be a note or a rest, for the beat of a point (23m-point-beat). */
interface VectorFound { systems: any[][]; words: VWord[]; dashes: VBox[]; heads?: NoteInk[]; W: number; H: number; picture: boolean; pdf: boolean }
const vecCache = new Map<string, VectorFound>();
// sc, e: the score and its page, when the PDF isn't the main view (23l-fill-text).
async function vectorOf(n: number, groups = handGroups(n), sc = piece.score, e: { doc: any; n: number; key: string } | null | undefined = pdfPageOf(n)): Promise<VectorFound> {
  if (!e) return { systems: [], words: [], dashes: [], W: 0, H: 0, picture: true, pdf: false };
  const c = cropOf(sc, n), turn = turnOf(sc, n), k = [piece.id, e.key, n, c.l, c.r, turn, groups.join(';')].join(':'), old = vecCache.get(k); if (old) return old;
  let v: VectorFound = { systems: [], words: [], dashes: [], W: 0, H: 0, picture: false, pdf: true };
  // A PDF whose drawing can't be read still has its picture.
  try { const page = await e.doc.getPage(e.n); holdPage(page); const p = await readVectors(page, turn); v = { ...vectorSystems(p, c.l * p.W, c.r * p.W, groups), W: p.W, H: p.H, picture: p.picture > 0.5, pdf: true, heads: noteInk(p) }; } catch (err) { console.warn('vector detection', err); }
  vecCache.set(k, v); return v;
}
/* One result out of both: the PDF's own data first, the picture for what it lacks (Dan 2026-12-24). Per system:
   - drawn staves win: their places are exact;
   - a system only the picture shows (part of the page is scanned), or shows with more staves, comes from the picture;
   - bars and words the drawing doesn't have (words turned into outlines) come from the picture.
   from: where the staves, bars and words of each system come from. */
type DetectSource = 'vector' | 'image';
interface FinalSystem { sys: any[]; from: { staves: DetectSource; bars: DetectSource; words: DetectSource } }
function combineSystems(V: { systems: any[][]; words: VWord[] }, I: any[][]): FinalSystem[] {
  const end = (sy: any[]) => sy[sy.length - 1].b, hit = (a: any, b: any) => Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5 * Math.min(a.b - a.t, b.b - b.t);
  // Words turned into outlines: no lyrics on the whole page, and next to no text (a stray "mf" may still be text).
  const hasWords = V.systems.some(v => v.some(a => a.lyr)) || V.words.filter(w => /\p{L}{3}/u.test(w.s)).length >= 5, img = (sys: any[]): FinalSystem => ({ sys, from: { staves: 'image', bars: 'image', words: 'image' } });
  const out: FinalSystem[] = [], taken = new Set<any[]>();
  for (const sy of I) {
    const over = V.systems.filter(v => v[0].t < end(sy) && end(v) > sy[0].t);
    if (!over.length) out.push(img(sy));
    else if (sy.length > over.reduce((s, v) => s + v.length, 0) && over.every(v => v.every(a => sy.some(b => hit(a, b))) && !taken.has(v))) { over.forEach(v => taken.add(v)); out.push(img(sy)); }
  }
  for (const v of V.systems) {
    if (taken.has(v)) continue;
    const sys = v.map(s => ({ ...s })), from: FinalSystem['from'] = { staves: 'vector', bars: 'vector', words: 'vector' };
    const near = I.flat(), like = sys.map(a => near.find(b => hit(a, b)));
    sys.forEach((a, k) => { a.clef = like[k]?.clef; });   // seen in the picture only
    const edges = I.find(i => i.length === sys.length && i.every((b, k) => hit(sys[k], b)))?.[0].edges;
    if ((sys[0].edges?.length || 0) < 3 && (edges?.length || 0) > (sys[0].edges?.length || 0)) { sys[0].edges = edges; from.bars = 'image'; }
    if (!hasWords && !sys.some(a => a.lyr) && like.some(b => b?.lyr)) {
      from.words = 'image';
      sys.forEach((a, k) => { const b: any = like[k]; if (!b?.lyr) return; a.lyr = b.lyr; const last = k === sys.length - 1; if (last !== !!b.lyrBelow) { if (last) a.lyrBelow = true; else delete a.lyrBelow; } if (last) { a.low = Math.max(a.low || 0, b.low || 0) || undefined; a.down = b.down ?? a.down; } else a.cut = b.cut ?? a.cut; });
    }
    out.push({ sys, from });
  }
  return out.sort((a, b) => a.sys[0].t - b.sys[0].t);
}
