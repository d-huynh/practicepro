/* ---------- Two staves as one piano staff, a big box as two staves (PDF-6, PDF-20) ----------
   Detection guesses from the number of staves which are a piano, and can be wrong both ways. sy.gr = 1: the staves were
   arranged like this by hand, and detecting again keeps them so. */
const isPf = (s: Staff | undefined) => !!s && staffKind(s) === 'pf';
// The staff that joins staff k in a piano staff: the one below, else the one above.
const pianoMate = (st: Staff[], k: number) => isPf(st[k]) ? -1 : st[k + 1] && !isPf(st[k + 1]) ? k + 1 : st[k - 1] && !isPf(st[k - 1]) ? k - 1 : -1;
// Systems laid out like this one (as many staves, of the same kinds and voices), itself included: [page, system].
const layoutKey = (sy: StaffSystem) => sy.staves.map(s => staffKind(s) + ':' + staffCodes(s).join('')).join(' ');
function likeSystems(n: number, si: number): [number, StaffSystem][] {
  const all = piece.score!.systems || {}, key = layoutKey(all[n][si]);
  return Object.entries(all).flatMap(([m, l]) => l.filter(sy => layoutKey(sy) === key).map((sy): [number, StaffSystem] => [+m, sy]));
}
const byY = (l: WordLine[]) => l.sort((a, b) => a.y - b.y);
function mergeStaves(sy: StaffSystem, a: number) {
  const [A, B] = sy.staves.slice(a, a + 2), t = staffLines(A)[0], b = staffLines(B, A.sk?.[0])[1], ly = byY([...(A.ly || []), ...(B.ly || [])]);
  const s: Staff = { c: 'pf', p: '', y: A.y, h: r3(Math.max(B.y + B.h, A.y + A.h) - A.y), l: [r3(t - A.y), r3(b - t)], ...(A.sk && { sk: A.sk }), ...(ly.length && { ly }) };
  sy.staves.splice(a, 2, s); arranged(sy);
}
// found: the staves detection sees on the page (page fractions, level like the bands), each with where it ends before the next.
type FoundStaff = { t: number; b: number; cut?: number };
function splitStaff(sy: StaffSystem, k: number, found: FoundStaff[]) {
  const s = sy.staves[k], end = s.y + s.h, inn = found.filter(f => (f.t + f.b) / 2 > s.y && (f.t + f.b) / 2 < end);
  // Of three or more, the widest gap is between the two halves.
  let i = 0; for (let j = 1; j + 1 < inn.length; j++) if (inn[j + 1].t - inn[j].b > inn[i + 1].t - inn[i].b) i = j;
  const A = inn[i], B = inn[i + 1], at = r3(Math.min(end - 0.008, Math.max(s.y + 0.008, !B ? s.y + s.h / 2 : A.cut && A.cut > A.b && A.cut < B.t ? A.cut : (A.b + B.t) / 2)));
  const pf = isPf(s), p = pf && !sy.staves.some(x => ownP(x)) ? 'SATB' : normParts(ownP(s)), half = Math.ceil(p.length / 2), ps = p.length < 2 ? [p, p] : [p.slice(0, half), p.slice(half)];
  const c = pf || p === 'SATB' ? ['tr', 'ba'] : [staffKind(s), staffKind(s)], sk = s.sk && { sk: s.sk };
  const up: Staff = { c: c[0], p: ps[0], y: s.y, h: r3(at - s.y), ...sk }, low: Staff = { c: c[1], p: ps[1], y: at, h: r3(end - at), ...sk };
  if (B) { up.l = [r3(inn[0].t - s.y), r3(A.b - inn[0].t)]; low.l = [r3(B.t - at), r3(inn.at(-1)!.b - B.t)]; }
  for (const l of s.ly || []) { const o = lyMid(l) < at ? up : low; o.ly = [...(o.ly || []), l]; }
  sy.staves.splice(k, 1, up, low); arranged(sy);
}
function arranged(sy: StaffSystem) { sy.gr = 1; for (const o of lyAll(sy)) delete (o.l as any).cut; }
async function foundOn(n: number): Promise<FoundStaff[]> {
  let r: any = null; try { r = await systemsOf(n, detectTry.get(piece.id + ':' + n) || 0); } catch { /* no picture of the page: split in the middle */ }
  return r ? r.systems.flatMap((sys: any[]) => sys.map((A, i) => ({ t: A.t / r.H, b: A.b / r.H, ...(sys[i + 1] && A.cut && { cut: A.cut / r.H }) }))) : [];
}
// what: 'merge' = staff k and the one beside it become a piano staff, 'split' = staff k becomes two. all: in every system
// laid out like this one too. One undo step.
async function arrangeStaves(what: 'merge' | 'split', n: number, si: number, k: number, all: boolean) {
  const sy = piece.score!.systems?.[n]?.[si]; if (!sy?.staves[k]) return;
  const a = what === 'merge' ? Math.min(k, pianoMate(sy.staves, k)) : k; if (a < 0) return;
  const list: [number, StaffSystem][] = all ? likeSystems(n, si) : [[n, sy]], sc = piece.score, found = new Map<number, FoundStaff[]>();
  if (what === 'split') for (const m of new Set(list.map(x => x[0]))) found.set(m, await foundOn(m));
  if (piece.score !== sc || piece.score!.systems?.[n]?.[si] !== sy) return;   // changed meanwhile
  editSystems(() => { for (const [m, s] of list) what === 'merge' ? mergeStaves(s, a) : splitStaff(s, a, found.get(m)!); stSel = { n, si, k: a }; });
  const many = list.length > 1;
  toast(what === 'merge' ? (many ? txn('Piano staff made in {n} systems. Undo takes it back.', list.length) : tx('The two staves are one piano staff now.')) : many ? txn('Staff split in {n} systems. Check who sings: Voices…', list.length) : tx('Staff split in two. Check who sings each: Voices…'), 4500);
}
// The button of either tool: asks for which systems when others look the same.
function askArrange(btn: HTMLButtonElement, what: 'merge' | 'split', n: number, si: number, k: number) {
  const m = likeSystems(n, si).length, go = (all: boolean) => () => { if (!$('#sheet').hidden) closeSheet(); arrangeStaves(what, n, si, k, all); };
  if (m < 2) return go(false)();
  toolMenu(btn, [[tx('Only this system'), go(false)], [txn('All {n} systems like this one', m), go(true)]], what === 'merge' ? pianoMate(piece.score!.systems![n][si].staves, k) > k ? tx('Make this staff and the one below it one piano staff.') : tx('Make this staff and the one above it one piano staff.') : tx('Split a box that covers two staves.'));
}
// A box much higher than the song's other single staves probably covers two.
function bigStaff(s: Staff) {
  const hs = Object.values(piece.score!.systems || {}).flat().flatMap(sy => sy.staves).filter(x => !isPf(x) && linesOk(x)).map(x => x.l![1]).sort((a, b) => a - b);
  return isPf(s) || (linesOk(s) && hs.length > 2 && s.l![1] > hs[hs.length >> 1] * 1.8);
}
// Detecting again: staves arranged by hand in the system that was there (o) stay so, when the new one stands in the same place.
function keepGroups(sy: StaffSystem, o: StaffSystem | undefined) {
  if (!o?.gr) return;
  const ends = (x: StaffSystem) => [staffLines(x.staves[0], 0.5)[0], staffLines(x.staves.at(-1)!, 0.5)[1]], [a, b] = ends(sy), [c, d] = ends(o);
  if (Math.abs(a - c) > 0.012 || Math.abs(b - d) > 0.012) return;
  const ly = lyAll(sy).map(x => x.l) as WordLine[];
  sy.staves = o.staves.map(s => { const x = structuredClone(s); delete x.ly; return x; });
  if (ly.length) sy.ly = byY(ly); else delete sy.ly;
  sy.gr = 1; lyResort(sy);
}

/* ---------- Unusual systems (PDF-18) ----------
   Systems that differ from the song's others, to be checked by hand: other staves than most, a clef that can't be made out, no words, a staff without
   words where it usually has some, more lines of words for the same voices than usual. sy.ok = what was said about it when
   it was marked as right; it comes back only when something else is unusual. */
interface OddSystem { n: number; si: number; why: string[]; key: string }
function oddSystems(): OddSystem[] {
  const all = Object.entries(piece?.score?.systems || {}).sort((a, b) => +a[0] - +b[0]).flatMap(([n, l]) => l.map((sy, si) => ({ n: +n, si, sy }))), vague = (sy: StaffSystem) => sy.staves.map((s, i) => s.q === 1 && !isPf(s) ? i : -1).filter(i => i >= 0);
  if (all.length < 2 && !all.some(o => vague(o.sy).length)) return [];
  // What is usual is told by the systems whose clefs are clear, if there are any.
  const shape = (sy: StaffSystem) => sy.staves.map(s => isPf(s) ? 'p' : 's').join(''), count = new Map<string, number>();
  const clear = all.filter(o => !vague(o.sy).length), told = clear.length ? clear : all;
  for (const { sy } of told) count.set(shape(sy), (count.get(shape(sy)) || 0) + 1);
  const most = Math.max(...count.values()), usual = [...count].find(c => c[1] === most)![0];
  // Another layout is usual too when a fifth of the song has it (piano interludes).
  const common = (k: string) => count.get(k) === most || (count.get(k)! > 1 && count.get(k)! >= told.length * 0.2);
  // For each staff k of a system: how many lines of words its voices have above each other. A staff with several lines of its own
  // (above and below it, too) counts them all, until someone has said who sings them.
  const stacks = new Map(all.map(({ n, sy }) => {
    const c = cropOf(piece.score, n), ls = lyAll(sy) as { l: WordLine; k: LineOwner }[], who = (o: { l: WordLine; k: LineOwner }) => lySecs(sy, o.k, o.l, c), full = sysParts(sy);
    return [sy, sy.staves.map((s, i) => {
      const p = ownP(s); if (!p) return 0;
      const mine = ls.flatMap(o => who(o).filter(x => overlaps(x.ps || full, p)).map(x => ({ o, a: x.a, b: x.b, codes: lineCodes({ ps: x.ps || full, vs: x.vs }) })));
      const own: WordLine[] = [];   // an echo beside the verses for everyone is no extra line
      for (const o of ls) if (o.k === i && o.l.ps == null && !o.l.sp && !o.l.v && !own.some(l => Math.abs(lyMid(l) - lyMid(o.l)) < l.h / 2)) own.push(o.l);
      return Math.max(0, own.length, ...mine.map(m => new Set(mine.filter(q => q.o === m.o || ((q.o.k === '') === (m.o.k === '') && !(q.o.l.v && m.o.l.v && !q.o.l.v.some(v => m.o.l.v!.includes(v))) && q.a < m.b - 0.02 && m.a < q.b - 0.02 && q.codes.some(v => p.includes(v[0]) && m.codes.includes(v)))).map(q => q.o)).size));
    })] as [StaffSystem, number[]];
  }));
  const anyWords = [...stacks.values()].some(l => l.some(Boolean)), out: OddSystem[] = [];
  for (const { n, si, sy } of all) {
    const k = shape(sy), why: string[] = [], key: string[] = [], add = (c: string, t: string) => { key.push(c); why.push(t); }, has = stacks.get(sy)!;
    if (!common(k)) { const m = sy.staves.length; add('staves' + k, m !== usual.length ? txn('{n} staves, usually {m}', m, { m: usual.length }) : tx('Its staves differ from the others')); }
    const v = vague(sy); if (v.length) add('clef' + v, sy.staves.length > 1 ? tx('Clef unclear: {parts}', { parts: v.map(i => staffShort(sy.staves[i])).join(', ') }) : tx('Clef unclear'));
    const sung = sy.staves.map((s, i) => ownP(s) ? i : -1).filter(i => i >= 0), like = all.filter(o => layoutKey(o.sy) === layoutKey(sy)).map(o => stacks.get(o.sy)!);
    if (anyWords && sung.length && sung.every(i => !has[i])) add('none', tx('No lyrics'));
    else if (sung.length) {
      const name = (l: number[]) => l.map(i => staffVoices(sy.staves[i])).join(', ');
      const no = sung.filter(i => !has[i] && like.length > 2 && like.filter(l => l[i]).length > like.length / 2); if (no.length) add('no' + no, tx('No lyrics for {parts}', { parts: name(no) }));
      const more = sung.filter(i => { const l = like.map(x => x[i]).filter(Boolean).sort((a, b) => a - b); return has[i] > Math.max(1, l.length > 1 ? l[(l.length - 1) >> 1] : 1); });
      if (more.length) { const m = Math.max(...more.map(i => has[i])); add('more' + m + ':' + more, tx('{n} lines of lyrics for {parts}', { n: m, parts: name(more) })); }
    }
    if (why.length && sy.ok !== key.join()) out.push({ n, si, why, key: key.join() });
  }
  return out;
}
const oddTab = () => staffOn() && /systems|lyrics/.test(staffTab);
// The song's unusual systems are worked out once per change (renderStaves).
let odd: OddSystem[] = [];
function renderOdd() {
  scoreEl.querySelectorAll('.syodd, .syoddlbl').forEach((e: Element) => e.remove());
  odd = oddTab() ? oddSystems() : [];
  const b = $('#syOddBtn'); b.hidden = !odd.length; setTool(b, narrow.matches ? '⚠ ' + odd.length : tx('Check') + ' ' + odd.length + ' ▾', null, txn('{n} unusual systems to check', odd.length));
  setTool($('#stShowBtn'), narrow.matches && odd.length ? '▾' : tx('Show ▾'), null, tx('Show'));   // phones: so that all tools fit
  if (!odd.length || !stShow('odd') || stDraw) return;
  for (const o of odd) {
    const pg = scoreEl.querySelector(`.page[data-p="${o.n}"]`) as HTMLElement | null, sy = piece.score!.systems![o.n][o.si], c = cropOf(piece.score, o.n); if (!pg) continue;
    const t = sysTop(sy), txt = o.why.join(' · ');
    pg.append(h('div', { class: 'syodd', 'aria-hidden': 'true', style: `left:${c.l * 100}%;right:${(1 - c.r) * 100}%;top:${t * 100}%;height:${(sysBot(sy) - t) * 100}%` }),
      h('button', { type: 'button', class: 'syoddlbl', 'data-n': o.n, 'data-s': o.si, style: `right:calc(${(1 - c.r) * 100}% + 4px);top:${t * 100}%`, 'aria-haspopup': 'menu', 'aria-label': tx('Unusual system: {why}', { why: txt }), onclick: (e: UiEvent) => { e.stopPropagation(); oddMenu(e.currentTarget as HTMLButtonElement, o); } }, '⚠ ' + txt));
  }
}
function goOdd(o: OddSystem) {
  stSel = null; renderStaves(); jumpPage(o.n);
  const pg = scoreEl.querySelector(`.page[data-p="${o.n}"]`) as HTMLElement | null, sy = piece.score!.systems?.[o.n]?.[o.si]; if (!pg || !sy) return;
  const r = pg.getBoundingClientRect(), v = main.getBoundingClientRect(), t = r.top + sysTop(sy) * r.height, b = r.top + sysBot(sy) * r.height;
  main.scrollTop += b - t < v.height - 60 ? (t + b) / 2 - (v.top + v.bottom) / 2 : t - v.top - 40;
  lastUserScroll = Date.now(); updatePointCtx();
}
function oddMenu(btn: HTMLButtonElement, o: OddSystem) {
  // Those with the same said about them can be marked together (a score where two voices often have words of their own).
  const same = odd.filter(x => x.key === o.key), ok = (l: OddSystem[]) => () => editSystems((all: Systems) => { for (const x of l) { const sy = all[x.n]?.[x.si]; if (sy) sy.ok = x.key; } });
  const i = odd.indexOf(o), next = odd.length > 1 ? odd[(i + 1) % odd.length] : null;
  const group = /staves|clef/.test(o.key) && groupChoices(o.n, o.si).length > 0;
  toolMenu(btn, [...(group ? [[tx('Group with other staves…'), () => groupMenu(btn, o.n, o.si)]] : []), [tx('It’s right'), ok([o])], ...(same.length > 1 ? [[txn('All {n} like this are right', same.length), ok(same)]] : []), ...(next ? [[tx('Next unusual system'), () => goOdd(next)]] : [])], o.why.join('. ') + '.');
}
$('#syOddBtn').onclick = (e: UiEvent) => {
  const nums = barNums(piece.score);
  const row = (o: OddSystem) => { const bar = nums.get(piece.score!.systems![o.n][o.si])?.[0], s = h('span', { class: 'oddrow' }, (pageNums().length > 1 ? tx('Page {n}', { n: o.n + 1 }) + ', ' : '') + tx('system {n}', { n: o.si + 1 }) + (bar != null ? ' · ' + tx('Bar {n}', { n: bar }) : '')); s.append(h('small', {}, o.why.join(' · '))); return s; };
  toolMenu(e.currentTarget as HTMLButtonElement, odd.map(o => [row(o), () => goOdd(o)]), tx('These systems differ from the others. Tap one to go to it. If it’s right, tap its ⚠ on the page.'));
};
