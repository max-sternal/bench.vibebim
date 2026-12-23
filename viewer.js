// Small 3D viewer for pre-tessellated IFC models. One WebGL context draws into any number of 2D canvases.
import * as T from './vendor/vbb-three.min.js';

export const CLASSES = [
  { id: 'WALL', en: 'Walls', de: 'Wände', c: 0xe2dbcb, d: 0xcfc6b2 },
  { id: 'SLAB', en: 'Slabs', de: 'Decken', c: 0xa5adb8, d: 0x8d96a3 },
  { id: 'ROOF', en: 'Roof', de: 'Dach', c: 0xc06a4c, d: 0xc06a4c },
  { id: 'STAIR', en: 'Stairs, ramps', de: 'Treppen, Rampen', c: 0xe5b04a, d: 0xe5b04a },
  { id: 'WINDOW', en: 'Windows, glass', de: 'Fenster, Glas', c: 0x5fa8e6, d: 0x5fa8e6 },
  { id: 'DOOR', en: 'Doors', de: 'Türen', c: 0x7d573d, d: 0x9a6f50 },
  { id: 'SPACE', en: 'Rooms', de: 'Räume', c: 0x00b894, d: 0x00b894 },
  { id: 'OTHER', en: 'Other', de: 'Sonstige', c: 0x8fae7a, d: 0x8fae7a },
];
const colour = Object.fromEntries(CLASSES.map(k => [k.id, k]));
const HOT = 0xf47230;

export function classOf(el) {
  const c = el.u || el.c; // u is the class of the element it is a part of
  if (/^(STAIR|RAILING|RAMP)/.test(c)) return 'STAIR';
  if (/^(CURTAINWALL|PLATE)/.test(c)) return 'WINDOW';
  return colour[c] ? c : 'OTHER';
}

const dark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};

let gl = null, glFailed = false;
const MAXW = 1800, MAXH = 1200;
function renderer() {
  if (gl || glFailed) return gl;
  try {
    gl = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    gl.setPixelRatio(1);
    gl.setSize(MAXW, MAXH, false);
    gl.setScissorTest(true);
  } catch (e) { glFailed = true; }
  return gl;
}

const cache = new Map();
export function loadModel(id) {
  if (!cache.has(id)) {
    cache.set(id, fetch(`data/models/${id}.json`).then(r => {
      if (!r.ok) throw new Error(`model ${id}: ${r.status}`);
      return r.json();
    }).then(decode));
  }
  return cache.get(id);
}

const bytes = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
function decode(m) {
  const max = m.min.map((v, i) => v + m.size[i]);
  const parts = m.els.map(el => {
    const q = new Uint16Array(bytes(el.p).buffer), pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) pos[i] = q[i] / 65535 * m.size[i % 3] + m.min[i % 3];
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setIndex(new T.BufferAttribute(new Uint16Array(bytes(el.i).buffer), 1));
    return { name: el.n, ifc: el.c, guid: el.g, cls: classOf(el), geo, edges: new T.EdgesGeometry(geo, 28) };
  });
  return { min: m.min, max, size: m.size, parts };
}

// A rig holds the camera angles. Views that share one turn together.
export class Rig {
  constructor(az = 0.62, el = 0.5, zoom = 1) { Object.assign(this, { az, el, zoom, views: new Set() }); }
  draw() { this.views.forEach(v => v.request()); }
  turn(dx, dy) {
    this.az -= dx * 0.008;
    this.el = Math.max(-0.2, Math.min(1.5, this.el + dy * 0.008));
    this.draw();
  }
  scale(f) { this.zoom = Math.max(0.4, Math.min(4000, this.zoom * f)); this.draw(); }
}

const live = new Set();
export class View {
  constructor(canvas, rig, { onPick = null, pageScroll = true } = {}) {
    Object.assign(this, { canvas, rig, onPick, model: null, frame: null, hidden: new Set(['SPACE']), hot: null, picked: null, queued: false });
    this.scene = new T.Scene();
    this.group = new T.Group();
    this.scene.add(this.group);
    this.scene.add(new T.HemisphereLight(0xffffff, 0x8c8c96, 1.9));
    this.sun = new T.DirectionalLight(0xffffff, 2.1);
    this.scene.add(this.sun, this.sun.target);
    this.camera = new T.OrthographicCamera();
    canvas.style.touchAction = pageScroll ? 'pan-y' : 'none';
    let from = null, moved = 0;
    canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; moved = 0; });
    canvas.addEventListener('pointermove', e => {
      if (!from) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) { try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ } }
      from = [e.clientX, e.clientY];
      rig.turn(dx, dy);
    });
    const end = e => { if (from && moved <= 5 && e.type === 'pointerup' && this.onPick) this.pick(e); from = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
      if (k) { e.preventDefault(); rig.turn(...k); }
      if (e.key === '+') rig.scale(1.25);
      if (e.key === '-') rig.scale(0.8);
    });
    this.size = new ResizeObserver(() => this.request());
    this.size.observe(canvas);
    rig.views.add(this);
    live.add(this);
  }

  dispose() { this.size.disconnect(); this.rig.views.delete(this); live.delete(this); this.clear(); }
  clear() {
    for (const o of [...this.group.children]) { this.group.remove(o); o.material.dispose(); }
  }

  // frame: optional second model whose box also has to fit (keeps two views at the same scale)
  setModel(model, frame = null) { this.model = model; this.frame = frame; this.build(); }

  build() {
    this.clear();
    if (!this.model) return;
    const night = dark();
    for (const p of this.model.parts) {
      const k = colour[p.cls], glass = p.cls === 'WINDOW' || p.cls === 'SPACE';
      const mesh = new T.Mesh(p.geo, new T.MeshLambertMaterial({
        color: night ? k.d : k.c, flatShading: true, side: T.DoubleSide, transparent: true,
        opacity: p.cls === 'SPACE' ? 0.28 : glass ? 0.62 : 1,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      }));
      const line = new T.LineSegments(p.edges, new T.LineBasicMaterial({ color: night ? 0x0b0d11 : 0x3a4048, transparent: true, opacity: 0.7 }));
      mesh.userData.part = line.userData.part = p;
      this.group.add(mesh, line);
    }
    this.style();
  }

  style() {
    const night = dark();
    for (const o of this.group.children) {
      const p = o.userData.part, isHot = this.picked ? this.picked === p : this.hot ? this.hot(p) : null;
      o.visible = !this.hidden.has(p.cls) || isHot === true;
      const m = o.material, base = p.cls === 'SPACE' ? 0.28 : p.cls === 'WINDOW' ? 0.62 : 1;
      const k = colour[p.cls];
      if (o.isMesh) {
        m.color.setHex(isHot ? HOT : night ? k.d : k.c);
        m.opacity = isHot === false ? 0.1 : isHot ? Math.max(base, 0.8) : base;
        m.depthWrite = m.opacity > 0.9;
      } else m.opacity = isHot === false ? 0.22 : 0.7;
    }
    this.request();
  }

  request() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  place(w, h) {
    const a = this.model, b = this.frame || a;
    const lo = a.min.map((v, i) => Math.min(v, b.min[i])), hi = a.max.map((v, i) => Math.max(v, b.max[i]));
    const mid = new T.Vector3(...lo.map((v, i) => (v + hi[i]) / 2));
    const { az, el, zoom } = this.rig;
    const right = new T.Vector3(Math.cos(az), 0, -Math.sin(az));
    const dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const r = Math.hypot(...hi.map((v, i) => v - lo[i])) / 2 || 1;
    const half = Math.max(r * 0.98, r * 1.02 / (w / h)) / zoom;
    const c = this.camera;
    c.left = -half * w / h; c.right = half * w / h; c.top = half; c.bottom = -half;
    c.near = 0.001 * r; c.far = 10 * r;
    // when zoomed far in, look at the model itself and not at the middle of the shared box
    const own = new T.Vector3(...a.min.map((v, i) => (v + a.max[i]) / 2));
    const target = zoom > 3 ? own : mid;
    c.position.copy(target).addScaledVector(dir, 5 * r);
    c.up.set(0, 1, 0);
    c.lookAt(target);
    c.updateProjectionMatrix();
    this.sun.position.copy(target).addScaledVector(dir, 3 * r).addScaledVector(right, -2.2 * r);
    this.sun.position.y += 2.5 * r;
    this.sun.target.position.copy(target);
  }

  draw() {
    const cv = this.canvas, g = renderer(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (!this.model || !cv.isConnected || !cv.clientWidth) return;
    if (!g) { cv.dispatchEvent(new CustomEvent('nowebgl', { bubbles: true })); return; }
    const w = Math.min(MAXW, Math.round(cv.clientWidth * dpr)), h = Math.min(MAXH, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    this.place(w, h);
    g.setViewport(0, 0, w, h);
    g.setScissor(0, 0, w, h);
    g.setClearColor(0, 0);
    g.clear();
    g.render(this.scene, this.camera);
    const x = cv.getContext('2d');
    x.clearRect(0, 0, w, h);
    x.drawImage(g.domElement, 0, MAXH - h, w, h, 0, 0, w, h);
  }

  pick(e) {
    const b = this.canvas.getBoundingClientRect();
    const at = new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2);
    const ray = new T.Raycaster();
    ray.setFromCamera(at, this.camera);
    const hit = ray.intersectObjects(this.group.children.filter(o => o.isMesh && o.visible), false)[0];
    this.picked = hit ? hit.object.userData.part : null;
    this.style();
    this.onPick(this.picked);
  }
}

const retheme = () => live.forEach(v => v.build());
new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
