// Only in the preview version (next/): a label, and a button that copies the songs of the current app.
// The current app's data is only ever read here.
(() => {
'use strict';
const { h, idb, ls, toast, openSheet, closeSheet, fmtSize, renderLibrary } = window.PP;
const LIVE_DB = 'practice' + 'pro', LIVE_KEYS = 'p' + 'p.';   // written in two halves, so the build leaves these two names alone
// Opening a database that doesn't exist would create an empty one and break the current app, so that is called off.
const openLive = (name = LIVE_DB) => new Promise(res => {
  const r = indexedDB.open(name); let made = false;
  r.onupgradeneeded = () => { made = true; r.transaction.abort(); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => { if (!made) console.warn(r.error); res(null); };
});
const read = (db, store, fn) => new Promise((res, rej) => { const r = fn(db.transaction(store, 'readonly').objectStore(store)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
// Every file a song uses: audio, appended audio, PDF or photos.
function filesOf(p) {
  const out = [];
  for (const t of p.tracks || []) out.push(t.id, ...(t.more || []).map(m => m.id));
  for (const sc of [p.score, p.alt?.score]) { if (sc?.kind === 'pdf') out.push(sc.id); if (sc?.kind === 'images') out.push(...(sc.items || []).map(i => i.id)); }
  return out.filter(Boolean);
}
// Settings, saved playlists and their passwords come along. Not the storage keys: this version must not upload.
function copySettings() {
  window.PPS.reset(window.PPS.changed());   // a setting that isn't stored there is at its default
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(LIVE_KEYS) || /^(r2.*|admin|exampleV|exampleMade)$/.test(k.slice(3))) continue;
    localStorage.setItem('pp.' + k.slice(3), localStorage.getItem(k));
  }
}
async function copyKeys() {
  const db = await openLive(LIVE_DB + '-keys'); if (!db) return;
  for (const k of await read(db, 'keys', s => s.getAll())) if (!k.visit) await window.PPF.keys.set(k.code, k, true);
  db.close();
}
async function copySheet() {
  const db = await openLive();
  if (!db) { toast('There are no songs in the current app on this device.', 5000); return; }
  try {
    const have = new Set(await idb.keys('pieces')), songs = (await read(db, 'pieces', s => s.getAll())).filter(p => !p.demo && !have.has(p.id));
    if (!songs.length) { db.close(); toast('All songs of the current app are already here.', 5000); return; }
    let size = 0; for (const id of new Set(songs.flatMap(filesOf))) size += (await read(db, 'media', s => s.get(id)))?.size || 0;
    const go = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      go.disabled = true;
      try {
        for (const [i, p] of songs.entries()) {
          go.textContent = `Copying ${i + 1} of ${songs.length}…`;
          for (const id of filesOf(p)) if (!(await idb.get('media', id))) { const m = await read(db, 'media', s => s.get(id)); if (m) await idb.put('media', { ...m, added: Date.now() }); }
          await idb.put('pieces', p);
        }
        copySettings(); await copyKeys(); db.close(); location.reload();
      } catch (e) { go.disabled = false; go.textContent = 'Try again'; renderLibrary(); toast('Copying stopped: ' + (e?.message || e), 6000); }
    } }, `Copy ${songs.length} ${songs.length === 1 ? 'song' : 'songs'} (${fmtSize(size)})`);
    openSheet('Copy my songs', h('p', { style: 'margin:0' }, 'Copies the songs, playlists and settings of the current app into this preview version. The current app stays as it is, and changes made here don’t go back.'), go, h('button', { class: 'btn', type: 'button', onclick: closeSheet }, 'Cancel'));
  } catch (e) { db.close(); toast('Copying stopped: ' + (e?.message || e), 6000); }
}
document.querySelector('.lib-inner').prepend(h('div', { class: 'note', id: 'previewNote', style: 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between' },
  h('span', null, h('b', null, 'Preview version. '), 'It has its own copy of your songs and can’t upload.'), h('button', { class: 'btn', type: 'button', onclick: copySheet }, 'Copy my songs')));
})();
