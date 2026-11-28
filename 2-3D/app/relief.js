// 2-3D carving: turns a picture into a wood-carving relief.
// 1. An AI depth model (Depth Anything V2, runs in the browser) estimates what is near and far.
// 2. That depth is compressed into a shallow bas-relief and combined with the picture's fine detail.
// 3. The relief is laid onto a panel of real size (optional moulded border), as a mesh and a 16-bit heightmap.
import * as THREE from 'three';
import { zlibSync } from 'three/addons/libs/fflate.module.js';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODEL = 'onnx-community/depth-anything-v2-small';
let depthPipe = null;

/* ---------- AI depth ---------- */
export async function estimateDepth(canvas, onProgress, onDetail, opts = {}) {
  if (!depthPipe) {
    const { pipeline, env } = await import(TJS);
    env.allowLocalModels = false;
    const gpu = !!navigator.gpu;
    const files = {};
    const progress = p => {
      if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; }
      const v = Object.values(files), loaded = v.reduce((a, b) => a + b[0], 0), total = v.reduce((a, b) => a + b[1], 0);
      if (total) onProgress?.(loaded / total);
    };
    try {
      depthPipe = await pipeline('depth-estimation', MODEL, { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp16' : 'q8', progress_callback: progress });
    } catch (e) {
      if (!gpu) throw e;
      depthPipe = await pipeline('depth-estimation', MODEL, { device: 'wasm', dtype: 'q8', progress_callback: progress });
    }
  }
  const { RawImage } = await import(TJS);
  const run = async c => {
    const d = (await depthPipe(RawImage.fromCanvas(c))).depth, n = d.width * d.height, ch = d.channels || 1, f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = d.data[i * ch] / 255;
    return { w: d.width, h: d.height, data: f };
  };
  const global = await run(canvas);
  if (opts.tiles === false) return global;
  // Multi-crop depth: in a full picture a small figure is seen as one flat cut-out. Close-up crops let the model
  // see faces, arms and heads as real forms. Their local shape is blended in with feathered seams.
  const W = canvas.width, H = canvas.height, T = Math.round(Math.min(W, H) * .34), step = Math.round(T * .55);
  const xs = [], ys = [];
  for (let x = 0; ; x += step) { xs.push(Math.min(x, W - T)); if (x + T >= W) break; }
  for (let y = 0; ; y += step) { ys.push(Math.min(y, H - T)); if (y + T >= H) break; }
  const acc = new Float32Array(W * H), wsum = new Float32Array(W * H), tile = document.createElement('canvas');
  tile.width = tile.height = T;
  const tx = tile.getContext('2d', { willReadFrequently: true });
  let done = 0; const total = xs.length * ys.length;
  for (const y0 of ys) for (const x0 of xs) {
    tx.drawImage(canvas, x0, y0, T, T, 0, 0, T, T);
    let t = await run(tile);
    if (t.w !== T) t = resample(t, T, T);
    const lo = percentile(t.data, .02), hi = percentile(t.data, .98), bt = blur(t, T * .1);
    for (let y = 0; y < T; y++) {
      const wy = Math.sin(Math.PI * (y + .5) / T);
      for (let x = 0; x < T; x++) {
        const wgt = wy * Math.sin(Math.PI * (x + .5) / T) + 1e-3, i = y * T + x, g = (y0 + y) * W + x0 + x;
        acc[g] += wgt * (t.data[i] - bt.data[i]) / Math.max(.05, hi - lo); wsum[g] += wgt;
      }
    }
    onDetail?.(++done / total);
  }
  const detail = new Float32Array(W * H);
  for (let i = 0; i < detail.length; i++) detail[i] = wsum[i] ? acc[i] / wsum[i] : 0;
  return { ...resample(global, W, H), detail };
}

/* ---------- small image helpers on Float32 grids ---------- */
export function luminance(canvas) {
  const x = canvas.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = canvas;
  const d = x.getImageData(0, 0, w, h).data, f = new Float32Array(w * h);
  for (let i = 0, j = 0; i < f.length; i++, j += 4) f[i] = (d[j] * .2126 + d[j + 1] * .7152 + d[j + 2] * .0722) / 255;
  return { w, h, data: f };
}
// separable box blur, run 3 times ~ gaussian
export function blur(g, r) {
  r = Math.max(0, Math.round(r)); if (!r) return { ...g, data: g.data.slice() };
  const { w, h } = g; let a = g.data.slice(), b = new Float32Array(w * h);
  const pass = (src, dst, len, lines, at) => {
    for (let l = 0; l < lines; l++) {
      let s = 0; const k = 2 * r + 1;
      for (let i = -r; i <= r; i++) s += src[at(l, Math.min(len - 1, Math.max(0, i)))];
      for (let i = 0; i < len; i++) {
        dst[at(l, i)] = s / k;
        s += src[at(l, Math.min(len - 1, i + r + 1))] - src[at(l, Math.max(0, i - r))];
      }
    }
  };
  for (let it = 0; it < 3; it++) {
    pass(a, b, w, h, (l, i) => l * w + i);
    pass(b, a, h, w, (l, i) => i * w + l);
  }
  return { w, h, data: a };
}
export function resample(g, W, H) {
  const out = new Float32Array(W * H), { w, h, data } = g;
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1.001, Math.max(0, (y + .5) * h / H - .5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1.001, Math.max(0, (x + .5) * w / W - .5)), x0 = fx | 0, tx = fx - x0, i = y0 * w + x0;
      out[y * W + x] = (data[i] * (1 - tx) + data[i + 1] * tx) * (1 - ty) + (data[i + w] * (1 - tx) + data[i + w + 1] * tx) * ty;
    }
  }
  return { w: W, h: H, data: out };
}
function percentile(arr, p) {
  const s = Float32Array.from(arr.length > 200000 ? arr.filter((_, i) => i % Math.ceil(arr.length / 200000) === 0) : arr).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

/* ---------- relief from depth + picture ----------
   o.form      0..1  how much of the AI depth shapes the carving (vs surface detail)
   o.detail    0..1  strength of fine surface detail (feathers, scales, leaves)
   o.ground    0..1  how flat the far background is kept (sky, distant hills)
   o.smooth    0..3  final smoothing, for cleaner tool paths
   o.invert    carve inward (intaglio) instead of raised */
export function relief(depth, lum, o) {
  const { w, h } = lum, n = w * h, size = Math.max(w, h);
  // 1. depth at the picture's full resolution, snapped to the picture's own edges (guided filter),
  //    so crowns, hands and feathers keep crisp outlines instead of the model's soft low-res edges
  const up = depth.w === w && depth.h === h ? depth : resample(depth, w, h);
  const D = guided(lum, up, Math.max(2, Math.round(size * .003)), 2e-3);
  const lo = percentile(D.data, .02), hi = percentile(D.data, .995);
  const d = new Float32Array(n), fg = new Float32Array(n);
  const g0 = .08 + o.ground * .5; // depth treated as background ground (sky, distant hills)
  for (let i = 0; i < n; i++) {
    const v = Math.min(1, Math.max(0, (D.data[i] - lo) / Math.max(1e-6, hi - lo)));
    d[i] = v;
    const t = Math.min(1, Math.max(0, (v - g0) / .18)); fg[i] = t * t * (3 - 2 * t); // subjects = 1, background = 0
  }
  // 2. the shape source: AI depth (what is in front) plus the picture's shading (the shape within each surface;
  //    in a lit picture, light-to-dark across a face or a body is its form)
  const Lb = blur(lum, size * .03), src = new Float32Array(n);
  const det = depth.detail ? (depth.w === w && depth.h === h ? depth.detail : resample({ w: depth.w, h: depth.h, data: depth.detail }, w, h).data) : null;
  for (let i = 0; i < n; i++) src[i] = d[i] + (det ? .9 * o.form * det[i] * (.25 + .75 * fg[i]) : 0) + .35 * o.detail * (lum.data[i] - Lb.data[i]) * (.3 + .7 * fg[i]);
  // 3. bas-relief by multi-scale compression: split into fine-to-coarse layers, squeeze the big steps
  //    (silhouette cliffs, depth jumps) and keep fine and medium variation (faces, ornaments, feathers) at full strength
  const k = size / 1000, radii = [.7, 1.5, 3, 6, 12, 24, 48].map(r => Math.max(.5, r * k));
  const weights = [.3, .65, .95, 1.1, 1.1, .9 * o.form + .1, .65 * o.form + .05];
  let prev = { w, h, data: src };
  const out = new Float32Array(n);
  for (let b = 0; b < radii.length; b++) {
    const next = blur({ w, h, data: src }, radii[b]);
    const band = new Float32Array(n);
    for (let i = 0; i < n; i++) band[i] = prev.data[i] - next.data[i];
    const A = percentile(band.map(Math.abs), .97) || 1e-6;
    for (let i = 0; i < n; i++) {
      const v = band[i] / A, c = Math.sign(v) * Math.pow(Math.min(4, Math.abs(v)), .55);
      out[i] += weights[b] * c * (v < 0 ? .8 : 1);
    }
    prev = next;
  }
  // the remaining large-scale depth, strongly compressed; background kept low
  for (let i = 0; i < n; i++) {
    const v = out[i] * .13 * (.3 + .7 * fg[i]) + .75 * prev.data[i];
    out[i] = o.invert ? -v : v;
  }
  const p0 = percentile(out, .003), p1 = percentile(out, .998);
  for (let i = 0; i < n; i++) out[i] = Math.min(1, Math.max(0, (out[i] - p0) / Math.max(1e-6, p1 - p0)));
  return o.smooth > 0 ? blur({ w, h, data: out }, o.smooth * .6) : { w, h, data: out };
}

// single-pass box mean (for the guided filter)
function boxMean(g, r) {
  const { w, h, data } = g, a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, c = 0; for (let x = 0; x < Math.min(w, r + 1); x++) { s += data[y * w + x]; c++; }
    for (let x = 0; x < w; x++) { a[y * w + x] = s / c; const ad = x + r + 1, rm = x - r; if (ad < w) { s += data[y * w + ad]; c++; } if (rm >= 0) { s -= data[y * w + rm]; c--; } } }
  for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let y = 0; y < Math.min(h, r + 1); y++) { s += a[y * w + x]; c++; }
    for (let y = 0; y < h; y++) { b[y * w + x] = s / c; const ad = y + r + 1, rm = y - r; if (ad < h) { s += a[ad * w + x]; c++; } if (rm >= 0) { s -= a[rm * w + x]; c--; } } }
  return { w, h, data: b };
}
// guided filter (He et al.): transfers the guide image's edges onto p
function guided(I, p, r, eps) {
  const n = I.w * I.h, Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) { Ip[i] = I.data[i] * p.data[i]; II[i] = I.data[i] * I.data[i]; }
  const mI = boxMean(I, r), mp = boxMean(p, r), mIp = boxMean({ ...I, data: Ip }, r), mII = boxMean({ ...I, data: II }, r);
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cov = mIp.data[i] - mI.data[i] * mp.data[i], vr = mII.data[i] - mI.data[i] * mI.data[i];
    A[i] = cov / (vr + eps); B[i] = mp.data[i] - A[i] * mI.data[i];
  }
  const mA = boxMean({ ...I, data: A }, r), mB = boxMean({ ...I, data: B }, r), q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = mA.data[i] * I.data[i] + mB.data[i];
  return { w: I.w, h: I.h, data: q };
}

/* ---------- panel layout: picture relief placed on a panel with an optional moulded border ----------
   p: { width, height, depth, base, border } in metres; fit: 'fit' | 'fill' | 'stretch'
   returns a height grid (0..1 of relief depth) at the requested resolution, plus where the picture sits */
export function composePanel(rel, srcAspect, p, fit, cols) {
  const rows = Math.max(2, Math.round(cols * p.height / p.width));
  const g = new Float32Array(cols * rows);
  const bx = p.border / p.width * cols, by = p.border / p.height * rows;
  const fx0 = bx + (p.border ? cols * .006 : 0), fy0 = by + (p.border ? rows * .012 : 0);
  const fw = cols - 2 * fx0, fh = rows - 2 * fy0, fieldAspect = (fw * p.width / cols) / (fh * p.height / rows);
  let px0 = fx0, py0 = fy0, pw = fw, ph = fh, sx0 = 0, sy0 = 0, sw = 1, sh = 1;
  if (fit === 'fit') {
    if (srcAspect > fieldAspect) { ph = fw * (p.width / cols) / srcAspect / (p.height / rows); py0 = fy0 + (fh - ph) / 2; }
    else { pw = fh * (p.height / rows) * srcAspect / (p.width / cols); px0 = fx0 + (fw - pw) / 2; }
  } else if (fit === 'fill') {
    if (srcAspect > fieldAspect) { sw = fieldAspect / srcAspect; sx0 = (1 - sw) / 2; }
    else { sh = srcAspect / fieldAspect; sy0 = (1 - sh) / 2; }
  }
  // moulding profile across the border: outer flat rim, cove, inner bead
  const mould = t => { // t: 0 at outer edge .. 1 at inner edge
    if (t < .18) return .78;
    if (t < .62) { const u = (t - .18) / .44; return .78 - .38 * Math.sin(u * Math.PI / 2); }
    const u = (t - .62) / .38; return .4 + .3 * Math.sin(u * Math.PI);
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let v = 0;
    const dx = Math.min(x + .5, cols - x - .5) / Math.max(1e-6, bx), dy = Math.min(y + .5, rows - y - .5) / Math.max(1e-6, by);
    const t = Math.min(dx, dy);
    if (p.border && t < 1) v = mould(t);
    else {
      const u = (x + .5 - px0) / pw, w2 = (y + .5 - py0) / ph;
      if (u >= 0 && u <= 1 && w2 >= 0 && w2 <= 1) {
        const sx = (sx0 + u * sw) * (rel.w - 1), sy = (sy0 + w2 * sh) * (rel.h - 1);
        const ix = Math.min(rel.w - 2, sx | 0), iy = Math.min(rel.h - 2, sy | 0), tx = sx - ix, ty = sy - iy, i = iy * rel.w + ix;
        v = (rel.data[i] * (1 - tx) + rel.data[i + 1] * tx) * (1 - ty) + (rel.data[i + rel.w] * (1 - tx) + rel.data[i + rel.w + 1] * tx) * ty;
        // soften the picture's own edge into the ground so the cutter has no cliff
        const e = Math.min(u, 1 - u, w2, 1 - w2) * Math.min(pw, ph);
        if (fit === 'fit' && e < 6) v *= e / 6;
      }
    }
    g[y * cols + x] = v;
  }
  return { cols, rows, data: g, picture: { x: px0 / cols, y: py0 / rows, w: pw / cols, h: ph / rows } };
}

/* ---------- mesh: carved top surface on a solid backing board (watertight) ----------
   Built standing up: X = width, Y = height, Z = out of the wall. Units: metres. */
export function panelGeometry(grid, p) {
  const { cols, rows, data } = grid, W = p.width, H = p.height, T = p.base, Dp = p.depth;
  const nx = cols, ny = rows, pos = [], uv = [], idx = [], col = [];
  // stain gathers in the recesses of an oiled carving: deeper ground and crevices are a little darker
  const cav = blur({ w: nx, h: ny, data }, Math.max(2, nx * .006)).data;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const X = (x / (nx - 1) - .5) * W, Y = (.5 - y / (ny - 1)) * H, v = data[y * nx + x];
    pos.push(X, Y, T + v * Dp); uv.push(x / (nx - 1), 1 - y / (ny - 1));
    const c = Math.min(1.05, Math.max(.5, .74 + .26 * v + 3 * (v - cav[y * nx + x])));
    col.push(c, c, c);
  }
  for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const a = y * nx + x, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // sides and back
  const ring = [];
  for (let x = 0; x < nx; x++) ring.push(x);
  for (let y = 1; y < ny; y++) ring.push(y * nx + nx - 1);
  for (let x = nx - 2; x >= 0; x--) ring.push((ny - 1) * nx + x);
  for (let y = ny - 2; y > 0; y--) ring.push(y * nx);
  const base0 = pos.length / 3;
  for (const i of ring) { pos.push(pos[i * 3], pos[i * 3 + 1], 0); uv.push(uv[i * 2], uv[i * 2 + 1]); col.push(.85, .85, .85); }
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length], a2 = base0 + k, b2 = base0 + (k + 1) % ring.length;
    idx.push(a, b, a2, b, b2, a2);
  }
  const back = pos.length / 3;
  pos.push(-W / 2, H / 2, 0, W / 2, H / 2, 0, W / 2, -H / 2, 0, -W / 2, -H / 2, 0); uv.push(0, 1, 1, 1, 1, 0, 0, 0); col.push(.8, .8, .8, .8, .8, .8, .8, .8, .8, .8, .8, .8);
  idx.push(back, back + 1, back + 2, back, back + 2, back + 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

/* ---------- detail normal map: the fine relief the preview mesh is too coarse to hold ----------
   Built from the full-resolution panel grid minus its smoothed version, so it only adds what the mesh lacks. */
export function detailNormalMap(grid, p, meshCols) {
  const { cols: w, rows: h, data } = grid, sm = blur({ w, h, data }, Math.max(1, .7 * w / meshCols)).data;
  const sx = p.width / w, sy = p.height / h, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), D = p.depth;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const at = (xx, yy) => { const j = Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx)); return (data[j] - sm[j]) * D; };
    const dx = (at(i + 1, y) - at(i - 1, y)) / (2 * sx), dy = (at(i, y - 1) - at(i, y + 1)) / (2 * sy);
    const n = Math.hypot(dx, dy, 1), o = (y * w + i) * 4;
    im.data[o] = (-dx / n * .5 + .5) * 255; im.data[o + 1] = (-dy / n * .5 + .5) * 255; im.data[o + 2] = (1 / n * .5 + .5) * 255; im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/* ---------- 16-bit grayscale PNG (white = highest), the format CNC relief software imports ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function heightmapPNG16(grid) {
  const { cols: w, rows: h, data } = grid;
  const raw = new Uint8Array(h * (1 + w * 2));
  for (let y = 0; y < h; y++) {
    const o = y * (1 + w * 2); raw[o] = 0;
    for (let x = 0; x < w; x++) { const v = Math.round(Math.min(1, Math.max(0, data[y * w + x])) * 65535); raw[o + 1 + x * 2] = v >> 8; raw[o + 2 + x * 2] = v & 255; }
  }
  const chunk = (type, body) => {
    const out = new Uint8Array(12 + body.length), dv = new DataView(out.buffer);
    dv.setUint32(0, body.length); out.set([...type].map(c => c.charCodeAt(0)), 4); out.set(body, 8);
    dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length))); return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr.set([16, 0, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))];
  return new Blob(parts, { type: 'image/png' });
}

// 8-bit preview canvas of a grid
export function gridCanvas(grid) {
  const { cols: w, rows: h, data } = grid.cols ? grid : { cols: grid.w, rows: grid.h, data: grid.data };
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = Math.round(Math.min(1, Math.max(0, data[i])) * 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); return c;
}
