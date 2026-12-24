<!-- A row of buttons of which one is on. -->
<script lang="ts" generics="T">
  import type { Snippet } from 'svelte';
  interface Props { label: string; items: [value: T, text: string][]; value: T; onpick: (v: T) => void; class?: string; item?: Snippet<[T, string]>; named?: boolean }
  let { label, items, value, onpick, class: cls = '', item, named }: Props = $props();
</script>
<div class={['segctl', cls]} role="radiogroup" aria-label={label}>
  {#each items as [v, text] (v)}
    <button type="button" role="radio" aria-checked={v === value} aria-selected={v === value} aria-label={named ? text : undefined} title={named ? text : undefined} onclick={() => onpick(v)}>{#if item}{@render item(v, text)}{:else}{text}{/if}</button>
  {/each}
</div>
