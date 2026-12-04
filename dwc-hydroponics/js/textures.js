// Procedural PBR textures (colour / normal / roughness) generated on canvases at start-up.
import * as THREE from 'three';
import { RNG } from './rng.js';
import { vnoise2, fbm2 } from './noise.js';

export const texSettings = { anisotropy: 8 };
const cache = new Map();
const memo = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function toTex(canvas, { srgb = false, repeat = [1, 1], wrap = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = texSettings.anisotropy;
  t.needsUpdate = true;
  return t;
}

function normalCanvas(h, w, H, strength, wrap = true) {
  const c = mkCanvas(w, H), ctx = c.getContext('2d'), img = ctx.createImageData(w, H), d = img.data;
  for (let y = 0; y < H; y++) {
    const yu = wrap ? (y - 1 + H) % H : Math.max(y - 1, 0), yd = wrap ? (y + 1) % H : Math.min(y + 1, H - 1);
    for (let x = 0; x < w; x++) {
      const xl = wrap ? (x - 1 + w) % w : Math.max(x - 1, 0), xr = wrap ? (x + 1) % w : Math.min(x + 1, w - 1);
      const dx = (h[y * w + xr] - h[y * w + xl]) * 0.5 * strength;
      const dy = (h[yu * w + x] - h[yd * w + x]) * 0.5 * strength;
      let nx = -dx, ny = -dy, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function grayCanvas(vals, w, h) {
  const c = mkCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) { const v = clamp01(vals[i]) * 255; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ------------------------------------------------------------------ Leaves */
// Leaf texture in normalised leaf space: u (x) across the blade, v (y) base -> tip.
export function leafTextures(key, P, variant) {
  return memo(`leaf:${key}:${variant}`, () => {
    const W = 512, H = 1024;
    const rng = new RNG(1000 + variant * 77 + key.length * 13);
    const vc = mkCanvas(W, H), g = vc.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round';
    const mx = W / 2;
    // Midrib (wide at the base, tapering to the tip)
    const rw = P.ribW * W;
    g.beginPath();
    g.moveTo(mx - rw, H);
    g.quadraticCurveTo(mx - rw * 0.45, H * 0.45, mx - 1.2, 0);
    g.lineTo(mx + 1.2, 0);
    g.quadraticCurveTo(mx + rw * 0.45, H * 0.45, mx + rw, H);
    g.closePath(); g.fill();

    const stroke = (pts, w0, w1, alpha = 1) => {
      g.globalAlpha = alpha;
      for (let i = 0; i < pts.length - 1; i++) {
        g.lineWidth = mix(w0, w1, i / (pts.length - 1));
        g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
      }
      g.globalAlpha = 1;
    };
    const quadPts = (x0, y0, cx, cy, x1, y1, n = 14) => {
      const out = [];
      for (let i = 0; i <= n; i++) { const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; out.push([a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1]); }
      return out;
    };
    // Lateral (secondary) veins
    for (const side of [-1, 1]) {
      for (let k = 0; k < P.veins; k++) {
        const t = (k + 0.35 + rng.range(-0.2, 0.2)) / P.veins;
        const y0 = H * (1 - t * 0.97);
        const rise = W * 0.5 * P.veinRise * rng.range(0.75, 1.25);
        const x1 = mx + side * W * rng.range(0.48, 0.56);
        const y1 = y0 - rise;
        const pts = quadPts(mx + side * rw * 0.3 * (1 - t), y0, mx + side * W * 0.16, y0 - rise * 0.15, x1, y1);
        stroke(pts, P.veinW * (1.1 - t * 0.5), 0.8);
        // tertiary branches
        const nb = rng.int(2, 4);
        for (let q = 0; q < nb; q++) {
          const s = rng.range(0.25, 0.85), idx = Math.floor(s * (pts.length - 1));
          const [bx, by] = pts[idx];
          const len = W * rng.range(0.05, 0.12);
          const ang = rng.chance(0.5) ? -0.9 : 0.6;
          const ex = bx + side * Math.cos(ang) * len, ey = by + Math.sin(ang) * len - len * 0.4;
          stroke(quadPts(bx, by, (bx + ex) / 2 + rng.range(-6, 6), (by + ey) / 2 + rng.range(-6, 6), ex, ey, 6), P.veinW * 0.45, 0.5, 0.85);
        }
      }
    }
    // Fine reticulate network
    g.lineWidth = 0.7;
    for (let k = 0; k < 2600; k++) {
      const x = rng.range(0, W), y = rng.range(0, H), a = rng.range(0, Math.PI * 2), l = rng.range(4, 14);
      g.globalAlpha = 0.28;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalAlpha = 1;
    const veinData = g.getImageData(0, 0, W, H).data;

    const out = mkCanvas(W, H), og = out.getContext('2d'), img = og.createImageData(W, H), d = img.data;
    const hgt = new Float32Array(W * H);
    const base = hex(P.base), blade = hex(P.blade), vein = hex(P.vein), red = P.red ? hex(P.red) : null, tip = hex(P.tip || P.blade);
    const seed = 50 + variant * 9;
    for (let y = 0; y < H; y++) {
      const u = 1 - y / H;
      for (let x = 0; x < W; x++) {
        const s = Math.abs(x / W * 2 - 1);
        const i = y * W + x;
        const vn = veinData[i * 4] / 255;
        const n1 = fbm2(x / 90, y / 90, { octaves: 4, seed });
        const n2 = vnoise2(x / 9, y / 9, seed + 3);
        let r, gg, bb;
        const tb = smooth(0.0, 0.38, u + (n1 - 0.5) * 0.15);
        const tt = smooth(0.55, 1.0, u * 0.7 + s * 0.45);
        r = mix(base[0], blade[0], tb); gg = mix(base[1], blade[1], tb); bb = mix(base[2], blade[2], tb);
        r = mix(r, tip[0], tt * 0.6); gg = mix(gg, tip[1], tt * 0.6); bb = mix(bb, tip[2], tt * 0.6);
        if (red) {
          const rf = smooth(P.redStart, P.redStart + 0.45, u * 0.55 + s * 0.55 + (n1 - 0.5) * 0.6) * (1 - vn * 0.75);
          r = mix(r, red[0], rf); gg = mix(gg, red[1], rf); bb = mix(bb, red[2], rf);
        }
        const mott = 1 + (n1 - 0.5) * P.mottle + (n2 - 0.5) * 0.06;
        r *= mott; gg *= mott; bb *= mott;
        const vm = vn * P.veinContrast * (1 - u * 0.35);
        r = mix(r, vein[0], vm); gg = mix(gg, vein[1], vm); bb = mix(bb, vein[2], vm);
        d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = bb; d[i * 4 + 3] = 255;
        // height: sunken veins + savoy blistering between veins
        const bl = 1 - Math.abs(2 * vnoise2(x / 26, y / 26, seed + 7) - 1);
        hgt[i] = -vn * P.veinDepth + bl * P.blister + (n2 - 0.5) * 0.08;
      }
    }
    og.putImageData(img, 0, 0);
    const map = toTex(out, { srgb: true, wrap: false });
    const normalMap = toTex(normalCanvas(hgt, W, H, 6, false), { wrap: false });
    return { map, normalMap };
  });
}

/* ---------------------------------------------------- LECA clay pebbles */
export function pebbleTextures() {
  return memo('pebble', () => {
    const W = 256, H = 256, P = 8;
    const c = mkCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
    const a = hex(0x8e4527), b = hex(0xb8693f), dark = hex(0x4a2416);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const n = fbm2(u * P, v * P, { period: P, octaves: 5, seed: 11 });
      const p = vnoise2(u * 64, v * 64, 21, 64);
      const pore = smooth(0.74, 0.86, p);
      const fine = vnoise2(u * 128, v * 128, 31, 128);
      let r = mix(a[0], b[0], n), g = mix(a[1], b[1], n), bb = mix(a[2], b[2], n);
      r = mix(r, dark[0], pore * 0.8); g = mix(g, dark[1], pore * 0.8); bb = mix(bb, dark[2], pore * 0.8);
      const sp = fine > 0.9 ? 1.18 : 1;
      d[i * 4] = Math.min(255, r * sp); d[i * 4 + 1] = Math.min(255, g * sp); d[i * 4 + 2] = Math.min(255, bb * sp); d[i * 4 + 3] = 255;
      hgt[i] = n * 0.5 - pore * 0.9 + fine * 0.25;
      rough[i] = 0.82 + pore * 0.15;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTex(c, { srgb: true }), normalMap: toTex(normalCanvas(hgt, W, H, 10)), roughnessMap: toTex(grayCanvas(rough, W, H)) };
  });
}

/* ------------------------------------------- HDPE / PP plastic surface */
export function plasticTextures() {
  return memo('plastic', () => {
    const W = 512, H = 512;
    const hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
    const rng = new RNG(5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const peel = fbm2(u * 64, v * 64, { period: 64, octaves: 3, seed: 3 });
      const blot = fbm2(u * 4, v * 4, { period: 4, octaves: 4, seed: 9 });
      hgt[i] = peel * 0.6;
      rough[i] = 0.5 + blot * 0.16 + (peel - 0.5) * 0.06;
    }
    // light scuffs / handling marks
    for (let k = 0; k < 90; k++) {
      let x = rng.range(0, W), y = rng.range(0, H);
      const a = rng.range(-0.4, 0.4) + (rng.chance(0.5) ? 0 : Math.PI / 2), l = rng.range(10, 70);
      for (let s = 0; s < l; s++) {
        const xi = ((Math.floor(x + Math.cos(a) * s) % W) + W) % W, yi = ((Math.floor(y + Math.sin(a) * s) % H) + H) % H;
        rough[yi * W + xi] -= 0.12;
      }
    }
    return { normalMap: toTex(normalCanvas(hgt, W, H, 2.2)), roughnessMap: toTex(grayCanvas(rough, W, H)) };
  });
}

/* ------------------------------------------------------ Concrete floor */
export function concreteTextures() {
  return memo('concrete', () => {
    const W = 1024, H = 1024;
    const c = mkCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const n1 = fbm2(u * 4, v * 4, { period: 4, octaves: 5, seed: 71 });
      const n2 = fbm2(u * 32, v * 32, { period: 32, octaves: 3, seed: 72 });
      const ag = vnoise2(u * 220, v * 220, 73, 220);
      let g = 150 + (n1 - 0.5) * 46 + (n2 - 0.5) * 22;
      if (ag > 0.86) g -= 26; else if (ag < 0.08) g += 14;
      // saw-cut control joint along tile border
      const jx = Math.min(x, W - 1 - x), jy = Math.min(y, H - 1 - y);
      const joint = Math.min(jx, jy) < 2 ? 1 : 0;
      if (joint) g *= 0.45;
      d[i * 4] = g * 0.98; d[i * 4 + 1] = g * 0.97; d[i * 4 + 2] = g * 0.94; d[i * 4 + 3] = 255;
      hgt[i] = n2 * 0.6 + (ag > 0.86 ? -0.3 : 0) - joint * 2;
      rough[i] = 0.78 + (n1 - 0.5) * 0.2 + (ag > 0.86 ? 0.08 : 0);
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTex(c, { srgb: true }), normalMap: toTex(normalCanvas(hgt, W, H, 3)), roughnessMap: toTex(grayCanvas(rough, W, H)) };
  });
}

/* ------------------------------------------------------ Cedar slats */
export function woodTextures() {
  return memo('wood', () => {
    const W = 1024, H = 512;
    const c = mkCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
    const lo = hex(0x8a5a3a), hi = hex(0xc08b62), grey = hex(0x9d958c);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const warp = fbm2(u * 3, v * 6, { period: 3, octaves: 4, seed: 41 }) * 5;
      const ring = 0.5 + 0.5 * Math.sin((v * 46 + warp) * Math.PI);
      const fine = vnoise2(u * 400, v * 40, 42);
      const t = Math.pow(ring, 2.2) * 0.75 + fine * 0.25;
      const weather = fbm2(u * 6, v * 2, { period: 6, octaves: 3, seed: 43 });
      let r = mix(hi[0], lo[0], t), g = mix(hi[1], lo[1], t), b = mix(hi[2], lo[2], t);
      const wf = smooth(0.45, 0.75, weather) * 0.45;
      r = mix(r, grey[0], wf); g = mix(g, grey[1], wf); b = mix(b, grey[2], wf);
      d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
      hgt[i] = -t * 0.5 + fine * 0.2;
      rough[i] = 0.7 + t * 0.15;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTex(c, { srgb: true }), normalMap: toTex(normalCanvas(hgt, W, H, 2.5)), roughnessMap: toTex(grayCanvas(rough, W, H)) };
  });
}

/* ------------------------------------------------- Galvanized steel */
export function galvanizedTextures() {
  return memo('galv', () => {
    const W = 256, H = 256, rng = new RNG(88);
    const cells = Array.from({ length: 46 }, () => ({ x: rng.next(), y: rng.next(), v: rng.range(0.62, 0.92), r: rng.range(0.28, 0.5) }));
    const c = mkCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const rough = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      let best = 9, cell = cells[0];
      for (const p of cells) {
        let dx = Math.abs(u - p.x), dy = Math.abs(v - p.y);
        dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
        const dd = dx * dx + dy * dy;
        if (dd < best) { best = dd; cell = p; }
      }
      const n = fbm2(u * 16, v * 16, { period: 16, octaves: 3, seed: 5 });
      const g = (cell.v + (n - 0.5) * 0.1) * 210;
      d[i * 4] = g; d[i * 4 + 1] = g * 1.01; d[i * 4 + 2] = g * 1.03; d[i * 4 + 3] = 255;
      rough[i] = cell.r + (n - 0.5) * 0.1;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTex(c, { srgb: true }), roughnessMap: toTex(grayCanvas(rough, W, H)) };
  });
}

/* ------------------------------------------------------- Air stone */
export function airstoneTextures() {
  return memo('airstone', () => {
    const W = 256, H = 256;
    const c = mkCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const hgt = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = y * W + x;
      const n = vnoise2(u * 96, v * 96, 61, 96), m = fbm2(u * 8, v * 8, { period: 8, octaves: 4, seed: 62 });
      const pore = smooth(0.7, 0.85, n);
      const g = (0.62 + (m - 0.5) * 0.2 - pore * 0.25) * 255;
      d[i * 4] = g * 0.88; d[i * 4 + 1] = g * 0.93; d[i * 4 + 2] = g; d[i * 4 + 3] = 255;
      hgt[i] = -pore + m * 0.3;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTex(c, { srgb: true }), normalMap: toTex(normalCanvas(hgt, W, H, 6)) };
  });
}

/* --------------------------------------- Section hatch (cutaway caps) */
export function hatchTexture() {
  return memo('hatch', () => {
    const W = 128, c = mkCanvas(W, W), ctx = c.getContext('2d'), img = ctx.createImageData(W, W), d = img.data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, line = ((x + y) % 16) < 2;
      const g = line ? 70 : 205;
      d[i * 4] = g; d[i * 4 + 1] = g; d[i * 4 + 2] = g; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return toTex(c, { srgb: true });
  });
}

/* ------------------------------------------------- Water ripples */
export function waterNormal() {
  return memo('water', () => {
    const W = 512, H = 512, rng = new RNG(19);
    const waves = Array.from({ length: 14 }, () => ({ kx: rng.int(-7, 7), ky: rng.int(-7, 7), ph: rng.range(0, 6.28), a: rng.range(0.4, 1) }));
    const hgt = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      let h = 0;
      for (const w of waves) h += Math.sin(2 * Math.PI * (w.kx * u + w.ky * v) + w.ph) * w.a / (1 + Math.hypot(w.kx, w.ky) * 0.3);
      h += (fbm2(u * 16, v * 16, { period: 16, octaves: 3, seed: 4 }) - 0.5) * 0.6;
      hgt[y * W + x] = h * 0.05;
    }
    return toTex(normalCanvas(hgt, W, H, 18));
  });
}

/* ------------------------------------------------ Pump rating label */
export function pumpLabel(rating, outlets) {
  return memo(`label:${rating}:${outlets}`, () => {
    const c = mkCanvas(512, 180), g = c.getContext('2d');
    g.fillStyle = '#d9dadb'; g.fillRect(0, 0, 512, 180);
    g.fillStyle = '#2a2c2e'; g.fillRect(0, 0, 512, 46);
    g.fillStyle = '#e9eaea'; g.font = '600 28px Segoe UI, Arial'; g.fillText('AIR PUMP  AP-' + Math.round(rating * 100), 18, 33);
    g.fillStyle = '#222'; g.font = '22px Segoe UI, Arial';
    g.fillText(`Output: ${outlets} × ${(rating / outlets).toFixed(1)} L/min`, 18, 84);
    g.fillText('220–240 V ~ 50 Hz   ' + Math.max(2.5, rating * 0.55).toFixed(1) + ' W', 18, 116);
    g.font = '18px Segoe UI, Arial'; g.fillStyle = '#555';
    g.fillText('Place above water level or use check valve', 18, 152);
    return toTex(c, { srgb: true, wrap: false });
  });
}
