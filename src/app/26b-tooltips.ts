/* ---------- Tooltips ---------- */
// Dan 2026-12-28: every button of the toolbars and menus says what it does while a mouse or a pen (S Pen) is held over it.
// The text is the button's title, else its aria-label if the button doesn't show that anyway. Touch has no hover.
// While our own shows, the title is taken off the button, or the browser would add its own.
let tipFor: { el: HTMLElement; title: string | null } | null = null, tipTimer = 0, tipLast = 0;
const tipBox = h('div', { id: 'tip', popover: 'manual', 'aria-hidden': 'true' }); document.body.append(tipBox);
function tipText(el: HTMLElement) {
  const flat = (s: string | null) => (s || '').replace(/\s+/g, ' ').trim(), shown = flat(el.innerText).toLowerCase(), title = flat(el.title); if (title) return title.toLowerCase() === shown ? '' : title;
  const name = el.closest('.page') ? '' : flat(el.getAttribute('aria-label')); return shown.includes(name.toLowerCase()) ? '' : name;
}
function hideTip() {
  clearTimeout(tipTimer); if (!tipFor) return;
  if (tipBox.classList.contains('show')) { tipLast = Date.now(); tipBox.classList.remove('show'); tipBox.hidePopover?.(); }
  const { el, title } = tipFor; tipFor = null; if (title && !el.title) el.title = title;
}
function showTip(text: string) {
  const el = tipFor?.el; if (!el?.isConnected || !el.getClientRects().length) return hideTip();
  tipBox.textContent = text; tipBox.classList.add('show'); tipBox.showPopover?.();
  const r = el.getBoundingClientRect(), w = tipBox.offsetWidth, t = tipBox.offsetHeight, below = r.bottom + 8 + t <= innerHeight - 6;
  tipBox.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px'; tipBox.style.top = Math.max(6, below ? r.bottom + 8 : r.top - 8 - t) + 'px';
}
document.addEventListener('pointerover', (e: PointerEvent) => {
  const el = (e.target as Element).closest?.<HTMLElement>('button, a, select, input, summary, label, [title]');
  if (el && el === tipFor?.el) return; hideTip();
  if (!el || e.pointerType === 'touch' || e.buttons) return; const text = tipText(el); if (!text) return;
  tipFor = { el, title: el.title || null }; el.removeAttribute('title');
  tipTimer = window.setTimeout(() => showTip(text), Date.now() - tipLast < 400 ? 60 : 500);
});
document.documentElement.addEventListener('pointerleave', hideTip);
for (const k of ['pointerdown', 'keydown']) document.addEventListener(k, hideTip, { capture: true, passive: true });
// The music scrolling along under a toolbar leaves the tooltip alone.
document.addEventListener('scroll', e => { if (tipFor && (e.target as Node).contains(tipFor.el)) hideTip(); }, { capture: true, passive: true });
