// Builds the complete DWC installation for a given plant count: tote reservoir + lid,
// net pots with LECA, plants, roots, nutrient solution, aeration (pump, check valve,
// PVC manifold, airline, air stones, bubbles) and the greenhouse bench it sits on.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  GeoBuilder, roundedRectPath, sweepProfile, shapeGeometryFromPath, shapeFromPath,
  addHexa, addRingBand, orientOutward,
} from './geometry.js';
import { RNG, hashSeed } from './rng.js';
import { fbm3 } from './noise.js';
import { buildPlant, CROPS } from './plants.js';
import { buildRoots } from './roots.js';
import * as TX from './textures.js';

export const BENCH_HEIGHT = 0.78;

export const RESERVOIR_STYLES = {
  black: { body: 0x1c1d1f, lid: 0x202124, name: 'Black HDPE tote' },
  'black-yellow': { body: 0x1c1d1f, lid: 0xd9a21b, name: 'Black HDPE tote, yellow lid' },
  white: { body: 0xe4e3dc, lid: 0xeae8e1, name: 'White food-grade HDPE' },
  grey: { body: 0x55595d, lid: 0xe6e5df, name: 'Grey HDPE tote, white lid' },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

/* ------------------------------------------------------------ Materials */
let MATS = null;
const leafMatCache = new Map();
const plasticCache = new Map();

function plastic(color, rough = 1.0) {
  const key = color + ':' + rough;
  if (plasticCache.has(key)) return plasticCache.get(key);
  const pl = TX.plasticTextures();
  const m = new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0, roughnessMap: pl.roughnessMap,
    normalMap: pl.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), side: THREE.DoubleSide,
  });
  plasticCache.set(key, m);
  return m;
}

function materials() {
  if (MATS) return MATS;
  const pl = TX.plasticTextures();
  pl.normalMap.repeat.set(5, 5); pl.roughnessMap.repeat.set(5, 5);
  const peb = TX.pebbleTextures();
  const wood = TX.woodTextures();
  const galv = TX.galvanizedTextures(); galv.map.repeat.set(1, 3); galv.roughnessMap.repeat.set(1, 3);
  const stone = TX.airstoneTextures();
  const hatch = TX.hatchTexture(); hatch.repeat.set(1 / 0.03, 1 / 0.03);
  const water = TX.waterNormal(); water.repeat.set(4, 4);
  MATS = {
    section: new THREE.MeshStandardMaterial({ map: hatch, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    pebble: new THREE.MeshStandardMaterial({ map: peb.map, normalMap: peb.normalMap, roughnessMap: peb.roughnessMap, roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) }),
    stone: new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normalMap, roughness: 0.95 }),
    barb: new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.45 }),
    tube: new THREE.MeshPhysicalMaterial({ color: 0x141517, roughness: 0.36, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    cord: new THREE.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.6 }),
    pvc: new THREE.MeshPhysicalMaterial({ color: 0xe6e6e1, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35, normalMap: pl.normalMap, normalScale: new THREE.Vector2(0.15, 0.15) }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc7a066, metalness: 1, roughness: 0.34 }),
    lever: new THREE.MeshStandardMaterial({ color: 0xb4302a, roughness: 0.5 }),
    pumpShell: new THREE.MeshPhysicalMaterial({ color: 0x2b2e32, roughness: 0.62, roughnessMap: pl.roughnessMap, normalMap: pl.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), clearcoat: 0.12, clearcoatRoughness: 0.6 }),
    pumpBase: new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.75 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.92 }),
    knob: new THREE.MeshStandardMaterial({ color: 0x3c3f44, roughness: 0.4 }),
    vent: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.9 }),
    cvBody: new THREE.MeshPhysicalMaterial({ color: 0xdedbd0, roughness: 0.28, clearcoat: 0.4 }),
    cvCap: new THREE.MeshStandardMaterial({ color: 0xa3332b, roughness: 0.45 }),
    wood: new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, roughnessMap: wood.roughnessMap, roughness: 1 }),
    galv: new THREE.MeshStandardMaterial({ map: galv.map, roughnessMap: galv.roughnessMap, roughness: 1, metalness: 0.85, color: 0xd8dadc }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.035, transmission: 1, ior: 1.333, thickness: 0.06,
      attenuationColor: new THREE.Color(0.78, 0.87, 0.66), attenuationDistance: 0.45, specularIntensity: 1,
      normalMap: water, normalScale: new THREE.Vector2(0.06, 0.06), envMapIntensity: 1,
    }),
    bubble: new THREE.MeshStandardMaterial({ color: 0xf2f6f7, metalness: 1, roughness: 0.06, envMapIntensity: 1.3 }),
    root: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) }),
    rootHair: new THREE.LineBasicMaterial({ vertexColors: true }),
    stem: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
    gauge: new THREE.MeshBasicMaterial({ color: 0x1e2022 }),
    level: new THREE.MeshBasicMaterial({ color: 0x1f5d86 }),
    grommet: new THREE.MeshStandardMaterial({ color: 0x111213, roughness: 0.65 }),
  };
  return MATS;
}

function leafMaterial(cropKey, variant) {
  const key = cropKey + ':' + variant;
  if (leafMatCache.has(key)) return leafMatCache.get(key);
  const crop = CROPS[cropKey];
  const { map, normalMap } = TX.leafTextures(cropKey, crop.tex, variant);
  const m = new THREE.MeshPhysicalMaterial({
    map, normalMap, normalScale: new THREE.Vector2(crop.normalScale, crop.normalScale),
    vertexColors: true, side: THREE.DoubleSide, roughness: crop.rough, metalness: 0,
    sheen: 0.35, sheenRoughness: 0.65, sheenColor: new THREE.Color(crop.sheen),
    clearcoat: crop.clearcoat, clearcoatRoughness: 0.45, specularIntensity: 0.55,
  });
  leafMatCache.set(key, m);
  return m;
}

/* -------------------------------------------------------------- Layout */
function layoutGrid(n) {
  let best = null;
  for (let rows = 1; rows <= n; rows++) {
    const cols = Math.ceil(n / rows);
    const waste = rows * cols - n;
    if (waste >= cols) continue;
    const score = waste * 1.0 + Math.abs(Math.log(cols / rows / 2.0)) * 2;
    if (!best || score < best.score) best = { rows, cols, score };
  }
  return best;
}

function spacingFor(n) { return n <= 2 ? 0.25 : n <= 6 ? 0.24 : n <= 16 ? 0.23 : n <= 32 ? 0.22 : 0.21; }
function heightFor(n) { return n <= 4 ? 0.27 : n <= 12 ? 0.30 : n <= 30 ? 0.33 : 0.36; }

// CSS2DRenderer owns the element's transform, so styling goes on an inner element.
function makeLabel(cls, text, anchorX) {
  const outer = document.createElement('div');
  const inner = document.createElement('div');
  inner.className = cls; inner.textContent = text;
  outer.appendChild(inner);
  const o = new CSS2DObject(outer);
  o.center.set(anchorX, 0.5);
  return o;
}

/* ------------------------------------------------------------ Net pot */
let NET_POT_GEO = null;
const POT = { rimR: 0.042, topR: 0.0355, botR: 0.0275, h: 0.0705 };
function potRadiusAt(y) { return lerp(POT.botR, POT.topR, (y + 0.068) / 0.065); }

function netPotGeometry() {
  if (NET_POT_GEO) return NET_POT_GEO;
  const b = new GeoBuilder();
  const seg = 40;
  addRingBand(b, 0.042, 0.042, 0, -0.003, 0.0085, seg); // flange resting on lid
  addRingBand(b, 0.0356, 0.0351, -0.003, -0.011, 0.0016, seg); // collar
  addRingBand(b, 0.0319, 0.0314, -0.0355, -0.0392, 0.0016, seg); // mid hoop
  addRingBand(b, 0.0286, 0.0276, -0.062, -0.068, 0.0016, seg); // base hoop
  addRingBand(b, 0.0276, 0.0276, -0.068, -0.0705, 0.0045, seg); // base rim
  addRingBand(b, 0.009, 0.009, -0.068, -0.0705, 0.009, 18); // hub
  const ribs = 16;
  const spans = [[-0.011, -0.0355], [-0.0392, -0.062]];
  for (let k = 0; k < ribs; k++) {
    const a = (k / ribs) * Math.PI * 2;
    for (const [y1, y0] of spans) {
      const c = [];
      for (const y of [y0, y1]) {
        const ro = potRadiusAt(y), ri = ro - 0.0016, hw = 0.0021 / ro;
        for (const [rr, aa] of [[ro, a - hw], [ro, a + hw], [ri, a + hw], [ri, a - hw]]) c.push(V(Math.cos(aa) * rr, y, Math.sin(aa) * rr));
      }
      addHexa(b, c);
    }
  }
  // bottom spokes
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2, ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca, w = 0.0016;
    const c = [];
    for (const y of [-0.0705, -0.068]) {
      for (const [r, s] of [[0.008, -1], [0.025, -1], [0.025, 1], [0.008, 1]]) c.push(V(ca * r + px * w * s, y, sa * r + pz * w * s));
    }
    addHexa(b, c);
  }
  NET_POT_GEO = b.build(false);
  return NET_POT_GEO;
}

let PEBBLE_GEOS = null;
function pebbleGeometries() {
  if (PEBBLE_GEOS) return PEBBLE_GEOS;
  PEBBLE_GEOS = [0, 1, 2].map((s) => {
    const g = new THREE.SphereGeometry(1, 14, 10);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = fbm3(v.x * 1.4 + s * 10, v.y * 1.4, v.z * 1.4, 3, 7 + s);
      v.multiplyScalar(1 + (n - 0.5) * 0.42);
      v.y *= 0.84 + s * 0.04; v.z *= 0.93;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
  return PEBBLE_GEOS;
}

/* ------------------------------------------------------------- Pump */
function buildPump(M, rating, outlets) {
  const g = new THREE.Group();
  const W = 0.17, D = 0.1;
  const base = new THREE.Mesh(new RoundedBoxGeometry(W, 0.022, D, 3, 0.008), M.pumpBase);
  base.position.y = 0.017;
  const shell = new THREE.Mesh(new RoundedBoxGeometry(W - 0.008, 0.062, D - 0.008, 6, 0.022), M.pumpShell);
  shell.position.y = 0.052;
  shell.scale.y = 1.0;
  g.add(base, shell);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.007, 16), M.rubber);
    f.position.set(sx * (W / 2 - 0.02), 0.0035, sz * (D / 2 - 0.018));
    g.add(f);
  }
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.013, 0.011, 28), M.knob);
  knob.position.set(W / 2 - 0.034, 0.087, 0.012);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.0015, 0.0008, 0.008), new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 0.5 }));
  mark.position.set(W / 2 - 0.034, 0.0929, 0.016);
  g.add(knob, mark);
  for (let k = 0; k < 6; k++) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.0016, 0.0032), M.vent);
    v.position.set(-0.03, 0.0832, -0.026 + k * 0.0095);
    g.add(v);
  }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.094, 0.033), new THREE.MeshStandardMaterial({ map: TX.pumpLabel(rating, outlets), roughness: 0.55 }));
  label.position.set(-0.012, 0.052, (D - 0.008) / 2 + 0.0006);
  g.add(label);
  const tips = [];
  const xs = outlets === 1 ? [0] : [-0.024, 0.024];
  for (const x of xs) {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.003, 0.017, 14), M.knob);
    n.rotation.x = Math.PI / 2;
    n.position.set(x, 0.046, -(D - 0.008) / 2 - 0.0085);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0032, 0.0008, 6, 14), M.knob);
    ring.position.set(x, 0.046, -(D - 0.008) / 2 - 0.012);
    g.add(n, ring);
    tips.push(V(x, 0.046, -(D - 0.008) / 2 - 0.017));
  }
  const grom = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 12), M.rubber);
  grom.rotation.z = Math.PI / 2;
  grom.position.set(W / 2 - 0.002, 0.03, 0.02);
  g.add(grom);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, tips, cordStart: V(W / 2 + 0.002, 0.03, 0.02) };
}

/* ------------------------------------------------------------ Bench */
function buildBench(M, x0, x1, z0, z1, h, rng) {
  const g = new THREE.Group();
  const pitch = 0.1, w = 0.088, thk = 0.022;
  const nz = Math.max(3, Math.round((z1 - z0) / pitch));
  z1 = z0 + nz * pitch;
  const L = x1 - x0, cx = (x0 + x1) / 2;
  const slats = [];
  for (let k = 0; k < nz; k++) {
    const sg = new RoundedBoxGeometry(L, thk, w, 2, 0.003);
    const uv = sg.attributes.uv;
    const ou = rng.range(0, 0.45), ov = rng.range(0, 0.8);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55 + ou, uv.getY(i) * 0.18 + ov);
    sg.translate(cx, -thk / 2, z0 + (k + 0.5) * pitch);
    slats.push(sg);
  }
  const slatMesh = new THREE.Mesh(mergeGeometries(slats), M.wood);
  const parts = [];
  const box = (sx, sy, sz, x, y, z) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.translate(x, y, z); parts.push(b); };
  const tube = 0.04;
  const nLegX = Math.max(2, Math.ceil(L / 1.3) + 1);
  const legXs = Array.from({ length: nLegX }, (_, i) => lerp(x0 + 0.05, x1 - 0.05, i / (nLegX - 1)));
  const legZs = [z0 + 0.04, z1 - 0.04];
  const yTopRail = -thk - tube / 2;
  for (const x of legXs) for (const z of legZs) {
    box(tube, h - thk, tube, x, -thk - (h - thk) / 2, z);
    const f = new THREE.CylinderGeometry(0.017, 0.02, 0.012, 16); f.translate(x, -h + 0.006, z); parts.push(f);
  }
  for (const z of legZs) box(L, tube, tube, cx, yTopRail, z);
  for (const x of legXs) box(tube, tube, z1 - z0, x, yTopRail, (z0 + z1) / 2);
  for (const z of legZs) box(L, 0.03, 0.03, cx, -h + 0.16, z);
  for (const x of [legXs[0], legXs[legXs.length - 1]]) box(0.03, 0.03, z1 - z0, x, -h + 0.16, (z0 + z1) / 2);
  const frame = new THREE.Mesh(mergeGeometries(parts), M.galv);
  for (const m of [slatMesh, frame]) { m.castShadow = true; m.receiveShadow = true; m.userData.component = { type: 'bench' }; }
  g.add(slatMesh, frame);
  return { group: g, z1, pick: [slatMesh, frame] };
}

/* ======================================================= buildSystem */
export function buildSystem(params) {
  const M = materials();
  const { count, crop: cropKey, maturity, style, potColor, seed } = params;
  const crop = CROPS[cropKey];
  const rng = new RNG(hashSeed(seed, count, 99));
  const lod = count <= 10 ? 1 : count <= 24 ? 0.8 : count <= 50 ? 0.62 : 0.5;
  const rootLod = count <= 10 ? 1 : count <= 24 ? 0.7 : count <= 50 ? 0.5 : 0.4;

  const group = new THREE.Group();
  group.name = 'DWC system';
  group.position.y = BENCH_HEIGHT;
  const pick = [], fullOnly = [], cutOnly = [], labels = [];

  /* --- dimensions --- */
  const { rows, cols } = layoutGrid(count);
  const s = spacingFor(count), H = heightFor(count);
  const t = 0.0045, tb = 0.006, T = 0.022, lip = 0.016, lipDrop = 0.022;
  const ihwT = cols * s / 2 + 0.014, ihdT = rows * s / 2 + 0.014;
  const hwB = ihwT + t - T, hdB = ihdT + t - T;
  const frontRowZ = ((rows - 1) / 2) * s;
  const zc = frontRowZ + 0.045;
  const r = clamp(hdB - zc - 0.004, 0.012, 0.045);
  const oIn = (y) => -t + T * (y - tb) / (H - tb);
  const oLid = T + lip + 0.003;
  const lidTop = H + 0.010;
  const yRim = lidTop + 0.003;
  const yPotBot = yRim - POT.h;
  const yw = Math.max(tb + 0.06, yPotBot + 0.012 - 0.035 * maturity);
  const outerHW = hwB + oLid + 0.0015, outerHD = hdB + oLid + 0.0015;

  /* --- plant positions (rows back -> front, last row centred) --- */
  const plantPos = [];
  for (let rr = 0; rr < rows; rr++) {
    const inRow = Math.min(cols, count - rr * cols);
    for (let c = 0; c < inRow; c++) {
      plantPos.push({ x: (c - (inRow - 1) / 2) * s, z: (rr - (rows - 1) / 2) * s });
    }
  }

  /* --- reservoir tote --- */
  const yL = H - lipDrop, oL = T * yL / H;
  const prof = [[-0.004, 0], [0, 0.004], [oL, yL], [oL + lip, yL], [T + lip, H - 0.004], [T + lip - 0.002, H], [T - t, H], [-t, tb]];
  const body = plastic(RESERVOIR_STYLES[style].body);
  const lidMat = plastic(RESERVOIR_STYLES[style].lid);

  const toteGeo = (cut) => {
    const path = roundedRectPath(hwB, hdB, r, 10, cut ? zc : null);
    const b = new GeoBuilder();
    sweepProfile(b, path, prof);
    const wall = b.build(true);
    const geo = mergeGeometries([wall, shapeGeometryFromPath(path, -0.004, 0), shapeGeometryFromPath(path, -t, tb)]);
    return geo;
  };
  const toteFull = new THREE.Mesh(toteGeo(false), body);
  const toteCut = new THREE.Mesh(toteGeo(true), body);
  for (const m of [toteFull, toteCut]) { m.castShadow = true; m.receiveShadow = true; m.userData.component = { type: 'reservoir' }; group.add(m); pick.push(m); }
  fullOnly.push(toteFull); cutOnly.push(toteCut);

  // hatched section face where the tote walls are cut
  {
    const sh = new THREE.Shape();
    const R = prof.map(([o, y]) => [hwB + o, y]);
    const Lp = prof.map(([o, y]) => [-(hwB + o), y]).reverse();
    [...R, ...Lp].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    sh.closePath();
    const sg = new THREE.ShapeGeometry(sh);
    sg.translate(0, 0, zc + 0.0002);
    const sec = new THREE.Mesh(sg, M.section);
    sec.userData.component = { type: 'reservoir' };
    group.add(sec); cutOnly.push(sec); pick.push(sec);
  }

  /* --- aeration layout (needed for lid holes) --- */
  const nStones = clamp(Math.ceil(count / 4), 1, 12);
  const lines = rows >= 2 && nStones >= 4 ? 2 : 1;
  const perLine = Math.ceil(nStones / lines);
  const iwB = hwB - t, idB = hdB - t;
  const stones = [];
  for (let l = 0; l < lines; l++) {
    const nInLine = Math.min(perLine, nStones - l * perLine);
    for (let i = 0; i < nInLine; i++) {
      const sx = -iwB + 0.03 + (i + 0.5) * ((2 * iwB - 0.06) / nInLine);
      const sz = lines === 1 ? 0.01 : (l === 0 ? -idB * 0.42 : idB * 0.42);
      const hx = clamp(sx + (lines === 2 ? (l === 0 ? -0.022 : 0.022) : 0), -ihwT + 0.03, ihwT - 0.03);
      stones.push({ x: sx, z: sz, hx });
    }
  }
  const zHole = -(ihdT - 0.022);

  /* --- lid --- */
  const lidGeo = (cut) => {
    const path = roundedRectPath(hwB, hdB, r, 10, cut ? zc : null);
    const shape = shapeFromPath(path, oLid);
    for (const p of plantPos) { const h = new THREE.Path(); h.absarc(p.x, -p.z, 0.0372 + 0.0015, 0, Math.PI * 2, true); shape.holes.push(h); }
    for (const st of stones) { const h = new THREE.Path(); h.absarc(st.hx, -zHole, 0.0035 + 0.0015, 0, Math.PI * 2, true); shape.holes.push(h); }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 20 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, H + 0.0015, 0);
    const b = new GeoBuilder();
    sweepProfile(b, path, [[oLid + 0.0015, H + 0.004], [oLid + 0.0015, H - 0.015], [oLid - 0.0015, H - 0.015], [oLid - 0.0015, H + 0.001]]);
    return { geo, skirt: b.build(true) };
  };
  for (const cut of [false, true]) {
    const { geo, skirt } = lidGeo(cut);
    const lg = new THREE.Group();
    const a = new THREE.Mesh(geo, lidMat), bm = new THREE.Mesh(skirt, lidMat);
    for (const m of [a, bm]) { m.castShadow = true; m.receiveShadow = true; m.userData.component = { type: 'lid' }; pick.push(m); }
    lg.add(a, bm);
    group.add(lg);
    (cut ? cutOnly : fullOnly).push(lg);
  }
  // grommets for the air lines
  {
    const gg = stones.map((st) => { const tg = new THREE.TorusGeometry(0.0046, 0.0013, 8, 18); tg.rotateX(Math.PI / 2); tg.translate(st.hx, lidTop + 0.0005, zHole); return tg; });
    const gm = new THREE.Mesh(mergeGeometries(gg), M.grommet);
    gm.castShadow = true;
    group.add(gm);
  }

  /* --- net pots (instanced) --- */
  const potMat = plastic(potColor === 'white' ? 0xe9e8e3 : 0x171819, 1.05);
  const pots = new THREE.InstancedMesh(netPotGeometry(), potMat, count);
  const dummy = new THREE.Object3D();
  plantPos.forEach((p, i) => {
    dummy.position.set(p.x, yRim, p.z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.updateMatrix();
    pots.setMatrixAt(i, dummy.matrix);
  });
  pots.castShadow = true; pots.receiveShadow = true;
  pots.userData.component = { type: 'netpot' };
  group.add(pots); pick.push(pots);

  /* --- LECA clay pebbles (instanced, only the visible shell of each pot) --- */
  {
    const geos = pebbleGeometries();
    const buckets = [[], [], []];
    plantPos.forEach((p, pi) => {
      const prng = new RNG(hashSeed(seed, pi, 3));
      const placed = [];
      const target = Math.round(lerp(60, 42, clamp((count - 10) / 40, 0, 1)));
      for (let tr = 0; tr < 700 && placed.length < target; tr++) {
        const rad = prng.range(0.0042, 0.0072);
        const y = prng.range(-0.064, -0.0045);
        const rIn = potRadiusAt(y) - 0.0016;
        const maxR = rIn - rad * 0.55;
        const rho = Math.sqrt(prng.next()) * maxR;
        if (rho < rIn - 0.011 && y < -0.015) continue; // hidden interior
        const th = prng.range(0, Math.PI * 2);
        const x = Math.cos(th) * rho, z = Math.sin(th) * rho;
        let ok = true;
        for (const q of placed) { const dx = q.x - x, dy = q.y - y, dz = q.z - z; if (dx * dx + dy * dy + dz * dz < (q.r + rad) * (q.r + rad) * 0.72) { ok = false; break; } }
        if (!ok) continue;
        placed.push({ x, y, z, r: rad });
      }
      for (const q of placed) buckets[prng.int(0, 2)].push({ x: p.x + q.x, y: yRim + q.y, z: p.z + q.z, r: q.r, rot: [prng.range(0, 6.28), prng.range(0, 6.28), prng.range(0, 6.28)], c: prng.range(0.82, 1.12), h: prng.range(-0.04, 0.04) });
    });
    const col = new THREE.Color();
    buckets.forEach((list, bi) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geos[bi], M.pebble, list.length);
      list.forEach((q, i) => {
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(q.rot[0], q.rot[1], q.rot[2]);
        dummy.scale.setScalar(q.r);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        col.setRGB(q.c, q.c * (0.97 + q.h), q.c * (0.95 + q.h));
        im.setColorAt(i, col);
      });
      im.receiveShadow = true;
      im.castShadow = false;
      group.add(im);
    });
  }

  /* --- plants --- */
  const plantMeta = [];
  const plantMeshes = [];
  const yPlant = yRim - 0.004;
  const floorY = lidTop + 0.0015 - yPlant;
  plantPos.forEach((p, i) => {
    const res = buildPlant(cropKey, hashSeed(seed, i, 11), maturity, lod, floorY);
    const mesh = new THREE.Mesh(res.leaves, leafMaterial(cropKey, res.variant));
    mesh.position.set(p.x, yPlant, p.z);
    mesh.rotation.set(rng.gauss() * 0.03, 0, rng.gauss() * 0.03);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.component = { type: 'plant', index: i };
    if (res.stems) {
      const sm = new THREE.Mesh(res.stems, M.stem);
      sm.castShadow = true; sm.receiveShadow = true;
      sm.userData.component = { type: 'plant', index: i };
      mesh.add(sm); pick.push(sm);
    }
    group.add(mesh); pick.push(mesh); plantMeshes.push(mesh);
    plantMeta.push({ leafCount: res.leafCount, canopy: res.canopy, height: res.height + (yPlant - lidTop), rootLen: 0 });
  });

  /* --- nutrient solution (cutaway only) --- */
  {
    const y0 = tb + 0.0006, y1 = yw;
    const o0 = oIn(y0) - 0.0008, o1 = oIn(y1) - 0.0008;
    const zf = zc - 0.0004;
    const path = roundedRectPath(hwB, hdB, r, 10, zf);
    const b = new GeoBuilder();
    sweepProfile(b, path, [[o0, y0], [o1, y1]]);
    const side = b.build(false);
    const fs = new THREE.Shape();
    fs.moveTo(hwB + o0, y0); fs.lineTo(hwB + o1, y1); fs.lineTo(-(hwB + o1), y1); fs.lineTo(-(hwB + o0), y0); fs.closePath();
    const front = new THREE.ShapeGeometry(fs); front.translate(0, 0, zf);
    const geo = mergeGeometries([side, shapeGeometryFromPath(path, o1, y1), shapeGeometryFromPath(path, o0, y0), front]);
    orientOutward(geo, V(0, (y0 + y1) / 2, (zf - hdB) / 2));
    const water = new THREE.Mesh(geo, M.water);
    water.userData.component = { type: 'water' };
    water.receiveShadow = true;
    group.add(water); cutOnly.push(water); pick.push(water);
  }

  /* --- air stones --- */
  const stoneY = tb + 0.0125;
  {
    const prof2 = [V(0, -0.025, 0), V(0.0098, -0.025, 0), V(0.0122, -0.0228, 0), V(0.0125, -0.02, 0), V(0.0125, 0.02, 0), V(0.0122, 0.0228, 0), V(0.0098, 0.025, 0), V(0, 0.025, 0)]
      .map((v) => new THREE.Vector2(v.x, v.y));
    const sGeo = new THREE.LatheGeometry(prof2, 28); sGeo.rotateX(Math.PI / 2);
    const cGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.008, 16); cGeo.rotateX(Math.PI / 2);
    const bGeo = new THREE.CylinderGeometry(0.0019, 0.0029, 0.011, 12); bGeo.rotateX(-Math.PI / 2);
    stones.forEach((st, i) => {
      const sm = new THREE.Mesh(sGeo, M.stone);
      sm.position.set(st.x, stoneY, st.z);
      sm.rotation.y = rng.gauss() * 0.08;
      const cm = new THREE.Mesh(cGeo, M.barb); cm.position.set(st.x, stoneY, st.z - 0.029);
      const bm = new THREE.Mesh(bGeo, M.barb); bm.position.set(st.x, stoneY, st.z - 0.038);
      for (const m of [sm, cm, bm]) { m.castShadow = true; m.receiveShadow = true; m.userData.component = { type: 'airstone', index: i }; group.add(m); pick.push(m); }
      st.barbTip = V(st.x, stoneY, st.z - 0.043);
    });
  }

  /* --- PVC manifold behind the tote --- */
  const zm = -(hdB + T + lip + 0.05), ym = 0.0125, pipeR = 0.0105;
  const xRight = outerHW + 0.02;
  const xLeft = Math.min(...stones.map((st) => st.hx)) - 0.045;
  const manifoldParts = [];
  {
    const len = xRight - xLeft;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pipeR, pipeR, len, 24), M.pvc);
    pipe.rotation.z = Math.PI / 2; pipe.position.set((xLeft + xRight) / 2, ym, zm);
    const capG = new THREE.CylinderGeometry(pipeR + 0.0022, pipeR + 0.0022, 0.022, 24); capG.rotateZ(Math.PI / 2);
    const capL = new THREE.Mesh(capG, M.pvc); capL.position.set(xLeft - 0.006, ym, zm);
    const capR = new THREE.Mesh(capG, M.pvc); capR.position.set(xRight + 0.006, ym, zm);
    manifoldParts.push(pipe, capL, capR);
    for (const x of [xLeft + 0.04, xRight - 0.04]) {
      const sad = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.006, 0.03), M.rubber);
      sad.position.set(x, 0.003, zm);
      manifoldParts.push(sad);
    }
    const valveAt = (x, withLever = true) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.012, 0.011), M.brass);
      body.position.set(x, ym + pipeR + 0.005, zm);
      const barb = new THREE.Mesh(new THREE.CylinderGeometry(0.0019, 0.0028, 0.012, 12), M.brass);
      barb.position.set(x, ym + pipeR + 0.017, zm);
      manifoldParts.push(body, barb);
      if (withLever) {
        const lev = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0022, 0.022), M.lever);
        lev.position.set(x, ym + pipeR + 0.0115, zm + 0.008);
        manifoldParts.push(lev);
      }
      return V(x, ym + pipeR + 0.023, zm);
    };
    stones.forEach((st) => { st.valveTip = valveAt(st.hx); });
    var inletTop = valveAt(xRight - 0.025, false);
    const endBarb = new THREE.Mesh(new THREE.CylinderGeometry(0.0019, 0.003, 0.014, 12), M.pvc);
    endBarb.rotation.z = -Math.PI / 2; endBarb.position.set(xRight + 0.024, ym, zm);
    manifoldParts.push(endBarb);
    var inletEnd = V(xRight + 0.031, ym, zm);
    for (const m of manifoldParts) { m.castShadow = true; m.receiveShadow = true; m.userData.component = { type: 'manifold' }; group.add(m); pick.push(m); }
  }

  /* --- pump --- */
  const pumpRatings = [2.5, 3.5, 6, 10, 20, 35, 60, 80];
  let solutionL = 0, capacityL = 0;
  {
    const area = (y) => { const o = oIn(y); return (2 * (hwB + o)) * (2 * (hdB + o)) - (4 - Math.PI) * Math.pow(r + o, 2); };
    const integ = (y0, y1) => { let a = 0; const n = 20; for (let i = 0; i < n; i++) a += area(lerp(y0, y1, (i + 0.5) / n)) * (y1 - y0) / n; return a * 1000; };
    capacityL = integ(tb, H);
    solutionL = integ(tb, yw);
  }
  const needFlow = Math.max(2, solutionL * 0.06);
  const rating = pumpRatings.find((x) => x >= needFlow) || 80;
  const outlets = rating <= 3.5 ? 1 : 2;
  const px = outerHW + 0.16, pz = -0.02;
  const pump = buildPump(M, rating, outlets);
  pump.group.position.set(px, 0, pz);
  pump.group.rotation.y = 0.04;
  pump.group.updateMatrixWorld(true);
  pump.group.traverse((o) => { if (o.isMesh) { o.userData.component = { type: 'pump' }; pick.push(o); } });
  group.add(pump.group);
  const toLocal = (v) => v.clone().applyMatrix4(pump.group.matrix);

  /* --- airline tubing --- */
  const tubeGeos = [];
  const tubeR = 0.003;
  const zInW = (y) => -(hdB + oIn(y)) + 0.0048;
  const addTube = (pts, segs = 140, rad = tubeR, tension = 0.4) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', tension);
    tubeGeos.push(new THREE.TubeGeometry(curve, segs, rad, 8, false));
    return curve;
  };
  const tubeMeta = [];
  stones.forEach((st, i) => {
    const hx = st.hx, sx = st.x;
    const pts = [
      st.valveTip.clone().setY(st.valveTip.y - 0.004),
      V(hx, ym + 0.06, zm),
      V(hx + 0.004, H * 0.55, zm + 0.003),
      V(hx, H + 0.035, zm + 0.016),
      V(hx, lidTop + 0.05, (zm + zHole) / 2 + 0.012),
      V(hx, lidTop + 0.018, zHole),
      V(hx, lidTop - 0.012, zHole),
      V(hx, H - 0.06, zInW(H - 0.06)),
      V(lerp(hx, sx, 0.3), tb + 0.07, zInW(tb + 0.07)),
      V(lerp(hx, sx, 0.75), tb + 0.0035, zInW(tb) + 0.03),
    ];
    if (st.barbTip.z - (zInW(tb) + 0.03) > 0.1) pts.push(V(sx, tb + 0.0035, (zInW(tb) + st.barbTip.z) / 2));
    pts.push(V(sx, stoneY, st.barbTip.z - 0.016), st.barbTip.clone().setZ(st.barbTip.z + 0.004));
    addTube(pts);
    tubeMeta.push(i);
  });
  // pump -> manifold
  const t1 = toLocal(pump.tips[0]);
  const c1 = addTube([
    t1.clone().setZ(t1.z + 0.004), V(t1.x, t1.y - 0.01, t1.z - 0.03), V(lerp(t1.x, inletEnd.x, 0.45), tubeR, lerp(t1.z, zm, 0.55)),
    V(inletEnd.x + 0.06, tubeR + 0.004, zm + 0.015), V(inletEnd.x + 0.012, ym, zm), inletEnd.clone().setX(inletEnd.x - 0.004),
  ], 90);
  if (outlets === 2) {
    const t2 = toLocal(pump.tips[1]);
    addTube([
      t2.clone().setZ(t2.z + 0.004), V(t2.x, t2.y - 0.008, t2.z - 0.035), V(lerp(t2.x, inletTop.x, 0.5), tubeR, lerp(t2.z, zm, 0.6) + 0.03),
      V(inletTop.x + 0.02, ym + 0.07, zm + 0.03), V(inletTop.x, inletTop.y + 0.02, zm), inletTop.clone().setY(inletTop.y - 0.004),
    ], 90);
  }
  const airline = new THREE.Mesh(mergeGeometries(tubeGeos), M.tube);
  airline.castShadow = true; airline.receiveShadow = true;
  airline.userData.component = { type: 'airline' };
  group.add(airline); pick.push(airline);

  // check valve inline on the main pump line
  {
    const p = c1.getPointAt(0.42), tg = c1.getTangentAt(0.42);
    const cv = new THREE.Group();
    const bodyM = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0058, 0.026, 20), M.cvBody);
    const capA = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 20), M.cvCap); capA.position.y = 0.012;
    const n1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0032, 0.01, 12), M.cvBody); n1.position.y = 0.018;
    const n2 = n1.clone(); n2.position.y = -0.018; n2.rotation.z = Math.PI;
    cv.add(bodyM, capA, n1, n2);
    cv.position.copy(p);
    cv.quaternion.setFromUnitVectors(V(0, 1, 0), tg.clone().negate());
    cv.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.component = { type: 'checkvalve' }; pick.push(o); } });
    group.add(cv);
  }

  /* --- power cord --- */
  const benchX0 = -outerHW - 0.1, benchX1 = px + 0.17;
  {
    const cs = toLocal(pump.cordStart);
    const curve = new THREE.CatmullRomCurve3([
      cs, V(cs.x + 0.03, 0.006, cs.z + 0.02), V(benchX1 - 0.06, 0.0028, cs.z + 0.08), V(benchX1 + 0.012, -0.008, cs.z + 0.1),
      V(benchX1 + 0.04, -0.3, cs.z + 0.13), V(benchX1 + 0.08, -BENCH_HEIGHT + 0.03, cs.z + 0.2), V(benchX1 + 0.18, -BENCH_HEIGHT + 0.003, cs.z + 0.32),
      V(benchX1 + 0.6, -BENCH_HEIGHT + 0.003, cs.z + 0.55),
    ], false, 'catmullrom', 0.5);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.0028, 8), M.cord);
    cord.castShadow = true; cord.receiveShadow = true;
    cord.userData.component = { type: 'pump' };
    group.add(cord);
  }

  /* --- bench --- */
  const bench = buildBench(M, benchX0, benchX1, zm - 0.06, outerHD + 0.1, BENCH_HEIGHT, rng);
  group.add(bench.group); pick.push(...bench.pick);

  /* --- bubbles (cutaway only) --- */
  const perStone = Math.min(70, Math.floor(720 / stones.length));
  const nb = perStone * stones.length;
  const bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), M.bubble, nb);
  bubbleMesh.frustumCulled = false;
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const bubbles = [];
  const brng = new RNG(hashSeed(seed, 5));
  const y0b = stoneY + 0.01;
  const spawn = (bb, initial) => {
    bb.st = stones[bb.si];
    bb.ox = brng.range(-0.009, 0.009); bb.oz = brng.range(-0.022, 0.022);
    bb.r = brng.range(0.0007, 0.0024);
    bb.v = brng.range(0.16, 0.3) * (0.6 + bb.r / 0.0024 * 0.5);
    bb.ph = brng.range(0, 6.28); bb.f = brng.range(8, 16);
    bb.y = initial ? brng.range(y0b, yw) : y0b;
  };
  for (let i = 0; i < nb; i++) { const bb = { si: i % stones.length }; spawn(bb, true); bubbles.push(bb); }
  group.add(bubbleMesh); cutOnly.push(bubbleMesh);
  const updateBubbles = (dt) => {
    for (let i = 0; i < nb; i++) {
      const bb = bubbles[i];
      bb.y += bb.v * dt; bb.ph += bb.f * dt;
      if (bb.y > yw - bb.r * 0.5) spawn(bb, false);
      const rise = (bb.y - y0b) / (yw - y0b);
      const spread = 1 + rise * 2.2;
      dummy.position.set(bb.st.x + bb.ox * spread + Math.sin(bb.ph) * 0.0018 * rise, bb.y, bb.st.z + bb.oz * (1 + rise * 0.6) + Math.cos(bb.ph * 0.8) * 0.0015 * rise);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bb.r * 1.08, bb.r * 0.82, bb.r * 1.08);
      dummy.updateMatrix();
      bubbleMesh.setMatrixAt(i, dummy.matrix);
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;
  };
  updateBubbles(0);

  /* --- roots (generated lazily the first time the cutaway is opened) --- */
  const rootsGroup = new THREE.Group();
  group.add(rootsGroup); cutOnly.push(rootsGroup);
  let rootsBuilt = false;
  const ensureRoots = () => {
    if (rootsBuilt) return;
    rootsBuilt = true;
    plantPos.forEach((p, i) => {
      const env = {
        cx: p.x, cz: p.z, yPotBot, potRBot: POT.botR, potRMid: 0.0316, yPotMid: yRim - 0.037,
        yFloor: tb + 0.0015, yWater: yw,
        wallX: (y) => hwB + oIn(y) - 0.004, wallZ: (y) => hdB + oIn(y) - 0.004,
      };
      const res = buildRoots(hashSeed(seed, i, 23), env, maturity, rootLod);
      const rm = new THREE.Mesh(res.geometry, M.root);
      rm.userData.component = { type: 'roots', index: i };
      rm.receiveShadow = true;
      rootsGroup.add(rm); pick.push(rm);
      if (res.hairs) rootsGroup.add(new THREE.LineSegments(res.hairs, M.rootHair));
      plantMeta[i].rootLen = res.maxLen;
    });
  };

  /* --- technical overlay: level gauge + callouts (cutaway only) --- */
  const overlay = new THREE.Group();
  group.add(overlay); cutOnly.push(overlay);
  {
    const xg = -(hwB + oIn(tb)) + 0.006;
    const ticks = [];
    for (let cm = 0; cm * 0.01 <= H - tb + 1e-6; cm++) {
      const major = cm % 5 === 0;
      const w = major ? 0.016 : 0.007;
      const bx = new THREE.BoxGeometry(w, major ? 0.0011 : 0.0007, 0.0006);
      bx.translate(xg + w / 2, tb + cm * 0.01, zc + 0.0012);
      ticks.push(bx);
      if (major && cm > 0) {
        const lo = makeLabel('tick-label', `${cm}`, 1);
        lo.position.set(xg, tb + cm * 0.01, zc + 0.002);
        overlay.add(lo); labels.push(lo);
      }
    }
    const vbar = new THREE.BoxGeometry(0.0009, H - tb, 0.0006); vbar.translate(xg, tb + (H - tb) / 2, zc + 0.0012); ticks.push(vbar);
    overlay.add(new THREE.Mesh(mergeGeometries(ticks), M.gauge));
    const lw = 2 * (hwB + oIn(yw)) - 0.012;
    const lvl = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.0013, 0.0006), M.level);
    lvl.position.set(0, yw, zc + 0.0013);
    overlay.add(lvl);

    const callout = (text, pos) => {
      const o = makeLabel('callout', text, 0);
      o.position.copy(pos); overlay.add(o); labels.push(o);
    };
    const front = plantPos.filter((p) => Math.abs(p.z - frontRowZ) < 1e-6);
    const fA = front[0], fB = front[front.length - 1];
    const level = (yw - tb) * 100;
    callout(`Nutrient solution · ${solutionL.toFixed(1)} L · level ${level.toFixed(1)} cm`, V(hwB * 0.35, yw + 0.004, zc));
    const gap = (yPotBot - yw) * 100;
    callout(gap > 0.4 ? `Air gap ${gap.toFixed(1)} cm · aerial roots` : `Pot base submerged ${(-gap).toFixed(1)} cm`, V(fB.x + 0.045, (yPotBot + yw) / 2, zc));
    callout('Submerged root mass', V(fA.x + 0.02, lerp(tb, yw, 0.55), zc));
    const fs = stones.reduce((a, b) => (b.z > a.z ? b : a), stones[0]);
    callout('Air stone Ø25 × 50 mm', V(fs.x + 0.014, stoneY, Math.min(fs.z + 0.02, zc)));
    callout('O₂ bubble plume', V(fs.x + 0.012, lerp(stoneY, yw, 0.72), Math.min(fs.z, zc)));
    callout('Ø6/4 mm airline', V(stones[0].hx + 0.005, H - 0.09, zInW(H - 0.09)));
    callout('3" net pot · LECA 8–16 mm', V(fA.x + 0.035, yRim - 0.045, frontRowZ));
  }

  /* --- visibility for the cutaway toggle --- */
  const setCutaway = (on) => {
    if (on) ensureRoots();
    for (const o of fullOnly) o.visible = !on;
    for (const o of cutOnly) o.visible = on;
    for (const l of labels) l.visible = on;
  };
  setCutaway(false);

  const meta = {
    crop: crop.name, cropKey, rows, cols, spacing: s, count,
    outer: { L: 2 * outerHW, W: 2 * outerHD, H: lidTop },
    capacityL, solutionL, level: yw - tb, airGap: yPotBot - yw,
    stones: stones.length, rating, outlets, plants: plantMeta,
    reservoirName: RESERVOIR_STYLES[style].name, potColor,
    lidHoles: count, ec: crop.ec, ph: crop.ph, days: crop.days, maturity,
  };

  const center = V(0, BENCH_HEIGHT + H * 0.75, 0);
  const radius = Math.max(outerHW + 0.1, outerHD) * 1.05 + 0.2;

  return {
    group, pick, meta, plantMeshes, pots, center, radius,
    bounds: { hw: benchX1 - benchX0, hd: outerHD - zm + 0.2 },
    setCutaway,
    animate(dt) { updateBubbles(dt); M.water.normalMap.offset.x += dt * 0.012; M.water.normalMap.offset.y += dt * 0.007; },
    dispose() {
      group.traverse((o) => {
        if (o.geometry && o.geometry !== NET_POT_GEO && !PEBBLE_GEOS?.includes(o.geometry)) o.geometry.dispose();
      });
    },
  };
}
