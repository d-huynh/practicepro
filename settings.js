// The settings of the app and their defaults, all in one place. Loaded in <head> before anything that reads a setting.
// Only a value that differs from its default is stored (localStorage, 'pp.' + name). So a new default here reaches everyone
// who never changed that setting, and nobody else.
//
// To set something back for everyone, also for people who changed it: add a step at the end of UPDATES, for example
//   { to: 3, reset: ['staffFollow'] }
// Every device runs each step once, the first time it opens a version of the app that has it. The step can't be taken back.
//
// Not in here, so never reset: the singer's language and voices, songs, playlists, passwords, storage keys, View only, and what the
// app remembers for itself (questions already asked, unfolded playlists …). A name that isn't a setting can't be reset.
(function () {
  'use strict';
  var PRE = 'pp.', VERSION = 'settingsV';
  // The groups of Settings › Reset to defaults…
  var GROUPS = {
    look: { scheme: 'rubric', themeMode: 'auto', shape: 'classic', hlStyle: 'deep', paper: 'white', paperDark: 'same', lyricRem: 1.5,
      hlStaff: 100, hlWords: 100, hlBar: 100, hlBarLine: 3, hlBarFill: 0, hlPos: 100, hlStaffEdge: 0, hlWordsEdge: 24, lyrSystem: true },
    layout: { layoutDefault: '', splitDir: '', splitSwap: false, splitPos: 0.5 },
    scroll: { follow: 'needed', pageStop: true, scrollMsX: 700, scrollMsY: 700, followAgain: 700, newSystem: 'smart', fadeFrom: 20, fadeOutAt: 0, fadeInAt: 0, fadeOutMs: 200, fadeInMs: 300, fadeOutDir: 'none', fadeInDir: 'down', fadeMove: 5, fadeOutEase: 'none', fadeInEase: 'none', scrollAlong: false, scrollDrift: false, scrollDriftFrom: 30, scrollDriftPast: 40, barLit: true, barScroll: true, staffFollow: true,
      // How the pages of a score stand: 'scroll', 'page', 'pages' or 'line' (continuous view, with its own way to the next system).
      pdfView: 'scroll', 'line.newSystem': 'scroll', 'line.fadeFrom': 30, 'line.fadeOutAt': 0, 'line.fadeInAt': 150, 'line.fadeOutMs': 150, 'line.fadeInMs': 250, 'line.fadeOutDir': 'left', 'line.fadeInDir': 'right', 'line.fadeMove': 15, 'line.fadeOutEase': 'in', 'line.fadeInEase': 'out' },
    practice: { barSkin: 'large', tapMove: false, expandRepeats: true, showNotes: true, lastSec: 5,
      'nav.tabs': true, 'nav.map': false, 'nav.marks': true, 'nav.skip': false, 'nav.hold': true, 'nav.align': true, 'nav.lines': false, learnMap: false, 'learnPos.p': null, 'learnPos.l': null },
    edit: { offset: 150, ptShift: true, ptLit: true, ptPreview: true, ptPrevAll: false,
      // Recording bars: the score follows the music; ms the music starts earlier after a stop and at an estimated time (Dan 2026-12-28: no control for it yet).
      recFollow: true, tagScroll: true, recLead: 2000, lySnap: true },
    other: { advancedUI: false, debugInfo: false, showUpdated: false, libSort: 'used', plCheck: 'auto' }
  };
  // What the PDF editor shows on the pages, for each of its tabs (Dan 2027-01-02). Recording bars shows what the Bar tab does.
  var TABS = ['page', 'point', 'bar', 'systems', 'lyrics'];
  var SHOW = { clef: true, lyr: true, bars: true, allbars: false, staff: true, lybox: true, fill: false, odd: true, pts: true, times: false, handles: false };
  TABS.forEach(function (t) { for (var k in SHOW) GROUPS.edit['show.' + t + '.' + k] = SHOW[k]; });
  var UPDATES = [
    // Text size used to be a step from 0 to 5.
    { to: 1, run: function () {
      var size = [1.15, 1.3, 1.5, 1.75, 2.05, 2.4][read('lyricSize')];
      if (size && read('lyricRem') === undefined) set('lyricRem', size);
      drop('lyricSize');
    } },
    // One scroll speed became two, horizontal and vertical, in milliseconds.
    { to: 2, run: function () {
      var ms = { slow: 700, fast: 200 }[read('scrollSpeed')];
      if (ms) { set('scrollMsX', ms); set('scrollMsY', ms); }
      drop('scrollSpeed');
    } },
    // "Fade sideways" became directions of the fade; the plain fade had none.
    { to: 3, run: function () {
      var how = read('newSystem');
      if (how === 'slide') set('newSystem', 'fade');
      if (how === 'fade') { set('fadeOutDir', 'none'); set('fadeInDir', 'none'); }
    } },
    // "Continuous horizontal scrolling" was one of the ways to the next system; now it is a view of its own.
    { to: 4, run: function () { if (read('newSystem') === 'line') { set('lineView', true); drop('newSystem'); } } },
    // Continuous view became one of the choices of "PDF display".
    { to: 5, run: function () { if (read('lineView')) set('pdfView', 'line'); drop('lineView'); } },
    // What the PDF editor shows was one choice for all tabs; each tab starts with it, where it had an effect there.
    { to: 6, run: function () {
      var all = TABS, st = ['page', 'bar', 'systems', 'lyrics'], ed = ['bar', 'systems', 'lyrics'];
      var was = { 'stShow.clef': ['clef', st], 'stShow.lyr': ['lyr', ['page', 'bar', 'systems']], 'stShow.bars': ['bars', ['page', 'systems']], 'stShow.staff': ['staff', ed], 'stShow.lybox': ['lybox', ed],
        'stShow.odd': ['odd', ['systems', 'lyrics']], 'stShow.pts': ['pts', ['bar']], lyrFill: ['fill', ed], barTimes: ['times', all], stHandles: ['handles', ['systems']] };
      for (var k in was) { var v = read(k); if (v !== undefined) was[k][1].forEach(function (t) { set('show.' + t + '.' + was[k][0], v); }); drop(k); }
    } }
  ];

  var DEF = {};
  for (var g in GROUPS) Object.assign(DEF, GROUPS[g]);
  var has = function (k) { return Object.prototype.hasOwnProperty.call(DEF, k); };
  // undefined: nothing stored, or nothing readable.
  function read(k) { try { var v = localStorage.getItem(PRE + k); return v == null ? undefined : JSON.parse(v); } catch (e) { return undefined; } }
  function drop(k) { try { localStorage.removeItem(PRE + k); } catch (e) {} }
  // d is for the names that aren't settings (playlists, voices …); a setting has its default above.
  function get(k, d) { var v = read(k); return v !== undefined ? v : has(k) ? DEF[k] : d; }
  function set(k, v) {
    if (has(k) && v === DEF[k]) return drop(k);
    try { localStorage.setItem(PRE + k, JSON.stringify(v)); } catch (e) {}
  }
  // The settings of a group (or of all groups) that differ from their defaults.
  function changed(group) { return Object.keys(group ? GROUPS[group] : DEF).filter(function (k) { var v = read(k); return v !== undefined && v !== DEF[k]; }); }
  // Puts settings back to their defaults and returns what they were, for restore().
  function reset(keys) {
    var was = {};
    keys.filter(has).forEach(function (k) { var v = read(k); if (v !== undefined) was[k] = v; drop(k); });
    return was;
  }
  function restore(was) { for (var k in was) set(k, was[k]); }
  function update(steps) {
    var at = +read(VERSION) || 0, last = steps[steps.length - 1].to;
    if (at >= last) return;
    steps.forEach(function (s) { if (s.to <= at) return; if (s.run) s.run(); if (s.reset) reset(s.reset); });
    // Values stored by older versions although they are the default.
    Object.keys(DEF).forEach(function (k) { if (read(k) === DEF[k]) drop(k); });
    set(VERSION, last);
  }
  update(UPDATES);
  window.PPS = { ls: { get: get, set: set }, isSetting: has, groups: Object.keys(GROUPS), changed: changed, reset: reset, restore: restore, update: update };
})();
