// Bars and text boxes of a score set by hand: split, join and move bars, tap to add a box, snap to the barlines, divided voices.
import { test, expect, start, inApp, openExample, boxOf } from './helpers.mjs';

const shot = (page, name) => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null;
async function edit(page, tab) {
  await start(page); await openExample(page); await page.locator('#editBtn').click();
  await inApp(page, `isLyrics() && switchView()`);
  await expect.poll(() => inApp(page, `isPages() && !!document.querySelector('.page canvas[data-done]')`)).toBe(true);   // drawn: what is on the page is laid out again then
  await inApp(page, `setTab('${tab}')`);
}
// The middle of the page at a spot, scrolled into view: [x, y] on the screen.
const spot = (page, x, y) => inApp(page, `(() => { const p = scoreEl.querySelector('.page'), b = main.getBoundingClientRect(); main.scrollTop += p.getBoundingClientRect().top + ${y} * p.offsetHeight - (b.top + b.height / 2); const r = p.getBoundingClientRect(); return [r.left + ${x} * r.width, r.top + ${y} * r.height]; })()`);
async function drag(page, x, y, dx, dy = 0) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up(); }
const SYS = `{ 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }, { c: 'ba', p: 'TB', y: .4, h: .05 }], bars: [.1, .3, .5, .7, .9], nc: [3], mt: [{ i: 1, m: '3/4' }, { i: 2, s: '#B' }] }] }`;
const sys = page => inApp(page, `(({ bars, nc, mt }) => ({ bars, nc, mt }))(piece.score.systems[0][0])`);
const btn = (page, name) => page.locator('.stctx .btn', { hasText: name });

const drawLines = async (page, n) => { await page.locator('#lyDrawBtn').click(); await page.locator('#toolMenu .pl-mi', { hasText: n }).click(); };

test.describe('bars by hand', () => {
  test('split where tapped, join, move, undo; what belongs to the bars goes along', { tag: '@key' }, async ({ page }) => {
    await edit(page, 'bar');
    await inApp(page, `(piece.score.systems = ${SYS}, setBarTimes(piece, [{ t: 1000, page: 0, pt: [.4, .37] }, { t: 2000, page: 0, pt: [.6, .37] }]), renderStaves(), renderBarTimes(), 1)`);
    const taps = () => inApp(page, `piece.bars.map(b => [b.t, b.pt[0]])`), was = await sys(page);
    await page.mouse.click(...await spot(page, .45, .37)); await expect(page.locator('.barhx')).toHaveCount(2);
    await shot(page, 'bar-picked');
    await btn(page, /^Split$/).click(); await expect.poll(async () => (await sys(page)).bars.length, { timeout: 15000 }).toBe(6); await expect(page.locator('.barhx')).toHaveCount(2);
    let s = await sys(page); expect(Math.abs(s.bars[2] - .45)).toBeLessThan(.02); expect(s.nc).toEqual([4]); expect(s.mt).toEqual([{ i: 1, m: '3/4' }, { i: 3, s: '#B' }]);
    let t = await taps(); expect(t[0][1]).toBeCloseTo((.3 + s.bars[2]) / 2, 2); expect(t[1][1]).toBeCloseTo(.6, 2);
    // Its right barline, dragged: only that one moves.
    const at = s.bars[2], w = await page.evaluate(() => document.querySelector('.page').offsetWidth), b = await boxOf(page, '.barhx[data-j="2"]');
    await drag(page, b.x + b.width / 2, b.y + b.height / 2, -.05 * w); s = await sys(page);
    expect(s.bars[2]).toBeCloseTo(at - .05, 1); expect([s.bars[1], s.bars[3]]).toEqual([.3, .5]); await expect(page.locator('.stctx')).toHaveCount(1);
    await btn(page, 'Join with next').click(); await expect.poll(() => sys(page), { timeout: 15000 }).toEqual(was); expect(await taps()).toEqual([[1000, .4], [2000, .6]]);
    // The time of a bar whose barline goes is gone too; Undo brings both back.
    await btn(page, 'Join with next').click(); await expect.poll(async () => (await sys(page)).bars, { timeout: 15000 }).toEqual([.1, .3, .7, .9]); s = await sys(page); expect(s.nc).toEqual([2]); expect(s.mt).toEqual([{ i: 1, s: '#B', m: '3/4' }]);
    expect((await taps()).map(x => x[0])).toEqual([1000]);
    await page.locator('#ptUndoBtn').click(); expect(await sys(page)).toEqual(was); expect((await taps()).map(x => x[0])).toEqual([1000, 2000]);
    await page.locator('#ptRedoBtn').click(); expect((await sys(page)).bars).toHaveLength(4); expect((await taps()).map(x => x[0])).toEqual([1000]);
  });
  test('detecting again keeps them, and a missed barline is found where it is printed', async ({ page }) => {
    await edit(page, 'bar'); await inApp(page, `detectStaves([0])`);
    const bars = () => inApp(page, `piece.score.systems[0][0].bars`), was = await bars(); expect(was.length).toBeGreaterThan(4);
    await inApp(page, `(barPick = { n: 0, si: 0, i: 1 }, joinBar(), 1)`); const less = await bars(); expect(less).toEqual(was.filter((_, i) => i !== 2));
    await inApp(page, `(editBars(0, 0, { split: 0, x: ${(was[0] * 2 + was[1]) / 3} }), 1)`); const mine = await bars();
    for (const again of [`detectBars([0])`, `detectStaves([0])`, `redetectSystem(0, 0)`]) { await inApp(page, again); expect(await bars()).toEqual(mine); }
    // Tapped a little beside the printed line that was taken away: the split goes right on it.
    await inApp(page, `(stTap = { n: 0, x: ${was[2] + .008}, y: .3 }, pickBar(0, 0, 2), splitBar())`);
    expect(Math.abs((await bars())[3] - was[2])).toBeLessThan(.0025);
  });
  test('Split stays on: each tap puts a barline, every line can be dragged', { tag: '@key' }, async ({ page }) => {
    await edit(page, 'bar');
    await inApp(page, `(piece.score.systems = ${SYS}, piece.score.systems[0].push({ staves: [{ c: 'tr', p: 'SA', y: .6, h: .05 }] }), renderStaves(), 1)`);
    const was = await sys(page), cut = page.locator('#barCutBtn'), n = async () => (await sys(page)).bars.length;
    await cut.click(); await expect(cut).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('.barhx')).toHaveCount(5);
    // Two taps right after each other, without waiting for the first.
    const a = await spot(page, .4, .37), b = await spot(page, .8, .37); await page.mouse.click(...a); await page.mouse.click(...b);
    await expect.poll(n, { timeout: 15000 }).toBe(7); await expect(page.locator('.stctx')).toHaveCount(0); await expect(cut).toHaveAttribute('aria-pressed', 'true');
    let s = await sys(page); expect(Math.abs(s.bars[2] - .4)).toBeLessThan(.02); expect(Math.abs(s.bars[5] - .8)).toBeLessThan(.02); expect(s.nc).toEqual([4, 5]); expect(s.mt).toEqual([{ i: 1, m: '3/4' }, { i: 3, s: '#B' }]);
    await shot(page, 'split-on');
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth), g = await boxOf(page, '.barhx[data-s="0"][data-j="2"]');
    await drag(page, g.x + g.width / 2, g.y + g.height / 2, .04 * w); const moved = await sys(page); expect(moved.bars[2]).toBeCloseTo(s.bars[2] + .04, 2); expect(moved.bars.filter((_, i) => i !== 2)).toEqual(s.bars.filter((_, i) => i !== 2));
    await page.waitForTimeout(450);   // the click at the end of a drag is no tap
    // On a line that is there: nothing. In a system without bars: its first barline.
    await page.mouse.click(...await spot(page, .5, .37)); await page.mouse.click(...await spot(page, .5, .62));
    await expect.poll(() => inApp(page, `piece.score.systems[0][1].bars?.length`), { timeout: 15000 }).toBe(3); expect(await sys(page)).toEqual(moved);
    for (let i = 0; i < 4; i++) await page.locator('#ptUndoBtn').click(); expect(await sys(page)).toEqual(was); await expect(cut).toHaveAttribute('aria-pressed', 'true');
    await cut.click(); await expect(page.locator('.barhx')).toHaveCount(0);
    await page.mouse.click(...await spot(page, .4, .37)); await expect(page.locator('.stctx')).toHaveCount(1);   // a tap picks a bar again
  });
  test('Show on the Bar tab: every bar number; what depends on a choice is gray while it is off', { tag: '@key' }, async ({ page }) => {
    await edit(page, 'bar'); await inApp(page, `(piece.score.systems = ${SYS}, renderStaves(), 1)`);
    const nums = () => page.locator('.sybars').allTextContents(), item = name => page.getByRole('menuitemcheckbox', { name }), show = () => page.locator('#stShowBtn').click(), close = () => inApp(page, '(closeToolMenu(), 1)');
    expect(await nums()).toEqual(['Bar 1', 'Bar 2 · 3/4', 'Bar 3 · B', '–']);
    await inApp(page, `(delete piece.score.systems[0][0].mt, renderStaves(), 1)`); expect(await nums()).toEqual(['Bar 1', '–']);
    await show(); await item('Every bar number').click(); expect(await nums()).toEqual(['Bar 1', '2', '3', '–']);
    await expect(item('Lyrics labels')).toBeEnabled(); await item('Lyrics boxes').click(); await expect(item('Lyrics labels')).toBeDisabled(); await expect(item('Color all lyrics by voice')).toBeDisabled(); await expect(item('Staff labels')).toBeEnabled();
    await shot(page, 'show-bar'); await close();
    // While Split is on, a tap on a number is no barline.
    await page.locator('#barCutBtn').click(); await page.locator('.sybars').nth(1).click(); expect((await sys(page)).bars).toHaveLength(5); await expect(page.locator('#barCutBtn')).toHaveAttribute('aria-pressed', 'true');
    await inApp(page, `setTab('systems')`); expect(await nums()).toEqual(['Bar 1', '–']); await show(); await expect(item('Lyrics labels')).toBeEnabled(); await shot(page, 'show-systems'); await item('Bar numbers').click(); await expect(item('Every bar number')).toBeDisabled(); await close();
  });
  test('a system without bars gets some', async ({ page }) => {
    await edit(page, 'bar');
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }] }] }, renderStaves(), 1)`);
    await page.mouse.click(...await spot(page, .4, .32)); await btn(page, 'Add bars by hand').click(); expect((await sys(page)).bars).toHaveLength(2);
    await page.mouse.click(...await spot(page, .5, .32)); await expect(page.locator('.stctx')).toHaveCount(0);   // a tap on the picked bar lets go
    await page.mouse.click(...await spot(page, .5, .32)); await btn(page, /^Split$/).click(); await expect.poll(async () => (await sys(page)).bars.length, { timeout: 15000 }).toBe(3);   // it reads the page first
  });
});

test('a click beside or below the pages lets go; a drag there does not', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await edit(page, 'lyrics');
  await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }], bars: [.1, .5, .9], ly: [{ y: .365, h: .014 }] }] }, setZoom(.5), renderStaves(), 1)`);
  const beside = async () => { const [, y] = await spot(page, .5, .37), b = await boxOf(page, '#scoreMain'), p = await boxOf(page, '.page'); expect(p.x - b.x).toBeGreaterThan(60); return [b.x + 25, y]; };
  const below = () => page.evaluate(() => { const m = document.querySelector('#scoreMain'), ps = document.querySelectorAll('.page'); m.scrollTop = m.scrollHeight; const r = ps[ps.length - 1].getBoundingClientRect(); return [r.left + r.width / 2, r.bottom + 30]; });
  const picks = { line: `pickSt({ n: 0, si: 0, k: '', j: 0 })`, voices: `partsBar(0, 0, '', 0)`, staff: `(setTab('systems'), pickSt({ n: 0, si: 0, k: 0 }))`, bar: `pickBar(0, 0, 0)` };
  for (const [what, pick] of Object.entries(picks)) for (const where of [beside, below]) {
    await inApp(page, `(${pick}, 1)`); await expect(page.locator('.stctx'), what).toHaveCount(1);
    const [x, y] = await where();
    if (where === beside) { await drag(page, x, y, 0, -40); await expect(page.locator('.stctx'), what + ', dragged').toHaveCount(1); }
    await page.mouse.click(x, y); await expect(page.locator('.stctx'), what).toHaveCount(0);
  }
});

test.describe('text boxes by hand', () => {
  const LY = `{ 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }, { c: 'ba', p: 'TB', y: .4, h: .05 }], bars: [.1, .3, .5, .7, .9], ly: [{ y: .365, h: .014, x0: .1, x1: .3 }] }] }`;
  const lines = page => inApp(page, `lyAll(piece.score.systems[0][0]).map(o => o.l)`);
  test('Draw, then a tap: a box as high as the others, between those beside it', { tag: '@key' }, async ({ page }) => {
    await edit(page, 'lyrics'); await inApp(page, `(piece.score.systems = ${LY}, renderStaves(), 1)`);
    await drawLines(page, '1 line'); await page.mouse.click(...await spot(page, .6, .372));
    await expect.poll(async () => (await lines(page)).length).toBe(2);
    const l = (await lines(page)).find(o => o.hand); expect(l.h).toBe(.014); expect(Math.abs(l.y - .365)).toBeLessThan(.003); expect(l.x0).toBeCloseTo(.304, 3); expect(l.x1).toBeUndefined();
    await expect(page.locator('.lyline.sel')).toHaveCount(1); await expect(page.locator('#lyDrawBtn')).toHaveAttribute('aria-pressed', 'false');
    // On a box: that one is picked, none is added.
    await inApp(page, `(stSel = null, renderStaves(), 1)`);
    await drawLines(page, '1 line'); await page.mouse.click(...await spot(page, .2, .372)); await expect(page.locator('.lyline.sel')).toHaveCount(1); expect(await lines(page)).toHaveLength(2);
  });
  test('drawn and dragged ends snap to the barlines, unless Snap is off', async ({ page }) => {
    await edit(page, 'lyrics'); await inApp(page, `(piece.score.systems = ${LY}, suggestWords = async () => {}, renderStaves(), 1)`);
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth), h = await page.evaluate(() => document.querySelector('.page').offsetHeight), off = 8 / w;
    const draw = async () => { await drawLines(page, '1 line'); await drag(page, ...await spot(page, .5 + off, .47), (.2 - 2 * off) * w, .015 * h); return (await lines(page)).at(-1); };
    let l = await draw(); expect([l.x0, l.x1]).toEqual([.5, .7]);
    const g = await boxOf(page, '.lygrip.side.r'), end = await spot(page, .7, .4775);
    await inApp(page, `renderStaves()`); const gy = (await boxOf(page, '.lygrip.side.r')); await drag(page, gy.x + gy.width / 2, gy.y + gy.height / 2, end[0] + .2 * w - 5 - gy.x - gy.width / 2); l = (await lines(page)).at(-1); expect(l.x1).toBe(.9);
    await page.locator('#ptUndoBtn').click(); await page.locator('#ptUndoBtn').click(); expect(await lines(page)).toHaveLength(1);
    await page.locator('#lySnapBtn').click(); await expect(page.locator('#lySnapBtn')).toHaveAttribute('aria-pressed', 'false');
    l = await draw(); expect(l.x0).toBeCloseTo(.5 + off, 2); expect(l.x0).not.toBe(.5); expect(l.x1).not.toBe(.7);
  });
  test('the side handles stand at the suggested ends; dragging one keeps the other', async ({ page }) => {
    await edit(page, 'lyrics');
    await inApp(page, `(piece.score.systems = ${LY}, pickSt({ n: 0, si: 0, k: '', j: 0 }), lySug = { l: stSelEl(), w: [[.15, .18], [.2, .25]], a: .142, b: .258 }, renderStaves(), 1)`);
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth), x = await page.evaluate(() => document.querySelector('.page').getBoundingClientRect().left), box = async s => { const b = await boxOf(page, '.lygrip.side.' + s); return b.x + b.width / 2; };
    expect(Math.abs(await box('l') - x - .142 * w)).toBeLessThan(12); expect(Math.abs(await box('r') - x - .258 * w)).toBeLessThan(12);
    await spot(page, .2, .37); const b = await boxOf(page, '.lygrip.side.r'), px = b.x + b.width / 2; await drag(page, px, b.y + b.height / 2, x + .4 * w - px);
    const l = (await lines(page))[0]; expect(l.x0).toBe(.142); expect(l.x1).toBeCloseTo(.4, 2); expect(l.w).toEqual([[.15, .18], [.2, .25]]);
  });
  test('words for half of a divided voice', { tag: '@key' }, async ({ page }) => {
    await edit(page, 'lyrics');
    await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }, { c: 'ba', p: 'TB', y: .42, h: .05 }], ly: [{ y: .36, h: .012 }, { y: .38, h: .012 }] }] }, partsBar(0, 0, '', 0), 1)`);
    await shot(page, 'voices');
    const tap = name => page.locator('.lybar .tog', { hasText: new RegExp('^' + name + '$') }).dispatchEvent('click');
    await tap('S1'); await expect(page.locator('.lybar')).toHaveCount(0);
    await inApp(page, `partsBar(0, 0, '', 1)`); await tap('S2'); await inApp(page, `partsBar(0, 0, '', 1)`); await tap('\\+'); await tap('A');
    expect((await lines(page)).map(l => [l.ps, l.vs])).toEqual([['S', ['S1']], ['SA', ['S2', 'A']]]);
    await inApp(page, `(lyBar = stSel = null, renderStaves(), 1)`); expect(await page.locator('.lyline .lyps').allTextContents()).toEqual(['S1', 'S2+A']);
    // In practice each half sees its own words, also when the other half has some.
    const lit = v => inApp(page, `(() => { const was = mode; mode = 'practice'; setMyParts(['${v}']); const r = lyricBands({ t: 0, page: 0, pt: [.4, .33] }, piece.score, 0, 1).map(b => Math.round((b.top + b.bottom) / 2 * 1000)); mode = was; return r; })()`);
    await inApp(page, `(piece.tracks.forEach(t => { t.parts = []; }), 1)`);
    expect(await lit('S1')).toEqual([366]); expect(await lit('S2')).toEqual([386]); expect(await lit('A')).toEqual([386]);
    await inApp(page, `(piece.score.systems[0][0].ly.splice(1), 1)`); expect(await lit('S2')).toEqual([]); expect(await lit('S1')).toEqual([366]);
    // The line's settings have the same voices.
    await inApp(page, `lyricLineSheet(0, 0, '', 0)`); await page.locator('#sheet .vdiv [data-k="S-S2"], #sheet .vdiv [data-k="SS2"]').first().click(); expect((await lines(page))[0].vs).toEqual(['S2']);
  });
});

// A staff the detection can't find (one of its lines is missing) between two others: its notes are not words.
test.describe('verses under each other', () => {
  // Four verses between the staves (the third a little narrower), and words of one staff above them.
  const V = `{ 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }, { c: 'ba', p: 'TB', y: .46, h: .05 }], bars: [.1, .3, .5, .7, .9],
    ly: [{ y: .27, h: .014, x0: .1, x1: .9 }, ...[0, 1, 2, 3].map(i => ({ y: r3(.365 + i * .018), h: .014, x0: i === 2 ? .15 : .1, x1: .8 }))] }] }`;
  const verses = page => inApp(page, `piece.score.systems[0][0].ly.slice(1).map(l => ({ a: l.x0, b: l.x1, sp: (l.sp || []).map(s => s.x), ps: [l.ps, ...(l.sp || []).map(s => s.ps)] }))`);
  const other = page => inApp(page, `piece.score.systems[0][0].ly[0]`), width = page => page.evaluate(() => document.querySelector('.page').offsetWidth);
  const open = async page => { await edit(page, 'lyrics'); await inApp(page, `(ls.set('lySnap', true), piece.score.systems = ${V}, renderStaves(), 1)`); await page.mouse.click(...await spot(page, .4, .39)); };
  const pull = async (page, sel, dx) => { const b = await boxOf(page, sel); await drag(page, b.x + b.width / 2, b.y + b.height / 2, dx * await width(page)); };
  const which = page => page.locator('.stctx .btn[title^="Choose which lines"]');

  test('an end moves and snaps in all of them, or only in the picked ones; one undo', { tag: '@key' }, async ({ page }) => {
    await open(page); await expect(which(page)).toHaveText('All 4 lines ▾'); await expect(page.locator('.lyline.with')).toHaveCount(3);
    const was = await verses(page), top = await other(page);
    await pull(page, '.lygrip.side.r', -.095); expect((await verses(page)).map(l => l.b)).toEqual([.7, .7, .7, .7]);   // on the barline
    expect((await verses(page)).map(l => l.a)).toEqual([.1, .1, .15, .1]); expect(await other(page)).toEqual(top);
    await page.locator('#ptUndoBtn').click(); expect(await verses(page)).toEqual(was);
    // Without the fourth.
    await page.mouse.click(...await spot(page, .4, .39)); await which(page).click(); await page.locator('#toolMenu .pl-mi', { hasText: 'Line 4' }).click(); await page.keyboard.press('Escape');
    await expect(which(page)).toHaveText('3 of 4 lines ▾'); await expect(page.locator('.lyline.with')).toHaveCount(2);
    await pull(page, '.lygrip.side.l', .195); expect((await verses(page)).map(l => l.a)).toEqual([.3, .3, .3, .1]);
    await which(page).click(); await page.locator('#toolMenu .pl-mi', { hasText: 'Only this line' }).click(); await expect(page.locator('.lyline.with')).toHaveCount(0);
    await pull(page, '.lygrip.side.r', -.095); expect((await verses(page)).map(l => l.b)).toEqual([.8, .7, .8, .8]);
    await which(page).click(); await page.locator('#toolMenu .pl-mi', { hasText: 'All 4 lines' }).click(); await expect(page.locator('.lyline.with')).toHaveCount(3);
  });
  test('split at the same place, with the same voices; the split moves and goes in all of them', { tag: '@key' }, async ({ page }) => {
    await open(page); await btn(page, /^Split$/).click();
    let v = await verses(page); const x = v[0].sp[0]; expect(x).toBeCloseTo(.4, 1); expect(v.map(l => l.sp)).toEqual([[x], [x], [x], [x]]); expect((await other(page)).sp).toBeUndefined();
    await expect(page.locator('.lysecname')).toContainText('4 lines');
    // The toolbar is made once more a moment after the split; a tap at that moment would hit the old one.
    let bar; await expect.poll(async () => { const was = bar; bar = await page.evaluateHandle(() => document.querySelector('.stctx')); return !!was && await page.evaluate(([a, b]) => a === b, [was, bar]); }, { intervals: [500] }).toBe(true);
    await page.locator('.stctx .btn', { hasText: /^T\+B$/ }).click(); await expect.poll(async () => (await verses(page)).map(l => l.ps[1])).toEqual(['TB', 'TB', 'TB', 'TB']);
    await page.mouse.click(...await spot(page, .25, .39)); await pull(page, '.lysplit', .095); v = await verses(page); expect(v.map(l => l.sp)).toEqual([[.5], [.5], [.5], [.5]]);
    await page.locator('#ptUndoBtn').click(); expect((await verses(page)).map(l => l.sp)).toEqual([[x], [x], [x], [x]]);
    await page.mouse.click(...await spot(page, .25, .39)); await btn(page, 'Remove split').click(); expect((await verses(page)).map(l => l.sp)).toEqual([[], [], [], []]);
  });
});

test.describe('several verses added at once', () => {
  // System 1 has its three verses; of system 2 only the second was found.
  const V = `{ 0: [{ staves: [{ c: 'tr', p: 'SA', y: .2, h: .05 }, { c: 'ba', p: 'TB', y: .36, h: .05 }], bars: [.1, .5, .9], ly: [0, 1, 2].map(i => ({ y: r3(.27 + i * .02), h: .014 })) },
    { staves: [{ c: 'tr', p: 'SA', y: .5, h: .05 }, { c: 'ba', p: 'TB', y: .66, h: .05 }], bars: [.1, .5, .9], ly: [{ y: .59, h: .014, ps: 'SA' }] }] }`;
  const open = async (page, words = 'null') => { await edit(page, 'lyrics'); await inApp(page, `(ls.set('lySnap', true), boxWords = async () => ${words}, piece.score.systems = ${V}, renderStaves(), 1)`); };
  const ys = (page, si = 1) => inApp(page, `lyAll(piece.score.systems[0][${si}]).map(o => r3(o.l.y))`);
  const near = (got, want) => { expect(got).toHaveLength(want.length); got.forEach((y, i) => expect(Math.abs(y - want[i]), got.join()).toBeLessThan(.004)); };

  test('Draw knows how many verses there are; a tap on the first adds the missing ones; one undo', { tag: '@key' }, async ({ page }) => {
    await open(page); await page.locator('#lyDrawBtn').click();
    await expect(page.locator('#toolMenu .pl-mi')).toHaveText(['1 line', '2 lines', '3 lines · as elsewhere', '4 lines', '5 lines', '6 lines']);
    await shot(page, 'draw-verses-menu'); await inApp(page, '(closeToolMenu(), 1)');   // Escape only works a moment after the menu opens
    await drawLines(page, '3 lines'); await expect(page.locator('#lyDrawBtn')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.click(...await spot(page, .4, .577)); await expect.poll(async () => (await ys(page)).length).toBe(3);
    near(await ys(page), [.57, .59, .61]); await shot(page, 'draw-verses-added');
    expect(await inApp(page, `piece.score.systems[0][1].ly.map(l => l.ps)`)).toEqual(['SA', 'SA', 'SA']);   // the voices of the one that was there
    await expect(page.locator('#lyDrawBtn')).toHaveAttribute('aria-pressed', 'false'); await expect(btn(page, 'All 3 lines')).toHaveCount(1);
    await page.locator('#ptUndoBtn').click(); near(await ys(page), [.59]);
    // All there already: nothing is added.
    await drawLines(page, '3 lines'); await page.mouse.click(...await spot(page, .4, .277)); await expect(page.locator('#toast')).toContainText('have a box already'); expect(await ys(page, 0)).toHaveLength(3);
  });
  test('a drag over all of them makes rows of the same height', async ({ page }) => {
    await open(page); await inApp(page, `(piece.score.systems[0][1].ly = [], renderStaves(), 1)`); await drawLines(page, '3 lines');
    const h = await page.evaluate(() => document.querySelector('.page').offsetHeight), w = await page.evaluate(() => document.querySelector('.page').offsetWidth), [x, y] = await spot(page, .1, .57);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + .8 * w, y + .06 * h, { steps: 5 }); await expect(page.locator('.lydraft i')).toHaveCount(2); await shot(page, 'draw-verses-drag'); await page.mouse.up();
    near(await ys(page), [.57, .59, .61]);
  });
  test('lines below a picked one, and under a staff', async ({ page }) => {
    await open(page, `[[.2, .3], [.4, .6]]`);
    await inApp(page, `pickSt({ n: 0, si: 1, k: '', j: 0 })`); await btn(page, 'Add lines below').click();
    await expect(page.locator('#toolMenu .pl-mi').nth(1)).toHaveText('2 lines · makes 3, as elsewhere'); await page.locator('#toolMenu .pl-mi').nth(1).click();
    near(await ys(page), [.59, .61, .63]);
    // Letting go uses the words found in each of the new ones.
    await expect(page.locator('.lysug')).toHaveCount(2); await inApp(page, `(stSel = null, renderStaves(), 1)`);
    expect(await inApp(page, `piece.score.systems[0][1].ly.map(l => [l.ps, l.w?.length || 0, l.be || 0])`)).toEqual([['SA', 0, 0], ['SA', 2, .9], ['SA', 2, .9]]);
    await inApp(page, `(piece.score.systems[0][1].ly = [], setTab('systems'), pickSt({ n: 0, si: 1, k: 0 }), 1)`); await btn(page, 'Add text lines').click(); await page.locator('#toolMenu .pl-mi', { hasText: '3 lines' }).click();
    const got = await ys(page); expect(got).toHaveLength(3); expect(got[1] - got[0]).toBeCloseTo(.02, 2); expect(got[2]).toBeLessThan(.67);
  });
  test('nudge moves all verses in small steps and gives them one height; a height dragged goes for all; a box snaps under the one above', { tag: '@key' }, async ({ page }) => {
    await open(page); const all = () => inApp(page, `piece.score.systems[0][0].ly.map(l => [l.y, l.h])`), name = n => page.locator('.stctx').getByRole('button', { name: n, exact: true });
    await inApp(page, `(piece.score.systems[0][0].ly[2].h = .010, pickSt({ n: 0, si: 0, k: '', j: 0 }), 1)`);
    await name('Nudge').click(); await shot(page, 'nudge'); await name('Move down a little').click(); await name('Move down a little').click(); expect(await all()).toEqual([[.272, .014], [.292, .014], [.312, .01]]);
    await name('Same height').click(); expect(await all()).toEqual([[.272, .014], [.292, .014], [.31, .014]]);
    await name('A little taller').click(); expect(await all()).toEqual([[.271, .016], [.291, .016], [.309, .016]]);
    await page.locator('#score').evaluate(() => document.activeElement?.blur()); await page.keyboard.press('ArrowUp'); expect((await all()).map(l => l[0])).toEqual([.27, .29, .308]);
    await page.keyboard.press('Shift+ArrowDown'); expect(await all()).toEqual([[.271, .014], [.291, .014], [.309, .014]]);
    for (let i = 0; i < 6; i++) await page.locator('#ptUndoBtn').click(); expect((await all())[2]).toEqual([.31, .01]);
    // The bottom handle.
    await inApp(page, `(piece.score.systems = ${V}, stSel = null, pickSt({ n: 0, si: 0, k: '', j: 0 }), 1)`); await spot(page, .5, .29);
    const h = await page.evaluate(() => document.querySelector('.page').offsetHeight), g = await boxOf(page, '.lygrip:not(.top):not(.side)'); await drag(page, g.x + g.width / 2, g.y + g.height / 2, 0, -Math.max(6, .004 * h));
    const hs = (await all()).map(l => l[1]); expect(hs[0]).toBeLessThan(.013); expect(new Set(hs).size).toBe(1);
    // Dragged to 3 px below where it would touch the first.
    await inApp(page, `(piece.score.systems = ${V}, piece.score.systems[0][0].ly.splice(1, 1), stSel = null, pickSt({ n: 0, si: 0, k: '', j: 1 }), 1)`);
    const [x, y] = await spot(page, .6, .317); await drag(page, x, y, 0, -(.31 - .286) * h + 3); expect((await all())[1][0]).toBe(.286);
  });
});

test('a box of words ends at the barline after its last word, by itself', { tag: '@key' }, async ({ page }) => {
  await edit(page, 'lyrics');
  const ends = (lines, snap = true) => inApp(page, `(ls.set('lySnap', ${snap}), (() => {
    const sy = { staves: [{ c: 'tr', p: 'SA', y: .3, h: .05 }], bars: [.1, .3, .5, .7, .9], ly: ${JSON.stringify(lines)} };
    barEnds(sy, 0); const c = cropOf(piece.score, 0); return sy.ly.map(l => r3(lySpan(l, c)[1])); })())`);
  const at = (y, w, more) => ({ y, h: .012, w, ...more });
  // In the middle of a bar; hanging over the barline a little; a held note up to it; past the last bar; set by hand; "Fit to the words".
  expect(await ends([at(.36, [[.12, .2], [.52, .58]]), at(.38, [[.45, .504]]), at(.4, [[.32, .4]], { ext: [.32, .698] }), at(.42, [[.85, .95]]), at(.44, [[.12, .2]], { x1: .22 }), at(.46, [[.12, .2]], { be: 0 })]))
    .toEqual([.7, .5, .7, .958, .22, .208]);
  // Up to the next box in the same row, not into it.
  expect(await ends([at(.36, [[.12, .2]]), at(.36, [[.28, .4]])])).toEqual([.27, .5]);
  expect(await ends([at(.36, [[.12, .2]])], false)).toEqual([.208]);
  // Detect does it, and detecting again keeps an end set by hand.
  await inApp(page, `(ls.set('lySnap', true), piece.score.systems = {}, 1)`); await inApp(page, `detectStaves([0])`);
  const off = () => inApp(page, `piece.score.systems[0].flatMap(sy => lyAll(sy).filter(o => o.l.w && o.l.x1 == null && !sy.bars.some(b => Math.abs(b - lySpan(o.l, cropOf(piece.score, 0))[1]) < .001))).length`);
  expect(await inApp(page, `piece.score.systems[0].flatMap(lyAll).length`)).toBeGreaterThan(3); expect(await off()).toBe(0);
  await inApp(page, `(lyAll(piece.score.systems[0][0])[0].l.x1 = .6, detectStaves([0]))`); expect(await inApp(page, `lyAll(piece.score.systems[0][0])[0].l.x1`)).toBe(.6);
});

test('the notes of a missed staff are not read as words', async ({ page }) => {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`);
  for (const top of [700, 520]) for (let i = 0; i < 5; i++) line(60, top - i * 6, 550, top - i * 6);
  for (let i = 0; i < 4; i++) line(60, 610 - i * 6, 550, 610 - i * 6);
  for (let x = 80; x < 545; x += 14) out.push(`${x} ${x % 4 ? 599 : 593} 8 5 re f`);
  line(60, 496, 60, 700); for (const x of [200, 380, 550]) line(x, 496, x, 700);
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  s += `xref\n0 5\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 5 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  await start(page);
  await page.evaluate(async s => { const blob = new Blob([s], { type: 'application/pdf' }); await PP.idb.put('media', { id: 'm', blob, type: blob.type, size: blob.size, name: 'm.pdf', added: Date.now() }); await PP.idb.put('pieces', { id: 'm-song', title: 'M', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'm', type: blob.type, name: 'm.pdf', points: [] } }); await PP.openPiece('m-song'); }, s);
  await expect(page.locator('#score .page canvas')).toBeVisible(); await inApp(page, `setMode('points', true)`);
  expect(await inApp(page, `imageSystemsOf(0).then(r => r.systems.map(sy => sy.map(s => (s.lyr || []).length)))`)).toEqual([[0, 0]]);
  // Words that ended up on a staff's lines are dropped, unless they were set by hand.
  expect(await inApp(page, `(() => { const l = o => ({ y: .32, h: .01, ...o }), p = [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05, l: [.015, .02], ly: [l(), l({ hand: 1 }), l({ y: .338 })] }], ly: [l({ v: [2] }), l()] }]; dropInStaff(p); return [p[0].staves[0].ly.length, p[0].ly.length]; })()`)).toEqual([2, 1]);
});

test.describe('lyrics position of a point', () => {
  const LY = `{ 0: [{ staves: [{ c: 'tr', p: 'SA', y: .3, h: .05, l: [.015, .02], sk: [.5, 0] }], ly: [{ y: .365, h: .012, w: [[.3, .36], [.4, .5], [.55, .7]] }, { y: .395, h: .012, w: [[.3, .36], [.41, .5], [.55, .7]] }] }] }`;
  const open = async page => {
    await edit(page, 'point');
    await inApp(page, `(piece.score.systems = ${LY}, piece.score.points = [{ id: 'a', page: 0, pt: [.42, .325] }, { id: 'b', page: 0, pt: [.56, .325] }], piece.anchors = [{ t: 0, page: 0, pt: [.42, .325], pid: 'a' }, { t: 5000, page: 0, pt: [.56, .325], pid: 'b' }], ls.set('ptPreview', true), selPoint = 0, renderDots(), 1)`);
    await spot(page, .42, .37); await expect(page.locator('.lxgrip')).toHaveCount(2);
  };
  const tips = page => inApp(page, `[...scoreEl.querySelectorAll('.lxgrip')].map(e => +(parseFloat(e.style.left) / 100).toFixed(3))`);
  const lx = page => inApp(page, `points().map(q => q.lx || null)`);
  const grip = async (page, i) => { const b = await boxOf(page, '.lxgrip', i); return [b.x + 14, b.y + b.height / 2]; };
  test('dragged sideways, for this point and line only; practice points there', { tag: '@key' }, async ({ page }) => {
    await open(page); expect(await tips(page)).toEqual([.4, .41]);
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth);
    await drag(page, ...await grip(page, 0), .05 * w, 30); await shot(page, 'lyrics-position');
    const [x, y] = await tips(page); expect(x).toBeCloseTo(.45, 2); expect(y).toBe(.41);
    expect(await lx(page)).toEqual([[[.371, x]], null]);
    // What practice shows, and what goes into a file.
    const bands = t => inApp(page, `lyricBands(piece.anchors[${t}], piece.score, 0, null, { mix: true, part: '' }).map(b => b.x)`);
    expect(await bands(0)).toEqual([x]); expect(await bands(1)).toEqual([.55]);
    expect(await inApp(page, `PPF.mapJSON(piece).score?.points?.[0].lx ?? PPF.mapJSON(piece).alt.score.points[0].lx`)).toEqual([[.371, x]]);
    await page.locator('#ptUndoBtn').click(); expect(await tips(page)).toEqual([.4, .41]);
    await page.locator('#ptRedoBtn').click(); expect(await tips(page)).toEqual([x, .41]);
    // Not past the ends of the box.
    await drag(page, ...await grip(page, 1), -.4 * w); expect((await tips(page))[1]).toBeCloseTo(.292, 2);
    // A tap: back to the automatic place.
    await page.waitForTimeout(450); await page.mouse.click(...await grip(page, 0)); await page.getByRole('menuitem', { name: 'Automatic position' }).click();
    expect((await tips(page))[0]).toBe(.4); expect((await lx(page))[0]).toHaveLength(1); expect(await inApp(page, 'points().length')).toBe(2);
  });
  test('a handle is never under the number of its point', async ({ page }) => {
    await open(page); await inApp(page, `(points()[0].pt = [.42, .371], renderDots(), 1)`);
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth), [x, y] = await grip(page, 0);
    expect(await page.evaluate(([a, b]) => document.elementFromPoint(a, b).className, [x, y])).toContain('lxgrip');
    await drag(page, x, y, .04 * w); expect((await tips(page))[0]).toBeCloseTo(.44, 2); expect(await inApp(page, `points()[0].pt`)).toEqual([.42, .371]);
  });
  test('stays while the point is nudged, and goes when it moves to another word', async ({ page }) => {
    await open(page); await inApp(page, `(points()[0].lx = [[.371, .45]], renderDots(), 1)`);
    const w = await page.evaluate(() => document.querySelector('.page').offsetWidth);
    const num = async () => { const b = await boxOf(page, '.pnum'); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await drag(page, ...await num(), .02 * w); expect((await tips(page))[0]).toBe(.45);
    await drag(page, ...await num(), -.12 * w); expect(await lx(page)).toEqual([null, null]); expect((await tips(page))[0]).toBe(.3);
  });
});
