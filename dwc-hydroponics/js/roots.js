// Root systems: primary roots exiting the net pot, gravitropic growth, floor spreading,
// lateral branching and fine rootlets. One merged geometry per plant.
import * as THREE from 'three';
import { GeoBuilder, addTaperedTube } from './geometry.js';
import { RNG } from './rng.js';

const mix = (a, b, t) => a + (b - a) * t;
const C_TAN = new THREE.Color('#cdb88f'), C_CREAM = new THREE.Color('#ece6d4'), C_WHITE = new THREE.Color('#f6f4ec');

// env: { cx, cz, yPotBot, potRBot, potRMid, yPotMid, yFloor, yWater, wallX(y), wallZ(y) }
export function buildRoots(seed, env, maturity, lod) {
  const rng = new RNG(seed);
  const b = new GeoBuilder({ colors: true });
  const hair = [], hairCol = [];
  const nPrim = Math.max(10, Math.round((24 + 34 * maturity) * lod));
  const depth = env.yPotBot - env.yFloor;
  const step = 0.0065;
  const tmpCol = new THREE.Color();
  let maxLen = 0;

  const colorAt = (y, t, out) => {
    const air = THREE.MathUtils.smoothstep(y, Math.min(env.yWater, env.yPotBot) - 0.01, env.yPotBot + 0.005);
    out.copy(C_CREAM).lerp(C_TAN, air * 0.55 + (1 - t) * 0.12).lerp(C_WHITE, Math.pow(t, 3) * 0.6);
    return [out.r, out.g, out.b];
  };

  const grow = (start, dir0, length, gStr, wob) => {
    const pts = [start.clone()];
    const dir = dir0.clone();
    const w = new THREE.Vector3();
    const pos = start.clone();
    let len = 0, onFloor = false;
    while (len < length && pts.length < 140) {
      w.set(rng.gauss(), rng.gauss() * 0.5, rng.gauss()).multiplyScalar(wob);
      dir.add(w);
      if (!onFloor) dir.y -= gStr; else dir.y *= 0.2;
      dir.normalize();
      pos.addScaledVector(dir, step);
      if (pos.y < env.yFloor) {
        pos.y = env.yFloor + rng.next() * 0.0015;
        if (!onFloor) {
          onFloor = true;
          const hx = pos.x - env.cx, hz = pos.z - env.cz;
          const l = Math.hypot(hx, hz) || 1;
          dir.set(hx / l + rng.gauss() * 0.4, 0, hz / l + rng.gauss() * 0.4).normalize();
        }
      }
      if (pos.y > env.yPotBot + 0.004) { pos.y = env.yPotBot + 0.004; dir.y = -Math.abs(dir.y) - 0.2; }
      const wx = env.wallX(pos.y), wz = env.wallZ(pos.y);
      if (Math.abs(pos.x) > wx) { pos.x = Math.sign(pos.x) * wx; dir.x *= -0.4; }
      if (Math.abs(pos.z) > wz) { pos.z = Math.sign(pos.z) * wz; dir.z *= -0.4; }
      pts.push(pos.clone());
      len += step;
    }
    return pts;
  };

  for (let r = 0; r < nPrim; r++) {
    const phi = rng.range(0, Math.PI * 2);
    let start, dir;
    if (rng.chance(0.68)) {
      const y = rng.range(env.yPotBot + 0.003, env.yPotMid);
      const rr = mix(env.potRBot, env.potRMid, (y - env.yPotBot) / (env.yPotMid - env.yPotBot)) + 0.001;
      start = new THREE.Vector3(env.cx + Math.cos(phi) * rr, y, env.cz + Math.sin(phi) * rr);
      dir = new THREE.Vector3(Math.cos(phi), -rng.range(0.3, 0.9), Math.sin(phi)).normalize();
    } else {
      const rr = Math.sqrt(rng.next()) * env.potRBot * 0.85;
      start = new THREE.Vector3(env.cx + Math.cos(phi) * rr, env.yPotBot - 0.001, env.cz + Math.sin(phi) * rr);
      dir = new THREE.Vector3(Math.cos(phi) * 0.3, -1, Math.sin(phi) * 0.3).normalize();
    }
    const length = depth * rng.range(0.45, 1.35) * mix(0.35, 1, maturity) + 0.02;
    const pts = grow(start, dir, length, rng.range(0.08, 0.16), 0.16);
    const n = pts.length;
    if (n < 3) continue;
    maxLen = Math.max(maxLen, (n - 1) * step);
    const rb = rng.range(0.0008, 0.00135) * mix(0.7, 1, maturity);
    const radii = [], cols = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      radii.push(Math.max(0.00018, rb * (1 - 0.78 * Math.pow(t, 1.15))));
      cols.push(colorAt(pts[i].y, t, tmpCol));
    }
    addTaperedTube(b, pts, radii, lod > 0.7 ? 5 : 4, cols);

    // Lateral roots
    const nLat = Math.round((n * step) / 0.011 * lod * rng.range(0.7, 1.2));
    for (let k = 0; k < nLat; k++) {
      const t = rng.range(0.08, 0.92);
      const idx = Math.floor(t * (n - 1));
      const p = pts[idx];
      const tan = new THREE.Vector3().subVectors(pts[Math.min(idx + 1, n - 1)], pts[Math.max(idx - 1, 0)]).normalize();
      const side = new THREE.Vector3(rng.gauss(), rng.gauss() * 0.3, rng.gauss()).cross(tan).normalize();
      const ldir = side.multiplyScalar(0.85).addScaledVector(tan, 0.45).normalize();
      const llen = rng.range(0.012, 0.05) * (1 - t * 0.45) * mix(0.5, 1, maturity);
      const lp = [p.clone()];
      const lpos = p.clone(), ld = ldir.clone();
      const segs = Math.max(3, Math.round(llen / 0.005));
      for (let s = 0; s < segs; s++) {
        ld.add(new THREE.Vector3(rng.gauss() * 0.18, -0.07, rng.gauss() * 0.18)).normalize();
        lpos.addScaledVector(ld, llen / segs);
        if (lpos.y < env.yFloor) lpos.y = env.yFloor;
        lp.push(lpos.clone());
      }
      const lr = [], lc = [];
      const r0 = radii[idx] * 0.45;
      for (let s = 0; s < lp.length; s++) {
        const tt = s / (lp.length - 1);
        lr.push(Math.max(0.00012, r0 * (1 - 0.7 * tt)));
        lc.push(colorAt(lp[s].y, 0.4 + tt * 0.6, tmpCol));
      }
      addTaperedTube(b, lp, lr, 3, lc);
      // fine rootlets (root hairs) as short line segments
      if (lod > 0.5) {
        const nh = rng.int(1, 3);
        for (let h = 0; h < nh; h++) {
          const q = lp[rng.int(1, lp.length - 1)];
          const hd = new THREE.Vector3(rng.gauss(), rng.gauss() - 0.4, rng.gauss()).normalize().multiplyScalar(rng.range(0.004, 0.011));
          hair.push(q.x, q.y, q.z, q.x + hd.x, q.y + hd.y, q.z + hd.z);
          const c = colorAt(q.y, 0.8, tmpCol);
          hairCol.push(c[0] * 0.92, c[1] * 0.92, c[2] * 0.92, c[0] * 0.85, c[1] * 0.85, c[2] * 0.85);
        }
      }
    }
  }
  const geometry = b.build(false);
  let hairs = null;
  if (hair.length) {
    hairs = new THREE.BufferGeometry();
    hairs.setAttribute('position', new THREE.Float32BufferAttribute(hair, 3));
    hairs.setAttribute('color', new THREE.Float32BufferAttribute(hairCol, 3));
  }
  return { geometry, hairs, maxLen };
}
