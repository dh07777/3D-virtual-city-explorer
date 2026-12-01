import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import { LOCATIONS, DISTRICT_NAMES } from '../data/locations.js';

/* ---------- layout constants ---------- */
const BLOCKS = 8, PITCH = 30, ROAD = 8, HALF = (BLOCKS * PITCH) / 2; // city spans ±120
const BOUND = 140;
const CAR_COUNT = 90;

const PALETTE = {
  downtown:    { body: ['#9fb4c8', '#7f95ad', '#c3d0dc'], glow: '#9fe8ff', trim: '#00e5ff' },
  tech:        { body: ['#6b7fa6', '#4f6a9a', '#8aa0c8'], glow: '#00f0ff', trim: '#6c8bff' },
  residential: { body: ['#d8c8b0', '#b9a88e', '#e3d6c4'], glow: '#ffcf7a', trim: '#ffc46b' },
  harbor:      { body: ['#5d6270', '#7a6a85', '#454a5a'], glow: '#ff4fd8', trim: '#ff4fd8' },
  park:        { body: ['#8fa8a0', '#a7bdb4', '#78948b'], glow: '#9dffd0', trim: '#5dffa8' },
};
const NAMES = {
  downtown:    { type: 'Commercial Skyscraper', words: ['Tower', 'Plaza', 'Financial Hub', 'Sky Offices'] },
  tech:        { type: 'Research & Technology', words: ['Labs', 'Data Core', 'Innovation Hub', 'AI Campus'] },
  residential: { type: 'Residential Arcology', words: ['Residences', 'Living Towers', 'Gardens', 'Terraces'] },
  harbor:      { type: 'Logistics Facility', words: ['Cargo Hub', 'Drone Port', 'Cold Storage', 'Depot'] },
  park:        { type: 'Civic Pavilion', words: ['Pavilion', 'Observatory', 'Visitor Centre', 'Pavilion'] },
};
const PREFIX = ['Aether', 'Nova', 'Helix', 'Quantum', 'Lumen', 'Vertex', 'Orion', 'Zenith', 'Apex', 'Pulse', 'Solaris', 'Cipher'];
const ENERGY = ['Solar skin + grid', 'Geothermal loop', 'Fusion microgrid', 'Solar + battery wall', 'Wind-assisted grid'];

const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

/* Procedural window texture (emissive) – one shared 64px canvas. */
function makeWindowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
  const r = rng(7);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = r(); if (v < 0.3) continue;
    const l = v > 0.85 ? 255 : v > 0.55 ? 190 : 120;
    g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(x * 8 + 1.5, y * 8 + 2, 5, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Box whose side-face UVs tile the window texture by world size (1 tile = 16 x 28 m). */
function boxGeo(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const ou = Math.floor(r() * 8) / 8, ov = Math.floor(r() * 8) / 8;
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v; let u = uv.getX(i), t = uv.getY(i);
    if (f < 2) { u = u * (d / 16) + ou; t = t * (h / 28) + ov; }
    else if (f < 4) { u = 0; t = 0; }               // roofs/floors sample a black texel
    else { u = u * (w / 16) + ou; t = t * (h / 28) + ov; }
    uv.setXY(i, u, t);
  }
  g.translate(0, h / 2, 0);
  return g;
}

export default class CityEngine {
  constructor(container, { onSelect, onReady, onHover } = {}) {
    this.container = container; this.onSelect = onSelect || (() => {}); this.onHover = onHover || (() => {});
    this.fps = 60; this.frames = 0; this.fpsT = 0; this.cycle = false; this.cycleT = 0; this.rainOn = false; this.street = false; this.post = false; this.trainS = 0;
    this.clock = new THREE.Clock(); this.keys = new Set();
    this.time = { n: 1 }; this.night = true;
    this.pickables = []; this.mainMesh = new Map(); this.cars = []; this.beacons = [];
    this.data = { buildings: [], parks: [], water: [], locations: LOCATIONS, half: HALF, infos: [] };
    this.mats = []; this.disposables = [];
    this.initRenderer(); this.initLights(); this.initWorld(); this.initCars(); this.initExtras(); this.initControls(); this.initPost(); this.initEvents();
    this.setQuality(window.innerWidth < 900 ? 'medium' : 'high');
    this.applyTime();
    this.loop();
    onReady && onReady();
  }

  /* ---------------- setup ---------------- */
  initRenderer() {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // static city → re-render shadows only when lighting changes
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(); this.scene.fog = new THREE.Fog(0x000000, 160, 540);
    this.camera = new THREE.PerspectiveCamera(55, w / h, 1, 1500);
    this.camera.position.set(260, 190, 300);
  }

  initLights() {
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x202833, 0.9); this.scene.add(this.hemi);
    const s = (this.sun = new THREE.DirectionalLight(0xffffff, 2));
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.4;
    Object.assign(s.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 600 });
    this.scene.add(s, s.target);
    // stars
    const n = 700, p = new Float32Array(n * 3), r = rng(3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, b = Math.acos(r() * 0.95), R = 800;
      p.set([R * Math.sin(b) * Math.cos(a), R * Math.cos(b), R * Math.sin(b) * Math.sin(a)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false, color: 0xffffff }));
    this.scene.add(this.stars);
  }

  initWorld() {
    const r = rng(2026), winTex = makeWindowTexture();
    const S = this.scene;
    const std = (o) => new THREE.MeshStandardMaterial(o);

    // ground + roads
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), std({ color: '#141a22', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.add(ground);
    const roadMat = std({ color: '#1a1e26', roughness: 0.85 });
    const len = HALF * 2 + ROAD;
    for (let k = 0; k <= BLOCKS; k++) {
      const c = (k - BLOCKS / 2) * PITCH;
      const a = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, ROAD), roadMat); a.position.set(0, 0.05, c);
      const b = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.1, len), roadMat); b.position.set(c, 0.06, 0);
      a.receiveShadow = b.receiveShadow = true; S.add(a, b);
    }
    // dashed lane markings (instanced)
    const dashes = [];
    for (let k = 0; k <= BLOCKS; k++) for (let t = -HALF + 3; t < HALF; t += 6) {
      const m = ((t % PITCH) + PITCH) % PITCH; if (m < 7 || m > PITCH - 7) continue;
      const c = (k - BLOCKS / 2) * PITCH; dashes.push([t, c, 0], [c, t, 1]);
    }
    const dashMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.02, 0.3), new THREE.MeshBasicMaterial({ color: '#e8d9a0' }), dashes.length);
    const o = new THREE.Object3D();
    dashes.forEach(([x, z, rot], i) => { o.position.set(x, 0.13, z); o.rotation.y = rot ? Math.PI / 2 : 0; o.updateMatrix(); dashMesh.setMatrixAt(i, o.matrix); });
    S.add(dashMesh);

    // building materials per district
    const bm = {}; this.districtMats = bm;
    for (const [id, p] of Object.entries(PALETTE)) {
      bm[id] = p.body.map((c) => std({ color: c, roughness: 0.3, metalness: 0.65, emissive: p.glow, emissiveMap: winTex, emissiveIntensity: 0 }));
      this.mats.push(...bm[id]);
    }
    const trimMats = Object.fromEntries(Object.entries(PALETTE).map(([k, p]) => [k, new THREE.MeshBasicMaterial({ color: p.trim })]));
    const beaconMat = (this.beaconMat = new THREE.MeshBasicMaterial({ color: '#ff3344' }));
    const unit = new THREE.BoxGeometry(1, 1, 1);

    // blocks
    const padGeo = new THREE.BoxGeometry(23, 0.3, 23);
    const pads = new THREE.InstancedMesh(padGeo, std({ roughness: 0.9 }), BLOCKS * BLOCKS);
    const waterMat = std({ color: '#0a4a7a', roughness: 0.08, metalness: 0.8, emissive: '#06304f', emissiveIntensity: 0.6 });
    const trees = []; let padI = 0, uid = 1;
    const colGrass = new THREE.Color('#2e6b48'), colPad = new THREE.Color('#79828f'), colWater = new THREE.Color('#10222e');
    const parkCenter = LOCATIONS.find((l) => l.id === 'park').center;
    let domeBlock = null, best = 1e9;
    const districtOf = (x, z) => LOCATIONS.reduce((a, l) => (Math.hypot(x - l.center[0], z - l.center[1]) < a.d ? { id: l.id, d: Math.hypot(x - l.center[0], z - l.center[1]) } : a), { id: '', d: 1e9 }).id;
    for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
      const bx = (i - 3.5) * PITCH, bz = (j - 3.5) * PITCH;
      if (districtOf(bx, bz) === 'park') { const d = Math.hypot(bx - parkCenter[0], bz - parkCenter[1]); if (d < best) { best = d; domeBlock = [i, j]; } }
    }
    const addBuilding = (x, z, w, h, d, dist, info, landmark) => {
      const mat = bm[dist][Math.floor(r() * 3)];
      const m = new THREE.Mesh(boxGeo(w, h, d, r), mat);
      m.position.set(x, 0.3, z); m.castShadow = m.receiveShadow = true; m.userData.building = info;
      S.add(m); this.pickables.push(m); this.mainMesh.set(info.id, m);
      if (h > 32) { // stepped crown
        const t = new THREE.Mesh(boxGeo(w * 0.6, h * 0.22, d * 0.6, r), mat);
        t.position.set(x, 0.3 + h, z); t.castShadow = true; t.userData.building = info; S.add(t); this.pickables.push(t);
        if (landmark || h > 70) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.5, landmark ? 30 : 14, 6), trimMats[dist]);
          sp.position.set(x, 0.3 + h * 1.22 + (landmark ? 15 : 7), z); S.add(sp);
          const bc = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), beaconMat);
          bc.position.set(x, 0.3 + h * 1.22 + (landmark ? 30 : 14), z); S.add(bc);
        }
      }
      if (h > 22 && r() > 0.4) { // neon trim band
        const ring = new THREE.Mesh(unit, trimMats[dist]); ring.scale.set(w + 0.3, 0.45, d + 0.3);
        ring.position.set(x, 0.3 + h * (0.6 + r() * 0.3), z); S.add(ring);
      }
      this.data.buildings.push({ x, z, w, d, h, district: dist });
    };

    for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
      const bx = (i - 3.5) * PITCH, bz = (j - 3.5) * PITCH, dist = districtOf(bx, bz);
      const isDome = domeBlock && domeBlock[0] === i && domeBlock[1] === j;
      const water = dist === 'harbor' && (i + j) % 3 === 0;
      const park = dist === 'park' && (isDome || r() < 0.7);
      o.position.set(bx, 0.15, bz); o.rotation.set(0, 0, 0); o.updateMatrix(); pads.setMatrixAt(padI, o.matrix);
      pads.setColorAt(padI++, water ? colWater : park ? colGrass : colPad);

      if (water) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(21, 21), waterMat); w.rotation.x = -Math.PI / 2; w.position.set(bx, 0.32, bz); S.add(w);
        this.data.water.push({ x: bx, z: bz, s: 21 }); continue;
      }
      if (park) {
        this.data.parks.push({ x: bx, z: bz, s: 22 });
        if (isDome) {
          const dome = new THREE.Mesh(new THREE.SphereGeometry(8.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
            std({ color: '#7ffff0', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.3, emissive: '#0aa59a', emissiveIntensity: 0.3 }));
          dome.position.set(bx, 0.3, bz); dome.userData.building = this.makeInfo(uid++, 'Aurora Dome', 'Biosphere & Botanical Garden', 'park', 8.5, bx, bz, r);
          S.add(dome); this.pickables.push(dome); this.mainMesh.set(dome.userData.building.id, dome);
        } else {
          const pond = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24), waterMat); pond.rotation.x = -Math.PI / 2; pond.position.set(bx, 0.33, bz); S.add(pond);
        }
        for (let t = 0; t < 14; t++) {
          const x = bx + (r() - 0.5) * 19, z = bz + (r() - 0.5) * 19;
          if (Math.hypot(x - bx, z - bz) < (isDome ? 10 : 6.5)) continue;
          trees.push([x, z, 0.8 + r() * 0.9, r()]);
        }
        continue;
      }
      // lots
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const x = bx + (a ? 5.6 : -5.6), z = bz + (b ? 5.6 : -5.6);
        const dc = Math.hypot(x, z), rr = r();
        let h, w = 7 + r() * 2.5, d = 7 + r() * 2.5, name, type;
        if (dist === 'downtown') h = (40 + rr * 60) * (1.15 - dc / 250);
        else if (dist === 'tech') h = 22 + rr * 38;
        else if (dist === 'residential') h = 10 + rr * 16;
        else if (dist === 'harbor') { h = 7 + rr * 10; w = 9; d = 9; }
        else h = 5 + rr * 6;
        const landmark = i === 4 && j === 4 && a === 0 && b === 0;
        if (landmark) { h = 150; w = d = 9; }
        const info = this.makeInfo(uid++, landmark ? 'Nexus Tower' : null, null, dist, h, x, z, r);
        addBuilding(x, z, w, h, d, dist, info, landmark);
      }
    }
    pads.receiveShadow = true; pads.instanceColor.needsUpdate = true; S.add(pads);

    // trees (instanced trunk + canopy)
    const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 2, 5).translate(0, 1, 0), std({ color: '#5a3d28' }), trees.length);
    const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 0).scale(1, 1.3, 1).translate(0, 3.6, 0), std({ roughness: 0.8, flatShading: true }), trees.length);
    const gc = new THREE.Color();
    trees.forEach(([x, z, s, v], i) => {
      o.position.set(x, 0.3, z); o.scale.setScalar(s); o.rotation.y = v * 6; o.updateMatrix(); tm.setMatrixAt(i, o.matrix); cm.setMatrixAt(i, o.matrix);
      cm.setColorAt(i, gc.setHSL(0.33 + v * 0.06, 0.55, 0.28 + v * 0.12));
    });
    o.scale.setScalar(1); cm.castShadow = true; S.add(tm, cm);

    // street lamps (instanced)
    const lamps = [];
    for (let k = 0; k <= BLOCKS; k++) for (let m = 0; m < 16; m++) {
      const c = (k - BLOCKS / 2) * PITCH, t = -112.5 + m * 15, side = (m % 2 ? 1 : -1) * (ROAD / 2 + 1);
      lamps.push([t, c + side], [c + side, t]);
    }
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.15, 6, 5).translate(0, 3, 0), std({ color: '#3a4350' }), lamps.length);
    this.lampMat = new THREE.MeshBasicMaterial({ color: '#ffe6a8' });
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6).translate(0, 6.2, 0), this.lampMat, lamps.length);
    lamps.forEach(([x, z], i) => { o.position.set(x, 0, z); o.updateMatrix(); poles.setMatrixAt(i, o.matrix); heads.setMatrixAt(i, o.matrix); });
    S.add(poles, heads);
    this.winTex = winTex; this.disposables.push(winTex);
  }

  makeInfo(id, name, type, dist, h, x, z, r) {
    const n = NAMES[dist];
    const floors = Math.max(1, Math.round(h / 3.5));
    const info = {
      id, x, z, h, district: dist, districtName: DISTRICT_NAMES[dist],
      name: name || `${PREFIX[Math.floor(r() * PREFIX.length)]} ${n.words[Math.floor(r() * n.words.length)]}`,
      type: type || n.type, floors, heightM: Math.round(h),
      built: 2031 + Math.floor(r() * 18), occupancy: 55 + Math.floor(r() * 44),
      power: Math.round(floors * (40 + r() * 60)), energy: ENERGY[Math.floor(r() * ENERGY.length)],
      efficiency: ['A+', 'A', 'A', 'B+'][Math.floor(r() * 4)],
    };
    this.data.infos.push(info);
    return info;
  }

  initCars() {
    const N = CAR_COUNT, r = rng(99);
    const body = new THREE.BoxGeometry(2, 0.8, 4.2).translate(0, 0.6, 0);
    const cabin = new THREE.BoxGeometry(1.7, 0.6, 2).translate(0, 1.25, -0.2);
    const head = new THREE.BoxGeometry(1.5, 0.2, 0.1).translate(0, 0.7, 2.1);
    const tail = new THREE.BoxGeometry(1.5, 0.2, 0.1).translate(0, 0.7, -2.1);
    const mk = (g, m) => { const im = new THREE.InstancedMesh(g, m, N); im.frustumCulled = false; this.scene.add(im); return im; };
    this.carBody = mk(body, new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.8 }));
    this.carCabin = mk(cabin, new THREE.MeshStandardMaterial({ color: '#0b1118', roughness: 0.1, metalness: 0.9 }));
    this.carHead = mk(head, new THREE.MeshBasicMaterial({ color: '#fffbe6' }));
    this.carTail = mk(tail, new THREE.MeshBasicMaterial({ color: '#ff2a3d' }));
    this.carBody.castShadow = false;
    const cols = ['#00e5ff', '#ff4fd8', '#ffc46b', '#e8eef5', '#6c8bff', '#5dffa8'];
    for (let i = 0; i < N; i++) {
      const axis = r() > 0.5 ? 0 : 1, dir = r() > 0.5 ? 1 : -1, line = (Math.floor(r() * (BLOCKS + 1)) - BLOCKS / 2) * PITCH;
      this.cars.push({ axis, dir, line, lane: (axis ? -dir : dir) * 2, pos: (r() - 0.5) * 2 * HALF, speed: 8 + r() * 10, x: 0, z: 0, ...this.carType(r()) });
      this.carBody.setColorAt(i, new THREE.Color(cols[Math.floor(r() * cols.length)]));
    }
    this.dummy = new THREE.Object3D();
  }

  carType(v) { return v < 0.1 ? { sx: 1.15, sy: 1.6, sz: 2.4 } : v < 0.28 ? { sx: 1.05, sy: 1.25, sz: 1.25 } : { sx: 1, sy: 1, sz: 1 }; }

  updateCars(dt) {
    const d = this.dummy;
    this.cars.forEach((c, i) => {
      c.pos += c.dir * c.speed * dt;
      if (c.pos > HALF + 4) c.pos = -HALF - 4; else if (c.pos < -HALF - 4) c.pos = HALF + 4;
      c.x = c.axis ? c.line + c.lane : c.pos; c.z = c.axis ? c.pos : c.line + c.lane;
      d.position.set(c.x, 0.1, c.z); d.scale.set(c.sx, c.sy, c.sz);
      d.rotation.y = c.axis ? (c.dir > 0 ? 0 : Math.PI) : c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      d.updateMatrix();
      this.carBody.setMatrixAt(i, d.matrix); this.carCabin.setMatrixAt(i, d.matrix);
      this.carHead.setMatrixAt(i, d.matrix); this.carTail.setMatrixAt(i, d.matrix);
    });
    [this.carBody, this.carCabin, this.carHead, this.carTail].forEach((m) => (m.instanceMatrix.needsUpdate = true));
  }

  /* drones, elevated maglev train, rain */
  initExtras() {
    const r = rng(5), S = this.scene, N = 28;
    this.d2 = new THREE.Object3D();
    this.drones = Array.from({ length: N }, () => ({ cx: (r() - 0.5) * 240, cz: (r() - 0.5) * 240, rad: 15 + r() * 40, h: 45 + r() * 70, sp: (0.2 + r() * 0.4) * (r() > 0.5 ? 1 : -1), ph: r() * 6.28 }));
    this.droneBody = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.5, 2.4), new THREE.MeshStandardMaterial({ color: '#222a36', metalness: 0.8, roughness: 0.3 }), N);
    this.droneLight = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 8, 6).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), N);
    const c1 = new THREE.Color('#00e5ff'), c2 = new THREE.Color('#ff4fd8');
    for (let i = 0; i < N; i++) this.droneLight.setColorAt(i, i % 2 ? c1 : c2);
    this.droneBody.frustumCulled = this.droneLight.frustumCulled = false; S.add(this.droneBody, this.droneLight);

    // maglev loop around the city at y=13
    const H = 126, Y = 13; this.train = { H, Y, L: H * 8 };
    const beam = new THREE.MeshStandardMaterial({ color: '#2a3342', metalness: 0.6, roughness: 0.5 });
    [[2 * H + 3, 0.8, 3, 0, -H], [2 * H + 3, 0.8, 3, 0, H], [3, 0.8, 2 * H + 3, -H, 0], [3, 0.8, 2 * H + 3, H, 0]].forEach(([w, h, d, x, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), beam); m.position.set(x, Y, z); m.castShadow = true; S.add(m);
    });
    const n = Math.floor(this.train.L / 21), pil = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.9, Y).translate(0, Y / 2, 0), beam, n), o = this.d2;
    for (let i = 0; i < n; i++) { const q = this.trainPos(i * 21); o.position.set(q.x, 0, q.z); o.rotation.set(0, 0, 0); o.updateMatrix(); pil.setMatrixAt(i, o.matrix); }
    S.add(pil);
    this.carriages = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 2.6, 8.5), new THREE.MeshStandardMaterial({ color: '#cfe8ff', emissive: '#00e5ff', emissiveIntensity: 0.35, metalness: 0.7, roughness: 0.25 }), 6);
    this.carriages.frustumCulled = false; S.add(this.carriages);

    // rain (hidden until enabled)
    const R = 2500; this.rainXYZ = new Float32Array(R * 3);
    for (let i = 0; i < R; i++) this.rainXYZ.set([(r() - 0.5) * 300, r() * 120, (r() - 0.5) * 300], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R * 6), 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#a8c8ff', transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false; this.rain.visible = false; S.add(this.rain);
  }

  trainPos(s) {
    const { H, L } = this.train, k = ((s % L) + L) % L, side = Math.floor(k / (2 * H)), u = k - side * 2 * H;
    return [{ x: -H + u, z: -H, ry: Math.PI / 2 }, { x: H, z: -H + u, ry: 0 }, { x: H - u, z: H, ry: -Math.PI / 2 }, { x: -H, z: H - u, ry: Math.PI }][side];
  }

  updateExtras(dt, t) {
    const d = this.d2; d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0);
    this.drones.forEach((p, i) => {
      const a = t * p.sp + p.ph;
      d.position.set(p.cx + Math.cos(a) * p.rad, p.h + Math.sin(t * 0.8 + p.ph) * 2, p.cz + Math.sin(a) * p.rad);
      d.rotation.y = -a; d.updateMatrix(); this.droneBody.setMatrixAt(i, d.matrix); this.droneLight.setMatrixAt(i, d.matrix);
    });
    this.droneBody.instanceMatrix.needsUpdate = this.droneLight.instanceMatrix.needsUpdate = true;
    this.trainS = (this.trainS + 22 * dt) % this.train.L;
    for (let i = 0; i < 6; i++) {
      const q = this.trainPos(this.trainS - i * 9.5); d.position.set(q.x, this.train.Y + 1.9, q.z); d.rotation.y = q.ry; d.updateMatrix(); this.carriages.setMatrixAt(i, d.matrix);
    }
    this.carriages.instanceMatrix.needsUpdate = true;
    if (this.rainOn) {
      const pa = this.rain.geometry.attributes.position, a = pa.array, v = this.rainXYZ;
      for (let i = 0; i < v.length; i += 3) {
        v[i + 1] -= 90 * dt; if (v[i + 1] < 0) v[i + 1] += 120;
        const j = i * 2; a[j] = a[j + 3] = v[i]; a[j + 1] = v[i + 1]; a[j + 4] = v[i + 1] + 2.4; a[j + 2] = a[j + 5] = v[i + 2];
      }
      pa.needsUpdate = true;
    }
  }

  /* bloom post-processing (high quality only) */
  initPost() {
    const size = new THREE.Vector2(); this.renderer.getSize(size);
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(size, 0.8, 0.5, 0.6); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  initControls() {
    const c = (this.controls = new OrbitControls(this.camera, this.renderer.domElement));
    c.enableDamping = true; c.dampingFactor = 0.07; c.maxPolarAngle = Math.PI / 2.05;
    c.minDistance = 18; c.maxDistance = 360; c.autoRotateSpeed = 0.6; c.zoomSpeed = 0.9;
    c.target.set(0, 10, 0);
    const hl = (this.highlight = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#00ffe1', transparent: true })));
    hl.visible = false; this.scene.add(hl);
  }

  initEvents() {
    const el = this.renderer.domElement, ray = (this.ray = new THREE.Raycaster()), p = new THREE.Vector2();
    let down = null, lastMove = 0;
    this.pick = (e) => {
      const r = el.getBoundingClientRect();
      p.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(p, this.camera);
      return ray.intersectObjects(this.pickables, false)[0];
    };
    this.on = {
      down: (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; },
      up: (e) => {
        if (!down || !this.controls.enabled) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
        if (moved < 6 && dt < 500) { const hit = this.pick(e); hit ? this.selectMesh(hit.object) : this.clearSelection(true); }
      },
      move: (e) => {
        if (e.pointerType !== 'mouse' || e.buttons || performance.now() - lastMove < 80) return;
        lastMove = performance.now(); const hit = this.pick(e); el.style.cursor = hit ? 'pointer' : 'grab';
        this.onHover(hit ? { name: hit.object.userData.building.name, x: e.clientX, y: e.clientY } : null);
      },
      key: (e) => { const k = e.key.toLowerCase(); if ('wasd'.includes(k) && k.length === 1) { e.type === 'keydown' ? this.keys.add(k) : this.keys.delete(k); } },
      resize: () => {
        const w = this.container.clientWidth, h = this.container.clientHeight; if (!w || !h) return;
        this.renderer.setSize(w, h); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      },
    };
    el.addEventListener('pointerdown', this.on.down); el.addEventListener('pointerup', this.on.up); el.addEventListener('pointermove', this.on.move);
    window.addEventListener('keydown', this.on.key); window.addEventListener('keyup', this.on.key);
    this.ro = new ResizeObserver(this.on.resize); this.ro.observe(this.container);
  }

  /* ---------------- public API ---------------- */
  fly(pos, target, dur = 2) {
    const { camera, controls } = this;
    gsap.killTweensOf([camera.position, controls.target]);
    controls.enabled = false;
    gsap.to(camera.position, { x: pos[0], y: pos[1], z: pos[2], duration: dur, ease: 'power3.inOut' });
    gsap.to(controls.target, { x: target[0], y: target[1], z: target[2], duration: dur, ease: 'power3.inOut', onComplete: () => (controls.enabled = true) });
  }
  intro() { this.fly([95, 80, 110], [0, 15, 0], 3.2); }
  flyToLocation(i) {
    const l = LOCATIONS[i], [x, z] = l.center;
    this.fly([x + l.cam[0], l.cam[1], z + l.cam[2]], [x, 8, z]);
  }
  flyToXZ(x, z) {
    const { camera, controls } = this, off = camera.position.clone().sub(controls.target);
    x = clamp(x, -BOUND, BOUND); z = clamp(z, -BOUND, BOUND);
    this.fly([x + off.x, off.y, z + off.z], [x, controls.target.y, z], 1.4);
  }
  resetView() { this.clearSelection(); this.fly([95, 80, 110], [0, 15, 0], 1.8); }
  zoom(f) {
    const { camera, controls } = this, v = camera.position.clone().sub(controls.target);
    v.setLength(clamp(v.length() * f, controls.minDistance, controls.maxDistance)); v.add(controls.target);
    gsap.to(camera.position, { x: v.x, y: v.y, z: v.z, duration: 0.45, ease: 'power2.out' });
  }
  setAutoRotate(b) { this.controls.autoRotate = b; }

  selectMesh(mesh) {
    const info = mesh.userData.building; mesh = this.mainMesh.get(info.id) || mesh;
    this.highlight.geometry.dispose();
    this.highlight.geometry = new THREE.EdgesGeometry(mesh.geometry);
    this.highlight.position.copy(mesh.position); this.highlight.scale.setScalar(1.015); this.highlight.visible = true;
    const dist = Math.max(45, info.h * 1.1 + 35), dir = new THREE.Vector3(0.6, 0.45, 0.8).normalize().multiplyScalar(dist);
    this.fly([info.x + dir.x, info.h * 0.4 + dir.y, info.z + dir.z], [info.x, info.h * 0.45, info.z], 1.6);
    this.onSelect(info);
  }
  clearSelection(notify) { this.highlight.visible = false; notify && this.onSelect(null); }

  selectById(id) { const m = this.mainMesh.get(id); m && this.selectMesh(m); }

  setQuality(q) {
    this.quality = q; this.post = q === 'high';
    const pr = q === 'low' ? 1 : Math.min(window.devicePixelRatio, q === 'medium' ? 1.5 : 2);
    this.renderer.setPixelRatio(pr); this.composer.setPixelRatio(pr); this.on && this.on.resize();
    this.renderer.shadowMap.needsUpdate = true;
  }
  setRain(b) {
    this.rainOn = b; this.rain.visible = b;
    gsap.to(this.scene.fog, { far: b ? 300 : 540, duration: 1.5 });
  }
  setCycle(b) {
    this.cycle = b;
    if (b) { gsap.killTweensOf(this.time); this.cycleT = Math.acos(clamp(2 * this.time.n - 1, -1, 1)); return this.night; }
    this.setNight(this.time.n > 0.5); return this.night;
  }
  setStreet(b) {
    const { camera, controls } = this; this.street = b;
    if (b) {
      const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
      const t = controls.target; controls.minDistance = 2; controls.maxPolarAngle = Math.PI / 1.95;
      this.fly([t.x - f.x * 14, 4, t.z - f.z * 14], [t.x, 4, t.z], 1.6);
    } else {
      controls.minDistance = 18; this.fly([controls.target.x + 70, 80, controls.target.z + 80], [controls.target.x, 12, controls.target.z], 1.6);
    }
  }

  setNight(b) {
    this.night = b;
    gsap.to(this.time, { n: b ? 1 : 0, duration: 1.6, ease: 'power2.inOut', onUpdate: () => this.applyTime() });
  }

  applyTime() {
    const n = this.time.n, sky = new THREE.Color('#79c0ff').lerp(new THREE.Color('#050a18'), n);
    this.scene.background.copy(sky); this.scene.fog.color.copy(sky);
    this.sun.color.set('#fff1d6').lerp(new THREE.Color('#8aa6ff'), n);
    this.sun.intensity = mix(2.6, 0.55, n);
    this.sun.position.set(mix(140, -110, n), mix(170, 130, n), mix(90, -70, n));
    this.hemi.intensity = mix(0.95, 0.4, n);
    this.hemi.color.set('#cfe6ff').lerp(new THREE.Color('#3a4f8a'), n);
    this.renderer.toneMappingExposure = mix(1, 1.15, n);
    this.mats.forEach((m) => (m.emissiveIntensity = mix(0.05, 1.1, n)));
    this.lampMat.color.set('#a09880').lerp(new THREE.Color('#ffe6a8'), n);
    this.stars.material.opacity = clamp((n - 0.4) / 0.6, 0, 1);
    if (Math.abs(n - (this._sn ?? -1)) > 0.03 || n === 0 || n === 1) { this.renderer.shadowMap.needsUpdate = true; this._sn = n; }
    this.bloom.strength = mix(0.25, 0.85, n); this.bloom.threshold = mix(0.95, 0.55, n);
  }

  getView() {
    const { camera: c, controls: t } = this;
    return { camX: c.position.x, camZ: c.position.z, tx: t.target.x, tz: t.target.z, yaw: Math.atan2(t.target.x - c.position.x, t.target.z - c.position.z) };
  }

  /* ---------------- loop ---------------- */
  loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    this.updateCars(dt); this.updateExtras(dt, t);
    if (this.cycle) { this.cycleT += dt / 45; this.time.n = 0.5 + 0.5 * Math.cos(this.cycleT); this.night = this.time.n > 0.5; this.applyTime(); }
    this.frames++; this.fpsT += dt; if (this.fpsT > 0.5) { this.fps = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; }
    const { camera, controls } = this;
    if (this.keys.size && controls.enabled) { // WASD free-roam
      const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
      const rt = new THREE.Vector3(-f.z, 0, f.x), v = new THREE.Vector3(), sp = (30 + camera.position.distanceTo(controls.target) * 0.5) * dt;
      if (this.keys.has('w')) v.add(f); if (this.keys.has('s')) v.sub(f); if (this.keys.has('d')) v.add(rt); if (this.keys.has('a')) v.sub(rt);
      v.multiplyScalar(sp); camera.position.add(v); controls.target.add(v);
    }
    const tg = controls.target, cx = clamp(tg.x, -BOUND, BOUND), cz = clamp(tg.z, -BOUND, BOUND);
    if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
    controls.update();
    this.beaconMat.color.setScalar(0).add(new THREE.Color(1, 0.1, 0.15).multiplyScalar(0.35 + 0.65 * (Math.sin(t * 3) * 0.5 + 0.5)));
    if (this.highlight.visible) this.highlight.material.opacity = 0.6 + 0.4 * Math.sin(t * 5);
    this.post ? this.composer.render() : this.renderer.render(this.scene, camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.on.down); el.removeEventListener('pointerup', this.on.up); el.removeEventListener('pointermove', this.on.move);
    window.removeEventListener('keydown', this.on.key); window.removeEventListener('keyup', this.on.key);
    gsap.killTweensOf([this.camera.position, this.controls.target, this.time]);
    this.controls.dispose();
    this.scene.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
    this.disposables.forEach((d) => d.dispose());
    this.composer.dispose(); this.renderer.dispose(); el.remove();
  }
}
