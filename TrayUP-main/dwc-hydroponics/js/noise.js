// Hash-based value noise (2D periodic + 3D) used for procedural textures and organic geometry.
function hash3(x, y, z, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1103515245) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (i, p) => ((i % p) + p) % p;

export function vnoise2(x, y, seed = 0, period = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = fade(x - ix), fy = fade(y - iy);
  let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
  if (period) { x0 = wrap(x0, period); x1 = wrap(x1, period); y0 = wrap(y0, period); y1 = wrap(y1, period); }
  const a = hash3(x0, y0, 0, seed), b = hash3(x1, y0, 0, seed);
  const c = hash3(x0, y1, 0, seed), d = hash3(x1, y1, 0, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

export function fbm2(x, y, { octaves = 5, seed = 0, period = 0, gain = 0.5 } = {}) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise2(x * f, y * f, seed + o * 31, period ? period * f : 0);
    norm += amp; amp *= gain; f *= 2;
  }
  return sum / norm;
}

export function vnoise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const n000 = hash3(ix, iy, iz, seed), n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed), n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed), n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed), n111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  return lerp(
    lerp(lerp(n000, n100, fx), lerp(n010, n110, fx), fy),
    lerp(lerp(n001, n101, fx), lerp(n011, n111, fx), fy), fz);
}

export function fbm3(x, y, z, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise3(x * f, y * f, z * f, seed + o * 17);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}
