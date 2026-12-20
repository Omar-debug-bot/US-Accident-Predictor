/*
 * Small 3D view of the predicted accident (Three.js).
 * Severity 1-4 decides how big the crash is; the weather text sets the sky, rain, snow or fog.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const rand = (a, b) => a + Math.random() * (b - a);

const WEATHER = {
  clear:  { sky: 0x9fcbf2, fog: [150, 550], sun: 2.6, hemi: 1.1 },
  cloudy: { sky: 0xb3bcc6, fog: [100, 450], sun: 1.2, hemi: 1.0 },
  rain:   { sky: 0x66717d, fog: [30, 150], sun: 0.5, hemi: 0.8, wet: true, particles: 'rain' },
  snow:   { sky: 0xcdd4dc, fog: [25, 130], sun: 0.9, hemi: 1.0, snow: true, particles: 'snow' },
  fog:    { sky: 0xc5cacf, fog: [5, 55],   sun: 0.5, hemi: 0.95 },
};
export function weatherKind(text = '') {
  const t = text.toLowerCase();
  if (/snow|sleet|ice|wintry|freezing|hail/.test(t)) return 'snow';
  if (/rain|drizzle|shower|thunder|storm/.test(t)) return 'rain';
  if (/fog|haze|mist|smoke|dust/.test(t)) return 'fog';
  if (/cloud|overcast/.test(t)) return 'cloudy';
  return 'clear';
}

/* ---------- vehicles (side profile extruded across the width) ---------- */
function profile(points, depth, bevel = 0.06) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}
function wheels(xs, zHalf, r, w) {
  const list = [];
  for (const x of xs) for (const z of [-zHalf, zHalf]) {
    list.push(new THREE.CylinderGeometry(r, r, w, 20).rotateX(Math.PI / 2).translate(x, r, z));
  }
  return mergeGeometries(list);
}
const GEO = {
  carBody: profile([[2.3, 0.3], [2.36, 0.56], [2.2, 0.8], [0.95, 0.95], [-1.55, 0.98], [-2.28, 0.93], [-2.34, 0.6], [-2.28, 0.3]], 1.7),
  carCabin: profile([[1.0, 0.9], [0.3, 1.36], [-0.85, 1.39], [-1.6, 0.95]], 1.5, 0.05),
  carWheels: wheels([1.42, -1.38], 0.8, 0.34, 0.26),
  vanBody: new THREE.BoxGeometry(5.6, 2.3, 2.2).translate(-0.2, 1.55, 0),
  vanWheels: wheels([1.9, -1.9], 0.98, 0.45, 0.32),
  truckBody: new THREE.BoxGeometry(8.5, 2.4, 2.5).translate(0, 1.7, 0),
  truckWheels: wheels([3.2, -1.2, -3], 1.08, 0.5, 0.36),
  bar: new THREE.BoxGeometry(0.3, 0.16, 0.5),
  cone: new THREE.ConeGeometry(0.25, 0.75, 12),
  flame: new THREE.ConeGeometry(0.6, 2.4, 10, 1, true),
};
const MAT = {
  glass: new THREE.MeshStandardMaterial({ color: 0x0d131a, metalness: 0.8, roughness: 0.1 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.45, metalness: 0.2 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb4161b, roughness: 0.45, metalness: 0.3 }),
  cone: new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.6 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
};
const paint = (color) => new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.35 });

function car(color) {
  const g = new THREE.Group();
  for (const [geo, mat] of [[GEO.carBody, paint(color)], [GEO.carCabin, MAT.glass], [GEO.carWheels, MAT.tire]]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}
function lightBar(g, x, y) {
  const red = new THREE.MeshStandardMaterial({ emissive: 0xff0000, emissiveIntensity: 3, color: 0x330000 });
  const blue = new THREE.MeshStandardMaterial({ emissive: 0x2050ff, emissiveIntensity: 3, color: 0x000033 });
  const a = new THREE.Mesh(GEO.bar, red), b = new THREE.Mesh(GEO.bar, blue);
  a.position.set(x, y, -0.3);
  b.position.set(x, y, 0.3);
  g.add(a, b);
  g.userData.bars = [red, blue];
  return g;
}
function police() {
  const g = car(0xf2f3f5);
  return lightBar(g, -0.25, 1.5);
}
function ambulance() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(GEO.vanBody, MAT.white), new THREE.Mesh(GEO.vanWheels, MAT.tire));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.62, 0.3, 2.22), MAT.red);
  stripe.position.set(-0.2, 1.2, 0);
  g.add(stripe);
  g.children.forEach((m) => (m.castShadow = true));
  return lightBar(g, 1.8, 2.8);
}
function fireTruck() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(GEO.truckBody, MAT.red), new THREE.Mesh(GEO.truckWheels, MAT.tire));
  g.children.forEach((m) => (m.castShadow = true));
  return lightBar(g, 3.6, 3.0);
}

/* ---------- what each severity looks like ---------- */
// [x, z, rotationY, flipped]
const SCENES = {
  1: { cars: [[-2.6, 5.6, 0.1], [2.4, 5.9, -0.2]], debris: 4, police: [[-10, 6.6, 0.05]] },
  2: { cars: [[-2.4, 3.2, 0.45], [2.6, 4.0, -0.7]], debris: 12, police: [[-11, 4.6, 0.3]], cones: true },
  3: { cars: [[-2.6, 3.4, 0.7], [2.8, 1.6, -1.2], [8, 0, 2.4]], debris: 22, smoke: true,
       police: [[-12, 2.2, 0.35]], ambulance: [[15, 4.6, -0.1]], cones: true },
  4: { cars: [[-3, 3.6, 0.9], [3.4, 1.8, -1.7, true], [9.5, -0.6, 2.8]], debris: 34, smoke: true, fire: true,
       police: [[-12, 2, 0.35]], ambulance: [[16, 4.8, -0.1]], fire_truck: [[22, 1.5, -0.25]], cones: true },
};
const CRASH_COLORS = [0xc1121f, 0x1d4ed8, 0xe0a100];

/* ---------- the road's centre line ----------
 * The crash layout above is drawn for a straight road along x (centre line at z = 2).
 * A "path" bends that layout onto any road shape: at(s) gives the centre point,
 * direction (t) and sideways vector (n) at distance s from the accident. */
const ROAD_Z = 2;
function straightPath() {
  return { min: -200, max: 200, at: (s) => ({ p: new THREE.Vector3(s, 0, ROAD_Z), t: new THREE.Vector3(1, 0, 0), n: new THREE.Vector3(0, 0, 1) }) };
}
// points: [[east, north], ...] in metres, accident near [0, 0] (from /api/road)
function realPath(points) {
  let v = points.map(([e, n]) => new THREE.Vector3(e, 0, -n));
  let c = 0;
  v.forEach((p, i) => { if (p.length() < v[c].length()) c = i; });
  const origin = v[c].clone();
  v = v.map((p) => p.sub(origin));
  // turn the road so it runs along +x at the accident (keeps the camera view the same)
  const a = v[Math.max(c - 1, 0)], b = v[Math.min(c + 1, v.length - 1)];
  const ang = Math.atan2(b.z - a.z, b.x - a.x);
  v.forEach((p) => p.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang));
  // continue straight past both ends so the road never just stops
  const ext = (p, q) => p.clone().add(p.clone().sub(q).setLength(250));
  v = [ext(v[0], v[1]), ...v, ext(v[v.length - 1], v[v.length - 2])];
  v.forEach((p) => (p.z += ROAD_Z));
  const curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  const len = curve.getLength();
  // distance along the road where the accident is
  let s0 = 0, best = Infinity;
  for (let i = 0; i <= 3000; i++) {
    const d = curve.getPointAt(i / 3000).distanceTo(new THREE.Vector3(0, 0, ROAD_Z));
    if (d < best) { best = d; s0 = (i / 3000) * len; }
  }
  const at = (s) => {
    const u = THREE.MathUtils.clamp((s + s0) / len, 0, 1);
    const p = curve.getPointAt(u), t = curve.getTangentAt(u).setY(0).normalize();
    return { p, t, n: new THREE.Vector3(-t.z, 0, t.x) };
  };
  return { min: -s0, max: len - s0, at, origin, ang };
}

export class CrashView {
  constructor(el) {
    this.el = el;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1200);
    this.camera.position.set(-16, 17, 19);
    const c = (this.controls = new OrbitControls(this.camera, r.domElement));
    c.target.set(2, 0.5, 2.5);
    c.enableDamping = true;
    c.enablePan = false;
    c.enableZoom = false;   // so the mouse wheel scrolls the page
    c.minDistance = 10;
    c.maxDistance = 70;
    c.maxPolarAngle = Math.PI * 0.46;
    c.autoRotate = true;
    c.autoRotateSpeed = 0.7;

    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x55663f, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.position.set(-30, 50, 25);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    Object.assign(this.sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 300 });
    this.scene.add(this.hemi, this.sun);

    this.path = straightPath();
    this.last = { severity: null, weather: '' };
    this.buildWorld();
    this.buildRoad();
    this.crash = new THREE.Group();
    this.scene.add(this.crash);
    this.particles = null;
    this.smoke = [];

    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.frame());
    this.show({ severity: null, weather: '' });
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  buildWorld() {
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x5d8a4a, roughness: 1 });
    this.roadMat = new THREE.MeshStandardMaterial({ color: 0x3b3e43, roughness: 0.85 });
    this.leaves = new THREE.MeshStandardMaterial({ color: 0x2f6b3a });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), this.groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  /** Use the real street (road from /api/road: points + lat/lng), or null for a straight road. */
  setRoad(road) {
    const real = road && road.points && road.points.length > 1;
    this.path = real ? realPath(road.points) : straightPath();
    this.buildRoad();
    // higher camera in a real place, so the buildings don't hide the crash
    this.camera.position.set(...(real ? [-14, 34, 26] : [-16, 17, 19]));
    this.controls.maxDistance = real ? 120 : 70;
    const city = this.setSatellite(real ? road : null);
    this.show(this.last);
    return city;   // resolves to the number of real buildings shown
  }

  /* Real satellite photo of the place on the ground (free Esri World Imagery tiles, no API key),
   * turned and moved exactly like the road so the 3D crash sits on the real street. */
  setSatellite(road) {
    if (this.satGroup) { this.scene.remove(this.satGroup); this.satGroup = null; }
    this.roadGroup.visible = true;
    if (!road) return;
    const Z = 18, N = 7, TILE = 256;                       // 7 x 7 tiles, about 0.5 m per pixel
    const n = 2 ** Z, rad = THREE.MathUtils.degToRad(road.lat);
    const px = ((road.lng + 180) / 360) * n * TILE;        // Web Mercator pixel of the road point
    const py = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n * TILE;
    const tx0 = Math.floor(px / TILE) - (N >> 1), ty0 = Math.floor(py / TILE) - (N >> 1);
    const mpp = (156543.03392 * Math.cos(rad)) / n;       // metres per pixel
    const size = N * TILE;

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#5d8a4a';
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.satMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    this.applySatTint();

    // photo centre in metres from the road point (x = east, z = south)
    const cx = tx0 * TILE + size / 2, cy = ty0 * TILE + size / 2;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size * mpp, size * mpp).rotateX(-Math.PI / 2), this.satMat);
    plane.position.set((cx - px) * mpp, 0.02, (cy - py) * mpp);
    plane.receiveShadow = true;
    // "local" uses real-world metres (x = east, z = south of the road point);
    // the outer group turns and moves it exactly like the road, so everything lines up.
    const g = (this.satGroup = new THREE.Group());
    const local = new THREE.Group();
    local.position.set(-this.path.origin.x, 0, -this.path.origin.z);
    local.add(plane);
    g.add(local);
    g.rotation.y = this.path.ang;
    g.position.z = ROAD_Z;
    this.scene.add(g);

    let loaded = 0, finished = 0;
    const token = (this.satToken = {});
    const photoReady = new Promise((resolve) => {
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const end = () => { if (++finished === N * N) resolve(loaded > 0); };
        img.onload = () => {
          if (token === this.satToken) {
            ctx.drawImage(img, i * TILE, j * TILE);
            tex.needsUpdate = true;
            if (++loaded === 1) this.roadGroup.visible = false;  // the photo shows the real place instead
          }
          end();
        };
        img.onerror = end;
        setTimeout(() => { if (!img.complete) { img.src = ''; end(); } }, 15000);
        img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${ty0 + j}/${tx0 + i}`;
      }
    });
    // photo pixel (u, v)  <->  metres (east, south) of the road point
    const photo = { ctx, size, mpp, ox: tx0 * TILE - px, oy: ty0 * TILE - py, ready: photoReady };
    return this.loadCity(road, local, token, photo);
  }

  /* The real place in 3D around the crash:
   *   streets, sidewalks, curbs, lane lines, street lamps and buildings  <- OpenStreetMap (/api/area)
   *   trees                                                             <- found in the satellite photo */
  async loadCity(road, local, token, photo) {
    let data;
    try {
      data = await (await fetch(`/api/area?lat=${road.lat}&lng=${road.lng}`)).json();
    } catch { return 0; }
    if (token !== this.satToken || !data.found) return 0;

    const ROAD_Y = 0.16, WALK_Y = 0.15;
    const WIDTH = { motorway: 15, trunk: 13, primary: 12, secondary: 10, tertiary: 9, minor: 7, service: 4.5 };
    const HAS_WALK = new Set(['primary', 'secondary', 'tertiary', 'minor']);
    const roads = data.roads
      .map((r) => ({ ...r, w: (WIDTH[r.cls] || 6) / 2, P: r.pts.map(([e, n]) => new THREE.Vector2(e, -n)) }))
      .filter((r) => r.P.length > 1);

    // a strip along a line: from sideways offset o1 to o2 (metres), flat at height y,
    // or a vertical wall at offset o1 from height y to y2
    const strips = { pos: [], idx: [] };
    const builders = {};
    const builder = (key) => (builders[key] = builders[key] || { pos: [], idx: [] });
    const strip = (B, P, o1, o2, y, y2 = null, from = 0, to = P.length - 1) => {
      const base = B.pos.length / 3;
      for (let i = from; i <= to; i++) {
        const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, P.length - 1)];
        const d = b.clone().sub(a).normalize(), side = new THREE.Vector2(-d.y, d.x);
        const p = P[i];
        if (y2 === null) B.pos.push(p.x + side.x * o1, y, p.y + side.y * o1, p.x + side.x * o2, y, p.y + side.y * o2);
        else B.pos.push(p.x + side.x * o1, y, p.y + side.y * o1, p.x + side.x * o1, y2, p.y + side.y * o1);
      }
      for (let i = 0; i < to - from; i++) {
        const k = base + i * 2;
        B.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3, k, k + 1, k + 2, k + 1, k + 3, k + 2);   // both sides
      }
    };
    const meshOf = (B, mat, flat = true) => {
      if (!B.pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
      g.setIndex(B.idx);
      if (flat) g.setAttribute('normal', new THREE.Float32BufferAttribute(B.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      else g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.castShadow = !flat;
      local.add(m);
    };

    // dashed line pieces along a road: every `gap` metres, `len` metres long
    const dashes = (B, r, off, half, len, gap) => {
      let acc = 0;
      for (let i = 0; i < r.P.length - 1; i++) {
        const a = r.P[i], b = r.P[i + 1], seg = a.distanceTo(b), d = b.clone().sub(a).normalize();
        for (let t = (gap - acc) % gap; t < seg; t += gap) {
          const p0 = a.clone().addScaledVector(d, t), p1 = a.clone().addScaledVector(d, Math.min(t + len, seg));
          strip(B, [p0, p1], off - half, off + half, ROAD_Y + 0.01);
        }
        acc = (acc + seg) % gap;
      }
    };

    const lamps = [];
    for (const r of roads) {
      strip(builder('road'), r.P, -r.w, r.w, ROAD_Y);
      if (HAS_WALK.has(r.cls)) {
        for (const s of [-1, 1]) {
          strip(builder('walk'), r.P, s * (r.w - 0.3), s * (r.w + 2.4), WALK_Y);          // sidewalk
          strip(builder('curb'), r.P, s * (r.w + 2.4), 0, 0.02, WALK_Y);                   // sidewalk edge
        }
      }
      if (r.cls === 'motorway' || r.cls === 'trunk') {
        dashes(builder('white'), r, -r.w / 3, 0.08, 3, 12);
        dashes(builder('white'), r, r.w / 3, 0.08, 3, 12);
      } else if (r.cls !== 'service') {
        dashes(builder('yellow'), r, 0, 0.08, 3, 8);
      }
      // street lamps every ~35 m on bigger streets
      if (['primary', 'secondary', 'tertiary', 'trunk'].includes(r.cls)) {
        let acc = 17;
        for (let i = 0; i < r.P.length - 1; i++) {
          const a = r.P[i], b = r.P[i + 1], seg = a.distanceTo(b), d = b.clone().sub(a).normalize();
          for (let t = (35 - acc) % 35; t < seg; t += 35) {
            const p = a.clone().addScaledVector(d, t), side = new THREE.Vector2(-d.y, d.x);
            const q = p.clone().addScaledVector(side, r.w + 0.6);
            lamps.push([q.x, q.y, Math.atan2(side.y, -side.x)]);
          }
          acc = (acc + seg) % 35;
        }
      }
    }
    this.cityMats = this.cityMats || {
      walk: new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.95 }),
      curb: new THREE.MeshStandardMaterial({ color: 0x9d9a93, roughness: 0.9, side: THREE.DoubleSide }),
      white: new THREE.MeshBasicMaterial({ color: 0xeeeeee }),
      yellow: new THREE.MeshBasicMaterial({ color: 0xf2c200 }),
    };
    meshOf(builders.road || { pos: [] }, this.roadMat);
    meshOf(builders.walk || { pos: [] }, this.cityMats.walk);
    meshOf(builders.curb || { pos: [] }, this.cityMats.curb, false);
    meshOf(builders.white || { pos: [] }, this.cityMats.white);
    meshOf(builders.yellow || { pos: [] }, this.cityMats.yellow);

    if (lamps.length) {
      const pole = new THREE.InstancedMesh(
        mergeGeometries([new THREE.CylinderGeometry(0.09, 0.12, 7, 6).translate(0, 3.5, 0),
                         new THREE.BoxGeometry(1.8, 0.12, 0.12).translate(-0.9, 7, 0)]),
        new THREE.MeshStandardMaterial({ color: 0x4a4f55, metalness: 0.6, roughness: 0.4 }), lamps.length);
      const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.15, 0.3).translate(-1.7, 6.9, 0),
        new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe9a0, emissiveIntensity: 0.6 }), lamps.length);
      const m = new THREE.Matrix4();
      lamps.forEach(([x, z, ry], i) => {
        m.makeRotationY(ry).setPosition(x, WALK_Y, z);
        pole.setMatrixAt(i, m);
        head.setMatrixAt(i, m);
      });
      pole.castShadow = true;
      local.add(pole, head);
    }

    // --- buildings: footprint pushed up to its real height ---
    const geos = [];
    const palette = [0xd9d2c5, 0xc9c2b8, 0xe3ddd3, 0xbfb7aa, 0xd4cfc9, 0xa9a39b];
    const color = new THREE.Color();
    data.buildings.forEach((b, k) => {
      const height = Math.max(b.h - b.min_h, 2.5);
      const shape = new THREE.Shape(b.pts.map(([e, n]) => new THREE.Vector2(e, n)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);          // footprint on the ground, height goes up
      g.translate(0, b.min_h, 0);
      // taller buildings look like glass towers, low ones like brick/concrete
      color.set(b.h > 60 ? 0x8fa6bd : b.h > 25 ? 0xb8bec6 : palette[k % palette.length]);
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) color.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      geos.push(g);
    });
    if (geos.length) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
      this.cutAway(mat);
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      local.add(mesh);
      geos.forEach((g) => g.dispose());
    }

    // --- trees: wherever the satellite photo shows tree tops (dark green), not on roads or buildings ---
    // (planted when the photo has finished loading, without making the caption wait)
    photo.ready.then((ok) => { if (ok && token === this.satToken) this.plantTrees(local, photo, roads, data.buildings); });
    return data.buildings.length;
  }

  plantTrees(local, photo, roads, buildings) {
    const { ctx, size, mpp, ox, oy } = photo;
    let pix;
    try { pix = ctx.getImageData(0, 0, size, size).data; } catch { return; }
    // mask of places where no tree can stand: streets + sidewalks and buildings
    const mask = document.createElement('canvas');
    mask.width = mask.height = size;
    const mk = mask.getContext('2d');
    const toPx = (e, s) => [e / mpp - ox, s / mpp - oy];   // metres (east, south) -> photo pixel
    mk.strokeStyle = mk.fillStyle = '#fff';
    mk.lineCap = mk.lineJoin = 'round';
    for (const r of roads) {
      mk.lineWidth = (2 * r.w + 6) / mpp;
      mk.beginPath();
      r.P.forEach((p, i) => { const [u, v] = toPx(p.x, p.y); i ? mk.lineTo(u, v) : mk.moveTo(u, v); });
      mk.stroke();
    }
    for (const b of buildings) {
      mk.beginPath();
      b.pts.forEach(([e, n], i) => { const [u, v] = toPx(e, -n); i ? mk.lineTo(u, v) : mk.moveTo(u, v); });
      mk.fill();
    }
    const blocked = mk.getImageData(0, 0, size, size).data;

    const step = Math.max(2, Math.round(4.5 / mpp));      // one possible tree every ~4.5 m
    const trees = [];
    for (let v = step; v < size - step; v += step) for (let u = step; u < size - step; u += step) {
      const uu = u + Math.floor(rand(-step / 3, step / 3)), vv = v + Math.floor(rand(-step / 3, step / 3));
      const i = (vv * size + uu) * 4;
      if (blocked[i] > 0) continue;
      // average colour of a small patch
      let r = 0, g = 0, b = 0, c = 0;
      for (let dv = -2; dv <= 2; dv += 2) for (let du = -2; du <= 2; du += 2) {
        const j = ((vv + dv) * size + uu + du) * 4;
        r += pix[j]; g += pix[j + 1]; b += pix[j + 2]; c++;
      }
      r /= c; g /= c; b /= c;
      const bright = (r + g + b) / 3;
      // tree canopy in the photo: green, darker than grass
      if (g > r * 1.06 && g > b * 1.1 && g - (r + b) / 2 > 9 && bright < 95 && bright > 22) {   // clearly green, not grey shadow
        const e = (uu + ox) * mpp, s = (vv + oy) * mpp;
        trees.push([e, s, r, g, b]);
      }
    }
    // the closest trees first, at most 3500
    trees.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    trees.length = Math.min(trees.length, 3500);
    if (!trees.length) return;

    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 1, 6).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x5b4030, roughness: 1 }), trees.length);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    trees.forEach(([e, s, r, g, b], i) => {
      const h = rand(5, 11), rad = rand(1.8, 3.2);
      m.compose(new THREE.Vector3(e, 0, s), q, new THREE.Vector3(1, h * 0.55, 1));
      trunk.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(e, h * 0.55 + rad * 0.7, s), q.setFromEuler(new THREE.Euler(0, rand(0, 6), 0)),
        new THREE.Vector3(rad, rad * rand(0.9, 1.3), rad));
      crown.setMatrixAt(i, m);
      // colour from the real photo, a little brighter
      col.setRGB(Math.min(r * 1.25, 255) / 255, Math.min(g * 1.3, 255) / 255, Math.min(b * 1.15, 255) / 255, THREE.SRGBColorSpace);
      crown.setColorAt(i, col);
    });
    this.cutAway(trunk.material);
    this.cutAway(crown.material);
    trunk.castShadow = crown.castShadow = true;
    crown.receiveShadow = true;
    this.treeMeshes = [crown];
    local.add(trunk, crown);
  }

  /* Hide the parts of buildings that stand between the camera and the crash,
   * so tall buildings never block the view (a "cut-away" like in city games). */
  cutAway(mat) {
    this.cutUniforms = this.cutUniforms || { uCam: { value: new THREE.Vector3() }, uTarget: { value: new THREE.Vector3() } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.cutUniforms);
      sh.vertexShader = 'varying vec3 vWorldP;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 wp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvWorldP = (modelMatrix * wp).xyz;');
      sh.fragmentShader = 'uniform vec3 uCam;\nuniform vec3 uTarget;\nvarying vec3 vWorldP;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `
        vec3 seg = uTarget - uCam;
        float t = clamp(dot(vWorldP - uCam, seg) / dot(seg, seg), 0.0, 1.0);
        if (t < 0.92 && distance(vWorldP, uCam + t * seg) < 22.0) discard;
        #include <clipping_planes_fragment>`);
    };
  }

  applySatTint() {
    if (!this.satMat) return;
    const tint = { clear: 0xffffff, cloudy: 0xd8d8d8, rain: 0x8f969c, snow: 0xf2f6fa, fog: 0xc8cbce };
    this.satMat.color.set(tint[this.weather] || 0xffffff);
  }

  // place an object given in the straight-road layout (x along the road, z across it)
  put(obj, x, z, ry = 0) {
    const a = this.path.at(x);
    const p = a.p.clone().addScaledVector(a.n, z - ROAD_Z);
    obj.position.x = p.x;
    obj.position.z = p.z;
    obj.rotation.y = ry + Math.atan2(-a.t.z, a.t.x);
    return obj;
  }

  buildRoad() {
    if (this.roadGroup) this.scene.remove(this.roadGroup);
    const G = (this.roadGroup = new THREE.Group());
    this.scene.add(G);
    const path = this.path, lo = Math.max(path.min, -400), hi = Math.min(path.max, 400);
    const samples = [];
    for (let s = lo; s <= hi; s += 2) samples.push(path.at(s));

    // flat strip between two sideways offsets (o1, o2) along the road, from s = a to s = b
    const strip = (o1, o2, y, mat, a = lo, b = hi) => {
      const pos = [], idx = [];
      for (let s = a; s <= b + 0.01; s += 2) {
        const { p, n } = path.at(Math.min(s, b));
        const l = p.clone().addScaledVector(n, o1), r = p.clone().addScaledVector(n, o2);
        pos.push(l.x, y, l.z, r.x, y, r.z);
      }
      for (let i = 0; i < pos.length / 6 - 1; i++) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);   // triangles facing up
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      // flat ground pieces always face up (also where the road folds at a sharp corner)
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      G.add(m);
      return m;
    };
    const white = new THREE.MeshBasicMaterial({ color: 0xf0f0f0 });
    const yellow = new THREE.MeshBasicMaterial({ color: 0xf2c200 });
    strip(-9, 9, 0.01, this.roadMat);                 // 3 lanes + shoulder
    strip(-8.68, -8.53, 0.03, yellow);                // left edge line
    strip(2.33, 2.48, 0.03, white);                   // right edge line
    for (const o of [-5, -1.3]) for (let s = Math.ceil(lo / 12) * 12; s < hi - 3; s += 12) strip(o - 0.07, o + 0.07, 0.03, white, s, s + 3);
    // concrete barrier on the left side
    const wall = new THREE.MeshStandardMaterial({ color: 0xb9b8b0, side: THREE.DoubleSide });
    strip(-9.55, -9.05, 0.9, wall);
    for (const o of [-9.55, -9.05]) {
      const pos = [], idx = [];
      samples.forEach(({ p, n }) => { const q = p.clone().addScaledVector(n, o); pos.push(q.x, 0, q.z, q.x, 0.9, q.z); });
      for (let i = 0; i < samples.length - 1; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, wall);
      m.castShadow = true;
      G.add(m);
    }
    // trees, kept away from every part of the road
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5b4030 });
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < 70; tries++) {
      const { p, n } = path.at(rand(Math.max(lo, -150), Math.min(hi, 150)));
      const q = p.clone().addScaledVector(n, (tries % 2 ? 1 : -1) * rand(16, 60));
      if (samples.some((a) => a.p.distanceTo(q) < 14)) continue;
      const k = rand(0.7, 1.4);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * k, 0.35 * k, 2.4 * k, 6), trunk);
      const l = new THREE.Mesh(new THREE.ConeGeometry(2.2 * k, 6 * k, 7), this.leaves);
      t.position.set(q.x, 1.2 * k, q.z);
      l.position.set(q.x, 5.4 * k, q.z);
      t.castShadow = l.castShadow = true;
      G.add(t, l);
      placed++;
    }
  }

  setWeather(kind) {
    const W = WEATHER[kind];
    this.weather = kind;
    this.applySatTint();
    this.scene.background = new THREE.Color(W.sky);
    this.scene.fog = new THREE.Fog(W.sky, W.fog[0], W.fog[1]);
    this.sun.intensity = W.sun;
    this.hemi.intensity = W.hemi;
    this.groundMat.color.set(W.snow ? 0xe9eef3 : 0x5d8a4a);
    this.leaves.color.set(W.snow ? 0xdfe8e4 : 0x2f6b3a);
    this.roadMat.color.set(W.snow ? 0x8f969e : W.wet ? 0x2a2d31 : 0x3b3e43);
    this.roadMat.roughness = W.wet ? 0.25 : 0.85;
    this.roadMat.metalness = W.wet ? 0.3 : 0;

    if (this.particles) this.scene.remove(this.particles);
    this.particles = null;
    if (W.particles) {
      const n = W.particles === 'rain' ? 4000 : 3000, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set([rand(-60, 60), rand(0, 40), rand(-50, 50)], i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.particles = new THREE.Points(g, new THREE.PointsMaterial(W.particles === 'rain'
        ? { color: 0xaabbcc, size: 0.12, transparent: true, opacity: 0.7 }
        : { color: 0xffffff, size: 0.3 }));
      this.particles.userData.speed = W.particles === 'rain' ? 30 : 2.5;
      this.scene.add(this.particles);
    }
  }

  /** Show the accident for a predicted severity (1-4). severity = null shows an empty road. */
  show({ severity, weather }) {
    this.last = { severity, weather };
    this.setWeather(weatherKind(weather));
    this.scene.remove(this.crash);
    this.crash = new THREE.Group();
    this.crash.position.y = this.satGroup ? 0.16 : 0;   // real streets are raised a little (curbs)
    this.scene.add(this.crash);
    this.smoke = [];
    this.flames = [];
    this.fireLight = null;
    if (!severity) return;

    const S = SCENES[severity];
    S.cars.forEach(([x, z, ry, flipped], i) => {
      const g = car(CRASH_COLORS[i]);
      g.rotation.order = 'YXZ';
      this.put(g, x, z, ry);
      if (flipped) { g.rotation.x = Math.PI / 2; g.position.y = 0.95; }
      this.crash.add(g);
    });
    for (let i = 0; i < S.debris; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(rand(0.2, 0.6), 0.06, rand(0.15, 0.4)),
        new THREE.MeshStandardMaterial({ color: [0x222222, 0xc1121f, 0x1d4ed8, 0xcccccc][i % 4] }));
      m.position.y = 0.05;
      this.put(m, rand(-3, 9), rand(-1.5, 6), rand(0, 3));
      this.crash.add(m);
    }
    const place = (make, list) => (list || []).forEach(([x, z, ry]) => {
      const g = make();
      this.put(g, x, z, ry);
      this.crash.add(g);
    });
    place(police, S.police);
    place(ambulance, S.ambulance);
    place(fireTruck, S.fire_truck);
    if (S.cones) for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(GEO.cone, MAT.cone);
      c.position.y = 0.38;
      this.put(c, -20 + i * 2.2, -1.8 + i * 0.75);
      c.castShadow = true;
      this.crash.add(c);
    }
    if (S.fire) {
      for (let i = 0; i < 6; i++) {
        const f = new THREE.Mesh(GEO.flame, MAT.flame);
        f.position.y = 1.4;
        this.put(f, 3.4 + rand(-1.3, 1.3), 1.8 + rand(-0.6, 0.6));
        f.userData.p = rand(0, 9);
        this.crash.add(f);
        this.flames.push(f);
      }
      this.fireLight = new THREE.PointLight(0xff7a1a, 60, 30, 1.5);
      this.fireLight.position.y = 3;
      this.put(this.fireLight, 3.4, 1.8);
      this.crash.add(this.fireLight);
    }
    if (S.smoke) {
      const a = this.path.at(3);
      this.smokeBase = a.p.clone().addScaledVector(a.n, 1.8 - ROAD_Z);
      this.smokeDir = a.t.clone();
      this.smokeSide = a.n.clone();
      const tex = smokeTexture();
      for (let i = 0; i < 40; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, transparent: true, depthWrite: false, color: S.fire ? 0x333333 : 0x999999,
        }));
        s.userData.t = i / 40 * 5;
        this.crash.add(s);
        this.smoke.push(s);
      }
    }
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    if (this.particles) {
      const p = this.particles.geometry.attributes.position.array, sp = this.particles.userData.speed;
      for (let i = 1; i < p.length; i += 3) { p[i] -= sp * dt; if (p[i] < 0) p[i] += 40; }
      this.particles.geometry.attributes.position.needsUpdate = true;
    }
    const on = Math.floor(t * 4) % 2;
    this.crash.traverse((o) => {
      if (o.userData.bars) {
        o.userData.bars[0].emissiveIntensity = on ? 4 : 0.2;
        o.userData.bars[1].emissiveIntensity = on ? 0.2 : 4;
      }
    });
    for (const f of this.flames) {
      const k = 0.8 + 0.3 * Math.sin(t * 12 + f.userData.p);
      f.scale.set(k, k * 1.1, k);
    }
    if (this.fireLight) this.fireLight.intensity = 50 + rand(-15, 15);
    for (const s of this.smoke) {
      const age = ((t + s.userData.t) % 5) / 5;
      s.position.copy(this.smokeBase).addScaledVector(this.smokeDir, age * 4).addScaledVector(this.smokeSide, Math.sin(s.userData.t * 7) * 0.8);
      s.position.y = 1.5 + age * 14;
      const size = 1.5 + age * 7;
      s.scale.set(size, size, 1);
      s.material.opacity = Math.min(age * 5, 1) * (1 - age) * 0.7;
    }
    this.controls.update();
    if (this.cutUniforms) {
      this.cutUniforms.uCam.value.copy(this.camera.position);
      this.cutUniforms.uTarget.value.copy(this.controls.target);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

function smokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
