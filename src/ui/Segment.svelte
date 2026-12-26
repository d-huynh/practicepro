<!-- A row of buttons of which one is on. pics: the drawings of the choices, above their names: a group of PICS
     in icons.ts, or a drawing for each value. -->
<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  import { PICS } from './icons';
  interface Props { label: string; items: [value: T, text: string][]; value: T; onpick: (v: T) => void; class?: string; item?: Snippet<[T, string]>; named?: boolean; pics?: string | Record<string, string> }
  let { label, items, value, onpick, class: cls = '', item, named, pics }: Props = $props();
  const drawings = $derived(typeof pics === 'string' ? PICS[pics] : pics || {});
</script>
<div class={['segctl', cls, { pics }]} role="radiogroup" aria-label={label}>
  {#each items as [v, text] (v)}
    <button type="button" role="radio" aria-checked={v === value} aria-selected={v === value} aria-label={named ? text : undefined} title={named ? text : undefined} onclick={() => onpick(v)}>{#if item}{@render item(v, text)}{:else}{#if pics}<svg width="36" height="26" viewBox="0 0 36 26" aria-hidden="true">{@html drawings[String(v)]}</svg>{/if}{text}{/if}</button>
  {/each}
</div>
