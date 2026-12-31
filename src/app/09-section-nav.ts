/* ---------- Section navigation (experiment: each part can be turned on in the Playback sheet) ---------- */
// Sections come from the lyric labels ([Verse 1], [Chorus] …). A jump taps the section's first line, so verses
// sung to the same music switch the verse the same way a tap on the lyrics does. Bars of the score marked as the start of a
// section count too (navBars).
const navOn = (k: string) => !!ls.get('nav.' + k);
let navSecs: any = [], navCur = -1, navHeld = 0;
function navSrc() {
  if (piece?.score?.kind === 'lyrics' && model && !piece.noViews) return { md: model, els: segEls, an: piece.anchors, pane: main.parentNode };
  if (splitOn() && compModel && !compMain.hidden) return { md: compModel, els: compSegEls, an: compAnchors(), pane: $('#cpane') };
  // Sheet music only on screen: the sections still come from the text, so the PDF view gets the same navigation.
  // Jumps then go by time (no lines on screen to tap).
  const am = piece?.score?.kind !== 'lyrics' ? altModel() : null;
  if (am) return { md: am, els: [], an: compAnchors(), pane: main.parentNode };
  if (piece?.score?.kind === 'lyrics' && model) return { md: model, els: [], an: piece.anchors, pane: main.parentNode };
  return null;
}
function navShort(n: string) { return secInfo(n).short; }
// The key named on a line of tags ("[Key: G]"), and its name for a narrow button: "G", "B♭", "F♯m".
const keyOf = (line: string): any => { for (const m of line.matchAll(MARK_RE)) { const d = markOf(m[1]); if (d?.k === 'key') return d; } return null; };
function keyShort(v: string) {
  const m = v.match(/^([A-H](?:is|es|s(?![a-z])|♭+|♯+)?)(.*)$/i); if (!m) return v.length <= 4 ? v : v.slice(0, 3) + '…';
  return m[1] + (/^\s*-?\s*(?:m(?![a-z])|min|moll|мін)/i.test(m[2]) ? 'm' : '');
}
function navBuild() {
  navSecs = []; if (!piece || mode !== 'practice' || videoOnly()) return;
  navText(); navBars();
  if (navSecs.length < 2) navSecs = [];
}
// The sections marked on bars of the score (23a-bar-times), put among those of the text by time. One that the text has too, by
// name, is left out; one that starts together with a section of the text shares its button ("Chorus · B").
// near: no point stands in the bar and its time can't be estimated, so a tap plays from the point before it. An estimated
// start (est) counts as together with a section of the text up to 0.7 s from it.
function navBars() {
  const { sv } = viewsOf(piece); if (!sv || piece.noViews) return;
  const names = new Set(navSecs.map((x: any) => x.name.toLowerCase())), text = navSecs.slice();
  const marks = barSectionTimes(sv, curPart());
  // A section of the text without any time starts with the bar of the same name, if that lies between its neighbours.
  text.forEach((x: any, k: number) => {
    if (x.t != null) return;
    const from = Math.max(-1, ...text.slice(0, k).map((y: any) => y.t ?? -1)), to = text.slice(k + 1).find((y: any) => y.t != null && y.t > from)?.t ?? Infinity;
    const b = marks.find(b => b.t != null && b.t > from && b.t < to && secInfo(b.s).disp.toLowerCase() === x.name.toLowerCase());
    if (b) { x.t = b.t; x.est = true; }
  });
  for (const b of marks) {
    const { disp: name, short } = secInfo(b.s); if (names.has(name.toLowerCase())) continue;
    const twin = b.t == null ? null : text.find((x: any) => x.t != null && Math.abs(x.t - b.t!) < (b.est ? 700 : 60));
    if (twin) { twin.name += ' · ' + name; twin.short += '·' + short; twin.both = true; continue; }
    const from = b.t ?? b.near ?? -1, k = navSecs.findIndex((x: any) => x.t != null && x.t > from);
    navSecs.splice(k < 0 ? navSecs.length : k, 0, { name, short, raw: b.s, lines: [], segs: [], bar: b, t: b.t, near: b.near });
  }
}
function navText() {
  const src = navSrc(); if (!src) return;
  const { md } = src; let cur: any = null; const off = offTrackLines(md);
  const timed = new Set(src.an.map((a: Anchor) => a.line)), hasWords = (li: number) => !!md.lineSegs[li]?.some((x: Seg) => !x.empty);
  let words = false;   // has the section had words yet?
  md.order.forEach((li: number, oi: number) => {
    if (off.has(li)) { if (md.labels[li]) cur = null; return; }
    if (md.labels[li]) { cur = { name: labelDisp(md.labels[li]), raw: md.labels[li], lines: [], segs: [] }; navSecs.push(cur); words = false; }
    if (md.lineSegs[li]?.[0]?.mark && !timed.has(li)) return;   // a tag without a time takes part in nothing
    const key = md.marks[li] && timed.has(li) ? keyOf(md.lines[li]) : null;
    if (key && !md.ebarOf.has(li)) {
      // The recording gives the key here: a stop of its own, before or after the words of the section it is written in.
      // Between the words it stays part of the section, which would else be cut in two.
      let more = false; for (let j = oi + 1; j < md.order.length && !md.labels[md.order[j]]; j++) if (hasWords(md.order[j])) { more = true; break; }
      if (!words || !more) {
        const x = { name: key.text, raw: '', short: '♪' + keyShort(key.key), lines: [li], segs: [md.lineSegs[li][0].index] };
        if (cur && !words && more) navSecs.splice(navSecs.indexOf(cur), 0, x); else navSecs.push(x);
        return;
      }
    }
    if (hasWords(li)) words = true;
    if (cur && md.lineSegs[li]?.length) { cur.lines.push(li); cur.segs.push(...md.lineSegs[li].map((x: any) => x.index)); }
  });
  navSecs = navSecs.filter((x: any) => x.segs.length);
  // Start time of each section in what is playing now (this verse, this voice part).
  const vc = verses(), fwd = vc && vc.md === md && vc.v > 0 ? vc.map.fwd : null;
  const an = src.an, r = routeSegs(an, md, fwd), p = textPart(), secOf = new Map();
  navSecs.forEach((x: any, k: any) => x.segs.forEach((i: number) => secOf.set(i, k)));
  an.forEach((a, k) => { const sk = secOf.get(r[k]); if (sk == null || !forPart(a, p, md)) return; const x = navSecs[sk]; if (x.t == null || a.t < x.t) x.t = a.t; });
  // Lines without a time count with the estimated time of their bar (est), as they light up (textTimes; Dan 2026-12-31).
  const timedAn = new Set(an), has = new Set(r);
  for (const a of textTimes(an, md, true)) {
    const i = timedAn.has(a) ? -1 : segOf(a, md), x = has.has(i) || !forPart(a, p, md) ? null : navSecs[secOf.get(i)];
    if (x && (x.t == null || a.t < x.t)) { x.t = a.t; x.est = true; }
  }
  // "[Chorus = Ch]" once: every later [Chorus] gets the same short name.
  const own = new Map(); for (const l of md.labels) if (l && /=/.test(l)) { const si = secInfo(l); own.set(si.disp.toLowerCase(), si.short); }
  navSecs.forEach((x: any) => { x.short ??= /=/.test(x.raw) ? navShort(x.raw) : own.get(x.name.toLowerCase()) ?? navShort(x.raw); });
}
function navJump(k: string | number) {
  const x = navSecs[k]; if (!x) return;
  lastUserScroll = 0; compUserScroll = 0;
  if (x.bar) return navToBar(x);
  const src = navSrc(); if (!src) return;
  const el = src.els[x.segs[0]];
  if (x.est && barsPlay()) seekPlay(x.t + 5);   // its lines may have no time to tap
  else if (el?.isConnected) el.click();
  else {   // no text on screen (sheet music only): switch the verse the way a tap on its line would, then seek
    const vc = verses();
    if (vc && vc.md === src.md && vc.vi.count > 1) {
      const b = vc.vi.blockOfLine.get(src.md.segs[x.segs[0]]?.line), cur = piece.verse || 0;
      const want = b?.base ? b.verse : b?.timed ? 0 : cur;
      if (want !== cur) { setVerse(want); navBuild(); }
    }
    const t = navSecs[k]?.t; if (t != null) seekPlay(t + 5); else toast(tx('This section has no timing in what is playing now.'));
  }
  // Put the section's first line where the current line usually sits, not at the top of the pane.
  if (el?.isConnected) requestAnimationFrame(() => { lastUserScroll = 0; compUserScroll = 0; letFollow(); follow(el, false, null, src.pane === main.parentNode ? main : compMain); });
}
// A section marked on a bar: play from its time, else from the point before it, and show the bar.
function navToBar(x: any) {
  const { sv } = viewsOf(piece), t = x.t ?? x.near, { n, si, i } = x.bar, sy = pageSystems(sv?.score, n)[si]; if (!sy) return;
  letFollow();
  if (t != null) seekPlay(t + 5);
  const pt = [sy.bars![i], (sysTop(sy) + sysBot(sy)) / 2], box = sv!.active ? main : splitOn() ? compMain : null, pg = box && pageAt(sv!.active ? scoreEl : compEl, n, pt); if (!pg) return;
  requestAnimationFrame(() => { if (!pg.isConnected) return; const to = followSpot(box!, pg, true, pt, restOf(box!), null, null); glide(box!, to.top, to.left); });
}
// Loop from a section's start to the next section that starts later. Rehearsal letters on bars don't cut a section of the
// text short, nor the other way round.
function navLoop(k: string | number) {
  const x = navSecs[k]; if (!x) return;
  if (x.t == null) return toast(tx('This section has no timing in what is playing now.'));
  const kin = navSecs.filter((y: any) => y.both || x.both || !y.bar === !x.bar);
  const later = kin.map((y: any) => y.t).filter((t: any) => t != null && t > x.t + 500).sort((a: any, b: any) => a - b);
  loopSpan(x.t, later[0] ?? Math.round((audio.duration || 0) * 1000), x.name);
}
function loopSpan(a: number, b: number, name: string) {
  loopA = a; loopB = b;
  if (!loopB || loopB <= loopA!) { loopA = loopB = null; return; }
  updateLoopBtn(); seekPlay(loopA!); toast(tx('Looping {name}. Tap the loop button to stop.', { name }), 3500);
}
// Tap jumps; holding (when turned on) loops the section.
function navBtn(k: number, cls: string, label: string) {
  const x = navSecs[k];
  const b = h('button', { type: 'button', class: cls, 'data-k': k, 'aria-label': (navOn('hold') && !viewOn() ? tx('{name}. Hold to loop it', { name: x.name }) : x.name), title: x.name }, label);
  let tm = 0;
  b.addEventListener('pointerdown', () => { if (!navOn('hold') || viewOn()) return; clearTimeout(tm); tm = setTimeout(() => { navHeld = Date.now(); if (navigator.vibrate) try { navigator.vibrate(15); } catch {} navLoop(k); }, 550); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(tm));
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.onclick = () => { if (Date.now() - navHeld < 700) return; navJump(k); };
  return b;
}
function navRender() {
  navBuild();
  const show = navSecs.length > 0;
  const tabs = $('#navTabs'); tabs.textContent = ''; tabs.hidden = !(show && navOn('tabs'));
  // A section with no timing in what is playing now (another verse of a one-verse track) is shown faded.
  if (!tabs.hidden) navSecs.forEach((x: any, k: any) => tabs.append(navBtn(k, 'navtab' + (x.t == null ? ' untimed' : ''), x.short)));
  document.querySelectorAll<HTMLElement>('.navmap').forEach(e => e.remove()); document.querySelectorAll<HTMLElement>('.pane.hasmap, .cpane.hasmap').forEach(e => e.classList.remove('hasmap'));
  const src = navSrc();
  if (show && navOn('map') && (!learnOn || ls.get('learnMap'))) {   // full screen has a button to show it
    const m = h('nav', { class: 'navmap', 'aria-label': tx('Sections') });
    navSecs.forEach((x: any, k: any) => { const b = navBtn(k, 'navmap-b', x.name); b.style.flexGrow = String(x.lines.length || 1); m.append(b); });
    const pane = src?.pane || main.parentNode; pane.append(m); pane.classList.add('hasmap');
  }
  navMarks(); navLayout(); navCur = -2; navTick(nowMs()); syncLearn();
}
// Section buttons lined up with the position bar: each timed button starts above its mark and reaches to the next
// section, like a strip of the song. Every button keeps a full size (≥ 44 px); crowded short sections shift just
// enough for that. Sections with no timing in this pass take room from the timed section before them, never from the
// marks after them; what doesn't fit is outside the bar, and the row scrolls to it.
// Names are written out wherever the button has the room, and shortened (V1, C) only where it hasn't.
const NAV_MIN = 44, NAV_GAP = 3;   // smallest button (a thumb's tap) and the space between two, px
let navBase = 0;   // the scroll position where the buttons line up with the marks
function navLayout() {
  const tabs = $('#navTabs'), dock = $('#dock');
  tabs.classList.remove('aligned'); tabs.style.paddingLeft = ''; dock.classList.remove('navlines');
  const inner0 = tabs.querySelector('.navstrip'); if (inner0) tabs.append(...inner0.children), inner0.remove();
  const bs = [...tabs.children]; bs.forEach(b => { b.style.left = ''; b.style.width = ''; b.style.flexGrow = ''; });
  // How wide each button must be for its full and its short name.
  const natural = (key: string) => { bs.forEach((b, i) => { b.textContent = navSecs[i][key]; b.style.minWidth = '0'; }); return bs.map(b => Math.ceil(b.getBoundingClientRect().width) + 1); };
  const full = tabs.hidden ? [] : natural('name'), short = tabs.hidden ? [] : natural('short');
  bs.forEach(b => { b.style.minWidth = ''; });
  const write = (room: number[]) => bs.forEach((b, i) => { b.textContent = full[i] <= room[i] ? navSecs[i].name : navSecs[i].short; });
  const sum = (a: any[]) => a.reduce((x: any, y: any) => x + y, 0);
  // A plain row over the full width: buttons as wide as their stretch of the bar (`len`) when that fits on screen;
  // otherwise room goes to full names first, then to the sections by how long they last.
  const plainRow = (len?: number[]) => {
    const gaps = 2 + 6 * (bs.length - 1), least = short.map(v => Math.max(NAV_MIN, v)), long = least.map((v, i) => Math.max(v, len?.[i] || 0));
    const w = [...(sum(long) + gaps <= tabs.clientWidth ? long : least)]; let left = tabs.clientWidth - gaps - sum(w);
    bs.map((_, i) => i).sort((a, b) => (full[a] - w[a]) - (full[b] - w[b])).forEach(i => { const need = full[i] - w[i]; if (need > 0 && need <= left) { w[i] = full[i]; left -= need; } });
    bs.forEach((b, i) => { b.style.width = w[i].toFixed(1) + 'px'; if (len) b.style.flexGrow = len[i].toFixed(1); });
    write(w);
  };
  navLines();
  const d = (audio.duration || 0) * 1000, seek = $('#seek');
  if (tabs.hidden || !navOn('align') || !d || !seek.offsetWidth || !bs.length) { if (!tabs.hidden && bs.length) plainRow(); return; }
  const W = seek.offsetWidth - 16, off = seek.getBoundingClientRect().left - tabs.getBoundingClientRect().left + 8;
  const n = bs.length, slot = (a: any[]) => a.map((v: number) => Math.max(NAV_MIN, v + NAV_GAP)), roomy = sum(slot(full)) <= W, min = slot(roomy ? full : short), at = navSecs.map((x: any) => x.t != null && x.t < d ? x.t / d * W : null);
  const timed = at.flatMap((v: any, i: number) => v == null ? [] : [i]); if (!timed.length) return plainRow();
  // Comfortable: its position bar is short (speed and time sit beside it), so when the full names don't all fit above
  // it the buttons become a plain row over the full width instead of starting halfway and drifting off their marks. Longer
  // sections still get the wider buttons.
  if (dock.classList.contains('skin-large') && !roomy) {
    const len = bs.map(() => 0); timed.forEach((i: number, q: any) => { len[i] = Math.max(0, (at[timed[q + 1]] ?? W) - at[i]!); });
    return plainRow(len);
  }
  const room = (i: number, j: number) => { let r = 0; for (let k = i; k < j; k++) r += min[k]; return r; };   // full-size buttons i … j-1
  const first = timed[0], last = timed[timed.length - 1], x = new Array(n), w = [...min];
  timed.forEach((i: number, q: any) => { x[i] = q ? Math.max(at[i]!, x[timed[q - 1]] + room(timed[q - 1], i)) : at[i]; });
  // Short sections at the end of the song: move back inside the bar when all timed sections fit in it.
  if (room(first, last + 1) <= W) for (let q = timed.length - 1, end = W; q >= 0; q--) {
    const i = timed[q]; x[i] = Math.min(x[i], end - (q === timed.length - 1 ? min[i] : room(i, timed[q + 1]))); end = x[i];
  }
  timed.forEach((i: number, q: any) => {
    const next = timed[q + 1] ?? n, end = next < n ? x[next] : W;
    w[i] = Math.max(min[i], end - x[i] - room(i + 1, next));
    for (let k = i + 1; k < next; k++) x[k] = x[k - 1] + w[k - 1];
  });
  for (let k = first - 1; k >= 0; k--) x[k] = x[k + 1] - w[k];
  const before = Math.max(0, -x[0]);   // untimed sections ahead of the first mark, left of the bar
  const strip = h('div', { class: 'navstrip' });
  bs.forEach((b, i) => { b.style.left = (x[i] + before).toFixed(1) + 'px'; b.style.width = (w[i] - NAV_GAP).toFixed(1) + 'px'; strip.append(b); });
  write(w.map(v => v - NAV_GAP));
  const right = x[n - 1] + w[n - 1];
  // Wide enough that the row can scroll until the first timed button sits on its mark.
  strip.style.width = Math.ceil(before + Math.max(right, W, before ? tabs.clientWidth - Math.max(0, off) - 8 : 0)) + 'px';
  tabs.append(strip); tabs.classList.add('aligned'); tabs.style.paddingLeft = Math.max(0, off).toFixed(1) + 'px';
  tabs.classList.toggle('fits', !before && right <= W + 1);
  navBase = before; tabs.scrollLeft = before; navMore();
  navLines();
}
// A small arrow at the left edge while there are section buttons scrolled out of sight there.
function navMore() { const t = $('#navTabs'); t.classList.toggle('more', t.classList.contains('aligned') && t.scrollLeft > 4); }
// Optional thin lines from each button down to its mark: always for the playing section, for all of them while
// a finger is on the bar or the buttons.
function navLines() {
  const dock = $('#dock'); let svg = dock.querySelector('svg.navlines'); svg?.remove();
  const tabs = $('#navTabs'), lay = $('#navMarks');
  if (!navOn('lines') || tabs.hidden || lay.hidden) { dock.classList.remove('navlines'); return; }
  dock.classList.add('navlines');
  const dr = dock.getBoundingClientRect(), lr = lay.getBoundingClientRect(), tr = tabs.getBoundingClientRect();
  const d = (audio.duration || 0) * 1000, w = $('#seek').offsetWidth - 16;
  const NS = 'http://www.w3.org/2000/svg';
  svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'navlines'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', dr.width); svg.setAttribute('height', dr.height);
  const y1 = tr.bottom - dr.top - 1, y2 = lr.top - dr.top + lr.height / 2 - 9;   // top of the tick
  tabs.querySelectorAll('.navtab').forEach((b: any) => {
    const x = navSecs[+b.dataset.k]; if (x?.t == null || x.t >= d) return;
    const br = b.getBoundingClientRect(), mx = lr.left - dr.left + 8 + x.t / d * w;
    let bx = tabs.classList.contains('aligned') ? br.left - dr.left + 1.5 : br.left - dr.left + br.width / 2;
    bx = Math.max(tr.left - dr.left, Math.min(tr.right - dr.left, bx));   // scrolled out of sight: stick to the edge
    const pth = document.createElementNS(NS, 'path'), my = (y1 + y2) / 2;
    pth.setAttribute('d', `M${bx.toFixed(1)} ${y1.toFixed(1)} C${bx.toFixed(1)} ${my.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)}`);
    pth.setAttribute('data-k', b.dataset.k); if (+b.dataset.k === navCur) pth.classList.add('on');
    svg.append(pth);
  });
  dock.append(svg);
}
function navMarks() {
  const lay = $('#navMarks'); lay.textContent = '';
  const d = (audio.duration || 0) * 1000;
  lay.hidden = !(navSecs.length && navOn('marks') && d);
  if (lay.hidden) return;
  lay.style.left = $('#seek').offsetLeft + 'px'; lay.style.width = $('#seek').offsetWidth + 'px';
  const w = $('#seek').offsetWidth - 16; let lastPx = -1e9;
  const btns = navOn('tabs') && navOn('align');   // the buttons above already name each mark
  lay.classList.toggle('labels', !btns);
  for (const x of navSecs) if (x.t != null && x.t < d) {
    const px = x.t / d * w, lab = !btns && px - lastPx >= 24; if (lab) lastPx = px;   // labels only where they don't collide
    lay.append(h('span', { class: 'navmark', style: `left:${(8 + px).toFixed(1)}px` }, lab ? h('i', { text: x.short }) : null));
  }
}
// Letting go of the position slider near a section start lands on it.
function navSnap(ms: number) {
  if (!navOn('marks') || !navSecs.length) return ms;
  const d = (audio.duration || 0) * 1000, w = $('#seek').offsetWidth - 16; if (!d || w <= 0) return ms;
  let best = ms, bd = 14;
  for (const x of navSecs) if (x.t != null) { const px = Math.abs(x.t - ms) / d * w; if (px < bd) { bd = px; best = x.t + 5; } }
  return best;
}
function navTick(t: number) {
  if (!navSecs.length || manualOn()) return;
  let k = -1, bt = -1; navSecs.forEach((x: any, i: number) => { if (x.t != null && x.t <= t + 50 && x.t >= bt) { bt = x.t; k = i; } });
  if (k === navCur) return; navCur = k;
  document.querySelectorAll<HTMLElement>('.navtab, .navmap-b, svg.navlines path').forEach(b => b.classList.toggle('on', +(b as HTMLElement).dataset.k! === k));
  const cur = document.querySelector<HTMLElement>('.navtab.on'); if (cur) { const p = $('#navTabs'), l = cur.getBoundingClientRect().left - p.getBoundingClientRect().left + p.scrollLeft; if (l < p.scrollLeft || l + (cur as HTMLElement).offsetWidth > p.scrollLeft + p.clientWidth) p.scrollTo({ left: p.classList.contains('aligned') && l >= navBase && l + (cur as HTMLElement).offsetWidth <= navBase + p.clientWidth ? navBase : l - 40, behavior: 'smooth' }); }
}
function navSkip(dir: number) {
  const t = nowMs(), ts = navSecs.map((x: any) => x.t).filter((x: any) => x != null).sort((a: any, b: any) => a - b);
  const to = dir > 0 ? ts.find((x: any) => x > t + 300) : [...ts].reverse().find(x => x < t - 1500);
  if (to == null) { if (dir < 0) return seekTo(0); return toast(tx('That was the last section.')); }
  lastUserScroll = 0; compUserScroll = 0; seekTo(to + 5);
}
let navT = 0; function navSoon() { clearTimeout(navT); navT = setTimeout(() => { if (piece) navRender(); }, 60); }


