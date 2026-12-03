/* SmartCAD self-serve app.
 *
 * The engine (../engine/smartcad, Python) runs in a Web Worker through Pyodide, so drawings stay on the
 * visitor's computer. Anyone can build and preview a model of any size. Downloading the files is:
 *   - free for one pilot: a single level of up to PILOT_BAYS bays (once per browser),
 *   - otherwise paid: per level, or the project price, whichever is lower (prices from config.js).
 *
 * Payment: Razorpay Checkout when INRAA.razorpayKey is set; otherwise the buyer pays on WhatsApp and we
 * send an unlock code made with code.html for their Run ID. This is a browser-side lock: it stops normal
 * use, but it is not server-verified (no backend on GitHub Pages).
 */
(function () {
  'use strict';
  const C = window.INRAA || {};
  const plans = (C.products && C.products.smartcad && C.products.smartcad.plans) || [['Pilot', 0], ['Single level', 7999], ['Project', 24999]];
  const PRICE_LEVEL = plans[1][1], PRICE_PROJECT = plans[2][1];
  const PILOT_BAYS = 500, LEVEL_BAYS = 1500, PROJECT_LEVELS = 5, PROJECT_BAYS = 6000;
  const SALT = 'inraa-smartcad-2026';
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: lasts this visit */ } },
  };

  // contact links
  const waMsg = (t) => 'https://wa.me/' + (C.whatsapp || '') + '?text=' + encodeURIComponent(t);
  document.querySelectorAll('[data-wa]').forEach((a) => (a.href = waMsg('Hi, I am testing SmartCAD and need help with my parking layout.')));
  document.querySelectorAll('[data-mail]').forEach((a) => (a.href = 'mailto:' + (C.email || '') + '?subject=' + encodeURIComponent('SmartCAD layout')));

  // ------------------------------------------------------------------ engine worker
  let worker = null, workerReady = false, pending = null;
  const eng = $('#eng');
  function setEng(state, text) { eng.className = 'eng ' + state; eng.querySelector('span').textContent = text; }
  function startWorker() {
    worker = new Worker('worker.js?v=1');
    workerReady = false;
    setEng('', 'Engine loading');
    worker.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'ready') { workerReady = true; setEng('ok', 'Engine ready'); }
      else if (d.type === 'status') { if (pending) progress(d.pct, d.text); }
      else if (d.type === 'log') { if (pending) log(d.text); }
      else if (d.type === 'done') { workerReady = true; setEng('ok', 'Engine ready'); const p = pending; pending = null; p && p.resolve(d); }
      else if (d.type === 'error') {
        const p = pending; pending = null;
        // a crash inside the geometry library can leave the engine unusable: start a fresh one
        worker.terminate(); startWorker();
        if (p) p.reject(new Error(d.text)); else setEng('bad', 'Engine failed to load');
      }
    };
    worker.onerror = (e) => { setEng('bad', 'Engine error'); const p = pending; pending = null; if (p) p.reject(new Error(e.message || 'The engine stopped.')); };
    worker.postMessage({ type: 'boot' });
  }
  startWorker();
  function runEngine(files, opts) {
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      worker.postMessage({ type: 'run', files, opts });
    });
  }

  // ------------------------------------------------------------------ files
  let floors = [];   // {name, kind, data(Uint8Array), floor, pages, info}
  const fileErr = $('#fileErr');
  function showErr(el, t) { el.textContent = t; el.hidden = !t; }

  async function addFiles(list) {
    showErr(fileErr, '');
    for (const f of list) {
      const ext = f.name.toLowerCase().split('.').pop();
      if (ext === 'dwg') { showErr(fileErr, f.name + ': the browser cannot read DWG. In AutoCAD use SAVEAS and choose "AutoCAD DXF", then add the DXF here.'); continue; }
      if (ext !== 'dxf' && ext !== 'pdf') { showErr(fileErr, f.name + ': use DXF or PDF files.'); continue; }
      if (f.size > 80 * 1024 * 1024) { showErr(fileErr, f.name + ' is larger than 80 MB. Remove title blocks, xrefs and hatching, or split by level.'); continue; }
      const data = new Uint8Array(await f.arrayBuffer());
      const base = f.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_').toUpperCase().slice(0, 20) || 'L' + (floors.length + 1);
      if (ext === 'pdf') {
        const item = { name: f.name, kind: 'pdf', data: null, floor: '', pages: 0, info: 'Reading PDF…' };
        floors.push(item); render();
        try {
          const j = await pdfToJson(data, f.name);
          item.data = new TextEncoder().encode(JSON.stringify(j));
          item.pages = j.pages.length;
          const segs = j.pages.reduce((s, p) => s + p.paths.length, 0);
          item.floor = j.pages.length === 1 ? base : j.pages.map((_, i) => 'L' + String(i + 1).padStart(2, '0')).join(',');
          item.info = j.pages.length + (j.pages.length === 1 ? ' page' : ' pages, one level each') + ' · ' + segs.toLocaleString('en-IN') + ' shapes';
          if (!segs) { item.info = 'No linework found: this looks like a scanned PDF'; item.bad = true; }
        } catch (e) { item.info = 'Could not read this PDF: ' + e.message; item.bad = true; }
      } else {
        floors.push({ name: f.name, kind: 'dxf', data, floor: base, pages: 1, info: (f.size / 1024 / 1024).toFixed(1) + ' MB DXF' });
      }
      render();
    }
  }

  function render() {
    const ol = $('#floors');
    ol.innerHTML = floors.map((f, i) => '<li' + (f.bad ? ' class="bad"' : '') + '><span class="lv">' + (i === 0 ? 'TOP' : 'LEVEL ' + (i + 1)) + '</span>' +
      '<div class="nm"><b>' + esc(f.name) + '</b><span>' + esc(f.info) + '</span></div>' +
      '<input aria-label="Level name for ' + esc(f.name) + '" data-i="' + i + '" value="' + esc(f.floor) + '" placeholder="' + (f.pages > 1 ? 'B1,B2,…' : 'B1') + '">' +
      '<div class="acts"><button type="button" data-up="' + i + '" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>↑</button><button type="button" data-dn="' + i + '" aria-label="Move down"' + (i === floors.length - 1 ? ' disabled' : '') + '>↓</button><button type="button" data-rm="' + i + '" aria-label="Remove">×</button></div></li>').join('');
    $('#run').disabled = !floors.some((f) => f.data && !f.bad) || !!pending;
  }
  $('#floors').addEventListener('input', (e) => { const i = e.target.dataset.i; if (i != null) floors[i].floor = e.target.value.trim(); });
  $('#floors').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const up = b.dataset.up, dn = b.dataset.dn, rm = b.dataset.rm;
    if (up != null) { const i = +up; [floors[i - 1], floors[i]] = [floors[i], floors[i - 1]]; }
    if (dn != null) { const i = +dn; [floors[i + 1], floors[i]] = [floors[i], floors[i + 1]]; }
    if (rm != null) floors.splice(+rm, 1);
    render();
  });
  const drop = $('#drop'), input = $('#file');
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { addFiles([...input.files]); input.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
  $('#sample').addEventListener('click', async () => {
    const files = [];
    for (const n of ['B1', 'B2', 'B3']) {
      const r = await fetch('../engine/samples/basement/' + n + '.dxf');
      files.push(new File([await r.blob()], n + '.dxf'));
    }
    floors = []; await addFiles(files);
    if (!$('#project').value) $('#project').value = 'Sample 3-level basement';
  });

  // ------------------------------------------------------------------ PDF linework via pdf.js
  let pdfjs = null;
  async function pdfToJson(data, name) {
    if (!pdfjs) {
      pdfjs = await import(PDFJS + 'pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    }
    const O = pdfjs.OPS, mul = pdfjs.Util.transform;
    const doc = await pdfjs.getDocument({ data: data.slice() }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const ops = await page.getOperatorList();
      const paths = [];
      let ctm = [1, 0, 0, 1, 0, 0]; const stack = [];
      const tp = (x, y) => [+(ctm[0] * x + ctm[2] * y + ctm[4]).toFixed(3), +(ctm[1] * x + ctm[3] * y + ctm[5]).toFixed(3)];
      for (let k = 0; k < ops.fnArray.length; k++) {
        const fn = ops.fnArray[k], a = ops.argsArray[k];
        if (fn === O.save) stack.push(ctm.slice());
        else if (fn === O.restore) ctm = stack.pop() || ctm;
        else if (fn === O.transform) ctm = mul(ctm, a);
        else if (fn === O.paintFormXObjectBegin) { stack.push(ctm.slice()); if (a[0]) ctm = mul(ctm, a[0]); }
        else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
        else if (fn === O.constructPath) {
          const sub = a[0], arg = a[1]; let j = 0, cur = null, last = null;
          const flush = (closed) => { if (cur && cur.length > 1) paths.push({ pts: cur, closed: !!closed }); cur = null; };
          for (const op of sub) {
            if (op === O.moveTo) { flush(false); last = [arg[j], arg[j + 1]]; cur = [tp(last[0], last[1])]; j += 2; }
            else if (op === O.lineTo) { last = [arg[j], arg[j + 1]]; (cur = cur || []).push(tp(last[0], last[1])); j += 2; }
            else if (op === O.curveTo) {
              const p0 = last || [arg[j], arg[j + 1]], p = arg.slice(j, j + 6); cur = cur || [tp(p0[0], p0[1])];
              for (let t = 1; t <= 6; t++) { const u = t / 6, v = 1 - u; cur.push(tp(v * v * v * p0[0] + 3 * v * v * u * p[0] + 3 * v * u * u * p[2] + u * u * u * p[4], v * v * v * p0[1] + 3 * v * v * u * p[1] + 3 * v * u * u * p[3] + u * u * u * p[5])); }
              last = [p[4], p[5]]; j += 6;
            }
            else if (op === O.curveTo2 || op === O.curveTo3) { last = [arg[j + 2], arg[j + 3]]; (cur = cur || []).push(tp(last[0], last[1])); j += 4; }
            else if (op === O.closePath) { if (cur && cur.length > 2) { const f = cur[0], l = cur[cur.length - 1]; if (f[0] === l[0] && f[1] === l[1]) cur.pop(); } flush(true); }
            else if (op === O.rectangle) { flush(false); const [x, y, w, h] = arg.slice(j, j + 4); paths.push({ pts: [tp(x, y), tp(x + w, y), tp(x + w, y + h), tp(x, y + h)], closed: true }); j += 4; }
          }
          flush(false);
        }
      }
      const tc = await page.getTextContent();
      const texts = tc.items.filter((t) => t.str && t.str.trim()).map((t) => ({ s: t.str, x: +t.transform[4].toFixed(2), y: +t.transform[5].toFixed(2), h: +(t.height || 0).toFixed(2) }));
      pages.push({ paths, texts });
    }
    return { name, pages };
  }

  // ------------------------------------------------------------------ run
  const bar = $('#bar'), statusEl = $('#status'), logEl = $('#log');
  function progress(pct, t) { bar.style.width = Math.max(3, pct) + '%'; statusEl.textContent = t; }
  function log(t) { logEl.textContent += t + '\n'; logEl.scrollTop = logEl.scrollHeight; }
  let result = null, runId = '';

  async function sha(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  async function fingerprint(files, opts) {
    const parts = [];
    for (const f of files) {
      const b = await crypto.subtle.digest('SHA-256', f.data);
      parts.push([...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('') + '@' + f.floor);
    }
    return (await sha(parts.join('|') + '|' + JSON.stringify(opts))).slice(0, 12).toUpperCase();
  }

  $('#run').addEventListener('click', async () => {
    const usable = floors.filter((f) => f.data && !f.bad);
    if (!usable.length) return;
    const names = usable.map((f) => f.floor || f.name);
    if (new Set(names).size !== names.length) { showErr($('#runErr'), 'Two levels have the same name. Give each level its own name.'); return; }
    showErr($('#runErr'), '');
    const opts = { drive: $('#drive').value, floor_height: parseFloat($('#fh').value) || 3.5, units: $('#units').value || null, project: $('#project').value.trim() || 'SmartCAD project' };
    const files = usable.map((f) => ({ name: f.name.replace(/\.pdf$/i, '.pdfjson'), floor: f.floor || null, data: f.data }));
    $('#prog').hidden = false; logEl.textContent = ''; $('#res').hidden = true;
    progress(workerReady ? 72 : 4, workerReady ? 'Reading your drawings…' : 'Loading the engine…');
    $('#run').disabled = true; $('#run').textContent = 'Building…';
    const t0 = performance.now();
    try {
      runId = await fingerprint(files, opts);
      result = await runEngine(files.map((f) => ({ ...f, data: f.data.slice() })), opts);
      progress(100, 'Done in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s');
      showResult(opts);
    } catch (e) {
      progress(0, 'Stopped');
      showErr($('#runErr'), 'SmartCAD could not finish: ' + e.message + ' If the drawing is correct, WhatsApp it to us and we will look at it.');
    } finally {
      $('#run').textContent = 'Build model'; render();
    }
  });

  // ------------------------------------------------------------------ pricing and access
  function quote(s) {
    const levels = s.floors.length, total = s.parking_spaces;
    const perLevel = Object.values(s.parking_by_floor);
    const pilotUsed = store.get('smartcad-pilot');
    if (levels === 1 && total <= PILOT_BAYS && (!pilotUsed || pilotUsed === runId)) return { plan: 'Pilot', price: 0 };
    const opts = [];
    if (perLevel.every((n) => n <= LEVEL_BAYS)) opts.push({ plan: levels === 1 ? 'Single level' : levels + ' levels × ' + inr(PRICE_LEVEL), price: levels * PRICE_LEVEL });
    if (levels <= PROJECT_LEVELS && total <= PROJECT_BAYS) opts.push({ plan: 'Project', price: PRICE_PROJECT });
    if (!opts.length) return { plan: 'Large project', price: null };
    return opts.sort((a, b) => a.price - b.price)[0];
  }
  const unlocked = () => !!store.get('smartcad-paid-' + runId);
  const unlock = (how) => { store.set('smartcad-paid-' + runId, JSON.stringify({ how, at: Date.now() })); };

  function showResult(opts) {
    const s = result.summary, q = quote(s), F = s.findings || {};
    $('#res').hidden = false;
    $('#resT').textContent = (opts.project || 'Your model') + ' is ready';
    $('#resP').textContent = s.floors.length + (s.floors.length === 1 ? ' level' : ' levels') + ' (' + s.floors.join(', ') + ') · ' + (opts.drive === 'left' ? 'left' : 'right') + '-hand traffic · Run ID ' + runId;
    const tiles = [['Parking spaces', s.parking_spaces], ['Aisles / zones', s.aisles], ['Links', s.links], ['Connectors', s.connectors], ['Conflict areas', s.conflict_areas],
      ['Accessible', s.parking_by_type.Accessible || 0], ['EV', s.parking_by_type.EV || 0], ['Without an aisle', s.parking_without_aisle]];
    $('#tiles').innerHTML = tiles.map(([k, v]) => '<div class="tile"><b>' + Number(v).toLocaleString('en-IN') + '</b><span>' + k + '</span></div>').join('');
    $('#sev').innerHTML = '<span style="background:#D63B3B">' + (F.error || 0) + ' errors</span><span style="background:#C97F00">' + (F.warning || 0) + ' warnings</span><span style="background:#B026B8">' + (F.review || 0) + ' to review</span>';
    renderBuy(q);
    renderFiles(q);
    // preview = the report without its file list
    let html = new TextDecoder().decode(result.files['report.html']);
    html = html.replace(/<section><h2>Files<\/h2>[\s\S]*?<\/section>/, '');
    html = html.replace('</style>', 'header,.tiles,.sevs{display:none}main{padding-top:8px}.pane{height:62vh}</style>');
    const fr = $('#preview');
    if (fr.dataset.url) URL.revokeObjectURL(fr.dataset.url);
    fr.dataset.url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    fr.src = fr.dataset.url;
    $('#res').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderBuy(q) {
    const box = $('#buy'), s = result.summary;
    if (q.price === 0 || unlocked()) {
      box.className = 'buy ' + (unlocked() ? 'open' : 'free');
      box.innerHTML = unlocked()
        ? '<div><h3>Unlocked</h3><p>Thank you. All files below are ready to download. Re-running the same drawings with the same settings stays unlocked in this browser.</p></div>'
        : '<div><h3>Free pilot</h3><p>One level under ' + PILOT_BAYS + ' bays: all files are free to download. One free pilot per browser.</p></div><div class="amt">₹0</div>';
      return;
    }
    box.className = 'buy paid';
    if (q.price == null) {
      box.innerHTML = '<div><h3>Large project</h3><p>' + s.parking_spaces.toLocaleString('en-IN') + ' bays on ' + s.floors.length + ' levels is above our standard plans. Message us for a quote; the preview below is yours to check meanwhile.</p></div>' +
        '<a class="btn btn-ink big" target="_blank" rel="noopener" href="' + waMsg(buyText(q)) + '">Get a quote</a>';
      return;
    }
    const why = s.floors.length === 1 && s.parking_spaces <= PILOT_BAYS ? 'Your free pilot has been used in this browser.' : (s.floors.length > 1 ? s.floors.length + ' levels' : s.parking_spaces.toLocaleString('en-IN') + ' bays') + ' is beyond the free pilot (one level, ' + PILOT_BAYS + ' bays).';
    box.innerHTML = '<div><h3>' + esc(q.plan) + ': ' + inr(q.price) + '</h3><p>' + why + ' Check the preview below; when it looks right, unlock all the files.</p></div>' +
      '<button type="button" class="btn btn-amber big" id="buyBtn">Unlock files · ' + inr(q.price) + '</button>';
    $('#buyBtn').onclick = () => paywall(q);
  }

  const FILES = [
    ['model.inpx', 'INPX', 'Vissim network', 'Links, connectors, conflict areas, parking lots'],
    ['parking_inventory.xlsx', 'XLSX', 'Parking inventory', 'Zone, aisle and parking IDs with totals'],
    ['build_vissim.py', 'PY', 'Vissim COM build script', 'Run on your Vissim PC with network.json'],
    ['network.json', 'JSON', 'Network data', 'Used by build_vissim.py'],
    ['report.html', 'HTML', 'Summary and validation report', 'Open in any browser'],
    ['validation.csv', 'CSV', 'Validation findings', 'Every check with its location'],
  ];
  function renderFiles(q) {
    const open = q.price === 0 || unlocked();
    const overlays = Object.keys(result.files).filter((n) => /^overlay_.*\.svg$/.test(n)).map((n) => [n, 'SVG', 'Overlay ' + n.slice(8, -4), 'Your drawing with the model on top']);
    const rows = [['SmartCAD_results.zip', 'ZIP', 'Everything in one file', 'All the files below'], ...FILES, ...overlays];
    $('#files').innerHTML = rows.filter((r) => result.files[r[0]]).map((r, i) => '<li' + (i === 0 ? ' class="all"' : '') + '><span class="ext">' + r[1] + '</span><div class="d"><b>' + esc(r[2]) + '</b><span>' + esc(r[3]) + '</span></div>' +
      (open ? '<button type="button" class="btn ' + (i === 0 ? 'btn-amber' : 'btn-line') + '" data-dl="' + esc(r[0]) + '">Download</button>' : '<button type="button" class="btn btn-line" data-lock>🔒 Locked</button>') + '</li>').join('');
  }
  $('#files').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lock != null) { const q = quote(result.summary); if (q.price) paywall(q); else $('#buy').scrollIntoView({ behavior: 'smooth' }); return; }
    const n = b.dataset.dl; if (!n) return;
    const q = quote(result.summary);
    if (q.price === 0 && !unlocked()) store.set('smartcad-pilot', runId);
    const proj = ($('#project').value.trim() || 'SmartCAD').replace(/[^\w-]+/g, '_');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([result.files[n]]));
    a.download = n === 'SmartCAD_results.zip' ? proj + '_SmartCAD.zip' : n;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  // ------------------------------------------------------------------ paywall
  function buyText(q) {
    const s = result.summary;
    return 'Hi, I would like to buy SmartCAD files.\nProject: ' + ($('#project').value.trim() || '-') + '\nRun ID: ' + runId +
      '\nLevels: ' + s.floors.length + ' (' + s.floors.join(', ') + ')\nBays: ' + s.parking_spaces + '\nPlan: ' + q.plan + (q.price ? ' ' + inr(q.price) : '');
  }
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('The payment page could not load. Check your connection.')); document.head.appendChild(s); });
  }
  function done(how) {
    unlock(how); $('#pay').close();
    const q = quote(result.summary); renderBuy(q); renderFiles(q);
  }
  function paywall(q) {
    const dlg = $('#pay'), s = result.summary;
    $('#payPlan').textContent = q.plan;
    $('#payPrice').textContent = inr(q.price);
    $('#payWhat').textContent = (($('#project').value.trim() || 'Your project') + ' · ' + s.floors.length + (s.floors.length === 1 ? ' level' : ' levels') + ' · ' + s.parking_spaces.toLocaleString('en-IN') + ' bays. Prices exclude GST.');
    $('#payRun').textContent = runId;
    const key = C.razorpayKey;
    $('#payGo').hidden = !key; $('#payWa').hidden = !!key;
    $('#payWa').href = waMsg(buyText(q));
    $('#payNote').textContent = key ? 'UPI, cards and netbanking through Razorpay. Files unlock as soon as the payment goes through.'
      : 'Message us on WhatsApp: we send a UPI link, and after payment an unlock code for this Run ID.';
    $('#payTest').hidden = !local; $('#payErr').textContent = ''; $('#codeIn').value = '';
    $('#payTest').onclick = () => done('local-test');
    $('#codeGo').onclick = async () => {
      const want = (await sha('smartcad-unlock|' + runId + '|' + SALT)).slice(0, 8).toUpperCase();
      if ($('#codeIn').value.trim().toUpperCase() === want) done('code');
      else $('#payErr').textContent = 'That code does not match this Run ID (' + runId + '). Codes work for the same drawings and settings only.';
    };
    $('#payGo').onclick = async () => {
      $('#payErr').textContent = ''; $('#payGo').disabled = true;
      try {
        await loadScript('https://checkout.razorpay.com/v1/checkout.js');
        const id = await new Promise((res, rej) => {
          const rz = new window.Razorpay({
            key, amount: q.price * 100, currency: 'INR', name: 'SmartCAD by Inraa',
            description: ('SmartCAD ' + q.plan + ' · Run ' + runId).slice(0, 250), notes: { run_id: runId, bays: String(s.parking_spaces), levels: String(s.floors.length) },
            theme: { color: '#0E1420' }, handler: (r) => res(r.razorpay_payment_id),
            modal: { ondismiss: () => rej(new Error('Payment was cancelled.')) },
          });
          rz.on('payment.failed', (e) => rej(new Error((e.error && e.error.description) || 'Payment failed.')));
          rz.open();
        });
        done('razorpay:' + id);
      } catch (e) { $('#payErr').textContent = e.message; }
      finally { $('#payGo').disabled = false; }
    };
    dlg.showModal();
  }
})();
