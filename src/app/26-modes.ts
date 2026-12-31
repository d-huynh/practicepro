/* ---------- Modes ---------- */
const HINTS: any = {
  lyrics: { practice: '', sync: tx('Tap ● to record times. Type [ at the start of a line for parts and sections. Enter = new line, Ctrl+Enter = new line with the same voice, Shift+Enter or | = soft break, @- = no score point.'), breaks: tx('Tap a word to start a new segment there. Tap again to remove.') },
  pages: { practice: '', sync: tx('Tap the page where you are looking as it plays, or add Points first.'), breaks: '', points: '',
    crop: tx('Auto crop straightens the pages, lines up their staves, hides ugly edges and sets margins. Crop hides what is outside its frame. Margins only say how far the score scrolls and what fills the width. Align moves the dashed lines that say where the music of a page starts and ends.') },
};
// Older "[Men]" / "[Women]" tags become "[T+B]" / "[S+A]" when the lyrics are edited (same meaning).
function renameOldPartTags() {
  const sc = piece?.score; if (sc?.kind !== 'lyrics' || !/\[\s*(?:men|women)\s*\]/i.test(sc.text || '')) return;
  const map: any = { men: 'T+B', women: 'S+A' };
  const lines = sc.text!.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((line, li) => {
    const m = line.match(/^(\s*)\[\s*(men|women)\s*\]/i); if (!m) return;
    const nw = m[1] + '[' + map[m[2].toLowerCase()] + ']', d = nw.length - m[0].length;
    lines[li] = nw + line.slice(m[0].length); if (!d) return;
    for (const a of piece.anchors || []) if (a.line === li && a.ch! >= m[0].length) a.ch! += d;
    for (const bk of sc.breaks || []) if (bk[0] === li && bk[1] >= m[0].length) bk[1] += d;
  });
  sc.text = lines.join('\n'); savePiece();
}
// Recording times: the record button beside Play shows or hides the row with Next, “For” and Undo. It never starts or
// stops the player, so the voice can be picked and the thumb is on Next before the music starts.
const canRec = () => mode === 'sync' && !!piece?.score && !videoOnly();
const recording = () => recOn && mode === 'sync';
const textHint = () => recording() ? tx('Press play, then Next as each underlined line starts.') : HINTS.lyrics.sync;
function setRec(on: boolean) {
  if (on === recOn || (on && !canRec())) return;
  recOn = on; if (!on) rerec = null;
  barRun = barGoal = null; if (on) lastUserScroll = 0;
  // “For” shows only while recording, so with recording off edits are for All; the choice comes back with the next recording.
  const f = on ? recFor : ''; if (!on) recFor = editFor;
  if (f !== editFor) setEditFor(f);
  setMode(mode, true); refreshGutter(); highlight(true);
}
function syncRecUi() {
  const b = $('#recBtn'), on = recording();
  b.hidden = !canRec(); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.title = on ? tx('Stop recording times') : tx('Record times'); b.setAttribute('aria-label', tx('Record times'));
  placeRecRow();
  updateTimes();   // tenths of a second only while recording
  syncUndoIco();
}
// With the recording row hidden, Undo for time changes sits in the player bar once there is something to undo.
// Over the text it is in the toolbar.
function syncUndoIco() { $('#undoIco').hidden = !canRec() || recOn || textEdit() || !undoStack.length; syncTextUndo(); }
function setMode(m: string, silent?: boolean) {
  if (m === 'sync') autoTidy(renameOldPartTags);
  if (m !== 'sync') commitLyricEdits(); else if (rawTa?.isConnected) applyRaw();
  if (m === 'breaks' && piece.score?.kind !== 'lyrics') m = 'practice';
  if ((m === 'points' || m === 'crop') && !isPages()) m = 'practice';
  if (m !== mode) rerec = null;
  const leftPrev = prevOn && m !== 'sync'; if (leftPrev) prevOn = false;
  const turned = (mode === 'practice') !== (m === 'practice') && !viewBusy;   // between practice and Edit
  if (mode === 'practice' && m !== 'practice') setLearn(false);
  if (m === 'points' && mode !== 'points') ptAdd = true;
  mode = m; if (turned) keepPlace(m !== 'practice'); takeActive = false; navSoon(); $('#pieceView').classList.toggle('practicing', m === 'practice');
  [...$('#modeCtl').children].forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m ? 'true' : 'false'));
  const ed = m !== 'practice'; $('#editBar').hidden = true; $('#timesBtn').hidden = !ed; $('#modeCtl').hidden = true; $('#tpanel').hidden = !ed || !tpOpen; if (ed && tpOpen) requestAnimationFrame(renderTPanel);
  const eb = $('#editBtn'); eb.setAttribute('aria-pressed', ed ? 'true' : 'false'); eb.textContent = ed ? tx('Done') : tx('Edit'); eb.setAttribute('aria-label', ed ? tx('Done editing') : tx('Edit timings, points and text'));
  main.className = 'mode-' + m;
  const kind = piece.score?.kind === 'lyrics' ? 'lyrics' : 'pages';
  $('#hint').textContent = piece.score ? HINTS[kind][m] : ''; $('#hint').classList.remove('expanded'); $('#hint').setAttribute('aria-expanded', 'false');
  if (m === 'practice') recOn = false;
  syncRecUi(); updateRerecUi();
  renderForBtn(); renderTrackRow();
  $('#loopBtn').hidden = m === 'sync';
  if (videoOnly()) $('#hint').textContent = piece.anchors.length ? '' : tx('Add timestamps like “0:45” at the start of lyric lines (⋯ › Edit lyrics) to link lines to the video.');
  const stepper = kind === 'lyrics' || points().length > 0 || barRec();
  $('#nextBtn').hidden = !stepper;
  $('#undoBtn').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span>' + tx('Undo') + '</span>'; $('#undoBtn').setAttribute('aria-label', tx('Undo'));
  $('#undoBtn').style.flex = stepper ? '' : '1';
  $('#undoBtn').style.minHeight = stepper ? '' : '40px';
  syncPdfBar();
  if (m !== 'sync' && m !== 'points') ptEdit = false;
  if (kind === 'lyrics' && m === 'sync') $('#hint').textContent = textHint();
  if (kind === 'pages' && m === 'sync') $('#hint').textContent = points().length && !recOn ? tx('Tap ● to record times. To add, move or remove points, tap Point.') : points().length ? tx('Press Next as the music reaches each point. To add, move or remove points, tap Point.') : tx('Tap Point to add numbered points, then press play and Next at each one.');
  if (barRec()) $('#hint').textContent = barHint();
  if (ptOn()) { if (selPoint == null || selPoint >= points().length) selPoint = points().length - 1; updatePointsHint(); }
  if (piece.score?.kind === 'lyrics' && (leftPrev || (scoreEl.isContentEditable || !!rawTa?.isConnected) !== lyricEditable())) renderLyrics();
  syncTextBtns();
  if (isPages()) { renderDots(); renderMargins(); }
  if (splitOn()) { renderCompPoints(); if (piece.alt?.score?.kind === 'lyrics' && compEl.classList.contains('editing') !== (m !== 'practice')) renderComp(); }
  if (m !== 'practice') autoFirstTime();
  markEditPane();
  renderStepRow(); ensureClock(); syncViewOnly();
  if (!silent) highlight(true);
  syncLine(); syncRow(); for (const box of [main, compMain]) syncRoom(box);
}
$('#modeCtl').addEventListener('click', (e: UiEvent) => { const b = e.target.closest<HTMLElement>('button[data-mode]'); if (b) setMode((b as HTMLElement).dataset.mode!); });
$('#editBtn').addEventListener('click', () => {
  if (piece?.noViews) { piece.noViews = false; savePiece(); renderViewCtl(); }
  if (mode !== 'practice') { setMode('practice'); return; }
  if (videoOnly() && !isPages()) return editToolsSheet();
  const tool = lastTool.get(piece.id); setMode(videoOnly() ? 'points' : 'sync'); openTool(tool);
});
// Timings panel (Edit mode): every timing with nudges; tap the time to hear it.
let tpOpen = false, tpT = 0;
function tpLabel(a: Anchor) {
  if (a.page != null) { const pts = points(), k = a.pid ? pts.findIndex(q => q.id === a.pid) : -1; return k >= 0 ? tx('Point {n} · page {page}', { n: k + 1, page: a.page + 1 }) : tx('Page {page} spot', { page: a.page + 1 }); }
  return anchorLabel(a);
}
function setTPanel(on: boolean) { tpOpen = on; $('#tpanel').hidden = !on || mode === 'practice'; $('#timesBtn').setAttribute('aria-pressed', on ? 'true' : 'false'); if (on) { letFollow($('#tpList')); renderTPanel(); } }
window.tpDirty = () => { if (!tpOpen || $('#tpanel').hidden) return; cancelAnimationFrame(tpT); tpT = requestAnimationFrame(renderTPanel); };
// One list of timestamps: each row can carry a lyric line, a score point, both, or neither (added, linked later).
function tpRows() {
  const { lv, sv } = viewsOf(piece), rows = [];
  const lmd = lv ? (lv.active ? model || lyricModel(lv.score) : lyricModel(lv.score)) : null;
  const mp = lv && sv ? linkMaps(sv, lv.score, lmd!) : null;
  if (sv) for (const a of ownOnly(viewAnchors(piece, sv))) rows.push({ t: a.t, pa: a });
  if (lv) for (const a of viewAnchors(piece, lv)) { const r = a.id && rows.find(x => !x.la && x.pa?.id === a.id); if (r && (!a.via || mp!.jumps.has(segOf(a, lmd!)))) r.la = a; else if (!a.via) rows.push({ t: a.t, la: a }); }   // a line that only follows its point (Auto) is not a link: it isn't named
  for (const a of piece.loose || []) rows.push({ t: a.t, lo: a });
  rows.sort((a, b) => a.t - b.t);
  return { rows, lv, sv, lmd };
}
const loosePt = (l: any, pts: Point[]) => l?.pid ? pts.findIndex(q => q.id === l.pid) + 1 : 0;   // the point a replaced time was for
function renderTPanel() {
  const list = $('#tpList'); if (!piece || $('#tpanel').hidden) return;
  const keep = list.scrollTop; list.textContent = '';
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  $('#tpCount').textContent = rows.length ? tx('{n} · tap a time to hear it', { n: rows.length }) : '';
  if (!rows.length) list.append(h('li', { class: 'muted small', style: 'padding:10px' }, tx('No timings yet. Press play and Next, or + Add.')));
  const segName = (a: Anchor) => { const k = segOf(a, lmd!); return k >= 0 ? lmd!.segs[k].text : tx('Line {n}', { n: a.line! + 1 }); };
  const ptName = (a: Anchor) => { const k = a.pid ? pts.findIndex(q => q.id === a.pid) : -1; return k >= 0 ? tx('Point {n}', { n: k + 1 }) : tx('Page {page} spot', { page: a.page! + 1 }); };
  rows.forEach((r, i) => {
    const nudge = (d: any) => h('button', { type: 'button', 'aria-label': (d > 0 ? tx('Later by {s} seconds', { s: Math.abs(d) / 1000 }) : tx('Earlier by {s} seconds', { s: Math.abs(d) / 1000 })), onclick: () => tpEdit(r, 'nudge', d) }, (d > 0 ? '+' : '−') + (Math.abs(d) / 1000).toFixed(1));
    const lab = h('span', { class: 'lab' },
      r.la ? h('span', { class: 'tl', text: '♪ ' + segName(r.la) }) : null,
      r.pa ? h('span', { class: 'tp', text: '● ' + ptName(r.pa) }) : null,
      !r.la && !r.pa ? h('span', { class: 'muted', text: loosePt(r.lo, pts) ? tx('Not linked, was point {n}', { n: loosePt(r.lo, pts) }) : tx('Not linked yet') }) : null,
      r.la && !r.pa ? lineConflicts(r.la).filter(c => !c.lo).map(c => h('span', { class: 'tconf', text: tx('Point {n} is at {time}.', { n: c.n, time: fmt(c.t, true) }) })) : null);
    const links = h('div', { class: 'lnk', hidden: !r.lo });
    if (lv) { const sel = h('select', { 'aria-label': tx('Lyric line'), onchange: (e: UiEvent) => tpEdit(r, 'line', e.target.value) }, h('option', { value: '' }, tx('♪ no line')), lmd!.segs.map((sg, k) => sg.with != null ? null : h('option', { value: k }, sg.text!.slice(0, 34)))); sel.value = r.la ? String(segOf(r.la, lmd!)) : ''; links.append(sel); }
    if (sv && pts.length) { const sel = h('select', { 'aria-label': tx('Score point'), onchange: (e: UiEvent) => tpEdit(r, 'point', e.target.value) }, h('option', { value: '' }, tx('● no point')), pts.map((q, k) => h('option', { value: k }, tx('Point {n} · p.{page}', { n: k + 1, page: q.page + 1 })))); sel.value = r.pa?.pid ? String(pts.findIndex(q => q.id === r.pa.pid)) : ''; links.append(sel); }
    const ap = anchorParts(r.la || r.pa || {}, lmd);
    if (r.la || r.pa) lab.prepend(h('button', { type: 'button', class: 'pchip', 'data-p': ap || 'all', 'aria-label': tx('For {partsLabel}. Change', { partsLabel: partsLabel(ap) }), onclick: (e: UiEvent) => { e.stopPropagation(); tagSheet(r); } }, partsLabel(ap)));
    lab.setAttribute('role', 'button'); lab.tabIndex = 0; lab.title = tx('Show on the score / in the lyrics');
    lab.onclick = () => tpShow(r, i);
    list.append(h('li', { class: 'tp-row' + (i === tpSel ? ' picked' : ''), 'data-t': r.t },
      h('button', { class: 'tt', type: 'button', 'aria-label': tx('Hear from {time}', { time: fmt(r.t, 1) }), onclick: () => { lastUserScroll = 0; seekTo(Math.max(0, r.t - 1000)); audio.play().catch(() => {}); } }, fmt(r.t, 1)),
      lab,
      h('div', { class: 'nd' }, nudge(-500), nudge(-100), nudge(100), nudge(500),
        links.childNodes.length ? h('button', { type: 'button', class: 'lkb', 'aria-label': tx('Link to a line or point'), onclick: () => { links.hidden = !links.hidden; } }, '🔗') : null,
        h('button', { type: 'button', class: 'del', 'aria-label': tx('Delete this timing'), onclick: () => tpEdit(r, 'delete') }, '✕')),
      links));
  });
  list.scrollTop = keep; tpFollow(true); renderTFoot();
}
// Tapping a row's label selects its score point and lyric line and brings them into view.
let tpSel = -1;
function tpBring(box: HTMLElement, el: HTMLElement, fy?: number | null | undefined) {
  if (!el || box.hidden) return;
  const br = box.getBoundingClientRect(), er = el.getBoundingClientRect();
  const y = er.top + (fy == null ? 0 : fy * er.height) - br.top;
  const panel = $('#tpanel'), pr = !panel.hidden && innerWidth < 720 ? panel.getBoundingClientRect() : null;
  const visH = pr ? Math.max(80, Math.min(br.bottom, pr.top) - br.top) : br.height;
  glide(box, box.scrollTop + y - visH * 0.35, box.scrollLeft);
}
function tpShow(r: any, i: number) {
  tpSel = i; lastUserScroll = compUserScroll = Date.now();
  $('#tpList').querySelectorAll('.tp-row.picked').forEach((e: any) => e.classList.remove('picked'));
  $('#tpList').children[i]?.classList.add('picked');
  clearPicks();
  const { lv, sv } = viewsOf(piece);
  if (r.pa) {
    const pts = sv!.score.points || [], k = r.pa.pid ? pts.findIndex(q => q.id === r.pa.pid) : -1;
    const root = sv!.active ? scoreEl : compEl, box = sv!.active ? main : compMain;
    if (sv!.active && k >= 0) { selPoint = k; renderDots(); updatePointsHint(); }
    const pg = root.querySelector(`.page[data-p="${r.pa.page}"]`);
    const el = k >= 0 && sv!.active ? root.querySelector(`.pnum[data-q="${k}"]`) : null;
    el?.classList.add('pick');
    if (pg) tpBring(box, pg, r.pa.pt[1]);
  }
  if (r.la) {
    const root = lv!.active ? scoreEl : compEl, box = lv!.active ? main : compMain, md = lv!.active ? model : compModel;
    const k = md ? segOf(r.la, md) : -1, el = k >= 0 ? root.querySelector(`.seg[data-i="${k}"]`) : null;
    if (el) { el.classList.add('pick'); tpBring(box, el); }
  }
  if (!r.pa && !r.la) toast(tx('This timestamp is not linked yet. Use 🔗 to link it.'));
}
function tpEdit(r: any, op: string, v?: string) {
  const { lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  const lList = lv ? viewAnchors(piece, lv) : null, pList = sv ? viewAnchors(piece, sv) : null;
  piece.loose = piece.loose || [];
  const drop = (list: any, a: any) => { const k = list.indexOf(a); if (k >= 0) list.splice(k, 1); };
  pushUndo(); takeActive = false;
  if (op === 'nudge') { for (const a of [r.la, r.pa, r.lo]) if (a) { a.t = Math.max(0, a.t + v); delete a.auto; } }
  else if (op === 'delete') { if (r.la) drop(lList, r.la); if (r.pa) drop(pList, r.pa); if (r.lo) drop(piece.loose, r.lo); }
  else if (op === 'line') { if (r.la) drop(lList, r.la); r.la = null; if (v !== '') { const sg = lmd!.segs[+v!]; r.la = { t: r.t, line: sg.line, ch: sg.ch }; lList!.push(r.la); } }
  else if (op === 'point') { if (r.pa) drop(pList, r.pa); r.pa = null; if (v !== '') { const q = pts[+v!]; r.pa = { t: r.t, page: q.page, pt: q.pt.slice(), pid: q.id }; pList!.push(r.pa); } }
  if (op === 'line' || op === 'point') { if (r.la || r.pa) { if (r.lo) drop(piece.loose, r.lo); } else if (!r.lo) piece.loose.push({ t: r.t }); }
  // Linking a section without words to a point by hand is a real link ("@N"), as opposed to following in order.
  if ((op === 'line' || op === 'point') && r.la && r.pa?.pid) { const mp = linkMaps(sv!, lv!.score, lmd!), k = segOf(r.la, lmd!), sg = lmd!.segs[k];
    if (weakSeg(lmd!, mp, k)) lv!.score.links = [...(lv!.score.links || [...mp.jumps].map(([x, i]) => ({ point: i + 1, line: lmd!.segs[x].line, ch: lmd!.segs[x].ch }))), { point: pts.findIndex(q => q.id === r.pa.pid) + 1, line: sg.line, ch: sg.ch }]; }
  for (const l of [lList, pList, piece.loose]) l?.sort((a, b) => a.t - b.t);
  deriveLinked(op === 'point' ? 'sheet' : 'lyrics'); refreshGutter();
  savePiece(); curIdx = -2; compIdx = -2; renderDots(); tick(); renderTPanel();
  if (audio.paused && audio.src && op === 'nudge') seekTo(r.t + v + 5, true);
}
// Reset: give the timestamps (all of them, in time order) to the score points 1, 2, 3... or to the lyric lines in order.
function tpClearLoose() { pushUndo(); takeActive = false; const n = piece.loose!.length; piece.loose = []; savePiece(); refreshGutter(); renderTPanel(); toast(txn('Removed {n} unlinked times. Undo brings them back.', n)); }
function tpReset(kind: string) {
  const { rows, lv, sv, lmd } = tpRows(), pts = sv?.score.points || [];
  const times = rows.map(r => r.t);
  piece.loose = piece.loose || [];
  pushUndo(); takeActive = false;
  let n = 0;
  if (kind === 'points') { const out = times.slice(0, pts.length).map((t, i) => ({ t, page: pts[i].page, pt: pts[i].pt.slice(), pid: pts[i].id })); n = out.length; setViewAnchors(piece, sv!, out); }
  else { const segs = lmd!.segs.filter(x => !x.fin && x.with == null), out = times.slice(0, segs.length).map((t, i) => ({ t, line: segs[i].line, ch: segs[i].ch })); n = out.length; setViewAnchors(piece, lv!, out); }
  const used = new Set([...(sv ? viewAnchors(piece, sv) : []), ...(lv ? viewAnchors(piece, lv) : [])].map(a => Math.round(a.t)));
  piece.loose = times.filter(t => !used.has(Math.round(t))).map(t => ({ t }));
  forgetTimes(); deriveLinked(); refreshGutter();
  vCache = null; savePiece(); curIdx = -2; compIdx = -2; renderDots(); tick(); highlight(true); renderTPanel();
  const left = times.length - n;
  toast((kind === 'points' ? txn('{n} timestamps given to the points in order.', n) : txn('{n} timestamps given to the lyric lines in order.', n)) + (left > 0 ? ' ' + txn('{n} left unlinked.', left) : ''), 4500);
}
function renderTFoot() {
  const f = $('#tpFoot'); f.textContent = '';
  const { lv, sv } = viewsOf(piece), hasPts = !!(sv && (sv.score.points || []).length);
  const nl = piece.loose?.length || 0; f.hidden = !lv && !hasPts && !nl;
  const mk = (kind: string, label: string) => { const b = h('button', { class: 'btn', type: 'button', onclick: () => { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = tx('Tap again to reset'); setTimeout(() => { b.classList.remove('armed'); b.textContent = label; }, 3000); return; } tpReset(kind); } }, label); return b; };
  f.append(...[h('span', { class: 'muted' }, tx('Reset in order:')), hasPts ? mk('points', tx('Points')) : null, lv ? mk('lyrics', tx('Text')) : null, nl ? h('button', { class: 'btn', type: 'button', onclick: tpClearLoose }, txn('Remove {n} unlinked', nl)) : null].filter(Boolean));
}
function tpAdd() {
  const t = Math.round(nowMs()); piece.loose = piece.loose || []; piece.loose.push({ t }); piece.loose.sort((a, b) => a.t - b.t);
  savePiece(); renderTPanel();
  const row = [...$('#tpList').children].find(x => +x.dataset.t === t); row?.scrollIntoView({ block: 'nearest' }); row?.querySelector('.lnk')?.removeAttribute('hidden');
  toast(tx('Added a timestamp at {time}. Link it to a line or point with 🔗.', { time: fmt(t, 1) }));
}
function tpFollow(force?: boolean) {
  if (!tpOpen || $('#tpanel').hidden) return;
  const list = $('#tpList'), t = nowMs(); let cur = null;
  for (const r of list.children) if (r.dataset.t != null && +r.dataset.t <= t + 30) cur = r;
  if (!force && cur?.classList.contains('cur')) return;
  list.querySelectorAll('.tp-row.cur').forEach((e: any) => e.classList.remove('cur'));
  if (!cur) return; cur.classList.add('cur');
  const lr = list.getBoundingClientRect(), rr = cur.getBoundingClientRect();
  if (!viewHeld(list) && (rr.top < lr.top || rr.bottom > lr.bottom)) list.scrollTop += rr.top - lr.top - lr.height / 3;
}
$('#timesBtn').addEventListener('click', () => setTPanel(!tpOpen));
$('#rawBtn').addEventListener('click', () => setTextLook(prevOn || !rawOn, false));
$('#txPrevBtn').addEventListener('click', () => setTextLook(rawOn, !prevOn));
$('#tpClose').addEventListener('click', () => setTPanel(false));
$('#tpAdd').addEventListener('click', tpAdd);

