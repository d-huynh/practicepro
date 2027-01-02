// Flattens and cleans a picture of sheet music, from the picture alone.
//   analyse(pic)          finds paper light, staves, page edges and the way back to a flat page
//   render(pic, a, opts)  draws the flat, clean page
// pic = {data: RGBA bytes, width, height}. No libraries.
(function (root) {
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const median = a => { if (!a.length) return NaN; const b = Float64Array.from(a).sort(); return b[b.length >> 1]; };
const pct = (a, p) => { const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

// ---------- small maths ----------
function solve(A, b) { // Gauss with pivoting
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / d; if (f) { for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  }
  for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i] || 1e-12; }
  return b;
}
// Least squares that ignores outliers. rows: feature vectors, ridge: one number per feature.
function robustFit(rows, z, w, ridge, tol) {
  const n = ridge.length; let c = null, ww = w.slice();
  for (let it = 0; it < 8; it++) {
    const A = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = ridge[i]; return r; }), b = new Float64Array(n);
    rows.forEach((f, k) => { for (let i = 0; i < n; i++) { const q = ww[k] * f[i]; b[i] += q * z[k]; for (let j = 0; j < n; j++) A[i][j] += q * f[j]; } });
    c = solve(A, b);
    rows.forEach((f, k) => { let e = -z[k]; for (let i = 0; i < n; i++) e += c[i] * f[i]; e /= tol; ww[k] = w[k] / (1 + e * e); });
  }
  return c;
}
const dot = (c, f) => { let s = 0; for (let i = 0; i < f.length; i++) s += c[i] * f[i]; return s; };

// Smooth surface (cubic B-spline) through many points, as calm as the points allow.
class Surface {
  constructor(nu, nv) { this.nu = nu; this.nv = nv; this.W = nu + 3; this.H = nv + 3; this.c = new Float64Array(this.W * this.H); }
  basis(t, n) { let i = clamp(Math.floor(t * n), 0, n - 1); const f = t * n - i, g = 1 - f; return [i, g * g * g / 6, (3 * f * f * f - 6 * f * f + 4) / 6, (-3 * f * f * f + 3 * f * f + 3 * f + 1) / 6, f * f * f / 6]; }
  at(u, v) { const a = this.basis(u, this.nu), b = this.basis(v, this.nv); let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += a[i + 1] * b[j + 1] * this.c[(b[0] + j) * this.W + a[0] + i]; return s; }
  fit(pts, lam) { // pts: [u, v, value, weight], u and v in 0..1
    const { W, H } = this, N = W * H, rows = [];
    // start from the best plane, so the solver only has the bends left to find
    const pl = robustFit(pts.map(p => [1, p[0], p[1]]), pts.map(p => p[2]), pts.map(p => p[3]), [1e-9, 1e-6, 1e-6], 1e9);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) this.c[j * W + i] = pl[0] + pl[1] * (i - 1) / this.nu + pl[2] * (j - 1) / this.nv;
    for (const p of pts) {
      const a = this.basis(p[0], this.nu), b = this.basis(p[1], this.nv), ix = [], k = [], q = Math.sqrt(p[3]);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { ix.push((b[0] + j) * W + a[0] + i); k.push(q * a[i + 1] * b[j + 1]); }
      rows.push([ix, k, q * p[2]]);
    }
    const l = Math.sqrt(lam), m = Math.sqrt(2 * lam);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i;
      if (i < W - 2) rows.push([[o, o + 1, o + 2], [l, -2 * l, l], 0]);
      if (j < H - 2) rows.push([[o, o + W, o + 2 * W], [l, -2 * l, l], 0]);
      if (i < W - 1 && j < H - 1) rows.push([[o, o + 1, o + W, o + W + 1], [m, -m, -m, m], 0]);
    }
    const mul = x => { const y = new Float64Array(N); for (const [ix, k] of rows) { let s = 0; for (let t = 0; t < ix.length; t++) s += k[t] * x[ix[t]]; for (let t = 0; t < ix.length; t++) y[ix[t]] += k[t] * s; } return y; };
    const diag = new Float64Array(N).fill(1e-9), r = new Float64Array(N), x = this.c;
    for (const [ix, k, b] of rows) { let s = b; for (let t = 0; t < ix.length; t++) { s -= k[t] * x[ix[t]]; diag[ix[t]] += k[t] * k[t]; } for (let t = 0; t < ix.length; t++) r[ix[t]] += k[t] * s; }
    const z = r.map((v, i) => v / diag[i]), d = z.slice(); let rz = r.reduce((s, v, i) => s + v * z[i], 0); const stop = rz * 1e-10;
    for (let it = 0; it < 600 && rz > stop && rz > 1e-12; it++) {
      const q = mul(d); let dq = 0; for (let i = 0; i < N; i++) dq += d[i] * q[i];
      const al = rz / dq; let nz = 0;
      for (let i = 0; i < N; i++) { x[i] += al * d[i]; r[i] -= al * q[i]; z[i] = r[i] / diag[i]; nz += r[i] * z[i]; }
      const be = nz / rz; rz = nz; for (let i = 0; i < N; i++) d[i] = z[i] + be * d[i];
    }
    return this;
  }
}

// ---------- light ----------
const B = 12; // size of a light cell, in work pixels
function shrink(pic, max) { // area average to the work size
  const k = Math.max(1, Math.max(pic.width, pic.height) / max), w = Math.round(pic.width / k), h = Math.round(pic.height / k), W = pic.width, d = pic.data;
  const out = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.min(pic.height, Math.floor((y + 1) * k)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.min(W, Math.floor((x + 1) * k))); let r = 0, g = 0, b = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0, o = (j * W + x0) * 4; i < x1; i++, o += 4) { r += d[o]; g += d[o + 1]; b += d[o + 2]; n++; }
      const o = (y * w + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
  }
  return { w, h, k, rgb: out };
}
function lightMap(s) {
  const { w, h, rgb } = s, gw = Math.ceil(w / B), gh = Math.ceil(h / B), map = new Float32Array(gw * gh * 3), lum = new Float32Array(gw * gh), hist = new Uint16Array(256);
  const at = (x, y) => { const o = (y * w + x) * 3; return (rgb[o] * 77 + rgb[o + 1] * 150 + rgb[o + 2] * 29) >> 8; };
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    hist.fill(0); let n = 0; const x1 = Math.min(w, i * B + B), y1 = Math.min(h, j * B + B);
    for (let y = j * B; y < y1; y++) for (let x = i * B; x < x1; x++) { hist[at(x, y)]++; n++; }
    let need = n * .15, t = 255; while (t > 0 && (need -= hist[t]) > 0) t--;
    let r = 0, g = 0, b = 0, c = 0;
    for (let y = j * B; y < y1; y++) for (let x = i * B; x < x1; x++) if (at(x, y) >= t) { const o = (y * w + x) * 3; r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2]; c++; }
    const o = j * gw + i; map[o * 3] = r / c; map[o * 3 + 1] = g / c; map[o * 3 + 2] = b / c; lum[o] = (r * .3 + g * .59 + b * .11) / c;
  }
  return { gw, gh, map, lum };
}
function smoothLight(L) { // close dark ink (pictures, beams), then blur
  const { gw, gh, map } = L, out = new Float32Array(map.length), lo = pct(L.lum, .8) * .22;
  for (let c = 0; c < 3; c++) {
    let a = new Float32Array(gw * gh); for (let i = 0; i < a.length; i++) a[i] = map[i * 3 + c];
    const pass = (f, r, horiz) => { const b = new Float32Array(a.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let v = null; for (let d = -r; d <= r; d++) { const X = horiz ? x + d : x, Y = horiz ? y : y + d; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue; const q = a[Y * gw + X]; v = v === null ? q : f(v, q); } b[y * gw + x] = v; } a = b; };
    pass(Math.max, 3, true); pass(Math.max, 3, false); pass(Math.min, 3, true); pass(Math.min, 3, false);
    for (let t = 0; t < 2; t++) for (const hz of [true, false]) { const b = new Float32Array(a.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const p = hz ? a[y * gw + Math.max(0, x - 1)] : a[Math.max(0, y - 1) * gw + x], n = hz ? a[y * gw + Math.min(gw - 1, x + 1)] : a[Math.min(gh - 1, y + 1) * gw + x]; b[y * gw + x] = (p + n + 2 * a[y * gw + x]) / 4; } a = b; }
    for (let i = 0; i < a.length; i++) out[i * 3 + c] = Math.max(a[i], lo);
  }
  return { gw, gh, map: out };
}

// ---------- staves ----------
function darkness(s, S) { // 0 = paper, 1 = ink, with the light taken out
  const { w, h, rgb } = s, D = new Float32Array(w * h), { gw, gh, map } = S, g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = (map[i * 3] * 77 + map[i * 3 + 1] * 150 + map[i * 3 + 2] * 29) / 256;
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + .5) / B - .5, 0, gh - 1), y0 = Math.min(fy | 0, Math.max(0, gh - 2)), ty = fy - y0, o0 = y0 * gw, o1 = Math.min(gh - 1, y0 + 1) * gw;
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + .5) / B - .5, 0, gw - 1), x0 = Math.min(fx | 0, Math.max(0, gw - 2)), tx = fx - x0, x1 = Math.min(gw - 1, x0 + 1), o = (y * w + x) * 3;
      const b = (g[o0 + x0] * (1 - tx) + g[o0 + x1] * tx) * (1 - ty) + (g[o1 + x0] * (1 - tx) + g[o1 + x1] * tx) * ty;
      D[y * w + x] = clamp(1 - (rgb[o] * 77 + rgb[o + 1] * 150 + rgb[o + 2] * 29) / 256 / b, 0, 1);
    }
  }
  return D;
}
function runs(D, w, h, thr) { // line thickness and staff space, from the usual "black + white" run
  const two = new Float64Array(120), blk = new Float64Array(120);
  for (let x = 2; x < w; x += 3) { let b = 0, wh = 0, last = 0; for (let y = 0; y < h; y++) if (D[y * w + x] > thr) { if (wh) { if (last && last < 12 && last + wh < 118) { two[last + wh]++; blk[last]++; } wh = 0; b = 0; } b++; last = b; } else wh++; }
  let m = 6, best = 0; for (let i = 6; i < 100; i++) { const v = two[i - 1] + 1.5 * two[i] + two[i + 1]; if (v > best) { best = v; m = i; } }
  let t = 1; for (let i = 1; i < 12; i++) if (blk[i] > blk[t]) t = i;
  return { space: m, thick: t, count: best };
}
function findStaves(D, w, h) {
  const thr = .22, R = runs(D, w, h, thr), L = new Float32Array(w * h), lim = Math.max(3, Math.round(R.thick * 2), Math.round(R.space * .36));
  for (let x = 0; x < w; x++) for (let y = 0; y < h;) { if (D[y * w + x] <= thr) { y++; continue; } let e = y; while (e < h && D[e * w + x] > thr) e++; if (e - y <= lim) for (let q = y; q < e; q++) L[q * w + x] = Math.min(1, D[q * w + x] * 2); y = e; }
  const s0 = R.space, step = Math.max(6, Math.round(s0 * .8)), half = Math.round(s0 * 1.5), M = 10, dm = .035, sp = []; for (let q = .72; q <= 1.34; q *= 1.035) sp.push(s0 * q);
  const strips = [];
  const P = new Float32Array(h);
  for (let cx = half; cx < w - half; cx += step) {
    const score = new Float32Array(h), bm = new Float32Array(h), bs = new Float32Array(h);
    for (let mi = -M; mi <= M; mi++) {
      const m = mi * dm; P.fill(0); let n = 0;
      for (let u = -half + (cx & 1); u <= half; u += 2) { n++; const dy = Math.round(m * u), a = Math.max(0, -dy), b = Math.min(h, h - dy); for (let y = a, o = (a + dy) * w + cx + u; y < b; y++, o += w) P[y] += L[o]; }
      for (let y = 1; y < h - 1; y++) P[y - 1] = (P[y - 1] + 2 * P[y] + P[y + 1]) / n / 3; // light vertical smoothing (shifts by one row)
      const p = y => { y -= 1; const i = y | 0, f = y - i; return y < 0 || i + 1 >= h ? 0 : P[i] * (1 - f) + P[i + 1] * f; };
      for (const s of sp) for (let y = Math.ceil(2 * s) + 2, ye = h - 2 * s - 3; y < ye; y++) {
        const c = p(y); if (c < .12) continue;
        const a1 = p(y - s), b1 = p(y + s); if (a1 + b1 < .2) continue;
        const a2 = p(y - 2 * s), b2 = p(y + 2 * s), lo = Math.min(c, a1, b1, a2, b2);
        if (lo < .06) continue;
        const gaps = p(y - .5 * s) + p(y + .5 * s) + p(y - 1.5 * s) + p(y + 1.5 * s), out = Math.max(p(y - 3 * s), p(y + 3 * s));
        const v = (c + a1 + b1 + a2 + b2) / 5 + lo - gaps * .25 - out * .3;
        if (v > score[y]) { score[y] = v; bm[y] = m; bs[y] = s; }
      }
    }
    const pk = []; const r = Math.round(s0 * 2.5);
    for (let y = 0; y < h; y++) if (score[y] > .22) { let ok = true; for (let d = -r; d <= r && ok; d++) if (score[y + d] > score[y] || (score[y + d] === score[y] && d < 0)) ok = false; if (ok) { const a = score[y - 1], b = score[y], c = score[y + 1], t = (a && c) ? clamp((a - c) / (2 * (a - 2 * b + c) || 1), -.5, .5) : 0; pk.push({ x: cx, y: y + t, m: bm[y], s: bs[y], q: score[y] }); } }
    strips.push(pk);
  }
  // join the pieces sideways
  const chains = [];
  strips.forEach((pk, i) => {
    const free = new Set(pk), cand = [];
    for (const c of chains) { const e = c[c.length - 1], gap = pk.length ? (pk[0].x - e.x) / step : 99; if (gap > 6) continue; for (const p of pk) { const dx = p.x - e.x, err = Math.abs(p.y - e.y - (e.m + p.m) / 2 * dx); if (err < s0 * (.35 + .1 * gap) && Math.abs(p.s / e.s - 1) < .16) cand.push([err + gap * s0 * .2, c, p]); } }
    cand.sort((a, b) => a[0] - b[0]); const used = new Set();
    for (const [, c, p] of cand) if (free.has(p) && !used.has(c)) { c.push(p); free.delete(p); used.add(c); }
    for (const p of free) chains.push([p]);
  });
  // pieces of one staff with a hole in between belong together
  let good = chains.filter(c => c.length >= 5);
  good.sort((a, b) => a[0].x - b[0].x);
  for (let i = 0; i < good.length; i++) for (let j = i + 1; j < good.length; j++) {
    const e = good[i][good[i].length - 1], p = good[j][0], dx = p.x - e.x; if (dx <= 0 || dx > s0 * 25) continue;
    const slope = a => (a[a.length - 1].y - a[0].y) / (a[a.length - 1].x - a[0].x), m = (slope(good[i].slice(-6)) + slope(good[j].slice(0, 6))) / 2;
    if (Math.abs(p.y - e.y - m * dx) < s0 * (.5 + dx / s0 * .05)) { good[i].push(...good[j]); good.splice(j, 1); j = i; }
  }
  const len = c => c[c.length - 1].x - c[0].x, longest = Math.max(0, ...good.map(len));
  good = good.filter(c => len(c) > Math.max(s0 * 10, longest * .18, w * .17));
  const line = new Float32Array(Math.ceil(s0 * 8) * 4 + 8); // staff space and centre to a fraction of a pixel
  for (const c of good) for (const p of c) {
    const n = line.length, R = (n - 1) / 8; line.fill(0);
    for (let i = 0; i < n; i++) { const dy = (i - (n - 1) / 2) / 4; let t = 0; for (let u = -half; u <= half; u += 2) { const y = p.y + dy + p.m * u, k = Math.floor(y), f = y - k; if (k >= 0 && k + 1 < h) { const o = k * w + p.x + u; t += L[o] * (1 - f) + L[o + w] * f; } } line[i] = t; }
    const P = z => { const t = z * 4 + (n - 1) / 2, i = Math.floor(t), f = t - i; return i < 1 || i > n - 3 ? 0 : line[i] * (1 - f) + line[i + 1] * f; };
    let b = -1, by = 0, bs = p.s; for (let q = .93; q <= 1.071; q += .005) for (let d = -.2; d <= .2; d += .02) { const S = p.s * q, e = d * s0; let t = 0; for (let k = -2; k <= 2; k++) t += P(e + k * S) + .5 * (P(e + k * S - .5) + P(e + k * S + .5)); if (t > b) { b = t; by = e; bs = S; } }
    p.y += by; p.s = bs;
  }
  for (const c of good) { // measure every piece again, finer, against its neighbours
    const y = c.map(p => p.y), s = c.map(p => p.s);
    c.forEach((p, i) => { const a = Math.max(0, i - 2), b = Math.min(c.length, i + 3), idx = []; for (let k = a; k < b; k++) idx.push(k);
      const f = robustFit(idx.map(k => [1, (c[k].x - p.x) / s0, ((c[k].x - p.x) / s0) ** 2]), idx.map(k => y[k]), idx.map(k => c[k].q), [1e-9, 1e-6, .05], s0 * .05); p.y = f[0]; p.m = f[1] / s0; p.s = median(s.slice(Math.max(0, i - 4), i + 5)); });
  }
  good.sort((a, b) => a[a.length >> 1].y - b[b.length >> 1].y);
  return { staves: good, space: s0, thick: R.thick, step, half };
}
// Which way is "up" along each staff: stems and bar lines, found by the tilt that makes them sharpest.
function uprights(D, w, h, F) {
  const { staves, space: s } = F, V = new Uint8Array(w * h), lim = Math.max(3, Math.round(s * .33));
  for (let y = 0; y < h; y++) for (let x = 0; x < w;) { if (D[y * w + x] <= .35) { x++; continue; } let e = x; while (e < w && D[y * w + e] > .35) e++; if (e - x <= lim) for (let q = x; q < e; q++) V[y * w + q] = 1; x = e; }
  const out = [], HX = Math.round(s * 5), HY = Math.round(s * 3.6), N = 22, dq = .02;
  for (const c of staves) for (let i = 2; i < c.length - 1; i += 3) {
    const p = c[i], sc = []; if (p.x - HX < 0 || p.x + HX >= w) continue;
    for (let k = -N; k <= N; k++) { const q = k * dq, P = new Float32Array(2 * HX + 1); for (let dy = -HY; dy <= HY; dy++) { const Y = Math.round(p.y + dy); if (Y < 0 || Y >= h) continue; const sh = Math.round(q * dy); for (let dx = -HX; dx <= HX; dx++) { const X = p.x + dx + sh; if (X >= 0 && X < w) P[dx + HX] += V[Y * w + X]; } } let t = 0; for (const v of P) t += v * v * v; sc.push(t); }
    let b = 0; sc.forEach((v, k) => { if (v > sc[b]) b = k; }); if (b < 1 || b > 2 * N - 1) continue;
    const a = sc[b - 1], m = sc[b], n = sc[b + 1], t = (a - n) / (2 * (a - 2 * m + n) || 1), sharp = m / (median(sc) || 1) - 1;
    if (sharp > .6) out.push({ x: p.x, y: p.y, q: (b - N + clamp(t, -.5, .5)) * dq, w: Math.min(sharp, 4) });
  }
  return out;
}

// ---------- page edges ----------
function pageEdges(s, L) { // only where the paper stands out from a darker table
  const { w, h, rgb } = s, { gw, gh, lum } = L, px = (x, y) => { const o = (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 3; return rgb[o] * .3 + rgb[o + 1] * .59 + rgb[o + 2] * .11; };
  // along the found points themselves; past the last one, on in the same direction
  const follow = (p, poly) => { const y = p.map((q, i) => median(p.slice(Math.max(0, i - 2), i + 3).map(r => r[1] - poly(r[0]))) + poly(q[0])), n = p.length, k = Math.min(4, n - 1), a = (y[k] - y[0]) / (p[k][0] - p[0][0]), b = (y[n - 1] - y[n - 1 - k]) / (p[n - 1][0] - p[n - 1 - k][0]); return t => { if (t <= p[0][0]) return y[0] + a * (t - p[0][0]); if (t >= p[n - 1][0]) return y[n - 1] + b * (t - p[n - 1][0]); let i = 0; while (p[i + 1][0] < t) i++; return y[i] + (y[i + 1] - y[i]) * (t - p[i][0]) / (p[i + 1][0] - p[i][0]); }; };
  const one = (n, depth, get, full, len) => {
    const pts = [];
    for (let i = 0; i < n; i++) for (let j = 1; j < depth * .45; j++) {
      const a = get(i, Math.max(0, j - 2)), b = get(i, j), c = get(i, j + 2), d = get(i, j + 4);
      if (b > 30 && b > a * 1.45 && Math.min(c, d) > a * 1.45 && Math.min(c, d) > b * .8) {
        const mid = i * B + B / 2, from = Math.max(1, (j - 2) * B), to = (j + 1.5) * B; let g = 0, at = -1;
        for (let t = from; t < to; t++) { let v = 0; for (let k = -2; k <= 2; k++) v += full(mid + k, t + 1) + full(mid + k, t + 2) + full(mid + k, t + 3) - full(mid + k, t) - full(mid + k, t - 1) - full(mid + k, t - 2); if (v > g) { g = v; at = t + .5; } }
        if (at > 3) pts.push([mid, at]); break;
      }
    }
    if (pts.length < n * .5) return null;
    const f = t => { t = t / len * 2 - 1; return [1, t, t * t, t ** 3, t ** 4, t ** 5]; }, c = robustFit(pts.map(p => f(p[0])), pts.map(p => p[1]), pts.map(() => 1), [1e-9, 1e-4, 1e-3, 1e-2, 1e-2, 1e-2], 3);
    const ok = pts.filter(p => Math.abs(dot(c, f(p[0])) - p[1]) < 8);
    return ok.length > n * .45 ? Object.assign(ok, { f: follow(ok, t => dot(c, f(t))) }) : null;
  };
  const l = (x, y) => lum[clamp(y, 0, gh - 1) * gw + clamp(x, 0, gw - 1)];
  const top = one(gw, gh, (i, j) => l(i, j), (a, t) => px(a, t), w), bottom = one(gw, gh, (i, j) => l(i, gh - 1 - j), (a, t) => px(a, h - 1 - t), w);
  const left = one(gh, gw, (i, j) => l(j, i), (a, t) => px(t, a), h), right = one(gh, gw, (i, j) => l(gw - 1 - j, i), (a, t) => px(w - 1 - t, a), h);
  // run every edge on to the corners
  const ext = (e, a, b, len, other) => { if (!e) return null; const lo = a ? a.f(e.f(0)) : Math.max(0, e[0][0] - B), hi = b ? other - 1 - b.f(e.f(len)) : Math.min(len, e[e.length - 1][0] + B), r = []; for (let i = 0; i <= 120; i++) { const t = lo + (hi - lo) * i / 120, v = e.f(t); if (v > 1) r.push([t, v]); } return r; };
  const T = ext(top, left, right, w, w), Bo = bottom && ext(bottom, left && { f: t => left.f(h - 1 - t) }, right && { f: t => right.f(h - 1 - t) }, w, w), Le = ext(left, top, bottom, h, h), Ri = ext(right, top && { f: t => top.f(w - 1 - t) }, bottom && { f: t => bottom.f(w - 1 - t) }, h, h);
  return { top: T, bottom: Bo && Bo.map(p => [p[0], h - 1 - p[1]]), left: Le && Le.map(p => [p[1], p[0]]), right: Ri && Ri.map(p => [w - 1 - p[1], p[0]]) };
}

// ---------- the flat page ----------
const NU = 24, NV = 32;
function plain(w, h) { const X = new Surface(NU, NV), Y = new Surface(NU, NV), p = []; for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) p.push([i / 8, j / 8]); X.fit(p.map(q => [q[0], q[1], q[0] * w, 1]), .01); Y.fit(p.map(q => [q[0], q[1], q[1] * h, 1]), .01); return { X, Y, W: w, H: h }; }
function fromEdges(E, w, h) { // no staves: four page edges become a rectangle
  const n = ['top', 'bottom', 'left', 'right'].filter(k => E[k]).length; if (n < 4) return null;
  const fitE = (pts, k) => { const f = t => { t = t * 2 - 1; return [1, t, t * t, t ** 3, t ** 4]; }, L = k ? h : w, c = robustFit(pts.map(p => f(p[k] / L)), pts.map(p => p[1 - k]), pts.map(() => 1), [1e-9, 1e-4, 1e-3, 1e-2, 1e-2], 3); return t => dot(c, f(t / L)); };
  const T = fitE(E.top, 0), Bo = fitE(E.bottom, 0), Le = fitE(E.left, 1), Ri = fitE(E.right, 1);
  const cross = (hor, ver, x, y) => { for (let i = 0; i < 20; i++) { y = hor(x); x = ver(y); } return [x, y]; };
  const c = [cross(T, Le, 0, 0), cross(T, Ri, w, 0), cross(Bo, Le, 0, h), cross(Bo, Ri, w, h)], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = Math.max(d(c[0], c[1]), d(c[2], c[3])), H = Math.max(d(c[0], c[2]), d(c[1], c[3])), P = [];
  for (let i = 0; i <= 30; i++) { const t = i / 30; let x = c[0][0] + (c[1][0] - c[0][0]) * t; P.push([t, 0, x, T(x)]); x = c[2][0] + (c[3][0] - c[2][0]) * t; P.push([t, 1, x, Bo(x)]); let y = c[0][1] + (c[2][1] - c[0][1]) * t; P.push([0, t, Le(y), y]); y = c[1][1] + (c[3][1] - c[1][1]) * t; P.push([1, t, Ri(y), y]); }
  return { X: new Surface(NU, NV).fit(P.map(p => [p[0], p[1], p[2], 1]), .01), Y: new Surface(NU, NV).fit(P.map(p => [p[0], p[1], p[3], 1]), .01), W, H };
}
function flatten(w, h, F, ups, E) {
  let staves = F.staves; if (!staves.length) return null;
  const len = c => c[c.length - 1].x - c[0].x, mid = c => c[c.length >> 1].y, long = Math.max(...staves.map(len));
  const ref = staves.filter(c => len(c) > long * .9).sort((a, b) => Math.abs(mid(a) - h / 2) - Math.abs(mid(b) - h / 2))[0];
  const r0 = ref[0].x, r1 = ref[ref.length - 1].x;
  staves = staves.filter(c => { const a = Math.max(r0, c[0].x), b = Math.min(r1, c[c.length - 1].x); return b - a > len(c) * .4; }); // not the facing page
  const all = staves.flat(), N = (x, y) => [x / w * 2 - 1, y / h * 2 - 1];
  // size of a staff space and direction "up", everywhere on the page
  const KN = 12, HN = KN + 5, fs = (x, y) => { const [a, b] = N(x, y), r = new Float64Array(HN), t = clamp((a + 1) / 2, 0, 1) * (KN - 1), i = Math.min(KN - 2, t | 0), f = t - i, g = f * f * (3 - 2 * f); r[i] = 1 - g; r[i + 1] = g; r[KN] = b; r[KN + 1] = a * b; r[KN + 2] = b * b; r[KN + 3] = a * a * b; r[KN + 4] = a * b * b; return r; };
  const calm = []; for (let i = 0; i < KN - 2; i++) { const r = new Float64Array(HN); r[i] = 1; r[i + 1] = -2; r[i + 2] = 1; calm.push(r); }
  let cs; const learn = (extra, k) => { const q = all.length / 250; cs = robustFit(all.map(p => fs(p.x, p.y)).concat(extra.map(e => fs(e[0], e[1])), calm), all.map(p => Math.log(p.s)).concat(extra.map(e => e[2]), calm.map(() => 0)), all.map(() => 1).concat(extra.map(e => e[3]), calm.map(() => k * q)), Array.from(fs(0, 0), (_, i) => i < KN ? 1e-4 : i === KN ? .3 : 1), .03); };
  learn([], 60);
  const inY = all.map(p => p.y), y0 = Math.min(...inY), y1 = Math.max(...inY), xs = all.concat((E.top || []).concat(E.bottom || []).map(p => ({ x: p[0] }))), x0 = Math.min(...xs.map(p => p.x)), x1 = Math.max(...xs.map(p => p.x));
  const size = (x, y) => Math.exp(dot(cs, fs(clamp(x, x0, x1), clamp(y, y0, y1))));
  const fq = (x, y) => { const [a, b] = N(x, y); return [1, a, b, a * b, a * a, b * b, a * a * b]; };
  let dir;
  const perp = all.map(p => ({ x: p.x, y: p.y, q: -p.m, w: .02 })), U = ups.length >= 8 ? ups.concat(perp.map(p => ({ ...p, w: .001 }))) : perp;
  { const c = robustFit(U.map(p => fq(p.x, p.y)), U.map(p => p.q), U.map(p => p.w), [1e-9, .05, .05, .2, .2, .2, .4], .03); dir = (x, y) => dot(c, fq(clamp(x, x0, x1), clamp(y, y0, y1))); }
  // place in space: a smaller staff is farther away
  const f = 1.25 * Math.max(w, h), P3 = (x, y) => { const s = size(x, y); return [(x - w / 2) / s, (y - h / 2) / s, f / s]; }, D3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const STEP = F.space * .5, refY = x => { let i = 0; if (x <= r0) { const k = ref[Math.min(4, ref.length - 1)]; return ref[0].y + (x - r0) * (k.y - ref[0].y) / (k.x - r0); } if (x >= r1) { const k = ref[Math.max(0, ref.length - 5)]; return ref[ref.length - 1].y + (x - r1) * (ref[ref.length - 1].y - k.y) / (r1 - k.x); } let a = 0, b = ref.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (ref[m].x <= x) a = m; else b = m; } return ref[a].y + (ref[b].y - ref[a].y) * (x - ref[a].x) / (ref[b].x - ref[a].x); };
  const X0 = -w * .25, nT = Math.ceil(w * 1.5 / STEP), tab = new Float64Array(nT + 1);
  const ruler = () => { let prev = P3(X0, refY(X0)); for (let i = 1; i <= nT; i++) { const x = X0 + i * STEP, p = P3(x, refY(x)); tab[i] = tab[i - 1] + D3(prev, p); prev = p; } };
  const uRef = x => { const t = clamp((x - X0) / STEP, 0, nT - 1e-6), i = t | 0; return tab[i] + (tab[i + 1] - tab[i]) * (t - i); };
  const place = (x, y) => { // walk "up" or "down" to the reference staff
    let d = 0, p = P3(x, y); const s = Math.sign(refY(x) - y) || 1;
    for (let i = 0; i < 4000; i++) { const ry = refY(x), left = (ry - y) * s; if (left <= 0) break; const st = Math.min(STEP * 2, left), q = dir(x, y + s * st / 2); x += q * s * st; y += s * st; const n = P3(x, y); d += D3(p, n); p = n; if (left <= STEP * 2) break; }
    return [uRef(x), -s * d];
  };
  // two staves are the same distance apart everywhere: where they look closer, the page is farther away
  if (staves.length > 2) for (let it = 0; it < 3; it++) { const extra = []; for (const c of staves.concat([E.top, E.bottom].filter(Boolean).map(e => e.filter((_, i) => i % 2 === 0).map(p => ({ x: p[0], y: p[1] }))))) if (c !== ref) { const d = c.map(p => place(p.x, p.y)[1]), m = median(d); if (Math.abs(m) < 8) continue; c.forEach((p, i) => { const ry = refY(p.x), y = (p.y + ry) / 2, x = p.x + dir(p.x, (p.y + y) / 2) * (y - p.y), k = clamp(d[i] / m, .7, 1.4); extra.push([x, y, Math.log(size(x, y) * k), Math.min(10, Math.abs(m) / 8)]); }); } learn(extra, 60); }
  ruler();
  const rows = staves.map(c => { const q = c.map(p => place(p.x, p.y)); return { c, u: q.map(a => a[0]), v: c === ref ? 0 : median(q.map(a => a[1])) }; });
  // systems start and end below each other: use that to take out what is left of a slant
  const ends = [0, 1].map(k => { const p = rows.filter(r => len(r.c) > long * .5).map(r => [r.v, k ? r.u[r.u.length - 1] : r.u[0]]); if (p.length < 3) return null; let best = null;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { if (Math.abs(p[j][0] - p[i][0]) < 12) continue; const m = (p[j][1] - p[i][1]) / (p[j][0] - p[i][0]); if (Math.abs(m) > .08) continue; const a = p[i][1] - m * p[i][0], ok = p.filter(q => Math.abs(a + m * q[0] - q[1]) < .9); if (!best || ok.length > best.n) best = { n: ok.length, ok }; }
    if (!best || best.n < Math.max(3, p.length * .5)) return null; const c = robustFit(best.ok.map(q => [1, q[0]]), best.ok.map(q => q[1]), best.ok.map(() => 1), [1e-9, 1e-6], .6); return v => [c[0], c[0] + c[1] * v]; });
  const fix = (u, v) => { const [a, b] = ends; if (a && b) { const [A, a1] = a(v), [C, b1] = b(v); return A + (u - a1) * (C - A) / (b1 - a1); } const e = a || b; if (!e) return u; const [A, a1] = e(v); return u - a1 + A; };
  const put = (x, y) => { const [u, v] = place(x, y); return [fix(u, v), v]; };
  for (const r of rows) r.u = r.u.map(u => fix(u, r.v));
  // how far the page goes
  const line = (get, n) => Array.from({ length: n }, (_, i) => get((i + .5) / n)), edge = {};
  const side = (k, pts, border, i, far) => { let p = pts, val = null;
    if (p) { const z = p.filter((_, j) => j % 2 === 0).map(a => put(a[0], a[1])[i]); val = median(z); const spread = median(z.map(a => Math.abs(a - val))); edge[k] = spread < 5 ? { pts: p, val } : null; }
    if (val === null) { const z = border.map(a => put(a[0], a[1])[i]); val = pct(z, far); }
    return val; };
  let T = side('top', E.top, line(t => [t * w, 0], 12), 1, .3), Bo = side('bottom', E.bottom, line(t => [t * w, h], 12), 1, .7), Le = side('left', E.left, line(t => [0, t * h], 12), 0, .3), Ri = side('right', E.right, line(t => [w, t * h], 12), 0, .7);
  const IN = .35; if (edge.top) T += IN; if (edge.bottom) Bo -= IN; if (edge.left) Le += IN; if (edge.right) Ri -= IN; // just inside the paper
  const W = Ri - Le, H = Bo - T, pts = [], a = (u, v, x, y, k) => { u = (u - Le) / W; v = (v - T) / H; if (u >= -.02 && u <= 1.02 && v >= -.02 && v <= 1.02) pts.push([clamp(u, 0, 1), clamp(v, 0, 1), x, y, k]); };
  for (const r of rows) r.c.forEach((p, i) => { a(r.u[i], r.v, p.x, p.y, 1); const q = dir(p.x, p.y), s = size(p.x, p.y), k = Math.sqrt(1 + p.m * p.m) / (1 - p.m * q || 1); for (const z of [-2, 2]) a(r.u[i], r.v + z, p.x + q * z * s, p.y + z * s, .3); });
  for (const k in edge) if (edge[k]) { // an edge starts and ends in the corners of the page
    const q = edge[k].pts.map(p => put(p[0], p[1])), i = k === 'top' || k === 'bottom' ? 0 : 1, n = q.length - 1, ends = i ? [['top', T, 1], ['bottom', Bo, h]] : [['left', Le, 1], ['right', Ri, w]];
    const near = (o, pt) => edge[o] && Math.min(...edge[o].pts.map(z => Math.hypot(z[0] - pt[0], z[1] - pt[1]))) < F.space * 2, a = q[0][i], b = q[n][i];
    const A = near(ends[0][0], edge[k].pts[0]) ? ends[0][1] - a : 0, C = near(ends[1][0], edge[k].pts[n]) ? ends[1][1] - b : 0;
    q.forEach((z, j) => { const t = (z[i] - a) / (b - a); z[i] += A * (1 - t) ** 2 + C * t * t; }); edge[k].q = q; }
  for (const k in edge) if (edge[k]) for (const [j, p] of edge[k].pts.entries()) { const [u, v] = edge[k].q[j]; if (k === 'top' || k === 'bottom') a(u, edge[k].val, p[0], p[1], .25); else a(edge[k].val, v, p[0], p[1], .25); }
  const X = new Surface(NU, NV).fit(pts.map(p => [p[0], p[1], p[2], p[4]]), .03), Y = new Surface(NU, NV).fit(pts.map(p => [p[0], p[1], p[3], p[4]]), .03);
  const px = pct(all.map(p => p.s), .8);
  return { X, Y, W: W * px, H: H * px, rows, edge, staffPx: px };
}

// keep: also what it saw on the way, and how long each step took (scan-steps.html).
function analyse(pic, max, keep) {
  const t0 = Date.now(), took = {}, time = (k, f) => { const t = Date.now(), r = f(); took[k] = Date.now() - t; return r; };
  const s = time('small', () => shrink(pic, max || 2000)), L = time('light', () => lightMap(s)), light = smoothLight(L), D = time('ink', () => darkness(s, light)), F = time('staves', () => findStaves(D, s.w, s.h)), ups = time('stems', () => uprights(D, s.w, s.h, F)), E = time('edges', () => pageEdges(s, L));
  let m = null, how = 'none';
  if (F.staves.length >= 2) { m = time('surface', () => flatten(s.w, s.h, F, ups, E)); how = 'staves'; }
  if (m && !(m.W > s.w * .3 && m.W < s.w * 3 && m.H > s.h * .3 && m.H < s.h * 3)) m = null;
  if (!m) { m = fromEdges(E, s.w, s.h); how = m ? 'edges' : 'none'; }
  const g = lattice(m || plain(s.w, s.h));
  return { k: s.k, w: s.w, h: s.h, light, how, flat: g, plain: m ? lattice(plain(s.w, s.h)) : g, staves: F.staves.map(c => c.map(p => [p.x, p.y, p.s])), edges: E, space: F.space, ups: ups.length, staffPx: m && m.staffPx, ms: Date.now() - t0, ...(keep && { ink: D, stems: ups, took }) };
}
// The way back as a fine grid: for every place on the flat page, the place in the picture.
function lattice(m) { const nx = 96, ny = 128, x = new Float32Array((nx + 1) * (ny + 1)), y = new Float32Array(x.length); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const o = j * (nx + 1) + i; x[o] = m.X.at(i / nx, j / ny); y[o] = m.Y.at(i / nx, j / ny); } return { nx, ny, x, y, W: m.W, H: m.H }; }

// ---------- corrections by hand ----------
// moves: {cols, rows, dx[], dy[]} in work pixels, one per grid point; smooth in between.
function bend(g, mv) {
  if (!mv || !(mv.dx.some(v => v) || mv.dy.some(v => v))) return g;
  const { cols, rows } = mv, n = { ...g, x: g.x.slice(), y: g.y.slice() };
  const wt = (t, n) => { const k = clamp(Math.floor(t * (n - 1)), 0, n - 2), f = t * (n - 1) - k, r = new Float64Array(n), c = [(-f + 2 * f * f - f ** 3) / 2, (2 - 5 * f * f + 3 * f ** 3) / 2, (f + 4 * f * f - 3 * f ** 3) / 2, (f ** 3 - f * f) / 2]; c.forEach((v, i) => { const j = k - 1 + i; if (j < 0) { r[0] += 2 * v; r[1] -= v; } else if (j >= n) { r[n - 1] += 2 * v; r[n - 2] -= v; } else r[j] += v; }); return r; };
  const A = Array.from({ length: g.nx + 1 }, (_, i) => wt(i / g.nx, cols)), C = Array.from({ length: g.ny + 1 }, (_, j) => wt(j / g.ny, rows));
  for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) { let dx = 0, dy = 0; for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) { const q = A[i][a] * C[j][b], o = b * cols + a; dx += q * mv.dx[o]; dy += q * mv.dy[o]; } const o = j * (g.nx + 1) + i; n.x[o] += dx; n.y[o] += dy; }
  return n;
}

// ---------- drawing ----------
// o: {flat, light, white 0..1, ink 0..1, specks, gray, size: longest side or 0 = full, moves}
function render(pic, a, o) {
  const g = bend(o.flat ? a.flat : a.plain, o.moves), K = a.k; let sc = K * (o.flat ? 1.05 : 1); const cap = o.size || 3600; sc = Math.min(sc, cap / Math.max(g.W, g.H));
  const W = Math.max(1, Math.round(g.W * sc)), H = Math.max(1, Math.round(g.H * sc)), out = new Uint8ClampedArray(W * H * 4), d = pic.data, PW = pic.width, PH = pic.height, { gw, gh, map } = a.light;
  const aa = Math.max(1, Math.min(3, Math.round(K / sc))), ref = new Float32Array(3); // paper colour when only evening out
  const hi = 255 * (.97 - .2 * o.white), lo = 255 * (.02 + .5 * o.ink * .8), gam = 1 + o.ink * .9, lut = new Uint8ClampedArray(1024); for (let i = 0; i < 1024; i++) { const t = clamp((i / 1023 * 290 - lo) / (hi - lo), 0, 1); lut[i] = 255 * Math.pow(t, gam); }
  const rim = {}; if (o.light && o.flat && a.how !== 'none') for (const k in a.edges) if (a.edges[k]) { // table beyond the paper
    const ver = k === 'left' || k === 'right', e = a.edges[k].map(p => ver ? [p[1], p[0]] : p), n = ver ? a.h : a.w, r = new Float32Array(n); let i = 0; for (let t = 0; t < n; t++) { while (i < e.length - 2 && e[i + 1][0] < t) i++; const [x0, y0] = e[i], [x1, y1] = e[i + 1]; r[t] = y0 + (y1 - y0) * (t - x0) / (x1 - x0) + (k === 'top' || k === 'left' ? 2.5 : -2.5); } rim[k] = r; }
  const cornerDark = Object.keys(rim).length ? pct(map.filter((_, i) => i % 3 === 1), .8) * .34 : 0;
  for (let y = 0; y < H; y++) {
    const fy = (y + .5) / H * g.ny, j = Math.min(g.ny - 1, fy | 0), ty = fy - j, o0 = j * (g.nx + 1), o1 = o0 + g.nx + 1;
    for (let x = 0; x < W; x++) {
      const fx = (x + .5) / W * g.nx, i = Math.min(g.nx - 1, fx | 0), tx = fx - i, p = (y * W + x) * 4;
      const a0 = (1 - tx) * (1 - ty), a1 = tx * (1 - ty), a2 = (1 - tx) * ty, a3 = tx * ty;
      const wx = g.x[o0 + i] * a0 + g.x[o0 + i + 1] * a1 + g.x[o1 + i] * a2 + g.x[o1 + i + 1] * a3, wy = g.y[o0 + i] * a0 + g.y[o0 + i + 1] * a1 + g.y[o1 + i] * a2 + g.y[o1 + i + 1] * a3;
      let R = 0, G = 0, Bl = 0; out[p + 3] = 255;
      if (wx < -1 || wy < -1 || wx > a.w + 1 || wy > a.h + 1) { out[p] = out[p + 1] = out[p + 2] = o.light ? 255 : 128; continue; }
      if (cornerDark && Math.min(x, W - x) < W * .06 && Math.min(y, H - y) < H * .05 && map[(clamp(wy / B | 0, 0, gh - 1) * gw + clamp(wx / B | 0, 0, gw - 1)) * 3 + 1] < cornerDark) { out[p] = out[p + 1] = out[p + 2] = 255; continue; }
      const mx = clamp(wx, 0, a.w - 1) | 0, my = clamp(wy, 0, a.h - 1) | 0;
      if ((rim.top && wy < rim.top[mx]) || (rim.bottom && wy > rim.bottom[mx]) || (rim.left && wx < rim.left[my]) || (rim.right && wx > rim.right[my])) { out[p] = out[p + 1] = out[p + 2] = 255; continue; }
      for (let q = 0; q < aa; q++) for (let r = 0; r < aa; r++) {
        const sx = clamp((wx + ((r + .5) / aa - .5) / sc * (aa > 1)) * K - .5, 0, PW - 1.001), sy = clamp((wy + ((q + .5) / aa - .5) / sc * (aa > 1)) * K - .5, 0, PH - 1.001), ix = sx | 0, iy = sy | 0, ux = sx - ix, uy = sy - iy, c = (iy * PW + ix) * 4, e = c + PW * 4, b0 = (1 - ux) * (1 - uy), b1 = ux * (1 - uy), b2 = (1 - ux) * uy, b3 = ux * uy;
        R += d[c] * b0 + d[c + 4] * b1 + d[e] * b2 + d[e + 4] * b3; G += d[c + 1] * b0 + d[c + 5] * b1 + d[e + 1] * b2 + d[e + 5] * b3; Bl += d[c + 2] * b0 + d[c + 6] * b1 + d[e + 2] * b2 + d[e + 6] * b3;
      }
      const n = aa * aa; R /= n; G /= n; Bl /= n;
      if (o.light) {
        const lx = clamp(wx / B - .5, 0, gw - 1.001), ly = clamp(wy / B - .5, 0, gh - 1.001), ix = lx | 0, iy = ly | 0, ux = lx - ix, uy = ly - iy, c = (iy * gw + ix) * 3, e = c + gw * 3, L = k => (map[c + k] * (1 - ux) + map[c + 3 + k] * ux) * (1 - uy) + (map[e + k] * (1 - ux) + map[e + 3 + k] * ux) * uy;
        R = R * 255 / L(0); G = G * 255 / L(1); Bl = Bl * 255 / L(2);
      }
      if (o.gray) R = G = Bl = R * .3 + G * .59 + Bl * .11;
      if (o.light) { const f = 1023 / 290, m = Math.min(R, G, Bl), M = Math.max(R, G, Bl);
        if (M - m < 40) { const z = (R * .3 + G * .59 + Bl * .11), t = lut[Math.min(1023, z * f | 0)]; R = t + (R - z) * .5 * (t < 250); G = t + (G - z) * .5 * (t < 250); Bl = t + (Bl - z) * .5 * (t < 250); }
        else { R = lut[Math.min(1023, R * f | 0)]; G = lut[Math.min(1023, G * f | 0)]; Bl = lut[Math.min(1023, Bl * f | 0)]; } }
      out[p] = R; out[p + 1] = G; out[p + 2] = Bl;
    }
  }
  let gone = 0; if (o.light && o.specks) gone = despeckle(out, W, H, a.space * sc);
  return { data: out, width: W, height: H, gone, grid: g };
}
function despeckle(d, W, H, sp) { // small dots with nothing near them; staccato dots are bigger or close to a note
  const N = W * H, lab = new Int32Array(N), stack = new Int32Array(N), boxes = [null], dark = i => d[i * 4 + 1] < 225 || d[i * 4] < 225;
  for (let i = 0; i < N; i++) if (!lab[i] && dark(i)) { const id = boxes.length, b = { x0: W, y0: H, x1: 0, y1: 0, n: 0 }; let t = 0; stack[t++] = i; lab[i] = id; while (t) { const p = stack[--t], x = p % W, y = (p - x) / W; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Y * W + X; if (!lab[q] && dark(q)) { lab[q] = id; stack[t++] = q; } } } boxes.push(b); }
  const big = sp * .62, r = Math.round(sp * 1.6), small = boxes.map(b => b && Math.max(b.x1 - b.x0, b.y1 - b.y0) + 1 <= big); let gone = 0;
  for (let id = 1; id < boxes.length; id++) { if (!small[id]) continue; const b = boxes[id]; let near = false;
    if (Math.max(b.x1 - b.x0, b.y1 - b.y0) + 1 > sp * .16) for (let y = Math.max(0, b.y0 - r); y <= Math.min(H - 1, b.y1 + r) && !near; y += 2) for (let x = Math.max(0, b.x0 - r); x <= Math.min(W - 1, b.x1 + r); x++) { const l = lab[y * W + x]; if (l && !small[l]) { near = true; break; } }
    if (near) continue; gone++; for (let y = Math.max(0, b.y0 - 1); y <= Math.min(H - 1, b.y1 + 1); y++) for (let x = Math.max(0, b.x0 - 1); x <= Math.min(W - 1, b.x1 + 1); x++) { const p = (y * W + x) * 4; d[p] = d[p + 1] = d[p + 2] = 255; } }
  return gone;
}
root.Scan = { analyse, render, bend };
})(typeof self !== 'undefined' ? self : globalThis);

// ---------- in the app ----------
// This file runs as a worker (src/app/21c-clean.ts). Every message gets one answer with its id.
//   load   {data, width, height}  -> {how, staves, lines, w, h, flat, plain}: what was found; lines: the middle line of each staff
//   steps  {data, width, height}  -> the same plus what each step saw, in pixels of a smaller picture; for scan-steps.html
//   render {o, save}              -> {data, width, height, g, gray}: the page; gray: 16 shades, two dots a byte, when it has no colour
// Grids go to the app with 17 x 17 places as fractions of the picture, and moves by hand come as such fractions.
if (typeof document === 'undefined' && typeof postMessage === 'function') {
  const N = 16, small = (g, a) => { const x = [], y = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const o = j * (g.ny / N) * (g.nx + 1) + i * (g.nx / N); x.push(g.x[o] / a.w); y.push(g.y[o] / a.h); } return { x, y, W: g.W / a.w, H: g.H / a.h }; };
  const shades = (d, w, h) => {
    const row = (w + 1) >> 1, out = new Uint8Array(row * h); let colour = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, r = d[p], g = d[p + 1], b = d[p + 2]; if (Math.max(r, g, b) - Math.min(r, g, b) > 48) colour++;
      out[y * row + (x >> 1)] |= Math.round((r * .3 + g * .59 + b * .11) / 17) << (x & 1 ? 0 : 4);
    }
    return colour > w * h * .0005 ? null : out;
  };
  let pic = null, a = null;
  self.onmessage = ({ data: m }) => {
    try {
      if (m.type === 'load') {
        pic = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height }; a = null; a = Scan.analyse(pic);
        return postMessage({ id: m.id, how: a.how, staves: a.staves.length, lines: a.staves.map(c => c.filter((_, i) => i % Math.ceil(c.length / 24) === 0 || i === c.length - 1).map(p => [p[0] / a.w, p[1] / a.h])), w: a.w, h: a.h, flat: small(a.flat, a), plain: small(a.plain, a) });
      }
      if (m.type === 'steps') {
        pic = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height }; a = null; a = Scan.analyse(pic, 0, true);
        const ink = Uint8Array.from(a.ink, v => 255 - v * 255), { ink: _, ...rest } = a; delete a.ink; return postMessage({ ...rest, id: m.id, ink }, [ink.buffer]);
      }
      const mv = m.o.moves && { ...m.o.moves, dx: m.o.moves.dx.map(v => v * a.w), dy: m.o.moves.dy.map(v => v * a.h) }, o = { ...m.o, moves: mv }, r = Scan.render(pic, a, o), gray = m.save && o.light ? shades(r.data, r.width, r.height) : null;
      postMessage({ id: m.id, data: r.data.buffer, width: r.width, height: r.height, g: small(Scan.bend(o.flat ? a.flat : a.plain, mv), a), gray }, [r.data.buffer, ...(gray ? [gray.buffer] : [])]);
    } catch (x) { postMessage({ id: m.id, error: String(x && x.message || x) }); }
  };
}
