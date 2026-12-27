// Cropping and aligning pages (src/app/21a-crop.ts), on a small score drawn here: a normal page, one with smaller staves
// further right and the dark edge of a scan, one with only short systems, and a title page.
import { test, expect, start, inApp, stored } from './helpers.mjs';

// tilt: degrees the page leans, clockwise.
const PAGES = [{ x: 60, w: 480, sp: 6 }, { x: 150, w: 400, sp: 5, dirt: true }, { x: 90, w: 200, sp: 6 }, null];
function pdf(pages = PAGES) {
  const draw = p => {
    const k = -(p?.tilt || 0) * Math.PI / 180, C = Math.cos(k), S = Math.sin(k);
    const out = ['0 g 0 G 0.7 w', `${C} ${S} ${-S} ${C} ${306 - 306 * C + 396 * S} ${396 - 306 * S - 396 * C} cm`], line = (a, b, c, d) => out.push(`${a} ${b} m ${c} ${d} l S`), text = (x, y, size, s) => out.push(`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`);
    if (!p) { text(200, 500, 30, 'A title'); return out.join('\n'); }
    if (p.dirt) out.push('0 0 14 792 re f');
    text(p.x + 40, 750, 14, 'Words above the music');
    for (const top of p.tops || [660, 480, 300]) {
      const low = top - 15 * p.sp, end = p.x + p.w, foot = low - 4 * p.sp;
      for (const y of [top, low]) for (let i = 0; i < 5; i++) line(p.x, y - i * p.sp, end, y - i * p.sp);
      line(p.x, foot, p.x, top);
      for (let k = 1; k <= 4; k++) for (const y of [top, low]) line(p.x + p.w * k / 4, y - 4 * p.sp, p.x + p.w * k / 4, y);
      text(p.x + 30, top - 8 * p.sp, 11, 'Sing a new song');
      text(p.x - 20, top - 3 * p.sp, 11, 'S');
    }
    return out.join('\n');
  };
  const n = pages.length, objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'];
  pages.forEach((p, i) => { const s = draw(p); objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); });
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  return s + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
async function open(page, pages = PAGES) {
  await start(page);
  await page.evaluate(async s => {
    const blob = new Blob([s], { type: 'application/pdf' });
    await PP.idb.put('media', { id: 'crop', blob, type: blob.type, size: blob.size, name: 'c.pdf', added: Date.now() });
    await PP.idb.put('pieces', { id: 'crop-song', title: 'Crop', part: '', created: 1, updated: 1, layoutChosen: true, tracks: [], anchors: [], score: { kind: 'pdf', id: 'crop', type: blob.type, name: 'c.pdf', points: [] } });
    await PP.openPiece('crop-song');
  }, pdf(pages));
  await expect(page.locator('#score .page canvas').nth(pages.length - 1)).toBeAttached();
  await page.locator('#editBtn').click(); await page.locator('#ctxPageBtn').click(); await page.locator('#ctxCropBtn').click();
}
async function align(page) { await page.locator('#crAlignBtn').click(); await expect(page.locator('#toast')).toContainText('lined up'); }
// Where the staves of each page start and end on the screen, how large the page is drawn, and the size of its window.
const places = page => page.evaluate(P => [...document.querySelectorAll('#score .page')].map((pg, i) => {
  const r = pg.getBoundingClientRect(), c = pg.parentNode.getBoundingClientRect(), p = P[i];
  return { from: p && r.left + p.x / 612 * r.width, to: p && r.left + (p.x + p.w) / 612 * r.width, width: r.width, view: c.width, high: c.height };
}), PAGES);
const cut = page => inApp(page, 'structuredClone(piece.score.cut)');
const near = (a, b, d = 3) => expect(Math.abs(a - b)).toBeLessThan(d);

test('Align pages lines up the staves of every page and hides ugly edges, in practice too', async ({ page }) => {
  await open(page); const whole = await places(page);
  await align(page);
  for (const show of ['whole', 'preview', 'practice']) {
    if (show === 'preview') await page.locator('#crShowBtn').click();
    if (show === 'practice') await page.locator('#editBtn').click();
    const [a, b, c, d] = await places(page);
    near(a.from, b.from); near(a.to, b.to); near(a.from, c.from);
    expect(b.width).toBeGreaterThan(a.width * 1.15);   // smaller staves are enlarged
    near(c.width, a.width, 4);                         // only short systems: moved, not enlarged
    near(d.width, d.view, 1);                          // no music and nothing ugly: as it was
    for (const p of [a, b, c]) near(p.view, whole[0].view, 1);
    if (show !== 'whole') { expect(a.width).toBeGreaterThan(whole[0].width); expect(a.high).toBeLessThan(a.width * 792 / 612 * 0.8); }
  }
  const c = await cut(page); expect(Object.keys(c)).toEqual(['0', '1', '2']);
  expect(c[1].l).toBeGreaterThan(14 / 612); expect(c[1].l).toBeLessThan(130 / 612);   // the dark edge is hidden, the voice's name shows
  expect(c[0].t).toBeLessThan((792 - 760) / 792); expect(c[0].b).toBeGreaterThan((792 - 180) / 792);
  // Really hidden: the picture is cut there. The crop belongs to the song.
  expect(await page.locator('#score .page canvas').nth(1).evaluate(e => getComputedStyle(e).clipPath)).toMatch(/^inset\(/);
  expect(await inApp(page, 'mapJSON(piece).score.cut')).toEqual(c);
  await expect.poll(async () => (await stored(page, 'crop-song')).score.cut).toEqual(c);
  await page.reload(); await page.waitForFunction(() => window.PPBoot?.started()); await page.evaluate(() => PP.openPiece('crop-song'));
  await expect(page.locator('.pclip.cut')).toHaveCount(3);
});
test('a crop can be changed by hand, taken back and removed', async ({ page }) => {
  await open(page); await align(page);
  const was = await cut(page), before = await places(page);
  await page.locator('#score .page').nth(0).scrollIntoViewIfNeeded();
  await page.locator('[data-scope="one"]').click();
  // One page cropped further: its notes and those of the others keep their size.
  const drag = async (side, dx) => {
    const g = page.locator(`.page[data-p="0"] [data-side="${side}"]`), r = await g.boundingBox(), pg = await page.locator('.page[data-p="0"]').boundingBox(), y = side[0] === 's' ? pg.y + pg.height * 0.2 + 16 : Math.max(pg.y, 0) + 330, x = side === 'l' ? r.x + 4 : r.x;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 4 }); await page.mouse.up();
  };
  await drag('l', 12); await expect.poll(async () => (await cut(page))[0].l).toBeGreaterThan(was[0].l + 0.005);
  (await places(page)).forEach((p, i) => near(p.width, before[i].width, 1));
  // The line at the start of the staves moves the page.
  await drag('s0', 20); await expect.poll(async () => (await cut(page))[0].s[0]).toBeGreaterThan(was[0].s[0] + 0.01);
  await page.locator('#crUndoBtn').click(); await page.locator('#crUndoBtn').click();
  await expect.poll(() => cut(page)).toEqual(was);
  await page.locator('#crUndoBtn').click(); await expect.poll(() => cut(page)).toBeUndefined();
  await expect(page.locator('#crUndoBtn')).toBeDisabled(); await expect(page.locator('.pclip.cut')).toHaveCount(0);
  await page.locator('#crRedoBtn').click(); await expect.poll(() => cut(page)).toEqual(was);
  await page.locator('[data-scope="one"]').click(); await page.locator('#crOffBtn').click();
  await expect.poll(async () => Object.keys(await cut(page))).toEqual(['1', '2']);
  await page.locator('[data-scope="all"]').click(); await page.locator('#crOffBtn').click();
  await expect.poll(() => cut(page)).toBeUndefined();
  await page.locator('#crDoneBtn').click(); await expect(page.locator('#ctxCropBtn')).toBeVisible();
});

test('cropping by hand counts for all pages, from this page on, or only this page', async ({ page }) => {
  await open(page);
  const drag = async (n, side, dx) => {
    await page.locator('#score .page').nth(n).scrollIntoViewIfNeeded();
    const g = await page.locator(`.page[data-p="${n}"] [data-side="${side}"]`).boundingBox(), m = await page.locator('#scoreMain').boundingBox(), y = Math.max(m.y + 60, Math.min(g.y + g.height / 2, m.y + m.height - 60));   // at its grip, in the middle: higher up the staff line's grip is close by on a phone
    await page.mouse.move(g.x + 4, y); await page.mouse.down(); await page.mouse.move(g.x + 4 + dx, y, { steps: 4 }); await page.mouse.up();
  };
  await drag(0, 'l', 60); const l = async () => { const c = await cut(page) || {}; return [0, 1, 2, 3].map(i => c[i]?.l || 0); };
  await expect.poll(async () => (await l())[3]).toBeGreaterThan(0.03);
  const all = await l(); expect(new Set(all).size).toBe(1);
  await page.locator('[data-scope="from"]').click(); await drag(2, 'l', 60);
  await expect.poll(async () => (await l())[2]).toBeGreaterThan(all[0] + 0.03);
  const from = await l(); expect(from.slice(0, 2)).toEqual(all.slice(0, 2)); expect(from[3]).toBe(from[2]);
  await page.locator('[data-scope="one"]').click(); await drag(1, 'l', 60);
  await expect.poll(async () => (await l())[1]).toBeGreaterThan(all[0] + 0.03);
  const one = await l(); expect([one[0], one[2], one[3]]).toEqual([from[0], from[2], from[3]]);
  // On aligned pages the same strip beside the staves shows everywhere, wherever they are on the page.
  await align(page); await page.locator('[data-scope="all"]').click(); await drag(0, 'l', 25);
  const beside = c => (c.s[0] - c.l) / (c.s[1] - c.s[0]);
  await expect.poll(async () => { const c = await cut(page); return Math.abs(beside(c[0]) - beside(c[1])); }).toBeLessThan(0.004);
});

const TILTED = [{ x: 60, w: 480, sp: 6, tops: [600, 420, 240] }, { x: 60, w: 480, sp: 6, tilt: 1.5 }, { x: 60, w: 480, sp: 6, tilt: -0.8 }];
test('Align pages straightens tilted pages; what is on them moves along and comes back with Undo', async ({ page }) => {
  await open(page, TILTED); await page.locator('#crDoneBtn').click();
  // Detected while tilted, with a point on the first note line of page 2 and its lyrics position moved.
  await inApp(page, 'detectStaves([0, 1, 2], false)');
  await inApp(page, `(st => { st.ly = [{ y: st.y + st.h, h: 0.02, sk: st.sk.slice(), w: [[0.2, 0.25], [0.3, 0.4]], hand: 1 }]; })(piece.score.systems[1][0].staves[0])`);
  await inApp(page, `editPoints(l => { const sy = piece.score.systems[1][0], w = lyAll(sy)[0].l; l.push({ id: 'q1', page: 1, pt: [0.8, staffLines(sy.staves[0], 0.8)[0]], lx: [[lyMid(w), 0.2]] }); })`);
  await inApp(page, `(piece.bars = [{ t: 1000, page: 1, pt: [0.8, 0.3] }], null)`);
  const look = () => inApp(page, 'JSON.parse(JSON.stringify([piece.score.systems, piece.score.points, piece.bars, piece.score.cut || null]))'), was = await look();
  expect(Math.abs(was[0][1][0].staves[0].sk[1])).toBeGreaterThan(0.01);
  await page.locator('#ctxCropBtn').click(); await align(page); await expect(page.locator('#toast')).toContainText('2 pages straightened');
  const [sys, pts, bars, c] = await look();
  near(c[1].rot, -1.5, 0.08); near(c[2].rot, 0.8, 0.08); expect(c[0].rot).toBeUndefined();
  // The stored systems are where Detect finds them on the straight page.
  const fresh = await inApp(page, 'systemsOf(1).then(r => JSON.parse(JSON.stringify(r.systems.map(s => systemLayout(s, r.H, r.W)))))');
  sys[1].forEach((sy, i) => {
    expect(Math.abs(sy.staves[0].sk?.[1] || 0)).toBeLessThan(0.002);
    sy.staves.forEach((s, k) => near(s.y + s.l[0], fresh[i].staves[k].y + fresh[i].staves[k].l[0], 0.003));
    sy.bars.forEach((x, k) => near(x, fresh[i].bars[k], 0.004));
  });
  near(pts[0].pt[1], sys[1][0].staves[0].y + sys[1][0].staves[0].l[0], 0.002);
  expect(await inApp(page, '(q => lxOf(q, piece.score.systems[1][0], lyAll(piece.score.systems[1][0])[0].l, cropOf(piece.score, 1)))(piece.score.points[0])')).toBeCloseTo(0.2, 1);
  expect(bars[0].pt).not.toEqual([0.8, 0.3]);
  // The picture is turned too: the top line of the first staff is level.
  await page.locator('#score .page').nth(1).scrollIntoViewIfNeeded(); await expect(page.locator('#score .page canvas[data-turn][data-done]').first()).toBeAttached();
  await page.locator('#crUndoBtn').click(); await expect.poll(async () => (await look())[3]).toBeNull();
  const back = await look(); expect(back[0]).toEqual(was[0]); expect(back[1]).toEqual(was[1]); near(back[2][0].pt[0], 0.8, 0.001);
  await page.locator('#crRedoBtn').click(); await expect.poll(async () => (await look())[0]).toEqual(sys);
  // Taking the crop off turns everything back.
  await page.locator('#crOffBtn').click(); await expect.poll(async () => (await look())[3]).toBeNull();
  const off = await look(); near(off[1][0].pt[1], was[1][0].pt[1], 0.001); near(off[0][1][0].staves[0].y, was[0][1][0].staves[0].y, 0.002);
});
test('side by side, the first systems of all pages stand equally high', async ({ page }) => {
  await open(page, TILTED); await align(page); await page.locator('#crSideBtn').click();
  const lines = () => page.evaluate(() => [...document.querySelectorAll('#score .calign')].map(e => e.getBoundingClientRect().top));
  const tops = () => page.evaluate(() => { const l = window.__pp('piece.score.cut'); return [...document.querySelectorAll('#score .page')].map((pg, i) => { const r = pg.getBoundingClientRect(); return [r.left, r.top + l[i].v * r.height]; }); });
  for (const preview of [false, true]) {
    if (preview) await page.locator('#crShowBtn').click();
    await expect.poll(async () => (await lines()).length).toBe(3);
    const t = await tops(); expect(t[1][0]).toBeGreaterThan(t[0][0] + 100); near(t[0][1], t[1][1], 1.5); near(t[0][1], t[2][1], 1.5);
    const y = await lines(); near(y[0], t[0][1], 2);
  }
  await page.locator('#crSideBtn').click(); await expect(page.locator('#score')).not.toHaveClass(/side/);
  await page.locator('#crSideBtn').click(); await page.locator('#crDoneBtn').click(); await expect(page.locator('#score')).not.toHaveClass(/side/);
});

test('The ⋮ menu left Add staves to Systems, Margins to Page and text boxes to Lyrics; the tools fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  for (const lang of ['en', 'de', 'uk']) {
    await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
    await page.waitForFunction(() => window.PPBoot?.started()); await page.evaluate(() => PP.openPiece('crop-song'));
    await expect(page.locator('#score .page canvas').nth(3)).toBeAttached();
    await page.locator('#editBtn').click(); await page.locator('#ctxPageBtn').click(); await page.locator('#ctxCropBtn').click();
    for (const row of ['#pdfBar', '#crScope']) expect(await page.locator(row).evaluate(e => e.scrollWidth - e.clientWidth), `${lang} ${row}`).toBeLessThanOrEqual(0);
    await page.locator('#crDoneBtn').click();
  }
  for (const lang of ['en', 'de', 'uk']) {
    await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
    await page.waitForFunction(() => window.PPBoot?.started()); await page.evaluate(() => PP.openPiece('crop-song'));
    await expect(page.locator('#score .page canvas').nth(3)).toBeAttached();
    await page.locator('#editBtn').click();
    for (const tab of ['#ctxPageBtn', '#ctxBarBtn', '#ctxSysBtn']) {
      await page.locator(tab).click();
      const over = await page.locator('#ctxScroll').evaluate(e => e.scrollWidth - e.clientWidth);
      expect(over, `${lang} ${tab}`).toBeLessThanOrEqual(0);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${lang}-${tab.slice(1)}.png`, clip: { x: 0, y: 0, width: 360, height: 220 } });
    }
  }
  await page.locator('#stAddBtn').click();
  expect(await inApp(page, 'piece.score.systems[0].length')).toBe(1);
  await page.locator('#ptMoreBtn').click(); await expect(page.locator('#toolMenu button')).toHaveCount(2); await page.keyboard.press('Escape');
  await page.locator('#ctxPageBtn').click(); await page.locator('#ctxMarginsBtn').click();
  await expect(page.locator('#marginRow')).toBeVisible(); await page.locator('#mgDoneBtn').click();
  await expect(page.locator('#ctxMarginsBtn')).toBeVisible();
  await page.locator('#ctxLyrBtn').click(); await expect(page.locator('#lyDrawBtn')).toBeVisible();
});
