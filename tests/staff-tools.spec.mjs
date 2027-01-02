// Points at system starts, two staves as a piano staff and a big box as two staves, unusual systems, 8va lines above a piano
// and lyrics boxes of one height. On scores drawn here: a sung staff with words above a piano (two staves), in two systems.
import { test, expect, start, inApp } from './helpers.mjs';

// outlines: the words are shapes, so they are found in the picture of the page. The words of the second system have no tails.
function pdf({ outlines = false, words = 1, systems = 2, octave = true } = {}) {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`);
  const text = (x, y, s, size = 11) => outlines ? [...s].forEach((c, i) => out.push(`${x + i * 5.5} ${y - (/[gpy]/.test(c) ? 2.5 : 0)} 4.4 ${(/[a-z]/.test(c) && !/[dhklt]/.test(c) ? 5.5 : 8) + (/[gpy]/.test(c) ? 2.5 : 0)} re ${x + i * 5.5 + 1} ${y + 1} 2.4 3 re f*`)) : out.push(`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`);
  for (let k = 0; k < systems; k++) {
    const top = 720 - k * 330, tops = [top, top - 100, top - 170];
    for (const y of tops) for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    line(60, tops[2] - 24, 60, top); for (const x of [200, 380, 550]) { line(x, top - 24, x, top); line(x, tops[2] - 24, x, tops[1]); }
    for (let j = 0; j < words; j++) (k ? ['no', 'one', 'can', 'see', 'us', 'now', 'or', 'ever'] : ['Sing', 'happy', 'days', 'light', 'they', 'day', 'my', 'glory']).forEach((w, i) => text(85 + i * 57, top - 46 - j * 14, w));
    if (octave) { text(85, tops[1] + 12, '8va'); for (let x = 110; x < 545; x += 8) line(x, tops[1] + 15, x + 4, tops[1] + 15); }
  }
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 6\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, data, tab = 'systems') {
  await start(page);
  await page.evaluate(async s => { const blob = new Blob([s], { type: 'application/pdf' }); await PP.idb.put('media', { id: 'm', blob, type: blob.type, size: blob.size, name: 'm.pdf', added: Date.now() }); await PP.idb.put('pieces', { id: 'm-song', title: 'M', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'm', type: blob.type, name: 'm.pdf', points: [] } }); await PP.openPiece('m-song'); }, data);
  await expect(page.locator('#score .page canvas')).toBeVisible(); await inApp(page, `setMode('sync', true)`);
  await inApp(page, `detectStaves([0])`); await inApp(page, `setTab('${tab}')`);
}
const kinds = page => inApp(page, `(piece.score.systems[0] || []).map(sy => sy.staves.map(s => staffKind(s) + ':' + (s.p || '')).join(' '))`);
const tool = (page, name) => page.locator('.stctx .btn', { hasText: name });
const Y = y => (792 - y) / 792;

for (const outlines of [false, true]) test(`8va above a piano is not the singers', and boxes of words are equally high (${outlines ? 'from the picture' : 'from the PDF'})`, async ({ page }) => {
  await open(page, pdf({ outlines }));
  const r = await inApp(page, `piece.score.systems[0].map(sy => ({ ly: lyAll(sy).map(o => [o.k, o.l.h]), piano: sy.staves[1].y }))`);
  expect(r).toHaveLength(2);
  r.forEach((sy, k) => { expect(sy.ly).toHaveLength(1); expect(sy.piano).toBeLessThan(Y(720 - k * 330 - 100 + 20)); });
  if (!outlines) expect(Math.abs(r[0].ly[0][1] - r[1].ly[0][1])).toBeLessThan(.0015);
});
test('a line that came out low, or as two thin ones, gets the height of the others', async ({ page }) => {
  await start(page);
  // Five lines of letters 10 rows high on a page 200 wide; the fourth was found without its upper half, the fifth in two halves.
  const r = await inApp(page, `(() => { const w = 200, dark = new Uint8Array(w * 700), sys = [];
    for (let k = 0; k < 5; k++) { const y = 50 + k * 100; for (let q = y; q < y + 10; q++) for (let x = 20; x < 180; x += 4) dark[q * w + x] = 1; sys.push([{ b: y - 20, t: y - 44, sp: 6, lyr: [{ a: y - 2, e: y + 12, w: [[20, 176]] }] }]); }
    Object.assign(sys[3][0].lyr[0], { a: 355 }); sys[4][0].lyr = [{ a: 448, e: 454, w: [[20, 80]] }, { a: 455, e: 462, w: [[20, 176]] }];
    evenLines(sys, dark, w); return sys.map(s => s[0].lyr.map(l => [l.a, l.e])); })()`);
  expect(r).toEqual([48, 148, 248, 348, 448].map(a => [[a, a + 14]]));
});
test('points at system starts sit in the middle of the sung staves', { tag: '@key' }, async ({ page }) => {
  await open(page, pdf(), 'point');
  await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .1, h: .08, l: [.02, .03] }, { c: 'ba', p: 'TB', y: .2, h: .08, l: [.02, .03] }, { c: 'pf', p: '', y: .3, h: .1, l: [.02, .06] }] }, { staves: [{ c: 'pf', p: '', y: .6, h: .1, l: [.02, .06] }] }] }, 1)`);
  await inApp(page, `addSystemPoints([0])`);
  expect(await inApp(page, `points().map(q => q.pt[1])`)).toEqual([.185, .65]);
  await inApp(page, `addSystemPoints([0])`); expect(await inApp(page, `points().length`)).toBe(2);
});
test('split a box over two staves, in all systems like it, and join them again; detecting again keeps it', { tag: '@key' }, async ({ page }) => {
  await open(page, pdf()); const was = await kinds(page); expect(was).toEqual(Array(2).fill('tr:SATB pf:'));
  await inApp(page, `pickSt({ n: 0, si: 0, k: 1 })`); await tool(page, 'Split in two').click();
  await page.getByRole('menuitem', { name: 'All 2 systems like this one' }).click();
  await expect.poll(() => kinds(page)).toEqual(Array(2).fill('tr:SATB tr: ba:'));
  // Each half has its own five lines, and they end between them.
  const st = await inApp(page, `piece.score.systems[0][0].staves.map(s => [...staffLines(s), s.y + s.h])`);
  expect(Math.abs(st[1][0] - Y(620))).toBeLessThan(.002); expect(Math.abs(st[2][0] - Y(550))).toBeLessThan(.002); expect(st[1][2]).toBeGreaterThan(Y(596)); expect(st[1][2]).toBeLessThan(Y(550));
  for (const again of [`detectStaves([0])`, `redetectSystem(0, 1)`]) { await inApp(page, again); expect(await kinds(page)).toEqual(Array(2).fill('tr:SATB tr: ba:')); expect(await inApp(page, `piece.score.systems[0].map(sy => lyAll(sy).map(o => o.k))`)).toEqual([[''], ['']]); }
  await inApp(page, `pickSt({ n: 0, si: 0, k: 2 })`);
  await inApp(page, `arrangeStaves('merge', 0, 0, 2, false)`); expect(await kinds(page)).toEqual(['tr:SATB pf:', 'tr:SATB tr: ba:']);
  await page.locator('#ptUndoBtn').click(); expect(await kinds(page)).toEqual(Array(2).fill('tr:SATB tr: ba:'));
});
test('S+A and T+B become a piano staff, and back', async ({ page }) => {
  await open(page, pdf());
  await inApp(page, `(piece.score.systems = { 0: [{ staves: [{ c: 'tr', p: 'SA', y: .1, h: .08, l: [.02, .03], ly: [{ y: .16, h: .012, hand: 1 }] }, { c: 'ba', p: 'TB', y: .18, h: .08, l: [.02, .03] }] }] }, pickSt({ n: 0, si: 0, k: 0 }), 1)`);
  await tool(page, 'Piano staff').click(); expect(await kinds(page)).toEqual(['pf:']);
  const s = await inApp(page, `piece.score.systems[0][0].staves[0]`); expect([s.y, s.h, s.ly.length]).toEqual([.1, .16, 1]);
  await tool(page, 'Split in two').click(); await expect.poll(() => kinds(page)).toEqual(['tr:SA ba:TB']);
  expect(await inApp(page, `PPF.mapJSON(piece).score.systems[0][0].gr`)).toBe(1);
});
test('three staves with words under each are voices, not a piano', async ({ page }) => {
  await start(page);
  const g = l => inApp(page, `guessStaves(${JSON.stringify(l.map(n => ({ lyr: n ? [{ w: Array(n).fill([0, 1]) }] : undefined })))}).map(x => x[0] + x[1]).join(' ')`);
  expect(await g([5, 5, 5])).toBe('trS trA baB'); expect(await g([5, 0, 0])).toBe('trSATB pf'); expect(await g([5, 5, 0])).toBe('trSATB pf');
});
test('unusual systems are listed and marked until they are right', { tag: '@key' }, async ({ page }) => {
  await open(page, pdf({ systems: 1 }));
  const L = `{ y: %, h: .01 }`, sys = (y, n, kinds = 'SATB') => `{ staves: [${[...kinds].map((p, i) => `{ c: 'tr', p: '${p}', y: ${(y + i * .03).toFixed(3)}, h: .03, l: [.005, .012]${i < n ? `, ly: [{ y: ${(y + i * .03 + .02).toFixed(3)}, h: .008 }]` : ''} }`).join()}] }`;
  await inApp(page, `(piece.score.systems = { 0: [${[sys(.02, 4), sys(.16, 4), sys(.3, 3), sys(.44, 0), sys(.58, 3, 'SAT'), sys(.7, 4), sys(.84, 4)].join()}] }, piece.score.systems[0][5].staves[0].ly.unshift({ y: .702, h: .003 }), renderStaves(), 1)`);
  const list = () => inApp(page, `oddSystems().map(o => o.si + ' ' + o.why.join())`);
  const all = ['2 No lyrics for B', '3 No lyrics', '4 3 staves, usually 4', '5 2 lines of lyrics for S']; expect(await list()).toEqual(all);
  await expect(page.locator('.syodd')).toHaveCount(4); await expect(page.locator('#syOddBtn')).toHaveText(/4/);
  await page.locator('#syOddBtn').click(); await expect(page.locator('#toolMenu .oddrow')).toHaveCount(4); await page.locator('#toolMenu .oddrow').nth(2).click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/unusual-systems.png` });
  await page.locator('.syoddlbl[data-s="4"]').click(); await page.getByRole('menuitem', { name: 'It’s right' }).click();
  expect(await list()).toEqual(all.filter(x => x[0] !== '4')); await expect(page.locator('.syodd')).toHaveCount(3);
  // Something else about it: it is back. Lines numbered as verses: checked.
  await inApp(page, `(editStaff(0, 4, (st, sy) => { st.forEach(s => delete s.ly); }), 1)`); expect(await list()).toContain('4 3 staves, usually 4,No lyrics');
  await inApp(page, `(editStaff(0, 5, st => st[0].ly.forEach((l, i) => { l.v = [i + 1]; })), 1)`); expect((await list()).some(x => x[0] === '5')).toBe(false);
  // The highlight can be switched off, and only the tabs that show the staves have it.
  await inApp(page, `(ls.set('show.systems.odd', false), ls.set('show.lyrics.odd', false), renderStaves(), 1)`); await expect(page.locator('.syodd')).toHaveCount(0); await expect(page.locator('#syOddBtn')).toBeVisible();
  await inApp(page, `setTab('bar')`); await expect(page.locator('#syOddBtn')).toBeHidden();
});

// Systems of two staves with words between: the first with its line at the left end and its clefs, the others cut off on the
// left as on a bad scan, each staff on its own.
function cutOff(rest = 4) {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`), text = (x, y, s) => out.push(`BT /F1 11 Tf ${x} ${y} Td (${s}) Tj ET`);
  const curve = (w, x, y, ...p) => out.push(`${w} w ${x} ${y} m ` + p.map(q => q.join(' ') + ' c').join(' ') + ' S 0.7 w');
  for (let k = 0; k < 2 + rest; k++) {
    const y = 740 - k * 85 - (k > 1 ? 15 : 0); for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    for (const x of [200, 380, 550]) line(x, y - 24, x, y);
    if (k % 2 === 0) ['Sing', 'happy', 'days', 'light', 'they', 'day', 'my', 'glory'].forEach((w, i) => text(85 + i * 57, y - 48, w));
  }
  line(60, 740 - 85 - 24, 60, 740);
  curve(2.6, 70, 734, [70, 750, 78, 750, 77, 738], [76, 726, 65, 730, 66, 720], [67, 712, 81, 714, 79, 722], [77, 730, 69, 724, 73, 720]); out.push('2.2 w 74 744 m 75 706 l S 0.7 w');
  const b = 655; out.push(`${68} ${b - 9} 5 6 re f`); curve(2.2, 69, b - 3, [70, b + 2, 80, b + 2, 80, b - 6], [80, b - 12, 74, b - 16, 69, b - 18]);
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 6\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
const list = page => inApp(page, `oddSystems().map(o => o.si + ' ' + o.why.join())`);
test('staves without a clef are in the list, and put together they are systems like the first, also after detecting again', { tag: '@key' }, async ({ page }) => {
  await open(page, cutOff());
  expect(await kinds(page)).toEqual(['tr:SA ba:TB', ...Array(4).fill('tr:SATB')]);
  expect(await list(page)).toEqual([1, 2, 3, 4].map(i => expect.stringContaining(i + ' 1 staff, usually 2,Clef unclear')));
  await inApp(page, `pickSt({ n: 0, si: 2, k: 0 })`); await tool(page, 'Group').click();
  await expect(page.getByRole('menuitem')).toHaveText(['With the staff below', 'With the staff above', 'With the staff above, in all 2 places like this']);
  await page.getByRole('menuitem', { name: 'in all 2 places' }).click();
  const whole = Array(3).fill('tr:SA ba:TB'), words = () => inApp(page, `piece.score.systems[0].map(sy => lyAll(sy).map(o => o.k).join() + '|' + sy.bars.length)`);
  await expect.poll(() => kinds(page)).toEqual(whole); expect(await list(page)).toEqual([]); const was = await words(); expect(new Set(was).size).toBe(1);
  for (const again of [`detectStaves([0])`, `redetectSystem(0, 1)`]) { await inApp(page, again); expect(await kinds(page)).toEqual(whole); expect(await list(page)).toEqual([]); expect(await words()).toEqual(was); }
  expect(await inApp(page, `PPF.mapJSON(piece).score.systems[0].map(sy => sy.jn || 0)`)).toEqual([0, 1, 1]);
});
test('grouping from the warning, one place only; a clef set by hand is no longer unclear', async ({ page }) => {
  await open(page, cutOff(3));
  await page.locator('.syoddlbl[data-s="1"]').click(); await page.getByRole('menuitem', { name: 'Group with other staves…' }).click();
  await page.getByRole('menuitem', { name: 'With the staff below', exact: true }).click();
  await expect.poll(() => kinds(page)).toEqual(['tr:SA ba:TB', 'tr:SA ba:TB', 'tr:SATB']);
  expect(await list(page)).toEqual([expect.stringContaining('2 1 staff, usually 2,Clef unclear')]);
  await inApp(page, `staffSheet(0, 2, 0)`); await page.locator('#sheet').getByRole('radio', { name: 'Bass clef' }).or(page.locator('#sheet').getByRole('button', { name: 'Bass clef' })).first().click();
  expect((await list(page)).join()).not.toContain('Clef'); await inApp(page, `closeSheet()`); await inApp(page, `detectStaves([0])`);
  expect((await kinds(page))[2]).toBe('ba:SATB'); expect((await list(page)).join()).not.toContain('Clef');
});
