import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

// Deterministic 60 Hz Chrome Dino Runner — matches app/services/game_simulators.py verify_dino_score
const W = 600;
const H = 160;
const GROUND_Y = 130;
const BASE_SPEED = 6.0;
const MAX_SPEED = 13.5;
const ACCEL = 0.001;
const JUMP_VY = -11.8;
const GRAVITY = 0.66;
const FAST_DROP_MULT = 2.8;
const TICK_MS = 1000 / 60;
const MAX_TICKS = 18000;

const SPRITES = {
  run1: [
    "..........########..", ".........##########.", ".........##.#######.", ".........##########.",
    ".........##########.", ".........#####......", ".........########...", "#.......######......",
    "#......########.....", "##....###########...", "###..##########.#...", "###############.....",
    ".#############......", "..###########.......", "...#########........", "....#######.........",
    ".....##..##.........", ".....#....##........", ".....##.............", "...................."
  ],
  run2: [
    "..........########..", ".........##########.", ".........##.#######.", ".........##########.",
    ".........##########.", ".........#####......", ".........########...", "#.......######......",
    "#......########.....", "##....###########...", "###..##########.#...", "###############.....",
    ".#############......", "..###########.......", "...#########........", "....#######.........",
    ".....##..##.........", "......##..#.........", "..........##........", "...................."
  ],
  duck: [
    "..................########", ".................#########", "#................##.######",
    "##....####################", "###..#####################", "##########################",
    ".################..#####..", "..##############....######", "...############...........",
    "....##....##..............", "....#......##.............", "....##....................",
    ".........................."
  ],
  ptero1: [
    ".......##.............", "......###.............", ".....#####............", "....#######...........",
    "...#########..........", "..##########..........", "#####.#######.........", "..#################...",
    "....#################.", "......############....", "........#######.......", "......................"
  ],
  ptero2: [
    "....###...............", "..######..............", "#####.#####...........", "..#################...",
    "....#################.", "......############....", "........#######.......", "........######........",
    ".........#####........", ".........####.........", "..........###.........", "......................"
  ]
};

function drawMatrix(ctx, rows, x, y, scale, color) {
  ctx.fillStyle = color;
  const rx = Math.round(x);
  const ry = Math.round(y);
  for (let r = 0; r < rows.length; r += 1) {
    const line = rows[r];
    for (let c = 0; c < line.length; c += 1) {
      if (line[c] === "#") ctx.fillRect(rx + c * scale, ry + r * scale, scale, scale);
    }
  }
}

function dinoBoxes(dy, ducking, onGround) {
  if (ducking && onGround) return [[48.0, GROUND_Y - 22.0, 44.0, 18.0]];
  return [
    [64.0, dy + 2.0, 16.0, 14.0],
    [50.0, dy + 14.0, 22.0, 16.0],
    [54.0, dy + 30.0, 14.0, 8.0]
  ];
}

function obsBox(obs) {
  if (obs.type === "ptero") return [obs.x + 10.0, obs.y + 8.0, 26.0, 14.0];
  return [obs.x + 4.0, obs.y + 4.0, obs.w - 8.0, obs.h - 6.0];
}

function boxesOverlap(a, b) {
  return a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
}

export function startDinoRunner(root, { seed, onGameOver, onScore, isPaused }) {
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const jumpBtn = root.querySelector("[data-dino-jump]");
  const duckBtn = root.querySelector("[data-dino-duck]");
  const rng = createSeededRandom(seed);

  let speed = BASE_SPEED;
  let distance = 0.0;
  let score = 0;
  let lastMilestone = 0;
  let dy = GROUND_Y - 40.0;
  let vy = 0.0;
  let onGround = true;
  let ducking = false;
  let fastDrop = false;
  let obstacles = [];
  let nextGap = 260.0;
  let tick = 0;
  let finished = false;
  let rafId = null;

  const events = [];
  const pendingCodes = [];
  let accMs = 0;
  let lastFrameAt = performance.now();
  let activeElapsedMs = 0;

  function queueCode(code) {
    if (finished || Boolean(isPaused?.())) return;
    if (pendingCodes.length < 4) pendingCodes.push(code);
  }

  function spawnObstacle() {
    const canPtero = score >= 300;
    const roll = rng();
    if (canPtero && roll < 0.24) {
      const heights = [100.0, 78.0, 54.0];
      const hy = heights[Math.min(2, Math.floor(rng() * 3.0))];
      const spdOff = rng() < 0.5 ? 0.8 : -0.6;
      obstacles.push({ type: "ptero", x: W + 20.0, y: hy, w: 44.0, h: 32.0, spd: spdOff });
    } else {
      const isLarge = rng() < 0.52;
      const maxCnt = speed > 8.5 ? 3 : 2;
      const cnt = 1 + Math.min(maxCnt - 1, Math.floor(rng() * maxCnt));
      const uw = isLarge ? 24.0 : 16.0;
      const uh = isLarge ? 48.0 : 34.0;
      obstacles.push({
        type: "cactus",
        cnt,
        uw,
        x: W + 20.0,
        y: GROUND_Y - uh,
        w: uw * cnt - (cnt - 1) * 2.0,
        h: uh,
        spd: 0.0
      });
    }
    const minGap = Math.max(175.0, speed * 26.0);
    const frac = Math.floor(rng() * 1000.0) / 1000.0;
    nextGap = minGap + frac * (minGap * 0.75);
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    playTone(170, 0.18, "sawtooth", 0.08);
    draw();
    const minMs = Math.ceil(tick * TICK_MS);
    onGameOver({
      events: events.slice(),
      total_ticks: Math.max(1, tick),
      elapsed_ms: Math.max(1, Math.round(activeElapsedMs), minMs),
      client_score: score
    });
  }

  function stepTick() {
    if (finished) return;
    tick += 1;
    const codes = pendingCodes.splice(0, 4);
    for (const code of codes) {
      events.push([tick, code]);
      if (code === 1) {
        if (onGround) {
          vy = JUMP_VY;
          onGround = false;
          ducking = false;
          fastDrop = false;
          playTone(540, 0.06, "square", 0.05);
        }
      } else if (code === 2) {
        if (vy < -5.2) vy = -5.2;
      } else if (code === 3) {
        if (onGround) ducking = true;
        else {
          fastDrop = true;
          if (vy < 4.0) vy = 4.0;
        }
      } else if (code === 4) {
        ducking = false;
        fastDrop = false;
      }
    }

    if (speed < MAX_SPEED) speed = Math.min(MAX_SPEED, speed + ACCEL);
    distance += speed;
    const nextScore = Math.floor(distance * 0.025);
    if (nextScore !== score) {
      score = nextScore;
      onScore?.(score);
      if (Math.floor(score / 100) > lastMilestone) {
        lastMilestone = Math.floor(score / 100);
        playTone(780, 0.09, "triangle", 0.07);
      }
    }

    if (!onGround) {
      const g = fastDrop ? GRAVITY * FAST_DROP_MULT : GRAVITY;
      vy += g;
      dy += vy;
      if (dy >= GROUND_Y - 40.0) {
        dy = GROUND_Y - 40.0;
        vy = 0.0;
        onGround = true;
        fastDrop = false;
      }
    }

    if (!obstacles.length || (W - obstacles[obstacles.length - 1].x) >= nextGap) {
      spawnObstacle();
    }

    for (const obs of obstacles) obs.x -= (speed + obs.spd);
    obstacles = obstacles.filter((obs) => obs.x + obs.w > -40.0);

    const dBoxes = dinoBoxes(dy, ducking, onGround);
    for (const obs of obstacles) {
      const oBox = obsBox(obs);
      for (const dBox of dBoxes) {
        if (boxesOverlap(dBox, oBox)) {
          finish();
          return;
        }
      }
    }

    if (tick >= MAX_TICKS) finish();
  }

  function draw() {
    const night = Math.floor(score / 700) % 2 === 1;
    ctx.fillStyle = night ? "#171b19" : "#f7f7f2";
    ctx.fillRect(0, 0, W, H);
    const fg = night ? "#e4ece7" : "#2f3c35";

    ctx.strokeStyle = fg;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(W, GROUND_Y);
    ctx.stroke();

    for (let i = 0; i < 16; i += 1) {
      const gx = ((i * 42) - Math.floor(distance) % 42 + W) % W;
      ctx.fillStyle = night ? "#4a5a52" : "#b5beb8";
      ctx.fillRect(gx, GROUND_Y + 6 + (i % 3) * 3, 8, 2);
    }

    for (const obs of obstacles) {
      if (obs.type === "ptero") {
        const frame = Math.floor(tick / 10) % 2 === 0 ? SPRITES.ptero1 : SPRITES.ptero2;
        drawMatrix(ctx, frame, obs.x, obs.y, 2, "#c84b31");
      } else {
        ctx.fillStyle = night ? "#6fd19f" : "#1f5f46";
        const count = obs.cnt || 1;
        const unitW = obs.uw || obs.w;
        for (let c = 0; c < count; c += 1) {
          const cx = Math.round(obs.x + c * (unitW - 2));
          ctx.fillRect(cx + Math.floor(unitW * 0.32), obs.y, Math.ceil(unitW * 0.36), obs.h);
          ctx.fillRect(cx, obs.y + Math.floor(obs.h * 0.28), Math.ceil(unitW * 0.25), Math.floor(obs.h * 0.34));
          ctx.fillRect(cx + Math.floor(unitW * 0.72), obs.y + Math.floor(obs.h * 0.2), Math.ceil(unitW * 0.26), Math.floor(obs.h * 0.34));
          ctx.fillRect(cx, obs.y + Math.floor(obs.h * 0.54), unitW, 5);
        }
      }
    }

    if (ducking && onGround) {
      drawMatrix(ctx, SPRITES.duck, 44, GROUND_Y - 26, 2, fg);
    } else {
      const sprite = Math.floor(tick / 6) % 2 === 0 ? SPRITES.run1 : SPRITES.run2;
      drawMatrix(ctx, sprite, 44, dy, 2, fg);
    }

    ctx.fillStyle = fg;
    ctx.font = "bold 15px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(score).padStart(5, "0"), W - 18, 24);
    ctx.textAlign = "left";
    if (Boolean(isPaused?.()) && !finished) {
      ctx.fillText("PAUSED", 18, 24);
    }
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

  const onKeyDown = (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (document.activeElement?.tagName === "BUTTON") return;
      e.preventDefault();
      if (!e.repeat) queueCode(1);
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      if (!e.repeat) queueCode(3);
    }
  };
  const onKeyUp = (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") queueCode(2);
    else if (e.code === "ArrowDown" || e.code === "KeyS") queueCode(4);
  };
  const onCanvasDown = (e) => { e.preventDefault(); queueCode(1); };
  const onCanvasUp = () => queueCode(2);
  const onJumpDown = (e) => { e.preventDefault(); queueCode(1); };
  const onJumpUp = () => queueCode(2);
  const onDuckDown = (e) => { e.preventDefault(); queueCode(3); };
  const onDuckUp = () => queueCode(4);

  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("pointerdown", onCanvasDown, { passive: false });
  canvas.addEventListener("pointerup", onCanvasUp);
  jumpBtn?.addEventListener("pointerdown", onJumpDown, { passive: false });
  jumpBtn?.addEventListener("pointerup", onJumpUp);
  duckBtn?.addEventListener("pointerdown", onDuckDown, { passive: false });
  duckBtn?.addEventListener("pointerup", onDuckUp);
  duckBtn?.addEventListener("pointercancel", onDuckUp);

  rafId = requestAnimationFrame(loop);

  return () => {
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    canvas.removeEventListener("pointerdown", onCanvasDown);
    canvas.removeEventListener("pointerup", onCanvasUp);
    jumpBtn?.removeEventListener("pointerdown", onJumpDown);
    jumpBtn?.removeEventListener("pointerup", onJumpUp);
    duckBtn?.removeEventListener("pointerdown", onDuckDown);
    duckBtn?.removeEventListener("pointerup", onDuckUp);
    duckBtn?.removeEventListener("pointercancel", onDuckUp);
  };
}
