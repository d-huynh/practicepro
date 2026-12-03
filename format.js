// The piece format (map.json) shared by the app and the Publishing page.
(() => {
'use strict';
const getVideos = p => p ? (p.videos || (p.video ? [p.video] : [])) : [];
function mapJSON(p, offsetMs) {
  const scoreRef = sc => !sc ? null : sc.kind === 'lyrics' ? { kind: 'lyrics', text: sc.text, breaks: sc.breaks || [], links: sc.links || undefined } : sc.kind === 'pdf' ? { kind: 'pdf', id: sc.id, name: sc.name, type: sc.type, points: sc.points || [] } : { kind: 'images', items: sc.items.map(({ id, name, type, pages }) => ({ id, name, type, pages })), points: sc.points || [] };
  const anchorsOut = list => (list || []).map(a => ({ ...(a.page != null ? { t: a.t, page: a.page, pt: a.pt, pid: a.pid } : { t: a.t, line: a.line, ch: a.ch }), parts: a.parts || undefined }));
  return {
    format: 'practicepro-map', version: 1, id: p.id, title: p.title, part: p.part || '', updated: new Date(p.updated || Date.now()).toISOString(),
    tracks: p.tracks.map(({ id, name, type, durationMs, label, oneVerse, times, timingOf, more }) => ({ id, name, type, durationMs, label, oneVerse, timingOf, more: more?.length ? more.map(({ id, name, type, durationMs }) => ({ id, name, type, durationMs })) : undefined, times: times ? { lyrics: times.lyrics?.length ? anchorsOut(times.lyrics) : undefined, sheet: times.sheet?.length ? anchorsOut(times.sheet) : undefined } : undefined })),
    linked: p.linked === false ? false : undefined, loose: p.loose?.length ? p.loose.map(a => ({ t: a.t })) : undefined,
    mapTrack: p.mapTrack || p.tracks[0]?.id || null,
    // Play order: ranges of each part's audio file, played back to back (the same file can repeat). Timings are on that joined timeline.
    segments: p.segments?.length ? p.segments.map(({ from, to }) => (to != null ? { from, to } : { from })) : undefined,
    score: scoreRef(p.score),
    alt: p.alt?.score ? { score: scoreRef(p.alt.score), anchors: anchorsOut(p.alt.anchors) } : undefined,
    videos: getVideos(p).length ? getVideos(p).map(({ id, url, name }) => ({ kind: 'youtube', id, url, name })) : undefined,
    verses: p.verses?.length ? p.verses : undefined, verseRow: p.verseRow || undefined,
    tapOffsetMs: offsetMs,
    anchors: anchorsOut(p.anchors),
  };
}
window.PPF = { mapJSON };
})();
