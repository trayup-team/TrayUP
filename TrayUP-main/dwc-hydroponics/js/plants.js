// Procedural crop generator: every plant gets its own leaves (shape, size, angle, ruffle, colour).
import * as THREE from 'three';
import { GeoBuilder, addTaperedTube } from './geometry.js';
import { RNG } from './rng.js';
import { vnoise3 } from './noise.js';

const D2R = Math.PI / 180;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export const CROPS = {
  butterhead: {
    name: 'Butterhead lettuce', type: 'rosette', ec: '0.8 – 1.2 mS/cm', ph: '5.8 – 6.2', days: '45 – 55 days',
    leaves: [9, 20], L: 0.125, width: 0.5, p: 0.62, q: 0.34, petiole: 0,
    thetaOut: 18, thetaIn: 84, bendOut: 0.85, bendIn: -1.2, cupOut: 0.18, cupIn: 0.62,
    ruffle: 0.022, rf: [2.5, 4], blister: 0.0012, crease: 0.0016, ribW: 0.004, lobe: 0.03, tipCurl: 0.1,
    rough: 0.48, clearcoat: 0.15, normalScale: 0.55, sheen: 0xcfe8a0,
    tex: { base: 0xd6e8a3, blade: 0x86b84e, tip: 0x6fa23e, vein: 0xeaf3c8, ribW: 0.03, veins: 8, veinRise: 0.9, veinW: 4.5, veinContrast: 0.55, veinDepth: 0.45, blister: 0.12, mottle: 0.12 },
  },
  greenleaf: {
    name: 'Green leaf lettuce', type: 'rosette', ec: '0.8 – 1.2 mS/cm', ph: '5.8 – 6.2', days: '40 – 50 days',
    leaves: [10, 22], L: 0.15, width: 0.42, p: 0.55, q: 0.42, petiole: 0,
    thetaOut: 28, thetaIn: 76, bendOut: 1.0, bendIn: 0.1, cupOut: 0.12, cupIn: 0.32,
    ruffle: 0.07, rf: [6, 9], blister: 0.0035, crease: 0.002, ribW: 0.004, lobe: 0.06, tipCurl: 0.15,
    rough: 0.5, clearcoat: 0.12, normalScale: 0.8, sheen: 0xd2ec9a,
    tex: { base: 0xcfe59a, blade: 0x7cb544, tip: 0x6aa83a, vein: 0xe6f1c0, ribW: 0.028, veins: 9, veinRise: 1.0, veinW: 4, veinContrast: 0.5, veinDepth: 0.55, blister: 0.3, mottle: 0.14 },
  },
  redleaf: {
    name: 'Red leaf lettuce', type: 'rosette', ec: '0.8 – 1.2 mS/cm', ph: '5.8 – 6.2', days: '45 – 55 days',
    leaves: [10, 22], L: 0.145, width: 0.42, p: 0.55, q: 0.42, petiole: 0,
    thetaOut: 30, thetaIn: 78, bendOut: 0.95, bendIn: 0.1, cupOut: 0.14, cupIn: 0.34,
    ruffle: 0.075, rf: [6, 10], blister: 0.0035, crease: 0.002, ribW: 0.004, lobe: 0.06, tipCurl: 0.15,
    rough: 0.46, clearcoat: 0.18, normalScale: 0.8, sheen: 0xc9a08a,
    tex: { base: 0xc9df95, blade: 0x6f9a3c, tip: 0x5b7f32, vein: 0xdde6b4, red: 0x6a1f2c, redStart: 0.32, ribW: 0.028, veins: 9, veinRise: 1.0, veinW: 4, veinContrast: 0.45, veinDepth: 0.55, blister: 0.3, mottle: 0.16 },
  },
  romaine: {
    name: 'Romaine lettuce', type: 'rosette', ec: '0.8 – 1.2 mS/cm', ph: '5.8 – 6.2', days: '55 – 70 days',
    leaves: [9, 18], L: 0.2, width: 0.3, p: 0.75, q: 0.38, petiole: 0,
    thetaOut: 48, thetaIn: 86, bendOut: 0.55, bendIn: -0.15, cupOut: 0.4, cupIn: 0.75,
    ruffle: 0.018, rf: [4, 6], blister: 0.0025, crease: 0.004, ribW: 0.006, lobe: 0.03, tipCurl: 0.12,
    rough: 0.42, clearcoat: 0.2, normalScale: 0.7, sheen: 0xd8ecb0,
    tex: { base: 0xe2efbf, blade: 0x69a23a, tip: 0x4f8a2c, vein: 0xf2f6dc, ribW: 0.055, veins: 11, veinRise: 1.25, veinW: 4, veinContrast: 0.6, veinDepth: 0.5, blister: 0.22, mottle: 0.12 },
  },
  spinach: {
    name: 'Spinach', type: 'rosette', ec: '1.8 – 2.3 mS/cm', ph: '6.0 – 7.0', days: '35 – 45 days',
    leaves: [8, 16], L: 0.15, width: 0.33, p: 0.42, q: 0.55, petiole: 0.36,
    thetaOut: 38, thetaIn: 75, bendOut: 1.0, bendIn: 0.3, cupOut: 0.08, cupIn: 0.25,
    ruffle: 0.012, rf: [2, 3], blister: 0.0025, crease: 0.0016, ribW: 0.003, lobe: 0.02, tipCurl: 0.05,
    rough: 0.36, clearcoat: 0.35, normalScale: 0.75, sheen: 0x9ec27c,
    tex: { base: 0x6e9c45, blade: 0x2f6a24, tip: 0x285e20, vein: 0x79a755, ribW: 0.024, veins: 6, veinRise: 1.1, veinW: 4, veinContrast: 0.4, veinDepth: 0.7, blister: 0.35, mottle: 0.1 },
  },
  basil: {
    name: 'Genovese basil', type: 'basil', ec: '1.0 – 1.6 mS/cm', ph: '5.5 – 6.5', days: '28 – 40 days (first cut)',
    L: 0.06, width: 0.33, p: 0.42, q: 0.5, petiole: 0.18,
    ruffle: 0.01, rf: [2, 3], blister: 0.0012, crease: 0.0012, ribW: 0.0018, lobe: 0.015, tipCurl: 0.05,
    rough: 0.34, clearcoat: 0.4, normalScale: 0.6, sheen: 0x9fd07a,
    tex: { base: 0x6ea84a, blade: 0x3d8a2c, tip: 0x347c26, vein: 0x82bb5e, ribW: 0.022, veins: 7, veinRise: 1.0, veinW: 3.5, veinContrast: 0.4, veinDepth: 0.6, blister: 0.18, mottle: 0.1 },
  },
};

/* One leaf as a deformed parametric surface in plant-local space. */
function addLeaf(b, P, xf) {
  const { nu, nv } = P;
  const angs = new Array(nu + 1), mid = new Array(nu + 1);
  let x = 0, y = 0;
  const ds = P.L / nu;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    angs[i] = P.theta0 - P.bend * Math.pow(u, 1.45) - P.tipCurl * smooth(0.65, 1, u);
    if (i > 0) { const am = (angs[i] + angs[i - 1]) / 2; x += Math.cos(am) * ds; y += Math.sin(am) * ds; }
    mid[i] = [x, y, P.sideBend * u * u * P.L];
  }
  const cA = Math.cos(xf.az), sA = Math.sin(xf.az);
  const base = b.count;
  const pet = P.petiole;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, a = angs[i];
    const Nx = -Math.sin(a), Ny = Math.cos(a);
    const tw = P.twist * u, ct = Math.cos(tw), st = Math.sin(tw);
    // width direction B' and surface normal N' after twist about the tangent
    const Bx = Nx * st, By = Ny * st, Bz = ct;
    const Mx = Nx * ct, My = Ny * ct, Mz = -st;
    let hw;
    if (pet > 0 && u < pet) hw = P.L * 0.012 * (1 - u / pet * 0.3);
    else {
      const ub = pet > 0 ? (u - pet) / (1 - pet) : u;
      const sh = Math.pow(ub, P.p) * Math.pow(Math.max(1 - ub, 0), P.q) / P.norm;
      hw = P.L * P.width * Math.max(sh, pet > 0 ? 0.03 : 0.04);
    }
    const ub2 = pet > 0 ? clamp01((u - pet) / (1 - pet)) : u;
    for (let j = 0; j <= nv; j++) {
      const v = -1 + (2 * j) / nv, av = Math.abs(v), side = v < 0 ? 0 : 1;
      const lobe = 1 + P.lobe * Math.sin(ub2 * P.lobeF * Math.PI * 2 + P.ph[side]) * smooth(0.15, 0.5, ub2);
      const hws = hw * lobe * (side ? 1 + P.asym : 1 - P.asym);
      const s = v * hws;
      const edge = Math.pow(smooth(0.42, 1, av), 1.6) * Math.pow(ub2, 0.7);
      const ruf = P.ruffle * P.L * edge * (Math.sin(Math.PI * 2 * P.rf * ub2 + P.ph[side + 2]) + 0.45 * Math.sin(Math.PI * 2 * P.rf * 2.3 * ub2 + P.ph[side + 4]));
      const bl = P.blister * (vnoise3(u * 9 + P.nOff, v * 4, P.nOff, 3) - 0.5) * (1 - av * 0.4) * ub2;
      let h = P.cup * hws * v * v + ruf + bl - P.crease * Math.exp(-(s * s) / (P.ribW * P.ribW));
      // in-plane frill: the margin also waves slightly along the blade
      const sx = s * (1 + edge * 0.08 * Math.sin(Math.PI * 2 * P.rf * ub2 + P.ph[side + 2] + 1.3));
      let lx = mid[i][0] + Bx * sx + Mx * h;
      let ly = mid[i][1] + By * sx + My * h;
      let lz = mid[i][2] + Bz * sx + Mz * h;
      // rotate about Y to the leaf azimuth and translate to its origin on the crown
      let wx = xf.ox + lx * cA + lz * sA;
      let wy = xf.oy + ly;
      let wz = xf.oz - lx * sA + lz * cA;
      if (wy < xf.floorY) wy = xf.floorY + 0.003 * Math.exp((wy - xf.floorY) / 0.003);
      // vertex shading: older leaves darker, slight variation along the blade
      const sh = xf.shade * (0.93 + 0.07 * smooth(0, 0.25, u)) * (1 - 0.05 * edge);
      b.v(wx, wy, wz, 0, 1, 0, 0.5 + 0.5 * v, u, sh * xf.tint[0], sh * xf.tint[1], sh * xf.tint[2]);
    }
  }
  const row = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = base + i * row + j;
    b.quad(a, a + 1, a + row + 1, a + row);
  }
}

function leafParams(crop, rng, L, extra, lod) {
  const p = crop.p, q = crop.q;
  const um = p / (p + q);
  const P = {
    L, width: crop.width * rng.range(0.9, 1.1), p, q, norm: Math.pow(um, p) * Math.pow(1 - um, q),
    petiole: crop.petiole, ruffle: crop.ruffle * rng.range(0.75, 1.3), rf: rng.range(crop.rf[0], crop.rf[1]),
    blister: crop.blister, crease: crop.crease, ribW: crop.ribW, lobe: crop.lobe * rng.range(0.5, 1.4),
    lobeF: rng.range(2, 4), tipCurl: crop.tipCurl * rng.range(0.5, 1.5), asym: rng.range(-0.06, 0.06),
    twist: rng.gauss() * 0.15, sideBend: rng.gauss() * 0.06, nOff: rng.range(0, 100),
    ph: Array.from({ length: 6 }, () => rng.range(0, Math.PI * 2)),
    nu: Math.max(10, Math.round(28 * lod)), nv: Math.max(6, Math.round(14 * lod)),
  };
  return Object.assign(P, extra);
}

function buildRosette(b, crop, rng, maturity, lod, floorY) {
  const n = Math.max(5, Math.round(mix(crop.leaves[0], crop.leaves[1], maturity) + rng.range(-1.5, 1.5)));
  const scale = mix(0.42, 1, maturity) * rng.range(0.86, 1.14);
  const a0 = rng.range(0, Math.PI * 2);
  const tint = [rng.range(0.94, 1.04), 1, rng.range(0.9, 1.05)];
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0; // 0 = outer/oldest, 1 = heart
    const az = a0 + i * 2.39996 + rng.gauss() * 0.12;
    let size = mix(1.0, 0.32, Math.pow(k, 1.25));
    if (i < 2) size *= rng.range(0.78, 0.92); // oldest leaves slightly smaller
    const L = crop.L * scale * size * rng.range(0.88, 1.12);
    const theta0 = (mix(crop.thetaOut, crop.thetaIn, Math.pow(k, 0.9)) + rng.gauss() * 6) * D2R;
    const bend = mix(crop.bendOut, crop.bendIn, k) * rng.range(0.8, 1.2);
    const cup = mix(crop.cupOut, crop.cupIn, k) * rng.range(0.8, 1.2);
    const P = leafParams(crop, rng, L, { theta0, bend, cup }, lod);
    const r0 = 0.003 + 0.007 * (1 - k);
    addLeaf(b, P, {
      ox: Math.cos(az) * r0, oy: 0.003 + 0.012 * k * scale, oz: -Math.sin(az) * r0, az,
      shade: mix(0.7, 1.0, Math.pow(k, 0.7)) * rng.range(0.95, 1.03), tint, floorY,
    });
  }
  return n;
}

function buildBasil(b, sb, crop, rng, maturity, lod, floorY) {
  const scale = mix(0.5, 1, maturity) * rng.range(0.88, 1.12);
  const nodes = Math.max(3, Math.round(mix(3, 7, maturity) + rng.range(-0.6, 0.6)));
  const height = mix(0.07, 0.24, maturity) * rng.range(0.88, 1.12);
  const lean = new THREE.Vector3(rng.gauss() * 0.06, 1, rng.gauss() * 0.06).normalize();
  const tint = [rng.range(0.95, 1.04), 1, rng.range(0.92, 1.04)];
  let count = 0;
  const stemColBase = [0.22, 0.3, 0.1], stemColTop = [0.2, 0.42, 0.1];

  const makeStem = (origin, dir, len, r0, r1, segs = 8) => {
    const pts = [], radii = [], cols = [];
    const bendDir = new THREE.Vector3(rng.gauss(), 0, rng.gauss()).normalize().multiplyScalar(0.12);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const d = dir.clone().addScaledVector(bendDir, t * t).normalize();
      pts.push(origin.clone().addScaledVector(d, len * t));
      radii.push(mix(r0, r1, t));
      cols.push([mix(stemColBase[0], stemColTop[0], t), mix(stemColBase[1], stemColTop[1], t), mix(stemColBase[2], stemColTop[2], t)]);
    }
    addTaperedTube(sb, pts, radii, 6, cols);
    return pts;
  };
  const leafPair = (at, az, L, theta, shade) => {
    for (const s of [0, Math.PI]) {
      const P = leafParams(crop, rng, L * rng.range(0.9, 1.1), {
        theta0: (theta + rng.gauss() * 6) * D2R, bend: rng.range(0.5, 0.9), cup: -rng.range(0.2, 0.38),
      }, lod * 0.75);
      addLeaf(b, P, { ox: at.x, oy: at.y, oz: at.z, az: az + s + rng.gauss() * 0.15, shade, tint, floorY });
      count++;
    }
  };
  const main = makeStem(new THREE.Vector3(0, 0, 0), lean, height, 0.0042 * scale, 0.0016, 10);
  let az = rng.range(0, Math.PI);
  for (let k = 0; k < nodes; k++) {
    const t = Math.pow((k + 1) / (nodes + 0.4), 0.85);
    const at = main[Math.min(main.length - 1, Math.round(t * (main.length - 1)))];
    const rel = k / (nodes - 1 || 1);
    leafPair(at, az, crop.L * scale * mix(1.05, 0.55, rel), mix(18, 52, rel), mix(0.78, 1, rel));
    if (k > 0 && k < nodes - 1 && rng.chance(0.75 * maturity)) {
      const bdir = new THREE.Vector3(Math.cos(az + Math.PI / 2), 1.15, -Math.sin(az + Math.PI / 2)).normalize();
      const bl = height * mix(0.35, 0.18, rel);
      const bp = makeStem(at, bdir, bl, 0.0018, 0.0009, 5);
      leafPair(bp[bp.length - 1], az + Math.PI / 2, crop.L * scale * 0.5, 45, 0.95);
      const bp2 = makeStem(at, bdir.clone().multiplyScalar(-1).setY(bdir.y), bl, 0.0018, 0.0009, 5);
      leafPair(bp2[bp2.length - 1], az - Math.PI / 2, crop.L * scale * 0.48, 45, 0.95);
    }
    az += Math.PI / 2;
  }
  leafPair(main[main.length - 1], az, crop.L * scale * 0.32, 68, 1);
  return count;
}

export function buildPlant(cropKey, seed, maturity, lod, floorY) {
  const crop = CROPS[cropKey];
  const rng = new RNG(seed);
  const b = new GeoBuilder({ colors: true });
  let stems = null, leafCount;
  if (crop.type === 'basil') {
    const sb = new GeoBuilder({ colors: true });
    leafCount = buildBasil(b, sb, crop, rng, maturity, lod, floorY);
    stems = sb.build(false);
  } else {
    leafCount = buildRosette(b, crop, rng, maturity, lod, floorY);
  }
  const leaves = b.build(true);
  const bb = leaves.boundingBox;
  return {
    leaves, stems, leafCount,
    canopy: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z),
    height: bb.max.y,
    variant: rng.int(0, 1),
  };
}
