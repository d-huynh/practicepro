// Fill from PDF (src/app/23l-fill-text.ts): sections, words and bar numbers of the score go into the text.
import { test, expect, start, inApp, stored, openSong, EXAMPLE } from './helpers.mjs';

// Three systems of two staves with three bars each. Two verses in the first (their pickup-free lines start in bars 1 and 3), a
// chorus from bar 4 with words for everyone, and for T+B alone in the last system.
function pdf(words = true) {
  const out = ['0 g 0 G 0.7 w'], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`), text = (x, y, s) => out.push(`BT /F1 11 Tf ${x} ${y} Td (${s}) Tj ET`);
  const row = (y, l) => l.forEach(([x, s]) => text(x, y, s));
  [720, 480, 240].forEach((top, k) => {
    const low = top - 90;
    for (const y of [top, low]) for (let i = 0; i < 5; i++) line(60, y - i * 6, 550, y - i * 6);
    line(60, low - 24, 60, top); for (const x of words ? [220, 390, 550] : [220 + k * 15, 390 + k * 15, 550]) line(x, low - 24, x, top);
    if (!words) return;
    if (k === 0) { row(top - 45, [[80, '1.'], [92, 'Morning'], [150, 'breaks'], [235, 'above'], [300, 'us,'], [405, 'birds'], [450, 'are'], [490, 'singing.']]); row(top - 58, [[80, '2.'], [92, 'Evening'], [150, 'falls'], [235, 'around'], [300, 'us,'], [405, 'stars'], [450, 'are'], [490, 'shining.']]); }
    if (k === 1) row(top - 45, [[85, 'Sing'], [150, 'out'], [235, 'you'], [300, 'people!'], [405, 'Sing'], [450, 'to'], [490, 'me.']]);
    if (k === 2) { row(top - 45, [[85, 'Ring'], [150, 'bells'], [235, 'of'], [300, 'gladness.']]); row(low - 45, [[235, 'Gloria'], [300, 'forever!']]); }
  });
  const body = out.join('\n'), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
// The song with its PDF in the main view, detected, with "Verse" on bar 1 and "Chorus" on bar 4 (sections), 2 s a bar: points on
// bars 1 and 7 have a time.
async function open(page, { text = null, words = true, sections = true, more = {}, textFirst = true } = {}) {
  await start(page); const ex = await stored(page, EXAMPLE);
  await page.evaluate(async s => { const blob = new Blob([s], { type: 'application/pdf' }); await PP.idb.put('media', { id: 'ft', blob, type: blob.type, size: blob.size, name: 'v.pdf', added: Date.now() }); PP.ls.set('myPart', 'S'); }, pdf(words));
  await openSong(page, { id: 'ft-song', title: 'Fill', part: '', created: 1, updated: 1, layoutChosen: true, tracks: ex.tracks, mapTrack: ex.mapTrack, anchors: [], score: { kind: 'pdf', id: 'ft', type: 'application/pdf', name: 'v.pdf', points: [] }, ...(text != null && { split: true, alt: { score: { kind: 'lyrics', text, breaks: [], ...more.score }, anchors: more.anchors || [] } }) });
  await expect(page.locator('#score .page canvas')).toBeVisible();
  await inApp(page, `setMode('points', true)`); await inApp(page, 'detectStaves([0])');
  await inApp(page, `(() => {
    const sc = piece.score, sys = sc.systems[0]; if (${sections}) { sys[0].mt = [{ i: 0, s: 'Verse' }]; sys[1].mt = [{ i: 0, s: 'Chorus' }]; }
    const pt = (sy, i) => [sy.bars[i] + 0.012, (sysTop(sy) + sysBot(sy)) / 2]; sc.points = [{ id: 'p1', page: 0, pt: pt(sys[0], 0) }, { id: 'p7', page: 0, pt: pt(sys[2], 0) }];
    piece.anchors = [{ t: 0, page: 0, pt: sc.points[0].pt, pid: 'p1' }, { t: 12000, page: 0, pt: sc.points[1].pt, pid: 'p7' }]; deriveLinked(); return savePiece();
  })()`);
  if (text != null && textFirst) { await inApp(page, `(editOtherView(), 0)`); await expect(page.locator('#score.lyrics.editing')).toBeVisible(); }
}
const fill = async (page, name) => { await expect(page.locator('.fillrows')).toBeVisible(); await page.locator('#sheet').getByRole('button', { name }).click(); await expect(page.locator('#sheet')).toBeHidden(); };
const textOf = page => inApp(page, 'viewsOf(piece).lv?.score.text ?? null');
const WHOLE = `[Verse 1]
[#1] Morning breaks [#2] above us,
[#3] birds are singing.

[Chorus]
[#4] Sing out [#5] you people!
[#6] Sing to me.
[S+A] [#7] Ring bells [#8] of gladness.
[T+B] [#8] Gloria forever!

[Verse 2]
[#1] Evening falls [#2] around us,
[#3] stars are shining.

[Chorus]`;

test('an empty text is filled with sections, words and bar numbers, and Undo empties it', async ({ page }) => {
  await open(page, { text: '' });
  await expect(page.locator('#txFillBtn')).toHaveText('Fill from PDF'); await page.locator('#txFillBtn').click();
  await expect(page.locator('.fillrow.label').first()).toHaveText('Verse 1'); expect(await textOf(page)).toBe('');
  await fill(page, 'Fill in the text'); expect(await textOf(page)).toBe(WHOLE);
  // The bars' times show, also on the repeated chorus; none is stored.
  const times = () => page.locator('#score .gtime').allTextContents();
  expect((await times()).slice(0, 6)).toEqual(['0:00', '~0:04', '~0:06', '~0:10', '0:12', '~0:14']);
  expect(await inApp(page, 'ownOnly(piece.anchors).length')).toBe(0);
  await inApp(page, '(undo(), 0)'); expect(await textOf(page)).toBe('');
});
test('without a text, the menu over the PDF makes one; its Undo takes it away', async ({ page }) => {
  await open(page); await page.locator('#ptMoreBtn').click(); await page.getByText('Fill the text from the PDF…').click();
  await fill(page, 'Fill in the text'); expect(await textOf(page)).toBe(WHOLE); await expect(page.locator('#comp')).toContainText('around us,');
  await page.locator('#ptUndoBtn').click(); await expect.poll(() => textOf(page)).toBe(null);
});
test('in practice a filled line lights up and plays from its bar', async ({ page }) => {
  await open(page, { text: '' }); await page.locator('#txFillBtn').click(); await fill(page, 'Fill in the text');
  await page.locator('#editBtn').click(); await inApp(page, '(seekTo(6500), 0)');
  await expect(page.locator('#score .seg.cur')).toHaveText(/Sing out you people!/);
  await page.locator('#score .seg', { hasText: 'birds are singing.' }).click();
  await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(3900); expect(await inApp(page, 'nowMs()')).toBeLessThan(6000); await inApp(page, 'audio.pause()');
});
const OWN = `Morning breaks above us
birds are singin'
Sing out, you people
sing to me
[TB] Gloria for ever
Something else entirely

Evening falls around us, stars are shining`;
test('words from somewhere else stay, and get bar numbers and missing sections', async ({ page }) => {
  // A soft break, a time of its own and a point picked by hand stay on their lines.
  await open(page, { text: OWN, more: { score: { breaks: [[0, 15]], links: [{ line: 3, ch: 0, point: 2 }] }, anchors: [{ t: 9000, line: 2, ch: 0 }] } });
  await expect(page.locator('#txFillBtn span')).toBeHidden(); await page.locator('#txFillBtn').click();
  await expect(page.locator('.fillrow.none')).toHaveCount(1); await expect(page.locator('.fillrow.none')).toContainText('Something else entirely');
  await page.locator('.fillrow.none input').fill('9'); await fill(page, 'Add bar numbers');
  expect(await textOf(page)).toBe(`[Verse 1]
[#1] Morning breaks [#2] above us
[#3] birds are singin'

[Chorus]
[#4] Sing out, [#5] you people
[#6] sing to me
[TB] [#8] Gloria for ever
[#9] Something else entirely

[Verse 2]
[#1] Evening falls [#2] around us, [#3] stars are shining`);
  expect(await inApp(page, `model.lineSegs[1].map(s => s.text)`)).toEqual(['Morning breaks', 'above us']);
  expect(await inApp(page, `ownOnly(piece.anchors).filter(a => !a.auto).map(a => [a.t, a.line])`)).toEqual([[9000, 5]]);
  expect(await inApp(page, `linkMaps(viewsOf(piece).sv, piece.score, model).segPt[model.lineSegs[6][0].index]`)).toBe(1);
  await inApp(page, '(undo(), 0)'); expect(await textOf(page)).toBe(OWN);
  expect(await inApp(page, `ownOnly(piece.anchors).filter(a => !a.auto).map(a => [a.t, a.line])`)).toEqual([[9000, 2]]);
});
test('a second time adds nothing, and numbers typed by hand stay', async ({ page }) => {
  await open(page, { text: WHOLE.replace('[#3] birds', '[#2] birds') }); await page.locator('#txFillBtn').click();
  await expect(page.locator('.fillrow.had')).toHaveCount(8); await expect(page.locator('.fillrow.add')).toHaveCount(0);
  await expect(page.locator('#sheet .btn.primary')).toHaveCount(0);
});
test('a PDF without words gives the sections, and matches those of a text by name', async ({ page }) => {
  await open(page, { text: '', words: false }); await page.locator('#txFillBtn').click(); await expect(page.locator('#sheet')).toContainText('holds no lyrics as text');
  await fill(page, 'Fill in the text'); expect(await textOf(page)).toBe('[Verse]\n[#1]\n\n[Chorus]\n[#4]');
  await open(page, { text: '[Verse]\none\ntwo\n\n[Chorus]\nthree', words: false }); await page.locator('#txFillBtn').click();
  await fill(page, 'Add bar numbers'); expect(await textOf(page)).toBe('[Verse]\n[#1] one\ntwo\n\n[Chorus]\n[#4] three');
});
test('a text with only the first numbers gets the ones inside its lines', async ({ page }) => {
  const first = WHOLE.replace(/(\S) \[#\d+\](?= [a-z])/g, '$1'); expect(first).toContain('[#1] Morning breaks above us,');
  await open(page, { text: first }); await page.locator('#txFillBtn').click(); await expect(page.locator('.fillrow .bn')).toHaveCount(4);
  await fill(page, 'Add bar numbers'); expect(await textOf(page)).toBe(WHOLE);
});
test('a number stands where its bar begins: after a pickup, inside a word, in a text written differently', async ({ page }) => {
  await open(page, { text: '' });
  const got = await inApp(page, `(() => {
    const w = (s, ...b) => ({ s, at: 0, sys: 0, k: b[0][1], dash: false, bars: b.map(([c, k]) => ({ c, k })) }), num = k => k;
    // "low." ends in the bar that "O" and "re" are sung in, too.
    const ws = [w('low.', [0, 4]), w('O', [0, 4]), w('rejoice,', [0, 4], [2, 5]), w('Alleluia', [0, 6], [2, 7], [4, 8]), w('men.', [0, 8])];
    const put = (text, a, e) => withMarks({ kind: 'line', text, state: 'sure', from: 0, ...(m => ({ marks: m, bar: m[0].n }))(placeMarks(text, 0, ws, a, e - 1, barStarts(ws, a, e), num)) });
    return [put('O rejoice, Alleluia men.', 1, 5), put('oh, Rejoyce! “Aleluia” men', 1, 5), put('men', 4, 5), put('Alleluia', 3, 4)];
  })()`);
  expect(got).toEqual(['O re[#5]joice, [#6] Al[#7]le[#8]luia men.', 'oh, Re[#5]joyce! [#6] “A[#7]le[#8]luia” men', '[#8] men', '[#6] Al[#7]le[#8]luia']);
  expect(await inApp(page, `(() => { const ws = ['proclaim', 'with', 'thangelic', 'host'], at = Int32Array.from(ws.flatMap((w, i) => Array(w.length).fill(i))), f = findLine('withangelichost', ws.join(''), at)[0]; return [f.w0, f.w1]; })()`)).toEqual([1, 3]);
  // The first number in the line gives it its time; a number in front of the words comes first.
  expect(await inApp(page, `lineBarNums(lyricModel({ text: 'The [#5] first No[#6]el\\n[#7] the [#8] angels', breaks: [] })).map(b => b.n)`)).toEqual([5, 7]);
});
test('in practice the margin shows the bars of a line, and the words stay whole', async ({ page }) => {
  await open(page, { text: '[#1] Morning bre[#2]aks above [#3] us\n[#5] and [#7] on' }); await page.locator('#editBtn').click();
  await expect(page.locator('#score .barm')).toHaveText(['1–3', '5 7']); await expect(page.locator('#score .seg').first()).toHaveText('Morning breaks above us');
  await page.setViewportSize({ width: 390, height: 800 }); await inApp(page, `(piece.score.text = piece.score.text.replace("[#5] and [#7]", "[#107] and [#108]"), model = lyricModel(piece.score), renderLyrics(), 0)`);
  await expect(page.locator("#score .barm").nth(1)).toHaveText("107–108"); expect(await page.locator("#score .barm").evaluateAll(l => Math.min(...l.map(x => x.getBoundingClientRect().left)))).toBeGreaterThanOrEqual(0);
});
test('in the preview of the text editor a line plays from its bar and lights up, as in practice', async ({ page }) => {
  await open(page, { text: '' }); await page.locator('#txFillBtn').click(); await fill(page, 'Fill in the text');
  await page.locator('#txPrevBtn').click(); await page.locator('#score .seg', { hasText: 'birds are singing.' }).click();
  await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(3900); expect(await inApp(page, 'nowMs()')).toBeLessThan(6000);
  await expect(page.locator('#score .seg.cur')).toHaveText(/birds are singing./); await inApp(page, 'audio.pause()');
  expect(await inApp(page, 'ownOnly(piece.anchors).length')).toBe(0);
});
test('a tap on a line plays from its bar also when bars and lines do not light up by bars', async ({ page }) => {
  await open(page, { text: '' }); await page.locator('#txFillBtn').click(); await fill(page, 'Fill in the text');
  await page.evaluate(() => { PP.ls.set('barLit', false); PP.ls.set('barScroll', false); }); await page.locator('#editBtn').click();
  await page.locator('#score .seg', { hasText: 'birds are singing.' }).click();
  await expect.poll(() => inApp(page, 'nowMs()')).toBeGreaterThan(3900); expect(await inApp(page, 'nowMs()')).toBeLessThan(6000); await inApp(page, 'audio.pause()');
});
