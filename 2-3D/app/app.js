// 2-3D app: upload → four questions → build → outputs.
import { rasterize, detect, analyse, planTour, autoClean } from './engine.js';
import { Studio } from './studio.js';
import { drawSample, SAMPLE } from './sample.js';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { access, paywall } from './pay.js';
import { price, inr } from './config.js';
import { PLANS, drawPlan as drawSamplePlan } from './plans.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const FT = 0.3048;
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/';

const S = {
  name: '', raster: null, det: null,
  opts: { bias: 1, clean: 1, speck: 1, invert: false },
  unit: 'ft', step: 0, show: 'walls',
  outputs: new Map(), // key -> { name, blob }
  sample: false,      // built-in sample plan: view only, never uses the free plan
  mode: 'free',       // 'sample' | 'free' | 'paid'
  paidFor: null,      // raster of the plan already paid for in this visit
};
let studio = null;

/* ---------- Views ---------- */
function view(v) {
  document.body.dataset.view = v;
  $$('.view').forEach(el => (el.hidden = el.dataset.for !== v));
  window.scrollTo(0, 0);
}
const busy = (t) => { $('#busy').hidden = !t; if (t) $('#busyT').textContent = t; };
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------- Upload ---------- */
const fileIn = $('#file');
$$('[data-pick]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); fileIn.click(); }));
$('#drop').addEventListener('click', e => { if (!e.target.closest('button')) fileIn.click(); });
$('#drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } });
fileIn.addEventListener('change', () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) openFile(f); });
['dragenter', 'dragover'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (document.body.dataset.view === 'home') $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !e.relatedTarget) $('#drop').classList.remove('over'); }));
addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f && document.body.dataset.view === 'home') openFile(f); });
$('#sampleBtn').addEventListener('click', e => { e.stopPropagation(); startWizard(drawSample(), SAMPLE.name, SAMPLE); });
$('[data-new]').addEventListener('click', () => { if (studio?.rec) studio.cancelRecording(); cancelled = true; view('home'); });

async function openFile(file) {
  try {
    busy('Reading the plan'); await tick();
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const src = isPdf ? await pdfToCanvas(file) : await fileToImage(file);
    startWizard(src, file.name.replace(/\.[^.]+$/, ''));
  } catch (err) {
    busy(false); alert(err.message || 'This file could not be opened.');
  }
}
function fileToImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('This file could not be read as an image. Try a JPG, PNG or PDF.'));
    im.src = url;
  });
}
async function pdfToCanvas(file) {
  const pdfjs = await import(PDFJS + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await doc.getPage(1), v = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 2400 / Math.max(v.width, v.height) });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return c;
}

/* ---------- Questions ---------- */
const F = { w: $('#fW'), d: $('#fD'), h: $('#fH'), p: $('#fP'), lock: $('#fLock') };
const ratio = () => { if (!S.det) return 1; const b = S.det.bbox; return (b.y1 - b.y0 + 1) / (b.x1 - b.x0 + 1); };
const round = v => Math.round(v * 10) / 10;

function startWizard(src, name, preset) {
  busy('Finding the walls');
  S.name = name || 'Untitled plan';
  S.raster = rasterize(src);
  S.sample = !!preset;
  S.opts = { bias: 1, clean: 1, speck: 1, invert: false };
  S.opts.clean = autoClean(S.raster, S.opts);
  syncTune(); runDetect();
  S.unit = preset?.unit || 'ft';
  $$('input[name="unit"]').forEach(r => (r.checked = r.value === S.unit));
  F.w.value = preset?.width ?? ''; F.lock.checked = true;
  F.d.value = preset?.depth ?? '';
  F.h.value = S.unit === 'ft' ? 10 : 3; F.p.value = S.unit === 'ft' ? 1.5 : 0.45;
  unitLabels(); $('#qErr').textContent = '';
  $('#planName').textContent = S.name;
  S.step = 0; showStep();
  view('wiz'); busy(false);
  if (!preset) setTimeout(() => F.w.focus(), 300);
}

function runDetect() {
  S.det = detect(S.raster, S.opts);
  const ink = S.det.count / (S.raster.w * S.raster.h);
  $('#notPlan').hidden = !(S.raster.colorful > 0.3 || S.raster.light < 0.45 || ink > 0.35);
  drawPlan();
  if (F.lock.checked && +F.w.value > 0) F.d.value = round(+F.w.value * ratio());
}
function drawPlan() {
  const { canvas, w, h } = S.raster, cv = $('#planCv');
  cv.width = w; cv.height = h;
  const x = cv.getContext('2d');
  if (S.show === 'drawing') { x.drawImage(canvas, 0, 0); return; }
  x.globalAlpha = 0.28; x.drawImage(canvas, 0, 0); x.globalAlpha = 1;
  const img = x.getImageData(0, 0, w, h), d = img.data, m = S.det.mask;
  for (let i = 0; i < m.length; i++) if (m[i]) { d[i * 4] = 200; d[i * 4 + 1] = 32; d[i * 4 + 2] = 42; d[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0);
  const b = S.det.bbox; x.strokeStyle = 'rgba(29,27,25,.45)'; x.setLineDash([6, 5]); x.lineWidth = Math.max(1, w / 700);
  x.strokeRect(b.x0 - 6, b.y0 - 6, b.x1 - b.x0 + 12, b.y1 - b.y0 + 12);
}
$$('[data-show]').forEach(b => b.addEventListener('click', () => {
  S.show = b.dataset.show; $$('[data-show]').forEach(o => o.setAttribute('aria-selected', o === b)); drawPlan();
}));

const tune = { bias: $('#tBias'), clean: $('#tClean'), speck: $('#tSpeck') };
function syncTune() {
  for (const [k, el] of Object.entries(tune)) { el.value = S.opts[k]; el.nextElementSibling.textContent = (+S.opts[k]).toFixed(k === 'clean' ? 0 : 2); }
  $('#tInvert').checked = S.opts.invert;
}
let tuneT;
for (const [k, el] of Object.entries(tune)) el.addEventListener('input', () => {
  S.opts[k] = +el.value; el.nextElementSibling.textContent = (+el.value).toFixed(k === 'clean' ? 0 : 2);
  clearTimeout(tuneT); tuneT = setTimeout(runDetect, 60);
});
$('#tInvert').addEventListener('change', e => { S.opts.invert = e.target.checked; runDetect(); });

function unitLabels() { $$('[data-u]').forEach(e => (e.textContent = S.unit === 'ft' ? 'ft' : 'm')); }
$$('input[name="unit"]').forEach(r => r.addEventListener('change', () => {
  const to = r.value; if (to === S.unit) return;
  const k = to === 'm' ? FT : 1 / FT;
  for (const el of [F.w, F.d, F.h, F.p]) if (el.value !== '') el.value = Math.round(+el.value * k * 100) / 100;
  S.unit = to; unitLabels();
}));
F.w.addEventListener('input', () => { if (F.lock.checked && +F.w.value > 0) F.d.value = round(+F.w.value * ratio()); });
F.d.addEventListener('input', () => { F.lock.checked = false; });
F.lock.addEventListener('change', () => { if (F.lock.checked && +F.w.value > 0) F.d.value = round(+F.w.value * ratio()); });

function showStep() {
  $$('.q').forEach(q => (q.hidden = +q.dataset.q !== S.step));
  $$('.q-prog i').forEach((i, k) => i.classList.toggle('on', k <= S.step));
  $('#qBack').textContent = S.step ? 'Back' : 'Change plan';
  $('#qNext').textContent = S.step === 3 ? 'Build 3D' : 'Next';
}
function sizeOk() {
  const bad = [F.w, F.d, F.h, F.p].filter(el => !(+el.value > 0) && !(el === F.p && el.value !== '' && +el.value === 0));
  [F.w, F.d, F.h, F.p].forEach(el => el.classList.toggle('bad', bad.includes(el)));
  if (bad.length) { $('#qErr').textContent = 'Enter the building’s width, depth and wall height.'; bad[0].focus(); return false; }
  const k = S.unit === 'ft' ? FT : 1;
  if (+F.w.value * k > 2000 || +F.d.value * k > 2000) { $('#qErr').textContent = 'That is larger than 2 km. Check the units.'; return false; }
  if (!S.det.count) { $('#qErr').textContent = 'No walls were found. Open “Fine-tune wall detection” and raise ink darkness.'; return false; }
  $('#qErr').textContent = ''; return true;
}
$('#qForm').addEventListener('submit', e => {
  e.preventDefault();
  if (S.step === 0 && !sizeOk()) return;
  if (S.step === 1 && !$$('input[name="file"]:checked').length) { $$('input[name="file"]')[0].checked = true; }
  if (S.step < 3) { S.step++; showStep(); return; }
  build();
});
$('#qBack').addEventListener('click', () => { if (!S.step) return view('home'); S.step--; showStep(); });

/* ---------- Build & outputs ---------- */
let cancelled = false;
const LABEL = {
  glb: ['GLB model', 'Web, AR, Blender', 'glb'], obj: ['OBJ model', 'SketchUp, 3ds Max, Revit', 'obj'],
  stl: ['STL model', '3D printing, metres', 'stl'], usdz: ['USDZ model', 'iPhone and iPad AR', 'usdz'],
  png: ['Renders', 'Four PNG views, 2400 × 1350', 'png'], film: ['Orbit film', '14 s, 1920 × 1080', ''],
  walkfilm: ['Walkthrough film', 'Guided tour of every room', ''], walk: ['Walkthrough', 'Walk it yourself at eye height', ''],
};
const slug = () => S.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || '2-3d';

async function build() {
  // Access: the sample plan is always viewable; a person's first own plan is free to view;
  // after that each plan is paid for before it is built. Downloads always need payment.
  if (S.sample) S.mode = 'sample';
  else if (S.paidFor === S.raster) S.mode = 'paid';
  else if (S.freeFor === S.raster) S.mode = 'free'; // rebuilding the same free plan (e.g. new size) is still free
  else if (!access.freeUsed()) { S.mode = 'free'; S.freeFor = S.raster; access.useFree(S.name); }
  else {
    const id = await paywall({ module: 'builder', name: S.name, reason: 'Your free project has been used', items: ITEMS });
    if (!id) return;
    access.recordPaid(S.name, id, 'builder'); S.paidFor = S.raster; S.mode = 'paid';
  }
  const k = S.unit === 'ft' ? FT : 1;
  const dims = { width: +F.w.value * k, depth: +F.d.value * k, height: +F.h.value * k, plinth: (+F.p.value || 0) * k };
  const files = $$('input[name="file"]:checked').map(i => i.value);
  const film = $('input[name="film"]:checked').value === 'yes';
  const walk = $('input[name="walk"]:checked').value;
  busy('Raising the walls'); await tick();
  const an = analyse(S.det, dims);
  const tour = walk !== 'no' ? planTour(an) : null;

  view('studio');
  if (!studio) studio = new Studio($('#stage'));
  studio.build(an, dims, tour, S.name);
  $('#stName').textContent = S.name;
  $('#walkTab').hidden = walk === 'no';
  setMode('orbit');
  stats(an, dims);
  busy(false);

  S.outputs.clear(); cancelled = false;
  const list = [...files, ...(film ? ['film'] : []), ...(walk !== 'no' ? ['walk'] : []), ...(walk === 'both' ? ['walkfilm'] : [])];
  $('#outs').innerHTML = list.map(key => `<li data-k="${key}"><b>${LABEL[key][0]}</b><small>${LABEL[key][1]}</small><span class="act"><span class="st">Waiting</span></span></li>`).join('');
  $('#zipBtn').disabled = true;
  lockUi();
  if (walk !== 'no') act('walk', `<button class="btn dl" type="button" id="goWalk">Enter</button>`), $('#goWalk').onclick = () => setMode('walk');

  for (const key of list) {
    if (cancelled) return;
    if (key === 'walk') continue;
    status(key, key === 'film' || key === 'walkfilm' ? 'Filming' : 'Making', true);
    await tick();
    try {
      if (['glb', 'obj', 'stl', 'usdz'].includes(key)) {
        const blob = await studio.exportFile(key);
        ready(key, [{ name: `${slug()}.${key}`, blob }]);
      } else if (key === 'png') {
        const shots = await studio.renders();
        ready(key, shots.map(s => ({ name: `${slug()}-${s.label.toLowerCase()}.png`, blob: s.blob })));
      } else {
        if (key === 'walkfilm' && !tour) throw new Error('No connected rooms found');
        const kind = key === 'film' ? 'orbit' : 'walk';
        recUi(true, key === 'film' ? 'Recording orbit film' : 'Recording walkthrough');
        const res = await studio.record(kind, t => { $('#recP').style.width = (t * 100).toFixed(1) + '%'; });
        recUi(false);
        if (cancelled) return;
        ready(key, [{ name: `${slug()}-${kind === 'orbit' ? 'orbit' : 'walkthrough'}.${res.ext}`, blob: res.blob }]);
      }
    } catch (err) {
      recUi(false); console.error(err);
      status(key, err.message || 'Failed', false, true);
    }
  }
  $('#zipBtn').disabled = !S.outputs.size;
}

const ITEMS = ['3D model as GLB, OBJ, STL and USDZ', 'Four 2400 × 1350 renders', '1080p orbit film and walkthrough film', 'Everything in one zip'];
const paid = () => S.mode === 'paid';
function lockUi() {
  const z = $('#zipBtn'), note = $('#freeNote');
  z.textContent = paid() ? 'Download all' : S.mode === 'sample' ? 'Use your own plan' : `Unlock downloads · ${inr(price('builder'))}`;
  note.hidden = paid();
  note.innerHTML = S.mode === 'sample'
    ? 'This is the sample plan. Upload <b>your own plan</b> to get your free 3D view.'
    : `This is your <b>free plan</b>: view it, walk it and play the films here. Downloads are <b>${inr(price('builder'))}</b> for this plan.`;
}
async function unlock() {
  const id = await paywall({ module: 'builder', name: S.name, reason: 'Unlock downloads', items: ITEMS });
  if (!id) return;
  access.recordPaid(S.name, id, 'builder'); S.paidFor = S.raster; S.mode = 'paid';
  for (const [key, items] of S.outputs) ready(key, items);
  lockUi();
}

function act(key, html) { const li = $(`#outs li[data-k="${key}"] .act`); if (li) li.innerHTML = html; }
function status(key, text, spin, err) { act(key, `<span class="st${spin ? ' spin' : ''}${err ? ' err' : ''}">${text}</span>`); }
function ready(key, items) {
  S.outputs.set(key, items);
  if (!paid()) {
    const film = /\.(mp4|webm)$/.test(items[0].name);
    act(key, film ? `<button class="btn dl" type="button">Play</button>` : `<span class="lock">Locked</span>`);
    if (film) $(`#outs li[data-k="${key}"] .dl`).onclick = () => playFilm(items[0].blob);
    return;
  }
  if (items.length === 1) {
    const url = URL.createObjectURL(items[0].blob);
    act(key, `<a class="btn dl" href="${url}" download="${items[0].name}">Download</a>`);
  } else {
    act(key, `<button class="btn dl" type="button">Download</button>`);
    $(`#outs li[data-k="${key}"] .dl`).onclick = () => items.forEach((it, i) => setTimeout(() => save(it.blob, it.name), i * 250));
  }
}
function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function playFilm(blob) {
  const v = $('#filmV'), d = $('#filmDlg');
  if (v.src) URL.revokeObjectURL(v.src);
  v.src = URL.createObjectURL(blob); d.showModal(); v.play().catch(() => {});
}
$('#filmX').addEventListener('click', () => $('#filmDlg').close());
$('#filmDlg').addEventListener('close', () => $('#filmV').pause());
// Downloads are never offered without payment: block save-as on the preview player.
$('#filmV').setAttribute('controlsList', 'nodownload noplaybackrate');
$('#filmV').addEventListener('contextmenu', e => e.preventDefault());

$('#zipBtn').addEventListener('click', async () => {
  if (S.mode === 'sample') { $('#file').click(); return; }
  if (!paid()) return unlock();
  const files = {};
  for (const items of S.outputs.values()) for (const it of items) files[it.name] = [new Uint8Array(await it.blob.arrayBuffer()), { level: /\.(png|mp4|webm|glb|usdz)$/.test(it.name) ? 0 : 6 }];
  files['README.txt'] = new TextEncoder().encode(`${S.name}\nMade with 2-3D. Models are in metres, Y up.\n`);
  save(new Blob([zipSync(files)], { type: 'application/zip' }), `${slug()}-2-3d.zip`);
});

function recUi(on, text) {
  $('#recbar').hidden = !on; if (on) { $('#recT').textContent = text; $('#recP').style.width = '0'; }
  if (on) document.body.dataset.rec = ''; else delete document.body.dataset.rec;
}
$('#recX').addEventListener('click', () => studio?.cancelRecording());

function stats(an, dims) {
  const ft = S.unit === 'ft', A = v => ft ? `${Math.round(v / (FT * FT)).toLocaleString()} sq ft` : `${Math.round(v).toLocaleString()} m²`;
  const L = v => ft ? `${round(v / FT)} ft` : `${round(v)} m`;
  const rows = [[`${L(dims.width)} × ${L(dims.depth)}`, 'Size'], [A(an.builtUp), 'Built-up area'], [A(an.carpet), 'Carpet area'], [L(dims.height), 'Wall height']];
  $('#stats').innerHTML = rows.map(([v, k]) => `<div><dt>${v}</dt><dd>${k}</dd></div>`).join('');
}

/* ---------- View modes ---------- */
function setMode(m) {
  if (studio?.rec) return;
  studio.setMode(m);
  $$('[data-mode]').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m));
  $('#stKick').textContent = m === 'walk' ? 'Walkthrough' : '3D model';
  $('#stHelp').textContent = m === 'walk' ? 'Drag to look · W A S D or arrows to walk · Shift to hurry' : m === 'top' ? 'Top view · drag to turn · scroll to zoom' : 'Drag to orbit · right-drag to pan · scroll to zoom';
  if (m === 'walk') document.body.dataset.walk = ''; else delete document.body.dataset.walk;
}
$$('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
$$('[data-pad]').forEach(b => {
  const on = e => { e.preventDefault(); studio.walk.pad = +b.dataset.pad; }, off = () => (studio.walk.pad = 0);
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});

/* ---------- deep links from the home page: ?sample=apartment | villa | residence ---------- */
{
  const k = new URLSearchParams(location.search).get('sample');
  if (k === 'residence') startWizard(drawSample(), SAMPLE.name, SAMPLE);
  else if (PLANS[k]) startWizard(drawSamplePlan(k), `Sample ${PLANS[k].name.toLowerCase()}`, { width: PLANS[k].w, depth: PLANS[k].h, unit: 'ft' });
}
