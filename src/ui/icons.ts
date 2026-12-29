// The drawings of the settings (Dan 2026-12-26). They take the colour of the text around them, so they fit every colour scheme.
// ICONS: one for a setting, in front of its name (Icon.svelte, OptCheck.svelte). PICS: one for each choice of a setting
// (Segment.svelte), as wide as a small page or system of music.
const line = (d: string, more = '') => `<path d="${d}" ${more}/>`;
const dot = (x: number, y: number, r = 1.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const pale = 'opacity=".4"', box = (x: number, y: number, w: number, h: number, more = '', r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${more}/>`;
const fill = (op = 1) => `fill="currentColor" stroke="none" opacity="${op}"`;
const waved = (x: number, w: number, y: number, more = pale) => line(`M${x} ${y}h${w}M${x} ${y + 3}h${w}M${x} ${y + 6}h${w}`, `stroke-width="1.1" ${more}`);   // three lines of a staff

export const ICONS = {
  language: '<circle cx="12" cy="12" r="9"/>' + line('M3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18'),
  voices: '<circle cx="9" cy="8" r="3.5"/>' + line('M2.5 20c.6-4 3-6 6.5-6s5.9 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.2 2.7 3.5 5.5'),
  layout: box(3, 4, 18, 16) + line('M12 4v16M6 9h3M6 12h3M15 9h3M15 12h3M15 15h3'),
  myStaff: waved(6, 15, 3) + waved(6, 15, 14, '') + line('M3 12.5v9', 'stroke-width="2.6"') + dot(13, 17),
  again: line('M4 12a8 8 0 1 1 2.5 5.8M4 20v-4.5h4.5') + dot(12, 12, 2.2),
  recommended: line('M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z'),
  speedX: line('M3 12h17M15 7l5 5-5 5'), speedY: line('M12 3v17M7 15l5 5 5-5'),
  along: waved(2, 20, 4) + line('M3 18h17M16 14.5l4 3.5-4 3.5') + dot(8, 7),
  drift: waved(2, 20, 4) + dot(18, 7) + line('M3 18h1.5M8 18h1.5M13 18h7M17 15l3 3-3 3'),
  barLit: box(8, 5, 8, 14, fill(.35), 1) + line('M2 8h20M2 12h20M2 16h20', 'stroke-width="1.1"') + line('M8 5v14M16 5v14'),
  barScroll: line('M2 5h20M2 9h20', 'stroke-width="1.1"') + line('M5 3v8M12 3v8M19 3v8M5 19c2-5 5-5 7 0 2-5 5-5 7 0M16.5 17.5l2.5 1.5 1-2.8'),
  pageStop: line('M5 3h14v12H5zM8 7h8M8 11h8') + line('M3 20h18', 'stroke-width="2.6"'),
  repeat: line('M4 5h12M4 9h8M4 15h12M4 19h8', '') + line('M20 6v9M17.5 12.5L20 15l2.5-2.5'),
  notes: line('M4 4h16v12h-9l-5 4v-4H4z') + line('M12 7v4', 'stroke-width="2"') + dot(12, 13.3, 1.1),
  last: line('M4 6l7 6-7 6zM12 6l7 6-7 6z') + line('M21 5v14'),
  words: box(2, 14, 20, 7, fill(.35), 1) + line('M2 4h20M2 7h20M2 10h20', 'stroke-width="1.1"') + line('M5 17.5h4M11 17.5h3M16 17.5h3'),
  opacity: '<circle cx="12" cy="12" r="8.5"/>' + `<path d="M12 3.5a8.5 8.5 0 0 1 0 17z" ${fill(.6)}/>`,
  edges: box(3, 9, 18, 6, fill(.8), 0) + box(3, 6, 18, 3, fill(.4), 0) + box(3, 15, 18, 3, fill(.4), 0) + box(3, 3.5, 18, 2.5, fill(.15), 0) + box(3, 18, 18, 2.5, fill(.15), 0),
  updated: '<circle cx="12" cy="12" r="8.5"/>' + line('M12 7v5l3.5 2'),
  check: line('M20 11a8 8 0 0 0-14-4.5L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14 4.5l2-2M20 20v-4.5h-4.5'),
  cloud: line('M7 18.5a4.5 4.5 0 0 1-.3-9A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5zM12 17v-5.5M9.7 13.5L12 11.2l2.3 2.3'),
  tapDelay: line('M8.5 13V5.5a1.7 1.7 0 0 1 3.4 0V11l5 1.2c1.3.3 2 1.3 1.8 2.6L18 20.5h-7.5L6 15.5c-1-1.2.6-2.9 1.8-2z') + line('M5 6.5a5.3 5.3 0 0 1 .5-2.5M15.5 6.5a5.3 5.3 0 0 0-.5-2.5'),
  tools: line('M14.5 6.5a4.5 4.5 0 0 1 5.7-2.3l-2.9 2.9 1 2.6 2.6 1 .1-.1A4.5 4.5 0 0 1 14 13l-7 7a2.1 2.1 0 0 1-3-3l7-7a4.5 4.5 0 0 1 3.5-3.5z'),
  measure: line('M3 8.5h18v7H3zM7 8.5v3M11 8.5v4M15 8.5v3M19 8.5v4'),
  data: line('M9 4C6 4 7.5 10.5 4.5 12 7.5 13.5 6 20 9 20M15 4c3 0 1.5 6.5 4.5 8-3 1.5-1.5 8-4.5 8'),
  tabs: box(2, 5, 5.5, 5) + box(9.2, 5, 5.5, 5, fill()) + box(16.5, 5, 5.5, 5) + line('M2 17h20'),
  map: line('M4 6h9M4 10h7M4 14h9M4 18h7') + box(17, 3, 4, 6, '', 1) + box(17, 9, 4, 5, fill(), 1) + box(17, 14, 4, 7, '', 1),
  align: box(3, 4, 5.5, 5) + box(14, 4, 5.5, 5) + line('M3 9v7M14 9v7', 'stroke-dasharray="2 2"') + line('M2 18h20'),
  marks: line('M2 12h20') + line('M7 8v8M13 8v8M18 8v8'),
  links: box(2, 3, 6, 5) + box(10, 3, 6, 5) + line('M5 8c0 5 4 4 4 10M13 8c0 5 5 4 5 10M2 20h20'),
  skip: line('M4 6v12M20 6v12') + `<path d="M11 6l-6 6 6 6zM13 6l6 6-6 6z" ${fill()}/>`,
  loop: line('M17 2.5l3 3-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3M20 13v1.5a4 4 0 0 1-4 4H4')
};
export type IconName = keyof typeof ICONS;

// 36 × 26
const page = (more = '') => box(8, 1.5, 20, 23, more), staves = (y: number, more = pale) => line(`M11 ${y}h14M11 ${y + 2.5}h14`, `stroke-width="1.1" ${more}`);
const chevrons = (n: number, down: boolean) => Array.from({ length: n }, (_, i) => { const a = 18 + (i - (n - 1) / 2) * 7; return down ? line(`M12 ${a - 7.5}l6 5 6-5`) : line(`M${a - 2.5} 7l5 6-5 6`); }).join('');
const sheet = (bg: string, ink: string) => `<rect x="7" y="1.5" width="22" height="23" rx="2" fill="${bg}" stroke-width="1.2"/><g stroke="${ink}" stroke-width="1">${line('M10 6h16M10 8.5h16M10 11h16M10 16h16M10 18.5h16M10 21h16')}<path d="M16.5 10.5V5M22.5 18V12.5"/></g><g fill="${ink}" stroke="none"><ellipse cx="15" cy="10.7" rx="2" ry="1.5"/><ellipse cx="21" cy="18.3" rx="2" ry="1.5"/></g>`;
const small = (x: number, w: number, y: number, more = pale) => line(`M${x} ${y}h${w}M${x} ${y + 2}h${w}`, `stroke-width="1.1" ${more}`);
const ways = (y1: number, y2: number, o1 = '', o2 = '') => waved(3, 20, y1, o1) + waved(3, 20, y2, o2);
export const PICS: Record<string, Record<string, string>> = {
  // How the pages stand: one with others waiting at its sides, below each other, in a row, all systems in one line.
  pdfView: {
    page: box(10, 1.5, 16, 23) + small(13, 10, 6, '') + small(13, 10, 12.5) + small(13, 10, 19) + line('M5.5 9.5L2 13l3.5 3.5M30.5 9.5L34 13l-3.5 3.5'),
    scroll: line('M7 1v7.5h16V1M7 25V12h16v13') + small(10, 10, 4) + small(10, 10, 15, '') + small(10, 10, 20.5) + line('M30 5v16M26.5 17.5L30 21l3.5-3.5'),
    pages: [1.5, 13, 24.5].map(x => box(x, 2, 10, 14, '', 1) + small(x + 2, 6, 5, x === 13 ? '' : pale) + small(x + 2, 6, 10)).join('') + line('M7 21.5h22M26 18.5l3 3-3 3'),
    line: waved(1, 34, 5, '') + line('M12 5v6M24 5v6') + line('M7 19.5h22M26 16.5l3 3-3 3') },
  theme: {
    auto: '<circle cx="18" cy="13" r="8.5"/>' + `<path d="M18 4.5a8.5 8.5 0 0 1 0 17z" ${fill()}/>`,
    light: '<circle cx="18" cy="13" r="4.5"/>' + line('M18 2.5v3M18 20.5v3M7.5 13h3M25.5 13h3M10.6 5.6l2.1 2.1M23.3 18.3l2.1 2.1M10.6 20.4l2.1-2.1M23.3 7.7l2.1-2.1'),
    dark: line('M25.5 16.5A9 9 0 0 1 14.5 5a9 9 0 1 0 11 11.5z') },
  paper: { same: sheet('#fff', '#222') + '<path d="M29 1.5v21a2 2 0 0 1-2 2H7z" fill="#1a1a1a" stroke-width="1.2"/>' + line('M12 11h12M12 15h12', 'stroke="#888" stroke-width="2.6"'), white: sheet('#fff', '#222'), sepia: sheet('#f4e6c8', '#3a2f20'), dark: sheet('#1a1a1a', '#e2e2e2') },
  highlight: {
    deep: box(3, 6, 30, 14, fill(.45), 1) + line('M3 9h30M3 13h30M3 17h30', 'stroke-width="1.1"') + dot(17, 15),
    tint: box(3, 6, 30, 14, fill(.13), 1) + line('M3 9h30M3 13h30M3 17h30', 'stroke-width="1.1"') + dot(17, 15) },
  shape: {
    classic: box(4, 6, 28, 14, '', 4), soft: box(4, 6, 28, 14, '', 7),
    ink: line('M7 7.5C15 5.5 24 6.5 31 6c1.5 5-.5 9 .5 13.5C24 20.5 13 19 5 20.5 3.5 16 5.5 12 4.5 8z', 'stroke-width="1.9"'),
    petal: line('M12 6h20v6a8 8 0 0 1-8 8H4v-6a8 8 0 0 1 8-8z') },
  // The page and the current point: stays, moves when the point gets to the edge, point always in the middle.
  follow: {
    off: page() + staves(6) + staves(12) + staves(18) + line('M6 23.5L30 2.5', 'stroke-width="2"'),
    needed: page() + staves(6) + staves(12) + staves(18) + dot(18, 19.2, 2.4) + line('M32.5 9v8M30 14.5l2.5 2.5 2.5-2.5'),
    center: page() + staves(5) + staves(19) + line('M10 13h4M22 13h4') + dot(18, 13, 2.4) + line('M32.5 8v10M30.5 10l2-2 2 2M30.5 16l2 2 2-2') },
  nextSystem: {
    scroll: ways(3, 17) + line('M29.5 4v17M26 17.5l3.5 3.5 3.5-3.5'),
    smart: ways(3, 17, '', pale) + line('M29.5 4v7M27 8.5l2.5 2.5 2.5-2.5') + line('M29.5 15.5v7', 'stroke-dasharray="1.5 2.5"'),
    fade: ways(3, 17, 'opacity=".25" stroke-dasharray="2 2"', '') + line('M29.5 4v18', 'stroke-dasharray="1.5 3"') },
  speedX: { slow: chevrons(1, false), normal: chevrons(2, false), fast: chevrons(3, false) },
  speedY: { slow: chevrons(1, true), normal: chevrons(2, true), fast: chevrons(3, true) },
  tap: {
    false: line('M3 6h20M3 20h14', pale) + line('M3 13h12') + `<path d="M22 7.5v11l9-5.5z" ${fill()}/>`,
    true: line('M3 6h20M3 20h14', pale) + line('M3 13h12') + '<circle cx="26" cy="13" r="4.5"/>' + dot(26, 13, 1.6) },
  // How a fade gets going: time to the right, change upwards.
  ease: { none: line('M7 22L29 4'), in: line('M7 22C20 22 27 14 29 4'), out: line('M7 22C9 12 16 4 29 4'), both: line('M7 22C20 22 16 4 29 4') }
};
