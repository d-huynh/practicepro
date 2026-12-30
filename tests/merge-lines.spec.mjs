// Text editor: identical lines of several voices become one.
import { test, expect, start, inApp, openSong, stored, song, EXAMPLE } from './helpers.mjs';

const HERO = `[Verse 1]
[A] Another [#15] hero, another [#16] mindless crime.
[B] [#14] oh [#15] nah[#16]n nah[#18]n Now [#19] hold the line.
[S] [#15] nun nun nun nun nun nun nun nun [#16] nun nun nun nun nun nun nun
[T] another [#15] hero another [#16] mindless crime
[S+A+T+B] The show`;
async function edit(page, text, anchors = [], more = {}) {
  await start(page); await openSong(page, song({ score: { kind: 'lyrics', text, breaks: more.breaks || [], ...(more.links ? { links: more.links } : {}) }, anchors, ...more.song }));
  await page.locator('#editBtn').click();
  await expect(page.locator('#score')).toHaveAttribute('contenteditable', 'true');
}
const piece = page => stored(page, 'test-song');
const text = async page => (await piece(page)).score.text;
const offers = page => inApp(page, 'mergeGroups(model).map(g => g.label + ":" + g.rows.map(r => r.lines[0]).join())');
const times = l => l.map(({ t, line, parts }) => [t, line, parts || '']);

test('Alto and Tenor with the same line: one tap, Undo splits them again', { tag: '@key' }, async ({ page }) => {
  await edit(page, HERO, [{ t: 1000, line: 1, ch: 4 }, { t: 9000, line: 5, ch: 10 }]);
  const b = page.locator('#score .mrg button').first(); await expect(b).toHaveText('Merge A+T'); await expect(page.locator('#score .mrg')).toHaveCount(1);
  await b.click();
  const want = HERO.replace('[A] ', '[A+T] ').replace('[T] another [#15] hero another [#16] mindless crime\n', '');
  await expect.poll(() => text(page)).toBe(want);
  expect(times((await piece(page)).anchors)).toEqual([[1000, 1, ''], [9000, 4, '']]);
  await expect(page.locator('#score .mrg')).toHaveCount(0);
  await inApp(page, '(undo(), 0)');
  await expect.poll(() => text(page)).toBe(HERO);
  expect(times((await piece(page)).anchors)).toEqual([[1000, 1, ''], [9000, 5, '']]);
});

test('what is offered and what is not', async ({ page }) => {
  await edit(page, 'x');
  const of = (t, an = []) => page.evaluate(([x, a]) => window.__pp(`((x, a) => mergeGroups(lyricModel({ text: x, breaks: [] }), a).map(g => g.label + ':' + g.rows.map(r => r.lines[0]).join()))(${JSON.stringify(x)}, ${JSON.stringify(a)})`), [t, an]);
  expect(await of('[S] Come [#3] in\n[A] Come [#4] in')).toEqual([]);          // other bars
  expect(await of('[S] Come [#3] in\n[A] [#3] Come in')).toEqual([]);          // the bar starts at another word
  expect(await of('[S] Come in\n[S] Come in')).toEqual([]);                    // the same voice again
  expect(await of('[S] Come in\n\n[A] Come in')).toEqual([]);                  // another block
  expect(await of('[S] Come in\n[S] now\n[A] now\n[A] Come in')).toEqual([]);   // not the same place in each voice
  expect(await of('[S] One\n[S] Two\n[A] One\n[A] Two')).toEqual(['S+A:0,2', 'S+A:1,3']);
  expect(await of('[S] One\n[A] one!\n[T] ONE\n[B] One')).toEqual(['All:0,1,2,3']);
  expect(await of('[S1] One\n[S2] One\n[A] One')).toEqual(['S1+S2+A:0,1,2']);
  expect(await of('[S] One\n[A] One', [{ t: 1000, line: 0, ch: 4 }, { t: 6000, line: 1, ch: 4 }])).toEqual([]);   // sung one after the other
  expect(await of('[S] One [mf] two\n[A] One two')).toEqual([]);               // nothing gets lost
});

test('all of the song at once; voices of other lines stay', async ({ page }) => {
  await edit(page, '[Verse 1]\n[S] One\n[A] One\n[T] low\n[B] low\n[S] end\n\n[Verse 2]\nUno\nUno due\nbasso\nbassi\nfine');
  await expect(page.locator('#score .mrg')).toHaveCount(2);
  await inApp(page, '(mergeTap(), 0)');
  await expect.poll(() => text(page)).toBe('[Verse 1]\n[S+A] One\n[T+B] low\n[S] end\n\n[Verse 2]\n[S] Uno\n[A] Uno due\n[T] basso\n[B] bassi\n[S] fine');
});

test('voice labels on their own lines go with their last line', async ({ page }) => {
  await edit(page, '[A]\nCome in |\nnow\n[T]\nCome in |\nnow\n[B]\nboom');
  await page.locator('#score .mrg button').first().click();
  await expect.poll(() => text(page)).toBe('[A+T] Come in |\nnow\n[B]\nboom');
});

test('different times stay with their voice, equal ones become one', async ({ page }) => {
  const T = '[S] One [#1] a\n[A] One [#1] a\n[S] two [#2] b\n[A] two [#2] b\n[S] three [#3] c\n[A] three [#3] c';
  const at = (t, line) => ({ t, line, ch: 4 });
  await edit(page, T, [at(1000, 0), at(1400, 1), at(3000, 2), at(3000, 3), at(5000, 5)]);
  await inApp(page, '(mergeTap(), 0)');
  await expect.poll(() => text(page)).toBe('[S+A] One [#1] a\n[S+A] two [#2] b\n[S+A] three [#3] c');
  expect(times((await piece(page)).anchors)).toEqual([[1000, 0, 'S'], [1400, 0, 'A'], [3000, 1, ''], [5000, 2, '']]);
});

test('times of copied lines and of the end move along', async ({ page }) => {
  const T = '[Chorus]\n[S] One\n[A] One\n[S] two\n\n[Chorus]';
  await edit(page, T, [{ t: 1000, line: 1, ch: 4 }, { t: 2000, line: 3, ch: 4 }, { t: 7000, line: 8, ch: 4 }, { t: 9000, line: -1, ch: 0 }]);
  await page.locator('#score .mrg button').first().click();
  await expect.poll(() => text(page)).toBe('[Chorus]\n[S+A] One\n[S] two\n\n[Chorus]');
  expect(times((await piece(page)).anchors)).toEqual([[1000, 1, ''], [2000, 2, ''], [7000, 6, ''], [9000, -1, '']]);
});

test('with a PDF: other lines keep their point, equal times of the point become one', async ({ page }) => {
  const pt = (id, x) => ({ id, page: 0, pt: [x, 0.2] }), S = (t, pid, x, parts) => ({ t, pid, page: 0, pt: [x, 0.2], ...(parts ? { parts } : {}) });
  await start(page);
  await page.evaluate(async ([id, pts, sheet]) => {
    const p = await PP.idb.get('pieces', id), txt = p.score.kind === 'lyrics', sc = txt ? p.alt.score : p.score; Object.assign(p, { layoutChosen: true, linked: true, loose: [] }); for (const t of p.tracks) { delete t.times; delete t.timingOf; }
    p.score = { kind: 'lyrics', text: '[S] One\n[A] One\n[S] two\nall', breaks: [], links: [{ point: 1, line: 0, ch: 4 }, { point: 1, line: 1, ch: 4 }, { point: 3, line: 2, ch: 4 }] };
    p.anchors = [{ t: 1000, line: 0, ch: 4 }, { t: 1000, line: 1, ch: 4 }, { t: 4000, line: 2, ch: 4 }];
    p.alt = { score: { ...sc, points: pts }, anchors: sheet };
    await PP.idb.put('pieces', p); await PP.openPiece(id);
  }, [EXAMPLE, [pt('a', 0.1), pt('b', 0.3), pt('c', 0.5), pt('d', 0.7)], [S(1000, 'a', 0.1, 'S'), S(1000, 'a', 0.1, 'A'), S(4000, 'c', 0.5, 'S'), S(6000, 'd', 0.7)]]);
  await page.locator('#editBtn').click();
  const state = () => inApp(page, `(() => { const { lv, sv } = viewsOf(piece), md = lyricModel(lv.score), mp = linkMaps(sv, lv.score, md); return { text: lv.score.text, pts: md.segs.filter(s => !s.fin).map(s => mp.segPt[s.index]), l: viewAnchors(piece, lv).map(a => [a.t, a.line, a.parts || '']), s: viewAnchors(piece, sv).map(a => [a.t, a.pid, a.parts || '']) }; })()`);
  expect((await state()).pts).toEqual([0, 0, 2, 3]);
  if (!await inApp(page, 'textEdit()')) await inApp(page, 'Promise.resolve(switchView()).then(() => 0)');
  await inApp(page, '(mergeTap(), 0)');
  const now = await state();
  expect(now.text).toBe('[S+A] One\n[S] two\nall'); expect(now.pts).toEqual([0, 2, 3]);
  expect(now.l).toEqual([[1000, 0, ''], [4000, 1, ''], [6000, 2, '']]);
  expect(now.s).toEqual([[1000, 'a', 'SA'], [4000, 'c', 'S'], [6000, 'd', '']]);
});

test('Enter at the end of a line with the button: it does not end up in the text', async ({ page }) => {
  await edit(page, '[S] One\n[A] One\n[S] two');
  await page.locator('#score .seg').first().click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('new'); await page.evaluate(() => document.activeElement.blur());
  await expect.poll(() => text(page)).toBe('[S] One\nnew\n[A] One\n[S] two');
});
