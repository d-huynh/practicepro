/* ---------- Settings › Reset to defaults (Dan 2026-12-23): each group of settings, or all of them ---------- */
// The groups and the defaults are in settings.js. Language, voices, songs, playlists and storage keys are no settings there.
function resetGroups(): [string, string, string][] {
  return [
    ['look', tx('Look'), tx('Colours, light or dark, score highlight, shapes, text size')],
    ['layout', tx('Score and text layout'), tx('How new pieces open, and where the two views are')],
    ['scroll', tx('Scrolling'), tx('Score scrolling, speed, follow my staff')],
    ['practice', tx('Practice'), tx('Playback control, section navigation, tapping, repeated sections, notes')],
    ['edit', tx('Editing'), tx('Tap delay correction, previews and labels on the score')],
    ['other', tx('Other settings'), tx('Advanced UI, “Last updated”, checks for playlist updates')],
  ];
}
const resetSheet = () => showSheet(tx('Reset to defaults'), UI.Reset);
// Makes the page follow the stored settings after many of them changed at once.
async function applySettings() {
  window.PPTheme.apply(); offsetMs = ls.get('offset'); lyricRem = ls.get('lyricRem'); clearTimeout(sizeSaveT);
  applySize(); applyBarSkin(); applySplitDir(); window.PPX?.settingsChanged?.(); UI.refresh();
  if (!piece) return window.PP.renderLibrary();
  commitLyricEdits(); altMd = null; vCache = null;
  await renderScore(); await compReady; syncPtPrev(); navRender(); curIdx = -2; tick(); highlight(true);
}
