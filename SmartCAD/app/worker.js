// Runs the SmartCAD Python engine in the browser with Pyodide. Drawings never leave the visitor's computer.
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
const ENGINE = ['__init__.py', 'config.py', 'geom.py', 'ingest.py', 'bays.py', 'network.py', 'parking.py', 'qc.py', 'exports.py', 'report.py', 'pipeline.py'];
let py = null;

const post = (type, data) => self.postMessage({ type, ...data });

async function boot() {
  if (py) return py;
  post('status', { text: 'Loading the SmartCAD engine (about 25 MB, first time only)…', pct: 5 });
  importScripts(PYODIDE + 'pyodide.js');
  py = await loadPyodide({ indexURL: PYODIDE });
  post('status', { text: 'Loading geometry libraries…', pct: 30 });
  await py.loadPackage(['numpy', 'shapely', 'micropip']);
  post('status', { text: 'Loading the CAD reader…', pct: 55 });
  await py.runPythonAsync("import micropip\nawait micropip.install(['ezdxf==1.4.5', 'openpyxl==3.1.5'])");
  post('status', { text: 'Loading SmartCAD…', pct: 70 });
  py.FS.mkdirTree('/sc/smartcad');
  const v = self.location.search.slice(1);
  for (const f of ENGINE) {
    const r = await fetch('../engine/smartcad/' + f + '?' + v);
    if (!r.ok) throw new Error('Could not load engine file ' + f);
    py.FS.writeFile('/sc/smartcad/' + f, await r.text());
  }
  py.runPython("import sys\nsys.path.insert(0, '/sc')");
  return py;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'boot') { await boot(); post('ready', {}); return; }
    if (m.type !== 'run') return;
    const P = await boot();
    post('status', { text: 'Reading your drawings…', pct: 75 });
    P.runPython("import shutil, os\nshutil.rmtree('/work', ignore_errors=True)\nos.makedirs('/work/in')\nos.makedirs('/work/out')");
    const inputs = [];
    m.files.forEach((f, i) => {
      const name = `/work/in/${i}_${f.name.replace(/[^\w.-]/g, '_')}`;
      P.FS.writeFile(name, f.data);
      inputs.push([name, f.floor]);
    });
    P.globals.set('INPUTS', P.toPy(inputs));
    P.globals.set('OPTS', P.toPy(m.opts));
    P.globals.set('jslog', (t) => post('log', { text: t }));
    post('status', { text: 'Counting bays and building the network…', pct: 82 });
    const res = P.runPython(`
import json, os, zipfile
from smartcad.config import Config
from smartcad.pipeline import run
cfg = Config()
cfg.drive_side = OPTS['drive']
cfg.floor_height = float(OPTS['floor_height'])
if OPTS.get('units'): cfg.units = OPTS['units']
inputs = [tuple(x) for x in INPUTS]
import traceback
try:
    summ, findings = run(inputs, '/work/out', cfg, OPTS.get('project') or 'SmartCAD project', log=jslog)
except SystemExit as ex:
    raise
except BaseException as ex:
    TB = traceback.format_exc()
    raise RuntimeError(TB)
with zipfile.ZipFile('/work/SmartCAD_results.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for n in sorted(os.listdir('/work/out')):
        z.write('/work/out/' + n, n)
json.dumps({'summary': summ, 'findings': findings, 'files': sorted(os.listdir('/work/out'))})
`);
    const out = JSON.parse(res);
    const files = {};
    for (const n of out.files) files[n] = P.FS.readFile('/work/out/' + n);
    files['SmartCAD_results.zip'] = P.FS.readFile('/work/SmartCAD_results.zip');
    post('done', { ...out, files });
  } catch (err) {
    let msg = String(err && err.message || err);
    post('log', { text: msg });
    const sys = msg.match(/SystemExit: (.*)/);
    if (sys) msg = sys[1];
    else if (msg.includes('Traceback')) msg = msg.trim().split('\n').slice(-1)[0];
    post('error', { text: msg });
  }
};
