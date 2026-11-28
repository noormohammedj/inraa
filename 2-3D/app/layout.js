// 2-3D Plots: reads a plotted-layout drawing (plot lines, roads, parks) and builds a 3D site.
// Plots, roads and open spaces are the enclosed spaces between the drawn lines, sorted by shape:
// plots are compact rectangles of similar size, roads are one long branching space, parks are large compact spaces.
import * as THREE from 'three';
import { extrude } from './engine.js';

function label(mask, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h), comps = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || lab[s]) continue;
    const id = comps.length + 1; let sp = 0, area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0, edge = false;
    stack[sp++] = s; lab[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0; area++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && mask[j] && !lab[j]) { lab[j] = id; stack[sp++] = j; }
    }
    comps.push({ id, area, x0, y0, x1, y1, cx: sx / area, cy: sy / area, edge });
  }
  return { lab, comps };
}

// det: output of engine.detect (lines as a mask). dims: { width, depth } of the site in metres.
export function analyseLayout(det, dims) {
  const { mask, w, h, bbox } = det, N = w * h;
  const bw = bbox.x1 - bbox.x0 + 1, bh = bbox.y1 - bbox.y0 + 1;
  const sx = dims.width / bw, sz = dims.depth / bh, cx = (bbox.x0 + bbox.x1 + 1) / 2, cy = (bbox.y0 + bbox.y1 + 1) / 2;
  const free = new Uint8Array(N);
  for (let i = 0; i < N; i++) free[i] = mask[i] ? 0 : 1;
  const { lab, comps } = label(free, w, h);
  const inside = comps.filter(c => !c.edge);
  // typical plot size: median of the compact, rectangular spaces
  const rect = c => c.area / ((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1));
  const compact = inside.filter(c => rect(c) > .78).map(c => c.area).sort((a, b) => a - b);
  const M = compact.length ? compact[Math.floor(compact.length / 2)] : 1;
  const kind = new Uint8Array(comps.length + 1); // 0 none, 1 plot, 2 road, 3 open space
  const plots = [];
  for (const c of inside) {
    const r = rect(c);
    if (c.area < M * .18) continue;                       // tiny: symbols, hatch, label boxes
    if (r < .6 && c.area > M * 2) kind[c.id] = 2;          // long branching space: roads
    else if (c.area > M * 3) kind[c.id] = 3;               // large compact space: park, amenity
    else { kind[c.id] = 1; plots.push(c); }
  }
  // number plots in reading order (top to bottom in rows, left to right)
  const rowH = Math.sqrt(M) * .6;
  plots.sort((a, b) => (Math.abs(a.cy - b.cy) < rowH ? a.cx - b.cx : a.cy - b.cy));
  plots.forEach((p, i) => (p.no = i + 1));
  // tiny spaces (tree symbols, labels) take the kind of the space around them
  const N8 = [1, -1, w, -w];
  for (const c of inside) {
    if (kind[c.id] || c.area >= M * .18) continue;
    const i0 = c.y0 * w + c.x0; // walk outward from the bbox corner to find the surrounding space
    for (let d = 1; d < 40 && !kind[c.id]; d++) for (const o of N8) { const j = i0 + o * d; if (j > 0 && j < N && lab[j] && lab[j] !== c.id && kind[lab[j]]) { kind[c.id] = kind[lab[j]] === 1 ? 0 : kind[lab[j]]; break; } }
  }
  const masks = { plotA: new Uint8Array(N), plotB: new Uint8Array(N), road: new Uint8Array(N), park: new Uint8Array(N), line: mask, site: new Uint8Array(N) };
  const plotNo = new Map(plots.map(p => [p.id, p.no]));
  for (let i = 0; i < N; i++) {
    const k = kind[lab[i]];
    if (k === 1) (plotNo.get(lab[i]) % 2 ? masks.plotA : masks.plotB)[i] = 1;
    else if (k === 2) masks.road[i] = 1;
    else if (k === 3) masks.park[i] = 1;
    masks.site[i] = (k || mask[i]) ? 1 : 0;
  }
  // lines enclosed by a park (tree symbols) become park, not kerbs
  const line = mask.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (line[i] && (masks.park[i - 1] || masks.park[i + 1]) && (masks.park[i - w] || masks.park[i + w])) { line[i] = 0; masks.park[i] = 1; }
  }
  masks.line = line;
  // outer boundary: lines touching the outside space become the compound wall
  const outsideIds = new Set(comps.filter(c => c.edge).map(c => c.id));
  const wall = new Uint8Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!mask[i]) continue;
    for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (!mask[j] && outsideIds.has(lab[j])) { wall[i] = 1; break; }
  }
  // thicken the wall band inward through connected line pixels (a drawn boundary is often a double or thick line)
  masks.wall = wall;
  const A = (m) => { let n = 0; for (let i = 0; i < N; i++) n += m[i]; return n * sx * sz; };
  const plotArea = A(masks.plotA) + A(masks.plotB), road = A(masks.road), park = A(masks.park), site = A(masks.site);
  return {
    w, h, sx, sz, cx, cy, masks, width: dims.width, depth: dims.depth,
    plots: plots.map(p => ({ no: p.no, x: (p.cx + .5 - cx) * sx, z: (p.cy + .5 - cy) * sz, area: p.area * sx * sz })),
    stats: { plots: plots.length, plotArea, road, park, site, avgPlot: plots.length ? plotArea / plots.length : 0 },
  };
}

// trees for parks and along the roads, on a jittered grid
function treeSpots(L, spacingM) {
  const { w, h, sx, sz, cx, cy, masks } = L, step = Math.max(2, Math.round(spacingM / ((sx + sz) / 2)));
  let seed = 5; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  const out = [];
  for (let y = step; y < h - step; y += step) for (let x = step; x < w - step; x += step) {
    const jx = Math.round(x + (rnd() - .5) * step * .6), jy = Math.round(y + (rnd() - .5) * step * .6), i = jy * w + jx;
    if (masks.park[i]) out.push([(jx - cx) * sx, (jy - cy) * sz, .8 + rnd() * .5]);
  }
  return out;
}

const mat = (color, rough = .9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
export const MATS = {
  road: mat(0x3a3a3c, .95), kerb: mat(0xe9e4da, .9), plotA: mat(0xd9c59f, 1), plotB: mat(0xcbb48a, 1),
  park: mat(0x7fa35c, 1), wall: mat(0xf1ebe0, .9), leaf: mat(0x4f7a3a, .9), trunk: mat(0x6b4a2f, .9), ground: mat(0xe3dccd, 1),
};

// builds the site as a Three.js group (metres, Y up). opts: { wallH, trees, numbers }
export function buildSite(L, opts) {
  const g = new THREE.Group(); g.name = 'Plotted layout';
  const an = { w: L.w, h: L.h, sx: L.sx, sz: L.sz, cx: L.cx, cy: L.cy };
  const add = (m, y0, y1, material, name) => {
    const e = extrude(m, an, y0, y1);
    for (const [part, geo] of Object.entries(e)) {
      if (!geo.attributes.position.count) continue;
      const mesh = new THREE.Mesh(geo, material); mesh.name = `${name} ${part}`; mesh.castShadow = y1 > .2; mesh.receiveShadow = true; g.add(mesh);
    }
  };
  add(L.masks.road, 0, .06, MATS.road, 'Roads');
  add(L.masks.plotA, 0, .14, MATS.plotA, 'Plots');
  add(L.masks.plotB, 0, .14, MATS.plotB, 'Plots');
  add(L.masks.park, 0, .12, MATS.park, 'Park');
  const kerb = L.masks.line.map((v, i) => (v && !L.masks.wall[i] ? 1 : 0));
  add(kerb, 0, .3, MATS.kerb, 'Plot boundaries');
  if (opts.wallH > 0) add(L.masks.wall, 0, opts.wallH, MATS.wall, 'Compound wall');
  if (opts.trees) {
    const spots = treeSpots(L, 7);
    if (spots.length) {
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .18, 2.2, 6), MATS.trunk, spots.length);
      const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 1), MATS.leaf, spots.length);
      const m4 = new THREE.Matrix4();
      spots.forEach(([x, z, s], i) => {
        trunk.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 1.1 * s + .12, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
        crown.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 3 * s + .12, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 1.1, s)));
      });
      trunk.castShadow = crown.castShadow = true; trunk.name = 'Tree trunks'; crown.name = 'Tree crowns';
      g.add(trunk, crown);
    }
  }
  if (opts.numbers && L.plots.length) g.add(numbersPlane(L));
  return g;
}

// all plot numbers drawn onto one transparent texture lying on the plots
function numbersPlane(L) {
  const W = L.width, D = L.depth, scale = Math.min(4096 / W, 4096 / D), c = document.createElement('canvas');
  c.width = Math.round(W * scale); c.height = Math.round(D * scale);
  const x = c.getContext('2d'), size = Math.sqrt(L.stats.avgPlot) * scale * .32;
  x.font = `700 ${Math.max(10, size)}px Helvetica, Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = 'rgba(60,44,20,.85)';
  for (const p of L.plots) x.fillText(String(p.no), (p.x + W / 2) * scale, (p.z + D / 2) * scale);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .145; m.name = 'Plot numbers'; m.renderOrder = 3;
  return m;
}

// A drafted sample layout: 420 ft × 300 ft, 30 ft roads, 42 plots and a park.
export function drawLayoutSample() {
  const S = 3, M = 90, c = document.createElement('canvas'); c.width = 420 * S + M * 2; c.height = 300 * S + M * 2 + 40;
  const x = c.getContext('2d'), X = f => M + f * S;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = '#151515'; x.lineCap = 'square';
  const rect = (a, b, w, h, lw = 2) => { x.lineWidth = lw; x.strokeRect(X(a), X(b), w * S, h * S); };
  rect(0, 0, 420, 300, 5); // site boundary
  const rows = (x0, y0, w, h, n) => { const pw = w / n; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) rect(x0 + i * pw, y0 + r * h / 2, pw, h / 2); };
  rows(0, 0, 195, 135, 6); rows(225, 0, 195, 135, 6); rows(90, 165, 105, 135, 3); rows(225, 165, 195, 135, 6);
  rect(0, 165, 90, 135); // park
  // labels
  x.fillStyle = '#333'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let n = 0;
  const num = (x0, y0, w, h, k) => { const pw = w / k; for (let r = 0; r < 2; r++) for (let i = 0; i < k; i++) { x.font = '400 15px Helvetica, Arial'; x.fillText(String(++n), X(x0 + (i + .5) * pw), X(y0 + (r + .5) * h / 2)); } };
  num(0, 0, 195, 135, 6); num(225, 0, 195, 135, 6); num(90, 165, 105, 135, 3); num(225, 165, 195, 135, 6);
  x.font = '600 18px Helvetica, Arial'; x.fillText('PARK', X(45), X(232));
  x.font = '400 14px Helvetica, Arial'; x.fillText("30' WIDE ROAD", X(110), X(150)); x.fillText("30' WIDE ROAD", X(320), X(150));
  x.save(); x.translate(X(210), X(75)); x.rotate(-Math.PI / 2); x.fillText("30' WIDE ROAD", 0, 0); x.restore();
  x.lineWidth = 1.2; for (const [a, b] of [[25, 200], [60, 210], [30, 260], [70, 270], [45, 290]]) { x.beginPath(); x.arc(X(a), X(b), 9, 0, 6.3); x.stroke(); }
  x.fillStyle = '#555'; x.textAlign = 'left'; x.font = '400 14px Helvetica, Arial'; x.fillText("LAYOUT PLAN   420' x 300'   42 PLOTS", X(0), c.height - 30);
  return c;
}
