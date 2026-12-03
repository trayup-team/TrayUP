import { createSeededRandom } from "./seeded-rng.js";
import { playTone } from "./sound.js";

// Deterministic 60 Hz Hopy Cyber Jumper — matches app/services/game_simulators.py verify_hopy_score
const W = 540;
const H = 720;
const DT = 1.0 / 60.0;
const START_Y = 440.0;
const HALF_W = 24.0;
const LEFT_LIMIT = 85.0;
const RIGHT_LIMIT = 455.0;
const TICK_MS = 1000 / 60;
const MAX_TICKS = 18000;

const PLAT_NORMAL = 0;
const PLAT_MOVING = 1;
const PLAT_CRUMBLE = 2;
const PLAT_RAINBOW = 3;
const PLAT_THORN = 4;
const PLAT_MEME = 5;

const BIOMES = [
  { name: "Obsidian Void", bg: "#08090c", accent: "#6366f1" },
  { name: "Midnight Slate", bg: "#0a0d14", accent: "#2dd4bf" },
  { name: "Emerald Horizon", bg: "#06120e", accent: "#10b981" },
  { name: "Twilight Violet", bg: "#0f0a1c", accent: "#a855f7" },
  { name: "Celestial Supernova", bg: "#05050a", accent: "#38bdf8" }
];

function triWave(phase) {
  const p = ((phase % 4.0) + 4.0) % 4.0;
  if (p < 1.0) return p;
  if (p < 3.0) return 2.0 - p;
  return p - 4.0;
}

function randIntRange(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function startHopyJumper(root, { seed, onGameOver, onScore, isPaused }) {
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const leftBtn = root.querySelector("[data-hopy-left]");
  const rightBtn = root.querySelector("[data-hopy-right]");
  const rng = createSeededRandom(seed);

  let rx = 270.0;
  let ry = START_Y;
  let vy = -960.0;
  let camY = 360.0;
  let score = 0;
  let highestY = 540.0;
  let lastX = 270.0;
  let platCount = 0;
  let platforms = [
    { x: 270.0, y: 540.0, hw: 80.0, type: PLAT_NORMAL, spd: 0.0, dir: 1.0, broken: false }
  ];

  function pickPlatType(curScore) {
    if (platCount <= 3) return PLAT_NORMAL;
    if (platCount === 4) return PLAT_MOVING;
    const diff = Math.min(1.0, Math.max(0.0, curScore / 1000.0));
    const r = rng();
    const movingC = 0.18 + diff * 0.04;
    const crumbleC = 0.10 + diff * 0.03;
    const rainbowC = 0.16;
    const thornC = curScore >= 500 ? (0.18 + diff * 0.07) : (curScore >= 300 ? 0.07 : 0.02);
    const memeC = 0.05;
    if (r < movingC) return PLAT_MOVING;
    if (r < movingC + crumbleC) return PLAT_CRUMBLE;
    if (r < movingC + crumbleC + rainbowC) return PLAT_RAINBOW;
    if (r < movingC + crumbleC + rainbowC + thornC) return PLAT_THORN;
    if (r < movingC + crumbleC + rainbowC + thornC + memeC) return PLAT_MEME;
    return PLAT_NORMAL;
  }

  function spawnNext(curScore) {
    platCount += 1;
    const ptype = pickPlatType(curScore);
    let gap;
    if (ptype === PLAT_CRUMBLE) gap = randIntRange(rng, 90, 120);
    else if (ptype === PLAT_RAINBOW) gap = randIntRange(rng, 115, 140);
    else gap = randIntRange(rng, 100, 142);
    highestY -= gap;

    const proll = rng();
    let sx;
    if (proll < 0.48) {
      sx = lastX < 270.0 ? randIntRange(rng, 310, 450) : randIntRange(rng, 90, 230);
    } else if (proll < 0.70) {
      sx = lastX < 270.0 ? randIntRange(rng, 410, 455) : randIntRange(rng, 85, 130);
    } else {
      sx = randIntRange(rng, 195, 345);
    }

    const spd = randIntRange(rng, 95, 145);
    const mdir = rng() < 0.5 ? 1.0 : -1.0;

    if (ptype === PLAT_THORN) {
      const safeType = rng() < 0.35 ? PLAT_MOVING : PLAT_NORMAL;
      platforms.push({
        x: sx,
        y: highestY,
        hw: 52.0,
        type: safeType,
        spd: safeType === PLAT_MOVING ? spd : 0.0,
        dir: mdir,
        broken: false
      });
      let tx = sx < 270.0 ? randIntRange(rng, 340, 450) : randIntRange(rng, 90, 200);
      if (Math.abs(tx - sx) < 140.0) tx = sx < 270.0 ? 390.0 : 150.0;
      const thornMoving = curScore >= 500 && rng() < 0.45;
      platforms.push({
        x: tx,
        y: highestY,
        hw: 44.0,
        type: PLAT_THORN,
        spd: thornMoving ? 100.0 : 0.0,
        dir: -mdir,
        broken: false
      });
    } else {
      platforms.push({
        x: sx,
        y: highestY,
        hw: 52.0,
        type: ptype,
        spd: ptype === PLAT_MOVING ? spd : 0.0,
        dir: mdir,
        broken: false
      });
    }
    lastX = sx;
  }

  for (let i = 0; i < 12; i += 1) spawnNext(0);

  const steers = [];
  let keyLeft = false;
  let keyRight = false;
  let touchLeft = false;
  let touchRight = false;
  let activeSteer = 0;
  let tick = 0;
  let lastBounceTick = -100;
  let drunkUntil = -1;
  let drunkWarnUntil = -1;
  let reachedDrunk = false;
  let invertUntil = -1;
  let invertWarnUntil = -1;
  let reachedInvert = false;
  let drunkPhase = 0.0;
  let memeBanner = "";
  let memeBannerUntil = -1;
  let finished = false;
  let rafId = null;

  let accMs = 0;
  let lastFrameAt = performance.now();
  let activeElapsedMs = 0;

  function desiredSteer() {
    let dir = 0;
    if (keyLeft || touchLeft) dir -= 1;
    if (keyRight || touchRight) dir += 1;
    return dir;
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    playTone(165, 0.2, "sawtooth", 0.08);
    draw();
    const minMs = Math.ceil(tick * TICK_MS);
    onGameOver({
      steers: steers.slice(),
      total_ticks: Math.max(1, tick),
      elapsed_ms: Math.max(1, Math.round(activeElapsedMs), minMs),
      client_score: score
    });
  }

  function stepTick() {
    if (finished) return;
    tick += 1;
    const nextDir = desiredSteer();
    if (nextDir !== activeSteer) {
      activeSteer = nextDir;
      steers.push([tick, activeSteer]);
    }

    if (drunkWarnUntil === tick) drunkUntil = tick + 480;
    if (invertWarnUntil === tick) invertUntil = tick + 300;

    const isDrunk = tick < drunkUntil;
    const isInverted = tick < invertUntil;

    const diff = Math.min(1.0, Math.max(0.0, score / 1000.0));
    const effG = 1550.0 + diff * 280.0;
    const effSteer = 460.0 + diff * 110.0;

    vy += effG * DT;
    const invertMult = isInverted ? -1.0 : 1.0;
    let vx = activeSteer * invertMult * effSteer;
    if (isDrunk) {
      drunkPhase += DT * 2.0;
      vx += triWave(drunkPhase) * 90.0;
    }

    const wasFalling = vy >= -20.0;
    rx += vx * DT;
    ry += vy * DT;

    if (rx <= -HALF_W) rx = W + HALF_W;
    else if (rx >= W + HALF_W) rx = -HALF_W;

    for (const p of platforms) {
      if (!p.broken && p.spd > 0.0) {
        p.x += p.dir * p.spd * DT;
        if (p.x <= LEFT_LIMIT) { p.x = LEFT_LIMIT; p.dir = 1.0; }
        else if (p.x >= RIGHT_LIMIT) { p.x = RIGHT_LIMIT; p.dir = -1.0; }
      }
    }

    if (wasFalling) {
      for (const p of platforms) {
        if (p.broken) continue;
        if (Math.abs(rx - p.x) <= p.hw + 16.0 && ry >= (p.y - 30.0) && ry <= (p.y + 14.0)) {
          if (p.type === PLAT_THORN) {
            finish();
            return;
          }
          if (tick - lastBounceTick >= 6) {
            lastBounceTick = tick;
            ry = p.y - 28.0;
            let baseV = -960.0 - diff * 85.0;
            if (isDrunk) baseV *= 1.10;
            const mult = p.type === PLAT_RAINBOW ? 1.5 : 1.0;
            vy = baseV * mult;
            playTone(p.type === PLAT_RAINBOW ? 820 : 490, 0.07, "triangle", 0.06);
            if (p.type === PLAT_CRUMBLE) p.broken = true;
            if (p.type === PLAT_MEME) {
              memeBanner = "TURBO CHAI BOOST!";
              memeBannerUntil = tick + 90;
            }
          }
          break;
        }
      }
    }

    if (ry < camY) camY = ry;

    const curHeight = Math.floor(Math.max(0.0, (START_Y - ry) / 10.0));
    if (curHeight > score) {
      score = curHeight;
      onScore?.(score);
      if (score >= 500 && !reachedDrunk) {
        reachedDrunk = true;
        drunkWarnUntil = tick + 180;
      }
      if (score >= 700 && !reachedInvert) {
        reachedInvert = true;
        invertWarnUntil = tick + 180;
      }
    }

    while (highestY > (camY - 360.0) - 750.0) {
      spawnNext(score);
    }

    const cutoffY = camY + 360.0 + 160.0;
    platforms = platforms.filter((p) => p.y <= cutoffY);

    if (ry > camY + 375.0 || tick >= MAX_TICKS) {
      finish();
    }
  }

  function platColor(type) {
    if (type === PLAT_MOVING) return "#34d399";
    if (type === PLAT_CRUMBLE) return "#a8a29e";
    if (type === PLAT_RAINBOW) return "#818cf8";
    if (type === PLAT_THORN) return "#f43f5e";
    if (type === PLAT_MEME) return "#fbbf24";
    return "#f8fafc";
  }

  function draw() {
    const biomeIdx = Math.min(BIOMES.length - 1, Math.floor(score / 250));
    const biome = BIOMES[biomeIdx];
    ctx.fillStyle = biome.bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let s = 0; s < 24; s += 1) {
      const sx = (s * 73) % W;
      const sy = (((s * 97) - Math.floor(camY * 0.25)) % H + H) % H;
      ctx.fillRect(sx, sy, 2, 2);
    }

    const offsetY = 360.0 - camY;
    for (const p of platforms) {
      if (p.broken) continue;
      const py = p.y + offsetY;
      if (py < -30 || py > H + 30) continue;
      ctx.fillStyle = platColor(p.type);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(p.x - p.hw, py - 8, p.hw * 2, 16, 8);
      else ctx.rect(p.x - p.hw, py - 8, p.hw * 2, 16);
      ctx.fill();

      if (p.type === PLAT_THORN) {
        ctx.fillStyle = "#ffe4e6";
        for (let sp = -p.hw + 8; sp <= p.hw - 8; sp += 14) {
          ctx.beginPath();
          ctx.moveTo(p.x + sp - 5, py - 8);
          ctx.lineTo(p.x + sp, py - 18);
          ctx.lineTo(p.x + sp + 5, py - 8);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    const drawRobotY = ry + offsetY;
    if (vy < -140) {
      ctx.fillStyle = "#fb923c";
      ctx.beginPath();
      ctx.moveTo(rx - 9, drawRobotY + 20);
      ctx.lineTo(rx, drawRobotY + 34);
      ctx.lineTo(rx + 9, drawRobotY + 20);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = biome.accent;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(rx - 18, drawRobotY - 22, 36, 40, 10);
    else ctx.rect(rx - 18, drawRobotY - 22, 36, 40);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(rx - 12, drawRobotY - 14, 24, 12);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(rx - 8, drawRobotY - 11, 5, 6);
    ctx.fillRect(rx + 3, drawRobotY - 11, 5, 6);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px system-ui, sans-serif";
    ctx.fillText(`HOPY · ${score}`, 18, 34);
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(biome.name, 18, 54);

    ctx.textAlign = "center";
    if (tick < drunkWarnUntil && drunkWarnUntil > 0) {
      ctx.fillStyle = "#fde047";
      ctx.fillText("WARNING: WOBBLE BOOST INCOMING!", W / 2, 82);
    } else if (tick < drunkUntil) {
      ctx.fillStyle = "#4ade80";
      ctx.fillText("WOBBLE BOOST ACTIVE (+10% JUMP)", W / 2, 82);
    } else if (tick < invertWarnUntil && invertWarnUntil > 0) {
      ctx.fillStyle = "#fb7185";
      ctx.fillText("WARNING: INVERTED CONTROLS IN 3s!", W / 2, 82);
    } else if (tick < invertUntil) {
      ctx.fillStyle = "#f43f5e";
      ctx.fillText("CONTROLS INVERTED!", W / 2, 82);
    } else if (tick < memeBannerUntil) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillText(memeBanner, W / 2, 82);
    }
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

  const onKeyDown = (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") { e.preventDefault(); keyLeft = true; }
    else if (e.code === "ArrowRight" || e.code === "KeyD") { e.preventDefault(); keyRight = true; }
  };
  const onKeyUp = (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keyLeft = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keyRight = false;
  };
  const onCanvasDown = (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (W / Math.max(1, rect.width));
    touchLeft = x < W / 2;
    touchRight = x >= W / 2;
  };
  const onCanvasUp = () => { touchLeft = false; touchRight = false; };
  const onLeftDown = (e) => { e.preventDefault(); touchLeft = true; };
  const onLeftUp = () => { touchLeft = false; };
  const onRightDown = (e) => { e.preventDefault(); touchRight = true; };
  const onRightUp = () => { touchRight = false; };

  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("pointerdown", onCanvasDown, { passive: false });
  canvas.addEventListener("pointerup", onCanvasUp);
  canvas.addEventListener("pointercancel", onCanvasUp);
  leftBtn?.addEventListener("pointerdown", onLeftDown, { passive: false });
  leftBtn?.addEventListener("pointerup", onLeftUp);
  leftBtn?.addEventListener("pointercancel", onLeftUp);
  rightBtn?.addEventListener("pointerdown", onRightDown, { passive: false });
  rightBtn?.addEventListener("pointerup", onRightUp);
  rightBtn?.addEventListener("pointercancel", onRightUp);

  rafId = requestAnimationFrame(loop);

  return () => {
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    canvas.removeEventListener("pointerdown", onCanvasDown);
    canvas.removeEventListener("pointerup", onCanvasUp);
    canvas.removeEventListener("pointercancel", onCanvasUp);
    leftBtn?.removeEventListener("pointerdown", onLeftDown);
    leftBtn?.removeEventListener("pointerup", onLeftUp);
    leftBtn?.removeEventListener("pointercancel", onLeftUp);
    rightBtn?.removeEventListener("pointerdown", onRightDown);
    rightBtn?.removeEventListener("pointerup", onRightUp);
    rightBtn?.removeEventListener("pointercancel", onRightUp);
  };
}
