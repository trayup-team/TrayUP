import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

// Deterministic Grid Campus Snake — matches app/services/game_simulators.py verify_snake_score
const COLS = 24;
const ROWS = 16;
const CELL = 28;
const W = COLS * CELL;
const H = ROWS * CELL;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // UP, RIGHT, DOWN, LEFT
const MAX_TICKS = 3600;

function spawnApple(rng, snake) {
  const occupied = new Set(snake.map(([x, y]) => `${x},${y}`));
  const free = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (!occupied.has(`${x},${y}`)) free.push([x, y]);
    }
  }
  if (!free.length) return null;
  const idx = Math.floor(rng() * free.length);
  return free[Math.min(free.length - 1, idx)];
}

export function startSnakeGame(root, { seed, onGameOver, onScore, isPaused }) {
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const rng = createSeededRandom(seed);

  const snake = [[8, 8], [7, 8], [6, 8], [5, 8]];
  let curDir = 1;
  let queuedDir = null;
  let apple = spawnApple(rng, snake);
  let score = 0;
  let tick = 0;
  let finished = false;
  let rafId = null;

  const turns = [];
  let accMs = 0;
  let lastFrameAt = performance.now();
  let activeElapsedMs = 0;

  function queueDirection(dir) {
    if (finished || Boolean(isPaused?.())) return;
    if (dir < 0 || dir > 3) return;
    const basis = queuedDir !== null ? queuedDir : curDir;
    if ((dir + 2) % 4 !== basis) queuedDir = dir;
  }

  function stepMsFor(s) {
    return Math.max(65, 135 - s * 3);
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    playTone(175, 0.18, "sawtooth", 0.08);
    draw();
    onGameOver({
      turns: turns.slice(),
      total_ticks: Math.max(1, tick),
      elapsed_ms: Math.max(1, Math.round(activeElapsedMs)),
      client_score: score
    });
  }

  function stepTick() {
    if (finished) return;
    tick += 1;
    if (queuedDir !== null && queuedDir !== curDir && (queuedDir + 2) % 4 !== curDir) {
      curDir = queuedDir;
      turns.push([tick, curDir]);
    }
    queuedDir = null;

    const [dx, dy] = DIRS[curDir];
    const nx = snake[0][0] + dx;
    const ny = snake[0][1] + dy;
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      finish();
      return;
    }

    const ate = apple !== null && nx === apple[0] && ny === apple[1];
    const limit = ate ? snake.length : snake.length - 1;
    for (let i = 0; i < limit; i += 1) {
      if (snake[i][0] === nx && snake[i][1] === ny) {
        finish();
        return;
      }
    }

    snake.unshift([nx, ny]);
    if (ate) {
      score += 1;
      onScore?.(score);
      playTone(620 + Math.min(score * 12, 300), 0.07, "triangle", 0.07);
      apple = spawnApple(rng, snake);
      if (apple === null) {
        finish();
        return;
      }
    } else {
      snake.pop();
    }

    if (tick >= MAX_TICKS) finish();
  }

  function draw() {
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#3da65c" : "#359852";
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    if (apple) {
      const ax = apple[0] * CELL + CELL / 2;
      const ay = apple[1] * CELL + CELL / 2;
      ctx.fillStyle = "#e63946";
      ctx.beginPath();
      ctx.arc(ax, ay + 1, CELL * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a8e6cf";
      ctx.fillRect(ax - 1, ay - CELL * 0.42, 4, 5);
    }

    for (let i = snake.length - 1; i >= 0; i -= 1) {
      const [sx, sy] = snake[i];
      const t = i / Math.max(1, snake.length - 1);
      const r = Math.round(140 * (1 - t) + 24 * t);
      const g = Math.round(240 * (1 - t) + 115 * t);
      const b = Math.round(165 * (1 - t) + 58 * t);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.strokeStyle = "#0b361c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(sx * CELL + 2, sy * CELL + 2, CELL - 4, CELL - 4, 7);
      else ctx.rect(sx * CELL + 2, sy * CELL + 2, CELL - 4, CELL - 4);
      ctx.fill();
      ctx.stroke();

      if (i === 0) {
        ctx.fillStyle = "#0b1f13";
        ctx.beginPath();
        ctx.arc(sx * CELL + 10, sy * CELL + 10, 2.6, 0, Math.PI * 2);
        ctx.arc(sx * CELL + 18, sy * CELL + 10, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (Boolean(isPaused?.()) && !finished) {
      ctx.fillStyle = "rgba(10, 28, 18, 0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED", W / 2, H / 2);
      ctx.textAlign = "left";
    }
  }

  function loop(now) {
    if (finished) return;
    const dt = Math.min(90, Math.max(0, now - lastFrameAt));
    lastFrameAt = now;
    if (!Boolean(isPaused?.())) {
      accMs += dt;
      activeElapsedMs += dt;
      let stepMs = stepMsFor(score);
      while (accMs >= stepMs && !finished) {
        accMs -= stepMs;
        stepTick();
        stepMs = stepMsFor(score);
      }
    }
    draw();
    if (!finished) rafId = requestAnimationFrame(loop);
  }

  const onKeyDown = (e) => {
    const map = {
      ArrowUp: 0, KeyW: 0,
      ArrowRight: 1, KeyD: 1,
      ArrowDown: 2, KeyS: 2,
      ArrowLeft: 3, KeyA: 3
    };
    if (map[e.code] !== undefined) {
      e.preventDefault();
      queueDirection(map[e.code]);
    }
  };

  let touchStart = null;
  const onPointerDown = (e) => {
    touchStart = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e) => {
    if (!touchStart) return;
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDirection(dx > 0 ? 1 : 3);
    else queueDirection(dy > 0 ? 2 : 0);
  };

  const dpadButtons = Array.from(root.querySelectorAll("[data-snake-dir]"));
  const onDpad = (e) => {
    e.preventDefault();
    const btn = e.currentTarget;
    queueDirection(Number(btn.dataset.snakeDir));
  };

  window.addEventListener("keydown", onKeyDown, { passive: false });
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  dpadButtons.forEach((btn) => btn.addEventListener("pointerdown", onDpad, { passive: false }));

  rafId = requestAnimationFrame(loop);

  return () => {
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    dpadButtons.forEach((btn) => btn.removeEventListener("pointerdown", onDpad));
  };
}
