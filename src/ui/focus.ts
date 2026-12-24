/** {@attach focusSoon}: the cursor goes into this field once the sheet is open. */
export const focusSoon = (el: HTMLElement) => { const t = setTimeout(() => el.focus(), 50); return () => clearTimeout(t); };
