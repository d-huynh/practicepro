/* Dan 2026-12-28: Detect and Clear, on the Systems, Bar and Lyrics tabs, ask for the same pages: this page, from this page on, unlocked
   pages, each with how many pages it changes. Lyrics › Detect finds only the boxes of words again; the staves, their voices and the
   bars stay, so locked pages may be included there (they stay locked). */
// The choices of page n's menu. ok: pages the tool changes; run(pages, one): `one` = the page in view alone; none(pages): why a choice
// would change nothing; again: this page was read before, the next try is looser; every: locked pages count too; clear: for Clear.
type PageTool = { ok: (n: number) => boolean; run: (pages: number[], one: boolean) => unknown; none?: (pages: number[]) => string; again?: boolean; every?: boolean; clear?: boolean };
function pageChoices(n: number, { ok, run, none = lockedNote, again, every, clear }: PageTool): any[] {
  const nums = pageNums(), on = nums.filter(x => x >= n), cnt = (l: number[]) => l.filter(ok).length;
  const go = (l: number[], one = false) => () => { if (cnt(l)) run(l, one); else toast(none(l), 4500); };
  const one = ok(n) ? tx(again ? 'This page again (page {n})' : 'This page (page {n})', { n: n + 1 }) : pageLocked(n) ? tx('This page (locked)') : clear ? tx('This page (nothing to clear)') : tx('This page (no systems)');
  return [[one, go([n], true)],
    [cnt(on) ? txn('From this page on ({n} pages)', cnt(on)) : on.every(pageLocked) ? tx('From this page on (all locked)') : clear ? tx('From this page on (nothing to clear)') : tx('From this page on (no systems)'), go(on)],
    [tx(every ? 'All pages ({n})' : 'Unlocked pages ({n})', { n: cnt(nums) }), go(nums)]];
}
const lockedNote = (l: number[]) => l.length === 1 ? tx('Page {n} is locked. Tap Page › Unlock first.', { n: l[0] + 1 }) : l.length === pageNums().length ? tx('Every page is locked.') : tx('Every page from here on is locked.');
// Dan 2026-12-28: detecting several pages says how far it is; the result then takes the message's place. False = the song was closed.
async function detectStep(i: number, pages: number[], id: string) {
  if (piece?.id !== id) { if (pages.length > 1) $('#toast').classList.remove('show'); return false; }
  if (pages.length < 2) return true;
  toast(tx('Detecting… page {n} of {m}', { n: i + 1, m: pages.length }), 60000);
  // Reading a page keeps the app busy: first let it show. (No picture is drawn while the app is in the background.)
  await new Promise<void>(ok => { const t = setTimeout(ok, 100); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); })); });
  return true;
}
const withSystems = (n: number) => pageSystems(piece.score, n).length > 0;
// The picked system of page n on the Bar and Lyrics tabs: a bar, a system without bars or a line of words of it is picked.
function pickedSystem(n: number): number | null { const at = staffTab === 'bar' ? barPick || barSel || barless : stSel; return at?.n === n && pageSystems(piece.score, n)[at.si] ? at.si : null; }
// Dan 2027-01-02: Detect for that system alone is the first choice.
function systemChoice(what: string, n: number, run: (si: number) => unknown): any[] {
  const si = pickedSystem(n); if (si == null) return [];
  return [[pageLocked(n) ? tx('This system (locked)') : tx(triedAgain(what, n, si) ? 'This system again' : 'This system'), () => { if (pageLocked(n)) toast(lockedNote([n]), 4500); else run(si); }]];
}
// The Detect button of the Bar and Lyrics tabs. menu: it asks what to read.
function setDetect(b: HTMLButtonElement, what: string, n: number, menu: boolean) {
  const again = triedAgain(what, n), bar = what === 'bar';
  setTool(b, menu ? tx('Detect') + ' ▾' : again ? tx('Retry') : tx('Detect'), 'wand', bar ? tx('Detect bar numbers') : tx('Detect lyrics'));
  b.title = again ? (bar ? tx('Find the bars again, with looser settings') : tx('Find the lyrics again, with looser settings')) : bar ? tx('Detect bar numbers') : tx('Find the lyrics again; staves and bars stay');
}
// Bar › Detect.
function barDetectMenu(btn: HTMLButtonElement, n: number) {
  const list = pageChoices(n, { again: triedAgain('bar', n), ok: x => withSystems(x) && !pageLocked(x), run: l => detectBars(l),
    // The locked page in view can still be done, with a second tap.
    none: l => { if (l.length === 1 && withSystems(n)) setTimeout(() => runBars(n), 0); return l.some(withSystems) ? lockedNote(l) : tx('No systems found yet. Detect them first.'); } });
  toolMenu(btn, [...systemChoice('bar', n, si => detectBars([n], false, si)), ...(pageNums().length < 2 ? list.slice(0, 1) : list)], tx('Find the bars and their numbers in the systems. Locked pages are skipped.'));
}
// Lyrics › Detect. too: locked pages as well; off again each time the menu is opened.
function lyDetectMenu(btn: HTMLButtonElement, n: number, too = false) {
  const ok = (x: number) => !pageLocked(x) || (too && withSystems(x)), nums = pageNums(), locked = nums.some(pageLocked);
  const run = (l: number[], one: boolean) => detectLyrics(l.filter(ok), one, l.filter(x => !ok(x)).length);
  const sys = systemChoice('ly', n, si => detectLyrics([n], true, 0, si));
  if (nums.length < 2 && !locked && !sys.length) return run([n], true);
  const none = (l: number[]) => too || !l.some(withSystems) ? tx('No systems there yet, and the pages are locked. Unlock them first.') : lockedNote(l) + ' ' + tx('To detect them anyway, tick “Locked pages too”.');
  const items = pageChoices(n, { ok, run, none, again: triedAgain('ly', n), every: too && nums.every(ok) });
  const box = [tx('Locked pages too'), () => { closeToolMenu(); lyDetectMenu(btn, n, !too); $('#toolMenu')?.querySelector('button:last-child')?.focus(); }, too, true];
  toolMenu(btn, [...sys, ...(nums.length < 2 ? items.slice(0, 1) : items), ...(locked ? [box] : [])], tx('Find the lyrics boxes again. Staves, bars and what you set by hand stay as they are.'));
}
/* Clear (Dan 2026-12-28): takes away what Detect found, to draw it by hand. Systems tab: systems with their bars and lyrics boxes; Bar
   tab: the bars; Lyrics tab: the lyrics boxes. What was added by hand from scratch stays (systems of Add staves, bars whose barlines
   are all set by hand, boxes drawn by hand); a box drawn in a system that goes, goes with it. Points, timings and text stay. */
const barsByHand = (sy: StaffSystem) => !!sy.bars?.length && sy.bars.every(x => nearX(sy.be?.add, x));
const CLEAR: Record<string, { has: (sy: StaffSystem) => boolean; run: (sy: StaffSystem, n: number) => void }> = {
  systems: { has: sy => !sy.hand, run: sy => { sy.staves = []; } },
  bar: { has: sy => !!sy.bars && !barsByHand(sy), run: (sy, n) => { delete sy.bars; delete sy.nc; delete sy.mt; delete sy.be; barEnds(sy, n); } },
  lyrics: { has: sy => lyAll(sy).some(o => !o.l.hand), run: sy => { for (const o of [sy, ...sy.staves]) { if (!o.ly) continue; o.ly = o.ly.filter(l => l.hand); if (!o.ly.length) delete o.ly; } } },
};
function clearMenu(btn: HTMLButtonElement, n: number) {
  const tab = activeTab()!, C = CLEAR[tab], some = (x: number) => pageSystems(piece.score, x).some(C.has), ok = (x: number) => !pageLocked(x) && some(x);
  const none = (l: number[]) => l.some(x => pageLocked(x) && some(x)) ? lockedNote(l) : tx('Nothing to clear there. What you added by hand stays.');
  const run = (l: number[]) => {
    const pages = l.filter(ok), left = l.filter(x => pageLocked(x) && some(x)).length;
    stSel = barSel = barPick = barless = null;
    editSystems((all: any) => { for (const x of pages) for (const sy of all[x] as StaffSystem[]) if (C.has(sy)) C.run(sy, x); });
    for (const x of pages) { if (tab === 'systems') detectTry.delete(tryKey('', x)); freshTries(x); }
    updatePointCtx();
    toast(txn('Cleared {n} pages. Undo brings it back.', pages.length) + (left ? ' ' + txn('{n} locked pages left as they were.', left) : ''), 5000);
  };
  const items = pageChoices(n, { ok, run, none, clear: true });
  toolMenu(btn, pageNums().length < 2 ? items.slice(0, 1) : items, tab === 'systems' ? tx('Take away the detected systems with their bars and lyrics boxes, to add them by hand. Points and timings stay.')
    : tab === 'bar' ? tx('Take away the detected bars, with the sections, keys, meters and tempos set on them. Points and tapped times stay.') : tx('Take away the detected lyrics boxes. The ones you drew stay.'));
}
// The words found for one system that is there already (list = what detection sees at its place), sorted to its own staves.
function wordsFor(sy: StaffSystem, list: any[], H: number, W: number): [LineOwner, WordLine][] {
  const kinds = sy.staves.map(s => [staffKind(s), s.p || '']), rows = kinds.reduce((c, [k]) => c + (k === 'pf' ? 2 : 1), 0);
  return list.flatMap(sys => {
    // Its clefs and voices as they are now decide whose the words are, if detection sees the same staves.
    const lay: StaffSystem = systemLayout(list.length === 1 && rows === sys.length ? Object.assign([...sys], sys, { kinds }) : sys, H, W), same = list.length === 1 && lay.staves.length === sy.staves.length;
    return (lyAll(lay) as { l: WordLine; k: LineOwner }[]).map(({ l, k }): [LineOwner, WordLine] => {
      const i = k === '' || same ? k : sy.staves.findIndex(s => lyMid(l) >= s.y && lyMid(l) <= s.y + s.h);
      return [i === -1 ? '' : i, l];
    });
  });
}
// only: one system of the (single) page. pages: those to change; left: locked ones that were in the range. Pages without systems get theirs first. One undo step.
async function detectLyrics(pages: number[], one: boolean, left = 0, only?: number) {
  const btn = $('#lyDetectBtn'); btn.disabled = true;
  try {
    const got: [number, any][] = [], id = piece.id, level = one ? nextTry('ly', pages[0], only) : 0;
    for (const [i, n] of pages.entries()) { if (!await detectStep(i, pages, id)) return; const r = await systemsOf(n, sysTry(n), undefined, one ? level : sysTry(n)); if (r?.systems.length) got.push([n, r]); }
    if (piece?.id !== id) return void $('#toast').classList.remove('show');
    const over = (sy: StaffSystem, t: number, b: number) => Math.min(b, sysBot(sy)) - Math.max(t, sysTop(sy)) > 0.5 * Math.min(b - t, sysBot(sy) - sysTop(sy));
    const jobs: ((all: any) => void)[] = []; let lines = 0, np = 0;
    for (const [n, r] of got) {
      const now = pageSystems(piece.score, n) as StaffSystem[];
      if (!now.length) {
        const list: StaffSystem[] = r.systems.map((sys: any) => systemLayout(sys, r.H, r.W)), k = list.reduce((s, sy) => s + lyAll(sy).length, 0);
        jobs.push(all => { layPage(list, [], n); all[n] = list; }); lines += k; if (k) np++;
        continue;
      }
      const at = now.map(sy => r.systems.filter((sys: any) => over(sy, sys[0].t / r.H, sys.at(-1).b / r.H)));
      const far = (sy: StaffSystem, l: WordLine) => Math.max(0, sysTop(sy) - lyMid(l), lyMid(l) - sysBot(sy));
      // One system of the detection over two of the page (split by hand): each word line goes to the nearer one.
      const words = now.map((sy, i) => wordsFor(sy, at[i], r.H, r.W).filter(([, l]) => now.every((o, j) => j === i || !at[j].some((x: any) => at[i].includes(x)) || far(o, l) > far(sy, l) || (far(o, l) === far(sy, l) && j > i))));
      const k = words.reduce((s, w, i) => s + (only == null || i === only ? w.length : 0), 0); if (!k) continue;   // nothing found: the page keeps its boxes
      lines += k; np++;
      jobs.push(all => {
        const list: StaffSystem[] = all[n];
        list.forEach((sy, i) => {
          if (!at[i].length || (only != null && i !== only)) return;
          const old: StaffSystem = { ...sy, staves: sy.staves.map(s => ({ ...s })) };
          for (const o of [sy, ...sy.staves]) delete o.ly;
          for (const [k, l] of words[i]) { const o = k === '' ? sy : sy.staves[k]; (o.ly ||= []).push(l); }
          for (const o of [sy, ...sy.staves]) o.ly?.sort((p, q) => p.y - q.y);
          keepLines(sy, old, true);
        });
        dropInStaff(list); for (const sy of list) barEnds(sy, n);
      });
    }
    if (jobs.length) { stSel = null; editSystems((all: any) => { for (const f of jobs) f(all); }); }
    toast((!lines ? tx('No lyrics found. The boxes stay as they were.') : only != null ? txn('Found {n} lines of lyrics in this system.', lines) : one ? txn('Found {n} lines of lyrics on this page.', lines) : tx('Lyrics found on {n} of {m} pages ({k} lines). Undo puts the old boxes back.', { n: np, m: pages.length, k: lines }))
      + tryNote(level, got[0]?.[1].exact) + (left ? ' ' + txn('{n} locked pages left as they were.', left) : ''), 5000);
  } catch (e: any) { toast(tx('Could not read the page: {error}', { error: e.message || e }), 5000); }
  finally { btn.disabled = false; }
}
