// Colour scheme + light/dark choice. Loaded in <head> before the page draws, so there is no flash of the wrong colours.
// Saved as pp.scheme (one of SCHEMES) and pp.themeMode ('auto' follows the phone, or 'light' / 'dark').
(function () {
  var SCHEMES = {"vespers": {"name": "Vespers", "light": "#f6f1e7", "dark": "#17120f", "sw": ["#8e2a35", "#f2c45e", "#f6f1e7"], "swd": ["#ec98a0", "#dcaa45", "#17120f"]}, "evergreen": {"name": "Evergreen", "light": "#eef2ee", "dark": "#0d1714", "sw": ["#1f6b55", "#ffd166", "#eef2ee"], "swd": ["#6fd3b0", "#e9bb4c", "#0d1714"]}, "rubric": {"name": "Rubric", "light": "#faf9f6", "dark": "#121212", "sw": ["#c0391d", "#fddcc0", "#faf9f6"], "swd": ["#ff8462", "#ffb18f", "#121212"]}, "nocturne": {"name": "Nocturne", "light": "#f4f1f8", "dark": "#120e1c", "sw": ["#5b3a9e", "#ffc94a", "#f4f1f8"], "swd": ["#b9a0ff", "#f2b84b", "#120e1c"]}};
  var MARKS = ['hlStaff', 'hlWords', 'hlBar', 'hlBarLine', 'hlBarFill', 'hlPos', 'hlStaffEdge', 'hlWordsEdge'];
  var get = PPS.ls.get;   // settings.js, with the defaults
  function dark(mode) { return mode === 'dark' || (mode !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function apply() {
    var s = get('scheme'); if (!SCHEMES[s]) s = 'rubric';
    var mode = get('themeMode'), r = document.documentElement;
    r.setAttribute('data-scheme', s);
    var sh = get('shape'); if (sh === 'classic') r.removeAttribute('data-shape'); else r.setAttribute('data-shape', sh);
    var hs = get('hlStyle'); if (hs === 'tint') r.setAttribute('data-hlstyle', 'tint'); else r.removeAttribute('data-hlstyle');
    // The dark theme can have a paper of its own.
    var pp = dark(mode) && get('paperDark') !== 'same' ? get('paperDark') : get('paper'); if (pp === 'sepia' || pp === 'dark') r.setAttribute('data-paper', pp); else r.removeAttribute('data-paper');
    // How strong the marks on the score are (1 = the scheme's own look), how far their colour fades at the edges, and the bar being
    // played: how thick its border is (px) and how much colour it is filled with.
    MARKS.forEach(function (k) { var v = +get(k); r.style.setProperty('--' + k, /Line$/.test(k) ? v + 'px' : /(Edge|Fill)$/.test(k) ? v + '%' : String(v / 100)); });
    r.toggleAttribute('data-staffedge', get('hlStaffEdge') > 0);
    if (mode === 'light' || mode === 'dark') r.setAttribute('data-theme', mode); else r.removeAttribute('data-theme');
    var c = SCHEMES[s][dark(mode) ? 'dark' : 'light'];
    var ms = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < ms.length; i++) { ms[i].setAttribute('content', c); ms[i].removeAttribute('media'); }
  }
  window.PPTheme = { schemes: SCHEMES, marks: MARKS, apply: apply, isDark: function () { return dark(get('themeMode')); },
    set: function (k, v) { PPS.ls.set(k, v); apply(); }, get: get };
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply); } catch (e) {}
})();
