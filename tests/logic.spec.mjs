// The timing, point and text logic, called directly. Expected results were written by the app of 2026-12-22, before the
// migration; a difference means the app now reads or changes songs differently.
import { test, expect, start, inApp, openSong, openExample, song, TEXT } from './helpers.mjs';

const same = (value, name) => expect(JSON.stringify(value, null, 1) + '\n').toMatchSnapshot(name + '.json');
// Maps and Sets as plain lists, so they can be compared.
const plain = code => `JSON.parse(JSON.stringify(${code}, (k, v) => v instanceof Map ? [...v] : v instanceof Set ? [...v] : v))`;

test('play order of joined audio', { tag: '@key' }, async ({ page }) => {
  await start(page);
  same(await inApp(page, plain(`({
    clean: cleanSegments([{ from: '10', to: 20.4 }, null, { from: -5, to: '' }, { from: 9, to: 3 }, { from: 1, file: 'x' }]),
    cleanNone: cleanSegments([]) ?? null,
    merged: segLayout([{ from: 0, to: 1000 }, { from: 1000, to: 3000 }, { from: 500, to: 9000 }], 4000),
    files: segLayout([{ from: 0, to: 1000 }, { from: 200, src: 'b', dur: 700 }], 4000),
    beyond: segLayout([{ from: 5000 }], 4000),
    length: [joinedMs(null, 4000), joinedMs([{ from: 1000 }, { from: 0, to: 500 }], 4000)],
    list: trackList({ id: 'a', durationMs: 4000, more: [{ id: 'b', durationMs: 700 }] }),
    trackLen: [trackLen({ id: 'a', durationMs: 4000, more: [{ id: 'b', durationMs: 700 }] }), trackLen({ id: 'a', more: [{ id: 'b' }] }) ?? null],
  })`)), 'play-order');
});

test('voice parts and track names', { tag: '@key' }, async ({ page }) => {
  await start(page);
  same(await inApp(page, plain(`({
    voices: ['TB', 'T+B', 'Men', 'Sopranos & Altos', 'Bässe', 'S1', 'Tenor 2', 'All', 'Amen', '', 'Тенори'].map(x => [x, voiceInfo(x)]),
    tracks: ['Ave Verum - Bass.mp3', 'Tenor pronunciation.mp3', 'T2.mp3', 'Bass II.mp3', 'O Come All', 'S1 + Tutti', 'full mix.mp3', 'song.mp3'].map(x => [x, nameParts(x), splitPartName(x)]),
    order: byVoice([['x'], ['B'], ['P'], ['S1'], ['F'], ['A']].map(p => ({ parts: p, name: p[0] }))).map(t => t.name),
    score: [partScore(['T'], ['T1']), partScore(['T1'], ['T1']), partScore(['T2'], ['T1']), partScore(['F'], ['T1'])],
  })`)), 'voices');
});

test('typed times', { tag: '@key' }, async ({ page }) => {
  await start(page);
  same(await inApp(page, plain(`({
    typed: ['1:23', '2.10.5', '2 10', '2,5', '75', 'x', ''].map(x => [x, typedMs(x) ?? null]),
    pasted: parseTimestamps('0:12 Verse one\\nChorus - 1:05\\n1:02:03 End\\nno time here'),
    shown: [0, 999, 61000, 3600000, -5].map(x => [fmt(x), fmt(x, true)]),
  })`)), 'typed-times');
});

test('text with tags, repeats and groups', { tag: '@key' }, async ({ page }) => {
  await start(page);
  const t = JSON.stringify(TEXT);
  same(await inApp(page, plain(`(({ segs, order, labels, lineParts, timeParts, copies, mates, withOf, repOf, byKey }) =>
    ({ segs, order, labels, lineParts, timeParts, copies, mates, withOf, repOf, byKey }))(lyricModel({ kind: 'lyrics', text: ${t}, breaks: [[4, 10]] }))`)), 'text-model');
  same(await inApp(page, plain(`parseLyricLines(${t}.replace('Sing it', '@5 0:20.5 Sing it').replace('Hallelujah,', '0:16 T+B=0:16.4 Hallelujah,').split('\\n'))`)), 'text-with-times');
});

test('linked lines and points share one timestamp', { tag: '@key' }, async ({ page }) => {
  await start(page);
  const points = Array.from({ length: 8 }, (_, i) => ({ id: 'q' + i, page: 0, pt: [0.1 + i / 10, 0.2] }));
  await openSong(page, song({ alt: { score: { kind: 'images', items: [], points }, anchors: [{ t: 4000, page: 0, pt: [0.2, 0.2], pid: 'q1' }, { t: 9000, page: 0, pt: [0.3, 0.2], pid: 'q2' }] } }));
  const state = `({ line: bareTimes(piece.anchors), all: piece.anchors, point: piece.alt.anchors, loose: piece.loose, links: linkMaps(viewsOf(piece).sv, piece.score, model) })`;
  same(await inApp(page, plain(state)), 'linked-opened');
  // Move a line's time, delete a point, set a point's time.
  same(await inApp(page, plain(`(piece.anchors.find(a => a.t === 8000).t = 8200, syncTimes(), ${state})`)), 'linked-line-moved');
  same(await inApp(page, plain(`(piece.alt.score.points.splice(3, 1), syncPointTimes(), syncTimes({ from: 'sheet' }), ${state})`)), 'linked-point-removed');
  same(await inApp(page, plain(`(piece.alt.anchors.push({ t: 21000, page: 0, pt: [0.8, 0.2], pid: 'q6' }), syncTimes({ from: 'sheet' }), ${state})`)), 'linked-point-timed');
});

test('tracks with shared, own and borrowed timing', { tag: '@key' }, async ({ page }) => {
  await start(page);
  const tracks = ['Soprano', 'Bass', 'Tutti'].map((label, i) => ({ id: 't' + i, name: label + '.mp3', type: 'audio/mpeg', durationMs: 30000, label }));
  await openSong(page, song({ tracks }));
  same(await inApp(page, plain(`(() => {
    const out = [], [s, b, f] = piece.tracks, snap = l => out.push([l, piece.tracks.map(t => [t.id, ownerOf(t), t.times?.lyrics?.length ?? null]), storedPiece(piece).anchors, storedPiece(piece).tracks.map(t => t.times ?? null)]);
    useTiming(s.id); snap('shared');
    makeOwn(b); useTiming(b.id); piece.anchors.forEach(a => { a.t += 500; }); snap('bass has its own');
    f.timingOf = b.id; snap('tutti follows bass');
    useTiming(s.id); snap('soprano loaded again');
    releaseOwner(b); snap('bass gives its timing up');
    return out;
  })()`)), 'track-timings');
});

test('out-of-order, inferred and copied times', async ({ page }) => {
  await start(page);
  await openSong(page, song());
  same(await inApp(page, plain(`({
    inOrder: [...badTimes()].map(a => a.t),
    bad: (() => { const a = piece.anchors.find(x => x.t === 12000); a.t = 1000; piece.anchors.sort(byT); const r = [...badTimes()].map(x => [x.t, x.line]); a.t = 12000; piece.anchors.sort(byT); return r; })(),
    auto: model.segs.map(s => autoTiming(s.index)),
    position: [...timingPos()].map(([a, r]) => [a.t, r]),
    verses: (({ count, blocks }) => ({ count, blocks: blocks.map(b => b.lines) }))(verseInfo(model, piece.anchors)),
  })`)), 'inferred-times');
  same(await inApp(page, plain(`(() => { const [li, rs] = [...model.repSec][0], f = model.lineSegs[rs.lines[0]][0]; piece.anchors.push({ t: 40000, line: f.line, ch: f.ch }); return [copyTimes(), piece.anchors, li]; })()`)), 'repeat-copied');
});

test('song file format', { tag: '@key' }, async ({ page }) => {
  await start(page);
  await openExample(page);
  same(await inApp(page, `(() => { const j = mapJSON(piece); delete j.updated; delete j.tapOffsetMs; return j; })()`), 'example-map');
});

test('estimated bar times: between points, meter, tempo, repeats, jumps', { tag: '@key' }, async ({ page }) => {
  await start(page);
  // Two systems of four equal bars; points by [bar 0–7, how far into it]; times in s. Returns the start of every bar in s.
  const run = (list, over = '') => inApp(page, `(() => {
    const sy = y => ({ staves: [{ y, h: 0.05 }], bars: [0.1, 0.3, 0.5, 0.7, 0.9] }), a = sy(0.1), b = sy(0.4); b.bars[1] = 0.33;
    const points = ${JSON.stringify(list)}.map(([k, f], i) => { const s = k < 4 ? a : b, x = s.bars[k % 4], w = s.bars[k % 4 + 1] - x; return { id: 'q' + i, page: 0, pt: [x + 0.005 + f * w, k < 4 ? 0.12 : 0.42] }; });
    ${over}
    const r = barTimes({ kind: 'pdf', points, systems: { 0: [a, b] } }, ${JSON.stringify(list)}.map(([, , t], i) => ({ t: t * 1000, pid: 'q' + i })), 20000);
    return { bars: r.est.map(l => l.map(e => (e.pt ? '=' : '') + (e.off ? '!' : '') + Math.round(e.t / 100) / 10).join(' ')), off: r.pts.filter(p => p.off).map(p => p.q.id) };
  })()`);
  // Shared out between the points, and on at the same pace outside them.
  expect((await run([[1, 0, 2], [5, 0, 10]])).bars).toEqual(['0', '=2', '4', '6', '8', '=10', '12', '14']);
  // One point and a tempo: 4/4 at 120; from bar 3 (index 2) on 3/4.
  expect((await run([[0, 0, 1]], `a.mt = [{ i: 0, m: '4/4', q: 120, u: 1 }, { i: 2, m: '3/4' }];`)).bars).toEqual(['=1', '3', '5', '6.5', '8', '9.5', '11', '12.5']);
  // One point alone says nothing.
  expect((await run([[0, 0, 1]])).bars.join('')).toBe('');
  // Back to bar 1 at 16 s: another time through.
  expect((await run([[0, 0, 0], [4, 0, 8], [0, 0, 16]])).bars).toEqual(['=0 =16', '2 18', '4', '6', '=8', '10', '12', '14']);
  // A point that comes far too early is marked, with the bars before it; steady ones are not.
  expect(await run([[0, 0, 0], [2, 0, 4], [4, 0, 8], [7, 0, 9]])).toEqual({ bars: ['=0', '2', '=4', '6', '=8', '!8.3', '!8.7', '=!9'], off: ['q3'] });
  // Points on other beats than the first, printed a little closer than they sound: nothing is marked, the pace is steady.
  const beats = await run([[0, 0, 0], [0, 0.18, 0.5], [1, 0, 2], [1, 0.18, 2.5], [1, 0.33, 3], [7, 0, 14]]);
  expect(beats.off).toEqual([]); expect(beats.bars.join(' ')).not.toContain('!');
  // A pickup of one beat in 2/2 at 60 halves a minute, counted or not; the meter goes on after it.
  for (const nc of ['', 'a.nc = [0];']) expect((await run([[0, 0, 1]], `a.mt = [{ i: 0, m: '2/2', q: 60, u: 2, len: 2 }];${nc}`)).bars.slice(0, 4)).toEqual(['=1', '2', '4', '6']);
  // A split bar of which one part has its own length: the other gets the rest.
  expect((await run([[0, 0, 0]], `a.nc = [2]; a.mt = [{ i: 0, m: '4/4', q: 60, u: 1 }, { i: 2, len: 1 }];`)).bars.slice(0, 5)).toEqual(['=0', '4', '7', '8', '12']);
  // A split bar shares one bar's time with its rest.
  expect((await run([[1, 0, 2], [5, 0, 8]], `a.nc = [3];`)).bars.slice(1, 6)).toEqual(['=2', '4', '5', '6', '=8']);
});
