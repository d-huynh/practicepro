/* Compare detection (experimental, Dan 2026-12-24): ⋮ › Compare detection. Draws on the real pages, one at a time, what
   the PDF's own data gives (vector), what the picture of the page gives (image, today's Detect) and the result of both.
   Only to look at: nothing of the song changes. */
type CompareView = DetectSource | 'final';
interface PageCompare { W: number; H: number; vector: any[][]; image: any[][]; final: FinalSystem[]; words: number; picture: boolean; pdf: boolean }
let cmpView: CompareView | null = null, cmpPages = new Map<string, Promise<PageCompare | null>>();
const cmpKey = (n: number) => { const c = cropOf(piece.score, n); return piece.id + ':' + n + ':' + c.l + ':' + c.r; };
async function comparePage(n: number): Promise<PageCompare | null> {
  const c = cropOf(piece.score, n), e = pdfDoc?.find((t: any) => +t.pg.dataset.p === n);
  const img = await systemsOf(n); if (!img) return null;
  let V: ReturnType<typeof vectorSystems> = { systems: [], words: [] }, picture = !e;
  if (e) {
    // A PDF whose drawing can't be read still has its picture.
    try { const p = await readVectors(await e.doc.getPage(e.n)); picture = p.picture > 0.5; V = vectorSystems(p, c.l * p.W, c.r * p.W); } catch (err) { console.warn('vector detection', err); }
  }
  return { W: img.W, H: img.H, vector: V.systems, image: img.systems, final: combineSystems(V, img.systems), words: V.words.length, picture, pdf: !!e };
}
function openCompare() {
  setTab(null); cmpPages = new Map(); cmpView = 'final';
  const tab = (v: CompareView, label: string) => h('button', { type: 'button', role: 'tab', 'data-v': v, onclick: () => { cmpView = v; renderCompare(); } }, label);
  const bar = h('div', { id: 'cmpBar', class: 'cmpbar' },
    h('div', { class: 'cmprow' }, h('div', { class: 'segctl', role: 'tablist', 'aria-label': tx('Compare detection') }, tab('vector', tx('Vector')), tab('image', tx('Image')), tab('final', tx('Final'))),
      h('button', { type: 'button', class: 'btn icon', 'aria-label': tx('Close'), title: tx('Close'), onclick: closeCompare }, '✕')),
    h('div', { class: 'cmpinfo small muted', role: 'status' }));
  $('#cmpBar')?.remove(); $('#ptCtxRow').after(bar);
  renderCompare();
}
function closeCompare() {
  if (!cmpView) return;
  cmpView = null; cmpPages = new Map(); $('#cmpBar')?.remove(); main.parentElement!.classList.remove('cmpon');
  scoreEl.querySelectorAll('.cmplay').forEach((e: Element) => e.remove());
}
// Draws the page in view and its neighbours; the others follow as they are scrolled to.
function renderCompare() {
  if (!cmpView) return;
  if (!piece || !ctxOn()) return closeCompare();
  main.parentElement!.classList.add('cmpon');
  $('#cmpBar').querySelectorAll('[role=tab]').forEach((b: Element) => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.v === cmpView)));
  $('#hint').textContent = tx('Only to look at: nothing in the song changes.');
  const at = pageInView()?.n ?? 0;
  cmpInfo(at);
  for (const n of [at, at + 1, at - 1]) drawCompare(n);
}
const cmpBusy = new Set<string>();
async function drawCompare(n: number) {
  const pg = scoreEl.querySelector(`.page[data-p="${n}"]`) as HTMLElement | null; if (!pg || !cmpView) return;
  const k = cmpKey(n), old = pg.querySelector('.cmplay') as HTMLElement | null;
  if (old?.dataset.k === k + cmpView) return;
  if (!cmpPages.has(k)) {
    // One page after the other: reading two at once would freeze a phone for longer.
    const before = [...cmpPages.values()].at(-1);
    cmpPages.set(k, (async () => { await before; return cmpView ? comparePage(n) : null; })().catch(e => { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); return null; }));
  }
  if (cmpBusy.has(k)) return;
  cmpBusy.add(k); const r = await cmpPages.get(k)!; cmpBusy.delete(k);
  if (!r || !cmpView || !pg.isConnected || cmpKey(n) !== k) return;
  pg.querySelector('.cmplay')?.remove();
  const lay = compareLayer(r, cmpView); lay.dataset.k = k + cmpView; pg.append(lay);
  if ((pageInView()?.n ?? 0) === n) cmpInfo(n, r);
}
function cmpInfo(n: number, r?: PageCompare | null) {
  const el = $('#cmpBar .cmpinfo');
  if (!r) { const p = cmpPages.get(cmpKey(n)); el.textContent = tx('Page {n}', { n: n + 1 }) + ': …'; p?.then(q => { if (q && cmpView && (pageInView()?.n ?? 0) === n) cmpInfo(n, q); }); return; }
  const list = cmpView === 'final' ? r.final.map(f => f.sys) : cmpView === 'image' ? r.image : r.vector, flat = list.flat();
  const lines = flat.flatMap((s: any) => s.lyr || []), bars = list.reduce((m, sy) => m + Math.max(0, (sy[0].edges?.length || 0) - 1), 0);
  const count = [txn('{n} systems', list.length), txn('{n} staves', flat.length), txn('{n} bars', bars), txn('{n} lyrics lines', lines.length), txn('{n} words', lines.reduce((m: number, l: any) => m + (l.w?.length || 0), 0))].join(' · ');
  const none = r.pdf && !r.picture ? tx('no staves in the PDF’s own data') : tx('this page is a picture (a scan or photo), so there is nothing to read');
  el.replaceChildren(tx('Page {n}', { n: n + 1 }) + ': ' + (cmpView === 'vector' && !list.length ? none : count));
  if (cmpView === 'final' && list.length) el.append(' ', h('span', { class: 'cmpkey vector' }, tx('from vector')), ' ', h('span', { class: 'cmpkey image' }, tx('from image')));
}
// What was found on a page, drawn over it: the staves' bands and lines, bar edges, lines of words and the words in them.
function compareLayer(r: PageCompare, view: CompareView) {
  const NS = 'http://www.w3.org/2000/svg', el = (tag: string, a: Record<string, unknown>, text?: string) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; };
  const svg = el('svg', { viewBox: `0 0 ${r.W} ${r.H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const list: FinalSystem[] = view === 'final' ? r.final : (view === 'image' ? r.image : r.vector).map(sys => ({ sys, from: { staves: view, bars: view, words: view } }));
  const put = (cls: string, a: Record<string, unknown>, sk?: Slant) => svg.append(el('rect', { class: cls, ...a, ...(sk && { transform: `translate(0 ${-sk[0] * sk[1] * r.H}) skewY(${Math.atan(sk[1] * r.H / r.W) * 180 / Math.PI})` }) }));
  for (const { sys, from } of list) {
    const sy = systemLayout(sys, r.H, r.W) as StaffSystem, L = Math.min(...sys.map(s => s.lx)), R = Math.max(L + 10, sys[0].edges?.at(-1) ?? r.W), sk = sys[0].sk as Slant | undefined;
    for (const s of sy.staves) {
      put('band ' + from.staves, { x: L, width: R - L, y: s.y * r.H, height: s.h * r.H }, sk);
      const p = s.c === 'pf' ? '' : s.p; if (p) svg.append(el('text', { class: 'lab ' + from.staves, x: Math.max(4, L - 8), y: (staffLines(s)[0] + staffLines(s)[1]) / 2 * r.H + 8 + (sk ? (L / r.W - sk[0]) * sk[1] * r.H : 0), 'text-anchor': 'end' }, partsLabel(p)));
    }
    for (const s of sys) put('five ' + from.staves, { x: L, width: R - L, y: s.t, height: s.b - s.t }, sk);
    // On a tilted scan the bars' x are those at the middle of the system.
    const t = sys[0].t, b = sys[sys.length - 1].b, lean = sk ? sk[1] * r.H / r.W * (b - t) / 2 : 0;
    for (const x of sys[0].edges || []) { const dy = sk ? (x / r.W - sk[0]) * sk[1] * r.H : 0; svg.append(el('line', { class: 'bar ' + from.bars, x1: x + lean, x2: x - lean, y1: t + dy - 6, y2: b + dy + 6 })); }
    for (const s of sys) for (const l of s.lyr || []) {
      if (l.w?.length) put('ly ' + from.words, { x: l.w[0][0] - 6, width: l.w[l.w.length - 1][1] - l.w[0][0] + 12, y: l.a, height: l.e - l.a + 1 }, sk);
      for (const [p, q] of l.w || []) put('word ' + from.words, { x: p, width: q - p, y: l.a + 2, height: l.e - l.a - 3 }, sk);
    }
  }
  const lay = h('div', { class: 'cmplay', onclick: (e: UiEvent) => { e.preventDefault(); e.stopPropagation(); } }); lay.append(svg); return lay;
}
let cmpRaf = 0;
main.addEventListener('scroll', () => { if (!cmpView || cmpRaf) return; cmpRaf = requestAnimationFrame(() => { cmpRaf = 0; renderCompare(); }); }, { passive: true });
