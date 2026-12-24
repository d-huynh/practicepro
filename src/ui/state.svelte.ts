// The app's own data (the open song, the settings) are plain objects that Svelte doesn't watch. So:
// - a component reads them inside now(), in its markup or in $derived;
// - whoever changes them calls refresh() afterwards, and everything read with now() is read again.
// Values made fresh by now() (texts, numbers, new lists) update what shows them. A piece or a track itself stays the same
// object, so a component that gets one as a prop reads its fields with now() too.
import { flushSync } from 'svelte';
let turn = $state(0);
export function now<T>(read: () => T): T { void turn; return read(); }
export function refresh() { turn++; flushSync(); }

// The same for the preview player (28-info-sheet.ts), which moves with every frame while it plays.
let beat = $state(0);
export function live<T>(read: () => T): T { void beat; return read(); }
export function heard() { beat++; }
