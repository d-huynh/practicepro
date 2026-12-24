<script lang="ts" module>
  // Newer online: download arrow. Changed here: upload arrow. Both: sync arrows. Changed here but the list wasn't checked
  // lately: ⚠ (a tap checks online first). Dan 2026-12-13.
  const ICONS = {
    update: 'M12 4v11M7 10l5 5 5-5M5 15v4h14v-4',
    upload: 'M12 15V4M7 9l5-5 5 5M5 15v4h14v-4',
    conflict: 'M4 12a8 8 0 0 1 13.7-5.7L20 8M20 3v5h-5M20 12a8 8 0 0 1-13.7 5.7L4 16M4 21v-5h5',
    unknown: 'M12 3.5 2.5 20h19zM12 10v4.5M12 17.5h.01',
    check: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  };
  export const syncLabel = (a: string, title: string) => a === 'update' ? tx('Update “{title}”', { title }) : a === 'upload' ? tx('Upload changes to “{title}”', { title })
    : a === 'conflict' ? tx('“{title}” changed here and in the playlist: choose a version', { title }) : tx('“{title}” changed here. Check online first', { title });
</script>
<script lang="ts">
  let { of }: { of: keyof typeof ICONS } = $props();
</script>
<span class="up-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d={ICONS[of]}/></svg></span>
