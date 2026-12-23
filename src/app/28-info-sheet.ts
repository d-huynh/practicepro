/* ---------- More menu ---------- */
function pieceItems() {
  const del = h('button', { class: 'btn danger', onclick: () => {
    del.replaceWith(h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Delete this piece?')), h('span', { class: 'muted' }, tx('Its audio, score and timings are removed from this device.'))),
      h('button', { class: 'btn danger', onclick: deletePiece }, tx('Delete'))));
  } }, tx('Delete piece'));
  return [del, h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Share or back up')), h('span', { class: 'muted' }, tx('Save the piece as a file to send or keep.'))), h('button', { class: 'btn', onclick: shareSheet }, tx('Share'))), h('button', { class: 'btn', onclick: settingsSheet }, tx('Settings'))];
}
// Copies and playlists: in the Info sheet under "Edit details".
function copyItems() {
  return [h('button', { class: 'btn', onclick: async () => { const c = await duplicatePiece(piece.id); if (!c) return; closeSheet(); toast(tx('Made “{title}”.', { title: c.title })); goLibrary(); await openPiece(c.id); } }, tx('Duplicate this piece')), oldVersionBtn(),
    (() => { const s = playlistOrigin(piece); if (!s) return null;
      const b = h('button', { class: 'btn', onclick: () => b.replaceWith(h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Replace the playlist’s version?')),
        h('span', { class: 'muted' }, tx('“{title}” on this device gets this copy’s content, and this copy is removed.', { title: s.title || tx('Untitled') }))),
        h('button', { class: 'btn primary', onclick: () => replaceOrigin(s) }, tx('Replace')))) }, tx('Use this copy as the playlist’s version'));
      return b; })()];
}
/* ---------- Audio preview (Info sheet) ----------
   One preview player for the Info sheet, apart from the practice player: ▶ on a file or a track's audio row plays
   that file on its own. A trim row's bar shows the kept part with two handles; drag them, or play and tap
   "Start here" / "End here". Times are kept to the millisecond. */
const pv: any = { el: null, id: null, url: null, stopAt: null, raf: 0, views: new Set() };
async function pvLoad(id: string, again = false): Promise<boolean> {
  if (pv.id === id && pv.el) return true;
  pvStop();
  const m = await idb.get('media', id); let u = null, online = false;
  if (m?.blob) u = URL.createObjectURL(m.blob);
  else if (piece?.src?.k) { const b = await sealedBlob(id); if (b) u = URL.createObjectURL(b); }
  else { u = remoteUrl(id); online = !!u; }
  if (!u) { toast(tx('This audio isn’t on this device.')); return false; }
  const el = new Audio(); el.preload = 'auto'; el.src = u;
  pv.el = el; pv.url = u; pv.id = id; pv.stopAt = null;
  for (const ev of ['play', 'pause', 'ended', 'loadedmetadata', 'seeked']) el.addEventListener(ev, pvPaint);
  if (el.readyState < 1) await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); setTimeout(r, 8000); });
  if (online && el.error && !again && await movedOnline()) { pvStop(); return pvLoad(id, true); }
  return true;
}
function pvStop() {
  cancelAnimationFrame(pv.raf);
  if (pv.el) { pv.el.pause(); pv.el.removeAttribute('src'); pv.el.load(); }
  if (pv.url?.startsWith('blob:')) URL.revokeObjectURL(pv.url);
  pv.el = pv.url = pv.id = pv.stopAt = null; pvPaint();
}
const pvMs = () => pv.el ? pv.el.currentTime * 1000 : 0;
async function pvSeek(id: string, ms: number) { if (!(await pvLoad(id))) return; pv.el!.currentTime = Math.max(0, ms) / 1000; pvPaint(); }
async function pvPlay(id: string, from: number | null, to: null) {
  if (!(await pvLoad(id))) return;
  if (from != null) pv.el!.currentTime = Math.max(0, from) / 1000;
  pv.stopAt = to ?? null;
  if (!audio.paused) audio.pause();
  pv.el!.play().catch(() => {});
  const loop = () => {
    if (!pv.el || pv.el.paused) return;
    if (pv.stopAt != null && pvMs() >= pv.stopAt) { pv.el.pause(); pv.el.currentTime = pv.stopAt / 1000; }
    pvPaint(); pv.raf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(pv.raf); pv.raf = requestAnimationFrame(loop);
}
function pvPaint() { for (const v of [...pv.views]) { if (!v.el.isConnected) pv.views.delete(v); else v.paint(); } }
// ▶ / ⏸ for file id; plays from..to (a trim) and starts again at `from` once it reached the end.
async function pvToggle(id: string, from = 0, to?: any) {
  if (pv.id === id && pv.el && !pv.el.paused) { pv.el.pause(); return; }
  const at = pv.id === id && pv.el ? pvMs() : null, end = to ?? (pv.el?.duration * 1000 || Infinity);
  pvPlay(id, at == null || at < from - 1 || at >= end - 30 ? from : null, to);
}
// The bar for one file. trim (optional): { from: () => ms, to: () => ms|undefined, set(key, ms|undefined) }.
function pvBar(id: string, durMs: number, trim?: any, ...extra: (HTMLButtonElement | undefined)[]) {
  const btn: any = h('button', { class: 'btn icon pv-play', type: 'button', 'aria-label': tx('Play') });
  const inr = h('div', { class: 'pv-in' }), head = h('div', { class: 'pv-head' });
  const hs = trim ? h('div', { class: 'pv-h s', title: tx('Start') }) : null, he = trim ? h('div', { class: 'pv-h e', title: tx('End') }) : null;
  const bar = h('div', { class: 'pv-bar', role: 'slider', 'aria-label': tx('Position') }, h('div', { class: 'pv-line' }), inr, head, hs, he);
  const time = h('span', { class: 'pv-time small' });
  const dur = () => durMs || (pv.id === id && pv.el?.duration * 1000) || 0;
  let drag: any = null;   // { key, ms } while a handle is dragged
  const cur = (k: string) => drag?.key === k ? drag.ms : k === 'from' ? trim.from() : trim.to() ?? dur();
  const view = { el: bar, paint() {
    const d = dur(), mine = pv.id === id && pv.el, playing = mine && !pv.el!.paused;
    if (btn._p !== playing) { btn._p = playing; btn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY; } btn.setAttribute('aria-label', playing ? tx('Pause') : tx('Play'));
    bar.classList.toggle('on', !!mine);
    const pc = (ms: number) => d ? Math.min(100, Math.max(0, ms / d * 100)) + '%' : '0%';
    if (trim) { const a = cur('from'), b = cur('to'); inr.style.left = pc(a); inr.style.right = 'calc(100% - ' + pc(b) + ')'; hs!.style.left = pc(a); he!.style.left = pc(b); }
    else { inr.style.left = '0'; inr.style.right = '0'; }
    head.hidden = !mine; if (mine) head.style.left = pc(pvMs());
    time.textContent = drag ? fmtCs(drag.ms) : mine ? fmtCs(pvMs()) : d ? fmt(d) : '';
  } };
  pv.views.add(view);
  btn.onclick = () => pvToggle(id, trim ? trim.from() : 0, trim ? trim.to() : undefined);
  const msAt = (e: UiEvent) => { const r = bar.getBoundingClientRect(), d = dur(); return d ? Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d) : 0; };
  bar.onpointerdown = async (e: any) => {
    e.preventDefault();
    const r = bar.getBoundingClientRect(), d = dur(), px = (ms: number) => r.left + ms / d * r.width;
    if (trim && d) {
      const ds = Math.abs(e.clientX - px(cur('from'))), de = Math.abs(e.clientX - px(cur('to')));
      if (Math.min(ds, de) < 18) drag = { key: de < ds || (de === ds && e.clientX > px(cur('to'))) ? 'to' : 'from', ms: msAt(e) };
    }
    bar.setPointerCapture(e.pointerId);
    const move = (ev: any) => { if (drag) { const a = trim.from(), b = trim.to() ?? dur(); drag.ms = drag.key === 'from' ? Math.min(msAt(ev), b - 100) : Math.max(msAt(ev), a + 100); view.paint(); } else pvSeek(id, msAt(ev)); };
    bar.onpointermove = move;
    bar.onpointerup = bar.onpointercancel = () => {
      bar.onpointermove = bar.onpointerup = bar.onpointercancel = null;
      if (drag) { const { key, ms } = drag; drag = null; if (pv.id === id && pv.el) pv.el.currentTime = ms / 1000; trim.set(key, key === 'to' && ms >= dur() - 5 ? undefined : ms); }
    };
    if (!drag && !(await pvLoad(id))) return;
    move(e);
  };
  view.paint();
  const row = h('div', { class: 'pv-row' }, btn, bar, time);
  if (!trim) return row;
  const at = () => pv.id === id && pv.el ? Math.round(pvMs()) : null;
  const setAt = (key: string) => { const ms = at(); if (ms == null) return toast(tx('Play the audio, then tap here at the right moment.')); trim.set(key, ms); };
  const nudge = (d: number) => { if (pv.id !== id || !pv.el) return pvSeek(id, Math.max(0, trim.from() + d)); pv.el.currentTime = Math.max(0, pvMs() + d) / 1000; pvPaint(); };
  const b = (label: string, title: string, fn: any) => h('button', { class: 'btn', type: 'button', title, onclick: fn }, label);
  return h('div', { class: 'pv-box' }, row, h('div', { class: 'pv-tools' },
    b(tx('⇤ Start here'), tx('Set the start at the play position'), () => setAt('from')),
    b('−0.1', tx('Back 0.1 s'), () => nudge(-100)), b('+0.1', tx('Forward 0.1 s'), () => nudge(100)),
    b(tx('End here ⇥'), tx('Set the end at the play position'), () => setAt('to')),
    b(tx('▶ Hear end'), tx('Play the last 3 seconds before the end'), () => { const e = trim.to() ?? dur(); pvPlay(id, Math.max(trim.from(), e - 3000), e); }), ...extra));
}
// Track settings › Audio: the track's files in play order, one row each (track.segments, see trackList). A row can be
// trimmed (start/end in its file), duplicated to play again, moved, or removed. Timings follow the joined order.
function trackAudioBox(t: Track | null | undefined) {
  const box = h('div', { class: 'seg-box' });
  let l: any = [];
  const changed = async () => {
    l = (cleanSegments(l) || []).filter(s => !s.file || t!.more?.some((m: any) => m.id === s.file));
    // Appended files with no row left drop out of the track.
    const gone = (t!.more || []).filter((m: any) => !l.some((s: any) => s.file === m.id)).map((m: any) => m.id);
    if (gone.length) { t!.more = t!.more!.filter((m: any) => !gone.includes(m.id)); if (!t!.more.length) delete t!.more; }
    if (l.length === 1 && !l[0].file && !l[0].from && l[0].to == null && !t!.more) delete t!.segments; else t!.segments = l;
    if (t!.id === activeTrack) { if (gone.length) await prepExtras(t); applySegs(); }
    vCache = null; opCache = {};
    await savePiece(gone.length > 0); if (gone.length) { await gcMedia(gone); await checkMissing(); }
    updateTimes(); navSoon(); renderDots(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); draw();
    const len = trackLen(t), ls_ = box.closest<HTMLElement>('.tr-card')?.querySelector<HTMLElement>('.tr-main b .muted'); if (ls_ && len) ls_.textContent = ' · ' + fmt(len);
  };
  const playAt = async (ms: number) => { if (t!.id !== activeTrack) { piece.userTrack = t!.id; savePiece(); await loadTrack(t!.id); } playFrom(ms); };
  const draw = () => {
    // A copy of the list in play order; any change writes it back as the explicit list.
    l = trackList(t).map(x => ({ ...x }));
    box.replaceChildren();
    const ownRows = l.filter((s: any) => !s.file).length;
    let at = 0;
    l.forEach((sg: any, i: any) => {
      const f = rowFile(t, sg), fm = (!sg.file && t!.id === activeTrack && Math.round((audio.fileDuration || 0) * 1000)) || f?.durationMs || NaN, end = isFinite(fm) ? fm : Infinity;
      const start = at; at += Math.max(0, Math.min(sg.to ?? end, end) - Math.min(sg.from, end));
      const inp = (key: string) => {
        const x = h('input', { type: 'text', class: 'seg-t', autocomplete: 'off', value: sg[key] != null ? fmtMs(sg[key]) : '', placeholder: key === 'to' ? (isFinite(fm) ? fmtMs(fm) : 'end') : '0:00', 'aria-label': (key === 'from' ? tx('Start of {n}', { n: i + 1 }) : tx('End of {n}', { n: i + 1 })) });
        x.onchange = () => {
          const v = x.value.trim();
          if (!v || /^end$/i.test(v)) { if (key === 'to') delete sg.to; else sg.from = 0; }
          else if (typedMs(v) != null) sg[key] = typedMs(v);
          else { toast((key === 'to' ? tx('Type a time in the audio file, like 2:10 or 2:10.5, or leave it empty for the end.') : tx('Type a time in the audio file, like 2:10 or 2:10.5.'))); x.value = sg[key] != null ? fmtMs(sg[key]) : ''; return; }
          if (sg.to != null && sg.to <= sg.from) { toast(tx('The end has to come after the start.')); delete sg.to; }
          changed();
        };
        return x;
      };
      const mv = (d: number) => { const j = i + d; [l[i], l[j]] = [l[j], l[i]]; changed(); };
      // The track's own file stays in it: its last row can't be removed (remove the track instead).
      const lastOwn = !sg.file && ownRows === 1;
      box.append(h('div', { class: 'seg-item' + (missing.includes(f?.id!) ? ' missing' : '') },
        h('div', { class: 'seg-file small' }, h('span', { class: 'fl-kind' }, String(i + 1)), h('span', { class: 'seg-fname' }, f?.name || '?'),
          h('span', { class: 'muted' }, (isFinite(fm) ? ' · ' + fmt(fm) : '') + (missing.includes(f?.id!) ? ' · ' + tx('missing') : ''))),
        f?.id ? pvBar(f.id, isFinite(fm) ? fm : 0, { from: () => sg.from || 0, to: () => sg.to, set: (key: string, ms: number) => {
          if (key === 'from') sg.from = Math.max(0, ms || 0); else if (ms == null) delete sg.to; else sg.to = ms;
          if (sg.to != null && sg.to <= sg.from) { toast(tx('The end has to come after the start.')); return draw(); }
          changed();
        } }, h('button', { class: 'btn', type: 'button', 'aria-label': tx('Play from {n} ({time} in the track)', { n: i + 1, time: fmt(start) }), title: tx('Play the whole track from here ({time})', { time: fmt(start) }), onclick: () => { pvStop(); playAt(start); } }, tx('Track from here'))) : null,
        h('div', { class: 'tr-row seg-row' },
          inp('from'), h('span', { class: 'muted' }, '–'), inp('to'),
          h('span', { class: 'seg-btns' },
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Duplicate {n}', { n: i + 1 }), title: tx('Duplicate (plays again right after)'), onclick: () => { l.splice(i + 1, 0, { ...sg }); changed(); } }, '⧉'),
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move up'), disabled: i === 0 || undefined, onclick: () => mv(-1) }, '↑'),
            h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move down'), disabled: i === l.length - 1 || undefined, onclick: () => mv(1) }, '↓'),
            h('button', { class: 'btn icon danger', type: 'button', 'aria-label': tx('Remove {name}', { name: i + 1 }), title: lastOwn ? tx('The track’s own audio stays in it. Remove the track instead.') : undefined, disabled: lastOwn || undefined, onclick: () => { l.splice(i, 1); changed(); } }, '✕')))));
    });
    box.append(h('span', { class: 'muted small' }, (isFinite(at) ? tx('Played one after another, {time} in all.', { time: fmt(at) }) : tx('Played one after another.')) + ' ' + tx('Start and end trim each one (empty end = end of the file); ⧉ plays it again. The track’s timings follow this order.')),
      h('div', { class: 'seg-foot' },
        h('button', { class: 'btn', type: 'button', onclick: () => appendSheet(t) }, tx('+ Append audio')),
        h('button', { class: 'btn', type: 'button', title: tx('Use another file as this track’s audio; settings and timings stay'), onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', (f: File) => replaceTrackAudio(t, f)) }, tx('Replace audio…'))));
  };
  draw();
  return box;
}
const openTr = new Set();   // track settings (and folded sections) left open in the piece sheet
const sheetCaret = (on: boolean) => h('span', { class: 'caret', 'aria-hidden': 'true' }, on ? '▾' : '▸');
// All audio files of the piece, each once: track files and appended files.
function pieceAudio() {
  const out = new Map();
  for (const t of piece.tracks) for (const f of [t, ...(t.more || [])]) {
    const e = out.get(f.id) || { f, main: null, more: [] }; if (f === t) e.main = t; else e.more.push(t); out.set(f.id, e);
  }
  return [...out.values()];
}
const twoTapBtn = (label: string, go: any, text = '✕', armedText = tx('Remove?')) => {
  const b = h('button', { class: 'btn danger' + (text === '✕' ? ' icon' : ''), type: 'button', 'aria-label': label, onclick: () => {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = armedText; b.classList.remove('icon'); setTimeout(() => { b.classList.remove('armed'); if (text === '✕') b.classList.add('icon'); b.textContent = text; }, 3000); return; }
    go();
  } }, text);
  return b;
};
// Info › Timings (Dan 2026-12-16): each timing with the tracks that use it. A track can move to another timing
// or get a new one. Tracks of about the same length on separate timings (at most one of them timed) get a
// "Use one timing" suggestion, mostly for a new piece; adding audio already shares within 1.5 s.
const SAME_LEN_MS = 3000;
function timingGroups() {
  const gs = [];
  for (const t of byVoice(piece.tracks)) { const o = ownerOf(t); let g: any = gs.find(x => x.o === o); if (!g) gs.push(g = { o, tracks: [] }); g.tracks.push(t); }
  gs.forEach((g: any, i) => { g.k = i + 1; g.n = setsCount(setsOf(g.o)); g.lens = g.tracks.map(trackLen).filter(Boolean); g.len = g.lens[0] || 0; });
  return gs;
}
// Moves tracks between timings with every timing parked in its group, then loads the selected track's timing again.
function regroup(fn: any, msg: string) {
  parkLive(); fn();
  if (piece.tracks.some(x => x.id === activeTrack)) useTiming(activeTrack);
  timingReset(); savePiece(); renderDots(); tick(); highlight(true); refreshGutter(); navSoon(); if (tpOpen) renderTPanel(); renderTracks(); renderTrackRow();
  editToolsSheet(); if (msg) toast(msg, 4500);
}
const moveToTiming = (t: Track, o: string | null) => { releaseOwner(t); if (o) t.timingOf = o; else delete t.timingOf; };
function timingSuggestions(gs: any[]) {
  const out: any[] = [];
  for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i], b = gs[j], ls = [...a.lens, ...b.lens];
    if (!a.lens.length || !b.lens.length || (a.n && b.n) || Math.max(...ls) - Math.min(...ls) > SAME_LEN_MS) continue;
    if (out.some(s => s.from === a || s.from === b)) continue;
    out.push(b.n && !a.n ? { into: b, from: a } : { into: a, from: b });
  }
  return out;
}
function timingsSect(sect: any) {
  const gs: any = timingGroups(), name = (g: any) => tx('Timing {k}', { k: g.k }), labels = (l: any[]) => l.map((t: Track | null | undefined) => trackLabel(t!) + (trackLen(t) ? ' (' + fmt(trackLen(t)!) + ')' : '')).join(', ');
  const sugg = timingSuggestions(gs).map(s => h('div', { class: 'tm-sugg' },
    h('span', { class: 'small' }, tx('{a} and {b} are about the same length. Use one timing for them?', { a: labels(s.from.tracks), b: labels(s.into.tracks) })),
    h('button', { class: 'btn primary', type: 'button', onclick: () => regroup(() => { for (const t of s.from.tracks) moveToTiming(t, s.into.o); }, tx('{a} now use {timing}.', { a: s.from.tracks.map(trackLabel).join(', '), timing: name(s.into) })) }, tx('Use one timing'))));
  const cards = gs.map((g: any) => {
    const rows = g.tracks.map((t: any) => {
      const len = trackLen(t), off = len && g.len ? len - g.len : 0, alone = g.tracks.length === 1;
      const opts = [h('option', { value: '' }, name(g))];
      for (const x of gs) if (x !== g) opts.push(h('option', { value: 'g' + x.k }, tx('Use {timing}', { timing: name(x) })));
      if (!alone) { if (g.n) opts.push(h('option', { value: 'copy' }, tx('New timing, copied from this one'))); opts.push(h('option', { value: 'new' }, g.n ? tx('New timing, empty') : tx('New timing'))); }
      const sel = h('select', { class: 'tm-sel', 'aria-label': tx('Timing of {trackLabel}', { trackLabel: trackLabel(t) }) }, ...opts);
      const row = h('div', { class: 'fl-row' },
        h('span', { class: 'fl-name' }, h('span', null, trackLabel(t)), h('span', { class: 'muted small' }, (len ? ' · ' + fmt(len) : '') + (Math.abs(off) > 1500 ? ' · ' + (off > 0 ? '+' : '−') + fmt(Math.abs(off)) : ''))),
        opts.length > 1 ? sel : null);
      const go = (v: string) => {
        if (v === 'copy' || v === 'new') return regroup(() => { const c = v === 'copy' ? cloneJ(setsOf(g.o)) : {}; releaseOwner(t); delete t.timingOf; t.times = c; }, tx('{trackLabel} has its own timing now.', { trackLabel: trackLabel(t) }) + (v === 'copy' ? ' ' + tx('Retime it in Edit; the others stay as they are.') : ''));
        const x = gs.find((y: any) => 'g' + y.k === v); if (x) regroup(() => moveToTiming(t, x.o), tx('{trackLabel} now uses {timing}.', { trackLabel: trackLabel(t), timing: name(x) }));
      };
      sel.onchange = () => {
        const v = sel.value; if (!v) return;
        if (!(alone && g.n && v[0] === 'g')) return go(v);
        // Its timing would be lost: ask first.
        row.nextElementSibling?.classList.contains('tm-warn') && row.nextElementSibling.remove();
        row.after(h('div', { class: 'tm-warn' }, h('span', { class: 'small' }, txn('{trackLabel} is the only track on this timing. Its {n} times are dropped.', g.n, { trackLabel: trackLabel(t) })),
          h('button', { class: 'btn', type: 'button', onclick: (e: UiEvent) => { sel.value = ''; (e.target.parentNode as HTMLElement).remove(); } }, tx('Cancel')),
          h('button', { class: 'btn danger', type: 'button', onclick: () => go(v) }, tx('Move'))));
      };
      return row;
    });
    return h('div', { class: 'tr-card tm-card' + (g.tracks.some((t: any) => t.id === activeTrack) ? ' cur' : '') },
      h('div', { class: 'tm-head' }, h('b', null, name(g)), h('span', { class: 'small tr-tm' + (g.n ? '' : ' none') }, ' · ' + (g.n ? txn('{n} times', g.n) : tx('no timing yet')) + (g.len ? ' · ' + fmt(g.len) : ''))),
      h('div', { class: 'tm-body' }, ...rows));
  });
  return sect(tx('Timings'), ...sugg, ...cards,
    h('span', { class: 'muted small' }, tx('Tracks on one timing follow the same times; editing it changes it for all of them. New audio within 1.5 s of a track’s length joins that track’s timing.')));
}
// The piece sheet, the same for a new piece and for Info in Edit: Piece, Tracks, Files, then Verses and repeat.
function editToolsSheet(isNew?: boolean | undefined) {
  commitLyricEdits(); isNew = !!(isNew === true || piece.fresh);
  const panel = $('#sheetPanel'), keepY = !$('#sheet').hidden && panel.querySelector('.info-sect') ? panel.scrollTop : 0;
  const sect = (name: string, ...kids: (HTMLSpanElement | null)[]) => h('section', { class: 'info-sect' }, h('h3', null, name), ...kids);
  const title = h('input', { type: 'text', id: 'rnTitle', value: piece.title || '', placeholder: tx('e.g. Locus iste'), autocomplete: 'off' });
  const part = h('input', { type: 'text', id: 'rnPart', value: piece.part || '', placeholder: tx('Optional'), autocomplete: 'off' });
  const saveNames = () => { piece.title = title.value.trim() || piece.title; piece.part = part.value.trim(); $('#pTitle').textContent = piece.title || tx('Untitled'); renderTracks(); savePiece(); };
  title.onchange = saveNames; part.onchange = saveNames;
  const note = h('textarea', { id: 'rnNote', rows: 3, style: 'min-height:0;font-family:var(--f-ui)', placeholder: tx('Optional note for singers') });
  note.value = piece.note || '';
  note.onchange = () => { const v = note.value.trim(); if (v) piece.note = v.slice(0, 4000); else delete piece.note; noteCue(); savePiece(); };
  const toggle = (k: any) => { if (openTr.has(k)) openTr.delete(k); else openTr.add(k); editToolsSheet(); };
  const vids = getVideos(piece);
  const ytRow = (v: any) => h('div', { class: 'fl-row' }, h('span', { class: 'fl-kind yt' }, 'YouTube'),
    h('button', { class: 'fl-name', type: 'button', title: tx('Change this link'), onclick: () => ytSheet(v.track, v) }, h('span', null, v.track ? (v.url || ytUrl(v.id)).replace(/^https?:\/\/(www\.)?/, '') : v.name), v.track ? null : h('span', { class: 'muted small' }, ' · ' + tx('no audio'))),
    twoTapBtn(tx('Remove the link {name}', { name: v.name }), () => { piece.videos = vids.filter(x => x !== v); if (!piece.videos.length) delete piece.videos; videosChanged(); }));

  // Tracks: each one is an audio file (or several, played in a row), with its voice part, timing, verses, repeat and video.
  const trackCards = byVoice(piece.tracks).map(t => {
    const open = openTr.has(t.id), n = setsCount(setsOf(ownerOf(t))), tv = vids.filter(v => v.track === t.id);
    const files = [t, ...(t.more || [])], len = trackLen(t), rows = trackList(t);
    const tags = [timingState(t, true).replace(/^./, c => c.toUpperCase()) + (n ? ` (${n})` : ''), files.length > 1 ? txn('{n} files', files.length) : '', rows.length > files.length ? tx('repeats') : rows.some(r => r.from || r.to != null) ? tx('trimmed') : '', t.oneVerse ? tx('one verse') : '', tv.length ? 'YouTube' : ''].filter(Boolean);
    const head = h('div', { class: 'tr-head' },
      h('button', { class: 'tr-tog', type: 'button', 'aria-expanded': open ? 'true' : 'false', onclick: () => toggle(t.id) }, sheetCaret(open),
        h('span', { class: 'tr-main' }, h('b', null, h('span', { class: 'tr-title' }, trackLabel(t)), len ? h('span', { class: 'muted small' }, ' · ' + fmt(len)) : null),
          h('span', { class: 'small tr-tm' + (n ? '' : ' none') }, tags.join(' · ')))),
      (() => { const r0 = trackList(t)[0] || { from: 0 }, f0 = rowFile(t, r0) || t, b: any = h('button', { class: 'btn icon tr-pv', type: 'button', 'aria-label': tx('Listen to {name}', { name: trackLabel(t) }), title: tx('Listen'), onclick: () => pvToggle(f0.id, r0.from || 0, r0.to) });
        const v = { el: b, paint() { const on = !!(pv.id === f0.id && pv.el && !pv.el.paused); if (b._p !== on) { b._p = on; b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; } } }; pv.views.add(v); v.paint(); return b; })(),
      t.id === activeTrack ? h('span', { class: 'small tr-on' }, tx('Selected')) : h('button', { class: 'btn', type: 'button', onclick: async () => { piece.userTrack = t.id; savePiece(); await loadTrack(t.id); editToolsSheet(); } }, tx('Select')));
    if (!open) return h('div', { class: 'tr-card' + (t.id === activeTrack ? ' cur' : '') }, head);
    const lab = h('input', { type: 'text', value: trackLabel(t), 'aria-label': tx('Name of {name}', { name: t.name }), class: 'tr-lab' });
    const relabel = () => { lab.value = trackLabel(t); const ti = lab.closest<HTMLElement>('.tr-card')?.querySelector<HTMLElement>('.tr-title'); if (ti) ti.textContent = trackLabel(t); savePiece(); renderTracks(); renderTrackRow(); };
    lab.onchange = () => { let v = lab.value.trim(); if (v === tx(PART_NAMES.P)) v = PART_NAMES.P; if (v && v !== stripExt(t.name)) t.label = v; else if (t.parts?.length) t.label = partsName(t.parts); else delete t.label; relabel(); };
    const picker = trackPartsPicker(t, (old: any[], now: any[]) => {
      // The name follows the parts while it is still the automatic one.
      if (!t.label || t.label === partsName(old) || nameParts(t.label).join() === old.join()) { if (now.length) t.label = partsName(now); else delete t.label; }
      relabel();
    });
    const vn = verses()?.vi.count || 1;
    const vSeg = h('div', { class: 'segctl', role: 'group', 'aria-label': tx('Verses in this audio') },
      ...[[false, vn > 1 ? tx('All {vn}', { vn }) : tx('All')], [true, tx('One')]].map(([one, l]) => h('button', { type: 'button', 'aria-pressed': !!t.oneVerse === one ? 'true' : 'false', 'aria-selected': !!t.oneVerse === one ? 'true' : 'false', onclick: () => setOneVerse(t, one) }, l)));
    const sub = (name: string, ...kids: (HTMLSpanElement | null)[]) => h('div', { class: 'tr-sub' }, h('span', { class: 'lbl2' }, name), ...kids);
    return h('div', { class: 'tr-card open' + (t.id === activeTrack ? ' cur' : '') }, head,
      h('div', { class: 'tr-body' },
        sub(tx('Voice parts'), picker, h('span', { class: 'lbl2', style: 'margin-top:4px' }, tx('Name')), lab),
        sub(tx('Audio'), trackAudioBox(t)),
        sub(tx('Verses in this audio'), vSeg, t.oneVerse ? h('span', { class: 'muted small' }, tx('Every verse uses the first verse’s timings.')) : null),
        sub('YouTube', ...tv.map(ytRow), h('button', { class: 'btn', type: 'button', onclick: () => ytSheet(t.id) }, tx('+ YouTube link'))),
        h('div', { class: 'row', style: 'justify-content:flex-end;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', type: 'button', title: tx('A copy of this track with the same audio, settings and timings; replace its audio later'), onclick: () => duplicateTrack(t) }, tx('Duplicate track')),
          twoTapBtn(tx('Remove the track {trackLabel}', { trackLabel: trackLabel(t) }), () => removeTrack(t.id), tx('Remove track'), tx('Remove the track?')))));
  });
  const looseVids = vids.filter(v => !v.track || !piece.tracks.some(t => t.id === v.track));

  // Files: score (PDF or photos), the text, then audio. One compact line each.
  const ssc = isSheet(piece.score) ? piece.score : isSheet(piece.alt?.score) ? piece.alt!.score : null;
  const sfiles = scoreFiles(ssc), lv = lyricsView(piece);
  const fileRows = sfiles.map((it: any, i: any) => h('div', { class: 'fl-row' },
    h('span', { class: 'fl-kind' }, isPdfFile(it) ? 'PDF' : tx('Photo')),
    h('span', { class: 'fl-name' }, h('span', null, it!.name), h('span', { class: 'muted small' }, (isPdfFile(it) && it!.pages ? ' · ' + tx('{n} p.', { n: it!.pages }) : '') + (missing.includes(it!.id!) ? ' · ' + tx('missing') : ''))),
    sfiles.length > 1 ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move up'), disabled: i === 0 || undefined, onclick: () => editScoreFiles((l: any[]) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; }) }, '↑') : null,
    sfiles.length > 1 ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Move down'), disabled: i === sfiles.length - 1 || undefined, onclick: () => editScoreFiles((l: any[]) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; }) }, '↓') : null,
    h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Replace {name}', { name: it!.name }), title: tx('Replace'), onclick: () => pickFile(isPdfFile(it) ? 'application/pdf,.pdf' : 'image/*', (f: any) => replaceScoreFile(i, f)) }, '⇄'),
    sfiles.length > 1 ? h('button', { class: 'btn icon danger', type: 'button', 'aria-label': tx('Remove {name}', { name: it!.name }), onclick: () => editScoreFiles((l: any[]) => { l.splice(i, 1); }) }, '✕') : twoTapBtn(tx('Remove the score'), () => removeView(false))));
  if (lv) { const md = lyricModel(lv.score!); fileRows.push(h('div', { class: 'fl-row' }, h('span', { class: 'fl-kind txt' }, tx('Text')),
    h('button', { class: 'fl-name', type: 'button', title: tx('Open the text'), onclick: () => textSheet() }, h('span', null, lv.score!.name || tx('Text')), h('span', { class: 'muted small' }, ' · ' + txn('{n} lines', md.segs.filter(x => !x.empty).length))),
    h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Edit the text'), title: tx('Edit'), onclick: () => textSheet() }, '✎'),
    twoTapBtn(tx('Remove the text'), () => removeView(true)))); }
  for (const e of pieceAudio()) { const pk = 'pv:' + e.f.id, pOpen = openTr.has(pk);
    const pBtn = h('button', { class: 'btn icon pv-l', type: 'button', 'aria-label': tx('Listen to {name}', { name: e.f.name }), title: tx('Listen'), 'aria-expanded': pOpen ? 'true' : 'false', onclick: () => {
      if (openTr.has(pk)) { openTr.delete(pk); if (pv.id === e.f.id) pvStop(); editToolsSheet(); } else { openTr.add(pk); editToolsSheet(); pvToggle(e.f.id); } } });
    pBtn.innerHTML = pOpen ? '▾' : ICON_PLAY;
    fileRows.push(h('div', { class: 'fl-row' + (pOpen ? ' pv-open' : '') }, h('span', { class: 'fl-kind' }, tx('Audio')),
    h('span', { class: 'fl-name' }, h('span', null, e.f.name), h('span', { class: 'muted small' }, (e.f.durationMs ? ' · ' + fmt(e.f.durationMs) : '') + ' · ' + [e.main ? trackLabel(e.main) : '', ...e.more.map((t: Track | undefined) => '+' + trackLabel(t))].filter(Boolean).join(', ') + (missing.includes(e.f.id) ? ' · ' + tx('missing') : ''))),
    pBtn,
    e.main ? h('button', { class: 'btn icon', type: 'button', 'aria-label': tx('Replace {name}', { name: e.f.name }), title: tx('Replace audio…'), onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', (f: File) => replaceTrackAudio(e.main, f)) }, '⇄') : null,
    e.main ? twoTapBtn(tx('Remove {name} and its track', { name: e.f.name }), () => removeTrack(e.main.id)) : twoTapBtn(tx('Remove {name}', { name: e.f.name }), async () => { for (const t of e.more) await removeExtra(t, e.f.id, true); editToolsSheet(); })));
    if (pOpen) fileRows.push(h('div', { class: 'fl-pv' }, pvBar(e.f.id, e.f.durationMs || 0))); }

  const vc = verses(), vn = vc ? vc.vi.count : 0, vOpen = openTr.has('#verses');
  const sel = vn > 1 ? chosenVerses(vn) : [];
  const [del, share, set] = pieceItems();
  // Practice: tap the title for the light form (voice part, track, verses, view); the editing parts stay folded
  // under "Edit details" so nothing gets removed by accident. Edit: everything open.
  const light = mode === 'practice' && !isNew, eOpen = !light || openTr.has('#edit');
  const top = light ? (() => { const pp = playbackParts(true);
    return [notesView(true), myPartField(() => editToolsSheet(), false), ...pp.trackC, pp.verseCtl, pp.followC, pp.navC,
      h('section', { class: 'info-sect' }, h('button', { class: 'sect-tog', type: 'button', 'aria-expanded': eOpen ? 'true' : 'false', onclick: () => toggle('#edit') }, sheetCaret(eOpen), h('h3', null, tx('Edit details')),
        h('span', { class: 'muted small' }, tx('Title, tracks, files, share')))),
    ]; })() : [];
  if (light && !eOpen) { openSheet(piece.title || tx('Info'), ...top); if (keepY) panel.scrollTop = keepY; return; }
  openSheet(isNew ? tx('New piece') : light ? piece.title || tx('Info') : tx('Info'), ...top, light || isNew ? null : notesView(false), isNew ? null : share, ...(light ? copyItems() : []),
    sect(tx('Piece'),
      h('div', { class: 'field' }, h('label', { for: 'rnTitle' }, tx('Title')), title),
      h('div', { class: 'field' }, h('label', { for: 'rnPart' }, tx('Subtitle')), part),
      h('div', { class: 'field' }, h('label', { for: 'rnNote' }, tx('Note')), note,
        h('span', { class: 'muted small' }, tx('Shared with the piece. Singers see it when they tap the title.')))),
    sect(tx('Tracks'), ...trackCards, ...looseVids.map(ytRow),
      !piece.tracks.length && !looseVids.length ? h('div', { class: 'empty-tr' }, tx('No tracks yet. Add audio files below: each one becomes a track. Or add a YouTube link.')) : null),
    piece.tracks.length > 1 ? timingsSect(sect) : null,
    sect(tx('Files'), ...fileRows,
      h('div', { class: 'add-row' },
        h('button', { class: 'btn', type: 'button', onclick: () => pickFile('audio/*,.mp3,.m4a,.wav,application/pdf,.pdf,image/*,text/plain,.txt', addPieceFiles, true) }, tx('+ Add files')),
        lv ? null : h('button', { class: 'btn', type: 'button', onclick: () => textSheet() }, tx('+ Add text')),
        h('button', { class: 'btn', type: 'button', onclick: () => ytSheet() }, tx('+ YouTube link'))),
      fileRows.length ? null : h('span', { class: 'muted small' }, tx('Audio (MP3, M4A, WAV) becomes tracks; the voice part is read from the file name, like “Ave Verum - Bass.mp3”. PDF or photos: the score. Text: the lyrics.'))),
    h('section', { class: 'info-sect' },
      h('button', { class: 'sect-tog', type: 'button', 'aria-expanded': vOpen ? 'true' : 'false', onclick: () => toggle('#verses') }, sheetCaret(vOpen), h('h3', null, tx('Verses and repeat')),
        h('span', { class: 'muted small' }, vn > 1 ? (sel.length === vn ? txn('{n} verses · choir sings all', vn) : txn('{n} verses · choir sings {list}', vn, { list: sel.map(k => k + 1).join(', ') })) : vn === 1 ? tx('1 verse') : '')),
      vOpen ? (vc ? verseCountRow(vc.vi) : h('span', { class: 'muted small' }, tx('Add the text to count the verses.'))) : null,
      vOpen && vn > 1 ? versesCtl(vn, tx('Verses the choir sings'), tx('Saved with the piece and shared with it. Singers can still change it for themselves.')) : null,
      vOpen ? h('span', { class: 'muted small' }, tx('How many verses each audio holds, and its play order (trims, repeats), is set per track: open a track above.')) : null),
    h('button', { class: 'btn', type: 'button', onclick: () => powerSheet(piece) }, tx('Edit everything as text')),
    isNew ? null : set, isNew ? null : del,
    isNew ? h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { saveNames(); if (!piece.title) { title.focus(); return toast(tx('Give the piece a title.')); } closeSheet(); } }, tx('Done'))) : null);
  if (keepY) panel.scrollTop = keepY;
  if (isNew && !piece.title) setTimeout(() => title.focus(), 50);
}
// Notes (Dan 2026-12-19): the piece's own note (piece.note, in map.json, shared with the piece) and a note per song
// in a playlist (playlist entry `note`, or pp.localPls[].notes[pieceId]), written by whoever runs the playlist.
// Shown on top of the Info sheet (title tap); the title's ⓘ turns accent-coloured while there is any.
function songNotes(p = piece) { return [...(p?.note ? [{ text: p.note }] : []), ...(window.PPX?.songNotes?.(p) || [])]; }
function notesView(own: boolean) {
  const list = songNotes().filter(n => own || n.from);
  if (!list.length) return null;
  return h('section', { class: 'info-sect' }, h('h3', null, list.length > 1 ? tx('Notes') : tx('Note')), ...list.map(n => h('div', { class: 'note pnote' },
    n.from ? h('span', { class: 'muted small pnote-from', text: tx('In the playlist “{title}”', { title: n.from }) }) : null, h('div', { class: 'pnote-t', text: n.text }))));
}
function noteCue() { const b = $('#ttlBtn'); if (!b) return; const on = !!(piece && songNotes().length); b.classList.toggle('has-note', on); b.title = on ? tx('Info and notes') : ''; }
// "This song has [N] verses": counted from the text; the editor can type another number, "Auto" goes back.
function verseCountRow(vi: any) {
  const n = vi.count, auto = vi.auto;
  const apply = (v: number | undefined) => { v = Math.round(v!); if (!(v >= 1 && v < 50)) return; if (v === auto && !piece.verseCount) return; if (v === auto) delete piece.verseCount; else piece.verseCount = v; vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); editToolsSheet(); };
  const inp = h('input', { type: 'number', min: 1, max: 49, inputmode: 'numeric', value: String(n), style: 'width:4.5em', 'aria-label': tx('Number of verses') });
  inp.onchange = () => apply(+inp.value);
  const step = (d: number) => h('button', { type: 'button', class: 'btn icon', 'aria-label': d > 0 ? tx('One more verse') : tx('One verse less'), disabled: (d < 0 ? n <= 1 : n >= 49) || undefined, onclick: () => apply(n + d) }, d > 0 ? '+' : '−');
  return h('div', null,
    h('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, h('span', null, tx('Verses in this song')), step(-1), inp, step(1),
      vi.set ? h('button', { type: 'button', class: 'btn', onclick: () => { delete piece.verseCount; vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); editToolsSheet(); } }, tx('Auto ({n})', { n: auto })) : null),
    h('span', { class: 'muted small' }, vi.set ? tx('Set by hand. Counted, it would be {n}.', { n: auto })
      : n === 1 && vi.textCount > 1 ? tx('The audio has timings for all {n} verses of the text, so it plays them in one go.', { n: vi.textCount })
      : n > 1 ? tx('Counted from the text; editing the text counts again. Type another number if it is wrong.')
      : tx('This song has one verse. Label the verses in the text, like [Verse 2], or leave an empty line between them.')));
}
function setOneVerse(t: any, one: string | boolean) {
  if (!!t.oneVerse === one) return;
  if (one) t.oneVerse = true; else delete t.oneVerse;
  vCache = null; opCache = {}; savePiece(); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true);
  if (one && mode === 'sync') { pushUndo(); if (!dropLateVerseTimings()) undoStack.pop(); syncUndoIco(); }
  refreshGutter(); editToolsSheet();
}
// The text (lyrics) as a file item: written or pasted here, opened again by tapping it in Files.
function textSheet(preset?: string | null | undefined, name?: string) {
  const lv = lyricsView(piece), orig = lv ? lv.score!.text : '';
  const ta: any = h('textarea', { id: 'rnText', class: 'pw-ta', spellcheck: 'false', placeholder: tx('Paste the lyrics here. Line breaks are kept as they are.\n\n[Verse 1]\nFirst line\nSecond line\n\nTimes at the start of a line, like 0:12, become its timing.') });
  ta.value = preset != null ? preset.replace(/\r\n?/g, '\n') : orig;
  const dirty = () => ta.value.replace(/\s+$/, '') !== orig;
  const save = h('button', { class: 'btn primary', type: 'button', disabled: !dirty() || undefined, onclick: async () => {
    if (await saveLyricsText(ta.value) === false) return;
    const nv = lyricsView(piece); if (nv && name) { nv.score!.name = name; savePiece(); }
    editToolsSheet();
  } }, tx('Save'));
  ta.addEventListener('input', () => { save.disabled = !dirty(); });
  const back = h('button', { class: 'btn', type: 'button', onclick: () => {
    if (dirty() && !back.classList.contains('armed')) { back.classList.add('armed'); back.textContent = tx('Discard changes?'); setTimeout(() => { back.classList.remove('armed'); back.textContent = tx('Close'); }, 3000); return; }
    editToolsSheet();
  } }, tx('Close'));
  openSheet(lv ? (lv.score!.name || tx('Text')) : tx('Add text'),
    preset != null && lv ? h('span', { class: 'muted small' }, tx('This is the text from the file. Save replaces the lyrics; timings stay on the lines that match.')) : null,
    h('div', { class: 'field' }, ta),
    lv && setsCount(setsOf(timingOwner())) ? h('span', { class: 'muted small' }, tx('Fixing words, adding or removing lines keeps the timings of the other lines.')) : null,
    h('div', { class: 'actions' }, back, save));
  setTimeout(() => { if (!lv || preset != null) ta.focus(); }, 50);
}
// Append audio to a track: one of the piece's audio files, or a new one.
function appendSheet(t: Track | null | undefined) {
  const have = new Set([t!.id, ...(t!.more || []).map((m: any) => m.id)]);
  // Files already in this track first (to play one again), then the piece's other audio files.
  const avail = [t, ...(t!.more || []), ...pieceAudio().map(e => e.f).filter(f => !have.has(f.id))];
  openSheet(tx('Append audio to “{trackLabel}”', { trackLabel: trackLabel(t!) }),
    h('span', { class: 'muted small' }, tx('It plays after the end of this track’s audio, as one timeline. Trim it in the track afterwards.')),
    h('span', { class: 'lbl2' }, tx('Files in this piece')),
    ...avail.map(f => h('button', { class: 'btn fl-pick', type: 'button', onclick: () => appendRef(t, f) }, h('span', { class: 'fl-name' }, h('span', null, f.name), h('span', { class: 'muted small' }, (f.durationMs ? ' · ' + fmt(f.durationMs) : '') + (have.has(f.id) ? ' · ' + tx('in this track') : ''))))),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => editToolsSheet() }, tx('Back')),
      h('button', { class: 'btn', type: 'button', onclick: () => pickFile('audio/*,.mp3,.m4a,.wav', (f: File) => appendAudio(t, f)) }, tx('Upload a file…'))));
}
// Add or change a YouTube link, and pick the track it goes with (or none: the piece plays from YouTube).
function ytSheet(trackId?: undefined, v?: Video | undefined) {
  const url = h('input', { type: 'url', id: 'ytUrlIn', placeholder: 'https://youtu.be/…', autocomplete: 'off', value: v ? (v.url || ytUrl(v.id)) : '' });
  const tsel = h('select', { id: 'ytTrack' }, ...byVoice(piece.tracks).map(t => h('option', { value: t.id }, trackLabel(t))), h('option', { value: '' }, piece.tracks.length ? tx('No audio track (YouTube only)') : tx('Its own (YouTube only)')));
  const vs = getVideos(piece);
  tsel.value = trackId ?? v?.track ?? (piece.tracks.find(t => !vs.some(x => x.track === t.id))?.id || '');
  const name = h('input', { type: 'text', id: 'ytName2', placeholder: tx('e.g. Alto'), autocomplete: 'off', value: v && !v.track ? v.name : '' });
  const nameF = h('div', { class: 'field' }, h('label', { for: 'ytName2' }, tx('Voice part')), name);
  const sync = () => { nameF.hidden = !!tsel.value; }; tsel.onchange = sync; sync();
  openSheet(v ? tx('YouTube link') : tx('Add a YouTube link'),
    h('div', { class: 'field' }, h('label', { for: 'ytUrlIn' }, tx('Link')), url),
    h('div', { class: 'field' }, h('label', { for: 'ytTrack' }, tx('Track')), tsel), nameF,
    h('span', { class: 'muted small' }, tx('A link on a track plays the same music as its audio, so it uses the track’s timings. Without audio, the piece plays from YouTube.')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => editToolsSheet() }, tx('Back')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => {
        const id = youtubeId(url.value.trim()); if (!id) return toast(tx('This doesn’t look like a YouTube link.'));
        const tr = piece.tracks.find(t => t.id === tsel.value);
        const nv = { kind: 'youtube', id, url: /^https?:/i.test(url.value.trim()) ? url.value.trim() : ytUrl(id), name: tr ? trackLabel(tr) : (name.value.trim() || 'Video ' + (vs.length + 1)), track: tr ? tr.id : undefined };
        const list = vs.filter(x => x !== v && x.id !== id); const at = v ? vs.indexOf(v) : list.length;
        list.splice(Math.min(at, list.length), 0, nv); piece.videos = list;
        videosChanged(); toast((tr ? tx('YouTube link saved with {track}.', { track: trackLabel(tr) }) : tx('YouTube link saved.')));
      } }, tx('Save'))));
  if (!v) setTimeout(() => url.focus(), 50);
}
async function videosChanged() {
  if (!piece.videos?.length) delete piece.videos;
  savePiece(); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); highlight(true); renderTracks(); editToolsSheet();
}
// Files from the piece sheet: audio becomes tracks, PDF and photos the score, a text file the lyrics.
async function addPieceFiles(fs: any[]) {
  fs = [...fs]; const aud: any[] = [], sheet: any[] = [], txt: any[] = [];
  for (const f of fs) { const n = (f.name || '').toLowerCase(), ty = (await sniffFile(f)) || f.type || guessType(n); (ty.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac)$/.test(n) ? aud : /pdf/.test(ty) || ty.startsWith('image/') ? sheet : txt).push(f); }
  let msg = [];
  if (aud.length) {
    let n = 0; for (const f of pronLast(aud)) if (await addTrackFile(f, true)) n++;
    if (n && (!activeTrack || activeTrack === SILENT)) await loadTrack(firstTrack(piece).id);
    if (n) msg.push(txn('{n} tracks added', n));
    if (!piece.title && aud[0]) { piece.title = splitPartName(aud[0].name).title; $('#pTitle').textContent = piece.title; savePiece(); }
  }
  if (sheet.length) {
    if (viewsOf(piece).sv) await addScoreFiles(sheet);
    else {
      sheet.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const items = []; for (const f of sheet) { const m = await addMedia(f); items.push({ id: m.id, name: m.name, type: m.type }); }
      const sc = items.length === 1 && isPdfFile(items[0]) ? { kind: 'pdf', ...items[0] } : { kind: 'images', items };
      clearStored('sheet'); undoStack = [];
      if (!piece.score) { piece.score = sc; piece.anchors = []; } else { piece.alt = { score: sc, anchors: [] }; }
      if (isLinked(piece)) deriveLinked('lyrics');
      await savePiece(true); await checkMissing(); await renderScore(); setMode(mode); renderTracks(); curIdx = -2; tick();
    }
    msg.push(tx('score added'));
  }
  for (const f of txt) {
    const text = (await f.text()).replace(/^﻿/, '');
    if (!text.trim()) continue;
    if (!lyricsView(piece)) { if (await saveLyricsText(text) !== false) { lyricsView(piece)!.score!.name = f.name; savePiece(); msg.push(tx('text added')); } }
    else { textSheet(text, f.name); if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.'); return; }
    break;
  }
  editToolsSheet();
  if (msg.length) toast(msg.join(', ').replace(/^./, c => c.toUpperCase()) + '.');
}
// Old lines → new lines: equal lines are matched in order; a run of changed lines between two matches is matched
// line by line when both sides have the same number of lines (fixed words).
function lineMap(a: any[], b: any[]) {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const map = new Array(n).fill(-1), pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  pairs.push([n, m]);
  let pi = -1, pj = -1;
  for (const [x, y] of pairs) {
    if (x - pi === y - pj) for (let k = 1; k < x - pi; k++) map[pi + k] = pj + k;
    if (x < n) map[x] = y;
    pi = x; pj = y;
  }
  return map;
}
// Saves new lyrics text. Every track's timings, the soft breaks and score links stay on their lines.
async function saveLyricsText(raw: string) {
  const lines = foldDashes(raw.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n'));
  const r = parseLyricLines(lines), lv: any = lyricsView(piece);
  if (!r.text.trim()) { toast(tx('To remove the lyrics, use ✕ next to Save text.')); return false; }
  if (!lv) {
    const score = { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links };
    clearStored('lyrics');
    if (!piece.score) { piece.score = score; piece.anchors = r.anchors; } else piece.alt = { score, anchors: r.anchors };
    if (piece.alt?.score && piece.score.kind !== 'lyrics' && !piece.split) piece.split = true;
  } else {
    const sc: any = lv.score, oldMd = lyricModel(sc!), oldL = sc!.text!.split('\n'), newL = r.text.split('\n'), map = lineMap(oldL, newL);
    const keepB = (sc!.breaks || []).filter(([l]: number[]) => map[l] >= 0 && oldL[l] === newL[map[l]]).map(([l, c]: number[]) => [map[l], c]);
    const breaks = [...keepB, ...r.breaks.filter(([l]: number[]) => !keepB.some((x: any) => x[0] === l))];
    const newMd = lyricModel({ text: r.text, breaks });
    const first = (md: TextModel, li: number) => md.lineSegs[li]?.[0]?.ch;
    const mvOne: any = (a: Anchor) => {
      if (a.line! >= oldMd.realCount) return moveVirt(a, oldMd, newMd, map);
      const nl = map[a.line!]; if (nl == null || nl < 0) return null;
      if (oldL[a.line!] === newL[nl]) return { ...a, line: nl };
      if (a.ch === first(oldMd, a.line!) && first(newMd, nl) != null) return { ...a, line: nl, ch: first(newMd, nl) };
      return null;
    };
    const mv = (list: Anchor[] | undefined) => ownOnly(list).map(mvOne).filter(Boolean);
    const typed = new Set(r.anchors.map((a: any) => a.line + ':' + a.ch));
    const host: any = lv === piece.alt ? piece.alt : piece;
    pushUndoAll();
    host.anchors = [...mv(host.anchors).filter((a: any) => !typed.has(a!.line + ':' + a!.ch)), ...r.anchors].sort(byT);
    for (const st of storedSets()) if (st.lyrics) st.lyrics = mv(st.lyrics) as Anchor[];
    const links = [...(sc!.links || []).map(mvOne).filter(Boolean), ...r.links];
    lv.score = Object.assign(sc, { text: r.text, breaks, links });
  }
  vCache = null; altMd = null; opCache = {};
  if (isLinked(piece) && viewsOf(piece).sv) deriveLinked(r.anchors.length ? 'lyrics' : 'sheet');
  await savePiece(true); await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); renderTracks(); curIdx = -2; compIdx = -2; tick(); highlight(true); renderComp(); dropLateVerseTimings();
  toast(r.anchors.length ? txn('Text saved, with {n} times from it.', r.anchors.length) : tx('Text saved.'));
  return true;
}
// Changes the list of score files and keeps points and timings on the same pages.
async function editScoreFiles(change: any) {
  const v = viewsOf(piece).sv; if (!v) return;
  const sc: any = v.score, before: any = scoreFiles(sc).slice();
  for (const it of before) if (isPdfFile(it) && !it!.pages) { const m = await idb.get('media', it!.id!); if (m) try { await loadPdfJs(); it!.pages = (await window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise).numPages; } catch {} }
  const after = before.slice(); change(after);
  const count = (it: any) => isPdfFile(it) ? (it!.pages || 1) : 1, startOf = (list: FileRef[] | (Score | null | undefined)[]) => { const m = new Map(); let p = 0; for (const it of list) { m.set(it, p); p += count(it); } return m; };
  const s0 = startOf(before), s1 = startOf(after), pmap = new Map();
  for (const it of before) for (let k = 0; k < count(it); k++) if (s1.has(it)) pmap.set(s0.get(it) + k, s1.get(it) + k);
  const removed = before.filter((it: any) => !after.includes(it)), cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems;
  if (sc.kind === 'pdf') { const snap = { id: sc.id, name: sc.name, type: sc.type, pages: sc.pages }, items = after.map((x: any) => x === sc ? snap : x), pts0 = sc.points; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items, points: pts0, crop: cr0, pageCrop: pc0, systems: sy0 }); }
  else sc.items = after;
  if (sc.pageCrop) { const pc: any = {}; for (const [k, c] of Object.entries(sc.pageCrop)) { const np = pmap.get(+k); if (np > 0) pc[np] = c; } if (Object.keys(pc).length) sc.pageCrop = pc; else delete sc.pageCrop; }
  if (!sc.crop) delete sc.crop;
  if (sc.systems) { const sy: any = {}; for (const [k, l] of Object.entries(sc.systems)) { const np = pmap.get(+k); if (np != null) sy[np] = l; } if (Object.keys(sy).length) sc.systems = sy; else delete sc.systems; }
  const pts = sc.points || [], gone = new Set(), ids0 = pts.map((q: any) => q.id);
  sc.points = pts.filter((q: any) => { const np = pmap.get(q.page); if (np == null) { gone.add(q.id); return false; } q.page = np; return true; });
  const list = viewAnchors(piece, v).filter(a => !(a.page != null && pmap.get(a.page) == null)).map(a => a.page != null ? Object.assign(a, { page: pmap.get(a.page) }) : a);
  setViewAnchors(piece, v, list);
  piece.loose = [...(piece.loose || []), ...ownOnly(viewAnchors(piece, v)).filter(a => gone.has(a.pid)).map(a => ({ t: a.t }))];
  setViewAnchors(piece, v, viewAnchors(piece, v).filter(a => !gone.has(a.pid)));
  renumberLinks(ids0);
  vCache = null; await savePiece(true); closeSheet();
  if (removed.length) await gcMedia(removed.map((x: any) => x!.id));
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(removed.length ? tx('Removed “{name}”.', { name: removed[0]!.name }) + (gone.size ? ' ' + txn('{n} points on it were removed, their timings kept unlinked.', gone.size) : '') : tx('Order changed.'), 4500);
}
// Swaps one file of the score for another; its points and timings stay where they were on its pages.
async function replaceScoreFile(i: number, f: any) {
  const v = viewsOf(piece).sv; if (!v) return;
  const sc: any = v.score, m: any = await addMedia(f);
  if (sc.kind === 'pdf') { const pts0 = sc.points, cr0 = sc.crop, pc0 = sc.pageCrop, sy0 = sc.systems; const old = sc.id; Object.keys(sc).forEach(k => delete sc[k]); Object.assign(sc, { kind: 'images', items: [{ id: old }], points: pts0 }, cr0 ? { crop: cr0 } : {}, pc0 ? { pageCrop: pc0 } : {}, sy0 ? { systems: sy0 } : {}); }
  const it: any = sc.items![i], oldId = it.id;
  Object.assign(it, { id: m.id, name: m.name, type: m.type }); delete it.pages;
  if (isPdfFile(it)) try { await loadPdfJs(); it.pages = (await window.pdfjsLib.getDocument({ data: new Uint8Array(await m.blob.arrayBuffer()) }).promise).numPages; } catch {}
  vCache = null; await savePiece(true); closeSheet(); if (oldId !== m.id) await gcMedia([oldId]);
  await checkMissing(); await renderScore(); curIdx = -2; tick(); highlight(true);
  toast(tx('Replaced with “{name}”. Points and timings were kept; move a point if it no longer fits.', { name: m.name }), 4500);
}
// Removes the lyrics or the score (and its timings) from the piece.
async function removeView(lyrics: boolean) {
  const { lv, sv } = viewsOf(piece), v = lyrics ? lv : sv; if (!v) return;
  const ids = scoreMediaIds(v.score);
  clearStored(lyrics ? 'lyrics' : 'sheet');
  if (v.active) { if (piece.alt?.score) switchView(true); else { piece.score = null; piece.anchors = []; } }
  if (piece.alt && (lyrics ? piece.alt.score?.kind === 'lyrics' : isSheet(piece.alt.score))) delete piece.alt;
  piece.split = false; undoStack = []; vCache = null; altMd = null;
  await savePiece(true); closeSheet(); await gcMedia(ids);
  await checkMissing(); await renderScore(); renderTracks(); setMode(mode); curIdx = -2; tick(); highlight(true);
  toast(lyrics ? tx('Text removed.') : tx('Score removed.'));
}
async function addScoreFiles(fl: any[]) {
  const files = [...(fl?.length != null ? fl : [fl])].filter(Boolean); if (!files.length) return;
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const add: any[] = []; for (const f of files) { const m = await addMedia(f); add.push({ id: m.id, name: m.name, type: m.type }); }
  await editScoreFiles((l: any[]) => l.push(...add));
}
// Voice parts of a track: any mix of S A T B, divisi (S1 … B2); or Tutti (the full mix), or Pronunciation.
function trackPartsPicker(t: Track | undefined, onChange: any) {
  let showDiv = trackParts(t).some(c => c.length === 2);
  const box = h('div', { class: 'partpick' });
  const btn = (c: any, label: string) => { const on = trackParts(t).includes(c); return h('button', { type: 'button', 'aria-pressed': String(on), 'aria-selected': String(on), 'aria-label': partNameT(c), title: partNameT(c), onclick: () => {
    const old = trackParts(t); let l = old.slice();
    if (on) l = l.filter(x => x !== c);
    else if (c === 'F' || c === 'P') l = [c];   // Tutti is the full mix, Pronunciation a type of its own: not together with single parts
    else { l = l.filter(x => x !== 'F' && x !== 'P' && !(x[0] === c[0] && (x.length === 1) !== (c.length === 1))); l.push(c); }   // Tenor replaces Tenor 1/2 and back
    t!.parts = l = sortParts(l);
    onChange(old, l); paint();
  } }, label); };
  const paint = () => {
    box.replaceChildren(h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Voice parts') }, ...'SATB'.split('').map((c: any) => btn(c, c)), btn('F', tx('Tutti')), btn('P', tx('Pronunciation'))),
      showDiv ? h('div', { class: 'segctl wrap parts', role: 'group', 'aria-label': tx('Divisi') }, ...PART_CODES.filter(c => c.length === 2).map((c: any) => btn(c, c))) :
        h('button', { class: 'linkbtn', type: 'button', style: 'padding:0', onclick: () => { showDiv = true; paint(); } }, tx('Divisi (S1, T2…)')));
  };
  paint(); return box;
}
// "My voice part" (and divisi): in Settings and at the top of a piece's Info sheet.
function myPartField(after?: any, note = true) {
  const my = ls.get('myPart', '');
  const ctl = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('My voice part') });
  for (const [k, l] of [['', tx('Not set')], ['S', tx('Soprano')], ['A', tx('Alto')], ['T', tx('Tenor')], ['B', tx('Bass')], ['F', tx('All parts')]])
    ctl.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === my ? 'true' : 'false', 'aria-checked': k === my ? 'true' : 'false', onclick: async (e: UiEvent) => {
      ls.set('myPart', k); [...ctl.children].forEach(b => { const on: any = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
      paintDiv();
      if (piece && !videoOnly() && !piece.userTrack) { const t = initialTrack(); if (t && t.id !== activeTrack) await loadTrack(t.id); }
      if (piece) { renderTracks(); if (videoOnly()) setYtLink(ytMs, ytLabel); }
      after?.();
    } }, l));
  // Divisi: a singer in Tenor 1 gets Tenor 1 tracks first, then Tenor.
  const divBox = h('div', { class: 'row', style: 'gap:8px;align-items:center' });
  const paintDiv = () => {
    const p = ls.get('myPart', ''), d = ls.get('myDiv', '');
    if (!p || p === 'F') { divBox.replaceChildren(); return; }
    const seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Divisi') });
    for (const [k, l] of [['', tx('Whole section')], ['1', p + '1'], ['2', p + '2']]) seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': String(k === d), 'aria-checked': String(k === d), onclick: async () => {
      ls.set('myDiv', k); paintDiv();
      if (piece && !videoOnly() && !piece.userTrack) { const t = initialTrack(); if (t && t.id !== activeTrack) await loadTrack(t.id); }
      if (piece) renderTracks();
      after?.();
    } }, l));
    divBox.replaceChildren(h('span', { class: 'muted small' }, tx('Divisi')), seg);
  };
  paintDiv();
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('My voice part')), ctl, divBox, note ? h('span', { class: 'muted small' }, tx('When a piece has a track or video named for your part (for example “Alto”, “Alt” or “A”), it opens with that one. You can still pick another from the title of the piece.')) : null);
}
function settingsSheet() {
  const off = h('input', { type: 'range', id: 'offRange', min: 0, max: 400, step: 10, value: offsetMs });
  const offVal = h('span', { class: 'small', style: 'min-width:4.5em;text-align:right' }, tx('{offsetMs} ms', { offsetMs }));
  off.oninput = () => { offsetMs = +off.value; offVal.textContent = tx('{offsetMs} ms', { offsetMs }); ls.set('offset', offsetMs); };
  openSheet(tx('Settings'),
    langCtl(),
    myPartField(),
    lookCtl(), followCtl(), repeatCtl(),
    ls.get('layoutDefault', '') ? h('div', { class: 'opt' }, h('div', null, h('b', null, tx('Score and text layout')), h('span', { class: 'muted' }, tx('New pieces open as: {layout}.', { layout: LAYOUTS.find(l => l[0] === ls.get('layoutDefault', ''))?.[1] || '' }))),
      h('button', { class: 'btn', onclick: (e: UiEvent) => { localStorage.removeItem('pp.layoutDefault'); (e.currentTarget as HTMLElement).closest<HTMLElement>('.opt')!.remove(); toast(tx('Pieces with a score and text will ask again.')); } }, tx('Ask again'))) : null,
    // Advanced: folded, unless "Show advanced UI" is on.
    h('details', { class: 'adv', open: advancedUI() || null }, h('summary', null, tx('Advanced')),
      advancedCtl(),
      ...(window.PPX?.settingsItems?.() || []),
      h('div', { class: 'field' }, h('label', { for: 'offRange' }, tx('Tap delay correction')), h('div', { class: 'range-row' }, off, offVal), h('span', { class: 'muted small' }, tx('Each tap or Next is saved this much earlier, to make up for reaction time.'))),
      updatedCtl(), notesCtl(), lastCtl(), staffFollowCtl(), barTimesCtl(), inspectCtl()));
}
// Advanced user (off by default): shows the advanced UI (View JSON in ⋮ menus) and opens Settings › Advanced.
const advancedUI = () => !!ls.get('advancedUI', false);
function advancedCtl() {
  const c = h('input', { type: 'checkbox', id: 'advUI' }); c.checked = advancedUI();
  c.onchange = () => { ls.set('advancedUI', c.checked); if (!piece) window.PP.renderLibrary(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Advanced user')),
    h('label', { for: 'advUI', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show advanced UI')),
    h('span', { class: 'muted small' }, tx('Adds “View JSON” to the ⋮ menus and opens this section by default.')));
}
// Advanced, experimental (off by default): follow the singer's own staff on PDF points that have staves.
function staffFollowCtl() {
  const c = h('input', { type: 'checkbox', id: 'staffFollow' }); c.checked = ls.get('staffFollow', false);
  c.onchange = () => { ls.set('staffFollow', c.checked); if (piece) { highlight(true); compTick(nowMs(), true); } };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Follow my staff (experimental)')),
    h('label', { for: 'staffFollow', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Scroll to my voice’s staff in the score')),
    h('span', { class: 'muted small' }, tx('Works on score points whose staves were set in Edit. The staff of your voice part gets a thin outline. Other points follow as usual.')));
}
// Advanced, experimental (off by default): estimated bar times on the PDF in Edit (23a-bar-times).
function barTimesCtl() {
  const c = h('input', { type: 'checkbox', id: 'barTimes' }); c.checked = barTimesOn();
  c.onchange = () => { ls.set('barTimes', c.checked); if (piece && isPages()) renderDots(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Estimated bar times (experimental)')),
    h('label', { for: 'barTimes', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show bar times in the PDF editor')),
    h('span', { class: 'muted small' }, tx('Guesses when each bar starts, from the detected bars and the times of your points. Dashed = estimate, solid = your point, red = they don’t fit. Your timings are not changed.')));
}
// Advanced: notes in the text ("[! Verse 2 goes up]"), shown by default.
function notesCtl() {
  const c = h('input', { type: 'checkbox', id: 'showNotes' }); c.checked = showNotes();
  c.onchange = () => { ls.set('showNotes', c.checked); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Notes in the text')),
    h('label', { for: 'showNotes', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show notes')),
    h('span', { class: 'muted small' }, tx('Notes like “[! Verse 2 goes up]” that the editor wrote into the text. Edit always shows them.')));
}
// Advanced: how far before the end the "Last 5 s" button of a section without words starts (0 hides it).
function lastCtl() {
  const inp: any = h('input', { type: 'number', id: 'lastSec', min: 0, max: 120, step: 1, value: lastDefault(), style: 'width:5em' });
  inp.onchange = () => { const v = Math.round(+inp.value); if (!(v >= 0 && v <= 120)) { inp.value = lastDefault(); return; } ls.set('lastSec', v); if (piece?.score?.kind === 'lyrics') renderLyrics(); if (piece) renderComp(); };
  return h('div', { class: 'field' }, h('label', { class: 'lbl2', for: 'lastSec' }, tx('Sections without words')),
    h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center' }, tx('Play the end from'), inp, tx('seconds before the words')),
    h('span', { class: 'muted small' }, tx('A long [Intro] or [Interlude] gets a button that skips to its last seconds. 0 hides it. “[Interlude] [last 8s]” in the text sets it for one section.')));
}
// Advanced: a read-only look at what this device has stored (pieces, their map.json, playlists, settings),
// for tracking down problems. Secrets (R2 keys, playlist passwords) are never shown.
function inspectCtl() {
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Inspect data')),
    h('button', { class: 'btn', type: 'button', onclick: inspectSheet }, tx('Show stored data…')),
    h('span', { class: 'muted small' }, tx('Read only. Shows the pieces, playlists and settings stored on this device as JSON, to copy into a bug report.')));
}
const isoOf = (ms: number) => { const v = typeof ms === 'number' ? ms : Date.parse(ms); return v ? new Date(v).toISOString() + ' (' + PPI.date(v) + ')' : null; };
const SECRET = /^pp\.(r2|r2s|plKey\..*)$/;
// start: 'p:<piece id>' or 'k:<localStorage key>' to open on that item (piece ⋮ / playlist ⋮ › View JSON).
async function inspectSheet(start: string) {
  const pieces = (await idb.all('pieces')).sort((a: any, b: any) => (a.title || '').localeCompare(b.title || ''));
  const lsKeys = Object.keys(localStorage).filter(k => k.startsWith('pp.')).sort();
  const lsVal = (k: string) => { if (SECRET.test(k)) return tx('(secret, not shown)'); const v = localStorage.getItem(k); try { return JSON.parse(v!); } catch { return v; } };
  const caches = lsKeys.filter(k => k.startsWith('pp.plCache.'));
  if (start?.startsWith('k:pp.plCache.') && !caches.includes(start.slice(2))) caches.push(start.slice(2));
  const rec = (p: Piece) => piece && piece.id === p.id ? storedPiece(piece) : p;
  const entriesOf = (r: any) => { const keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)); return caches.flatMap(k => (lsVal(k)?.songs || []).map((s: any, i: any) => ({ s, i, code: k.slice(11) })).filter(({ s }: any) => s.id === r.id || keys.has(s.key))); };
  // Everything about one piece that decides its dates and playlist state, in one place.
  const summary = (p: Piece) => {
    const r = rec(p), keys = new Set([r.src?.key, r.pub?.key].filter(Boolean)), j = mapJSON(r);
    return { id: r.id, title: r.title, created: isoOf(r.created!), updated: isoOf(r.updated!), used: isoOf(r.used!),
      edited: PPF.edited(r, j), fingerprint: PPF.fp(j), rev: j.rev || null,
      sync: r.sync ? { ...r.sync, atTime: isoOf(r.sync.at!) } : null,
      src: r.src ? { ...r.src, files: undefined, sizes: undefined, k: r.src.k ? '(key)' : undefined, nFiles: Object.keys(r.src.files || {}).length } : null,
      pub: r.pub ? { ...r.pub, media: undefined, sizes: undefined, k: r.pub.k ? '(key)' : undefined, atTime: isoOf(r.pub.at), upTime: isoOf(r.pub.up), nFiles: Object.keys(r.pub.media || {}).length } : null,
      lastKnownPlaylistVersion: keys.size ? Object.fromEntries([...keys].map(k => [k, (ls.get('plSongs', {}) || {})[k] ?? null])) : undefined,
      playlistEntries: entriesOf(r).map(({ s, i, code }) => ({ playlist: code, index: i, sameId: s.id === r.id, ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) };
  };
  // Where the piece's map lives online: its own download or upload, else a playlist entry with its id.
  const onlineRef = (p: Piece) => { const r = rec(p), e = entriesOf(r)[0]?.s; const key = [r.src?.key, r.pub?.key, e?.key].find(k => /\.json$/.test(k || '')); return key ? { key, k: key === r.src?.key ? r.src.k : key === r.pub?.key ? r.pub.k : e?.k } : null; };
  const opts = [
    ['g', tx('Pieces on this device')], ...pieces.map((p: Piece) => ['p:' + p.id, p.title || tx('Untitled')]),
    ['g', tx('Playlists')], ['k:pp.playlists', tx('Saved playlists')], ['k:pp.localPls', tx('Playlists made on this device')], ...caches.map(k => ['k:' + k, tx('Playlist {code}', { code: k.slice(11) })]), ['k:pp.plSongs', tx('Last known song versions')],
    ['g', tx('Settings')], ['all', tx('All settings (localStorage)')]];
  const sel = h('select', { id: 'inspSel', 'aria-label': tx('Show') });
  let grp = null;
  for (const [v, l] of opts) { if (v === 'g') { grp = h('optgroup', { label: l }); sel.append(grp); } else grp!.append(h('option', { value: v }, l)); }
  const where = h('select', { id: 'inspWhere', 'aria-label': tx('Version') }, h('option', { value: 'local' }, tx('On this device')), h('option', { value: 'online' }, tx('Online')));
  const view = h('select', { id: 'inspView', 'aria-label': tx('View') }, [['sum', tx('Summary')], ['rec', tx('Stored record')], ['map', tx('map.json')]].map(([v, l]) => h('option', { value: v }, l)));
  const pre = h('pre', { class: 'insp', style: 'font-size:.75rem;line-height:1.35;max-height:55vh;overflow:auto;white-space:pre-wrap;word-break:break-all;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;margin:0;user-select:text' });
  const got = new Map();   // online versions fetched while this sheet is open (only after choosing Online)
  let text = '', name = '', run = 0;
  const show = async () => {
    const v = sel.value, my = ++run, isP = v.startsWith('p:'), code = v.startsWith('k:pp.plCache.') ? v.slice(13) : null;
    const p = isP ? pieces.find((x: any) => x.id === v.slice(2)) : null, ref = p ? onlineRef(p) : null;
    const canOnline = !!(ref || code) && !!window.PPX?.onlineMap;
    where.hidden = !canOnline; if (!canOnline) where.value = 'local';
    const online = where.value === 'online';
    view.hidden = !isP || online;
    let o;
    try {
      if (online) {
        const id = ref ? 'm:' + ref.key : 'pl:' + code;
        if (!got.has(id)) { pre.textContent = tx('Loading…'); got.set(id, ref ? window.PPX.onlineMap(ref.key, ref.k) : window.PPX.onlinePlaylist(code)); }
        o = await got.get(id).catch((e: UiEvent) => { got.delete(id); throw e; });
        if (o?.songs) o = { ...o, songs: o.songs.map((s: any) => ({ ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) };
        name = (ref ? ref.key.replace(/^s\//, '').replace(/\.json$/, '') : 'playlist-' + code) + '-online';
      } else if (isP) { o = view.value === 'map' ? mapJSON(rec(p)) : view.value === 'rec' ? rec(p) : summary(p); name = slug(p.title || 'piece') + '-' + view.value; }
      else if (v === 'all') { o = Object.fromEntries(lsKeys.map(k => [k, lsVal(k)])); name = 'settings'; }
      else { const k = v.slice(2); o = lsVal(k); if (code && o?.songs) o = { ...o, _atTime: isoOf(o._at), songs: o.songs.map((s: any) => ({ ...s, k: s.k ? '(key)' : undefined, updatedAt: isoOf(s.updated) })) }; name = code ? 'playlist-' + code + '-local' : k.replace(/^pp\./, ''); }
      text = JSON.stringify(o ?? null, null, 2);
    } catch (e: any) { text = ''; if (my === run) pre.textContent = tx('Could not load the version online: {message}', { message: e.message }); return; }
    if (my === run) pre.textContent = text;
  };
  sel.onchange = () => { where.value = 'local'; show(); }; view.onchange = where.onchange = show;
  const copy = h('button', { class: 'btn', type: 'button', onclick: async () => { if (!text) return; try { await navigator.clipboard.writeText(text); toast(tx('Copied.')); } catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); toast(tx('Selected. Copy it with your keyboard or menu.')); } } }, tx('Copy'));
  const save = h('button', { class: 'btn', type: 'button', onclick: () => { if (!text) return; const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }, tx('Download'));
  openSheet(tx('Inspect data'), h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, sel, where, view), pre, h('div', { class: 'row', style: 'gap:6px' }, copy, save),
    h('span', { class: 'muted small' }, tx('Online versions are loaded only when you pick Online. Dates have their local time next to them. R2 keys, playlist passwords and song keys are left out.')));
  sel.value = start && [...sel.options].some(o => o.value === start) ? start : piece ? 'p:' + piece.id : sel.value;
  show();
}
// Advanced: show when each piece was last changed, in the library and in playlists (off by default).
function updatedCtl() {
  const c = h('input', { type: 'checkbox', id: 'showUpd' }); c.checked = ls.get('showUpdated', false);
  c.onchange = () => { ls.set('showUpdated', c.checked); if (!piece) window.PP.renderLibrary(); };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Last updated')),
    h('label', { for: 'showUpd', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show when each piece was last updated')),
    h('span', { class: 'muted small' }, tx('In the library and in playlists, under the title.')));
}
const updLine = (ms: number) => ms && ls.get('showUpdated', false) ? h('span', { class: 'pi-upd' }, tx('Updated {date}', { date: PPI.date(ms) })) : null;
// Language (i18n.js holds the translations). Auto follows the browser; a change reloads the page so every text switches.
function langCtl() {
  const cur = ls.get('lang', '');
  const sel = h('select', { id: 'langSel', onchange: () => { if (sel.value) ls.set('lang', sel.value); else localStorage.removeItem('pp.lang'); location.reload(); } },
    h('option', { value: '' }, tx('Automatic ({language})', { language: PPI.langs[PPI.browserLang()] })),
    Object.entries(PPI.langs).map(([k, l]) => h('option', { value: k }, l)));
  sel.value = PPI.langs[cur] ? cur : '';
  return h('div', { class: 'field' }, h('label', { class: 'lbl2', for: 'langSel' }, tx('Language')), sel);
}
// Colour scheme and light / dark (theme.js does the work and remembers the choice).
function lookCtl() {
  const T = window.PPTheme; if (!T) return null;
  const grid = h('div', { class: 'schemes', role: 'radiogroup', 'aria-label': tx('Colour scheme') });
  const draw = () => {
    const cur = T.get('scheme', 'rubric'), dk = T.isDark();
    grid.replaceChildren(...Object.entries<any>(T.schemes).map(([k, s]) => {
      const sw = h('span', { class: 'sw', 'aria-hidden': 'true' }); for (const c of (dk ? s.swd : s.sw)) sw.append(h('i', { style: 'background:' + c }));
      return h('button', { type: 'button', class: 'schemebtn', role: 'radio', 'aria-checked': k === cur ? 'true' : 'false', onclick: () => { T.set('scheme', k); draw(); } }, sw, s.name);
    }));
  };
  const mode = T.get('themeMode', 'auto');
  const seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Light or dark') });
  for (const [k, l] of [['auto', tx('Auto')], ['light', tx('Light')], ['dark', tx('Dark')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === mode ? 'true' : 'false', 'aria-checked': k === mode ? 'true' : 'false', onclick: (e: UiEvent) => {
      T.set('themeMode', k); [...seg.children].forEach(b => { const on: any = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); }); draw();
    } }, l));
  // Button shapes (trying out): Classic, Soft, Ink, Petal.
  const shp = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Button shapes') });
  const curS = T.get('shape', 'classic');
  for (const [k, l] of [['classic', tx('Classic')], ['soft', tx('Soft')], ['ink', tx('Ink')], ['petal', tx('Petal')]])
    shp.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === curS ? 'true' : 'false', 'aria-checked': k === curS ? 'true' : 'false', onclick: (e: UiEvent) => {
      T.set('shape', k); [...shp.children].forEach(b => { const on: any = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
    } }, l));
  // Score highlight colours (Dan 2026-12-19): highlighter bands (default) or a light accent tint on the staff.
  const hls = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Score highlight') });
  const curH = T.get('hlStyle', 'deep');
  for (const [k, l] of [['deep', tx('Highlighter')], ['tint', tx('Tinted')]])
    hls.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === curH ? 'true' : 'false', 'aria-checked': k === curH ? 'true' : 'false', onclick: (e: UiEvent) => {
      T.set('hlStyle', k); [...hls.children].forEach(b => { const on: any = b === e.currentTarget; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
    } }, l));
  draw();
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Look')), grid, seg, h('span', { class: 'muted small' }, tx('Auto follows your phone’s light or dark setting.')),
    h('span', { class: 'lbl2' }, tx('Score highlight')), hls, h('span', { class: 'muted small' }, tx('How your staff and the next point are marked on the score. Highlighter: a band in the highlight colour. Tinted: a light tint of the theme colour.')),
    h('span', { class: 'lbl2' }, tx('Shapes (trying out)')), shp, h('span', { class: 'muted small' }, tx('Soft: rounded and airy. Ink: hand-drawn edges. Petal: leaf-shaped corners with a serif touch.')));
}
function repeatCtl() {
  const c = h('input', { type: 'checkbox', id: 'expRep' }); c.checked = ls.get('expandRepeats', true);
  c.onchange = async () => { ls.set('expandRepeats', c.checked); altMd = null; vCache = null; if (piece) { await renderScore(); curIdx = -2; tick(); highlight(true); } };
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Repeated sections')),
    h('label', { for: 'expRep', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, c, tx('Show a repeated section in place')),
    h('span', { class: 'muted small' }, tx('When the lyrics have a label with no lines under it, like a second “[Chorus]”, its words are copied from the earlier section so you don’t have to scroll back up.')));
}
// To-do 65: what a tap on a line, a point or a section does while the music is paused (kept on this device).
function tapCtl() {
  const cur = ls.get('tapMove', false) ? 'move' : 'play';
  const seg = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Tapping a line or point') });
  for (const [k, l] of [['play', tx('Tap to play')], ['move', tx('Tap moves only')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: (e: UiEvent) => { ls.set('tapMove', k === 'move'); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Tapping a line or point')), seg,
    h('span', { class: 'muted small' }, tx('While paused, “Tap moves only” just goes there without playing. While playing, a tap always jumps and keeps playing.')));
}
function followCtl(compact?: boolean | undefined) {
  const cur = ls.get('follow', 'needed');
  const seg = h('div', { class: 'segctl wrap', role: 'radiogroup', 'aria-label': tx('Score scrolling') });
  for (const [k, l] of [['off', tx('Off')], ['needed', compact ? tx('When needed') : tx('Only when needed')], ['center', compact ? tx('Centered') : tx('Center each point')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: (e: UiEvent) => { ls.set('follow', k); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  const stop = h('input', { type: 'checkbox', id: 'pageStop' }); stop.checked = ls.get('pageStop', true);
  stop.onchange = () => ls.set('pageStop', stop.checked);
  if (compact) return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Follow the music')), seg, scrollCtl());
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Score scrolling')), seg,
    h('span', { class: 'muted small' }, tx('Off: the page stays where you put it. Only when needed: the page moves when the current point is about to leave the screen. Center each point: every point is brought to the middle.')),
    h('label', { for: 'pageStop', class: 'small', style: 'display:flex;gap:8px;align-items:center' }, stop, tx('Don’t scroll past the end of the page')), scrollCtl());
}
// How fast the views scroll, and the two sideways-scrolling experiments for scores (they show with a score open, and in Settings).
function scrollCtl() {
  const cur = ls.get('scrollSpeed', 'normal'), seg = h('div', { class: 'segctl', role: 'radiogroup', 'aria-label': tx('Scroll speed') });
  for (const [k, l] of [['slow', tx('Slow')], ['normal', tx('Normal')], ['fast', tx('Fast')]])
    seg.append(h('button', { type: 'button', role: 'radio', 'aria-selected': k === cur ? 'true' : 'false', onclick: (e: UiEvent) => { ls.set('scrollSpeed', k); [...seg.children].forEach(b => b.setAttribute('aria-selected', b === e.currentTarget ? 'true' : 'false')); } }, l));
  const opt = (k: string, title: string, sub: string, more?: HTMLElement) => { const c = h('input', { type: 'checkbox', id: 'opt-' + k }); c.checked = ls.get(k, false); c.onchange = () => { ls.set(k, c.checked); if (more) more.hidden = !c.checked; };
    return h('label', { class: 'opt', for: 'opt-' + k }, h('div', null, h('b', null, title), h('span', { class: 'muted' }, sub)), c); };
  const pct = (k: string, dflt: number, min: number, max: number, label: string, val: string) => {
    const r = h('input', { type: 'range', id: 'opt-' + k, min, max, step: 5, value: ls.get(k, dflt) }), v = h('span', { class: 'small', style: 'min-width:9.5em;text-align:right' });
    const show = () => { v.textContent = tx(val, { n: r.value }); r.setAttribute('aria-valuetext', v.textContent!); };
    r.oninput = () => { ls.set(k, +r.value); show(); }; show();
    return h('div', null, h('label', { for: 'opt-' + k, class: 'small' }, label), h('div', { class: 'range-row' }, r, v));
  };
  const driftSet = h('div', { style: 'padding:0 12px' },
    pct('scrollDriftFrom', DRIFT_FROM, 10, 70, tx('Start drifting'), '{n}% of the time left'),
    pct('scrollDriftPast', DRIFT_PAST, 0, 70, tx('Drift past the next point'), '{n}% of the screen'));
  driftSet.hidden = !ls.get('scrollDrift', false);
  return h('div', { class: 'field' }, h('span', { class: 'lbl2' }, tx('Scroll speed')), seg,
    ...(!piece || isPages() || compPages() ? [h('span', { class: 'lbl2' }, tx('Zoomed-in score (trying out)')),
      opt('scrollAlong', tx('Scroll along the system'), tx('When the next point or the end of the system is off the screen, the page moves along with the music')),
      opt('scrollDrift', tx('Drift to the next point'), tx('Moves slowly sideways shortly before the next point, then quickly the rest of the way'), driftSet), driftSet] : []));
}
async function removeTrack(id: string) {
  const rt = piece.tracks.find(t => t.id === id); if (rt) releaseOwner(rt);
  for (const v of getVideos(piece)) if (v.track === id) delete v.track;
  piece.tracks = piece.tracks.filter(t => t.id !== id); if (piece.userTrack === id) delete piece.userTrack;
  if (piece.mapTrack === id) piece.mapTrack = firstTrack(piece)?.id || null;
  await savePiece(true); closeSheet(); await gcMedia([id, ...(rt?.more || []).map(m => m.id)]); await checkMissing(); renderTracks();
  const nt = initialTrack(); if (nt) await loadTrack(nt.id); else { audio.removeAttribute('src'); activeTrack = null; delete piece.activeTrack; updateTimes(); renderTrackRow(); }
  if (mode !== 'practice') editToolsSheet();
}
function editLyricsSheet() {
  const ta: any = h('textarea', { id: 'elText' }); ta.value = piece.score!.text;
  openSheet(tx('Edit lyrics'),
    h('div', { class: 'field' }, h('label', { for: 'elText' }, tx('Text')), ta),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Lines that start with a time like 0:45 or 1:02:10 get that time when you save.')),
    piece.anchors.length ? h('p', { class: 'note' }, tx('Timings are tied to line and word positions. Fixing a typo is fine; adding or removing lines above synced lines will shift them.')) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => { piece.score!.text = ta.value.replace(/\r\n?/g, '\n').replace(/\s+$/, ''); savePiece(); closeSheet(); renderLyrics(); applyTextTimestamps(); renderLyrics(); dropLateVerseTimings(); curIdx = -2; tick(); setMode(mode); highlight(true); } }, tx('Save lyrics'))));
}
function addScoreSheet(only: string) {
  const sf = scoreFields(false); const err = h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const tabs = [...sf.el.querySelectorAll<HTMLElement>('.segctl button')];
  if (only === 'lyrics') tabs.slice(1).forEach(b => (b as HTMLElement).hidden = true);
  if (only === 'sheet') { (tabs[0] as HTMLElement).hidden = true; (tabs[1] as HTMLElement)?.click(); }
  openSheet(only === 'lyrics' ? tx('Add lyrics') : only === 'sheet' ? tx('Add a score') : tx('Add lyrics or score'), sf.el,
    only ? null : h('p', { class: 'note' }, tx('A piece can have lyrics and a score (PDF or images) together. Adding one keeps the other; adding the same kind again replaces it and its timings.')),
    err, h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => {
      const sc: any = await sf.collect(); if (!sc || sc.error) { err.textContent = sc?.error || tx('Add something first.'); return; }
      undoStack = []; let old = null;
      if (!piece.score) { piece.score = sc; piece.anchors = []; clearStored(tKind(sc)); }
      else if (isSheet(piece.score) === isSheet(sc)) { old = piece.score; if (old.kind !== sc.kind || isSheet(sc)) { piece.anchors = []; clearStored(tKind(sc)); } piece.score = sc; }
      else { old = piece.alt?.score || null; const keep = old && old.kind === 'lyrics' && sc.kind === 'lyrics'; if (!keep) clearStored(tKind(sc)); piece.alt = { score: sc, anchors: keep ? piece.alt!.anchors : [] }; switchView(true); }
      if (sc.kind === 'lyrics') {
        const n = (sc.found || []).length, lvw = lyricsView(piece);
        if (n) { if (lvw === piece.alt) piece.alt.anchors = sc.found; else piece.anchors = sc.found; toast(tx('Found {n} timestamps in the lyrics. Timings set from them.', { n })); }
        if (isLinked(piece)) deriveLinked(n ? 'lyrics' : 'sheet');
      } else if (isLinked(piece)) deriveLinked('lyrics');
      await savePiece(true); closeSheet(); await gcMedia(scoreMediaIds(old)); renderTracks();
      setMode(mode === 'breaks' && sc.kind !== 'lyrics' ? 'practice' : mode); await checkMissing(); await renderScore(); curIdx = -2; tick();
    } }, tx('Save'))));
}
async function deletePiece() {
  const p = piece; dead.add(p); stopAudio(); closeSheet();
  try { await removePieces([p.id]); } catch (e: any) { toast(tx('Could not delete: {message}', { message: e.message }), 5000); }
  toast(tx('Deleted “{title}”.', { title: p.title })); goLibrary();
}
// Deletes pieces with everything only they use: their audio, score files and PDFs, and the
// "which version is on this device" note of a song from a playlist.
async function removePieces(ids: string[]) {
  const gone = [];
  for (const id of ids) { const p = await idb.get('pieces', id); if (piece?.id === id) dead.add(piece); if (!p) continue; gone.push(p); await idb.del('pieces', id); }
  await gcMedia(gone.flatMap(p => [...pieceMediaIds(p), oldId(p.id)]));
  const keys = gone.map(p => p.src?.key).filter(Boolean);
  if (keys.length) { const v = ls.get('plSongs', {}); keys.forEach(k => delete v[k]); ls.set('plSongs', v); }
  return gone;
}
const pieceMediaIds = (p: Piece) => [...(p.tracks || []).map(t => t.id), ...allScoreIds(p)];   // allScoreIds includes appended audio
// Clears what earlier deletes and replaced files left behind: media no piece uses, notes about
// playlists no longer in the library, and song versions of songs no longer on this device.
// Media added in the last hour is kept, in case another tab is still making a piece with it.
async function sweepOrphans() {
  const pieces = await idb.all('pieces'), used = new Set(pieces.flatMap((p: Piece) => [...pieceMediaIds(p), oldId(p.id)])), keys = new Set(pieces.flatMap((p: Piece) => [p.src?.key, p.pub?.key]).filter(Boolean));
  const recent = Date.now() - 3600e3; let n = 0;
  for (const id of await idb.keys('media')) if (!used.has(id)) { const m = await idb.get('media', id); if (!(m?.added > recent)) { await idb.del('media', id); n++; } }
  const v = ls.get('plSongs', null);
  if (v) { const k0 = Object.keys(v).length; for (const k of Object.keys(v)) if (!keys.has(k)) delete v[k]; if (Object.keys(v).length !== k0) ls.set('plSongs', v); }
  const mp = ls.get('plMaps', null);
  if (mp) { const k0 = Object.keys(mp).length, inPl = new Set(ls.get('playlists', []).flatMap((x: any) => (ls.get('plCache.' + x.code, null)?.songs || []).map((s: any) => s.key))); for (const k of Object.keys(mp)) if (!keys.has(k) && !inPl.has(k)) delete mp[k]; if (Object.keys(mp).length !== k0) ls.set('plMaps', mp); }
  const codes = new Set(ls.get('playlists', []).map((x: any) => x.code));
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('pp.plCache.') && !codes.has(k.slice(11))) localStorage.removeItem(k); } catch {}
  return n;
}
async function gcMedia(ids: any[]) {
  if (!ids.length) return;
  const pieces = await idb.all('pieces'); const used = new Set();
  for (const p of pieces) pieceMediaIds(p).forEach(i => used.add(i));
  for (const id of ids) if (!used.has(id)) await idb.del('media', id);
}

