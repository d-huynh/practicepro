<script lang="ts" module>
  import { mount, unmount } from 'svelte';
  import type { MenuItem } from './rows.svelte';
  import Self from './Menu.svelte';
  let shown: { btn: HTMLElement; c: Record<string, any> } | null = null;
  /** Opens a ⋮ menu under its button; while one is open, a tap on a ⋮ button closes it. */
  export function toggleMenu(btn: HTMLElement, items: MenuItem[]) { if (shown) return closeMenu(); shown = { btn, c: mount(Self, { target: document.body, props: { btn, items } }) }; }
  export function closeMenu() { if (shown) unmount(shown.c); shown = null; }
</script>
<script lang="ts">
  let { btn, items }: { btn: HTMLElement; items: MenuItem[] } = $props();
  function place(m: HTMLElement) {
    const r = btn.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    m.style.top = (r.bottom + hgt + 8 > innerHeight ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    m.querySelector('button')!.focus({ preventScroll: true });
    // From the next moment on: this tap, and a scroll that is still going on, don't close it.
    const off = new AbortController(), on = { signal: off.signal, capture: true };
    const t = setTimeout(() => {
      document.addEventListener('pointerdown', e => { if (!e.target.closest('.pl-menu, .pl-more')) closeMenu(); }, on);
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); }, on);
      window.addEventListener('scroll', closeMenu, on);
    }, 0);
    return () => { clearTimeout(t); off.abort(); btn.setAttribute('aria-expanded', 'false'); };
  }
</script>
<div class="pl-menu" role="menu" {@attach place}>{#each items as it (it.text)}<button class={['pl-mi', { danger: it.danger }]} role="menuitem" onclick={() => { closeMenu(); it.go(); }}>{it.text}</button>{/each}</div>
