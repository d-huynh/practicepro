/* ---------- What's new: a message on top of the library that unfolds (Dan 2026-12-23) ---------- */
// To announce something else: another title and body. It is folded at every start, a line of text; nothing is stored (Dan 2026-12-24).
// Its controls are the real settings, so Settings and the playback sheet show the same values.
const NEWS = { title: () => tx('New experimental scrolling settings'), keys: ['staffFollow', 'scrollAlong', 'scrollDrift', 'scrollDriftFrom', 'scrollDriftPast', 'scrollMsX'], body: () => [
  h('span', { class: 'muted small' }, tx('Try them out: they apply to all your songs. Scrolling along and drifting work while the music plays and the score is zoomed in.')),
  h('div', { class: 'field' }, scrollOpt('staffFollow', tx('Follow my staff'), tx('Scroll to my voice’s staff in the score'), 'news-'), ...sidewaysOpts('news-')),
  speedCtl(),
  h('span', { class: 'muted small' }, tx('You can also change them later in Settings.')),
] };
const newsValues = () => JSON.stringify(NEWS.keys.map(k => ls.get(k)));
let newsShown = '';
// Called whenever the library shows up or a sheet closes; redraws only if a setting was changed somewhere else.
function renderNews() {
  const box = $('#libNews') as HTMLDetailsElement, now = newsValues();
  if (piece || now === newsShown) return;
  const first = !newsShown; newsShown = now;
  box.replaceChildren(h('summary', null, NEWS.title()), h('div', { class: 'news-body' }, ...NEWS.body()));
  if (!first) return;
  box.hidden = false;
  for (const ev of ['click', 'input', 'change']) box.addEventListener(ev, () => { newsShown = newsValues(); });
}
