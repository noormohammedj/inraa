// 2-3D Plots: layout plan → plots, roads and parks → 3D site, area statement, renders and a drone-style film.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { rasterize, detect } from './engine.js';
import { analyseLayout, buildSite, drawLayoutSample, MATS } from './layout.js';
import { access, paywall } from './pay.js';
import { price, inr } from './config.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const FT = .3048, BG = 0xeee8dc, ease = t => .5 - Math.cos(Math.PI * t) / 2;
const S = { name: '', raster: null, det: null, prev: null, show: 'found', step: 0, unit: 'ft', sample: false, mode: 'free', opts: { bias: 1, speck: 1 }, outputs: new Map() };
let stage = null, cancelled = false;
const view = v => { document.body.dataset.view = v; $$('.view').forEach(el => (el.hidden = el.dataset.for !== v)); scrollTo(0, 0); };
const busy = t => { $('#busy').hidden = !t; if (t) $('#busyT').textContent = t; };
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------- upload ---------- */
const fileIn = $('#file');
$$('[data-pick]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); fileIn.click(); }));
$('#drop').addEventListener('click', e => { if (!e.target.closest('button')) fileIn.click(); });
$('#drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } });
fileIn.addEventListener('change', () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) openFile(f); });
['dragenter', 'dragover'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (document.body.dataset.view === 'home') $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !e.relatedTarget) $('#drop').classList.remove('over'); }));
addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f && document.body.dataset.view === 'home') openFile(f); });
$('#sampleBtn').addEventListener('click', e => { e.stopPropagation(); start(drawLayoutSample(), 'Sample layout · 42 plots', true, 420); });
$('[data-new]').addEventListener('click', () => { if (stage?.rec) stage.rec.ms = 1; cancelled = true; view('home'); });

async function openFile(file) {
  busy('Reading the layout'); await tick();
  try {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    let src;
    if (pdf) {
      const B = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/', pdfjs = await import(B + 'pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = B + 'pdf.worker.min.mjs';
      const page = await (await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise).getPage(1), v = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 2400 / Math.max(v.width, v.height) });
      src = document.createElement('canvas'); src.width = Math.round(vp.width); src.height = Math.round(vp.height);
      const x = src.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, src.width, src.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
    } else {
      src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This file could not be read as an image. Try a JPG, PNG or PDF.')); i.src = URL.createObjectURL(file); });
    }
    start(src, file.name.replace(/\.[^.]+$/, ''), false);
  } catch (err) { busy(false); alert(err.message); }
}
function start(src, name, sample, widthFt) {
  busy('Finding plots and roads');
  Object.assign(S, { name, sample, step: 0, raster: rasterize(src, 1400) });
  runDetect();
  S.unit = 'ft'; $$('input[name="unit"]').forEach(r => (r.checked = r.value === 'ft')); units();
  F.w.value = widthFt || ''; F.lock.checked = true; syncDepth();
  $('#picName').textContent = name; showStep(); view('wiz'); busy(false);
}

/* ---------- detection preview ---------- */
function runDetect() {
  S.det = detect(S.raster, { bias: S.opts.bias, clean: 0, speck: S.opts.speck, invert: false });
  S.prev = analyseLayout(S.det, { width: 1, depth: 1 });
  const st = S.prev.stats;
  $('#aiStatus').textContent = st.plots ? `${st.plots} plots found${S.prev.masks.road.some(v => v) ? ', with roads' : ''}${st.park ? ' and open space' : ''}.` : 'No plots found yet. Raise ink darkness in “Fine-tune line detection”.';
  draw();
}
function draw() {
  const { canvas, w, h } = S.raster, cv = $('#picCv'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d');
  if (S.show === 'drawing') { x.drawImage(canvas, 0, 0); return; }
  x.globalAlpha = .35; x.drawImage(canvas, 0, 0); x.globalAlpha = 1;
  const im = x.getImageData(0, 0, w, h), d = im.data, m = S.prev.masks;
  for (let i = 0; i < w * h; i++) {
    const c = m.plotA[i] ? [217, 197, 159] : m.plotB[i] ? [196, 172, 128] : m.road[i] ? [92, 92, 96] : m.park[i] ? [127, 163, 92] : m.line[i] ? [30, 30, 30] : null;
    if (c) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; }
  }
  x.putImageData(im, 0, 0);
  x.fillStyle = 'rgba(40,28,10,.9)'; x.textAlign = 'center'; x.textBaseline = 'middle';
  // plot numbers at their centroids (the preview analysis used a unit site size, so convert back to pixels)
  const { sx, sz, cx, cy } = S.prev;
  for (const p of S.prev.plots) { x.font = `600 ${Math.max(9, Math.sqrt(p.area / (sx * sz)) * .3)}px sans-serif`; x.fillText(p.no, p.x / sx + cx, p.z / sz + cy); }
}
$$('[data-show]').forEach(b => b.addEventListener('click', () => { S.show = b.dataset.show; $$('[data-show]').forEach(o => o.setAttribute('aria-selected', String(o === b))); draw(); }));
for (const [k, id] of [['bias', '#tBias'], ['speck', '#tSpeck']]) {
  const el = $(id), out = () => (el.nextElementSibling.textContent = (+el.value).toFixed(2)); out();
  let t; el.addEventListener('input', () => { S.opts[k] = +el.value; out(); clearTimeout(t); t = setTimeout(runDetect, 80); });
}

/* ---------- questions ---------- */
const F = { w: $('#sW'), d: $('#sD'), lock: $('#sLock') };
const ratio = () => { if (!S.det) return 1; const b = S.det.bbox; return (b.y1 - b.y0 + 1) / (b.x1 - b.x0 + 1); };
const r1 = v => Math.round(v * 10) / 10;
function syncDepth() { if (F.lock.checked && +F.w.value > 0) F.d.value = r1(+F.w.value * ratio()); }
function units() { $$('[data-u]').forEach(e => (e.textContent = S.unit === 'ft' ? 'ft' : 'm')); }
F.w.addEventListener('input', syncDepth); F.d.addEventListener('input', () => (F.lock.checked = false)); F.lock.addEventListener('change', syncDepth);
$$('input[name="unit"]').forEach(r => r.addEventListener('change', () => {
  if (r.value === S.unit) return; const k = r.value === 'm' ? FT : 1 / FT;
  for (const el of [F.w, F.d]) if (el.value) el.value = Math.round(el.value * k * 100) / 100;
  S.unit = r.value; units();
}));
function showStep() {
  $$('.q').forEach(q => (q.hidden = +q.dataset.q !== S.step));
  $$('.q-prog i').forEach((i, k) => i.classList.toggle('on', k <= S.step));
  $('#qBack').textContent = S.step ? 'Back' : 'Change layout';
  $('#qNext').textContent = S.step === 3 ? 'Build 3D site' : 'Next';
}
$('#qForm').addEventListener('submit', e => {
  e.preventDefault();
  if (S.step === 0) {
    if (!(+F.w.value > 0 && +F.d.value > 0)) { $('#qErr').textContent = 'Enter the site width and depth.'; return; }
    if (!S.prev.stats.plots) { $('#qErr').textContent = 'No plots were found. Open “Fine-tune line detection” and raise ink darkness.'; return; }
    $('#qErr').textContent = '';
  }
  if (S.step < 3) { S.step++; showStep(); return; }
  build();
});
$('#qBack').addEventListener('click', () => { if (!S.step) return view('home'); S.step--; showStep(); });

/* ---------- the 3D site ---------- */
class SiteStage {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; host.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(BG);
    s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .5;
    this.camera = new THREE.PerspectiveCamera(40, 1, .3, 8000);
    this.controls = new OrbitControls(this.camera, r.domElement); this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI * .48;
    s.add(new THREE.HemisphereLight(0xfff8ee, 0xb9ad96, .8));
    const sun = this.sun = new THREE.DirectionalLight(0xfff0db, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; s.add(sun, sun.target);
    new ResizeObserver(() => this.fit()).observe(host); this.fit();
    r.setAnimationLoop(() => this.tick());
  }
  fit() { if (this.rec) return; const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  build(L, opts) {
    if (this.site) { this.scene.remove(this.site, this.ground); this.site.traverse(o => o.geometry?.dispose()); }
    this.L = L; this.site = buildSite(L, opts); this.scene.add(this.site);
    const size = this.size = Math.max(L.width, L.depth);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(size * 6, 96), MATS.ground); this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = -.02; this.ground.receiveShadow = true;
    this.scene.add(this.ground); this.scene.fog = new THREE.Fog(BG, size * 2.2, size * 5);
    const sh = this.sun.shadow.camera, e = size * .75; Object.assign(sh, { left: -e, right: e, top: e, bottom: -e, near: 1, far: size * 5 }); sh.updateProjectionMatrix();
    this.sun.position.set(-size * .7, size * 1.3, size * .9);
    this.setMode('aerial', true);
  }
  pose(ang, el, rad) { return new THREE.Vector3(Math.sin(ang) * Math.cos(el) * rad, Math.sin(el) * rad, Math.cos(ang) * Math.cos(el) * rad); }
  // a viewpoint standing on a road near the middle, looking along it
  streetPose() {
    const { masks, w, h, sx, sz, cx, cy } = this.L; let best = null, bd = Infinity;
    for (let i = 0; i < w * h; i += 3) if (masks.road[i]) { const x = i % w, y = (i / w) | 0, d = (x - cx) ** 2 + (y - cy) ** 2; if (d < bd) { bd = d; best = [x, y]; } }
    if (!best) return { pos: this.pose(-.5, .1, this.size * .4), target: new THREE.Vector3() };
    const [x, y] = best, X = (x - cx) * sx, Z = (y - cy) * sz;
    let dir = [1, 0], run = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let k = 1; while (masks.road[(y + dy * k) * w + x + dx * k]) k++; if (k > run) { run = k; dir = [dx, dy]; } }
    return { pos: new THREE.Vector3(X - dir[0] * 4, 1.7, Z - dir[1] * 4), target: new THREE.Vector3(X + dir[0] * 40, 1.4, Z + dir[1] * 40) };
  }
  setMode(m, instant) {
    const p = m === 'top' ? { pos: new THREE.Vector3(.01, this.size * 1.25, .02), target: new THREE.Vector3() } : m === 'street' ? this.streetPose() : { pos: this.pose(-.6, .66, this.size * 1.2), target: new THREE.Vector3() };
    if (instant) { this.camera.position.copy(p.pos); this.controls.target.copy(p.target); this.controls.update(); return; }
    this.tween = { from: this.camera.position.clone(), fromT: this.controls.target.clone(), to: p.pos, toT: p.target, t0: performance.now() };
  }
  tick() {
    if (this.rec) { const t = Math.min(1, (performance.now() - this.rec.t0) / this.rec.ms); this.rec.path(t); this.rec.progress?.(t); this.renderer.render(this.scene, this.camera); if (t >= 1 && !this.rec.ending) { this.rec.ending = true; setTimeout(() => this.rec.stop(), 250); } return; }
    if (this.tween) { const tw = this.tween, t = Math.min(1, (performance.now() - tw.t0) / 900), e = ease(t); this.camera.position.lerpVectors(tw.from, tw.to, e); this.controls.target.lerpVectors(tw.fromT, tw.toT, e); this.camera.lookAt(this.controls.target); if (t >= 1) this.tween = null; }
    else this.controls.update();
    if (this.site) this.renderer.render(this.scene, this.camera);
  }
  async renders() {
    const r = this.renderer, cam = this.camera, prev = cam.position.clone(), prevT = this.controls.target.clone(), out = [];
    this.rec = { t0: 0, ms: 1, path: () => {}, stop: () => {}, ending: true };
    r.setPixelRatio(1); r.setSize(2400, 1350, false); cam.aspect = 16 / 9; cam.updateProjectionMatrix();
    const st = this.streetPose();
    for (const [label, pos, tgt] of [['Aerial', this.pose(-.6, .6, this.size * .85), new THREE.Vector3()], ['Aerial 2', this.pose(2.4, .5, this.size * .85), new THREE.Vector3()], ['Top', new THREE.Vector3(.01, this.size * 1.1, .02), new THREE.Vector3()], ['Street', st.pos, st.target]]) {
      cam.position.copy(pos); cam.lookAt(tgt); r.render(this.scene, cam);
      out.push({ label, blob: await new Promise(res => r.domElement.toBlob(res, 'image/png')) });
    }
    this.rec = null; cam.position.copy(prev); this.controls.target.copy(prevT); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.fit();
    return out;
  }
  record(progress) {
    const list = [['video/mp4;codecs=avc1.640028', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];
    const type = window.MediaRecorder && list.find(([m]) => MediaRecorder.isTypeSupported(m));
    if (!type) return Promise.reject(new Error('This browser cannot record video. Use Chrome, Edge or Safari.'));
    return new Promise((resolve, reject) => {
      const el = this.renderer.domElement, cam = this.camera, prev = cam.position.clone();
      this.renderer.setPixelRatio(1); this.renderer.setSize(1920, 1080, false); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); el.classList.add('rec');
      const stream = el.captureStream(30), chunks = []; let mr;
      try { mr = new MediaRecorder(stream, { mimeType: type[0], videoBitsPerSecond: 14e6 }); } catch (e) { return reject(e); }
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = () => { stream.getTracks().forEach(t => t.stop()); this.rec = null; el.classList.remove('rec'); cam.position.copy(prev); this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.fit(); this.controls.update(); resolve({ blob: new Blob(chunks, { type: type[0].split(';')[0] }), ext: type[1] }); };
      const S0 = this.size;
      this.rec = { t0: performance.now(), ms: 16000, progress, stop: () => mr.state !== 'inactive' && mr.stop(), path: t => { const e = ease(t); cam.position.copy(this.pose(-1 + t * Math.PI * 1.6, .85 - .5 * e, S0 * (1.05 - .45 * e))); cam.lookAt(0, 0, 0); } };
      mr.start(500);
    });
  }
  async exportFile(kind) {
    const g = this.site.clone(true); g.updateMatrixWorld(true);
    if (kind === 'glb') return new Blob([await new GLTFExporter().parseAsync(g, { binary: true })], { type: 'model/gltf-binary' });
    return new Blob([new OBJExporter().parse(g)], { type: 'text/plain' });
  }
}

/* ---------- build ---------- */
const LABEL = { png: ['Renders', 'Aerial, top and street views'], csv: ['Area statement', 'Every plot with its area'], glb: ['GLB', 'Metres'], obj: ['OBJ', 'Metres'], film: ['Drone film', '16 s, 1920 × 1080'] };
const ITEMS = ['3D site as GLB and OBJ, in metres', 'Aerial, top and street renders', 'Area statement for every plot (CSV)', '1080p drone-style film', 'Everything in one zip'];
const slug = () => S.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'layout';
const sqft = m2 => Math.round(m2 / (FT * FT)).toLocaleString('en-IN') + ' sq ft', pct = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%';

async function build() {
  if (S.sample) S.mode = 'sample';
  else if (S.paidFor === S.raster) S.mode = 'paid';
  else if (S.freeFor === S.raster) S.mode = 'free';
  else if (!access.freeUsed()) { S.mode = 'free'; S.freeFor = S.raster; access.useFree(S.name); }
  else {
    const id = await paywall({ module: 'plot', name: S.name, reason: 'Your free project has been used', title: 'Download your 3D site', items: ITEMS });
    if (!id) return; access.recordPaid(S.name, id, 'plot'); S.paidFor = S.raster; S.mode = 'paid';
  }
  const k = S.unit === 'ft' ? FT : 1, dims = { width: +F.w.value * k, depth: +F.d.value * k };
  busy('Building the site'); await tick();
  const L = S.L = analyseLayout(S.det, dims);
  view('studio');
  if (!stage) stage = new SiteStage($('#stage'));
  stage.build(L, { numbers: $('#oNum').checked, trees: $('#oTrees').checked, wallH: $('#oWall').checked ? 6 * FT : 0 });
  $('#stName').textContent = S.name;
  const st = L.stats;
  $('#stats').innerHTML = [[st.plots, 'Plots'], [sqft(st.plotArea), 'Saleable area'], [pct(st.plotArea, st.site), 'Saleable'], [pct(st.road, st.site), 'Roads'], [pct(st.park, st.site), 'Open space'], [sqft(st.avgPlot), 'Average plot']]
    .map(([v, l]) => `<div><dt>${v}</dt><dd>${l}</dd></div>`).join('');
  setMode('aerial'); busy(false);
  const files = [...$$('input[name="file"]:checked').map(i => i.value), ...($('input[name="film"]:checked').value === 'yes' ? ['film'] : [])];
  S.outputs.clear(); cancelled = false;
  $('#outs').innerHTML = files.map(f => `<li data-k="${f}"><b>${LABEL[f][0]}</b><small>${LABEL[f][1]}</small><span class="act"><span class="st">Waiting</span></span></li>`).join('');
  $('#zipBtn').disabled = true; lockUi();
  for (const f of files) {
    if (cancelled) return;
    status(f, f === 'film' ? 'Filming' : 'Making', true); await tick();
    try {
      if (f === 'png') { const shots = await stage.renders(); ready(f, shots.map(s => ({ name: `${slug()}-${s.label.toLowerCase().replace(/\s+/g, '-')}.png`, blob: s.blob }))); }
      else if (f === 'csv') ready(f, [{ name: `${slug()}-area-statement.csv`, blob: csv(L) }]);
      else if (f === 'film') { recUi(true); const res = await stage.record(t => ($('#recP').style.width = (t * 100).toFixed(1) + '%')); recUi(false); if (cancelled) return; ready(f, [{ name: `${slug()}-drone-film.${res.ext}`, blob: res.blob }]); }
      else ready(f, [{ name: `${slug()}.${f}`, blob: await stage.exportFile(f) }]);
    } catch (err) { recUi(false); console.error(err); status(f, err.message || 'Failed', false, true); }
  }
  $('#zipBtn').disabled = !S.outputs.size;
}
function csv(L) {
  const f = m2 => (m2 / (FT * FT)).toFixed(0), m = m2 => m2.toFixed(1);
  const rows = [['Plot', 'Area (sq ft)', 'Area (m²)'], ...L.plots.map(p => [p.no, f(p.area), m(p.area)]), [], ['Total plots', f(L.stats.plotArea), m(L.stats.plotArea)], ['Roads', f(L.stats.road), m(L.stats.road)], ['Open space', f(L.stats.park), m(L.stats.park)], ['Site (inside boundary)', f(L.stats.site), m(L.stats.site)], [], ['Areas are measured from the drawing, scaled to the site size entered. Check against the approved layout before use.']];
  return new Blob(['﻿' + rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' });
}
function setMode(m) { stage.setMode(m); $$('[data-mode]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === m))); }
$$('[data-mode]').forEach(b => b.addEventListener('click', () => !stage?.rec && setMode(b.dataset.mode)));

/* ---------- outputs and access ---------- */
const paid = () => S.mode === 'paid';
function act(k, html) { const li = $(`#outs li[data-k="${k}"] .act`); if (li) li.innerHTML = html; }
function status(k, t, spin, err) { act(k, `<span class="st${spin ? ' spin' : ''}${err ? ' err' : ''}">${t}</span>`); }
function ready(k, items) {
  S.outputs.set(k, items);
  if (!paid()) {
    const film = /\.(mp4|webm)$/.test(items[0].name);
    act(k, film ? '<button class="btn dl" type="button">Play</button>' : '<span class="lock">Locked</span>');
    if (film) $(`#outs li[data-k="${k}"] .dl`).onclick = () => playFilm(items[0].blob);
    return;
  }
  if (items.length === 1) act(k, `<a class="btn dl" href="${URL.createObjectURL(items[0].blob)}" download="${items[0].name}">Download</a>`);
  else { act(k, '<button class="btn dl" type="button">Download</button>'); $(`#outs li[data-k="${k}"] .dl`).onclick = () => items.forEach((it, i) => setTimeout(() => save(it.blob, it.name), i * 250)); }
}
function lockUi() {
  const z = $('#zipBtn'), note = $('#freeNote');
  z.textContent = paid() ? 'Download all' : S.mode === 'sample' ? 'Use your own layout' : `Unlock downloads · ${inr(price('plot'))}`;
  note.hidden = paid();
  note.innerHTML = S.mode === 'sample' ? 'This is the sample layout. Upload <b>your own layout</b> to get your free 3D view.'
    : `This is your <b>free project</b>: fly around it and play the film here. Downloads are <b>${inr(price('plot'))}</b> for this layout.`;
}
async function unlock() {
  const id = await paywall({ module: 'plot', name: S.name, reason: 'Unlock downloads', title: 'Download your 3D site', items: ITEMS });
  if (!id) return; access.recordPaid(S.name, id, 'plot'); S.paidFor = S.raster; S.mode = 'paid';
  for (const [k, items] of S.outputs) ready(k, items); lockUi();
}
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function playFilm(blob) { const v = $('#filmV'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(blob); $('#filmDlg').showModal(); v.play().catch(() => {}); }
$('#filmX').addEventListener('click', () => $('#filmDlg').close());
$('#filmDlg').addEventListener('close', () => $('#filmV').pause());
$('#filmV').setAttribute('controlsList', 'nodownload noplaybackrate');
$('#filmV').addEventListener('contextmenu', e => e.preventDefault());
$('#zipBtn').addEventListener('click', async () => {
  if (S.mode === 'sample') return fileIn.click();
  if (!paid()) return unlock();
  const files = {};
  for (const items of S.outputs.values()) for (const it of items) files[it.name] = [new Uint8Array(await it.blob.arrayBuffer()), { level: /\.(png|mp4|webm|glb)$/.test(it.name) ? 0 : 6 }];
  files['README.txt'] = new TextEncoder().encode(`${S.name}\nMade with 2-3D Plots. Models are in metres, Y up.\nAreas are measured from the drawing; check against the approved layout.\n`);
  save(new Blob([zipSync(files)], { type: 'application/zip' }), `${slug()}-2-3d-site.zip`);
});
function recUi(on) { $('#recbar').hidden = !on; if (on) { $('#recT').textContent = 'Recording drone film'; $('#recP').style.width = '0'; document.body.dataset.rec = ''; } else delete document.body.dataset.rec; }
$('#recX').addEventListener('click', () => { if (stage?.rec) stage.rec.ms = 1; });

if (new URLSearchParams(location.search).has('sample')) $('#sampleBtn').click();
