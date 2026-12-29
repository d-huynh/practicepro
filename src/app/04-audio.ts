// Stands in for the <audio> element. Two elements take turns so a jump inside the file is (almost) gapless:
// the idle one waits, already seeked, at the start of the next segment. If it can't start, the playing one seeks.
function makeSegAudio(el0: any) {
  const els = [el0, document.createElement('audio')], et = new EventTarget();
  els[1].preload = 'auto';
  let cur = 0, list: any = null, segs = segLayout(null, NaN), si = 0, timer = 0, unlocked = false, want = false, main = '', mainSec = NaN, loop: any = null;
  const srcOf = (s: LaidRow) => s.src || main;
  const A = () => els[cur], B = () => els[1 - cur];
  const fileMs = () => { const d = A().duration; return isFinite(d) ? d * 1000 : NaN; };
  const joined = () => !!list && list.length > 0;
  // Jumps are handled here (not by the page's animation loop) so they also happen while the page is in the background.
  const active = () => joined() || !!loop;
  const fire = (ty: string) => et.dispatchEvent(new Event(ty));
  // Events caused by our own jumps are not passed on (a "seeking" would end a tap-along take).
  const mute = (el: HTMLAudioElement & { _mute?: Record<string, number> }, ...tys: string[]) => { el._mute = el._mute || {}; for (const ty of tys) el._mute[ty] = Date.now() + 2000; };
  const muted = (el: HTMLAudioElement & { _mute?: Record<string, number> }, ty: string) => { const m = el._mute?.[ty]; if (!m) return false; delete el._mute![ty]; return m > Date.now(); };
  const build = () => { segs = segLayout(list, fileMs()); si = Math.min(si, segs.length - 1); };
  const segAt = (ms: number) => { let i = 0; while (i < segs.length - 1 && ms >= segs[i + 1].at) i++; return i; };
  const timeMs = () => { const s = segs[si]; return s.at + Math.min(Math.max(A().currentTime * 1000 - s.from, 0), s.to - s.from); };
  // Where the playing segment ends (file ms) and where playback goes next: the loop start when the loop
  // ends in this segment (or already lies behind), else the next segment (i null = nothing follows).
  function target() {
    const s = segs[si], end = s.at + s.to - s.from;
    if (loop && loop.b <= end + 1) {
      const i = segAt(loop.a), t = segs[i];
      return { end: loop.b <= s.at ? -Infinity : s.from + loop.b - s.at, i, pos: t.from + Math.min(Math.max(loop.a - t.at, 0), t.to - t.from), loop: true };
    }
    return si < segs.length - 1 ? { end: s.to, i: si + 1, pos: segs[si + 1].from } : { end: s.to, i: null };
  }
  // Keep the idle element waiting where playback goes next.
  function prep() {
    const b = B(), tg = target(), nx = tg.i != null ? { ...segs[tg.i], from: tg.pos } : null;
    if (!active() || !nx || !A().src) return;
    const u = srcOf(nx);
    if (b.src !== u) { b.src = u; b.playbackRate = A().playbackRate; b.addEventListener('loadedmetadata', () => { if (B() === b) prep(); }, { once: true }); return; }
    if (b.readyState < 1) return;
    if (Math.abs(b.currentTime * 1000 - nx.from) > 30) { mute(b, 'seeking', 'seeked'); try { b.currentTime = nx.from / 1000; } catch {} }
  }
  function kick() {
    clearTimeout(timer);
    const a = A(); if (a.paused || !active()) return;
    const left = (target().end - a.currentTime * 1000) / (a.playbackRate || 1);
    // Hidden pages get few timer calls (timeupdate comes about every 250 ms), so jump a little early there.
    if (left <= (document.hidden ? 120 : 8)) { advance(); return; }
    timer = setTimeout(kick, Math.max(4, Math.min(left - 6, 200)));
  }
  // Puts the playing element at posMs of segment s, loading that segment's file first when it is another one.
  function jumpIn(a: HTMLAudioElement, s: LaidRow, posMs = s.from) {
    const u = srcOf(s);
    if (a.src !== u) {
      const r = a.playbackRate; mute(a, 'pause', 'loadedmetadata', 'durationchange', 'waiting');
      a.src = u;
      a.addEventListener('loadedmetadata', () => { a.playbackRate = r; mute(a, 'seeking', 'seeked'); try { a.currentTime = posMs / 1000; } catch {} if (want) a.play().catch(() => {}); prep(); kick(); fire('timeupdate'); }, { once: true });
      return;
    }
    mute(a, 'seeking', 'seeked'); try { a.currentTime = posMs / 1000; } catch {} if (a.paused && want) a.play().catch(() => {}); kick();
  }
  function advance() {
    clearTimeout(timer);
    const a = A(), s = segs[si], tg = target();
    if (tg.i == null) {
      if (s.to >= fileMs() - 60 && !a.ended) return;   // ends with the file: the element's own "ended" follows
      want = false; mute(a, 'pause'); a.pause(); fire('timeupdate'); fire('pause'); fire('ended'); return;
    }
    si = tg.i; const nx = { ...segs[si], from: tg.pos }, b = B();
    if (unlocked && b.src && b.src === srcOf(nx) && b.readyState >= 3 && Math.abs(b.currentTime * 1000 - nx.from) < 80) {
      b.playbackRate = a.playbackRate; b.muted = false; mute(b, 'play', 'playing'); cur = 1 - cur;
      b.play().then(() => {}, () => { if (A() === b && want) { cur = 1 - cur; jumpIn(a, nx); } });
      a.pause(); setTimeout(prep, 50); kick();
    } else jumpIn(a, nx);
  }
  function onEv(el: HTMLAudioElement & { _mute?: Record<string, number> }, ty: string) {
    const m = muted(el, ty); if (el !== A() || m) return;
    if (ty === 'loadedmetadata' || ty === 'durationchange') build();
    const more = si < segs.length - 1 || !!loop;
    if (ty === 'pause' && el.ended && more) return;
    if (ty === 'ended' && more) { advance(); return; }
    if (ty === 'pause') want = false; else if (ty === 'play') want = true;
    if (ty === 'play' || ty === 'playing' || ty === 'timeupdate' || ty === 'seeked') kick();
    if (ty === 'play' || ty === 'seeked' || ty === 'canplay') prep();
    if (ty === 'pause') clearTimeout(timer);
    fire(ty);
  }
  for (const el of els) for (const ty of ['play', 'playing', 'pause', 'ended', 'seeking', 'seeked', 'timeupdate', 'durationchange', 'loadedmetadata', 'error', 'canplay', 'waiting', 'ratechange']) el.addEventListener(ty, () => onEv(el, ty));
  const both = (k: string, v: boolean) => { for (const el of els) try { el[k] = v; } catch {} };
  // The idle element may only start later without a tap once it has played (muted) during one.
  function unlock() {
    if (unlocked || !A().src) return;
    unlocked = true; const b = B(); if (!b.src) prep(); b.muted = true;
    b.play().then(() => { if (B() === b) { b.pause(); prep(); } b.muted = false; }, () => { b.muted = false; unlocked = false; });
  }
  return {
    addEventListener: (ty: string, f: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions | undefined) => et.addEventListener(ty, f, o), removeEventListener: (ty: string, f: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions | undefined) => et.removeEventListener(ty, f, o),
    get src() { return A().src; },
    set src(u) { clearTimeout(timer); for (const el of els) el.pause(); B().removeAttribute('src'); B().load(); A().src = u; main = A().src; mainSec = NaN; si = 0; build(); },
    removeAttribute(k: string) { if (k !== 'src') return; clearTimeout(timer); for (const el of els) { el.pause(); el.removeAttribute('src'); } si = 0; },
    load() { A().load(); },
    get error() { return A().error; },
    get paused() { return A().paused; },
    get ended() { return A().ended || (si === segs.length - 1 && A().paused && A().currentTime * 1000 >= segs[si].to - 30); },
    get duration() { if (joined() && list.every((s: PlayRow) => s.dur! > 0)) return joinedMs(list, NaN)! / 1000; const d = fileMs(); return isFinite(d) ? joinedMs(list, d)! / 1000 : A().duration; },
    // The length of the track's own file, also while another file or silence plays.
    get fileDuration() { const el = els.find(e => e.src === main); if (el && !isNaN(el.duration)) mainSec = el.duration; return mainSec; },
    get currentTime() { return joined() ? timeMs() / 1000 : A().currentTime; },
    set currentTime(sec) {
      if (!joined()) { A().currentTime = sec; prep(); kick(); return; }
      const ms = Math.max(0, sec * 1000), i = segAt(ms), s = segs[i], pos = s.from + Math.min(ms - s.at, s.to - s.from);
      si = i; if (A().src !== srcOf(s)) { jumpIn(A(), s, pos); return; }
      A().currentTime = pos / 1000; prep(); kick();
    },
    play() {
      if (joined()) {
        if (this.ended && !A().ended) this.currentTime = 0;
      }
      if (active()) unlock();
      want = true; return A().play();
    },
    pause() { want = false; clearTimeout(timer); A().pause(); },
    set playbackRate(r) { both('playbackRate', r); }, get playbackRate() { return A().playbackRate; },
    set defaultPlaybackRate(r: any) { both('defaultPlaybackRate', r); },
    set preservesPitch(v: boolean) { both('preservesPitch', v); }, set webkitPreservesPitch(v: boolean) { both('webkitPreservesPitch', v); },
    // A new play order: the timeline is rebuilt and playback stays where it is in the file when it can.
    setSegments(l: PlayRow[] | null | undefined) {
      const fpos = A().currentTime * 1000, atStart = (joined() ? timeMs() : fpos) < 1;
      list = l?.length ? l : null; build();
      if (!list) { B().removeAttribute('src'); fire('durationchange'); return; }
      let i = segs.findIndex(s => srcOf(s) === A().src && fpos >= s.from && fpos < s.to);
      if (atStart && i > 0) i = -1;   // silence or another file now comes first: stay at 0:00
      if (i < 0) { i = 0; if (A().src) { si = 0; jumpIn(A(), segs[0]); } }
      si = i; prep(); kick(); fire('durationchange');
    },
    // Loop from a to b (timeline ms); null turns it off. Call from a tap so the second element can be unlocked.
    setLoop(a: any, b: number | null) {
      loop = a != null && b != null && b > a ? { a, b } : null;
      clearTimeout(timer); if (!loop && !joined()) return;
      unlock(); prep(); kick();
    },
    // Where the file is now (for setting segment ends from what you hear).
    get fileTime() { return A().currentTime; },
  };
}

