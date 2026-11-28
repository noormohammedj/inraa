// 2-3D Carving: picture → AI depth → relief → wooden panel at real size → CNC files, renders and film.
import { estimateDepth, luminance, relief, resample, composePanel, panelGeometry, heightmapPNG16, gridCanvas, detailNormalMap } from './relief.js';
import { PanelStage, FINISHES } from './panel.js';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { access, paywall } from './pay.js';
import { CONFIG, price, inr } from './config.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SAMPLE = { src: 'samples/gajendra-moksha.webp', name: 'Gajendra Moksha panel' };
const S = {
  name: '', pic: null, depth: null, rel: null, show: 'relief', step: 0, unit: 'ft', sample: false, mode: 'free',
  opts: { form: .75, detail: .6, ground: .35, smooth: 1, invert: false },
  outputs: new Map(), paidFor: null, freeFor: null, finish: 'teak',
};
let stage = null, cancelled = false;

const view = v => { document.body.dataset.view = v; $$('.view').forEach(el => (el.hidden = el.dataset.for !== v)); scrollTo(0, 0); };
const busy = t => { $('#busy').hidden = !t; if (t) $('#busyT').textContent = t; };
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------- upload ---------- */
const fileIn = $('#file');
$$('[data-pick]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); fileIn.click(); }));
$('#drop').addEventListener('click', e => { if (!e.target.closest('button')) fileIn.click(); });
$('#drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } });
fileIn.addEventListener('change', () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) openFile(f, f.name.replace(/\.[^.]+$/, ''), false); });
['dragenter', 'dragover'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (document.body.dataset.view === 'home') $('#drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !e.relatedTarget) $('#drop').classList.remove('over'); }));
addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f && document.body.dataset.view === 'home') openFile(f, f.name.replace(/\.[^.]+$/, ''), false); });
$('#sampleBtn').addEventListener('click', async e => {
  e.stopPropagation();
  try { const r = await fetch(SAMPLE.src); if (!r.ok) throw 0; openFile(await r.blob(), SAMPLE.name, true); }
  catch { alert('The sample picture is not available.'); }
});
$('[data-new]').addEventListener('click', () => { if (stage?.rec) stage.cancelRecording(); cancelled = true; view('home'); });

async function openFile(blob, name, sample) {
  busy('Opening the picture'); await tick();
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This file could not be read as a picture.')); i.src = URL.createObjectURL(blob); });
    const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    Object.assign(S, { pic: c, name, sample, depth: null, rel: null, step: 0 });
    $('#picName').textContent = name; showStep(); view('wiz'); busy(false);
    draw(); runDepth();
  } catch (err) { busy(false); alert(err.message); }
}

/* ---------- AI depth and the live carving preview ---------- */
async function runDepth() {
  const pic = S.pic, st = $('#aiStatus');
  st.textContent = 'Reading depth with AI…';
  try {
    const d = await estimateDepth(pic,
      p => { st.textContent = `Downloading the depth model (first time only) · ${Math.round(p * 100)}%`; },
      p => { st.textContent = `Reading each figure up close · ${Math.round(p * 100)}%`; });
    if (pic !== S.pic) return;
    S.depth = d; st.textContent = 'Depth read by AI. Adjust the carving below if needed.';
  } catch (err) {
    console.error(err);
    if (pic !== S.pic) return;
    // no AI available: fall back to brightness as height
    const L = luminance(pic); S.depth = { w: L.w, h: L.h, data: L.data };
    st.textContent = 'The AI depth model could not load, so brightness is used as height. Check your connection and try again for a better carving.';
  }
  makeRelief(); draw();
}
function makeRelief(maxSide = 700) {
  if (!S.depth) return;
  const k = Math.min(1, maxSide / Math.max(S.pic.width, S.pic.height));
  const L = resample(luminance(S.pic), Math.round(S.pic.width * k), Math.round(S.pic.height * k));
  S.rel = relief(S.depth, L, S.opts);
}
function draw() {
  const cv = $('#picCv'), x = cv.getContext('2d');
  const src = S.show === 'picture' || !S.depth ? S.pic : S.show === 'depth' ? gridCanvas(S.depth) : S.rel ? shaded(S.rel) : S.pic;
  cv.width = src.width; cv.height = src.height; x.drawImage(src, 0, 0);
}
// relief preview lit from the top left, like a carving
function shaded(g) {
  const { w, h, data } = g, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), k = Math.max(w, h) / 60; // true proportions: ~1.5 in relief on a ~9 ft panel
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const p = y * w + i, dx = (data[p + (i < w - 1 ? 1 : 0)] - data[p - (i > 0 ? 1 : 0)]) * k, dy = (data[p + (y < h - 1 ? w : 0)] - data[p - (y > 0 ? w : 0)]) * k;
    const n = Math.hypot(dx, dy, 1), l = Math.max(0, (-dx * .55 - dy * .6 + .58) / n);
    const v = .25 + .75 * l, o = p * 4;
    im.data[o] = 176 * v + 30 * data[p]; im.data[o + 1] = 118 * v + 18 * data[p]; im.data[o + 2] = 66 * v + 8 * data[p]; im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}
$$('[data-show]').forEach(b => b.addEventListener('click', () => { S.show = b.dataset.show; $$('[data-show]').forEach(o => o.setAttribute('aria-selected', String(o === b))); draw(); }));
const tune = { form: $('#tForm'), detail: $('#tDetail'), ground: $('#tGround'), smooth: $('#tSmooth') };
let tT;
for (const [k, el] of Object.entries(tune)) {
  const out = () => (el.nextElementSibling.textContent = k === 'smooth' ? el.value : Math.round(el.value * 100) + '%');
  out();
  el.addEventListener('input', () => { S.opts[k] = +el.value; out(); clearTimeout(tT); tT = setTimeout(() => { makeRelief(); if (S.show === 'relief') draw(); }, 80); });
}
$('#tInvert').addEventListener('change', e => { S.opts.invert = e.target.checked; makeRelief(); draw(); });

/* ---------- questions ---------- */
const F = { w: $('#pW'), h: $('#pH'), d: $('#pD'), t: $('#pT'), b: $('#pB') };
const L = () => (S.unit === 'ft' ? .3048 : 1), Sm = () => (S.unit === 'ft' ? .0254 : .001);
function units() { $$('[data-u="L"]').forEach(e => (e.textContent = S.unit === 'ft' ? 'ft' : 'm')); $$('[data-u="S"]').forEach(e => (e.textContent = S.unit === 'ft' ? 'in' : 'mm')); }
$$('input[name="unit"]').forEach(r => r.addEventListener('change', () => {
  if (r.value === S.unit) return;
  const toM = r.value === 'm', r2 = v => Math.round(v * 100) / 100;
  for (const el of [F.w, F.h]) if (el.value) el.value = r2(toM ? el.value * .3048 : el.value / .3048);
  for (const el of [F.d, F.t, F.b]) if (el.value) el.value = r2(toM ? el.value * 25.4 : el.value / 25.4);
  S.unit = r.value; units();
}));
units();
function dims() {
  return { width: +F.w.value * L(), height: +F.h.value * L(), depth: +F.d.value * Sm(), base: +F.t.value * Sm(), border: +F.b.value * Sm() };
}
function showStep() {
  $$('.q').forEach(q => (q.hidden = +q.dataset.q !== S.step));
  $$('.q-prog i').forEach((i, k) => i.classList.toggle('on', k <= S.step));
  $('#qBack').textContent = S.step ? 'Back' : 'Change picture';
  $('#qNext').textContent = S.step === 3 ? 'Carve in 3D' : 'Next';
  if (S.step === 2) {
    const p = dims(), pa = p.width / p.height, ia = S.pic.width / S.pic.height;
    const shape = a => (a > 1.15 ? 'landscape' : a < .87 ? 'portrait' : 'square');
    $('#fitHelp').textContent = `Your picture is ${shape(ia)} (${ia.toFixed(2)} : 1) and the panel is ${shape(pa)} (${pa.toFixed(2)} : 1).` +
      (Math.abs(Math.log(ia / pa)) > .25 ? ' They are different shapes, so choose how to handle the difference.' : ' They are close in shape.');
  }
}
$('#qForm').addEventListener('submit', e => {
  e.preventDefault();
  if (S.step === 0 || S.step === 1) {
    const p = dims(), err = $('#qErr');
    const bad = S.step === 0 ? !(p.width > 0 && p.height > 0) : !(p.depth > 0 && p.base >= 0 && p.border >= 0);
    if (bad) { if (S.step === 0) err.textContent = 'Enter the panel length and height.'; return; }
    if (S.step === 1 && p.border * 2.2 > Math.min(p.width, p.height)) { alert('The border is too wide for this panel.'); return; }
    err.textContent = '';
  }
  if (S.step < 3) { S.step++; showStep(); return; }
  build();
});
$('#qBack').addEventListener('click', () => { if (!S.step) return view('home'); S.step--; showStep(); });

/* ---------- build ---------- */
const LABEL = {
  stl: ['STL', 'CNC relief, millimetres'], hmap: ['Heightmap', '16-bit PNG'], obj: ['OBJ', 'Millimetres'], glb: ['GLB', 'Metres'],
  png: ['Renders', 'Four 2400 × 1350 views'], film: ['Film', '14 s, 1920 × 1080'],
};
const slug = () => S.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'carving';
const ITEMS = ['Unlimited panels for 30 days', 'STL relief for CNC, in millimetres', '16-bit heightmap for Aspire, Carveco or ArtCAM', 'OBJ and GLB models', 'Renders and a 1080p film for each panel'];

async function build() {
  if (!S.depth) { busy('Waiting for the AI depth'); while (!S.depth) await new Promise(r => setTimeout(r, 300)); busy(false); }
  if (S.sample) S.mode = 'sample';
  else if (S.paidFor === S.pic || access.passUntil('carving')) S.mode = 'paid';
  else if (S.freeFor === S.pic) S.mode = 'free';
  else if (!access.freeUsed()) { S.mode = 'free'; S.freeFor = S.pic; access.useFree(S.name); }
  else {
    const id = await paywall({ module: 'carving', name: S.name, reason: 'Your free project has been used', title: 'Carving pass · 30 days', items: ITEMS });
    if (!id) return;
    access.recordPaid(S.name, id, 'carving'); S.paidFor = S.pic; S.mode = 'paid';
  }
  const p = dims(), fit = $('input[name="fit"]:checked').value;
  const files = $$('input[name="file"]:checked').map(i => i.value);
  busy('Carving the relief'); await tick();
  makeRelief(1400);
  const ia = S.pic.width / S.pic.height;
  const MESH = 1200, HI = Math.min(3000, Math.round(p.width * 1000 / 1.1)); // preview mesh; full detail ≈ 1.1 mm per point
  const grid = composePanel(S.rel, ia, p, fit, MESH), big = composePanel(S.rel, ia, p, fit, HI);
  S.grid = { big };
  const geo = panelGeometry(grid, p), nmap = detailNormalMap(big, p, MESH);
  view('studio');
  if (!stage) { stage = new PanelStage($('#stage')); finishUi(); }
  stage.build(geo, p, S.finish, S.name, nmap);
  $('#stName').textContent = S.name;
  stats(p, grid);
  busy(false);
  makeRelief(); // back to the light preview resolution for further tuning

  S.outputs.clear(); cancelled = false;
  $('#outs').innerHTML = files.map(k => `<li data-k="${k}"><b>${LABEL[k][0]}</b><small>${LABEL[k][1]}</small><span class="act"><span class="st">Waiting</span></span></li>`).join('');
  $('#zipBtn').disabled = true; lockUi();
  for (const k of files) {
    if (cancelled) return;
    status(k, k === 'film' ? 'Filming' : 'Making', true); await tick();
    try {
      if (k === 'hmap') {
        const big = S.grid.big;
        ready(k, [{ name: `${slug()}-heightmap-${big.cols}x${big.rows}.png`, blob: heightmapPNG16(big) }]);
      } else if (k === 'png') {
        const shots = await stage.renders();
        ready(k, shots.map(s => ({ name: `${slug()}-${s.label.toLowerCase().replace(/\s+/g, '-')}.png`, blob: s.blob })));
      } else if (k === 'film') {
        recUi(true);
        const res = await stage.record(t => ($('#recP').style.width = (t * 100).toFixed(1) + '%'));
        recUi(false); if (cancelled) return;
        ready(k, [{ name: `${slug()}-film.${res.ext}`, blob: res.blob }]);
      } else {
        ready(k, [{ name: `${slug()}.${k}`, blob: await stage.exportFile(k) }]);
      }
    } catch (err) { recUi(false); console.error(err); status(k, err.message || 'Failed', false, true); }
  }
  $('#zipBtn').disabled = !S.outputs.size;
}

function stats(p, grid) {
  const ft = S.unit === 'ft';
  const len = v => (ft ? `${+(v / .3048).toFixed(2)} ft` : `${+v.toFixed(2)} m`), sm = v => (ft ? `${+(v / .0254).toFixed(2)} in` : `${Math.round(v * 1000)} mm`);
  const rows = [[`${len(p.width)} × ${len(p.height)}`, 'Panel'], [sm(p.depth), 'Relief depth'], [sm(p.base + p.depth), 'Total thickness'], [`${(p.width * 1000 / grid.cols).toFixed(1)} mm`, 'Preview mesh step']];
  $('#stats').innerHTML = rows.map(([v, k]) => `<div><dt>${v}</dt><dd>${k}</dd></div>`).join('');
}
function finishUi() {
  $('#finishes').innerHTML = Object.entries(FINISHES).map(([k, f]) => `<label><input type="radio" name="finish" value="${k}"${k === S.finish ? ' checked' : ''}><span>${f.name.replace('Natural ', '')}</span></label>`).join('');
  $$('input[name="finish"]').forEach(r => r.addEventListener('change', () => { S.finish = r.value; stage.setFinish(r.value); }));
  $('#light').addEventListener('input', e => stage.setLight(+e.target.value));
}

/* ---------- outputs and access (same rules as the floor-plan workflow) ---------- */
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
  z.textContent = paid() ? 'Download all' : S.mode === 'sample' ? 'Use your own picture' : `Unlock downloads · ${inr(price('carving'))} for 30 days`;
  note.hidden = paid();
  note.innerHTML = S.mode === 'sample' ? 'This is the sample picture. Upload <b>your own picture</b> to get your free 3D view.'
    : `This is your <b>free project</b>: view it in wood, move the light and play the film here. Downloads come with the <b>${inr(price('carving'))} 30-day pass</b>: unlimited panels.`;
}
async function unlock() {
  const id = await paywall({ module: 'carving', name: S.name, reason: 'Unlock downloads', title: 'Carving pass · 30 days', items: ITEMS });
  if (!id) return;
  access.recordPaid(S.name, id, 'carving'); S.paidFor = S.pic; S.mode = 'paid';
  for (const [k, items] of S.outputs) ready(k, items);
  lockUi();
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
  files['README.txt'] = new TextEncoder().encode(`${S.name}\nMade with 2-3D Carving.\nSTL and OBJ: millimetres, lying flat, carving facing up (Z). GLB: metres.\nHeightmap: 16-bit grayscale, white = highest point, covers the full panel including the border.\n`);
  save(new Blob([zipSync(files)], { type: 'application/zip' }), `${slug()}-2-3d-carving.zip`);
});
function recUi(on) { $('#recbar').hidden = !on; if (on) { $('#recT').textContent = 'Recording film'; $('#recP').style.width = '0'; document.body.dataset.rec = ''; } else delete document.body.dataset.rec; }
$('#recX').addEventListener('click', () => stage?.cancelRecording());

// deep link from the home page: ?sample=1 opens the sample picture
if (new URLSearchParams(location.search).has('sample')) $('#sampleBtn').click();
