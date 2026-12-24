/* ---------- What's new: a message on top of the library that unfolds (Dan 2026-12-23): src/ui/News.svelte ---------- */
let newsOn = false;
// Called whenever the library shows up or a sheet closes.
function renderNews() {
  if (piece || newsOn) return;
  const box = $('#libNews') as HTMLDetailsElement; newsOn = true;
  UI.mount(UI.News, { target: box }); UI.flushSync(); box.hidden = false;
}
