/* Read lyrics (experimental, Dan 2026-12-25): ⋮ › Read lyrics. Shows the words a PDF itself holds inside the lyrics boxes,
   per voice and verse, for the system tapped or the page in view, with syllables joined into words. To see how good that
   text is: it is shown as read, and nothing of the song changes. No text recognition: a scan has no words to read. */
interface ReadToken { s: string; l: number; r: number; dash: boolean }   // dash: a hyphen follows
interface ReadRow { parts: Parts; verse: number; lead: boolean; toks: ReadToken[]; box: VBox }
/** left: words beside the lyrics that were not taken as lyrics. sy: the system as it is on the page. */
interface ReadSystem { rows: ReadRow[]; left: string[]; box: VBox; sy: StaffSystem }
interface ReadPage { W: number; H: number; systems: ReadSystem[]; words: number; picture: boolean }
const LIGATURES: Record<string, string> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };
const HYPHEN = /^[-‐‑–\u00ad]+$/, wordy = (s: string) => /[\p{L}\p{N}]/u.test(s);

// The words of one line, left to right, each knowing whether a hyphen (typed or drawn) follows it.
function readTokens(words: VWord[], dashes: VBox[]) {
  const ws = [...words].sort((a, b) => a.l - b.l), toks: ReadToken[] = []; let lead = false;
  if (!ws.length) return { toks, lead };
  const { y, size } = ws.find(w => wordy(w.s)) || ws[0];
  const marks = dashes.filter(d => { const m = (d.t + d.b) / 2; return m < y - size * 0.1 && m > y - size * 0.55 && d.r - d.l < size * 1.2; }).map(d => (d.l + d.r) / 2);
  for (const w of ws) {
    if (HYPHEN.test(w.s)) { marks.push((w.l + w.r) / 2); continue; }
    if (/^_+$/.test(w.s)) continue;   // a held note
    const s = w.s.replace(/[ﬀ-ﬆ]/g, c => LIGATURES[c]).replace(/_+$/, ''), t = s.replace(/^[-‐‑]+(?=.)|(?<=.)[-‐‑]+$/g, ''), last = toks[toks.length - 1];
    if (/^[-‐‑]/.test(s)) { if (last) last.dash = true; else lead = true; }
    toks.push({ s: t, l: w.l, r: w.r, dash: /[-‐‑]$/.test(s) });
  }
  for (const x of marks) { const i = toks.findLastIndex(t => (t.l + t.r) / 2 < x); if (i < 0) lead = true; else toks[i].dash = true; }
  return { toks, lead };
}
// Syllables as text. open: the last word goes on in the next system.
function readText(toks: ReadToken[]) { return toks.map((t, i) => t.s + (t.dash ? (i === toks.length - 1 ? '-' : '') : ' ')).join('').trim(); }

/* The lines of a page: its lyrics boxes as they are on the page now (with the voices set there), else as Detect would
   find them, filled with the PDF's words that lie in them. */
async function readLyrics(n: number, sc = piece.score, src?: Parameters<typeof vectorOf>[3]): Promise<ReadPage> {
  const V = src ? await vectorOf(n, [], sc, src) : await vectorOf(n), { W, H } = V, c = cropOf(sc, n);
  const list = pageSystems(sc, n).length ? pageSystems(sc, n) : V.systems.map(s => systemLayout(s, H, W) as StaffSystem);
  const free = new Set(V.words), read: VWord[] = [], out: VWord[] = [], face = (w: VWord) => w.font + '|' + Math.round(w.size), letters = (s: string) => /\p{L}/u.test(s);
  const systems: ReadSystem[] = V.words.length ? list.map(sy => {
    const rows: (ReadRow & { gap: number; y: number; size: number })[] = [];
    for (const o of lyAll(sy)) for (const sec of lySecs(sy, o.k, o.l, c)) {
      let ws = [...free].filter(w => { const x = (w.l + w.r) / 2 / W, y = (w.y - w.size * 0.3) / H - lyRise(o.l, x); return x >= sec.a && x <= sec.b && y >= o.l.y && y <= o.l.y + o.l.h; });
      // One lettering: a dynamic, a bar number or a direction ("tenor melody") that sits in the box is not sung.
      const sizes = new Map<string, number>(); for (const w of ws) { const k = face(w); sizes.set(k, (sizes.get(k) || 0) + w.s.length); }
      const main = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0]; ws = ws.filter(w => { if (/^x$/i.test(w.s) || (/^\d+$/.test(w.s) && face(w) !== main)) return false; if (face(w) === main || !letters(w.s)) return true; out.push(w); return false; });
      if (!ws.some(w => wordy(w.s))) continue;
      ws.forEach(w => free.delete(w)); read.push(...ws);
      const { toks, lead } = readTokens(ws, V.dashes); let verse = o.l.v?.[0] || 0;
      const no = toks[0].s.match(/^(\d{1,2})[.):]?$/); if (no && toks.length > 1) { verse = +no[1]; toks.shift(); }
      rows.push({ parts: partCodes(sec), verse, lead, toks, gap: lyGap(sy, o.l), y: ws[0].y, size: ws[0].size, box: { l: Math.min(...ws.map(w => w.l)), r: Math.max(...ws.map(w => w.r)), t: Math.min(...ws.map(w => w.t)), b: Math.max(...ws.map(w => w.b)) } });
    }
    // Lines close under each other for the same voices are verses, in order, unless their numbers are printed. Further
    // apart they are words of other voices (above the staff below), which have no number.
    const near = (a: typeof rows[0], b: typeof rows[0]) => a !== b && a.parts === b.parts && a.gap === b.gap && Math.abs(a.y - b.y) < a.size * 1.7 && Math.min(a.box.r, b.box.r) > Math.max(a.box.l, b.box.l);
    let no = 0;
    rows.forEach((r, i) => { no = i && near(rows[i - 1], r) ? no + 1 : 1; if (!r.verse && rows.some(q => near(q, r))) r.verse = no; });
    return { rows, left: [], sy, box: { l: Math.min(...(sy.bars || [c.l])) * W, r: Math.max(...(sy.bars || [c.r])) * W, t: sysTop(sy) * H, b: sysBot(sy) * H } };
  }) : [];
  // Words lettered like the lyrics that no box holds (most likely lyrics the detection missed), and those taken out above.
  const like = new Set(read.map(face)), rest = [...out, ...[...free].filter(w => letters(w.s) && !/^x$/i.test(w.s) && like.has(face(w)))];
  const near = new Map<ReadSystem, VWord[]>();
  for (const w of rest) {
    const d = (s: ReadSystem) => Math.max(s.box.t - w.y, w.y - s.box.b, 0), s = [...systems].sort((a, b) => d(a) - d(b))[0];
    if (s && d(s) < w.size * 3 && w.r > s.box.l) near.set(s, [...(near.get(s) || []), w]);
  }
  for (const [s, ws] of near) {
    for (const y of [...new Set(ws.map(w => Math.round(w.y)))].sort((a, b) => a - b)) s.left.push(readText(readTokens(ws.filter(w => Math.round(w.y) === y), V.dashes).toks));
  }
  return { W, H, systems, words: read.length, picture: V.picture };
}
// Voices as a key: letters, or part codes when some are divided ("S1 A").
const partCodes = (s: { ps: Parts; vs?: string[] }) => { const l = lineCodes(s); return l.some(c => c.length > 1) ? l.join(' ') : s.ps; };
const partsPN = (p: string) => /[^SATB]/.test(p) ? p.split(' ').map(partShort).join('+') : lyPN(p);
// Several systems as one text per voice and verse: one line per system; a word split between two systems stays with the first.
function readGroups(systems: ReadSystem[]) {
  const out = new Map<string, { parts: Parts; verse: number; lines: string[]; open: number; at: number }>();
  systems.forEach((s, i) => { for (const r of s.rows) {
    const k = r.parts + '|' + r.verse; let g = out.get(k); if (!g) out.set(k, g = { parts: r.parts, verse: r.verse, lines: [], open: -2, at: 0 });
    let toks = r.toks;
    if (g.open === i - 1) {   // open: the system whose line g.at ends inside a word
      const j = toks.findIndex(t => !t.dash) + 1 || toks.length;
      g.lines[g.at] = g.lines[g.at].replace(/-$/, '') + readText(toks.slice(0, j)); toks = toks.slice(j); g.open = -2;
    }
    if (toks.length) g.lines.push(readText(toks));
    if (r.toks.at(-1)?.dash) { g.open = i; g.at = g.lines.length - 1; }
  } });
  return [...out.values()];
}

let readView: { all: boolean; n: number; si: number } | null = null, readBusy = 0;
function openRead() {
  closeCompare(); setTab(null); readView = { all: false, n: -1, si: 0 };
  const tab = (all: boolean, label: string) => h('button', { type: 'button', role: 'tab', 'data-all': String(all), onclick: () => { readView!.all = all; renderRead(); } }, label);
  $('#readBar')?.remove(); $('#ptCtxRow').after(h('div', { id: 'readBar', class: 'cmpbar' },
    h('div', { class: 'cmprow' }, h('div', { class: 'segctl', role: 'tablist', 'aria-label': tx('Read lyrics') }, tab(false, tx('System')), tab(true, tx('Page'))),
      h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Close'), title: tx('Close'), onclick: closeRead }, '✕')),
    h('div', { class: 'readout', role: 'status' })));
  renderRead();
}
function closeRead() {
  if (!readView) return;
  readView = null; $('#readBar')?.remove(); main.parentElement!.classList.remove('cmpon');
  scoreEl.querySelectorAll('.readlay').forEach((e: Element) => e.remove());
}
async function renderRead() {
  if (!readView) return;
  if (!piece || !ctxOn()) return closeRead();
  main.parentElement!.classList.add('cmpon'); $('#hint').textContent = tx('Tap a system to read its lyrics. Nothing in the song changes.');
  $('#readBar').querySelectorAll('[role=tab]').forEach((b: Element) => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.all === String(readView!.all))));
  const n = pageInView()?.n ?? 0, token = ++readBusy; if (readView.n !== n) { readView.n = n; readView.si = 0; }
  const r = await readLyrics(n); if (!readView || token !== readBusy) return;
  const S = r.systems[readView.si] || r.systems[0], shown = readView.all ? r.systems : S ? [S] : [], out = $('#readBar .readout');
  const title = tx('Page {n}', { n: n + 1 }) + (readView.all || !S ? '' : ' · ' + tx('System {n}', { n: r.systems.indexOf(S) + 1 }));
  const none = r.picture ? tx('This page is a picture (a scan or photo). It holds no text, so there are no lyrics to read.') : !r.words ? tx('The PDF holds no lyrics as text on this page.') : '';
  const line = (label: string, text: string[], cls = '') => h('div', { class: 'readrow ' + cls }, h('b', {}, label), h('span', {}, ...text.map(t => h('span', { class: 'readline' }, t))));
  const left = shown.flatMap(s => s.left);
  out.replaceChildren(h('div', { class: 'small muted' }, title),
    ...(none ? [h('p', {}, none)] : [
      ...readGroups(shown).map(g => line(partsPN(g.parts) + (g.verse ? ' · ' + g.verse : ''), g.lines)),
      ...(!shown.some(s => s.rows.length) ? [h('p', {}, tx('No lyrics in this system.'))] : []),
      ...(left.length ? [line(tx('Left out'), left, 'left')] : [])]));
  // On the page: the lines read, and a frame to tap for each system.
  scoreEl.querySelectorAll('.readlay').forEach((e: Element) => e.remove());
  const pg = scoreEl.querySelector(`.page[data-p="${n}"]`); if (!pg || none) return;
  const at = (b: VBox, pad = 0) => `left:${(b.l - pad) / r.W * 100}%;top:${(b.t - pad) / r.H * 100}%;width:${(b.r - b.l + 2 * pad) / r.W * 100}%;height:${(b.b - b.t + 2 * pad) / r.H * 100}%`;
  pg.append(h('div', { class: 'readlay' }, ...r.systems.map((s, i) => h('button', { type: 'button', class: 'readsys', style: at(s.box), 'aria-label': tx('System {n}', { n: i + 1 }), 'aria-pressed': String(!readView!.all && s === S),
    onclick: (e: UiEvent) => { e.preventDefault(); e.stopPropagation(); readView = { all: false, n, si: i }; renderRead(); } })),
    ...shown.flatMap(s => s.rows).map(o => h('i', { class: 'readbox', style: at(o.box, 5) }))));
}
let readRaf = 0;
main.addEventListener('scroll', () => { if (!readView || readRaf) return; readRaf = requestAnimationFrame(() => { readRaf = 0; if (readView && (pageInView()?.n ?? 0) !== readView.n) renderRead(); }); }, { passive: true });
