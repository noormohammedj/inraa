// 2-3D carving viewer: the carved panel hung on a wall, in wood, under a movable raking light.
// Also renders presentation stills, records a film, and exports STL / OBJ (millimetres, Z up, for CNC) and GLB (metres).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

export const FINISHES = {
  teak: { name: 'Teak', base: [168, 110, 58], grain: [118, 70, 32], rough: .55 },
  rosewood: { name: 'Rosewood', base: [112, 52, 36], grain: [62, 26, 18], rough: .45 },
  sheesham: { name: 'Sheesham', base: [146, 88, 48], grain: [92, 50, 24], rough: .5 },
  maple: { name: 'Natural maple', base: [222, 186, 138], grain: [184, 140, 92], rough: .6 },
};
const ease = t => .5 - Math.cos(Math.PI * t) / 2;

function woodTexture(f, aspect) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = Math.max(256, Math.round(2048 / aspect));
  const x = c.getContext('2d');
  let seed = 11; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  x.fillStyle = `rgb(${f.base})`; x.fillRect(0, 0, c.width, c.height);
  // growth bands: broad, slightly darker and lighter streaks that wander along the length
  for (let i = 0; i < 46; i++) {
    const y0 = rnd() * c.height, hgt = 8 + rnd() * 60, amp = 6 + rnd() * 30, fr = .0015 + rnd() * .003, ph = rnd() * 6.28, dark = rnd() > .45;
    x.fillStyle = dark ? `rgba(${f.grain},${.08 + rnd() * .14})` : `rgba(255,240,215,${.04 + rnd() * .08})`;
    x.beginPath();
    for (let px = 0; px <= c.width; px += 24) { const y = y0 + Math.sin(px * fr + ph) * amp + Math.sin(px * fr * 3.1) * amp * .25; px ? x.lineTo(px, y) : x.moveTo(px, y); }
    for (let px = c.width; px >= 0; px -= 24) { const y = y0 + hgt * (.6 + .4 * Math.sin(px * .004 + ph)) + Math.sin(px * fr + ph) * amp; x.lineTo(px, y); }
    x.fill();
  }
  // fine pores: short, broken dark flecks along the grain
  for (let i = 0; i < 9000; i++) {
    const px = rnd() * c.width, py = rnd() * c.height, len = 6 + rnd() * 40;
    x.fillStyle = `rgba(${f.grain},${.05 + rnd() * .16})`; x.fillRect(px, py, len, .8 + rnd() * 1.2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export class PanelStage {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0xe9e2d6);
    s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
    s.environmentIntensity = .35;
    this.camera = new THREE.PerspectiveCamera(32, 1, .05, 200);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = .08;
    this.controls.minAzimuthAngle = -1.1; this.controls.maxAzimuthAngle = 1.1;
    this.controls.minPolarAngle = .6; this.controls.maxPolarAngle = 2.0;
    this.hemi = new THREE.HemisphereLight(0xfff6ea, 0x8a7a66, .45); s.add(this.hemi);
    const k = this.key = new THREE.DirectionalLight(0xfff1dc, 3.2);
    k.castShadow = true; k.shadow.mapSize.set(4096, 4096); k.shadow.bias = -.0002; k.shadow.normalBias = .004;
    s.add(k, k.target);
    this.fill = new THREE.DirectionalLight(0xdfe8ff, .35); s.add(this.fill);
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: 0xece4d6, roughness: .95 }));
    this.wall.receiveShadow = true; s.add(this.wall);
    this.lightAngle = -35;
    this.clock = new THREE.Clock();
    new ResizeObserver(() => this.fit()).observe(host); this.fit();
    r.setAnimationLoop(() => this.tick());
  }
  fit() {
    if (this.rec) return;
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  build(geo, p, finish = 'teak', name = 'Carved panel', normalCanvas = null) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.map?.dispose(); this.mesh.material.normalMap?.dispose(); }
    this.p = p; this.name = name;
    const f = FINISHES[finish] || FINISHES.teak;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(f, p.width / p.height), vertexColors: true, roughness: f.rough, metalness: 0, name: f.name + ' wood' });
    if (normalCanvas) { const nt = new THREE.CanvasTexture(normalCanvas); nt.anisotropy = 8; mat.normalMap = nt; mat.normalScale.set(1, 1); }
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.name = name; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.position.set(0, p.height / 2 + .9, .01);
    this.scene.add(this.mesh);
    this.wall.position.set(0, 4, 0);
    this.center = new THREE.Vector3(0, p.height / 2 + .9, (p.base + p.depth) / 2);
    const S = Math.max(p.width, p.height * 2);
    const sh = this.key.shadow.camera; sh.left = sh.bottom = -S * .7; sh.right = sh.top = S * .7; sh.near = .1; sh.far = S * 6; sh.updateProjectionMatrix();
    this.setLight(this.lightAngle);
    this.home(true);
  }
  setFinish(finish) {
    const f = FINISHES[finish]; if (!f || !this.mesh) return;
    this.mesh.material.map.dispose(); this.mesh.material.map = woodTexture(f, this.p.width / this.p.height); this.mesh.material.roughness = f.rough; this.mesh.material.name = f.name + ' wood'; this.mesh.material.needsUpdate = true;
  }
  // raking light: angle in degrees around the panel (negative = from the left), always from above
  setLight(deg) {
    this.lightAngle = deg; if (!this.center) return;
    const a = deg * Math.PI / 180, S = Math.max(this.p.width, this.p.height * 2), c = this.center;
    this.key.position.set(c.x + Math.sin(a) * S * 1.2, c.y + S * .55, c.z + Math.cos(a) * S * .55 + .3);
    this.key.target.position.copy(c);
    this.fill.position.set(c.x - Math.sin(a) * S, c.y, c.z + S);
  }
  pose(az, el, dist) {
    const c = this.center, D = this.fitDist() * dist;
    return new THREE.Vector3(c.x + Math.sin(az) * Math.cos(el) * D, c.y + Math.sin(el) * D, c.z + Math.cos(az) * Math.cos(el) * D);
  }
  fitDist() {
    const v = THREE.MathUtils.degToRad(this.camera.fov) / 2, hh = Math.atan(Math.tan(v) * this.camera.aspect);
    return Math.max(this.p.height * .62 / Math.tan(v), this.p.width * .58 / Math.tan(hh));
  }
  home(instant) {
    const to = this.pose(-.28, .08, 1);
    if (instant) { this.camera.position.copy(to); this.controls.target.copy(this.center); this.controls.update(); return; }
    this.tween = { from: this.camera.position.clone(), to, t0: performance.now(), ms: 800 };
  }
  tick() {
    if (this.rec) {
      const t = Math.min(1, (performance.now() - this.rec.t0) / this.rec.ms);
      this.rec.path(t); this.rec.progress?.(t); this.renderer.render(this.scene, this.camera);
      if (t >= 1 && !this.rec.ending) { this.rec.ending = true; setTimeout(() => this.rec.stop(), 250); }
      return;
    }
    if (this.tween) {
      const tw = this.tween, t = Math.min(1, (performance.now() - tw.t0) / tw.ms);
      this.camera.position.lerpVectors(tw.from, tw.to, ease(t)); this.camera.lookAt(this.controls.target);
      if (t >= 1) this.tween = null;
    } else this.controls.update();
    if (this.mesh) this.renderer.render(this.scene, this.camera);
  }
  // still images at 2400 × 1350 (or a custom size)
  async renders(w = 2400, h = 1350) {
    const cam = this.camera, r = this.renderer, prev = { pos: cam.position.clone(), light: this.lightAngle };
    this.rec = { t0: 0, ms: 1, path: () => {}, stop: () => {}, ending: true };
    r.setPixelRatio(1); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const views = [['Front', 0, .02, 1, -30], ['Raking light', -.22, .06, 1, -70], ['Three quarter', -.75, .12, .95, -40]];
    const out = [];
    for (const [label, az, el, d, light] of views) {
      this.setLight(light); cam.position.copy(this.pose(az, el, d)); cam.lookAt(this.center); r.render(this.scene, cam);
      out.push({ label, blob: await new Promise(res => r.domElement.toBlob(res, 'image/png')) });
    }
    // detail: close on the picture's busiest part, the upper third
    this.setLight(-55);
    const c = this.center.clone().add(new THREE.Vector3(0, this.p.height * .18, 0));
    cam.position.copy(c.clone().add(new THREE.Vector3(-this.p.width * .06, this.p.height * .05, this.fitDist() * .32))); cam.lookAt(c); r.render(this.scene, cam);
    out.push({ label: 'Detail', blob: await new Promise(res => r.domElement.toBlob(res, 'image/png')) });
    this.rec = null; this.setLight(prev.light); cam.position.copy(prev.pos); cam.lookAt(this.center);
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.fit();
    return out;
  }
  // film: the light sweeps across the carving while the camera drifts
  record(progress) {
    const list = [['video/mp4;codecs=avc1.640028', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];
    const type = window.MediaRecorder && list.find(([m]) => MediaRecorder.isTypeSupported(m));
    if (!type) return Promise.reject(new Error('This browser cannot record video. Use Chrome, Edge or Safari.'));
    return new Promise((resolve, reject) => {
      const el = this.renderer.domElement, cam = this.camera, prevLight = this.lightAngle, prevPos = cam.position.clone();
      this.renderer.setPixelRatio(1); this.renderer.setSize(1920, 1080, false); cam.aspect = 16 / 9; cam.updateProjectionMatrix();
      el.classList.add('rec');
      const stream = el.captureStream(30), chunks = [];
      let mr; try { mr = new MediaRecorder(stream, { mimeType: type[0], videoBitsPerSecond: 14e6 }); } catch (e) { return reject(e); }
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop()); this.rec = null; el.classList.remove('rec');
        this.setLight(prevLight); cam.position.copy(prevPos); cam.lookAt(this.center);
        this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.fit();
        resolve({ blob: new Blob(chunks, { type: type[0].split(';')[0] }), ext: type[1] });
      };
      const C = this.center;
      this.rec = {
        t0: performance.now(), ms: 14000, progress, stop: () => mr.state !== 'inactive' && mr.stop(),
        path: t => {
          const e = ease(t);
          this.setLight(-80 + 160 * e);
          if (t < .55) { const u = ease(t / .55); cam.position.copy(this.pose(-.5 + .5 * u, .1 - .06 * u, 1.05 - .1 * u)); cam.lookAt(C); }
          else { const u = ease((t - .55) / .45), f = C.clone().add(new THREE.Vector3(-this.p.width * .04 * u, this.p.height * .16 * u, 0)); cam.position.copy(this.pose(.05 * u, .04, .95 - .55 * u)).add(new THREE.Vector3(0, this.p.height * .16 * u, 0)); cam.lookAt(f); }
        },
      };
      mr.start(500);
    });
  }
  cancelRecording() { if (this.rec && !this.rec.still) this.rec.ms = 1; }
  // CNC files lie flat, carving facing up (Z), in millimetres
  exportMesh(forCNC) {
    const g = this.mesh.geometry.clone();
    if (forCNC) { g.scale(1000, 1000, 1000); }
    const m = new THREE.Mesh(g, this.mesh.material); m.name = this.name;
    return m;
  }
  async exportFile(kind) {
    if (kind === 'glb') {
      const m = this.exportMesh(false); m.rotation.set(0, 0, 0);
      const buf = await new GLTFExporter().parseAsync(m, { binary: true });
      return new Blob([buf], { type: 'model/gltf-binary' });
    }
    const m = this.exportMesh(true); m.updateMatrixWorld(true);
    if (kind === 'stl') return new Blob([new STLExporter().parse(m, { binary: true })], { type: 'model/stl' });
    if (kind === 'obj') return new Blob([new OBJExporter().parse(m)], { type: 'text/plain' });
    throw new Error('Unknown format ' + kind);
  }
}
