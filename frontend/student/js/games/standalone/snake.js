/* Client-side script for TrayUP student (snake). */
(() => {
"use strict";

// ---------- layout & tuning ----------
const W = 960, H = 680;
const HUD_H = 44;
const MIN_ROWS = 12, MAX_ROWS = 18, ROWS_STEP = 2;
const MIN_COLS = 16, MAX_COLS = 32, COLS_STEP = 2, APPLES_PER_EXPAND = 5;
const START_LEN = 4;
const BASE_INTERVAL = 0.15, MIN_INTERVAL = 0.065, STEP_PER_APPLE = 0.0045;
const WHITE_GROW = 2, SIZE_STEP = 0.12, SIZE_MAX = 1.6;
const WHITE_LIFE = 9, BLACK_LIFE = 12;
const MAX_PARTICLES = 260;

// ---------- backgrounds & skins ----------
const BACKGROUNDS = {
  meadow: { name: "Meadow", checker: ["#43ad62", "#3aa257"], line: "rgba(0,40,15,0.10)", accent: "150,255,180" },
  desert: { name: "Desert", checker: ["#ecd393", "#ddbc76"], line: "rgba(110,70,20,0.14)", accent: "255,214,120" },
  night:  { name: "Night",  checker: ["#1e2a52", "#18223f"], line: "rgba(120,160,255,0.16)", accent: "140,180,255" }
};
const SKINS = {
  emerald: { name: "Emerald", head: [150, 245, 170], tail: [28, 118, 58],  outline: "#0a3019", pattern: "none" },
  neon:    { name: "Neon",    head: [160, 255, 255], tail: [0, 96, 210],   outline: "#021d33", pattern: "bands",   band: "rgba(255,70,220,0.92)" },
  gold:    { name: "Gold",    head: [255, 240, 160], tail: [176, 98, 16],  outline: "#3d2305", pattern: "scales",  band: "rgba(110,55,0,0.65)" },
  candy:   { name: "Candy",   head: [255, 205, 225], tail: [214, 40, 104], outline: "#5a0f2a", pattern: "stripes", band: "rgba(255,255,255,0.92)" }
};

// ---------- settings (saved in the browser) ----------
const TYPES = {
  garter: { name: "Garter", desc: "Balanced",        width: 1.00, speed: 1.00, hood: false },
  python: { name: "Python", desc: "Thick · slower",  width: 1.30, speed: 0.85, hood: false },
  cobra:  { name: "Cobra",  desc: "Hooded · faster", width: 0.96, speed: 1.12, hood: true },
  viper:  { name: "Viper",  desc: "Slim · fastest",  width: 0.68, speed: 1.18, hood: false }
};
const CONTROLS = {
  swipe:   { name: "Instant Swipe", desc: "Zero-delay swipe anywhere", icon: "swipe" },
  follow:  { name: "Free Finger",   desc: "Steer toward your finger",  icon: "follow" },
  buttons: { name: "Touch Buttons", desc: "On-screen D-pad buttons",   icon: "buttons" }
};
const settings = { bg: "meadow", skin: "emerald", type: "garter", control: "swipe" };
let best = 0;
try {
  const s = JSON.parse(localStorage.getItem("snake.settings") || "null");
  if (s && BACKGROUNDS[s.bg]) settings.bg = s.bg;
  if (s && SKINS[s.skin]) settings.skin = s.skin;
  if (s && TYPES[s.type]) settings.type = s.type;
  if (s && CONTROLS[s.control]) settings.control = s.control;
  best = +(localStorage.getItem("snake.best") || 0) || 0;
} catch (e) { /* storage unavailable */ }
function saveSettings() {
  try { localStorage.setItem("snake.settings", JSON.stringify(settings)); } catch (e) { /* ignore */ }
}

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
let baseSX = 1, baseSY = 1;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function mk(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  return c;
}
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function mix(a, b, t) {
  return `rgb(${lerp(a[0], b[0], t) | 0},${lerp(a[1], b[1], t) | 0},${lerp(a[2], b[2], t) | 0})`;
}

// ---------- backgrounds (full-screen fields, rendered once per theme) ----------
const FIELDS = {};
function field(key) {
  if (FIELDS[key]) return FIELDS[key];
  const c = mk(W * 2, H * 2);
  const g = c.getContext("2d");
  g.scale(2, 2);
  let seed = 19;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  if (key === "meadow") {
    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, "#2d7d45"); base.addColorStop(1, "#1f5e33");
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) {
      const x = rand() * W, y = rand() * H;
      g.strokeStyle = rand() < 0.5 ? "rgba(15,70,30,0.35)" : "rgba(190,255,200,0.2)";
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 4, y - 4 - rand() * 3); g.stroke();
    }
  } else if (key === "desert") {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#f7e2b0"); sky.addColorStop(0.55, "#e8c27e"); sky.addColorStop(1, "#c99a55");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const x = rand() * W, y = H * (0.75 + rand() * 0.25), rx = 260 + rand() * 260;
      const dune = g.createRadialGradient(x, y - 40, 10, x, y, rx);
      dune.addColorStop(0, "rgba(255,240,200,0.35)"); dune.addColorStop(1, "rgba(255,240,200,0)");
      g.fillStyle = dune; g.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(120,80,30,0.25)" : "rgba(255,250,230,0.35)";
      g.beginPath(); g.arc(rand() * W, rand() * H, 0.6 + rand() * 1.6, 0, Math.PI * 2); g.fill();
    }
  } else {                                   // night
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0b1233"); sky.addColorStop(1, "#04060f");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const [x, y, r, col] of [[200, 240, 320, "rgba(110,60,220,0.18)"], [780, 200, 300, "rgba(0,170,230,0.14)"]]) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col); rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 230; i++) {
      g.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.7})`;
      g.beginPath(); g.arc(rand() * W, rand() * H, 0.3 + rand() * 1.5, 0, Math.PI * 2); g.fill();
    }
    const moon = g.createRadialGradient(860, 110, 10, 860, 110, 90);
    moon.addColorStop(0, "rgba(255,250,220,0.5)"); moon.addColorStop(1, "rgba(255,250,220,0)");
    g.fillStyle = moon; g.fillRect(700, 0, 260, 240);
    g.fillStyle = "#f4f0d2"; g.beginPath(); g.arc(860, 110, 32, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(180,170,140,0.35)";
    g.beginPath(); g.arc(850, 102, 7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(872, 122, 5, 0, Math.PI * 2); g.fill();
  }

  // HUD band
  const hud = g.createLinearGradient(0, 0, 0, HUD_H);
  if (key === "desert") { hud.addColorStop(0, "#6b4a1e"); hud.addColorStop(1, "#4a3212"); }
  else if (key === "night") { hud.addColorStop(0, "#0d1638"); hud.addColorStop(1, "#070b1e"); }
  else { hud.addColorStop(0, "#15301f"); hud.addColorStop(1, "#0c1d13"); }
  g.fillStyle = hud; g.fillRect(0, 0, W, HUD_H);
  g.fillStyle = `rgba(${BACKGROUNDS[key].accent},0.35)`; g.fillRect(0, HUD_H - 1, W, 1);

  FIELDS[key] = c;
  return c;
}

// ---------- glow sprites ----------
const GLOWS = new Map();
function glow(rgb) {
  let c = GLOWS.get(rgb);
  if (!c) {
    c = mk(64, 64);
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, `rgba(${rgb},1)`);
    rg.addColorStop(0.4, `rgba(${rgb},0.35)`);
    rg.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    GLOWS.set(rgb, c);
  }
  return c;
}
function drawGlow(x, y, s, rgb, alpha) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(glow(rgb), x - s / 2, y - s / 2, s, s);
  ctx.globalAlpha = 1;
}

// ---------- game state ----------
let state = "title";                    // title | play | pause | over | settings
let returnTo = "title";
let cols = MIN_COLS, rows = MIN_ROWS;
let cell = 34, cellTarget = 34, boardX = 0, boardY = 0;
let sizeCur = 1, sizeTarget = 1;
let body = [], prev = [], dir = { x: 1, y: 0 }, queue = [];
let apple = null, balls = [], obstacles = [], obstacleStage = 0, pendingGrow = 0;
let score = 0, apples = 0, acc = 0, interval = BASE_INTERVAL;
let time = 0, overT = 0, flash = 0, shake = 0;
let tailGrowT = 1;                  // 0..1 grow-in progress of the newest tail segment
let reason = "", swipe = null, activeFinger = null, activeDpad = null;
let whiteT = 6, blackT = 10, banner = 0, bannerText = "";
const parts = Array.from({ length: MAX_PARTICLES }, () => ({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, rgb: "255,255,255" }));
let pIdx = 0;
const popups = [];

function burst(x, y, rgb, n, spd, size) {
  for (let i = 0; i < n; i++) {
    const p = parts[pIdx];
    pIdx = (pIdx + 1) % MAX_PARTICLES;
    const a = Math.random() * Math.PI * 2;
    const s = spd * (0.4 + Math.random() * 0.6);
    p.alive = true; p.x = x; p.y = y;
    p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s - 40;
    p.max = p.life = 0.5 + Math.random() * 0.4;
    p.size = size * (0.6 + Math.random() * 0.8);
    p.rgb = rgb;
  }
}
function popup(x, y, s, rgb) {
  popups.push({ x, y, s, rgb, life: 1.0, max: 1.0 });
  if (popups.length > 14) popups.shift();
}

// grid -> screen
const px = x => boardX + x * cell + cell / 2;
const py = y => boardY + y * cell + cell / 2;
function layout(dt) {
  const availW = W - 40, availH = H - HUD_H - 24;
  // Cap initial cell size at 34px so expanding cols & rows physically grows the board on screen
  cellTarget = Math.min(34, availW / cols, availH / rows);
  cell += (cellTarget - cell) * Math.min(1, dt * 5);
  const bw = cols * cell, bh = rows * cell;
  boardX = (W - bw) / 2;
  boardY = HUD_H + 12 + (availH - bh) / 2;
  sizeCur += (sizeTarget - sizeCur) * Math.min(1, dt * 4);
}

function stepInterval() {
  return Math.max(MIN_INTERVAL, BASE_INTERVAL - apples * STEP_PER_APPLE) / TYPES[settings.type].speed;
}

function occupiedKeys() {
  const s = new Set();
  for (const b of body) s.add(b.y * cols + b.x);
  for (const b of balls) s.add(b.y * cols + b.x);
  for (const o of obstacles) s.add(o.y * cols + o.x);
  return s;
}

function spawnApple() {
  const occ = occupiedKeys();
  const free = [];
  for (let i = 0; i < cols * rows; i++) if (!occ.has(i)) free.push(i);
  if (free.length === 0) { apple = null; return false; }
  const i = free[Math.floor(Math.random() * free.length)];
  apple = { x: i % cols, y: Math.floor(i / cols) };
  return true;
}

function spawnBall(kind) {
  const occ = occupiedKeys();
  if (apple) occ.add(apple.y * cols + apple.x);
  const h = body[0];
  const free = [];
  for (let i = 0; i < cols * rows; i++) {
    if (occ.has(i)) continue;
    const x = i % cols, y = Math.floor(i / cols);
    if (Math.abs(x - h.x) + Math.abs(y - h.y) < 3) continue;   // never right next to the head
    free.push({ x, y });
  }
  if (free.length === 0) return;
  const c = free[Math.floor(Math.random() * free.length)];
  balls.push({ x: c.x, y: c.y, kind, life: kind === "white" ? WHITE_LIFE : BLACK_LIFE, max: kind === "white" ? WHITE_LIFE : BLACK_LIFE });
}

function spawnObstacles(count) {
  const occ = occupiedKeys();
  if (apple) occ.add(apple.y * cols + apple.x);
  const h = body[0];
  const dangerLine = new Set();
  for (let step = 1; step <= 4; step++) {
    const fx = h.x + dir.x * step, fy = h.y + dir.y * step;
    if (fx >= 0 && fx < cols && fy >= 0 && fy < rows) dangerLine.add(fy * cols + fx);
  }
  const candidates = [];
  for (let i = 0; i < cols * rows; i++) {
    if (occ.has(i) || dangerLine.has(i)) continue;
    const x = i % cols, y = Math.floor(i / cols);
    if (Math.abs(x - h.x) + Math.abs(y - h.y) < 3) continue;
    candidates.push({ x, y });
  }
  let added = 0;
  for (let k = 0; k < count && candidates.length > 0; k++) {
    const spread = candidates.filter(c => obstacles.every(o => Math.abs(c.x - o.x) + Math.abs(c.y - o.y) >= 4));
    const pool = spread.length ? spread : candidates;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    obstacles.push({ x: pick.x, y: pick.y, born: time });
    burst(px(pick.x), py(pick.y), "255,140,70", 16, 180, 2.8);
    const rm = candidates.findIndex(c => c.x === pick.x && c.y === pick.y);
    if (rm >= 0) candidates.splice(rm, 1);
    added++;
  }
  return added;
}

function checkObstacleMilestones() {
  if (score >= 50 && obstacleStage < 1) {
    obstacleStage = 1;
    spawnObstacles(3);
    shake = Math.max(shake, 6);
    banner = 2.6;
    bannerText = "OBSTACLES APPEARED  ·  WATCH OUT!";
  }
  if (score >= 150 && obstacleStage < 2) {
    obstacleStage = 2;
    spawnObstacles(3);
    shake = Math.max(shake, 8);
    banner = 2.8;
    bannerText = `MORE OBSTACLES  ·  ${obstacles.length} HAZARDS!`;
  }
}

function reset() {
  cols = MIN_COLS;
  rows = MIN_ROWS;
  cell = cellTarget = 34;
  sizeCur = sizeTarget = 1;
  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
  body = [];
  for (let i = 0; i < START_LEN; i++) body.push({ x: cx - i, y: cy, born: -10 });
  prev = body.map(p => ({ x: p.x, y: p.y }));
  dir = { x: 1, y: 0 };
  queue = [];
  swipe = null; activeFinger = null; activeDpad = null;
  balls = [];
  obstacles = [];
  obstacleStage = 0;
  pendingGrow = 0;
  score = 0; apples = 0; acc = 0; interval = BASE_INTERVAL;
  overT = 0; flash = 0; shake = 0; reason = ""; tailGrowT = 1;
  whiteT = 6; blackT = 10;
  banner = 0;
  popups.length = 0;
  parts.forEach(p => { p.alive = false; });
  spawnApple();
}

function die(why) {
  state = "over";
  reason = why;
  overT = 0;
  flash = 0.5;
  shake = 12;
  if (score > best) {
    best = score;
    try { localStorage.setItem("snake.best", String(best)); } catch (e) { /* ignore */ }
  }
  const h = body[0];
  burst(px(h.x), py(h.y), "255,120,120", 22, 220, 3);
  if (window.TrayUpGameOver) {
    window.TrayUpGameOver.show({
      game: "snake",
      score,
      best,
      subtitle: why,
      onPlayAgain: () => { reset(); state = "play"; }
    });
  }
}

// One logical step
function tick() {
  prev = body.map(p => ({ x: p.x, y: p.y }));
  if (settings.control === "follow" && activeFinger && !queue.length) steerTowardFinger(activeFinger);
  if (queue.length) dir = queue.shift();
  const h = body[0];
  const nh = { x: h.x + dir.x, y: h.y + dir.y };

  if (nh.x < 0 || nh.x >= cols || nh.y < 0 || nh.y >= rows) { die("You hit the wall"); return; }
  if (obstacles.some(o => o.x === nh.x && o.y === nh.y)) { die("You hit an obstacle"); return; }

  const eat = !!apple && nh.x === apple.x && nh.y === apple.y;
  const bi = balls.findIndex(b => b.x === nh.x && b.y === nh.y);
  const ball = bi >= 0 ? balls[bi] : null;
  if (ball && ball.kind === "black") { die("You touched the black ball"); return; }

  // the tail moves away this step unless the snake grows, so moving into it is safe
  const pendingAfter = pendingGrow + (eat ? 1 : 0) + (ball ? WHITE_GROW : 0);
  const limit = pendingAfter > 0 ? body.length : body.length - 1;
  for (let i = 0; i < limit; i++) {
    if (body[i].x === nh.x && body[i].y === nh.y) { die("You bit yourself"); return; }
  }

  body.unshift({ x: nh.x, y: nh.y, born: -10 });

  if (eat) {
    pendingGrow += 1;
    apples++;
    score += 10;
    popup(px(apple.x), py(apple.y) - 14, "+10", "255,255,255");
    burst(px(apple.x), py(apple.y), "255,70,70", 26, 260, 3.2);
    burst(px(apple.x), py(apple.y), "150,255,170", 10, 180, 2.2);
    shake = Math.max(shake, 3);
    interval = stepInterval();
    if (apples % APPLES_PER_EXPAND === 0 && (cols < MAX_COLS || rows < MAX_ROWS)) {
      const prevCols = cols, prevRows = rows;
      cols = Math.min(MAX_COLS, cols + COLS_STEP);
      rows = Math.min(MAX_ROWS, rows + ROWS_STEP);
      const dx = Math.floor((cols - prevCols) / 2);
      const dy = Math.floor((rows - prevRows) / 2);
      if (dx || dy) {
        for (const s of body) { s.x += dx; s.y += dy; }
        for (const s of prev) { s.x += dx; s.y += dy; }
        for (const b of balls) { b.x += dx; b.y += dy; }
        for (const o of obstacles) { o.x += dx; o.y += dy; }
      }
      if (cols !== prevCols || rows !== prevRows) {
        banner = 2.4;
        bannerText = `BOARD GROWS  ·  ${cols} × ${rows}`;
      }
    }
    checkObstacleMilestones();
    if (!spawnApple()) { die("You filled the board!"); return; }
  }

  if (ball && ball.kind === "white") {
    balls.splice(bi, 1);
    pendingGrow += WHITE_GROW;
    sizeTarget = Math.min(SIZE_MAX, sizeTarget + SIZE_STEP);
    score += 30;
    popup(px(nh.x), py(nh.y) - 14, "+30 GROW", "235,245,255");
    burst(px(nh.x), py(nh.y), "255,255,255", 24, 240, 3);
    checkObstacleMilestones();
  }

  if (pendingGrow > 0) {
    pendingGrow--;
    // the tail stays; its grow-in animation runs once and is not restarted every step
    if (tailGrowT >= 1) tailGrowT = 0;
  } else {
    body.pop();
    tailGrowT = 1;
  }
}

function turn(nx, ny) {
  const last = queue.length ? queue[queue.length - 1] : dir;
  if (nx === last.x && ny === last.y) return;
  if (nx === -last.x && ny === -last.y) return;
  if (queue.length >= 2) return;
  queue.push({ x: nx, y: ny });
}

function action() {
  if (state === "title") { reset(); state = "play"; }
  else if (state === "over" && overT > 0.8) { reset(); state = "play"; }
  else if (state === "pause") state = "play";
}
function togglePause() {
  if (state === "play") state = "pause";
  else if (state === "pause") state = "play";
}
function openSettings() {
  if (state === "settings") return;
  returnTo = state === "play" ? "pause" : state;
  state = "settings";
}
function closeSettings() {
  state = returnTo;
}

// ---------- drawing helpers ----------
function text(s, x, y, size, color, align = "center", weight = "700") {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
function bigText(s, x, y, size, color, glowRgb) {
  ctx.font = `900 ${size}px system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = `rgba(${glowRgb},0.9)`;
  ctx.shadowBlur = 24;
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
  ctx.shadowBlur = 0;
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- snake ----------
const SUB = 5;                                  // spline samples per cell
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

function segWidth(i, n) {
  const type = TYPES[settings.type];
  const base = cell * (0.78 - 0.34 * (i / Math.max(1, n - 1))) * sizeCur * type.width;
  if (i === n - 1 && n > 2) return base * (0.55 + 0.45 * easeOutCubic(tailGrowT));
  return base;
}

// Each segment glides from its OWN previous cell to its new cell, so every part moves each step
function segmentPoints(t) {
  const pts = [];
  for (let i = 0; i < body.length; i++) {
    const to = body[i];
    const from = prev[Math.min(i, prev.length - 1)];
    pts.push({ x: px(lerp(from.x, to.x, t)), y: py(lerp(from.y, to.y, t)) });
  }
  return pts;
}

// Catmull-Rom spline through the segment centres, so the body curves smoothly
function smoothPath(pts) {
  const n = pts.length, S = [];
  const P = i => pts[clamp(i, 0, n - 1)];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < SUB; s++) {
      const t = s / SUB, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      S.push({ x, y, u: i + t });
    }
  }
  S.push({ x: pts[n - 1].x, y: pts[n - 1].y, u: n - 1 });
  return S;
}

function widthAt(widths, u) {
  const n = widths.length;
  const i0 = clamp(Math.floor(u), 0, n - 1), i1 = Math.min(n - 1, i0 + 1);
  return lerp(widths[i0], widths[i1], clamp(u - i0, 0, 1));
}

// One continuous ribbon between samples a..b with a varying width
function fillRibbon(S, Wd, a, b, o) {
  const pad = o.pad || 0, scale = o.scale === undefined ? 1 : o.scale, shift = o.shift || 0;
  const L = [], R = [];
  for (let k = a; k <= b; k++) {
    const p0 = S[Math.max(0, k - 1)], p1 = S[Math.min(S.length - 1, k + 1)];
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const half = Wd[k] * scale / 2 + pad;
    const cx = S[k].x + nx * Wd[k] * shift, cy = S[k].y + ny * Wd[k] * shift;
    L.push([cx + nx * half, cy + ny * half]);
    R.push([cx - nx * half, cy - ny * half]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fillStyle = o.style;
  ctx.fill();
}

function dot(x, y, r, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
  ctx.fill();
}

function drawBody(pts, widths, skin) {
  const n = pts.length;
  const S = smoothPath(pts);
  const last = S.length - 1;
  const Wd = S.map(s => widthAt(widths, s.u));
  const head = pts[0], tail = pts[n - 1];
  const tailW = widths[n - 1];
  const headRGB = `rgb(${skin.head.join(",")})`, tailRGB = `rgb(${skin.tail.join(",")})`;

  // 1) dark outline around the whole body
  fillRibbon(S, Wd, 0, last, { pad: 3, style: skin.outline });
  dot(tail.x, tail.y, tailW / 2 + 3, skin.outline);

  // 2) body fill, shading from head to tail
  const grad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
  grad.addColorStop(0, headRGB);
  grad.addColorStop(1, tailRGB);
  fillRibbon(S, Wd, 0, last, { style: grad });
  dot(tail.x, tail.y, tailW / 2, tailRGB);

  // 3) skin pattern as continuous runs
  const runs = (pred, fn) => {
    let a = -1;
    for (let k = 0; k <= last; k++) {
      const on = pred(S[k].u);
      if (on && a < 0) a = k;
      if (a >= 0 && (!on || k === last)) {
        const b = on ? k : k - 1;
        if (b > a) fn(a, b);
        a = -1;
      }
    }
  };
  if (skin.pattern === "bands") {
    runs(u => Math.floor(u / 3) % 2 === 1, (a, b) => fillRibbon(S, Wd, a, b, { scale: 0.92, style: skin.band }));
  } else if (skin.pattern === "stripes") {
    runs(u => Math.floor(u / 2) % 2 === 0, (a, b) => fillRibbon(S, Wd, a, b, { scale: 0.8, style: skin.band }));
  } else if (skin.pattern === "scales") {
    for (let k = 0; k <= last; k++) {
      const u = S[k].u;
      if (Math.abs(u - Math.round(u)) < 1e-6 && Math.round(u) % 2 === 1) dot(S[k].x, S[k].y, Wd[k] * 0.2, skin.band);
    }
  }

  // 4) soft highlight along the upper side
  fillRibbon(S, Wd, 0, last, { scale: 0.22, shift: 0.2, style: "rgba(255,255,255,0.24)" });
}

function drawSnake(pts) {
  const n = pts.length;
  if (n < 2) return;
  const widths = pts.map((_, i) => segWidth(i, n));
  drawBody(pts, widths, SKINS[settings.skin]);
}

function drawHead(h, hw, dirNow, skin, hood, animate) {
  const hg = ctx.createRadialGradient(h.x - hw * 0.3, h.y - hw * 0.4, hw * 0.1, h.x, h.y, hw * 1.2);
  hg.addColorStop(0, "rgb(255,255,255)");
  hg.addColorStop(0.35, `rgb(${skin.head.join(",")})`);
  hg.addColorStop(1, `rgb(${skin.tail.join(",")})`);

  if (hood) {                                   // cobra hood, flared behind the head
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(Math.atan2(dirNow.y, dirNow.x));
    ctx.fillStyle = skin.outline;
    ctx.beginPath(); ctx.ellipse(-hw * 0.3, 0, hw * 1.0, hw * 1.75, 0, 0, Math.PI * 2); ctx.fill();
    const hoodG = ctx.createLinearGradient(-hw * 1.3, 0, 0, 0);
    hoodG.addColorStop(0, `rgb(${skin.tail.join(",")})`);
    hoodG.addColorStop(1, `rgb(${skin.head.join(",")})`);
    ctx.fillStyle = hoodG;
    ctx.beginPath(); ctx.ellipse(-hw * 0.3, 0, hw * 0.88, hw * 1.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = Math.max(1, hw * 0.1);
    ctx.beginPath(); ctx.ellipse(-hw * 0.3, 0, hw * 0.5, hw * 1.05, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  dot(h.x, h.y, hw + 3, skin.outline);
  dot(h.x, h.y, hw, hg);

  const perpX = -dirNow.y, perpY = dirNow.x;
  const ex = dirNow.x * hw * 0.42, ey = dirNow.y * hw * 0.42;
  for (const s of [-1, 1]) {
    const cx = h.x + ex + perpX * hw * 0.5 * s, cy = h.y + ey + perpY * hw * 0.5 * s;
    dot(cx, cy, hw * 0.3, "#ffffff");
    dot(cx + dirNow.x * hw * 0.12, cy + dirNow.y * hw * 0.12, hw * 0.15, "#111");
  }

  if (animate && state === "play") {            // tongue flicks in and out smoothly
    const flick = Math.pow(Math.max(0, Math.sin(time * 4.2)), 3);
    if (flick > 0.02) {
      const bx = h.x + dirNow.x * hw, by = h.y + dirNow.y * hw;
      const L = cell * 0.42 * flick;
      const tx = bx + dirNow.x * L, ty = by + dirNow.y * L;
      ctx.strokeStyle = "#ff4d5a"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty);
      ctx.lineTo(tx + dirNow.x * 5 + perpX * 4, ty + dirNow.y * 5 + perpY * 4);
      ctx.moveTo(tx, ty); ctx.lineTo(tx + dirNow.x * 5 - perpX * 4, ty + dirNow.y * 5 - perpY * 4);
      ctx.stroke();
    }
  }
}

// A small horizontal snake used in the settings previews
function miniSnake(cx, cy, len, width, skin, hood) {
  const n = 6, pts = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    pts.push({ x: cx + len / 2 - f * len, y: cy + Math.sin(f * Math.PI * 1.2) * 5 });
  }
  const widths = pts.map((_, i) => width * (0.78 - 0.34 * (i / (n - 1))));
  drawBody(pts, widths, skin);
  drawHead(pts[0], widths[0] * 0.5, { x: 1, y: 0 }, skin, hood, false);
}

// ---------- apple & balls ----------
function drawApple() {
  if (!apple) return;
  const cx = px(apple.x), cy = py(apple.y);
  const bob = Math.sin(time * 5) * cell * 0.04;
  const s = 1 + 0.035 * Math.sin(time * 4);
  const r = cell * 0.37 * s;
  drawGlow(cx, cy + bob, cell * 1.9, "255,80,80", 0.28);
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * 0.85, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
  g.addColorStop(0, "#ffb3a6"); g.addColorStop(0.45, "#ff3b30"); g.addColorStop(1, "#7d0d12");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.02, r * 0.94, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#5a3a1a"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(0, -r * 0.85); ctx.quadraticCurveTo(r * 0.08, -r * 1.2, r * 0.28, -r * 1.3); ctx.stroke();
  const lg = ctx.createLinearGradient(r * 0.2, -r * 1.4, r * 0.8, -r * 0.9);
  lg.addColorStop(0, "#7ef59a"); lg.addColorStop(1, "#1f8f43");
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.ellipse(r * 0.5, -r * 1.12, r * 0.45, r * 0.2, -0.45, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-r * 0.42, -r * 0.22, r * 0.17, r * 0.1, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBall(b) {
  const cx = px(b.x), cy = py(b.y);
  const pulse = 1 + 0.06 * Math.sin(time * 6 + b.x);
  const r = cell * 0.36 * pulse;
  // blink in the last 2 seconds
  let alpha = 1;
  if (b.life < 2) alpha = Math.sin(b.life * 14) > 0 ? 1 : 0.3;
  ctx.globalAlpha = alpha;
  if (b.kind === "white") {
    drawGlow(cx, cy, cell * 1.8, "255,255,255", 0.45);
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.55, "#e6ebf3"); g.addColorStop(1, "#98a4b8");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  } else {
    drawGlow(cx, cy, cell * 1.9, "170,90,255", 0.5);
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    g.addColorStop(0, "#4a4a5e"); g.addColorStop(0.5, "#15151d"); g.addColorStop(1, "#000000");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(190,120,255,0.85)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath(); ctx.ellipse(cx - r * 0.38, cy - r * 0.42, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}

// ---------- drawing ----------
function drawBoard() {
  const bg = BACKGROUNDS[settings.bg];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? bg.checker[0] : bg.checker[1];
      ctx.fillRect(boardX + c * cell, boardY + r * cell, cell, cell);
    }
  }
  ctx.strokeStyle = `rgba(${bg.accent},0.55)`;
  ctx.lineWidth = 2;
  ctx.strokeRect(boardX - 1, boardY - 1, cols * cell + 2, rows * cell + 2);
}

function drawParticles() {
  ctx.globalCompositeOperation = "lighter";
  for (const p of parts) {
    if (!p.alive) continue;
    const a = p.life / p.max;
    drawGlow(p.x, p.y, p.size * 4 * a + 3, p.rgb, a * 0.9);
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawPopups() {
  for (const q of popups) {
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    text(q.s, q.x, q.y, 18, q.rgb === "255,255,255" ? "#ffffff" : `rgb(${q.rgb})`);
    ctx.globalAlpha = 1;
  }
}

function drawGear(cx, cy, r, color, bgColor) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI / 4);
    ctx.fillRect(-r * 0.22, -r, r * 0.44, r * 0.42);
    ctx.restore();
  }
  ctx.fillStyle = bgColor;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

const GEAR = { x: W - 28, y: HUD_H / 2, r: 11 };

function drawHUD() {
  const bg = BACKGROUNDS[settings.bg];
  text("SCORE", 20, HUD_H / 2, 12, `rgb(${bg.accent})`, "left");
  text(String(score).padStart(4, "0"), 88, HUD_H / 2, 18, "#ffffff", "left");
  text(`LENGTH ${body.length}`, W / 2 - 40, HUD_H / 2, 14, "#ecf7ef");
  text(`BEST ${Math.max(best, score)}`, W - 60, HUD_H / 2, 14, "#ffe38f", "right");
  drawGear(GEAR.x, GEAR.y, GEAR.r, "#ecf7ef", "rgba(10,20,14,0.9)");
}

function veil(a) { ctx.fillStyle = `rgba(4,10,8,${a})`; ctx.fillRect(0, 0, W, H); }

const TABS = [
  { key: "bg",      label: "Background", x: 196, y: 132, w: 134, h: 38 },
  { key: "skin",    label: "Skin",       x: 340, y: 132, w: 134, h: 38 },
  { key: "type",    label: "Snake type", x: 484, y: 132, w: 134, h: 38 },
  { key: "control", label: "Controls",   x: 628, y: 132, w: 134, h: 38 }
];
const CONTROL_CARDS = [
  { key: "swipe",   x: 200, y: 200, w: 176, h: 180 },
  { key: "follow",  x: 392, y: 200, w: 176, h: 180 },
  { key: "buttons", x: 584, y: 200, w: 176, h: 180 }
];
let settingsTab = "bg";
const BG_CARDS = [
  { key: "meadow", x: 200, y: 200, w: 176, h: 160 },
  { key: "desert", x: 392, y: 200, w: 176, h: 160 },
  { key: "night",  x: 584, y: 200, w: 176, h: 160 }
];
const SKIN_CARDS = [
  { key: "emerald", x: 200, y: 200, w: 130, h: 190 },
  { key: "neon",    x: 346, y: 200, w: 130, h: 190 },
  { key: "gold",    x: 492, y: 200, w: 130, h: 190 },
  { key: "candy",   x: 638, y: 200, w: 130, h: 190 }
];
const TYPE_CARDS = [
  { key: "garter", x: 200, y: 200, w: 130, h: 190 },
  { key: "python", x: 346, y: 200, w: 130, h: 190 },
  { key: "cobra",  x: 492, y: 200, w: 130, h: 190 },
  { key: "viper",  x: 638, y: 200, w: 130, h: 190 }
];
const CLOSE_BTN = { x: 380, y: 418, w: 200, h: 46 };

function cardsForTab() {
  if (settingsTab === "bg") return BG_CARDS;
  if (settingsTab === "skin") return SKIN_CARDS;
  if (settingsTab === "type") return TYPE_CARDS;
  return CONTROL_CARDS;
}

function drawCardFrame(c, sel, accent) {
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  rr(c.x, c.y, c.w, c.h, 12); ctx.fill();
  ctx.strokeStyle = sel ? accent : "rgba(255,255,255,0.15)";
  ctx.lineWidth = sel ? 3 : 1.5;
  rr(c.x, c.y, c.w, c.h, 12); ctx.stroke();
}

function drawSettings() {
  veil(0.6);
  ctx.fillStyle = "rgba(10,22,16,0.97)";
  rr(170, 80, 620, 470, 18); ctx.fill();
  ctx.strokeStyle = "rgba(160,255,190,0.35)"; ctx.lineWidth = 2;
  rr(170, 80, 620, 470, 18); ctx.stroke();
  text("SETTINGS", W / 2, 106, 30, "#ffffff", "center", "900");

  for (const t of TABS) {
    const on = settingsTab === t.key;
    rr(t.x, t.y, t.w, t.h, 10);
    ctx.fillStyle = on ? "#2a8a4c" : "rgba(255,255,255,0.07)";
    ctx.fill();
    text(t.label, t.x + t.w / 2, t.y + t.h / 2 + 1, 15, "#ffffff", "center", "800");
  }

  if (settingsTab === "bg") {
    for (const c of BG_CARDS) {
      const bg = BACKGROUNDS[c.key];
      drawCardFrame(c, settings.bg === c.key, `rgb(${bg.accent})`);
      ctx.save();
      rr(c.x + 12, c.y + 12, c.w - 24, 100, 8); ctx.clip();
      const sz = 22;
      for (let r = 0; r < 5; r++) for (let k = 0; k < 8; k++) {
        ctx.fillStyle = (r + k) % 2 ? bg.checker[0] : bg.checker[1];
        ctx.fillRect(c.x + 12 + k * sz, c.y + 12 + r * sz, sz, sz);
      }
      ctx.restore();
      text(bg.name, c.x + c.w / 2, c.y + c.h - 20, 17, "#ffffff");
    }
  } else if (settingsTab === "skin") {
    for (const c of SKIN_CARDS) {
      const skin = SKINS[c.key];
      drawCardFrame(c, settings.skin === c.key, "#9cffb8");
      miniSnake(c.x + c.w / 2, c.y + 84, 100, 22, skin, false);
      text(skin.name, c.x + c.w / 2, c.y + c.h - 22, 17, "#ffffff");
    }
  } else if (settingsTab === "type") {
    for (const c of TYPE_CARDS) {
      const type = TYPES[c.key];
      drawCardFrame(c, settings.type === c.key, "#9cffb8");
      miniSnake(c.x + c.w / 2, c.y + 84, 100, 22 * type.width, SKINS[settings.skin], type.hood);
      text(type.name, c.x + c.w / 2, c.y + c.h - 40, 17, "#ffffff");
      text(type.desc, c.x + c.w / 2, c.y + c.h - 18, 12, "rgba(200,240,215,0.85)", "center", "500");
    }
  } else {
    for (const c of CONTROL_CARDS) {
      const ctrl = CONTROLS[c.key];
      const sel = settings.control === c.key;
      drawCardFrame(c, sel, "#78ffb0");
      const cx = c.x + c.w / 2, cy = c.y + 68;
      ctx.save();
      ctx.strokeStyle = sel ? "#78ffb0" : "rgba(255,255,255,0.72)";
      ctx.fillStyle = sel ? "rgba(120,255,176,0.18)" : "rgba(255,255,255,0.08)";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (ctrl.icon === "swipe") {
        for (const [ax, ay] of [[0, -24], [0, 24], [-24, 0], [24, 0]]) {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + ax, cy + ay); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (ctrl.icon === "follow") {
        ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
      } else {
        const s = 16;
        for (const [bx, by] of [[0, -18], [0, 18], [-18, 0], [18, 0]]) {
          rr(cx + bx - s / 2, cy + by - s / 2, s, s, 4); ctx.fill(); ctx.stroke();
        }
      }
      ctx.restore();
      text(ctrl.name, cx, c.y + c.h - 42, 16, "#ffffff");
      text(ctrl.desc, cx, c.y + c.h - 20, 11.5, "rgba(255,255,255,0.72)", "center", "600");
    }
  }

  ctx.fillStyle = "#2a8a4c";
  rr(CLOSE_BTN.x, CLOSE_BTN.y, CLOSE_BTN.w, CLOSE_BTN.h, 12); ctx.fill();
  text("DONE", CLOSE_BTN.x + CLOSE_BTN.w / 2, CLOSE_BTN.y + CLOSE_BTN.h / 2 + 1, 20, "#ffffff", "center", "800");
  text("Changes apply right away  ·  Esc to close", W / 2, 494, 14, "rgba(200,240,215,0.75)", "center", "500");
}

function drawOverlay() {
  const blink = 0.55 + 0.45 * Math.sin(time * 4);
  if (state === "title") {
    veil(0.45);
    const bob = Math.sin(time * 1.8) * 5;
    bigText("SNAKE", W / 2, 250 + bob, 110, "#ffffff", "120,255,160");
    text("Eat apples. Avoid the black balls. Grab the white balls to grow.", W / 2, 345, 19, "rgba(230,255,240,0.92)", "center", "500");
    text("Arrows or WASD to steer  ·  P pause  ·  Swipe on touch screens", W / 2, 380, 16, "rgba(200,240,215,0.85)", "center", "500");
    ctx.globalAlpha = blink;
    text("Press Space or click to start", W / 2, 444, 24, "#9cffb8");
    ctx.globalAlpha = 1;
    if (best > 0) text(`BEST ${best}`, W / 2, 492, 18, "#ffe38f");
  } else if (state === "pause") {
    veil(0.5);
    bigText("PAUSED", W / 2, H / 2, 64, "#ffffff", "255,255,255");
    text("Press P or click to resume", W / 2, H / 2 + 52, 20, "#cfeedb");
  } else if (state === "over" && !(window.TrayUpGameOver && window.TrayUpGameOver.isOpen())) {
    veil(0.55);
    bigText("GAME OVER", W / 2, H / 2 - 60, 72, "#ff8a8a", "255,90,90");
    text(reason, W / 2, H / 2, 22, "#ffffff");
    text(`Score ${score}`, W / 2, H / 2 + 40, 26, "#ffffff");
    if (score > 0 && score >= best) text("NEW BEST!", W / 2, H / 2 + 76, 18, "#ffe38f");
    if (overT > 0.8) {
      ctx.globalAlpha = blink;
      text("Press Space or click to play again", W / 2, H / 2 + 120, 20, "#9cffb8");
      ctx.globalAlpha = 1;
    }
  }
  if (state === "play" && banner > 0) {
    ctx.globalAlpha = Math.min(1, banner * 2);
    bigText(bannerText, W / 2, boardY + 34, 22, "#ffffff", "255,255,255");
    ctx.globalAlpha = 1;
  }
}

function drawObstacles() {
  if (!obstacles.length) return;
  const palette = settings.bg === "desert"
    ? { top: "#b5693c", mid: "#7c3f1d", edge: "#421e0b", glow: "rgba(255,155,70,0.45)", mark: "#ffd9a8" }
    : settings.bg === "night"
      ? { top: "#53346b", mid: "#2b163d", edge: "#ff477e", glow: "rgba(255,71,126,0.5)", mark: "#ff8fb1" }
      : { top: "#6f7b77", mid: "#444e4b", edge: "#202725", glow: "rgba(255,110,70,0.4)", mark: "#ffb49a" };

  for (const o of obstacles) {
    const age = Math.min(1, Math.max(0, (time - o.born) / 0.35));
    const s = easeOutBack(age);
    const cx = px(o.x), cy = py(o.y);
    const size = Math.max(1, cell * 0.82 * s);
    const half = size / 2;
    const rad = Math.min(half, Math.max(2, size * 0.22));

    ctx.save();
    ctx.translate(cx, cy);
    const pulse = 0.55 + 0.45 * Math.sin(time * 5 + o.x * 1.7 + o.y);
    ctx.fillStyle = palette.glow;
    ctx.globalAlpha = 0.25 + pulse * 0.25;
    ctx.beginPath();
    ctx.arc(0, 0, half * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = "rgba(0,0,0,0.35)";
    rr(-half, -half + 3, size, size, rad);
    ctx.fill();

    const grad = ctx.createLinearGradient(-half, -half, half, half);
    grad.addColorStop(0, palette.top);
    grad.addColorStop(1, palette.mid);
    ctx.fillStyle = grad;
    rr(-half, -half, size, size, rad);
    ctx.fill();

    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = palette.mark;
    ctx.lineWidth = Math.max(2, size * 0.1);
    ctx.lineCap = "round";
    const m = half * 0.42;
    ctx.beginPath();
    ctx.moveTo(-m, -m); ctx.lineTo(m, m);
    ctx.moveTo(m, -m); ctx.lineTo(-m, m);
    ctx.stroke();
    ctx.restore();
  }
}


// On-screen D-pad (only shown when Controls = "Touch Buttons")
const DPAD = [
  { key: "up",    dx: 0,  dy: -1, label: "▲", x: W - 150, y: H - 196, w: 62, h: 58 },
  { key: "down",  dx: 0,  dy:  1, label: "▼", x: W - 150, y: H - 72,  w: 62, h: 58 },
  { key: "left",  dx: -1, dy:  0, label: "◀", x: W - 216, y: H - 134, w: 62, h: 58 },
  { key: "right", dx:  1, dy:  0, label: "▶", x: W - 84,  y: H - 134, w: 62, h: 58 }
];

function drawTouchControls() {
  if (state !== "play") return;
  if (settings.control === "buttons") {
    for (const b of DPAD) {
      const pressed = activeDpad === b.key;
      ctx.save();
      rr(b.x, b.y, b.w, b.h, 14);
      ctx.fillStyle = pressed ? "rgba(120,255,176,0.42)" : "rgba(8,18,12,0.52)";
      ctx.fill();
      ctx.strokeStyle = pressed ? "#78ffb0" : "rgba(255,255,255,0.32)";
      ctx.lineWidth = pressed ? 2.5 : 1.5;
      ctx.stroke();
      text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 22, pressed ? "#ffffff" : "rgba(255,255,255,0.88)");
      ctx.restore();
    }
  } else if (settings.control === "follow" && activeFinger) {
    ctx.save();
    ctx.strokeStyle = "rgba(120,255,176,0.55)";
    ctx.fillStyle = "rgba(120,255,176,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(activeFinger.x, activeFinger.y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function steerTowardFinger(p) {
  if (!body.length) return;
  const hx = px(body[0].x), hy = py(body[0].y);
  const dx = p.x - hx, dy = p.y - hy;
  if (Math.hypot(dx, dy) < cell * 0.45) return;
  if (Math.abs(dx) > Math.abs(dy)) {
    const nx = dx > 0 ? 1 : -1;
    if (nx !== -dir.x) turn(nx, 0);
    else if (Math.abs(dy) > cell * 0.35) turn(0, dy > 0 ? 1 : -1);
  } else {
    const ny = dy > 0 ? 1 : -1;
    if (ny !== -dir.y) turn(0, ny);
    else if (Math.abs(dx) > cell * 0.35) turn(dx > 0 ? 1 : -1, 0);
  }
}

function render() {
  ctx.setTransform(baseSX, 0, 0, baseSY, 0, 0);
  ctx.drawImage(field(settings.bg), 0, 0, W, H);
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
  drawBoard();
  drawObstacles();
  if (apple) drawApple();
  for (const b of balls) drawBall(b);
  const t = Math.min(1, acc / interval);
  const pts = segmentPoints(t);
  drawSnake(pts);
  drawHead(pts[0], Math.max(cell * 0.36, segWidth(0, pts.length) * 0.5), dir, SKINS[settings.skin], TYPES[settings.type].hood, true);
  drawParticles();
  drawPopups();
  ctx.restore();
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,40,60,${flash * 0.6})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawHUD();
  drawTouchControls();
  drawOverlay();
  if (state === "settings") drawSettings();
}

// ---------- input ----------
const KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0]
};
window.addEventListener("keydown", e => {
  if (state === "settings") {
    if (e.code === "Escape" || e.code === "KeyP") { if (!e.repeat) closeSettings(); }
    return;
  }
  const d = KEYS[e.code];
  if (d) {
    e.preventDefault();
    if (state === "play") turn(d[0], d[1]);
    else if (!e.repeat && (state === "title" || state === "over" || state === "pause")) action();
    return;
  }
  if (e.code === "Space" || e.code === "Enter") {
    e.preventDefault();
    if (!e.repeat) action();
  } else if (e.code === "KeyP" || e.code === "Escape") {
    if (!e.repeat) togglePause();
  }
});
window.addEventListener("blur", () => { if (state === "play") state = "pause"; });
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") state = "pause"; });

function toView(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

const SWIPE_THRESHOLD = 11; // ultra-sensitive zero-delay threshold in view coords (~4-6px on phone)

canvas.addEventListener("touchmove", e => { e.preventDefault(); }, { passive: false });

canvas.addEventListener("pointerdown", e => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  const p = toView(e);

  if (state === "settings") {
    for (const t of TABS) if (inRect(p, t)) { settingsTab = t.key; return; }
    for (const c of cardsForTab()) {
      if (!inRect(p, c)) continue;
      if (settingsTab === "bg") settings.bg = c.key;
      else if (settingsTab === "skin") settings.skin = c.key;
      else if (settingsTab === "type") settings.type = c.key;
      else settings.control = c.key;
      saveSettings();
      return;
    }
    if (inRect(p, CLOSE_BTN)) closeSettings();
    return;
  }

  // Generous top-right tap target for Settings gear on mobile
  if (p.x >= W - 64 && p.y <= HUD_H + 14 && (state === "title" || state === "play" || state === "pause" || state === "over")) {
    openSettings();
    return;
  }

  if (state !== "play") {
    action();
    return;
  }

  if (canvas.setPointerCapture) {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }

  if (settings.control === "buttons") {
    for (const b of DPAD) {
      if (inRect(p, b)) {
        activeDpad = b.key;
        turn(b.dx, b.dy);
        return;
      }
    }
  } else if (settings.control === "follow") {
    activeFinger = p;
    steerTowardFinger(p);
    return;
  }

  swipe = p;
});

canvas.addEventListener("pointermove", e => {
  if (state !== "play") return;
  const p = toView(e);

  if (settings.control === "follow" && activeFinger) {
    activeFinger = p;
    steerTowardFinger(p);
    return;
  }

  if (!swipe) return;
  const dx = p.x - swipe.x, dy = p.y - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;

  // Fire turn IMMEDIATELY on move (zero lift-up delay) and re-anchor for chained turns
  if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
  else turn(0, dy > 0 ? 1 : -1);
  swipe = p;
});

function clearTouch() {
  swipe = null;
  activeFinger = null;
  activeDpad = null;
}
canvas.addEventListener("pointerup", clearTouch);
canvas.addEventListener("pointercancel", clearTouch);

// ---------- sizing & loop ----------
function resize() {
  const cssW = canvas.clientWidth || W;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const s = cssW / W;
  canvas.width = Math.round(W * s * dpr);
  canvas.height = Math.round(H * s * dpr);
  baseSX = canvas.width / W;
  baseSY = canvas.height / H;
}

function updateFx(dt) {
  if (shake > 0) shake = Math.max(0, shake - dt * 40);
  if (tailGrowT < 1) tailGrowT = Math.min(1, tailGrowT + dt / 0.22);
  if (flash > 0) flash = Math.max(0, flash - dt * 1.5);
  if (banner > 0) banner -= dt;
  if (state === "over") overT += dt;
  for (const p of parts) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.vx *= Math.max(0, 1 - 1.8 * dt);
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const q = popups[i];
    q.life -= dt; q.y -= 40 * dt;
    if (q.life <= 0) popups.splice(i, 1);
  }
  if (state === "play") {
    // timed balls: white balls appear often, black balls start after 3 apples
    whiteT -= dt;
    if (whiteT <= 0) {
      if (!balls.some(b => b.kind === "white")) spawnBall("white");
      whiteT = 6 + Math.random() * 4;
    }
    if (apples >= 3) {
      blackT -= dt;
      if (blackT <= 0) {
        if (!balls.some(b => b.kind === "black")) spawnBall("black");
        blackT = 9 + Math.random() * 5;
      }
    }
    for (let i = balls.length - 1; i >= 0; i--) {
      balls[i].life -= dt;
      if (balls[i].life <= 0) balls.splice(i, 1);
    }
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  layout(dt);
  interval = stepInterval();
  if (state === "play") {
    acc += dt;
    let guard = 0;
    while (acc >= interval && state === "play" && guard++ < 4) {
      acc -= interval;
      tick();
    }
  }
  updateFx(dt);
  render();
  requestAnimationFrame(frame);
}

resize();
window.addEventListener("resize", resize);
reset();
state = "title";
requestAnimationFrame(frame);
})();

