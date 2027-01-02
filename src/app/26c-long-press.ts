/* ---------- The browser's menu on a long press ---------- */
// Dan 2027-01-02: a slow, short drag (a point, an edge, a grip, a slider, the divider) counts as a long press, so the browser opened
// its own menu and ended the drag. With a finger or a pen that menu now comes only where it is of use: text that is typed, links,
// and words that the press selected. The app's own menus still get the event, and a mouse keeps its right click.
// iPhones have no such event; -webkit-touch-callout in app.css does it there.
const TYPED = 'textarea, [contenteditable="true"], input:not([type=range], [type=checkbox], [type=radio], [type=button], [type=color])';
document.addEventListener('contextmenu', e => {
  const how = (e as PointerEvent).pointerType, el = e.target as Element; if (how ? how === 'mouse' : !matchMedia('(pointer: coarse)').matches) return;
  const sel = getSelection(), held = el.closest('[contenteditable="false"]'), typed = el.closest(TYPED);
  if (typed && !(held && typed.contains(held)) || el.closest('a[href]') || sel && !sel.isCollapsed && sel.containsNode(el, true)) return;
  e.preventDefault();
}, true);
