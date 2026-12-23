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
function resetCtl() {
  return h('div', { class: 'field' }, h('button', { class: 'btn', type: 'button', id: 'resetBtn', onclick: () => resetSheet() }, tx('Reset to defaults…')));
}
// was: what the last reset on this sheet changed, for Undo.
function resetSheet(was?: Record<string, any>) {
  const go = async (keys: string[]) => { const w = PPS.reset(keys); await applySettings(); resetSheet({ ...was, ...w }); toast(tx('Back to the defaults.')); };
  const rows = resetGroups().map(([g, title, sub]) => ({ g, title, sub, keys: PPS.changed(g) as string[] })).filter(r => r.keys.length);
  openSheet(tx('Reset to defaults'),
    rows.length ? null : h('p', { style: 'margin:0' }, tx('All settings are at their defaults.')),
    ...rows.map(r => h('div', { class: 'opt', 'data-group': r.g }, h('div', null, h('b', null, r.title), h('span', { class: 'muted' }, r.sub), h('span', { class: 'muted' }, ' · ' + txn('{n} changed', r.keys.length))),
      h('button', { class: 'btn', type: 'button', 'aria-label': tx('Reset: {name}', { name: r.title }), onclick: () => go(r.keys) }, tx('Reset')))),
    h('p', { class: 'muted small', style: 'margin:0' }, tx('Your language, your voices, songs, playlists and online storage stay as they are.')),
    h('div', { class: 'actions' },
      was ? h('button', { class: 'btn', type: 'button', id: 'resetUndo', onclick: async () => { PPS.restore(was); await applySettings(); resetSheet(); } }, tx('Undo')) : null,
      rows.length ? h('button', { class: 'btn primary', type: 'button', id: 'resetAll', onclick: () => go(PPS.changed()) }, tx('Reset all settings')) : null));
}
// Makes the page follow the stored settings after many of them changed at once.
async function applySettings() {
  window.PPTheme.apply(); offsetMs = ls.get('offset'); lyricRem = ls.get('lyricRem'); clearTimeout(sizeSaveT);
  applySize(); applyBarSkin(); applySplitDir(); window.PPX?.settingsChanged?.();
  if (!piece) return window.PP.renderLibrary();
  commitLyricEdits(); altMd = null; vCache = null;
  await renderScore(); await compReady; syncPtPrev(); navRender(); curIdx = -2; tick(); highlight(true);
}
