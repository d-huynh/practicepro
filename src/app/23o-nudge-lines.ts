/* Small steps for boxes of words (Dan 2027-01-02: "a nudge tool to move the boxes more precisely"; "it would be great that they are
   uniformly the same height"). Nudge on a picked line's tool bar turns it into: up, down, taller, lower, same height. They act on all
   the lines that change together (23h). The arrow keys move them too, with Shift they change the height. */
let lyTune: WordLine | null = null;   // the line whose tool bar shows them
const TINY = 0.001;   // about a third of a millimetre on A4
// The picked line and those that go along; fn changes them, in one undo step.
function tuneLines(fn: (l: WordLine, me: WordLine) => void) {
  const me = stSel?.j != null ? stSelEl() as WordLine | null : null; if (!me) return;
  const { n, si, k } = stSel, list = [me, ...lyMatesOfSel().map(o => o.l)];
  editStaff(n, si, (st: Staff[], sy: StaffSystem) => {
    const h0 = me.h; for (const l of list) fn(l, { ...me, h: h0 });
    for (const o of [sy, ...sy.staves]) o.ly?.sort((a, b) => a.y - b.y);
    stSel = { ...stSel, j: (k === '' ? sy : st[k]).ly!.indexOf(me) };
  });
}
const setRow = (l: WordLine, y: number, hh: number) => { l.h = r3(Math.min(0.3, Math.max(0.005, hh))); l.y = r3(Math.min(1 - l.h, Math.max(0, y))); };
const moveLines = (d: number) => tuneLines(l => setRow(l, l.y + d * TINY, l.h));
// Taller or lower on both sides, so the words stay in the middle.
const growLines = (d: number) => tuneLines(l => { if (l.h + 2 * d * TINY >= 0.005) setRow(l, l.y - d * TINY, l.h + 2 * d * TINY); });
// All as high as the picked one, each around its own middle.
const sameHeight = () => tuneLines((l, me) => { if (l.h !== me.h) setRow(l, l.y + (l.h - me.h) / 2, me.h); });
function tuneItems(n: number, si: number, k: LineOwner, j: number) {
  const ic = (sign: string, name: string, fn: () => void) => h('button', { type: 'button', class: 'btn icon', 'aria-label': name, title: name, onclick: (e: UiEvent) => { e.stopPropagation(); fn(); } }, sign);
  const txt = (label: string, title: string, fn: (b: HTMLButtonElement) => void) => h('button', { type: 'button', class: 'btn', title, onclick: (e: UiEvent) => { e.stopPropagation(); fn(e.currentTarget as HTMLButtonElement); } }, label);
  const many = lyStack(n, si, k, j).rows.length > 1;
  return [ic('‹', tx('Back to the other tools'), () => { lyTune = null; renderStaves(); }),
    ic('↑', tx('Move up a little'), () => moveLines(-1)), ic('↓', tx('Move down a little'), () => moveLines(1)),
    ic('+', tx('A little taller'), () => growLines(1)), ic('−', tx('A little lower in height'), () => growLines(-1)),
    many ? txt(stackLabel(n, si, k, j) + ' ▾', tx('Choose which lines change together'), b => stackMenu(b, n, si, k, j)) : null,
    many && lyMates(n, si, k, j).length ? txt(tx('Same height'), tx('Make the other lines as high as this one'), sameHeight) : null];
}
document.addEventListener('keydown', (e: KeyboardEvent) => {
  const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
  if (!d || e.ctrlKey || e.altKey || e.metaKey || !piece || !staffOn() || stSel?.j == null || recording() || $('#toolMenu') || !$('#sheet').hidden) return;
  if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable], [role="slider"]')) return;
  e.preventDefault(); e.stopPropagation(); if (e.shiftKey) growLines(-d); else moveLines(d);
}, true);
// A box dragged up or down goes right under the one above it, or right above the one below, when it comes close (with Snap on).
function snapRow(d: any, y: number, H: number) {
  const sy = piece.score?.systems?.[d.n]?.[d.si], me = lyLine(d.n, d.si, d.k, d.j)[1]; if (!lySnapOn() || !sy || !me) return y;
  const c = cropOf(piece.score, d.n), [a, b] = [d.span[0] + d.dx, d.span[1] + d.dx], x = (a + b) / 2, rise = lyRise(me, x);
  let best = y, far = 5 / H;
  for (const { l } of lyAll(sy) as StackLine[]) {
    const [p, q] = lySpan(l, c); if (l === me || q <= a || p >= b) continue;
    const top = l.y + lyRise(l, x) - rise;
    for (const t of [top + l.h + 0.002, top - me.h - 0.002]) if (Math.abs(t - y) < far) { far = Math.abs(t - y); best = t; }
  }
  return best;
}
