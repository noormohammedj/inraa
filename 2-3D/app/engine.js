// 2-3D engine: reads walls from a 2D plan raster and turns them into clean, exportable geometry.
// Everything runs on the device. No upload, no server.
import * as THREE from 'three';

/* ---------- Raster ---------- */
export function rasterize(src, maxSide = 1100) {
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const s = Math.min(2.5, maxSide / Math.max(sw, sh));
  const w = Math.max(8, Math.round(sw * s)), h = Math.max(8, Math.round(sh * s));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  let colorful = 0, light = 0;
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    if (Math.max(d[j], d[j + 1], d[j + 2]) - Math.min(d[j], d[j + 1], d[j + 2]) > 40) colorful++;
    if (gray[i] > 200) light++;
  }
  // Plans are mostly light paper with little colour. Photos and 3D renders are neither.
  return { w, h, gray, canvas, colorful: colorful / gray.length, light: light / gray.length };
}

function otsu(g) {
  const hist = new Float64Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  const n = g.length; let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, t = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; t = i; }
  }
  return t;
}

/* ---------- Morphology (integral image, O(n) for any radius) ---------- */
function integral(m, w, h) {
  const W = w + 1, I = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += m[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
  }
  return I;
}
function morph(m, w, h, r, erodeMode) {
  if (r <= 0) return m.slice();
  const I = integral(m, w, h), W = w + 1, out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
      out[y * w + x] = erodeMode ? (s === (x1 - x0) * (y1 - y0) ? 1 : 0) : (s > 0 ? 1 : 0);
    }
  }
  return out;
}
export const dilate = (m, w, h, r) => morph(m, w, h, r, false);
export const erode = (m, w, h, r) => morph(m, w, h, r, true);

function components(m, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h), comps = [];
  let id = 0;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    id++; let sp = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack[sp++] = s; lab[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && m[i - w] && !lab[i - w]) { lab[i - w] = id; stack[sp++] = i - w; }
      if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = id; stack[sp++] = i + w; }
    }
    comps.push({ area, x0, y0, x1, y1 });
  }
  return { lab, comps };
}

export function inkMask(r, o) {
  const g = o.invert ? r.gray.map(v => 255 - v) : r.gray;
  const t = Math.min(250, Math.max(8, otsu(g) * o.bias));
  const m = new Uint8Array(r.w * r.h);
  for (let i = 0; i < m.length; i++) m[i] = g[i] < t ? 1 : 0;
  return { m, t };
}

// Wall thickness in px: walls are strokes that keep the same width over a long run, unlike text, hatching or furniture.
// Each row's ink runs are stacked with matching runs in the next rows (and the same for columns); long stacks vote for their width.
export function wallThickness(m, w, h) {
  const votes = new Float64Array(64), minLen = Math.max(8, Math.round(Math.max(w, h) * 0.04));
  const scan = (n, lines, at) => {
    let open = new Map();
    for (let l = 0; l <= lines; l++) {
      const next = new Map();
      if (l < lines) {
        let k = 0;
        while (k < n) {
          if (!at(l, k)) { k++; continue; }
          let e = k; while (e < n && at(l, e)) e++;
          const len = e - k;
          if (len < 64) {
            let best = null;
            for (const d of [0, -1, 1]) { const o = open.get(k + d); if (o && Math.abs(o.len - len) <= 1) { best = o; open.delete(k + d); break; } }
            next.set(k, best ? { len, run: best.run + 1, sum: best.sum + len } : { len, run: 1, sum: len });
          }
          k = e;
        }
      }
      for (const o of open.values()) if (o.run >= minLen) votes[Math.round(o.sum / o.run)] += o.run;
      open = next;
    }
  };
  scan(w, h, (l, k) => m[l * w + k]);
  scan(h, w, (l, k) => m[k * w + l]);
  let total = 0; for (let i = 2; i < 64; i++) total += votes[i];
  if (!total) return 0;
  // 25th percentile: plans often mix thick outer walls with thin partitions; the filter must spare the thin ones.
  let acc = 0; for (let i = 2; i < 64; i++) { acc += votes[i]; if (acc >= total * 0.25) return i; }
  return 0;
}

// Pick the line-filter radius from the drawing itself: remove strokes clearly thinner than the walls.
export function autoClean(r, o) {
  const t = wallThickness(inkMask(r, o).m, r.w, r.h);
  if (!t) return 1;
  return Math.max(1, Math.min(5, Math.floor((t * 0.6 - 1) / 2)));
}

/* ---------- Wall detection ----------
   o.bias   threshold multiplier (lower = only the darkest ink counts as wall)
   o.clean  line filter radius in px; removes strokes thinner than 2r+1 (text, dimensions, hatching)
   o.speck  multiplier on the smallest shape kept
   o.invert for light walls on a dark drawing (blueprints) */
export function detect(r, o) {
  const { w, h } = r, N = w * h;
  let { m, t } = inkMask(r, o);
  const raw = m.slice();
  const wt = wallThickness(m, w, h) || 4; // thin-wall thickness in px
  if (o.clean > 0) m = dilate(erode(m, w, h, o.clean), w, h, o.clean);
  const { lab, comps } = components(m, w, h);
  const maxDim = Math.max(w, h), minArea = Math.max(10, N * 0.00012 * o.speck), minSpan = maxDim * 0.012 * o.speck;
  const keep = new Uint8Array(comps.length + 1);
  comps.forEach((c, k) => {
    const span = Math.max(c.x1 - c.x0, c.y1 - c.y0) + 1;
    const fill = c.area / ((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1));
    const sheet = (c.x1 - c.x0) > w * 0.97 && (c.y1 - c.y0) > h * 0.97 && fill < 0.08; // drawing-sheet border
    keep[k + 1] = c.area >= minArea && span >= minSpan && !sheet ? 1 : 0;
  });
  // Leftovers of text, symbols and furniture: short isolated pieces (under ~1.2 m) and open curves.
  // Solid squares thicker than the walls are columns; pieces on the building's outer edge are outer walls. Both stay.
  const fr = frame(m, keep, lab, w, h), edge = wt * 2;
  comps.forEach((c, k) => {
    if (!keep[k + 1]) return;
    const span = Math.max(c.x1 - c.x0, c.y1 - c.y0) + 1, short = Math.min(c.x1 - c.x0, c.y1 - c.y0) + 1;
    const fill = c.area / ((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1));
    const column = fill > 0.7 && short >= wt * 1.5 && span <= short * 1.6;
    const outer = fr && (c.x0 <= fr.x0 + edge || c.x1 >= fr.x1 - edge || c.y0 <= fr.y0 + edge || c.y1 >= fr.y1 - edge);
    const furniture = fill < 0.22 && span < wt * 8;
    if (!outer && ((span < wt * 6 && !column) || furniture)) keep[k + 1] = 0;
  });

  // Keep the building. Its outer walls are the longest straight runs on the sheet; text, logos and title blocks never are.
  // Anything lying wholly outside the frame of those runs (title block, notes, north arrow) is dropped.
  if (o.focus !== false) {
    const f = fr;
    if (f) {
      const pad = Math.max(4, Math.round(Math.max(f.x1 - f.x0, f.y1 - f.y0) * 0.01));
      comps.forEach((c, k) => {
        if (keep[k + 1] && (c.x1 < f.x0 - pad || c.x0 > f.x1 + pad || c.y1 < f.y0 - pad || c.y0 > f.y1 + pad)) keep[k + 1] = 0;
      });
    }
  }
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1, count = 0;
  for (let i = 0; i < N; i++) {
    const v = keep[lab[i]]; m[i] = v;
    if (v) { const x = i % w, y = (i / w) | 0; count++; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  }
  if (!count) { bx0 = 0; by0 = 0; bx1 = w - 1; by1 = h - 1; }
  return { mask: m, raw, wt, w, h, count, bbox: { x0: bx0, y0: by0, x1: bx1, y1: by1 }, threshold: t };
}

function frame(m, keep, lab, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const lx = Math.round(w * 0.15), ly = Math.round(h * 0.15);
  for (let y = 0; y < h; y++) {
    let k = 0;
    while (k < w) {
      const i = y * w + k; if (!m[i] || !keep[lab[i]]) { k++; continue; }
      let e = k; while (e < w && m[y * w + e] && keep[lab[y * w + e]]) e++;
      if (e - k >= lx) { x0 = Math.min(x0, k); x1 = Math.max(x1, e - 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      k = e;
    }
  }
  for (let x = 0; x < w; x++) {
    let k = 0;
    while (k < h) {
      const i = k * w + x; if (!m[i] || !keep[lab[i]]) { k++; continue; }
      let e = k; while (e < h && m[e * w + x] && keep[lab[e * w + x]]) e++;
      if (e - k >= ly) { y0 = Math.min(y0, k); y1 = Math.max(y1, e - 1); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      k = e;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/* ---------- Plan analysis: scale, rooms, floor, walkable space ---------- */
export function analyse(det, dims) {
  const { w, h, bbox } = det, N = w * h;
  const bw = bbox.x1 - bbox.x0 + 1, bh = bbox.y1 - bbox.y0 + 1;
  const sx = dims.width / bw, sz = dims.depth / bh, cell = (sx + sz) / 2;
  const cx = (bbox.x0 + bbox.x1 + 1) / 2, cy = (bbox.y0 + bbox.y1 + 1) / 2;

  // Openings: gaps in straight wall runs up to ~1.7 m. Thin lines drawn across a gap mark a window.
  const { doors, windows, patch } = openings(det, cell);
  const mask = det.mask.slice();
  for (let i = 0; i < N; i++) mask[i] |= patch[i];
  const closed = new Uint8Array(N);
  for (let i = 0; i < N; i++) closed[i] = mask[i] | doors[i] | windows[i];

  // Footprint: the area inside the outer walls. Bridge openings up to ~3 m (gates, garage and porch fronts)
  // by closing the outline, flood the outside, then shrink the closing back.
  const R = Math.max(1, Math.round(1.5 / cell));
  const big = dilate(closed, w, h, R);
  const outside = new Uint8Array(N), stack = new Int32Array(N); let sp = 0;
  const push = i => { if (!big[i] && !outside[i]) { outside[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < N - w) push(i + w);
  }
  const filled = new Uint8Array(N);
  for (let i = 0; i < N; i++) filled[i] = outside[i] ? 0 : 1;
  const shrunk = erode(filled, w, h, R);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < bbox.x0 || x > bbox.x1 || y < bbox.y0 || y > bbox.y1) shrunk[y * w + x] = 0;
  let interior = new Uint8Array(N), innerCells = 0;
  for (let i = 0; i < N; i++) { interior[i] = shrunk[i] && !mask[i] && !windows[i] ? 1 : 0; innerCells += interior[i]; }
  for (let i = 0; i < N; i++) outside[i] = shrunk[i] || closed[i] ? 0 : 1;
  const enclosed = innerCells > bw * bh * 0.3;
  const foot = new Uint8Array(N);
  if (enclosed) { for (let i = 0; i < N; i++) foot[i] = interior[i] | closed[i]; }
  else {
    // Open drawing (no closed outline): use the bounding box as the building pad.
    for (let y = bbox.y0; y <= bbox.y1; y++) for (let x = bbox.x0; x <= bbox.x1; x++) foot[y * w + x] = 1;
    interior = new Uint8Array(N);
    for (let i = 0; i < N; i++) interior[i] = foot[i] && !mask[i] && !windows[i] ? 1 : 0;
  }
  const roomMin = 2 / (sx * sz), rm = new Uint8Array(N);
  for (let i = 0; i < N; i++) rm[i] = interior[i] && !doors[i] ? 1 : 0;
  const rooms = enclosed ? components(rm, w, h).comps.filter(c => c.area >= roomMin).length : 0;
  let footCells = 0, carpetCells = 0;
  for (let i = 0; i < N; i++) { footCells += foot[i]; carpetCells += interior[i]; }

  const dist = chamfer(interior, w, h); // in px, distance to nearest wall or outside
  return {
    wall: mask, doors, windows, foot, interior, dist, w, h, sx, sz, cx, cy, cell, rooms, enclosed, doorCount: countParts(doors, w, h, cell), windowCount: countParts(windows, w, h, cell),
    width: dims.width, depth: dims.depth, closeR: R * cell, outside,
    builtUp: footCells * sx * sz, carpet: carpetCells * sx * sz,
  };
}

function countParts(m, w, h, cell) { return components(m, w, h).comps.filter(c => c.area * cell * cell > 0.02).length; }

// 1D closing along rows (horiz) or columns: dilate then erode with a line of radius r.
function line1D(m, w, h, r, horiz, erodeMode) {
  const out = new Uint8Array(w * h), n = horiz ? w : h, lines = horiz ? h : w, pre = new Int32Array(n + 1);
  const at = horiz ? (l, k) => l * w + k : (l, k) => k * w + l;
  for (let l = 0; l < lines; l++) {
    for (let k = 0; k < n; k++) pre[k + 1] = pre[k] + m[at(l, k)];
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - r), b = Math.min(n, k + r + 1), s = pre[b] - pre[a];
      out[at(l, k)] = erodeMode ? (s === b - a ? 1 : 0) : (s > 0 ? 1 : 0);
    }
  }
  return out;
}
// Cells filled by a 1D closing that form a band no thicker than a wall (rejects the space between two parallel walls).
function gapFill(mask, w, h, r, maxT, horiz) {
  const c = line1D(line1D(mask, w, h, r, horiz, false), w, h, r, horiz, true);
  const f = new Uint8Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = c[i] && !mask[i] ? 1 : 0;
  const out = new Uint8Array(w * h);
  // measure the run of filled cells across the wall (perpendicular to the closing direction)
  const n = horiz ? h : w, lines = horiz ? w : h, at = horiz ? (l, k) => k * w + l : (l, k) => l * w + k;
  for (let l = 0; l < lines; l++) {
    let k = 0;
    while (k < n) {
      if (!f[at(l, k)]) { k++; continue; }
      let e = k; while (e < n && f[at(l, e)]) e++;
      if (e - k <= maxT) for (let j = k; j < e; j++) out[at(l, j)] = 1;
      k = e;
    }
  }
  return out;
}
function openings(det, cell) {
  const { mask, raw, w, h } = det, N = w * h;
  const r = Math.max(2, Math.round(0.85 / cell)), maxT = Math.max(3, Math.round(0.5 / cell));
  // Free-standing columns and piers are not wall ends: leave them out so they are not bridged to nearby walls.
  const cc = components(mask, w, h), minSpan = 1.2 / cell, walls = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const c = cc.lab[i] && cc.comps[cc.lab[i] - 1]; walls[i] = c && Math.max(c.x1 - c.x0, c.y1 - c.y0) + 1 >= minSpan ? 1 : 0; }
  const a = gapFill(walls, w, h, r, maxT, true), b = gapFill(walls, w, h, r, maxT, false);
  const O = new Uint8Array(N);
  for (let i = 0; i < N; i++) O[i] = (a[i] | b[i]) && !mask[i] ? 1 : 0;
  const { lab, comps } = components(O, w, h);
  const ink = new Int32Array(comps.length + 1);
  for (let i = 0; i < N; i++) if (lab[i] && raw[i]) ink[lab[i]]++;
  const doors = new Uint8Array(N), windows = new Uint8Array(N), patch = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const L = lab[i]; if (!L) continue;
    const c = comps[L - 1];
    const len = Math.max(c.x1 - c.x0, c.y1 - c.y0) * cell;
    if (len < 0.55 || len > 2.0) { patch[i] = 1; continue; } // a crack, or a seam along a wall: not an opening, treat as wall
    if (ink[L] / c.area > 0.08) windows[i] = 1; else doors[i] = 1;
  }
  return { doors, windows, patch };
}

function chamfer(free, w, h) {
  const d = new Float32Array(w * h), INF = 1e9, D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = free[i] ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); }
    else v = Math.min(v, 1);
    if (x === 0 || x === w - 1) v = Math.min(v, 1);
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x > 0) v = Math.min(v, d[i + w - 1] + D); }
    else v = Math.min(v, 1);
    d[i] = v;
  }
  return d;
}

/* ---------- Walkthrough route: visit each room's centre, in order, through the doors ---------- */
export function planTour(an) {
  const { w, h, dist, cell, sx, sz, cx, cy } = an, N = w * h;
  const clear = 0.32 / cell, minRoom = 0.8 / cell, nms = 3.2 / cell;
  const cand = [];
  const step = Math.max(1, Math.round(0.1 / cell));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const v = dist[y * w + x]; if (v >= minRoom) cand.push([v, x, y]); }
  cand.sort((a, b) => b[0] - a[0]);
  const picks = [];
  for (const c of cand) {
    if (picks.length >= 10) break;
    if (picks.every(p => Math.hypot(p[1] - c[1], p[2] - c[2]) > Math.max(nms, (p[0] + c[0]) * 0.9))) picks.push(c);
  }
  if (!picks.length) return null;

  // Start in the largest room (the main living space) and visit every room reachable from it.
  let cur = picks[0];
  const left = picks.filter(p => p !== cur);
  const route = [[cur[1], cur[2]]];
  const prev = new Int32Array(N), seen = new Uint8Array(N), q = new Int32Array(N);
  const DX = [1, -1, 0, 0, 1, -1, 1, -1], DY = [0, 0, 1, -1, 1, 1, -1, -1];
  while (left.length) {
    seen.fill(0); let qh = 0, qt = 0; const s = cur[2] * w + cur[1];
    q[qt++] = s; seen[s] = 1; prev[s] = -1;
    const want = new Map(left.map(p => [p[2] * w + p[1], p]));
    let hit = -1;
    while (qh < qt) {
      const i = q[qh++];
      if (want.has(i)) { hit = i; break; }
      const x = i % w, y = (i / w) | 0;
      for (let k = 0; k < 8; k++) {
        const jx = x + DX[k], jy = y + DY[k];
        if (jx < 0 || jy < 0 || jx >= w || jy >= h) continue;
        const j = jy * w + jx;
        if (seen[j] || dist[j] < clear) continue;
        seen[j] = 1; prev[j] = i; q[qt++] = j;
      }
    }
    if (hit < 0) break;
    const seg = []; for (let i = hit; i !== -1; i = prev[i]) seg.push([i % w, (i / w) | 0]);
    seg.reverse();
    route.push(...simplify(seg.slice(1), dist, w, clear));
    cur = want.get(hit); left.splice(left.indexOf(cur), 1);
  }
  const pts = [];
  for (const [x, y] of route) {
    const p = new THREE.Vector3((x + 0.5 - cx) * sx, 0, (y + 0.5 - cy) * sz);
    if (!pts.length || pts[pts.length - 1].distanceTo(p) > 0.4) pts.push(p);
  }
  if (pts.length < 2) {
    const c = pts[0] || new THREE.Vector3();
    const r = Math.max(0.6, picks[0][0] * cell * 0.5);
    for (let k = 0; k <= 8; k++) pts.push(new THREE.Vector3(c.x + Math.cos(k / 8 * Math.PI * 2) * r, 0, c.z + Math.sin(k / 8 * Math.PI * 2) * r));
  }
  return { points: pts, rooms: picks.length };
}

function simplify(seg, dist, w, clear) {
  if (seg.length < 3) return seg;
  const out = []; let i = 0;
  const sight = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let k = 1; k < n; k++) {
      const x = Math.round(a[0] + (b[0] - a[0]) * k / n), y = Math.round(a[1] + (b[1] - a[1]) * k / n);
      if (dist[y * w + x] < clear * 1.15) return false;
    }
    return true;
  };
  while (i < seg.length - 1) {
    let j = i + 1;
    while (j + 1 < seg.length && sight(seg[i], seg[j + 1])) j++;
    out.push(seg[j]); i = j;
  }
  return out;
}

/* ---------- Geometry: extrude a mask into a watertight solid with only exposed faces ---------- */
function rects(mask, w, h) {
  const used = new Uint8Array(w * h), out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i] || used[i]) continue;
    let x2 = x; while (x2 < w && mask[y * w + x2] && !used[y * w + x2]) x2++;
    let y2 = y + 1;
    grow: while (y2 < h) { for (let k = x; k < x2; k++) { const j = y2 * w + k; if (!mask[j] || used[j]) break grow; } y2++; }
    for (let yy = y; yy < y2; yy++) for (let k = x; k < x2; k++) used[yy * w + k] = 1;
    out.push([x, y, x2 - x, y2 - y]);
  }
  return out;
}

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; }
  quad(a, b, c, d, n, uva, uvb, uvc, uvd) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
    const tri = flip ? [[a, uva], [c, uvc], [b, uvb], [a, uva], [d, uvd], [c, uvc]] : [[a, uva], [b, uvb], [c, uvc], [a, uva], [c, uvc], [d, uvd]];
    for (const [v, t] of tri) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(t[0], t[1]); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

export function extrude(mask, an, y0, y1) {
  const { w, h, sx, sz, cx, cy } = an;
  const X = x => (x - cx) * sx, Z = y => (y - cy) * sz;
  const top = new Builder(), bottom = new Builder(), side = new Builder();
  for (const [x, y, rw, rh] of rects(mask, w, h)) {
    const x0 = X(x), x1 = X(x + rw), z0 = Z(y), z1 = Z(y + rh);
    top.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], [x0, -z0], [x1, -z0], [x1, -z1], [x0, -z1]);
    bottom.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [x0, z0], [x1, z0], [x1, z1], [x0, z1]);
  }
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0);
  // Faces between rows (normals along ±Z)
  for (let yb = 0; yb <= h; yb++) {
    let x = 0;
    while (x < w) {
      const s = at(x, yb - 1) - at(x, yb);
      if (!s) { x++; continue; }
      let x2 = x + 1; while (x2 < w && at(x2, yb - 1) - at(x2, yb) === s) x2++;
      const z = Z(yb), a = X(x), b = X(x2);
      side.quad([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [0, 0, s], [a, y0], [b, y0], [b, y1], [a, y1]);
      x = x2;
    }
  }
  // Faces between columns (normals along ±X)
  for (let xb = 0; xb <= w; xb++) {
    let y = 0;
    while (y < h) {
      const s = at(xb - 1, y) - at(xb, y);
      if (!s) { y++; continue; }
      let y2 = y + 1; while (y2 < h && at(xb - 1, y2) - at(xb, y2) === s) y2++;
      const xw = X(xb), a = Z(y), b = Z(y2);
      side.quad([xw, y0, a], [xw, y0, b], [xw, y1, b], [xw, y1, a], [s, 0, 0], [a, y0], [b, y0], [b, y1], [a, y1]);
      y = y2;
    }
  }
  return { top: top.geometry(), side: side.geometry(), bottom: bottom.geometry() };
}
