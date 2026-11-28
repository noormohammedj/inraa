// 2-3D studio: the 3D scene, orbit / top / walk views, film recording and file export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { extrude } from './engine.js';

const BG = 0xf3eee4, EYE = 1.6;
const ease = t => 0.5 - Math.cos(Math.PI * t) / 2;

function woodTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const x = c.getContext('2d');
  const rows = 8, ph = c.height / rows;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < rows; r++) {
    let px = -rnd() * 600;
    while (px < c.width) {
      const len = 380 + rnd() * 420, tone = 182 + rnd() * 26;
      x.fillStyle = `rgb(${tone}, ${tone * 0.8 | 0}, ${tone * 0.58 | 0})`;
      x.fillRect(px, r * ph, len, ph);
      x.globalAlpha = 0.08;
      for (let k = 0; k < 14; k++) { x.fillStyle = rnd() > 0.5 ? '#5b3b1e' : '#fff3df'; x.fillRect(px, r * ph + rnd() * ph, len, 1 + rnd() * 2); }
      x.globalAlpha = 1; x.fillStyle = 'rgba(70,45,25,.45)'; x.fillRect(px, r * ph, 2, ph);
      px += len;
    }
    x.fillStyle = 'rgba(70,45,25,.35)'; x.fillRect(0, r * ph, c.width, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / 3.2, 1 / 3.2);
  return t;
}

export class Studio {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(r.domElement);

    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(BG);
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 4000);
    this.camera.rotation.order = 'YXZ';
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this.hemi = new THREE.HemisphereLight(0xfff8ee, 0xcfc2ad, 0.7); s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0db, 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    s.add(sun, sun.target);

    this.mats = {
      wall: new THREE.MeshStandardMaterial({ color: 0xf6f1e8, roughness: 0.93, name: 'Wall plaster' }),
      cap: new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.85, name: 'Wall section' }),
      floor: new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(), roughness: 0.62, name: 'Floor' }),
      stone: new THREE.MeshStandardMaterial({ color: 0xd6cab6, roughness: 0.96, name: 'Plinth' }),
      roof: new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.95, name: 'Ceiling' }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0xbcd3d6, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, name: 'Glass' }),
      ground: new THREE.MeshStandardMaterial({ color: 0xe7dece, roughness: 1 }),
    };

    this.mode = 'orbit';
    this.walk = { yaw: 0, pitch: 0, keys: new Set(), drag: null, pad: 0 };
    this.clock = new THREE.Clock();
    this.lookAhead = new THREE.Vector3();
    this.bindWalk();
    new ResizeObserver(() => this.fit()).observe(host);
    this.fit();
    r.setAnimationLoop(() => this.tick());
  }

  fit() {
    if (this.rec) return;
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  build(an, dims, tour, name) {
    if (this.model) {
      this.scene.remove(this.model, this.ground, this.roof);
      this.model.traverse(o => o.geometry && o.geometry.dispose());
      this.roof.traverse(o => o.geometry && o.geometry.dispose());
      this.ground.geometry.dispose();
    }
    this.an = an; this.dims = dims; this.tour = tour;
    const H = dims.height, P = dims.plinth, M = this.mats;
    const mesh = (geo, mat, nm, cast = true) => { const m = new THREE.Mesh(geo, mat); m.name = nm; m.castShadow = cast; m.receiveShadow = true; return m; };

    const wall = extrude(an.wall, an, 0, H), base = extrude(an.foot, an, -P, 0), roof = extrude(an.foot, an, H, H + 0.15);
    this.model = new THREE.Group(); this.model.name = name || '2-3D model';
    this.model.add(
      mesh(wall.side, M.wall, 'Walls'), mesh(wall.top, M.cap, 'Wall tops'), mesh(wall.bottom, M.wall, 'Wall base', false),
      mesh(base.top, M.floor, 'Floor', false), mesh(base.side, M.stone, 'Plinth'), mesh(base.bottom, M.stone, 'Plinth base', false),
    );
    // Openings: lintel over every door and window, a sill and glass in each window.
    const head = Math.min(2.1, H * 0.8), sill = Math.min(0.9, head * 0.45), opens = an.doors.map((v, i) => v | an.windows[i]);
    const lint = extrude(opens, an, head, H), sil = extrude(an.windows, an, 0, sill), gl = extrude(an.windows, an, sill, head);
    const glass = mesh(gl.side, M.glass, 'Glass', false); glass.renderOrder = 2;
    this.model.add(
      mesh(lint.side, M.wall, 'Lintels'), mesh(lint.top, M.cap, 'Lintel tops'), mesh(lint.bottom, M.wall, 'Lintel soffits'),
      mesh(sil.side, M.wall, 'Sills'), mesh(sil.top, M.wall, 'Sill tops'), glass,
    );
    this.roof = new THREE.Group(); this.roof.name = 'Ceiling';
    this.roof.add(mesh(roof.bottom, M.roof, 'Ceiling', true), mesh(roof.side, M.roof, 'Ceiling edge'), mesh(roof.top, M.roof, 'Roof'));
    this.roof.visible = false;

    const size = this.size = Math.max(an.width, an.depth, H * 2);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(size * 8, 96), M.ground);
    this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = -P - 0.002; this.ground.receiveShadow = true;
    this.scene.add(this.model, this.roof, this.ground);
    this.scene.fog = new THREE.Fog(BG, size * 2.6, size * 7);

    const sh = this.sun.shadow.camera, e = size * 0.85;
    sh.left = -e; sh.right = e; sh.top = e; sh.bottom = -e; sh.near = 0.5; sh.far = size * 6; sh.updateProjectionMatrix();
    this.sun.position.set(-size * 0.9, size * 1.6, size * 1.1); this.sun.target.position.set(0, 0, 0);

    this.center = new THREE.Vector3(0, H * 0.25, 0);
    this.setMode('orbit', true);
  }

  /* ---------- Views ---------- */
  orbitPose(ang, elev, rad) {
    const c = this.center;
    return { pos: new THREE.Vector3(c.x + Math.sin(ang) * Math.cos(elev) * rad, c.y + Math.sin(elev) * rad, c.z + Math.cos(ang) * Math.cos(elev) * rad), target: c.clone() };
  }
  setMode(mode, instant) {
    const prev = this.mode; this.mode = mode;
    this.roof.visible = mode === 'walk';
    this.hemi.intensity = mode === 'walk' ? 0.85 : 0.7;
    this.scene.environmentIntensity = mode === 'walk' ? 0.75 : 0.55;
    this.controls.enabled = mode !== 'walk';
    this.renderer.domElement.style.cursor = mode === 'walk' ? 'grab' : '';
    if (mode === 'walk') return this.enterWalk();
    const pose = mode === 'top' ? { pos: new THREE.Vector3(0.001, this.size * 1.9, 0.01), target: new THREE.Vector3() } : this.orbitPose(-0.7, 0.62, this.size * 1.8);
    this.camera.fov = 42; this.camera.updateProjectionMatrix();
    if (instant || prev === 'walk') { this.camera.position.copy(pose.pos); this.controls.target.copy(pose.target); this.controls.update(); return; }
    this.tween = { from: this.camera.position.clone(), fromT: this.controls.target.clone(), to: pose.pos, toT: pose.target, t0: performance.now(), ms: 900 };
  }

  enterWalk() {
    const pts = this.tour?.points;
    let p = pts ? pts[0].clone() : this.bestSpot(), ahead = pts?.[1] || new THREE.Vector3(0, 0, -1).add(p);
    this.camera.position.set(p.x, EYE, p.z);
    this.walk.yaw = Math.atan2(-(ahead.x - p.x), -(ahead.z - p.z)); this.walk.pitch = 0;
    this.camera.fov = 70; this.camera.updateProjectionMatrix();
  }
  bestSpot() {
    const { dist, w, cx, cy, sx, sz } = this.an; let bi = 0;
    for (let i = 0; i < dist.length; i++) if (dist[i] > dist[bi]) bi = i;
    return new THREE.Vector3((bi % w + 0.5 - cx) * sx, 0, (((bi / w) | 0) + 0.5 - cy) * sz);
  }
  walkable(x, z) {
    const { dist, w, h, cx, cy, sx, sz, cell } = this.an;
    const px = Math.floor(x / sx + cx), py = Math.floor(z / sz + cy);
    if (px < 0 || py < 0 || px >= w || py >= h) return false;
    return dist[py * w + px] * cell >= 0.22;
  }
  bindWalk() {
    const el = this.renderer.domElement, W = this.walk;
    el.addEventListener('pointerdown', e => { if (this.mode !== 'walk' || this.rec) return; W.drag = { x: e.clientX, y: e.clientY, yaw: W.yaw, pitch: W.pitch }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
    el.addEventListener('pointermove', e => {
      if (!W.drag) return;
      W.yaw = W.drag.yaw + (e.clientX - W.drag.x) * 0.005;
      W.pitch = Math.max(-1.2, Math.min(1.2, W.drag.pitch + (e.clientY - W.drag.y) * 0.004));
    });
    const up = () => { W.drag = null; if (this.mode === 'walk') el.style.cursor = 'grab'; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    addEventListener('keydown', e => { if (this.mode === 'walk' && !e.target.closest('input,textarea')) { W.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); } });
    addEventListener('keyup', e => W.keys.delete(e.code));
    addEventListener('blur', () => W.keys.clear());
  }
  stepWalk(dt) {
    const W = this.walk, k = W.keys;
    let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + W.pad;
    let s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if (k.has('ArrowLeft')) W.yaw += dt * 1.6; if (k.has('ArrowRight')) W.yaw -= dt * 1.6;
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3 : 1.5) * dt;
    const c = this.camera.position;
    const dx = (-Math.sin(W.yaw) * f + Math.cos(W.yaw) * s) * speed, dz = (-Math.cos(W.yaw) * f - Math.sin(W.yaw) * s) * speed;
    if (dx && this.walkable(c.x + dx, c.z)) c.x += dx;
    if (dz && this.walkable(c.x, c.z + dz)) c.z += dz;
    c.y = EYE;
    this.camera.rotation.set(W.pitch, W.yaw, 0);
  }

  tick() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.rec) {
      const t = Math.min(1, (performance.now() - this.rec.t0) / this.rec.ms);
      this.rec.path(t); this.rec.progress?.(t);
      this.renderer.render(this.scene, this.camera);
      if (t >= 1 && !this.rec.ending) { this.rec.ending = true; setTimeout(() => this.rec.stop(), 250); }
      return;
    }
    if (this.tween) {
      const tw = this.tween, t = Math.min(1, (performance.now() - tw.t0) / tw.ms), e = ease(t);
      this.camera.position.lerpVectors(tw.from, tw.to, e); this.controls.target.lerpVectors(tw.fromT, tw.toT, e);
      if (t >= 1) this.tween = null;
      this.camera.lookAt(this.controls.target);
    } else if (this.mode === 'walk') this.stepWalk(dt);
    else this.controls.update();
    if (this.model) this.renderer.render(this.scene, this.camera);
  }

  /* ---------- Films ---------- */
  static videoType() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
    const list = [['video/mp4;codecs=avc1.640028', 'mp4'], ['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm']];
    for (const [m, ext] of list) if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext };
    return null;
  }
  record(kind, progress) {
    const type = Studio.videoType();
    if (!type) return Promise.reject(new Error('This browser cannot record video. Use Chrome, Edge or Safari.'));
    const path = kind === 'walk' ? this.walkPath() : this.orbitPath();
    if (!path) return Promise.reject(new Error('No walkable rooms were found in this plan.'));
    return new Promise((resolve, reject) => {
      const el = this.renderer.domElement, prevMode = this.mode;
      this.roof.visible = kind === 'walk';
      this.hemi.intensity = kind === 'walk' ? 0.85 : 0.7; this.scene.environmentIntensity = kind === 'walk' ? 0.75 : 0.55;
      this.renderer.setPixelRatio(1); this.renderer.setSize(1920, 1080, false);
      this.camera.aspect = 16 / 9; this.camera.fov = kind === 'walk' ? 68 : 38; this.camera.updateProjectionMatrix();
      el.classList.add('rec');
      const stream = el.captureStream(30), chunks = [];
      let mr;
      try { mr = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 14e6 }); } catch (e) { return reject(e); }
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        this.rec = null; el.classList.remove('rec');
        this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.fit();
        this.setMode(prevMode, true);
        resolve({ blob: new Blob(chunks, { type: type.mime.split(';')[0] }), ext: type.ext, seconds: path.ms / 1000 });
      };
      this.rec = { t0: performance.now(), ms: path.ms, path: path.fn, progress, stop: () => mr.state !== 'inactive' && mr.stop() };
      this.lookAhead.set(NaN, 0, 0);
      mr.start(500);
    });
  }
  cancelRecording() { if (this.rec) { this.rec.ms = 1; } }

  orbitPath() {
    const cam = this.camera, c = this.center, S = this.size;
    return {
      ms: 14000, fn: t => {
        const e = ease(t), ang = -0.9 + t * Math.PI * 2 * 0.92 + e * 0.5;
        const elev = 0.95 - e * 0.55, rad = S * (1.85 - e * 0.5);
        cam.position.set(c.x + Math.sin(ang) * Math.cos(elev) * rad, c.y + Math.sin(elev) * rad, c.z + Math.cos(ang) * Math.cos(elev) * rad);
        cam.lookAt(c);
      },
    };
  }
  walkPath() {
    const pts = this.tour?.points; if (!pts || pts.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p.x, EYE, p.z)), false, 'centripetal', 0.5);
    const len = curve.getLength(), ms = Math.min(75, Math.max(16, len / 1.15)) * 1000;
    const cam = this.camera, look = this.lookAhead, tmp = new THREE.Vector3();
    return {
      ms, fn: t => {
        const u = ease(t) * 0.04 + t * 0.96;
        curve.getPointAt(Math.min(1, u), cam.position);
        curve.getPointAt(Math.min(1, u + 1.6 / len), tmp);
        if (u > 0.995) tmp.copy(cam.position).add(curve.getTangentAt(1));
        if (Number.isNaN(look.x)) look.copy(tmp); else look.lerp(tmp, 0.08);
        cam.lookAt(look.x, EYE - 0.08, look.z);
      },
    };
  }

  /* ---------- Files ---------- */
  exportGroup() {
    const g = new THREE.Group(); g.name = this.model.name;
    this.model.children.forEach(m => m.geometry.attributes.position.count && g.add(new THREE.Mesh(m.geometry, m.material).copy(m, false)));
    return g;
  }
  async exportFile(kind) {
    const g = this.exportGroup(); g.updateMatrixWorld(true);
    if (kind === 'glb') {
      const buf = await new GLTFExporter().parseAsync(g, { binary: true });
      return new Blob([buf], { type: 'model/gltf-binary' });
    }
    if (kind === 'obj') return new Blob([new OBJExporter().parse(g)], { type: 'text/plain' });
    if (kind === 'stl') return new Blob([new STLExporter().parse(g, { binary: true })], { type: 'model/stl' });
    if (kind === 'usdz') {
      const ex = new USDZExporter();
      const buf = ex.parseAsync ? await ex.parseAsync(g, { quickLookCompatible: true }) : await ex.parse(g);
      return new Blob([buf], { type: 'model/vnd.usdz+zip' });
    }
    throw new Error('Unknown format ' + kind);
  }
  async renders() {
    const out = [], r = this.renderer, cam = this.camera, prev = { pos: cam.position.clone(), rot: cam.rotation.clone(), fov: cam.fov, mode: this.mode };
    const views = [['Perspective', this.orbitPose(-0.7, 0.55, this.size * 1.45)], ['Aerial', this.orbitPose(2.3, 0.9, this.size * 1.5)], ['Plan', { pos: new THREE.Vector3(0.001, this.size * 1.9, 0.01), target: new THREE.Vector3() }], ['Front', this.orbitPose(0, 0.18, this.size * 1.4)]];
    r.setPixelRatio(1); r.setSize(2400, 1350, false); cam.aspect = 16 / 9; cam.fov = 38; cam.updateProjectionMatrix();
    this.roof.visible = false; this.hemi.intensity = 0.7;
    this.rec = { t0: 0, ms: 1, path: () => {}, stop: () => {}, ending: true, still: true };
    for (const [label, v] of views) {
      cam.position.copy(v.pos); cam.lookAt(v.target); r.render(this.scene, cam);
      out.push({ label, blob: await new Promise(res => r.domElement.toBlob(res, 'image/png')) });
    }
    this.rec = null;
    cam.position.copy(prev.pos); cam.rotation.copy(prev.rot); cam.fov = prev.fov;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.fit();
    this.setMode(prev.mode, true);
    return out;
  }
}
