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
    if (p.paper) out.push(`q ${p.paper} rg -300 -300 1300 1500 re f Q`);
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
async function align(page) { await page.locator('#crAlignBtn').click(); await expect(page.locator('#toast')).toContainText('lined up the staves'); }
// Where the staves of each page start and end on the screen, how large the page is drawn, and the size of its window.
const places = page => page.evaluate(P => [...document.querySelectorAll('#score .page')].map((pg, i) => {
  const r = pg.getBoundingClientRect(), c = pg.parentNode.getBoundingClientRect(), p = P[i];
  return { from: p && r.left + p.x / 612 * r.width, to: p && r.left + (p.x + p.w) / 612 * r.width, width: r.width, view: c.width, high: c.height };
}), PAGES);
const cut = page => inApp(page, 'structuredClone(piece.score.cut)');
const near = (a, b, d = 3) => expect(Math.abs(a - b)).toBeLessThan(d);

test('Auto crop lines up the staves of every page and hides ugly edges, in practice too', async ({ page }) => {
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
    for (const p of [a, b, c]) near(p.view, d.view, 1);
    if (show !== 'whole') { expect(a.width).toBeGreaterThan(a.view); expect(a.high).toBeLessThan(a.width * 792 / 612 * 0.8); }
  }
  const c = await cut(page); expect(Object.keys(c)).toEqual(['0', '1', '2']);
  expect(c[1].l).toBeGreaterThan(14 / 612); expect(c[1].l).toBeLessThan(130 / 612);   // the dark edge is hidden, the voice's name shows
  expect(c[0].t).toBeLessThan((792 - 760) / 792); expect(c[0].b).toBeGreaterThan((792 - 180) / 792);
  // Really hidden: the picture has only the rest. The crop belongs to the song.
  await expect.poll(() => page.locator('#score .page canvas').nth(1).evaluate(e => e.dataset.part || '')).toBe([c[1].l, c[1].t, c[1].r, c[1].b].join());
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
    const g = page.locator(`.page[data-p="0"] [data-side="${side}"]`), r = await g.boundingBox(), pg = await page.locator('.page[data-p="0"]').boundingBox(), m = await page.locator('#scoreMain').boundingBox(), y = side[0] === 's' ? pg.y + pg.height * 0.2 + 16 : Math.max(m.y + 60, Math.min(r.y + r.height / 2, m.y + m.height - 60)), x = side === 'l' ? r.x + 4 : r.x;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 4 }); await page.mouse.up();
  };
  await drag('l', 12); await expect.poll(async () => (await cut(page))[0].l).toBeGreaterThan(was[0].l + 0.005);
  (await places(page)).forEach((p, i) => near(p.width, before[i].width, 1));
  // In Align, the line at the start of the staves moves the page.
  await page.locator('[data-frame="align"]').click();
  await drag('s0', 20); await expect.poll(async () => (await cut(page))[0].s[0]).toBeGreaterThan(was[0].s[0] + 0.01);
  await page.locator('#crUndoBtn').click(); await page.locator('#crUndoBtn').click();
  await expect.poll(() => cut(page)).toEqual(was);
  await page.locator('#crUndoBtn').click(); await expect.poll(() => cut(page)).toBeUndefined();
  await expect(page.locator('#crUndoBtn')).toBeDisabled(); await expect(page.locator('.pclip.cut')).toHaveCount(0);
  await page.locator('#crRedoBtn').click(); await expect.poll(() => cut(page)).toEqual(was);
  await page.locator('[data-frame="crop"]').click(); await page.locator('[data-scope="one"]').click(); await page.locator('#crOffBtn').click();
  await expect.poll(async () => Object.keys(await cut(page))).toEqual(['0', '1', '2']);   // the whole page shows, still in line
  const { l, r, t, b, s } = (await cut(page))[0]; expect([l, r, t, b, s]).toEqual([0, 1, 0, 1, was[0].s]);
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
  // The buttons name the page: the one last changed, then the one in view.
  await expect(page.locator('#crScope .btn')).toHaveText(['All pages', 'From page 2 on', 'Only page 2']);
  await page.locator('#scoreMain').evaluate(m => { m.dispatchEvent(new WheelEvent('wheel')); m.scrollTop = m.scrollHeight; });   // phones have no mouse wheel
  await expect(page.locator('[data-scope="one"]')).toHaveText('Only page 4'); await expect(page.locator('#crPageBtn')).toContainText('4');
  // On aligned pages the same strip beside the staves shows everywhere, wherever they are on the page.
  await align(page); await page.locator('[data-scope="all"]').click(); await drag(0, 'l', 25);
  const beside = c => (c.s[0] - c.l) / (c.s[1] - c.s[0]);
  await expect.poll(async () => { const c = await cut(page); return Math.abs(beside(c[0]) - beside(c[1])); }).toBeLessThan(0.004);
});

const TILTED = [{ x: 60, w: 480, sp: 6, tops: [600, 420, 240] }, { x: 60, w: 480, sp: 6, tilt: 1.5 }, { x: 60, w: 480, sp: 6, tilt: -0.8 }];
test('Auto crop straightens tilted pages; what is on them moves along and comes back with Undo', async ({ page }) => {
  await open(page, TILTED); await page.locator('#crDoneBtn').click();
  // Detected while tilted, with a point on the first note line of page 2 and its lyrics position moved.
  await inApp(page, 'detectStaves([0, 1, 2], false)');
  await inApp(page, `(st => { st.ly = [{ y: st.y + st.h, h: 0.02, sk: st.sk.slice(), w: [[0.2, 0.25], [0.3, 0.4]], hand: 1 }]; })(piece.score.systems[1][0].staves[0])`);
  await inApp(page, `editPoints(l => { const sy = piece.score.systems[1][0], w = lyAll(sy)[0].l; l.push({ id: 'q1', page: 1, pt: [0.8, staffLines(sy.staves[0], 0.8)[0]], lx: [[lyMid(w), 0.2]] }); })`);
  await inApp(page, `(piece.bars = [{ t: 1000, page: 1, pt: [0.8, 0.3] }], null)`);
  const look = () => inApp(page, 'JSON.parse(JSON.stringify([piece.score.systems, piece.score.points, piece.bars, piece.score.cut || null]))'), was = await look();
  expect(Math.abs(was[0][1][0].staves[0].sk[1])).toBeGreaterThan(0.01);
  await page.locator('#ctxCropBtn').click(); await align(page); await expect(page.locator('#toast')).toContainText('straightened 2');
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
test('side by side, the first systems of all pages after the first stand equally high', async ({ page }) => {
  await open(page, TILTED); await align(page); await page.locator('#crSideBtn').click();
  const lines = () => page.evaluate(() => [...document.querySelectorAll('#score .calign')].map(e => e.getBoundingClientRect().top));
  const tops = () => page.evaluate(() => { const l = window.__pp('piece.score.cut'); return [...document.querySelectorAll('#score .page')].map((pg, i) => { const r = pg.getBoundingClientRect(); return [r.left, r.top + (l[i].v || 0) * r.height]; }); });
  for (const preview of [false, true]) {
    if (preview) await page.locator('#crShowBtn').click();
    await expect.poll(async () => (await lines()).length).toBe(2);   // not on the first page: it has the title
    const t = await tops(); expect(t[2][0]).toBeGreaterThan(t[1][0] + 100); near(t[1][1], t[2][1], 1.5);
    const y = await lines(); near(y[0], t[1][1], 2);
  }
  await page.locator('#crSideBtn').click(); await expect(page.locator('#score')).not.toHaveClass(/side/);
  await page.locator('#crSideBtn').click(); await page.locator('#crDoneBtn').click(); await expect(page.locator('#score')).not.toHaveClass(/side/);
});

test('The ⋮ menu left Add staves to Systems, and text boxes to Lyrics; the tools fit on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  for (const lang of ['en', 'de', 'uk']) {
    await page.evaluate(l => PP.ls.set('lang', l), lang); await page.reload();
    await page.waitForFunction(() => window.PPBoot?.started()); await page.evaluate(() => PP.openPiece('crop-song'));
    await expect(page.locator('#score .page canvas').nth(3)).toBeAttached();
    await page.locator('#editBtn').click(); await page.locator('#ctxPageBtn').click(); await page.locator('#ctxCropBtn').click();
    await inApp(page, "document.querySelector('#crRealignBtn').hidden = false");
    for (const row of ['#pdfBar', '#cropCtx', '#crScope']) expect(await page.locator(row).evaluate(e => e.scrollWidth - e.clientWidth), `${lang} ${row}`).toBeLessThanOrEqual(0);
    const y = await page.evaluate(() => ['#crFrame', '#crRealignBtn', '#crOffBtn', '#crRedoBtn'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top + r.height / 2; }));
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${lang}-crop.png`, clip: { x: 0, y: 120, width: 360, height: 190 } });
    expect(Math.max(...y) - Math.min(...y), `${lang}: one line`).toBeLessThan(3);
    await page.locator('#crDoneBtn').click(); await page.locator('#ctxPageBtn').click();   // off, the loop opens it again
    for (const tab of ['#ctxPageBtn', '#ctxPointBtn', '#ctxBarBtn', '#ctxSysBtn', '#ctxLyrBtn']) {
      await page.locator(tab).click();
      // With the unusual systems' button too, where it can show.
      if (/Sys|Lyr/.test(tab)) await inApp(page, "(b => { b.hidden = false; b.querySelector('.tl').textContent = '⚠ 12'; })(document.querySelector('#syOddBtn'))");
      // The longest: a time over a minute, several times, more than a hundred points.
      if (/Point/.test(tab)) await inApp(page, "(b => { b.querySelector('.tl').textContent = '1:02.3 +1\\n112/140 ▾'; })(document.querySelector('#ptListBtn'))");
      const over = await page.locator('#ctxScroll').evaluate(e => e.scrollWidth - e.clientWidth);
      expect(over, `${lang} ${tab}`).toBeLessThanOrEqual(0);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${lang}-${tab.slice(1)}.png`, clip: { x: 0, y: 0, width: 360, height: 220 } });
    }
  }
  await page.locator('#ctxSysBtn').click(); await page.locator('#stAddBtn').click();
  expect(await inApp(page, 'piece.score.systems[0].length')).toBe(1);
  await page.locator('#ptMoreBtn').click(); await expect(page.locator('#toolMenu button')).toHaveCount(4); await page.keyboard.press('Escape');
  await page.locator('#ctxPageBtn').click(); await expect(page.locator('#stDetectBtn')).toBeHidden(); await expect(page.locator('#ctxCropBtn')).toBeVisible();
  await page.locator('#ctxLyrBtn').click(); await expect(page.locator('#lyDrawBtn')).toBeVisible();
});

test('Crop has the full screen button and keeps full screen; Undo and Redo are at the end of the second toolbar', async ({ page }) => {
  await open(page); const full = page.locator('#crFullBtn'), dock = page.locator('#dock');
  await expect(page.locator('#cropCtx > :nth-last-child(2)')).toHaveId('crUndoBtn'); await expect(page.locator('#cropCtx > :last-child')).toHaveId('crRedoBtn');
  await expect(dock).toBeVisible(); await full.click();
  await expect(full).toHaveAttribute('aria-pressed', 'true'); await expect(dock).toBeHidden(); await expect(page.locator('#cropCtx')).toBeVisible();
  // It goes on when the tool is closed and opened again, until it is switched off.
  await page.locator('#crDoneBtn').click(); await expect(dock).toBeHidden(); await expect(page.locator('#ptFullBtn')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#ctxCropBtn').click(); await expect(dock).toBeHidden();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/full.png` });
  await full.click(); await expect(dock).toBeVisible(); await expect(full).toHaveAttribute('aria-pressed', 'false');
});

// Drags the left or right handle of page n by dx.
async function drag(page, n, side, dx) {
  await page.locator('#score .page').nth(n).scrollIntoViewIfNeeded();
  const g = await page.locator(`.page[data-p="${n}"] .mhandle[data-side="${side}"]`).boundingBox(), m = await page.locator('#scoreMain').boundingBox(), y = Math.max(m.y + 60, Math.min(g.y + g.height / 2, m.y + m.height - 60)), x = side === 'l' ? g.x + 4 : g.x + g.width - 4;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 4 }); await page.mouse.up();
}
const margins = page => inApp(page, 'JSON.parse(JSON.stringify([0, 1, 2, 3].map(n => marginOf(piece.score, n))))');
test('margins are a second frame in Crop: set by Auto crop, measured from the staves, and they never change the crop', async ({ page }) => {
  await open(page); await align(page); const was = await cut(page), set = await margins(page);
  const beside = (m, n, side) => side === 'l' ? (was[n].s[0] - m[n].l) / (was[n].s[1] - was[n].s[0]) : (m[n].r - was[n].s[1]) / (was[n].s[1] - was[n].s[0]);
  for (const n of [0, 1, 2]) near(beside(set, n, 'l'), 0.02, 0.004);
  await page.locator('[data-frame="margins"]').click(); await drag(page, 0, 'l', 40);
  await expect.poll(async () => (await margins(page))[0].l).toBeGreaterThan(set[0].l + 0.02);
  const m = await margins(page); near(beside(m, 0, 'l'), beside(m, 1, 'l'), 0.004); near(beside(m, 0, 'l'), beside(m, 2, 'l'), 0.004);
  expect(await cut(page)).toEqual(was);
  // Auto crop leaves margins alone that are there; Undo and the trash button know them too.
  await align(page); expect(await margins(page)).toEqual(m); await page.locator('#crUndoBtn').click();
  await page.locator('#crUndoBtn').click(); await expect.poll(() => margins(page)).toEqual(set);
  await page.locator('#crOffBtn').click(); await expect.poll(() => inApp(page, 'hasMargins(piece.score)')).toBe(false); expect(await cut(page)).toEqual(was);
  await page.locator('#crUndoBtn').click(); await expect.poll(() => margins(page)).toEqual(set);
  // In practice the part inside the margins fills the width.
  await page.locator('#crDoneBtn').click(); await page.locator('#editBtn').click();
  const at = async n => (await places(page))[n], box = await page.locator('#scoreMain').boundingBox(), a = await at(0);
  expect(a.from - box.x).toBeGreaterThanOrEqual(0); expect(a.from - box.x).toBeLessThan(box.width * 0.04); expect(box.x + box.width - a.to).toBeLessThan(box.width * 0.02 + 32);   // the space beside the pages is 32 px on every screen
});
test('margins and crops saved before keep their place', async ({ page }) => {
  await open(page); await page.locator('#crDoneBtn').click();
  await inApp(page, '(piece.score.crop = { l: 0.1, r: 0.9 }, piece.score.pageCrop = { 2: { l: 0.2, r: 0.8, t: 0.1, b: 0.9 } }, savePiece())');
  await page.locator('#ctxCropBtn').click(); const old = await margins(page);
  await align(page); await expect(page.locator('#toast')).not.toContainText('margins'); expect(await margins(page)).toEqual(old);
  await page.locator('[data-frame="margins"]').click(); await page.locator('[data-scope="one"]').click(); await drag(page, 1, 'r', -30);
  await expect.poll(async () => (await margins(page))[1].r).toBeLessThan(0.9); const now = await margins(page); expect([now[0], now[2], now[3]]).toEqual([old[0], old[2], old[3]]);
});
test('in the preview the edges can be dragged and the lines still show', async ({ page }) => {
  await open(page); await align(page); await page.locator('#crShowBtn').click(); const was = await cut(page);
  await expect(page.locator('.page[data-p="1"] .cguide.thin')).toHaveCount(3); await expect(page.locator('button.cguide')).toHaveCount(0);
  await drag(page, 0, 'l', -30); await expect.poll(async () => (await cut(page))[0].l).toBeLessThan(was[0].l - 0.01);
  const c = await cut(page); for (const n of [0, 1, 2]) expect([c[n].s, c[n].v]).toEqual([was[n].s, was[n].v]);
});
test('beside a page cropped closer than the others the paper keeps its color, and the staves stay in line', async ({ page }) => {
  await open(page, PAGES.map((p, i) => p && { ...p, paper: i === 1 ? '0.94 0.88 0.76' : null })); await align(page); await page.locator('[data-scope="one"]').click();
  const before = await places(page); await drag(page, 1, 'l', 60); await expect.poll(async () => (await cut(page))[1].l).toBeGreaterThan(0.2);
  await page.locator('#crShowBtn').click();
  const paper = n => page.locator('.pclip').nth(n).evaluate(e => getComputedStyle(e).backgroundColor); await expect.poll(() => paper(1)).toMatch(/^rgb\(2(39|40), 22[45], 19[34]\)$/);
  await page.locator('#score .page').nth(0).scrollIntoViewIfNeeded(); expect(await paper(0)).toBe('rgb(255, 255, 255)');
  const [a, b] = await places(page); near(a.from, b.from); near(a.to, b.to); expect(before[1].from).toBeGreaterThan(0);
});
test('Align places the lines by hand, also on a page where no staves were found', async ({ page }) => {
  await open(page); await align(page); const was = await cut(page); expect(was[3]).toBeUndefined();
  await page.locator('[data-frame="align"]').click(); await expect(page.locator('.mhandle')).toHaveCount(0);
  await expect(page.locator('.page[data-p="3"] .cguide.guess')).toHaveCount(3); await expect(page.locator('.page[data-p="1"] .cguide.guess')).toHaveCount(0);
  await page.locator('#score .page').nth(3).scrollIntoViewIfNeeded(); await page.locator('#scoreMain').evaluate(e => { e.scrollTop = e.scrollHeight; const g = document.querySelector('.page[data-p="3"] [data-side="v"]'); e.scrollTop += g.getBoundingClientRect().top - e.getBoundingClientRect().top - 80; });
  const g = await page.locator('.page[data-p="3"] [data-side="v"]').boundingBox(), x = g.x + g.width * 0.75, y = g.y + 1;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => (await cut(page))[3]?.v).toBeGreaterThan(0); const c = await cut(page);
  expect(c[3].s).toHaveLength(2); expect([c[0], c[1], c[2]]).toEqual([was[0], was[1], was[2]]); await expect(page.locator('#crRealignBtn')).toBeHidden();
  await page.locator('#crOffBtn').click(); await expect.poll(() => cut(page)).toEqual(was);
});
test('Realign shows when a page is out of line, and keeps the crop', async ({ page }) => {
  await open(page); await align(page); const was = await cut(page), button = page.locator('#crRealignBtn'); await expect(button).toBeHidden();
  await inApp(page, `(c => setCut(1, { ...c, s: [c.s[0] + 0.03, c.s[1]], l: c.l + 0.01 }, 's0'))(structuredClone(piece.score.cut[1]))`);
  await expect(button).toBeVisible(); await button.click(); await expect(button).toBeHidden();
  const c = await cut(page); expect(c[1]).toEqual({ ...was[1], l: c[1].l }); expect(c[1].l).toBeGreaterThan(was[1].l);
  // A page that has staves but was never lined up.
  await inApp(page, `editCut(c => { c[1] = { l: 0.05, r: 0.95, t: 0, b: 1, a: c[1].a }; })`); await expect(button).toBeVisible(); await button.click();
  await expect.poll(async () => (await cut(page))[1].s).toEqual(was[1].s); expect((await cut(page))[1]).toMatchObject({ l: 0.05, r: 0.95, t: 0, b: 1, v: was[1].v });
});
test('Auto crop detects the systems of pages that have none, and only those', async ({ page }) => {
  await open(page); await inApp(page, 'detectStaves([0])');
  await inApp(page, `editSystems(sys => { sys[0].pop(); sys[0][0].staves[0].p = 'T'; })`); const mine = await inApp(page, 'JSON.stringify(piece.score.systems[0])');
  await align(page); await expect(page.locator('#toast')).toContainText('Detected the systems on 2 pages');
  expect(await inApp(page, '[0, 1, 2, 3].map(n => pageSystems(piece.score, n).length)')).toEqual([2, 3, 3, 0]);
  expect(await inApp(page, 'JSON.stringify(piece.score.systems[0])')).toBe(mine);
  await align(page); await expect(page.locator('#toast')).not.toContainText('etected');
  await page.locator('#crUndoBtn').click(); await page.locator('#crUndoBtn').click(); await expect.poll(() => inApp(page, 'Object.keys(piece.score.systems)')).toEqual(['0']);
});
test('staves get the same size on every page, also where all systems are a little shorter', async ({ page }) => {
  const full = { x: 60, w: 480, sp: 6 }; await open(page, [full, full, { x: 80, w: 440, sp: 6 }, full, { x: 60, w: 480, sp: 4.5 }]); await align(page);
  const c = await cut(page), wide = n => c[n].s[1] - c[n].s[0];
  near(wide(2), wide(0), 0.012); expect(c[2].s[2]).toBe(1); near(wide(4), wide(0), 0.004); expect(c[4].s[2]).toBeUndefined();
  expect(c[0].v).toBeUndefined(); near(c[1].v, c[3].v, 0.002);   // the first page isn't lined up up and down
});
test('of a cropped page only what shows is drawn, the same picture at the same place, turned pages too; Crop has all of it', async ({ page }) => {
  await open(page); await inApp(page, `(editCut(cut => { cut[0] = { l: 0.1, r: 0.8, t: 0.2, b: 0.7, a: 792 / 612 }; cut[1] = { l: 0.15, r: 0.9, t: 0.1, b: 0.75, a: 792 / 612, rot: 2 }; }), 0)`);
  const pics = () => inApp(page, `[...scoreEl.querySelectorAll('.page')].slice(0, 2).map(p => { const c = p.querySelector('canvas'); return { done: !!c.dataset.done && isDrawn(pdfDoc[+p.dataset.p], pageViews.get(main).width), part: c.dataset.part || '', share: c.width * c.height / (c.dataset.w * c.dataset.w * 792 / 612) }; })`);
  const drawn = part => expect.poll(async () => (await pics()).every(p => p.done && !!p.part === part), { timeout: 15000 }).toBe(true);
  await drawn(false); expect((await pics())[0].share).toBeCloseTo(1, 2);
  await page.locator('#editBtn').click(); await drawn(true);
  const [a, b] = await pics(); expect(a.share).toBeCloseTo(0.7 * 0.5, 2); expect(b.share).toBeCloseTo(0.75 * 0.65, 2);
  // Against the whole page drawn at the same size: where it stands on the page, and its dots.
  const diff = await inApp(page, `(async () => { const out = []; for (const n of [0, 1]) {
    const t = pdfDoc[n], v = pageViews.get(main), cv = t.pg.querySelector('canvas'), pic = c => c.getContext('2d').getImageData(0, 0, c.width, c.height), some = pic(cv), r = t.pg.getBoundingClientRect(), q = cv.getBoundingClientRect(), W = +cv.dataset.w;
    const x = Math.round((q.left - r.left) / r.width * W), y = Math.round((q.top - r.top) / r.width * W), scale = q.width / r.width * W / cv.width, part = t.pg.dataset.part;
    delete t.pg.dataset.part; await drawPage(v, t); const all = t.pg.querySelector('canvas').getContext('2d').getImageData(x, y, some.width, some.height), high = t.pg.getBoundingClientRect().height; t.pg.dataset.part = part;
    let off = 0, ink = 0; for (let i = 0; i < some.data.length; i += 4) { if (some.data[i] < 128) ink++; if (Math.abs(some.data[i] - all.data[i]) > 40) off++; } out.push({ off: off / ink, ink, scale, tall: high - r.height }); } return out; })()`);
  for (const d of diff) { expect(d.ink).toBeGreaterThan(1000); expect(d.off).toBeLessThan(0.02); expect(d.scale).toBeCloseTo(1, 2); expect(Math.abs(d.tall)).toBeLessThan(0.5); }
  await page.locator('#editBtn').click(); await drawn(false);   // Edit opens the last tool again: Crop
  // Taken back while only a part is drawn: the page is whole again.
  await page.locator('#editBtn').click(); await drawn(true); await inApp(page, `(editCut(cut => { for (const k in cut) delete cut[k]; }), 0)`);
  await drawn(false); const [w, tall] = await page.locator('#score .page').first().evaluate(e => [e.offsetWidth, e.offsetHeight]); expect(tall / w).toBeCloseTo(792 / 612, 2);
});
