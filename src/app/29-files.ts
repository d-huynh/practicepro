/* ---------- Export and import ---------- */
// A copy that is not tied to an upload: new id, same files (media are shared by id).
async function duplicatePiece(id: string, title?: string) {
  const src = piece?.id === id ? storedPiece(piece) : await idb.get('pieces', id); if (!src) return null;
  const c = cloneJ(src); PPF.splitVerses(c); c.id = uid(); c.title = title || tx('{title} (copy)', { title: src.title || tx('Untitled') });
  delete c.pub; delete c.sync; delete c.demo; delete c.fresh; c.created = c.updated = Date.now();
  await idb.put('pieces', c); return c;
}
// The playlist song a copy was made from (Keep both, Duplicate): a saved playlist has a song with the copy's
// map name but another id.
function playlistOrigin(p: Piece) {
  const key = p?.src?.key; if (!key || !/\.json$/.test(key)) return null;
  for (const x of ls.get('playlists', [])) for (const s of ls.get('plCache.' + x.code, null)?.songs || []) if (s.key === key && s.id && s.id !== p.id) return s;
  return null;
}
// Makes this copy the playlist's version on this device: it takes the playlist song's place (id, upload,
// version note) and counts as changed, so the Publishing page offers "Upload changes" for it.
async function replaceOrigin(s: any) {
  const cp = piece, orig = await idb.get('pieces', s.id);
  const c = cloneJ(storedPiece(cp));
  c.id = s.id; c.title = orig?.title || s.title || c.title; c.created = orig?.created || c.created; c.updated = Date.now();
  c.src = orig?.src || cp.src; if (orig?.pub) c.pub = orig.pub; else delete c.pub;
  if (!c.myNote && orig?.myNote) c.myNote = orig.myNote;
  c.sync = { rev: orig?.sync?.rev || null, fp: 'x', at: orig?.sync?.at || 0 };
  dead.add(cp); stopAudio(); closeSheet();
  await idb.put('pieces', c); await idb.del('pieces', cp.id);
  if (orig) await gcMedia(pieceMediaIds(orig));
  toast(window.PPX?.isAdmin?.() ? tx('“{title}” now has your copy’s content. Upload it in Online storage (Upload changes) so singers get it.', { title: c.title }) : tx('“{title}” now has your copy’s content.', { title: c.title }), 6000);
  goLibrary(); await openPiece(c.id);
}
async function setSync(id: string, s: any) {
  const cur = await idb.get('pieces', id); if (cur) { cur.sync = s; await idb.put('pieces', cur); }
  if (piece?.id === id) piece.sync = s;
}
// Export: name this version, so importing it on another device can tell whether it is new there.
async function stampForExport(p: Piece) {
  const was = p.sync?.rev; const j = PPF.stamp(p, mapJSON(p));
  if (p.sync!.rev !== was) await setSync(p.id, p.sync);
  return j;
}
function mapJSON(p: Piece) { return PPF.mapJSON(p === piece ? storedPiece(p) : p); }
async function buildBundle(p: Piece) {
  const j = await stampForExport(p); j.format = 'practicepro-bundle'; j.files = {};
  const files: any = {}; const used = new Set();
  const add = async (ref: Score | FileRef, dir: string) => {
    const m = await idb.get('media', ref.id!); if (!m) return;
    let name = (ref.name || m.name || 'file').replace(/[\\/:*?"<>|]/g, '_'); let n = name, k = 2;
    while (used.has(dir + n)) n = stripExt(name) + ' (' + (k++) + ')' + (name.match(/\.[^.]+$/)?.[0] || '');
    used.add(dir + n); j.files[ref.id!] = dir + n;
    files[dir + n] = [new Uint8Array(await m.blob.arrayBuffer()), { level: 0 }];
  };
  for (const t of p.tracks) { await add(t, 'audio/'); for (const m of t.more || []) await add(m, 'audio/'); }
  for (const sc of [p.score, p.alt?.score]) {
    if (sc?.kind === 'pdf') await add(sc, 'score/');
    if (sc?.kind === 'images') for (const it of sc.items!) await add(it, 'score/');
    if (sc?.kind === 'lyrics') files['score/lyrics.txt'] = [fflate.strToU8(sc.text), { level: 6 }];
  }
  files['map.json'] = [fflate.strToU8(JSON.stringify(j, null, 1)), { level: 6 }];
  return new Blob([fflate.zipSync(files)], { type: 'application/zip' });
}
async function shareSheet() {
  const p = piece; const base = slug(p.title + (p.part ? ' ' + p.part : ''));
  const ids = [...p.tracks.map(t => t.id), ...allScoreIds(p)]; let size = 0;
  for (const id of ids) size += (await idb.get('media', id!))?.size || 0;
  const row = (title: string, desc: string, label: string, fn: () => Promise<boolean>) => { const b = h('button', { class: 'btn primary' }, label); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e: any) { toast(tx('Could not create the file: {message}', { message: e.message })); } b.disabled = false; }; return h('div', { class: 'opt' }, h('div', null, h('b', null, title), h('span', { class: 'muted' }, desc)), b); };
  const parts = [
    row(tx('Whole piece (.zip)'), (p.tracks.length ? (p.score?.kind === 'lyrics' ? tx('Audio, lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('Audio, score and timings in one file, about {size}.', { size: fmtSize(size + 4000) })) : getVideos(p).length ? (p.score?.kind === 'lyrics' ? tx('YouTube links, lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('YouTube links, score and timings in one file, about {size}.', { size: fmtSize(size + 4000) })) : (p.score?.kind === 'lyrics' ? tx('Lyrics and timings in one file, about {size}.', { size: fmtSize(size + 4000) }) : tx('Score and timings in one file, about {size}.', { size: fmtSize(size + 4000) }))) + ' ' + tx('The other person opens it with “Open shared file”.'), tx('Save'), async () => saveFile(base + '.zip', await buildBundle(p))),
    row(tx('Timings only (.json)'), (p.score?.kind === 'lyrics' ? tx('A small file with the timings and lyrics.') : tx('A small file with the timings.')) + ' ' + (p.score && p.score.kind !== 'lyrics' ? tx('The other person adds the same audio and score themselves.') : tx('The other person adds the same audio themselves.')), tx('Save'), async () => saveFile(base + '.timings.json', new Blob([JSON.stringify(await stampForExport(p), null, 1)], { type: 'application/json' }))),
  ];
  const sep: [string, string, () => Promise<any>][] = [];
  const lvx = lyricsView(p); if (lvx) sep.push([tx('Text'), base + '.lyrics.txt', async () => new Blob([lvx.score!.text!], { type: 'text/plain' })]);
  const mediaRow = (ref: Score | FileRef): [string, string, () => Promise<any>] => [stripExt(ref.name!), ref.name!, async () => (await idb.get('media', ref.id!))?.blob];
  for (const sc of [p.score, p.alt?.score]) { if (sc?.kind === 'pdf') sep.push(mediaRow(sc)); if (sc?.kind === 'images') sc.items!.forEach(it => sep.push(mediaRow(it))); }
  p.tracks.forEach(t => sep.push(mediaRow(t)));
  const sepList = h('div', { class: 'alist' });
  for (const [label, fname, get] of sep) {
    const b = h('button', { class: 'btn' }, tx('Save'));
    b.onclick = async () => { const blob = await get(); if (!blob) return toast(tx('That file is missing on this device.')); saveFile(fname, blob); };
    sepList.append(h('div', { class: 'opt' }, h('div', null, h('b', { text: label }), h('span', { class: 'muted', text: fname })), b));
  }
  openSheet(tx('Share or back up'), ...parts, h('span', { class: 'lbl2' }, tx('Separate files')), sepList,
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Nothing is uploaded anywhere. You choose where each file goes.')));
}

// A new version of a song takes the place of the one here: what is the singer's own stays (Dan 2026-12-24).
const PERSONAL = ['myVerses', 'myRow', 'myNote', 'verse', 'split', 'noViews', 'layoutChosen', 'zoom', 'compZoom', 'vstate', 'showVideo', 'activeVideo', 'used'] as const;
function keepPersonal(p: any, old: Piece) {
  PPF.splitVerses(old);
  for (const k of PERSONAL) if (old[k] !== undefined) p[k] = old[k];
  // The chosen track, also when its audio was replaced (new id, same name).
  const t = old.userTrack && old.tracks.find(x => x.id === old.userTrack);
  const now = t && (p.tracks.find((x: Track) => x.id === t.id) || p.tracks.find((x: Track) => trackLabel(x) === trackLabel(t)));
  if (now) p.userTrack = now.id;
  // "Text only" has the text as the main view.
  if (old.layoutChosen && old.alt?.score && p.alt?.score && (old.score?.kind === 'lyrics') !== (p.score?.kind === 'lyrics')) { const m = { score: p.score, anchors: p.anchors }; p.score = p.alt.score; p.anchors = p.alt.anchors || []; p.alt = m; }
}
const cleanAnchors = (l: any) => (Array.isArray(l) ? l : []).filter(a => a && typeof a.t === 'number').map(a => ({ ...(a.page != null ? { t: a.t, page: a.page | 0, pt: [+a.pt[0], +a.pt[1]], pid: typeof a.pid === 'string' ? a.pid.slice(0, 20) : undefined } : { t: a.t, line: a.line | 0, ch: a.ch | 0 }), parts: typeof a.parts === 'string' && /^[SATB]{1,4}$/.test(a.parts) ? a.parts : undefined }));
async function importFile(f: File, demo: boolean, quiet?: undefined, opt: any = {}) {
  try {
    const name = (f.name || '').toLowerCase();
    let j, files: any = {};
    if (name.endsWith('.json')) j = JSON.parse(await f.text());
    else {
      const z: any = fflate.unzipSync(new Uint8Array(await f.arrayBuffer()));
      if (!z['map.json']) throw new Error(tx('this zip is not a PracticePro piece'));
      j = JSON.parse(fflate.strFromU8(z['map.json']));
      for (const [id, path] of Object.entries<any>(j.files || {})) if (z[path]) files[id] = z[path];
    }
    if (!j || !/^practicepro-(map|bundle)$/.test(j.format)) throw new Error(tx('this file is not a PracticePro piece'));
    const refs = new Map(); (j.tracks || []).forEach((t: any) => { refs.set(t.id, t); (Array.isArray(t.more) ? t.more : []).forEach((m: any) => m?.id && refs.set(m.id, m)); });
    for (const sc of [j.score, j.alt?.score]) { if (sc?.kind === 'pdf') refs.set(sc.id, sc); if (sc?.kind === 'images') sc.items.forEach((i: FileRef) => refs.set(i.id, i)); }
    for (const [id, u8] of Object.entries<any>(files)) {
      const r = refs.get(id) || {}; const type = r.type || guessType(r.name);
      const had = await idb.get('media', id); if (!had || had.own) await idb.put('media', { id, name: r.name || id, type, size: u8.byteLength, added: Date.now(), blob: new Blob([u8], { type }) });
    }
    if (demo) j.id = 'example-jingle-bells';
    let existing = j.id ? await idb.get('pieces', j.id) : null;
    const p: any = {
      vp: 1, id: j.id || uid(), demo: demo || undefined, title: j.title || stripExt(f.name), part: j.part || '', note: typeof j.note === 'string' && j.note.trim() ? j.note.trim().slice(0, 4000) : undefined, created: existing?.created || Date.now(), updated: Date.now(),
      tracks: (j.tracks || []).map(({ id, name, type, durationMs, label, parts, oneVerse, times, timingOf, more, segments }: any) => ({ id, name, type, durationMs, label: typeof label === 'string' ? label.slice(0, 60) : undefined, parts: Array.isArray(parts) ? sortParts(parts) : undefined, oneVerse: oneVerse === true || undefined, times: times && typeof times === 'object' ? { lyrics: cleanAnchors(times.lyrics), sheet: cleanAnchors(times.sheet) } : undefined, timingOf: typeof timingOf === 'string' ? timingOf : undefined, segments: cleanSegments(segments), more: Array.isArray(more) && more.length ? more.filter(m => m && typeof m.id === 'string').map(({ id, name, type, durationMs }) => ({ id, name, type, durationMs: +durationMs || undefined })) : undefined })), mapTrack: j.mapTrack,
      verses: Array.isArray(j.verses) && j.verses.length ? [...new Set(j.verses.filter((v: any) => Number.isInteger(v) && v >= 0 && v < 50))].sort((a: any, b: any) => a - b) : undefined, verseRow: j.verseRow === true || undefined,
      verseCount: Number.isInteger(j.verseCount) && j.verseCount > 0 && j.verseCount < 50 ? j.verseCount : undefined,
      segments: cleanSegments(j.segments),
      linked: j.linked === false ? false : undefined, loose: Array.isArray(j.loose) ? j.loose.filter((a: Anchor) => typeof a.t === 'number').map((a: Anchor) => ({ t: a.t, ...(typeof a.pid === 'string' ? { pid: a.pid } : {}) })) : undefined,
      score: j.score ? JSON.parse(JSON.stringify(j.score)) : null,
      alt: j.alt?.score ? { score: JSON.parse(JSON.stringify(j.alt.score)), anchors: (j.alt.anchors || []).filter((a: Anchor) => typeof a.t === 'number') } : undefined,
      videos: (() => { const vs = (j.videos || (j.video ? [j.video] : [])).filter((v: Video) => v?.id && /^[\w-]{11}$/.test(v.id)).map((v: Video, i: number) => ({ kind: 'youtube', id: v.id, url: ytUrl(v.id), name: String(v.name || tx('Video {n}', { n: i + 1 })).slice(0, 60), track: typeof v.track === 'string' && (j.tracks || []).some((t: Track) => t.id === v.track) ? v.track : undefined })); return vs.length ? vs : undefined; })(),
      anchors: cleanAnchors(j.anchors),
    };
    if (p.score?.kind === 'lyrics' && !Array.isArray(p.score.breaks)) p.score.breaks = [];
    if (p.tracks.some((t: Track) => t.segments)) delete p.segments; else migrateSegs(p);
    migrateStaves(p);
    if (demo) { p.updated = Date.now() - 1000; await idb.put('pieces', p); return; }
    // Keep the version's own last-change time, so both sides of a "two versions" question show real times.
    const at = Date.parse(j.updated) || Date.now(); p.updated = at;
    if (existing && !existing.demo) {
      const same = !!j.rev && existing.sync?.rev === j.rev, ed = PPF.edited(existing), fresh = PPF.newer(existing, j);
      const mine = mapJSON(existing), other = mapJSON(p);
      if (quiet && !fresh && !opt.choose) return existing.id;   // the playlist's version is not newer than the one this copy started from
      if (!quiet && same && ed === false) { toast(tx('This version is already on this device.')); await openPiece(existing.id); return existing.id; }
      // From a playlist, an unchanged copy just takes the new version. A file always asks (it may be older).
      // A copy from before version names may have been changed here: it asks too when its content differs.
      if (!quiet || opt.choose || ed === true || (ed === null && (existing.pub || PPF.fp(mine) !== PPF.fp(other)))) {
        const r = await PPF.twoVersions({ title: existing.title,
          changes: PPF.diff(mine, other, trackLabel),
          intro: quiet ? (!fresh ? tx('The copy on this device was changed. The playlist still has the version it started from.') : ed ? tx('The playlist has a newer version of this song, and the copy on this device was changed too.') : tx('The playlist has another version of this song.')) : tx('This song is already on this device. Which version do you want?'),
          mine: { title: tx('Mine, on this device'), label: tx('Keep mine'), at: existing.updated, note: ed ? tx('changed here') : null },
          other: { title: quiet ? tx('The playlist’s') : tx('The file’s'), label: quiet ? tx('Use the playlist’s') : tx('Use the file’s'), at, note: quiet ? null : f.name },
          both: tx('Keep both'), primary: quiet && fresh ? 'other' : 'mine',
          copyName: quiet ? PPF.copyName(existing.title, existing.updated) : PPF.copyName(p.title, at),
          bothNote: quiet ? tx('Mine stays as a separate copy with this name, and the playlist’s version takes its place:') : tx('The file opens as a separate copy with this name:'),
          up: quiet && opt.offerUpload ? { title: tx('Mine, for everyone'), label: tx('Upload mine, replace online'), at: existing.updated } : null });
        if (!r) { if (quiet) throw Object.assign(new Error(tx('kept the copy on this device for now')), { kept: true }); return; }
        if (r.pick === 'upload') throw Object.assign(new Error(tx('kept the copy on this device for now')), { uploadMine: true });
        if (r.pick === 'mine') {
          // Kept here only. Its version name stays the one it started from, so a later upload of it
          // still sees the other version online and asks before replacing it.
          if (quiet) return existing.id;
          await openPiece(existing.id); return existing.id;
        }
        if (r.pick === 'both') {
          if (quiet) await duplicatePiece(existing.id, r.name);
          else { p.id = uid(); p.title = r.name; p.created = Date.now(); existing = null; }
        }
      }
    }
    if (existing?.pub) p.pub = { ...existing.pub, up: at };
    if (p.id === j.id) p.sync = { rev: j.rev || null, fp: PPF.fp(PPF.mapJSON(p)), at, vs: PPF.versePick(p) };
    if (existing && !existing.demo) keepPersonal(p, existing);
    await idb.put('pieces', p); askPersist();
    if (existing) await gcMedia(pieceMediaIds(existing));
    if (quiet) return p.id;
    toast(existing ? tx('Updated “{title}” with the new copy.', { title: p.title }) : tx('Added “{title}”.', { title: p.title }));
    await openPiece(p.id);
  } catch (e: any) { if (demo || quiet) throw e; toast(tx('Could not open that file: {error}', { error: e.message || e }), 5000); }
}

/* ---------- Example piece (synthesised, so it works offline) ---------- */
// Jingle Bells (J. Pierpont, public domain): a bundle kept inside this file, so it works offline.
async function makeExample() {
  const r = await fetch('example.zip'); if (!r.ok) throw new Error('example not found');
  const u8 = new Uint8Array(await r.arrayBuffer());
  await importFile(new File([u8], 'Jingle Bells.zip', { type: 'application/zip' }), true);
}
// Swaps the old Amazing Grace example for this one, once.
async function updateExample(keys: string | string[]) {
  if (ls.get('exampleV', 0) >= 2) return;
  const old = keys.includes('example-amazing-grace') ? await idb.get('pieces', 'example-amazing-grace') : null;
  if (!keys.length || old) {
    if (old) { await idb.del('pieces', old.id); await gcMedia((old.tracks || []).map((t: Track) => t.id)); }
    await makeExample();
  }
  ls.set('exampleV', 2); ls.set('exampleMade', true);
}

