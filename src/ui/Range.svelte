<!-- A slider with its value beside it. A finger that lands on it to scroll the page must not change it (Dan 2026-12-30), and
     browsers set the value as soon as the finger is down. So the input doesn't get the pointer; the row does (touch-action:
     pan-y, app.css): a finger only changes the value by moving sideways, from where the slider stood, a mouse as usual. Keys and
     screen readers use the input itself. -->
<script lang="ts">
  let { id, min, max, step, value, text, width = '4.5em', oninput }: { id: string; min: number; max: number; step: number; value: number; text: string; width?: string; oninput: (v: number) => void } = $props();
  const THUMB = 16, SLOP = 8;
  let input: HTMLInputElement;
  // The touch or mouse button that is down. from: the value it started with; x0: where the drag began; on: it moves the slider.
  let drag: { id: number; x: number; y: number; x0: number; from: number; on: boolean } | null = null;
  function put(v: number) { const was = input.value; input.value = String(v); if (input.value !== was) oninput(+input.value); }
  const room = () => Math.max(1, input.getBoundingClientRect().width - THUMB);
  function down(e: PointerEvent) {
    if (drag || e.button) return;
    const mouse = e.pointerType === 'mouse';
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, from: +input.value, on: mouse };
    if (!mouse) return;
    e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); input.focus({ preventScroll: true });
    put(min + (e.clientX - input.getBoundingClientRect().left - THUMB / 2) / room() * (max - min)); drag.from = +input.value;
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== drag?.id) return;
    if (!drag.on) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (dy > SLOP && dy >= dx) { drag = null; return; }
      if (dx <= SLOP || dx <= dy) return;
      drag.on = true; drag.x0 = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    put(drag.from + (e.clientX - drag.x0) / room() * (max - min));
  }
  // Cancelled: the browser took the touch to scroll.
  function end(e: PointerEvent) { if (e.pointerId !== drag?.id) return; if (e.type === 'pointercancel' && drag.on) put(drag.from); drag = null; }
</script>
<div class="range-row"><!-- svelte-ignore a11y_no_static_element_interactions --><div class="range-hit" onpointerdown={down} onpointermove={move} onpointerup={end} onpointercancel={end}><input bind:this={input} type="range" {id} {min} {max} {step} {value} aria-valuetext={text} oninput={e => oninput(+e.currentTarget.value)}></div><span class="small" style:min-width={width} style:text-align="right">{text}</span></div>
