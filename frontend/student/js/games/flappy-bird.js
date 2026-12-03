import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

// Deterministic 60 Hz Flappy Canteen — matches app/services/game_simulators.py verify_flappy_score
const W = 864;
const H = 936;
const GROUND_TOP = 768;
const GAP_CENTER = 384;
const PIPE_SPAWN_X = 940;
const DT = 1.0 / 60.0;
const GRAVITY = 1500.0;
const MAX_VEL = 720.0;
const FLAP_SPEED = -480.0;
const TICK_MS = 1000 / 60;
const MAX_TICKS = 18000;

const TIERS = [
  { name: "EASY", gap: 250.0, scroll: 3.0, interval: 110, range: 150, color: "#7CFF8A" },
  { name: "NORMAL", gap: 200.0, scroll: 4.0, interval: 90, range: 200, color: "#FFD166" },
  { name: "HARD", gap: 170.0, scroll: 5.0, interval: 70, range: 230, color: "#FF6B6B" }
];

function overlap(rx0, rx1, ry0, ry1, x0, x1, y0, y1) {
  return rx0 < x1 && rx1 > x0 && ry0 < y1 && ry1 > y0;
}

function pipeRects(gh) {
  return [
    [-39.0, 39.0, gh, gh + 36.0],
    [-36.0, 36.0, gh + 36.0, gh + 560.0],
    [-39.0, 39.0, -gh - 36.0, -gh],
    [-36.0, 36.0, -gh - 560.0, -gh - 36.0]
  ];
}

export function startFlappyBird(root, { seed, onGameOver, onScore, isPaused }) {
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const rng = createSeededRandom(seed);

  let tierIdx = 0;
  let pipes = [];
  let bx = 160.0;
  let by = 384.0;
  let vy = FLAP_SPEED;
  let spawnTick = 0;
  let scrollX = 0;
  let score = 0;
  let tick = 0;
  let lastFlapTick = -10;
  let wantFlap = false;
  let finished = false;
  let rafId = null;

  const flaps = [];
  let accMs = 0;
  let lastFrameAt = performance.now();
  let activeElapsedMs = 0;

  function spawnPipe() {
    const T = TIERS[tierIdx];
    const offset = Math.floor(rng() * (2 * T.range + 1)) - T.range;
    pipes.push({ x: PIPE_SPAWN_X, y: GAP_CENTER + offset, gh: T.gap / 2.0, scored: false });
  }

  spawnPipe();

  function requestFlap() {
    if (finished || Boolean(isPaused?.())) return;
    wantFlap = true;
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    playTone(185, 0.18, "sawtooth", 0.08);
    draw();
    const minMs = Math.ceil(tick * TICK_MS);
    onGameOver({
      flaps: flaps.slice(),
      total_ticks: Math.max(1, tick),
      elapsed_ms: Math.max(1, Math.round(activeElapsedMs), minMs),
      client_score: score
    });
  }

  function stepTick() {
    if (finished) return;
    tick += 1;
    if (wantFlap) {
      wantFlap = false;
      if (tick - lastFlapTick >= 3) {
        lastFlapTick = tick;
        flaps.push(tick);
        vy = FLAP_SPEED;
        playTone(510, 0.05, "sine", 0.06);
        if (by < 0.0) {
          finish();
          return;
        }
      }
    }

    const T = TIERS[tierIdx];
    scrollX = (scrollX + T.scroll) % 96;
    for (const p of pipes) p.x -= T.scroll;
    spawnTick += 1;
    if (spawnTick >= T.interval) {
      spawnTick = 0;
      spawnPipe();
    }

    vy = Math.min(vy + GRAVITY * DT, MAX_VEL);
    by += vy * DT;

    const rx0 = bx - 26.0;
    const rx1 = bx + 26.0;
    const ry0 = by - 18.0;
    const ry1 = by + 18.0;

    if (ry1 > GROUND_TOP) {
      finish();
      return;
    }

    for (const p of pipes) {
      if (!p.scored && overlap(rx0, rx1, ry0, ry1, p.x + 49.0, p.x + 69.0, p.y - (p.gh - 2.0), p.y + p.gh)) {
        p.scored = true;
        score += 1;
        onScore?.(score);
        playTone(690, 0.07, "triangle", 0.07);
      }
      for (const [x0, x1, y0, y1] of pipeRects(p.gh)) {
        if (overlap(rx0, rx1, ry0, ry1, p.x + x0, p.x + x1, p.y + y0, p.y + y1)) {
          finish();
          return;
        }
      }
    }

    pipes = pipes.filter((p) => p.x > -100.0);
    tierIdx = score < 25 ? 0 : (score < 50 ? 1 : 2);
    if (tick >= MAX_TICKS) finish();
  }

  function drawPipeColumn(x, topY, height, isTop) {
    const grad = ctx.createLinearGradient(x - 36, 0, x + 36, 0);
    grad.addColorStop(0, "#2d8a4e");
    grad.addColorStop(0.4, "#5ad17a");
    grad.addColorStop(1, "#1e6136");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#143d22";
    ctx.lineWidth = 3;
    ctx.fillRect(x - 36, topY, 72, height);
    ctx.strokeRect(x - 36, topY, 72, height);
    const capY = isTop ? topY + height - 36 : topY;
    ctx.fillRect(x - 39, capY, 78, 36);
    ctx.strokeRect(x - 39, capY, 78, 36);
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_TOP);
    sky.addColorStop(0, "#5ec5e8");
    sky.addColorStop(1, "#c8f0f8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND_TOP);

    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 4; i += 1) {
      const cx = 120 + i * 210;
      ctx.beginPath();
      ctx.arc(cx, 180 + (i % 2) * 40, 38, 0, Math.PI * 2);
      ctx.arc(cx + 34, 175 + (i % 2) * 40, 46, 0, Math.PI * 2);
      ctx.arc(cx + 72, 184 + (i % 2) * 40, 34, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of pipes) {
      const upperTop = p.y - p.gh - 560;
      drawPipeColumn(p.x, upperTop, 560, true);
      drawPipeColumn(p.x, p.y + p.gh, 560, false);
    }

    ctx.fillStyle = "#ded895";
    ctx.fillRect(0, GROUND_TOP, W, H - GROUND_TOP);
    ctx.fillStyle = "#5fb846";
    ctx.fillRect(0, GROUND_TOP, W, 24);
    ctx.fillStyle = "#489634";
    for (let gx = -scrollX; gx < W + 48; gx += 48) {
      ctx.fillRect(gx, GROUND_TOP + 6, 22, 12);
    }

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.max(-0.5, Math.min(1.2, (vy * 0.05) * Math.PI / 180)));
    ctx.fillStyle = "#ffd13b";
    ctx.strokeStyle = "#2b2108";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 25, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(10, -5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(12, -5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f26430";
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(30, 4);
    ctx.lineTo(18, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const T = TIERS[tierIdx];
    ctx.fillStyle = T.color;
    ctx.fillRect(18, 18, 126, 32);
    ctx.fillStyle = "#1b1b1b";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(T.name, 81, 39);

    ctx.font = "bold 44px system-ui, sans-serif";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 6;
    ctx.strokeText(`SCORE: ${score}`, W / 2, 54);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`SCORE: ${score}`, W / 2, 54);
    ctx.textAlign = "left";
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min(80, Math.max(0, now - lastFrameAt));
    lastFrameAt = now;
    if (!Boolean(isPaused?.())) {
      accMs += dt;
      activeElapsedMs += dt;
      while (accMs >= TICK_MS && !finished) {
        stepTick();
        accMs -= TICK_MS;
      }
    }
    draw();
    if (!finished) rafId = requestAnimationFrame(loop);
  }

  const onPointer = (e) => {
    e.preventDefault();
    requestFlap();
  };
  const onKeyDown = (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (document.activeElement?.tagName === "BUTTON") return;
      e.preventDefault();
      if (!e.repeat) requestFlap();
    }
  };

  canvas.addEventListener("pointerdown", onPointer, { passive: false });
  window.addEventListener("keydown", onKeyDown, { passive: false });
  rafId = requestAnimationFrame(loop);

  return () => {
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    canvas.removeEventListener("pointerdown", onPointer);
    window.removeEventListener("keydown", onKeyDown);
  };
}
