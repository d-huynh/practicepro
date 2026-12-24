import { refresh } from './state.svelte';
/** Opens or folds a track or a section of the Info sheet. */
export function toggleTr(k: string) { if (openTr.has(k)) openTr.delete(k); else openTr.add(k); refresh(); }
