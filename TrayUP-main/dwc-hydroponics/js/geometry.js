import * as THREE from 'three';

// Lightweight indexed geometry builder (optionally with vertex colours).
export class GeoBuilder {
  constructor({ colors = false } = {}) {
    this.p = []; this.n = []; this.uv = []; this.c = colors ? [] : null; this.i = []; this.count = 0;
  }
  v(x, y, z, nx = 0, ny = 1, nz = 0, u = 0, w = 0, r = 1, g = 1, b = 1) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w);
    if (this.c) this.c.push(r, g, b);
    return this.count++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build(computeNormals = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    if (computeNormals) g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const _T = new THREE.Vector3(), _N = new THREE.Vector3(), _B = new THREE.Vector3(), _A = new THREE.Vector3(), _D = new THREE.Vector3();

// Tube with per-point radius & colour, parallel-transport frames (no twisting).
export function addTaperedTube(b, pts, radii, seg, colors = null) {
  const n = pts.length;
  if (n < 2) return;
  const tangents = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(i - 1, 0)], c = pts[Math.min(i + 1, n - 1)];
    tangents.push(new THREE.Vector3().subVectors(c, a).normalize());
  }
  const t0 = tangents[0];
  const ax = Math.abs(t0.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  _N.crossVectors(t0, ax).normalize();
  const base = b.count;
  for (let i = 0; i < n; i++) {
    _T.copy(tangents[i]);
    if (i > 0) {
      _A.crossVectors(tangents[i - 1], _T);
      const l = _A.length();
      if (l > 1e-6) {
        const ang = Math.acos(Math.min(1, Math.max(-1, tangents[i - 1].dot(_T))));
        _N.applyAxisAngle(_A.multiplyScalar(1 / l), ang);
      }
    }
    _B.crossVectors(_T, _N).normalize();
    const p = pts[i], r = radii[i];
    const col = colors ? colors[i] : null;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const cs = Math.cos(a), sn = Math.sin(a);
      _D.set(_N.x * cs + _B.x * sn, _N.y * cs + _B.y * sn, _N.z * cs + _B.z * sn);
      if (col) b.v(p.x + _D.x * r, p.y + _D.y * r, p.z + _D.z * r, _D.x, _D.y, _D.z, j / seg, i / (n - 1), col[0], col[1], col[2]);
      else b.v(p.x + _D.x * r, p.y + _D.y * r, p.z + _D.z * r, _D.x, _D.y, _D.z, j / seg, i / (n - 1));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = base + i * row + j;
      b.quad(a, a + row, a + row + 1, a + 1);
    }
  }
}

// Ordered points around a rounded rectangle in the XZ plane, optionally cut at z = zCut
// (keeps the z <= zCut part, used for the engineering cutaway).
export function roundedRectPath(hw, hd, r, cs = 8, zCut = null) {
  const pts = [];
  const arc = (cx, cz, a0, a1) => {
    for (let k = 0; k <= cs; k++) {
      const a = a0 + (a1 - a0) * (k / cs);
      pts.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) });
    }
  };
  const zs = zCut !== null ? zCut : 0;
  pts.push({ x: hw, z: zs, nx: 1, nz: 0 });
  arc(hw - r, -(hd - r), 0, -Math.PI / 2);
  arc(-(hw - r), -(hd - r), -Math.PI / 2, -Math.PI);
  if (zCut !== null) {
    pts.push({ x: -hw, z: zCut, nx: -1, nz: 0 });
    return { pts, closed: false };
  }
  arc(-(hw - r), hd - r, -Math.PI, -1.5 * Math.PI);
  arc(hw - r, hd - r, -1.5 * Math.PI, -2 * Math.PI);
  return { pts, closed: true };
}

// Sweeps an open 2D profile [(offset, y), ...] along a path. Each profile segment gets
// its own vertices (crisp edges between faces, smooth along the path). UVs are in metres.
export function sweepProfile(b, path, profile) {
  const { pts, closed } = path;
  const dist = [0];
  for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  let pv = 0;
  for (let k = 0; k < profile.length - 1; k++) {
    const [o0, y0] = profile[k], [o1, y1] = profile[k + 1];
    const segLen = Math.hypot(o1 - o0, y1 - y0);
    const base = b.count;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      b.v(p.x + p.nx * o0, y0, p.z + p.nz * o0, 0, 0, 0, dist[i], pv);
      b.v(p.x + p.nx * o1, y1, p.z + p.nz * o1, 0, 0, 0, dist[i], pv + segLen);
    }
    const m = pts.length;
    const last = closed ? m : m - 1;
    for (let i = 0; i < last; i++) {
      const i2 = (i + 1) % m;
      const a = base + i * 2, c = base + i2 * 2;
      b.quad(a, c, c + 1, a + 1);
    }
    pv += segLen;
  }
}

// Flat cap shape (XZ plane) from a path, offset outwards by `o`.
export function shapeGeometryFromPath(path, o, y, holes = []) {
  const shape = new THREE.Shape();
  path.pts.forEach((p, i) => {
    const x = p.x + p.nx * o, z = p.z + p.nz * o;
    if (i === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z);
  });
  shape.closePath();
  for (const h of holes) shape.holes.push(h);
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

export function shapeFromPath(path, o) {
  const shape = new THREE.Shape();
  path.pts.forEach((p, i) => {
    const x = p.x + p.nx * o, z = p.z + p.nz * o;
    if (i === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z);
  });
  shape.closePath();
  return shape;
}

// Hexahedron from 8 corners: bottom face (0-3) and top face (4-7), same winding.
export function addHexa(b, c) {
  const faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  for (const f of faces) {
    const [a, bb, cc, d] = f.map((k) => c[k]);
    e1.subVectors(cc, a); e2.subVectors(d, bb); nn.crossVectors(e2, e1).normalize();
    const s = b.count;
    for (const [k, p] of [a, bb, cc, d].entries()) b.v(p.x, p.y, p.z, nn.x, nn.y, nn.z, k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
    b.quad(s, s + 1, s + 2, s + 3);
  }
}

// Conical band (with thickness) used for net-pot rings.
export function addRingBand(b, rTop, rBot, yTop, yBot, thick, seg) {
  const prof = [[rBot, yBot], [rTop, yTop], [rTop - thick, yTop], [rBot - thick, yBot], [rBot, yBot]];
  for (let k = 0; k < 4; k++) {
    const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
    const base = b.count;
    const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1;
    const nr = dy / l, ny = -dr / l;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      b.v(cs * r0, y0, sn * r0, cs * nr, ny, sn * nr, i / seg, 0);
      b.v(cs * r1, y1, sn * r1, cs * nr, ny, sn * nr, i / seg, 1);
    }
    for (let i = 0; i < seg; i++) {
      const a = base + i * 2;
      b.quad(a, a + 2, a + 3, a + 1);
    }
  }
}

// Make every triangle face away from `center` (for convex closed volumes like the water body).
export function orientOutward(geo, center) {
  const pos = geo.attributes.position, idx = geo.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(center);
    if (n.dot(m) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  geo.index.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
