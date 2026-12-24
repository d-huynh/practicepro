/* ---------- Text editor ("power editor") for a whole piece ---------- */
const PW_EXAMPLE = `# Ave verum corpus
subtitle: Alto

## Tracks
Full: ave-full.mp3
Alto: ave-alto.mp3

## Videos
Soprano: https://youtu.be/xxxxxxxxxxx
Alto: https://youtu.be/yyyyyyyyyyy

## Lyrics
[Verse 1]
0:12 Ave, ave verum corpus | 0:18 natum de Maria virgine
0:31 Vere passum, immolatum

@5 Cujus latus perforatum
Unda fluxit et sanguine`;
// One lyric line (or "|" half): optional time and/or @N in front, kept out of the stored text.
function parseLyricLines(lyr: any[]) {
  const r: any = { text: '', breaks: [], anchors: [], links: [], parts: [] };
  const LEAD = new RegExp(String.raw`^\s*(?:[-*•]\s*)?[\[(]?` + TS + String.raw`[\])]?(?:\s*[-–—:.,]\s*|\s+|$)`);
  // "T+B=0:12.4": a time for some voice parts only (raw text view).
  const PLEAD = new RegExp(String.raw`^\s*([SATB](?:\+?[SATB]){0,3})=` + TS + String.raw`(?:\s+|$)`);
  const LINKS = /^\s*((?:@(?:\d{1,3}|-)(?:\s+|$))+)/;
  const okTs = (x: string) => !x.split(':').slice(1).some((y: string | number) => +y >= 60);
  const codes = (s: string) => {
    const c: any = { ts: [], pts: [], pn: [] }; let m, guard = 0;
    while (guard++ < 16) {
      if ((m = s.match(LEAD)) && okTs(m[1]) && m[0].length) { c.ts.push(Math.round(tsToMs(m[1]))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(PLEAD)) && okTs(m[2])) { c.pts.push([normParts(m[1]), Math.round(tsToMs(m[2]))]); s = s.slice(m[0].length); continue; }
      if ((m = s.match(LINKS))) { c.pn.push(...m[1].match(/\d+|-/g)!.map((x: string) => x === '-' ? 0 : +x)); s = s.slice(m[0].length); continue; }
      break;
    }
    c.rest = s; c.any = c.ts.length + c.pts.length + c.pn.length > 0; return c;
  };
  const put = (c: any, li: number, ch: number) => {
    for (const t of c.ts) r.anchors.push({ t, line: li, ch });
    for (const [parts, t] of c.pts) r.anchors.push({ t, line: li, ch, parts });
    for (const n of c.pn) r.links.push({ point: n, line: li, ch });
  };
  const lines = lyr.map((line: string, li: number) => {
    if (lineKind(line)) return line.trim();
    const timeable = (x: string) => ['label', 'marks'].includes(lineKind(x)?.type);
    // "0:05 [Intro]": the time (or @N) of a section with no words, which is timed on its label line.
    { const c: any = codes(line); let rest = c.rest, m;
      if (!c.any && (m = rest.match(TS_END)) && okTs(m[1]) && timeable(rest.slice(0, m.index))) { c.ts.push(Math.round(tsToMs(m[1]))); c.any = true; rest = rest.slice(0, m.index); }
      if (c.any && timeable(rest)) { put(c, li, 0); return rest.trim(); } }
    // "words |" at the end: the next line goes on from this one (soft break on two lines); the "|" stays in the text.
    const je = joinEnd(line), joined = je != null; if (joined) line = line.slice(0, je);
    const parts = line.split('|'); let s = '';
    parts.forEach((part: Parts, k) => {
      // "[TB] 0:12 words", "[#17] @3 words": codes may also stand after or between the directives a line starts with.
      const c: any = codes(part); let m, pre = '', p = c.rest;
      for (let rest = p, tags = ''; (m = rest.match(/^\s*(\[([^\[\]\n]+)\])\s+/)) && (markOf(m[2]) || (k === 0 && voiceOf(m[2].trim())));) {
        tags += m[1] + ' '; const c2: any = codes(rest.slice(m[0].length)); rest = c2.rest;
        if (c2.any) { for (const q of ['ts', 'pts', 'pn']) c[q].push(...c2[q]); c.any = true; pre = tags; p = rest; }
      }
      part = p;
      if (!c.any && parts.length === 1 && (m = part.match(TS_END)) && okTs(m[1])) { c.ts.push(Math.round(tsToMs(m[1]))); c.any = true; part = part.slice(0, m.index); }
      part = k === 0 && !c.any ? part.replace(/\s+$/, '') : part.trim();
      if (pre) part = (pre + part).trim();
      if (!part.trim()) return;
      if (s) { s += ' '; r.breaks.push([li, s.length]); }
      const st = s.length + Math.max(0, part.search(/\S/));
      r.parts.push([li, k]);
      put(c, li, st);
      s += part;
    });
    return joined && s ? s + ' |' : s;
  });
  r.text = lines.join('\n');
  r.anchors.sort((a: Anchor, b: any) => a.t - b.t);
  return r;
}
// In written text a section without words has a line "—" that carries its time and point: "[Intro]" then "0:05 —"
// (or its first bar or key line does: "0:05 [#1]"). The app keeps them on the section's own line, so they go there before
// the text is read: "0:05 [Intro]". old: the model of the text before the change. In a section that had no words then,
// what stands before the first words typed also goes to the label; applyRawText moves it on to those words.
function foldDashes(rows: any[], old?: TextModel) {
  const CODES_RE = new RegExp(String.raw`^\s*(?:(?:(?:[SATB](?:\+?[SATB]){0,3}=)?` + TS + String.raw`|@(?:\d{1,3}|-))(?=\s|$)\s*)*`);
  const cut = (x: any) => { const c = x.match(CODES_RE)[0]; return [c.trim(), x.slice(c.length).trim()]; };
  const p = rows.map(cut), kind = (i: number) => lineKind(p[i][1])?.type, out = rows.slice(), drop = new Set(), nth = new Map(), was = new Map();
  if (old) { const n = new Map(); for (let li = 0; li < old.realCount; li++) if (old.labels[li]) { const t = old.lines[li].trim(), k = n.get(t) || 0; n.set(t, k + 1); was.set(t + '\n' + k, old.emptySec.has(li)); } }
  for (let i = 0; i < rows.length; i++) {
    if (kind(i) !== 'label') continue;
    const t = p[i][1], n = nth.get(t) || 0; nth.set(t, n + 1);
    const empty = was.get(t + '\n' + n); if (empty === false) continue;   // it had words: a "—" there is one of its lines
    let e = i + 1; while (e < rows.length && kind(e) !== 'label') e++;
    let dash = -1, word = -1, mark = -1;
    for (let j = i + 1; j < e; j++) {
      const x = p[j][1]; if (!x && !p[j][0]) continue;
      if (dash < 0 && x === '—') { dash = j; continue; }
      if (empty && dash < 0 && word < 0 && /^—\s+\S/.test(x)) { p[j][1] = x.replace(/^—\s+/, ''); out[j] = (p[j][0] ? p[j][0] + ' ' : '') + p[j][1]; }
      const k = kind(j); if (!k && word < 0) word = j;
      if (k === 'marks' && !lineKind(p[j][1]).setOnly && mark < 0 && word < 0) mark = j;
    }
    if (word >= 0 && !empty) continue;
    const has = !!p[i][0]; let c = '';
    if (dash >= 0) { drop.add(dash); c = p[dash][0]; }
    if (!c && !has) { const j = word >= 0 ? word : mark; if (j >= 0 && p[j][0] && (j === word || [...p[j][1].matchAll(MARK_RE)].some(x => ['bar', 'key'].includes(markOf(x[1])?.k!)))) { c = p[j][0]; out[j] = p[j][1]; } }
    if (c && !has) out[i] = c + ' ' + t;
  }
  return out.filter((_: any, i) => !drop.has(i));
}
function fmtTs(ms: number) {
  const ds = Math.round(ms / 100), s = Math.floor(ds / 10), dec = ds % 10;
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0') + (dec ? '.' + dec : '');
}
// A trim time to the millisecond, no trailing zeros: 2:10, 2:10.5, 2:10.537 (fmtTs rounds to tenths).
function fmtMs(ms: number) {
  ms = Math.max(0, Math.round(ms || 0)); const s = Math.floor(ms / 1000), r = ms % 1000;
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0') + (r ? ('.' + String(r).padStart(3, '0')).replace(/0+$/, '') : '');
}
// Playhead time with hundredths: 1:23.45
const fmtCs = (ms: number) => { ms = Math.max(0, ms || 0); const m = Math.floor(ms / 60000); return m + ':' + ((ms - m * 60000) / 1000).toFixed(2).padStart(5, '0'); };
function parsePower(src: string) {
  const r: any = { title: '', part: '', videos: [], bad: [], tracks: [], text: '', breaks: [], anchors: [], links: [] };
  const lyr = []; let inLyrics = false, sec = null;
  const parseTrackLine = (t: string) => { let m; if ((m = t.replace(/^[-*•]\s*/, '').match(/^(.*?)\s*[:–—]\s+(.+)$/))) r.tracks.push({ label: m[1].trim(), file: m[2].trim() }); else r.tracks.push({ label: '', file: t.replace(/^[-*•]\s*/, '') }); };
  const addVideo = (t: string) => {
    const um = t.match(/((?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be|youtube\.com)\/\S+)/i), id = um && youtubeId(um[1]);
    if (!id) { r.bad.push(t); return; }
    if (r.videos.some((v: Video) => v.id === id)) return;
    const name = t.replace(um[1], '').replace(/^[\s\-*•]+/, '').replace(/[\s:–—\-|]+$/, '').trim();
    r.videos.push({ kind: 'youtube', id, url: /^https?:/i.test(um[1]) ? um[1] : 'https://' + um[1], name: name || 'Video ' + (r.videos.length + 1) });
  };
  for (const raw of (src || '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = raw.trim(); let m;
    if ((m = t.match(/^##\s*(.*)$/))) {
      const n = m[1].toLowerCase();
      sec = /timing/.test(n) ? 'timings' : /video|link|youtube/.test(n) ? 'videos' : /track|audio|file|mp3|recording/.test(n) ? 'tracks' : 'lyrics';
      continue;
    }
    if (!r.title && !sec && !inLyrics && (m = t.match(/^#\s*(.+)$/))) { r.title = m[1].trim(); continue; }
    if (!inLyrics && sec !== 'lyrics' && (m = t.match(/^(?:subtitle|part|voice(?: part)?)\s*:\s*(.*)$/i))) { r.part = m[1].trim(); continue; }
    if (sec === 'timings') continue;   // read by applyTimings
    if (sec === 'videos') { if (t) addVideo(t); continue; }
    if (sec === 'tracks') r.tracksSec = true;
    if (sec === 'tracks' && (m = t.match(/^[-*•]?\s*(?:play order|order|segments|repeat)\s*:\s*(.*)$/i))) { const l = parsePlayOrder(m[1]); if (r.tracks.length) r.tracks[r.tracks.length - 1].segments = l; else r.segments = l; continue; }
    if (sec === 'tracks' && t) { const ov = /\(\s*one verse\s*\)\s*$/i.test(t); const t2 = t.replace(/\s*\(\s*one verse\s*\)\s*$/i, ''); const n0 = r.tracks.length; parseTrackLine(t2); if (r.tracks.length > n0 && ov) r.tracks[n0].oneVerse = true; continue; }
    if (sec === 'tracks') { if (t && (m = t.replace(/^[-*•]\s*/, '').match(/^(.*?)\s*[:–—]\s+(.+)$/))) r.tracks.push({ label: m[1].trim(), file: m[2].trim() }); else if (t) r.tracks.push({ label: '', file: t.replace(/^[-*•]\s*/, '') }); continue; }
    if (sec === 'lyrics') { lyr.push(raw.replace(/\s+$/, '')); continue; }
    // older format, no ## sections: YouTube lines anywhere, the rest is lyrics
    if (!inLyrics && !t) continue;
    if (/(?:youtu\.be\/|youtube\.com\/)/i.test(t)) { addVideo(t); continue; }
    inLyrics = true; lyr.push(raw.replace(/\s+$/, ''));
  }
  while (lyr.length && !lyr[0].trim()) lyr.shift();
  while (lyr.length && !lyr[lyr.length - 1].trim()) lyr.pop();
  Object.assign(r, parseLyricLines(foldDashes(lyr)));
  return r;
}
// "Play order: 0:00–2:10 ×2, 0:00–end": ranges of the audio file, played one after another.
function parsePlayOrder(txt: string) {
  const T = String.raw`(\d{1,2}(?::\d{1,2}){1,2}(?:\.\d{1,3})?)`, re = new RegExp(String.raw`^${T}?\s*(?:[-–—]|to)?\s*(?:${T}|end)?\s*(?:[x×*]\s*(\d{1,2}))?$`, 'i'), out = [];
  for (const it of txt.split(/[,;]/).map((x: string) => x.trim()).filter(Boolean)) {
    const m = it.match(re); if (!m) continue;
    const seg: any = { from: m[1] ? Math.round(tsToMs(m[1])) : 0 }; if (m[2]) seg.to = Math.round(tsToMs(m[2]));
    for (let k = 0; k < Math.min(+(m[3] || 1), 20); k++) out.push({ ...seg });
  }
  return cleanSegments(out) || [];
}
const playOrderText = (list: any[]) => list.map((s: any) => fmtMs(s.from) + '–' + (s.to != null ? fmtMs(s.to) : 'end')).join(', ');
function pieceToPower(p: Piece) {
  const out = ['# ' + p.title];
  if (p.part) out.push('subtitle: ' + p.part);
  if (p.tracks.length) {
    out.push('', '## Tracks');
    const po = (t: Track | null | undefined) => realSegs(t!.segments) && !hasFileRows(t) ? playOrderText(t!.segments!) : '', same = p.tracks.length > 1 && p.tracks.every(t => po(t) === po(p.tracks[0]));
    if (same && po(p.tracks[0])) out.push('Play order: ' + po(p.tracks[0]));
    for (const t of p.tracks) { out.push(`${trackName(t)}: ${t.name}${t.oneVerse ? ' (one verse)' : ''}`); if (!same && po(t)) out.push('Play order: ' + po(t)); }
  }
  if (getVideos(p).length) { out.push('', '## Videos'); for (const v of getVideos(p)) { const tr = v.track && p.tracks.find(t => t.id === v.track); out.push(`${tr ? trackName(tr) : v.name}: ${v.url || ytUrl(v.id)}`); } }
  const lv = lyricsView(p);
  if (lv) {
    out.push('', '## Lyrics');
    const md = lyricModel(lv.score!), linkAt = new Map(), own = new Map();
    for (const l of lv.score!.links || []) { const k = segOf(l, md); if (k >= 0 && l.point >= 0) linkAt.set(k, l.point); }
    if (!lv.score!.links && isLinked(p)) for (const [k, i] of linkMaps(viewsOf(p).sv!, lv.score!, md).jumps) linkAt.set(k, i + 1);   // older songs keep the link on the point
    for (const a of ownOnly(lv.anchors).sort(byT)) { const k = segOf(a, md); if (k >= 0 && !(a.auto && a.t === 0)) own.set(k, (own.get(k) || '') + (a.parts ? a.parts.split('').join('+') + '=' : '') + fmtTs(a.t) + ' '); }
    // Each line's own times ("T+B=0:12" for some parts), then "@N" / "@-". A line that follows its point has neither: see “## Timings”.
    const codesOf = (k: number) => (own.get(k) || '') + (linkAt.has(k) ? (linkAt.get(k) ? '@' + linkAt.get(k) : '@-') + ' ' : '');
    const LEADX = new RegExp(String.raw`^\s*[\[(]?` + TS + String.raw`[\])]?\s*`);
    md.lines.forEach((line, li) => {
      if (li >= md.realCount) return;
      if (md.emptySec.has(li)) { out.push(line.trim()); if (!md.ebar.has(li)) out.push(codesOf(md.lineSegs[li][0].index) + '—'); return; }
      if (md.ebarOf.has(li)) { out.push(codesOf(md.lineSegs[md.ebarOf.get(li)!][0].index) + line.trim()); return; }
      if (md.labels[li] || md.lineSegs[li][0]?.mark) {
        const es = md.lineSegs[li][0]; out.push((es ? codesOf(es.index) : '') + line.trim()); return;
      }
      if (md.marks[li]) { out.push(line.trim()); return; }
      const segs = md.lineSegs[li];
      if (!segs.length) { out.push(''); return; }
      let s = line.slice(0, segs[0].ch);
      segs.forEach((seg, k) => {
        let txt = line.slice(seg.ch, seg.end).replace(/\s+$/, '').replace(LEADX, '');
        if (segs.length === 1) { const e = txt.match(TS_END); if (e) txt = txt.slice(0, e.index); }
        s += (k ? ' | ' : '') + codesOf(seg.index) + txt;
      });
      out.push(s);
    });
  }
  if (p === piece) { const t = timingsText(); if (t) out.push('', T_HEAD, t); }
  return out.join('\n');
}
function powerSheet(existing: Piece | null, lyricsOnly?: undefined) {
  const ta = h('textarea', { id: 'pwText', class: 'pw-ta', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: lyricsOnly ? '[Verse 1]\n0:12 First line\nSecond line' : PW_EXAMPLE });
  // Lyrics only: the rest of the piece's text stays as it is, hidden.
  const full = existing ? pieceToPower(existing) : '', cut = full.indexOf('\n## Lyrics\n');
  const src0 = (v: string) => lyricsOnly ? head + '\n\n## Lyrics\n' + v : v;
  const head = !lyricsOnly ? '' : cut >= 0 ? full.slice(0, cut) : full.replace(/\s+$/, '');
  ta.value = !lyricsOnly ? full : cut >= 0 ? full.slice(cut + '\n## Lyrics\n'.length) : '';
  const full0 = splitTimings(ta.value), r0 = parsePower(src0(ta.value));
  const src = () => lyricsOnly ? head + '\n\n## Lyrics\n' + ta.value : ta.value;
  const prev = h('div', { class: 'pw-prev', 'aria-live': 'polite' });
  const err = h('p', { class: 'small', style: 'color:var(--danger);margin:0' });
  const draw = () => {
    const r = parsePower(src()); prev.textContent = '';
    if (!ta.value.trim()) { prev.append(h('span', { class: 'muted small' }, tx('A preview of the piece appears here as you type.'))); return r; }
    prev.append(h('h3', { text: r.title || tx('No title yet') }));
    if (!r.title) prev.append(h('span', { class: 'warn' }, tx('Start with a title line, like “# Ave verum corpus”.')));
    if (r.part) prev.append(h('span', { class: 'muted small', text: tx('Subtitle: {part}', { part: r.part }) }));
    if (r.videos.length) prev.append(h('div', { class: 'pw-vids' }, r.videos.map((v: Video) => h('span', { class: 'pw-vid', text: '▶ ' + v.name }))));
    for (const b of r.bad) prev.append(h('span', { class: 'warn', text: tx('Not a YouTube video link: {b}', { b }) }));
    if (r.tracks.length) prev.append(h('div', { class: 'pw-vids' }, r.tracks.map((t: any) => { const ok = !existing || existing.tracks.some((x: any) => x.name === t.file || stripExt(x.name) === stripExt(t.file)); return h('span', { class: ok ? 'pw-vid' : 'pw-vid warn', text: (ok ? '♪ ' : '⚠ ') + (t.label || t.file) + (ok ? '' : ' · ' + tx('file not in this piece')) }); })));
    const exSv = existing && viewsOf(existing).sv, nPts = (exSv?.score.points || []).length;
    if (r.links.some((l: any) => l.point > 0) && !nPts) prev.append(h('span', { class: 'warn', text: tx('Lines marked @N link to score points, but this piece has no numbered points yet.') }));
    if (r.text.trim()) {
      const md = lyricModel({ text: r.text, breaks: r.breaks }), at = new Map(r.anchors.map((a: Anchor) => [a.line + ':' + a.ch, a.t]));
      // times that lines get from the score (in order, @N jumps)
      let viaPt = null;
      if (nPts && existing!.linked !== false) {
        const mp = linkMaps(exSv!, { links: r.links }, md), pts = exSv!.score.points, sAn = (exSv!.active ? existing!.anchors : existing!.alt?.anchors) || [];
        const tOf = new Map(); for (const a of sAn) if (a.pid && !tOf.has(a.pid)) tOf.set(a.pid, a.t);
        viaPt = md.segs.map((sg, k) => { const i = mp.segPt[k]; return i >= 0 && sg.with == null ? { n: i + 1, t: mp.isStart(k) ? tOf.get(pts![i].id) : null, jump: mp.jumps.has(k), start: mp.isStart(k) } : null; });
      }
      const box = h('div', { class: 'pw-lines' }); let nTimed = 0;
      md.order.forEach(li => {
        if (md.labels[li]) { box.append(h('div', { class: 'psect' }, ...sectBody(md, li)));
          const es = md.lineSegs[li][0]; if (!es) return;
          const t: any = at.get(li + ':0'); if (t != null) nTimed++; else if (es.mark) return;
          box.append(h('div', { class: 'pl' }, h('span', { class: 'ps' }, t != null ? h('span', { class: 'pt', text: fmtTs(t) }) : null, es.mark ? null : h('span', { class: 'eline', 'aria-label': tx('No words') }, '—'))));
          return; }
        if (md.marks[li]) { const r = markRow(md.lines[li], false, md.virt.has(li), null, null, false, noteOffAt(md, li)); if (r) box.append(r); return; }
        const segs = md.lineSegs[li];
        if (!segs.length) { box.append(h('div', { class: 'gapl' })); return; }
        box.append(h('div', { class: 'pl' + (md.virt.has(li) ? ' virt' : '') }, segs.map((sg: Seg) => {
          const t: any = at.get(li + ':' + sg.ch), v = viaPt?.[sg.index];
          let chip = null;
          if (v?.start) { chip = h('span', { class: 'pt' + (v.jump ? '' : ' auto'), text: `@${v.n}` + (v.t != null ? ' · ' + fmtTs(v.t) : '') }); if (v.t != null) nTimed++; }
          else if (t != null) { chip = h('span', { class: 'pt', text: fmtTs(t) }); nTimed++; }
          else if (sg.with != null) chip = null;
          else if (v) chip = h('span', { class: 'pt auto', text: tx('on @{n}', { n: v.n }) });
          else if (viaPt) chip = h('span', { class: 'pt auto', text: '@-' });
          return h('span', { class: 'ps' }, chip, sg.text);
        })));
      });
      prev.append(h('span', { class: 'muted small', text: txn('{n} lyric lines and parts, {nTimed} with a time', md.segs.filter(x => !x.empty).length, { nTimed }) + (viaPt ? ' ' + tx('(from the score points)') : '') }), box);
    } else prev.append(h('span', { class: 'muted small' }, tx('No lyrics yet.')));
    return r;
  };
  hashInBox(ta);
  let tmr: number | undefined; ta.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(draw, 150); });
  draw();
  const save = h('button', { class: 'btn primary', onclick: async () => {
    const r: any = parsePower(src());
    if (!r.title) { err.textContent = tx('Add a title line at the top, like “# Ave verum corpus”.'); return; }
    if (r.bad.length) { err.textContent = tx('Fix or remove the lines marked as not a YouTube link.'); return; }
    const score = r.text.trim() ? { kind: 'lyrics', text: r.text, breaks: r.breaks, links: r.links } : null;
    if (!existing) {
      const p: any = { id: uid(), title: r.title, part: r.part, created: Date.now(), updated: Date.now(), tracks: [], score, anchors: r.anchors, mapTrack: null };
      if (r.videos.length) p.videos = r.videos;
      await idb.put('pieces', p); closeSheet(); await openPiece(p.id);
      toast(r.anchors.length ? txn('Created “{title}” with {n} timings.', r.anchors.length, { title: p.title }) : tx('Created “{title}”.', { title: p.title }));
      return;
    }
    pushUndo();
    piece.title = r.title; piece.part = r.part;
    const oldV = getVideos(piece);
    for (const t of r.tracks) { const x = piece.tracks.find(y => y.name === t.file || stripExt(y.name!) === stripExt(t.file)); if (x) { t.x = x; if (t.label && t.label !== stripExt(x.name!)) x.label = t.label; else delete x.label; if (t.oneVerse) x.oneVerse = true; else delete x.oneVerse; } }
    if (r.tracksSec) for (const x of piece.tracks) {
      const l = r.tracks.find((t: any) => t.x === x)?.segments || r.segments;
      // A play order with appended files isn't written in the text: it stays as set in the track.
      if (realSegs(l)) x.segments = l; else if (!hasFileRows(x)) delete x.segments;
    }
    // A video keeps its track; a new one goes with the track of the same voice part.
    for (const v of r.videos) { const o = oldV.find(y => y.id === v.id), tr = piece.tracks.find(t => trackName(t).toLowerCase() === (v.name || '').toLowerCase()); if (tr) v.track = tr.id; else if (o?.track && piece.tracks.some(t => t.id === o.track)) v.track = o.track; }
    if (r.videos.length) piece.videos = r.videos; else delete piece.videos;
    applySegs();
    { const nt = splitTimings(ta.value); if (nt.rows && nt.rows.join('\n') !== (full0.rows || []).join('\n') && applyTimings(nt.rows)) undoStack.pop(); }
    const lv = lyricsView(piece);
    const svv = viewsOf(piece).sv;
    if (svv && !(lv && !lv.score!.links)) for (const q of svv.score.points || []) delete q.seg;
    if (r.links.length) piece.linked = true;
    const sameText = lv && JSON.stringify([r.text, r.breaks, r.links, r.anchors]) === JSON.stringify([r0.text, r0.breaks, r0.links, r0.anchors]);
    if (sameText) { /* only other parts of the song were edited: the text, its times and links stay exactly as they are */ }
    else if (score) {
      if (lv) {
        const oldReal = lyricModel(lv.score!).realCount, newReal = lyricModel(score).realCount;
        const keepV = (lv.anchors || []).filter((a: any) => !a.via && (a.line >= oldReal || a.line === END_LINE)).map((a: any) => a.line === END_LINE ? a : { ...a, line: a.line - oldReal + newReal }), text0 = lv.score!.text;
        lv.score!.text = score.text; lv.score!.breaks = score.breaks; lv.score!.links = score.links;
        // A time that still reads the same keeps its exact milliseconds (and stays the same timestamp).
        const lmap = lineMap(text0!.split('\n'), score.text.split('\n')), from = new Map(); lmap.forEach((j, i) => { if (j >= 0) from.set(j, i); });
        const exact = r.anchors.map((a: Anchor) => { const o = ownOnly(lv.anchors).find(x => x.line === from.get(a.line) && (x.parts || '') === (a.parts || '') && fmtTs(x.t) === fmtTs(a.t)); return o ? { ...a, t: o.t, id: o.id } : a; });
        const an = [...exact, ...keepV].sort((a, b) => a.t - b.t);
        if (lv === piece.alt) piece.alt.anchors = an; else piece.anchors = an;
      }
      else if (!piece.score) { piece.score = score; piece.anchors = r.anchors; }
      else piece.alt = { score, anchors: r.anchors };
    } else if (lv && lv.score === piece.score) { if (piece.alt) switchView(true); else { piece.score = null; piece.anchors = []; } }
    else if (lv) delete piece.alt;
    if (!sameText && isLinked(piece)) {
      const v2 = viewsOf(piece), md2 = lyricModel(v2.lv!.score), was = new Set(r0.links.map((l: any) => l.line + ':' + l.ch + ':' + l.point));
      syncTimes({ from: r.anchors.length ? 'lyrics' : 'sheet', relink: new Set(r.links.filter((l: any) => !was.has(l.line + ':' + l.ch + ':' + l.point)).map((l: any) => segOf(l, md2)).filter((k: any) => k >= 0)) });
    }
    vCache = null;
    await savePiece(true); closeSheet();
    $('#pTitle').textContent = piece.title;
    await checkMissing(); await renderScore(); applyVideoMode(); setMode(mode); renderTracks(); curIdx = -2; tick(); highlight(true);
    toast(tx('Saved. Undo in Sync undoes timing changes.')); dropLateVerseTimings();
  } }, existing ? tx('Save changes') : tx('Create piece'));
  openSheet(lyricsOnly ? tx('Edit lyrics') : existing ? tx('Edit as text') : tx('New piece from text'),
    h('details', { class: 'pw-help' }, h('summary', null, tx('How the format works')),
      h('pre', { text: PW_EXAMPLE }),
      h('ul', { class: 'small', style: 'margin:0;padding-left:1.2em' },
        h('li', null, tx('“# ” is the title. “subtitle:” adds a line under it (optional).')),
        h('li', null, tx('“## Tracks”: the audio files of the piece, with the voice part before each (“Alto: alto.mp3”). “Play order: 0:00–2:10 ×2, 0:00–1:05” under a track repeats parts of its audio one after another (above all the tracks: every track the same way); timings follow that joined order.')),
        h('li', null, tx('“## Videos”: one YouTube link per line, with the voice part before it. A link named like a track goes with that track.')),
        h('li', null, tx('“## Lyrics”: the words. Empty lines only add space. “[Verse 2]” or “[Chorus]” on its own line names a section.')),
        h('li', null, tx('A section name with no words under it (“[Chorus]” again) repeats the words of the one before. Give its first line a time and the other lines take the same gaps. “[Chorus] [=]” keeps the same times, so Next skips its lines; “[Chorus] [= Chorus 1]” says which one it repeats.')),
        h('li', null, tx('Section names show in each singer’s language: [Verse 2], [Strophe 2] and [Куплет 2] are the same. “[Gloria = G]” gives a section its own short name on the section tabs.')),
        h('li', null, tx('“[#A]” on its own line is a rehearsal section A (a boxed letter, “A” on the tabs). “[Pitch: D]” (or [Ton: D], [Тон: D]) gives the starting note or chord; add “| Bass, Tenor” for some tracks only.')),
        h('li', null, tx('“[Key: G]” (or [Tonart: G], [Тональність: G]) shows the key; a later one marks a key change, on its own line, after a section name (“[Verse 3] [Key: A]”) or inside a line.')),
        h('li', null, tx('Every tag is “[name: value]”: [Section: Gloria], [Voice: T+B], [Bar: 17], [Mark: B], [Key: G], [Pitch: D], [Dynamic: mf], [Direction: softly], [Note: …], [Same: Chorus 1], [Last: 8s], [Short: Gl], [Tracks: Bass]. The short forms below mean the same. Tags at the start of a line can stand in any order.')),
        h('li', null, tx('Notes in several languages: “[! Softer] [!de Leiser]” (or “[Note.de: Leiser]”). Each singer sees the note in the app’s language, else the one without a language.')),
        h('li', null, tx('A section line can carry marks after the name: “[Verse 2] [! Goes up a tone] [m.33] [#B]”.')),
        h('li', null, tx('“[Interlude] [last 8s]”: in practice, the section without words gets a button that plays its last 8 seconds (Settings › Advanced sets the default, 5 s). “[last off]” hides the button.')),
        h('li', null, tx('Marks change no timing: [#17] or [m.17] bar number (shown in the left margin; typing #17 and a space writes it), [mf] [p] dynamics, [cresc.] [rit.] [a tempo], [↑] [↓], [~ any direction] in italics. Words like [hum] or [slower] work inside a line.')),
        h('li', null, tx('“[! Verse 2 goes up]” (or “[Note: …]”) shows a note to the singers. On its own line it is a note box; inside a line a small note.')),
        h('li', null, tx('“[Starting pitches | Bass, Tenor]”: a section only for those tracks (track names or voice parts). Singers on other tracks don’t see it. In Edit, the ♪ chip next to a section picks the tracks.')),
        h('li', null, tx('A time like 0:12 or [1:02:10] at the start of a line sets when it starts. Times are taken out of the text when you save and kept as the piece’s timings.')),
        h('li', null, tx('“|” splits a long line into two highlighted parts. A time after it times the second part.')),
        h('li', null, tx('With a score: each lyric line takes the next score point in order. “@5” at the start of a line jumps to point 5; lines after it continue from there. “@-” marks a line with no point of its own: it keeps its own timing and the score stays on the point before.')),
        h('li', null, tx('Voice parts: “[T+B] And the waters rise” marks one line for tenors and basses. “[S+A]” (or [T], [Alto]…) on its own line marks the lines below it, until “[All]”, an empty line or a new section. Only those singers follow the timings of those lines.')),
        h('li', null, tx('A labelled verse with no timings left reuses the timings of the verse before it, so one recorded verse can be practised with every verse’s words.')))),
    h('div', { class: 'field' }, h('label', { for: 'pwText' }, tx('Piece as text')), ta),
    h('span', { class: 'lbl2' }, tx('Preview')), prev,
    existing?.tracks.length ? h('p', { class: 'muted small', style: 'margin:0' }, tx('Audio files stay as they are. Add or remove them from the ⋯ menu.')) : null,
    err, h('div', { class: 'actions' }, save));
}

/* ---------- Pasted timestamps (YouTube comment style) and YouTube links ---------- */
const TS = String.raw`((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?)`;
const TS_START = new RegExp(String.raw`^\s*(?:[-*•]\s*)?[\[(]?` + TS + String.raw`[\])]?(?=\s|$|[-–—:|.,])`);
const TS_END = new RegExp(String.raw`\s[\[(]?` + TS + String.raw`[\])]?\s*$`);
const TS_LEAD = new RegExp(String.raw`^([\[(]?)` + TS + String.raw`([\])]?)(?=\s|$)`);
// A time typed in a box: "2:10", "2:10.5", "1:02:10"; also "2.10.5" / "2 10" / "2,5" (phone keyboards) and plain seconds ("130"). Returns ms or null.
function typedMs(v: string) {
  v = String(v || '').trim().replace(/,/g, '.').replace(/\s*[;\s]\s*/g, ':');
  if (!v.includes(':') && /^\d{1,2}\.\d{1,2}\.\d{1,3}$/.test(v)) v = v.replace('.', ':');
  if (/^\d{1,4}(?:\.\d{1,3})?$/.test(v)) return Math.round(parseFloat(v) * 1000);
  if (!/^\d{1,2}(?::\d{1,2}){1,2}(?:\.\d{1,3})?$/.test(v)) return null;
  return Math.round(tsToMs(v));
}
function tsToMs(s: string) { const p = s.split(':').map(Number); let sec = 0; for (const n of p) sec = sec * 60 + n; return sec * 1000; }
function parseTimestamps(text: string | undefined) {
  const out: any[] = [];
  (text || '').replace(/\r\n?/g, '\n').split('\n').forEach((line: string, i) => {
    const m = line.match(TS_START) || line.match(TS_END);
    if (!m) return;
    const parts = m[1].split(':'); if (parts.slice(1).some(x => +x >= 60)) return;
    out.push({ t: tsToMs(m[1]), line: i, ch: line.search(/\S/) });
  });
  return out.sort((a, b) => a.t - b.t);
}
function youtubeId(url: string) {
  url = (url || '').trim(); if (!url) return null;
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([\w-]{11})/i);
  return m ? m[1] : null;
}
const ytUrl = (id: string, ms?: number) => `https://www.youtube.com/watch?v=${id}` + (ms! > 0 ? `&t=${Math.floor(ms! / 1000)}s` : '');
const getVideos = (p: Piece) => p ? (p.videos || (p.video ? [p.video] : [])) : [];
const videoOnly = () => !!(piece && getVideos(piece).length && !piece.tracks.length);
function curVideo() { const v = getVideos(piece), tv = !videoOnly() && v.find(x => x.track && x.track === activeTrack); if (tv) return tv; return v.find(x => x.id === piece.activeVideo) || pickMine(v, (x: any) => nameParts(x.name)) || v.find(x => !nameParts(x.name!).includes('P')) || v[0]; }
function videosToText(vs: any[]) { return vs.map((v: Video) => (v.name ? v.name + ' ' : '') + (v.url || ytUrl(v.id))).join('\n'); }
function parseVideoLines(text: any) {
  const out: any[] = [], bad = [];
  for (const raw of (text || '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/(https?:\/\/\S+|(?:www\.|m\.)?youtu(?:\.be|be\.com)\/\S+)/i);
    const id = youtubeId(m ? m[1] : line);
    if (!id) { bad.push(line); continue; }
    const name = (m ? line.replace(m[1], '') : '').replace(/[\s:–—-]+$/, '').replace(/^[\s:–—-]+/, '').trim();
    if (!out.some(v => v.id === id)) out.push({ kind: 'youtube', id, url: m ? m[1] : ytUrl(id), name: name || 'Video ' + (out.length + 1) });
  }
  return { videos: out, bad };
}
function applyTextTimestamps(quiet?: undefined) {
  if (piece?.score?.kind !== 'lyrics') return 0;
  const found = parseTimestamps(piece.score.text);
  if (!found.length) return 0;
  pushUndo(); piece.anchors = found; deriveLinked(); savePiece(); curIdx = -2;
  if (!quiet) toast(txn('Found {n} timestamps in the text. Timings set from them.', found.length), 4000);
  return found.length;
}
let ytMs = 0, ytLabel: any = '';
function setYtLink(ms: number, label?: string) {
  ytMs = ms; ytLabel = label;
  $('#ytName').textContent = getVideos(piece).length > 1 ? curVideo().name : 'YouTube';
  const a = $('#ytLink'); a.href = ytUrl(curVideo().id, ms);
  a.textContent = ms > 0 ? tx('Open in YouTube at {time}', { time: fmt(ms) }) : tx('Open in YouTube');
  $('#ytMsg').textContent = label || tx('Tap a line to choose where to start.');
}

