import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

const WIDTH = 640;
const HEIGHT = 420;
const BASE_LEFT = 140;
const BASE_WIDTH = 360;
const MAX_LAYERS = 60;
const MIN_TAP_MS = 60;

function movingParams(random) {
  return {
    speed: 120 + Math.floor(random() * 150),
    direction: random() < 0.5 ? -1 : 1
  };
}

function movingLeft(width, params, elapsedMs) {
  const maxX = Math.max(0, WIDTH - width);
  if (!maxX) return 0;
  const phase = ((params.speed * (elapsedMs / 1000)) % (2 * maxX));
  const offset = phase <= maxX ? phase : (2 * maxX) - phase;
  return params.direction > 0 ? offset : maxX - offset;
}

export function startStackBurger(root, { seed, onGameOver, onScore, isPaused }) {
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const scoreEl = root.querySelector("[data-game-score]");
  const hintEl = root.querySelector("[data-game-hint]");
  const rng = createSeededRandom(seed);

  let towerLeft = BASE_LEFT;
  let towerWidth = BASE_WIDTH;
  let placed = 0;
  let params = movingParams(rng);
  let layerStartedAt = performance.now();
  let pauseStartedAt = null;
  let totalPausedMs = 0;
  let pausedLayerElapsed = 0;
  const gameStartedAt = layerStartedAt;
  const taps = [];
  let finished = false;
  let animationFrame = null;
  const layers = [];

  function syncPauseState() {
    const paused = Boolean(isPaused?.());
    if (paused && pauseStartedAt === null) {
      pauseStartedAt = performance.now();
      pausedLayerElapsed = Math.max(0, pauseStartedAt - layerStartedAt);
    } else if (!paused && pauseStartedAt !== null) {
      const now = performance.now();
      totalPausedMs += Math.max(0, now - pauseStartedAt);
      layerStartedAt = now - pausedLayerElapsed;
      pauseStartedAt = null;
    }
    return paused;
  }

  function draw() {
    if (finished) return;
    const paused = syncPauseState();
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, "#fff8df");
    bg.addColorStop(1, "#f2ddaa");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "#b86d32";
    ctx.fillRect(0, 370, WIDTH, 50);
    ctx.fillStyle = "#7d4727";
    ctx.fillRect(0, 370, WIDTH, 8);

    const visibleLayers = layers.slice(-22);
    const baseOffset = Math.max(0, layers.length - 22);
    if (baseOffset === 0) {
      drawBurgerLayer(ctx, BASE_LEFT, 356, BASE_WIDTH, 12, 0);
    }
    visibleLayers.forEach((layer, idx) => {
      const y = 344 - (idx * 12);
      drawBurgerLayer(ctx, layer.left, y, layer.width, 12, baseOffset + idx + 1);
    });

    const elapsed = paused ? pausedLayerElapsed : Math.max(0, performance.now() - layerStartedAt);
    const x = movingLeft(towerWidth, params, elapsed);
    const y = 344 - (Math.min(placed, 22) * 12);
    drawBurgerLayer(ctx, x, y, towerWidth, 12, placed);

    ctx.fillStyle = "#352418";
    ctx.font = "bold 22px system-ui";
    ctx.fillText("STACK THE BURGER", 22, 35);
    ctx.font = "15px system-ui";
    ctx.fillText(paused ? "PAUSED — Press Resume to continue" : "Tap or press Space to drop layer", 22, 60);
    ctx.font = "bold 18px system-ui";
    ctx.fillText(`${placed} layers`, WIDTH - 130, 35);

    scoreEl.textContent = String(placed);
    animationFrame = requestAnimationFrame(draw);
  }

  function drawBurgerLayer(context, x, y, width, height, index) {
    const colors = ["#f5bd4c", "#4f9b47", "#c94e35", "#f2d36a", "#e9a63c"];
    const color = colors[index % colors.length];
    context.fillStyle = color;
    context.beginPath();
    if (context.roundRect) context.roundRect(x, y, width, height, Math.min(7, height / 2));
    else context.rect(x, y, width, height);
    context.fill();
    context.fillStyle = "rgba(74, 40, 18, .28)";
    context.fillRect(x + 2, y + height - 3, Math.max(0, width - 4), 3);
  }

  function finish(reason) {
    if (finished) return;
    finished = true;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    hintEl.textContent = reason || "Burger stack complete!";
    const activeElapsed = Math.max(1, Math.round(performance.now() - gameStartedAt - totalPausedMs));
    const minElapsed = taps.reduce((acc, t) => acc + t, 0);
    onGameOver({
      taps: taps.slice(),
      elapsed_ms: Math.max(activeElapsed, minElapsed, 1),
      client_score: placed
    });
  }

  function dropLayer() {
    if (finished || syncPauseState()) return;
    const now = performance.now();
    const rawTapTime = Math.max(0, Math.round(now - layerStartedAt));
    if (taps.length >= 1 && rawTapTime < MIN_TAP_MS) return;
    taps.push(rawTapTime);
    const moving = movingLeft(towerWidth, params, rawTapTime);
    const overlapLeft = Math.max(towerLeft, moving);
    const overlapRight = Math.min(towerLeft + towerWidth, moving + towerWidth);
    const overlapWidth = overlapRight - overlapLeft;

    if (overlapWidth < Math.max(6, towerWidth * 0.04)) {
      playTone(180, 0.16, "sawtooth", 0.07);
      finish(`The burger fell! You stacked ${placed} layers.`);
      return;
    }

    layers.push({ left: overlapLeft, width: overlapWidth });
    towerLeft = overlapLeft;
    towerWidth = overlapWidth;
    placed += 1;
    scoreEl.textContent = String(placed);
    onScore?.(placed);
    playTone(440 + Math.min(placed * 14, 420), 0.06, "triangle", 0.06);

    if (placed >= MAX_LAYERS || towerWidth < 8) {
      finish(`Amazing stack! ${placed} layers.`);
      return;
    }

    params = movingParams(rng);
    layerStartedAt = now;
    hintEl.textContent = "Nice! Keep stacking.";
  }

  function onKeyDown(event) {
    if (event.code === "Space" || event.code === "Enter") {
      if (document.activeElement?.tagName === "BUTTON") return;
      event.preventDefault();
      if (!event.repeat) dropLayer();
    }
  }

  canvas.addEventListener("pointerdown", dropLayer);
  window.addEventListener("keydown", onKeyDown);
  draw();

  return () => {
    finished = true;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    canvas.removeEventListener("pointerdown", dropLayer);
    window.removeEventListener("keydown", onKeyDown);
  };
}
