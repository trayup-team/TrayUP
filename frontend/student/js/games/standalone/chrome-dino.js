/* Client-side script for TrayUP student (chrome dino). */

(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: true });

  // Logical dimensions identical to Chrome Runner
  const W = 600;
  const H = 150;
  const GROUND_Y = 127;
  const FPS = 60;

  // ---------------------------------------------------------------------------
  // Web Audio Synthesizer (Authentic Chrome Dino Sounds)
  // ---------------------------------------------------------------------------
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playBeep(freq, duration, type = 'square', gainVal = 0.08, delay = 0) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const SFX = {
    jump() {
      ensureAudio();
      playBeep(520, 0.06, 'square', 0.06, 0);
      playBeep(680, 0.07, 'square', 0.05, 0.04);
    },
    score() {
      ensureAudio();
      playBeep(880, 0.08, 'square', 0.06, 0);
      playBeep(1174, 0.14, 'square', 0.06, 0.09);
    },
    hit() {
      ensureAudio();
      playBeep(180, 0.12, 'sawtooth', 0.08, 0);
      playBeep(120, 0.18, 'square', 0.07, 0.08);
    },
    snap() {
      ensureAudio();
      playBeep(320, 0.045, 'sawtooth', 0.055, 0);
      playBeep(640, 0.055, 'square', 0.045, 0.035);
    }
  };

  // ---------------------------------------------------------------------------
  // Pixel-Art Sprite Matrices (2x scaled to match Chrome's crisp pixel look)
  // ---------------------------------------------------------------------------
  const SPRITES = {
    // 20x22 logical pixels (rendered at 2px = 40x44)
    dinoIdle: [
      '..........########..',
      '.........##########.',
      '.........##.#######.',
      '.........##########.',
      '.........##########.',
      '.........#####......',
      '.........########...',
      '#.......######......',
      '#......########.....',
      '##....###########...',
      '###..##########.#...',
      '###############.....',
      '.#############......',
      '..###########.......',
      '...#########........',
      '....#######.........',
      '.....##..##.........',
      '.....##...#.........',
      '.....#....#.........',
      '.....##...##........'
    ],
    dinoBlink: [
      '..........########..',
      '.........##########.',
      '.........##########.',
      '.........##########.',
      '.........##########.',
      '.........#####......',
      '.........########...',
      '#.......######......',
      '#......########.....',
      '##....###########...',
      '###..##########.#...',
      '###############.....',
      '.#############......',
      '..###########.......',
      '...#########........',
      '....#######.........',
      '.....##..##.........',
      '.....##...#.........',
      '.....#....#.........',
      '.....##...##........'
    ],
    dinoRun1: [
      '..........########..',
      '.........##########.',
      '.........##.#######.',
      '.........##########.',
      '.........##########.',
      '.........#####......',
      '.........########...',
      '#.......######......',
      '#......########.....',
      '##....###########...',
      '###..##########.#...',
      '###############.....',
      '.#############......',
      '..###########.......',
      '...#########........',
      '....#######.........',
      '.....##..##.........',
      '.....#....##........',
      '.....##.............',
      '....................'
    ],
    dinoRun2: [
      '..........########..',
      '.........##########.',
      '.........##.#######.',
      '.........##########.',
      '.........##########.',
      '.........#####......',
      '.........########...',
      '#.......######......',
      '#......########.....',
      '##....###########...',
      '###..##########.#...',
      '###############.....',
      '.#############......',
      '..###########.......',
      '...#########........',
      '....#######.........',
      '.....##..##.........',
      '......##..#.........',
      '..........##........',
      '....................'
    ],
    dinoDead: [
      '..........########..',
      '.........#...######.',
      '.........#.#.######.',
      '.........#...######.',
      '.........##########.',
      '.........#####......',
      '.........########...',
      '#.......######......',
      '#......########.....',
      '##....###########...',
      '###..##########.#...',
      '###############.....',
      '.#############......',
      '..###########.......',
      '...#########........',
      '....#######.........',
      '.....##..##.........',
      '.....##...#.........',
      '.....#....#.........',
      '.....##...##........'
    ],
    // 26x13 logical pixels (rendered at 2px = 52x26)
    dinoDuck1: [
      '..................########',
      '.................#########',
      '#................##.######',
      '##....####################',
      '###..#####################',
      '##########################',
      '.################..#####..',
      '..##############....######',
      '...############...........',
      '....##....##..............',
      '....#......##.............',
      '....##....................',
      '..........................'
    ],
    dinoDuck2: [
      '..................########',
      '.................#########',
      '#................##.######',
      '##....####################',
      '###..#####################',
      '##########################',
      '.################..#####..',
      '..##############....######',
      '...############...........',
      '....##....##..............',
      '.....##...#...............',
      '..........##..............',
      '..........................'
    ],
    // Small cactus (8x17 -> 16x34)
    cactusSmall: [
      '...##...',
      '...##...',
      '...##...',
      '#..##...',
      '#..##..#',
      '#..##..#',
      '#..##..#',
      '#####..#',
      '.####..#',
      '...#####',
      '...####.',
      '...##...',
      '...##...',
      '...##...',
      '...##...',
      '...##...',
      '...##...'
    ],
    // Large cactus (12x24 -> 24x48)
    cactusLarge: [
      '....####....',
      '....####....',
      '....####....',
      '....####..##',
      '##..####..##',
      '##..####..##',
      '##..####..##',
      '##..####..##',
      '##..####..##',
      '########..##',
      '.#######..##',
      '....########',
      '....#######.',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....',
      '....####....'
    ],
    // Pterodactyl frames (22x16 -> 44x32)
    ptero1: [
      '.......##.............',
      '......###.............',
      '.....#####............',
      '....#######...........',
      '...#########..........',
      '..##########..........',
      '#####.#######.........',
      '..#################...',
      '....#################.',
      '......############....',
      '........#######.......',
      '......................',
      '......................',
      '......................',
      '......................',
      '......................'
    ],
    ptero2: [
      '......................',
      '......................',
      '......................',
      '....###...............',
      '..######..............',
      '#####.#####...........',
      '..#################...',
      '....#################.',
      '......############....',
      '........#######.......',
      '........######........',
      '.........#####........',
      '.........####.........',
      '..........###.........',
      '..........##..........',
      '......................'
    ],
    // Cloud (23x7 -> 46x14)
    cloud: [
      '..........#####........',
      '........#########......',
      '......#############....',
      '....################...',
      '..####################.',
      '#######################',
      '.#####################.'
    ],
    // Restart icon (16x14 -> 32x28)
    restart: [
      '.....######.....',
      '...##########...',
      '..###......###..',
      '.##..........##.',
      '.##..........###',
      '.##.........####',
      '.##........#####',
      '.##.............',
      '.##..........##.',
      '..###......###..',
      '...##########...',
      '.....######.....'
    ]
  };

  function drawSprite(matrix, x, y, scale, color) {
    ctx.fillStyle = color;
    const rx = Math.round(x);
    const ry = Math.round(y);
    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '#') {
          ctx.fillRect(rx + c * scale, ry + r * scale, scale, scale);
        }
      }
    }
  }

  function drawSpriteTransformed(matrix, x, y, scale, color, flipX, flipY) {
    ctx.fillStyle = color;
    const rows = matrix.length;
    const cols = matrix[0].length;
    const rx = Math.round(x);
    const ry = Math.round(y);
    for (let r = 0; r < rows; r++) {
      const row = matrix[r];
      const dr = flipY ? (rows - 1 - r) : r;
      for (let c = 0; c < cols; c++) {
        if (row[c] === '#') {
          const dc = flipX ? (cols - 1 - c) : c;
          ctx.fillRect(rx + dc * scale, ry + dr * scale, scale, scale);
        }
      }
    }
  }

  function drawSnappingCactus(matrix, x, y, scale, color, openAmount) {
    if (openAmount <= 0.02) {
      drawSprite(matrix, x, y, scale, color);
      return;
    }
    const rows = matrix.length;
    const cols = matrix[0].length;
    const mid = cols / 2;
    const rx = Math.round(x);
    const ry = Math.round(y);
    const maxShift = openAmount * 4.5;

    // Split upper 72% of cactus outward like snapping jaws, keeping base rooted
    ctx.fillStyle = color;
    for (let r = 0; r < rows; r++) {
      const row = matrix[r];
      const hinge = Math.max(0, 1 - (r / (rows * 0.78)));
      const shift = Math.round(maxShift * hinge);
      for (let c = 0; c < cols; c++) {
        if (row[c] === '#') {
          const dx = c < mid ? -shift : shift;
          ctx.fillRect(rx + c * scale + dx, ry + r * scale, scale, scale);
        }
      }
    }

    // Inner spiky chomping teeth visible while open
    if (openAmount > 0.25) {
      ctx.fillStyle = isNight ? '#ff6b6b' : '#d9480f';
      const centerX = rx + Math.round(mid * scale);
      const toothW = Math.max(2, Math.round(openAmount * 3));
      for (let r = 2; r < Math.floor(rows * 0.58); r += 3) {
        const ty = ry + r * scale;
        ctx.fillRect(centerX - toothW - 1, ty, toothW, scale);
        ctx.fillRect(centerX + 1, ty + scale, toothW, scale);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Sensitivity Configuration (Saved to localStorage)
  // ---------------------------------------------------------------------------
  const sensSlider = document.getElementById('sensSlider');
  const sensVal = document.getElementById('sensVal');
  const sensDetails = document.getElementById('sensDetails');
  const lastActionEl = document.getElementById('lastAction');
  const inputLed = document.getElementById('inputLed');
  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));

  let sensitivity = Math.min(10, Math.max(1, parseInt(localStorage.getItem('dino_sensitivity') || '8', 10) || 8));

  function getSensConfig(level) {
    // level 1 (Classic Chrome) -> level 10 (Ultra snappy)
    const t = (level - 1) / 9;
    return {
      jumpBufferMs: Math.round(45 + t * 135),       // 45ms .. 180ms
      coyoteMs: Math.round(10 + t * 45),            // 10ms .. 55ms
      jumpImpulseBoost: 1 + t * 0.08,               // slightly snappier takeoff
      gravityBoost: 1 + t * 0.14,                   // snappier arc
      fastDropMult: 2.2 + t * 1.4,                  // 2.2x .. 3.6x drop speed
      restartLockoutMs: Math.round(350 - t * 220),  // 350ms .. 130ms
      holdRejump: level >= 4
    };
  }

  let sensCfg = getSensConfig(sensitivity);

  function updateSensUI() {
    sensSlider.value = String(sensitivity);
    sensVal.textContent = `${sensitivity} / 10`;
    sensCfg = getSensConfig(sensitivity);
    if (sensDetails) {
      sensDetails.textContent =
        `Jump Buffer: ${sensCfg.jumpBufferMs}ms • Fast-Drop: ${sensCfg.fastDropMult.toFixed(1)}x • Hold-to-Rejump: ${sensCfg.holdRejump ? 'ON' : 'OFF'}`;
    }
    presetBtns.forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.val) === sensitivity);
    });
    try { localStorage.setItem('dino_sensitivity', String(sensitivity)); } catch (_) {}
  }

  let ledTimer = null;
  function flashInput(label) {
    if (inputLed) {
      inputLed.classList.add('active');
      clearTimeout(ledTimer);
      ledTimer = setTimeout(() => inputLed.classList.remove('active'), 90);
    }
    if (lastActionEl) {
      lastActionEl.textContent = `Input: ${label}`;
    }
  }

  sensSlider.addEventListener('input', (e) => {
    sensitivity = Number(e.target.value);
    updateSensUI();

  const btnSettings = document.getElementById('btnSettings');
  const settingsBar = document.getElementById('settingsBar');
  if (btnSettings && settingsBar) {
    btnSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = settingsBar.hasAttribute('hidden');
      if (willOpen) settingsBar.removeAttribute('hidden');
      else settingsBar.setAttribute('hidden', '');
      btnSettings.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    settingsBar.addEventListener('pointerdown', (e) => e.stopPropagation());
    settingsBar.addEventListener('click', (e) => e.stopPropagation());
  }
  });

  presetBtns.forEach(btn => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sensitivity = Number(btn.dataset.val);
      updateSensUI();
      flashInput(`Preset ${btn.textContent}`);
    });
  });

  updateSensUI();

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const STATE = { IDLE: 0, RUNNING: 1, GAMEOVER: 2 };
  let gameState = STATE.IDLE;
  let speed = 6.0;
  const BASE_SPEED = 6.0;
  const MAX_SPEED = 13.5;
  const ACCEL = 0.001;

  let distance = 0;
  let score = 0;
  let highScore = parseInt(localStorage.getItem('dino_hi_score') || '0', 10) || 0;
  let lastMilestone = 0;
  let milestoneFlashTimer = 0;
  let milestoneDisplayScore = 0;
  let gameOverAt = 0;

  // Day/Night cycle (every 700 points)
  let isNight = false;
  let nightTimer = 0;
  let moonPhase = 0;
  let moonX = 480;
  const stars = [
    { x: 90, y: 32, size: 2 },
    { x: 240, y: 18, size: 2 },
    { x: 410, y: 40, size: 2 }
  ];

  // Ground bumps
  const groundSegments = [];
  for (let i = 0; i < 40; i++) {
    groundSegments.push({
      x: i * 18,
      w: Math.random() < 0.35 ? 4 : 2,
      yOff: Math.random() < 0.5 ? 4 : 7
    });
  }

  // Clouds
  const clouds = [
    { x: 180, y: 38, speed: 0.2 },
    { x: 420, y: 24, speed: 0.25 }
  ];

  // Obstacles
  let obstacles = [];
  let nextObstacleGap = 240;
  const CACTUS_SNAP_MS = 1000;          // 1 second open & close duration
  let snapWaveRemaining = 0;            // cacti left to snap after each 100-pt mark >= 1000
  let eventBannerText = '';
  let eventBannerTimer = 0;

  // Dino object
  const dino = {
    x: 44,
    y: GROUND_Y - 40,
    vy: 0,
    width: 40,
    height: 40,
    duckWidth: 52,
    duckHeight: 26,
    onGround: true,
    ducking: false,
    fastDropping: false,
    animTimer: 0,
    animFrame: 0,
    blinkTimer: 0,
    blinking: false,
    leftGroundAt: 0
  };

  // Zero-latency input state
  const input = {
    jumpHeld: false,
    duckHeld: false,
    jumpBufferUntil: 0
  };

  // ---------------------------------------------------------------------------
  // Physics & Control Helpers
  // ---------------------------------------------------------------------------
  function executeJump(now) {
    const baseVy = -11.4 * sensCfg.jumpImpulseBoost;
    dino.vy = baseVy;
    dino.onGround = false;
    dino.ducking = false;
    dino.fastDropping = false;
    input.jumpBufferUntil = 0;
    SFX.jump();
  }

  function triggerJump(sourceLabel) {
    const now = performance.now();
    flashInput(sourceLabel);

    if (gameState === STATE.IDLE) {
      startGame();
      executeJump(now);
      return;
    }

    if (gameState === STATE.GAMEOVER) {
      if (now - gameOverAt >= sensCfg.restartLockoutMs) {
        resetGame();
        executeJump(now);
      }
      return;
    }

    // Running state: check ground or coyote time
    const canCoyote = !dino.onGround && dino.vy >= 0 && (now - dino.leftGroundAt <= sensCfg.coyoteMs);
    if (dino.onGround || canCoyote) {
      executeJump(now);
    } else {
      // Buffer jump & immediately cancel fast-drop if user wants to bounce
      input.jumpBufferUntil = now + sensCfg.jumpBufferMs;
      if (dino.fastDropping) {
        // Keep dropping quickly so they hit ground & instant-jump
      }
    }
  }

  function triggerDuck(active, sourceLabel) {
    input.duckHeld = active;
    if (active) {
      flashInput(sourceLabel);
      if (gameState === STATE.RUNNING) {
        if (dino.onGround) {
          dino.ducking = true;
        } else {
          dino.fastDropping = true;
          if (dino.vy < 4) dino.vy = 4;
        }
      }
    } else {
      dino.ducking = false;
      dino.fastDropping = false;
    }
  }

  function startGame() {
    gameState = STATE.RUNNING;
    speed = BASE_SPEED;
    distance = 0;
    score = 0;
    lastMilestone = 0;
    milestoneFlashTimer = 0;
    obstacles = [];
    nextObstacleGap = 260;
    snapWaveRemaining = 0;
    eventBannerText = '';
    eventBannerTimer = 0;
    setNight(false);
  }

  function resetGame() {
    dino.y = GROUND_Y - dino.height;
    dino.vy = 0;
    dino.onGround = true;
    dino.ducking = false;
    dino.fastDropping = false;
    input.jumpBufferUntil = 0;
    startGame();
  }

  function setNight(night) {
    isNight = night;
    document.body.classList.toggle('night', isNight);
  }

  // ---------------------------------------------------------------------------
  // Zero-Latency Input Listeners (keydown / pointerdown)
  // ---------------------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) {
        input.jumpHeld = true;
        triggerJump(code);
      }
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      e.preventDefault();
      if (!e.repeat) {
        triggerDuck(true, code);
      }
    }
  }, { passive: false });

  window.addEventListener('keyup', (e) => {
    const code = e.code;
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      input.jumpHeld = false;
      // Variable jump height: release early -> cut upward velocity
      if (dino.vy < -5.2) {
        dino.vy = -5.2;
      }
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      triggerDuck(false, 'Release Duck');
    }
  });

  // Canvas pointer & swipe support
  let touchStartY = null;
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchStartY = e.clientY;
    input.jumpHeld = true;
    triggerJump('Tap');
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (touchStartY !== null && e.clientY - touchStartY > 28) {
      triggerDuck(true, 'Swipe Down');
    }
  });

  window.addEventListener('pointerup', () => {
    touchStartY = null;
    if (input.jumpHeld) {
      input.jumpHeld = false;
      if (dino.vy < -5.2) dino.vy = -5.2;
    }
    if (input.duckHeld) {
      triggerDuck(false, 'Release');
    }
  });

  // Mobile dedicated zero-latency buttons
  const btnJump = document.getElementById('btnJump');
  const btnDuck = document.getElementById('btnDuck');

  btnJump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.jumpHeld = true;
    triggerJump('Btn Jump');
  }, { passive: false });

  btnJump.addEventListener('pointerup', () => {
    input.jumpHeld = false;
    if (dino.vy < -5.2) dino.vy = -5.2;
  });

  btnDuck.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    triggerDuck(true, 'Btn Duck');
  }, { passive: false });

  btnDuck.addEventListener('pointerup', () => triggerDuck(false, 'Release'));
  btnDuck.addEventListener('pointercancel', () => triggerDuck(false, 'Release'));

  // ---------------------------------------------------------------------------
  // Obstacle Spawner (Authentic Chrome Dino Distributions)
  // ---------------------------------------------------------------------------
  function spawnObstacle() {
    const canPtero = score >= 400;
    const canHangingDino = score >= 1200 && score <= 2000;
    const roll = Math.random();

    if (canHangingDino && roll < 0.30) {
      // Upside-down hanging dino from ceiling (1200..2000 score) — must crouch to pass safely!
      obstacles.push({
        type: 'hangingDino',
        x: W + 24,
        y: 56,          // hangs from ceiling vine; head reaches y=96 (standing top=89 hits, duck top=105 clears!)
        w: 40,
        h: 40,
        speedOffset: 0,
        frame: 0,
        animTimer: 0,
        swayPhase: Math.random() * Math.PI * 2
      });
    } else if (canPtero && roll < (canHangingDino ? 0.46 : 0.24)) {
      // Pterodactyl at 3 authentic heights: low (jump), mid (duck or jump), high (run/duck under)
      const heights = [GROUND_Y - 30, GROUND_Y - 52, GROUND_Y - 76];
      const y = heights[Math.floor(Math.random() * heights.length)];
      obstacles.push({
        type: 'ptero',
        x: W + 20,
        y,
        w: 44,
        h: 32,
        speedOffset: (Math.random() < 0.5 ? 0.8 : -0.6),
        frame: 0,
        animTimer: 0
      });
    } else {
      const isLarge = Math.random() < 0.52;
      const maxCount = speed > 8.5 ? 3 : 2;
      const count = 1 + Math.floor(Math.random() * maxCount);
      const unitW = isLarge ? 24 : 16;
      const unitH = isLarge ? 48 : 34;
      const isSnapper = score >= 1000 && snapWaveRemaining > 0;
      if (isSnapper) snapWaveRemaining--;
      obstacles.push({
        type: isLarge ? 'cactusLarge' : 'cactusSmall',
        count,
        x: W + 20,
        y: GROUND_Y - unitH,
        w: unitW * count - (count - 1) * 2,
        h: unitH,
        unitW,
        speedOffset: 0,
        snapper: isSnapper,
        snapTriggered: false,
        snapTriggerX: 340 + Math.random() * 170,
        snapTimer: 0,
        openAmount: 0
      });
    }

    const minGap = Math.max(185, speed * 27);
    nextObstacleGap = minGap + Math.random() * (minGap * 0.75);
  }

  // ---------------------------------------------------------------------------
  // Multi-Box Collision Detection (Matches Chrome's Forgiving Hitboxes)
  // ---------------------------------------------------------------------------
  function getDinoBoxes() {
    if (dino.ducking && dino.onGround) {
      const dy = GROUND_Y - dino.duckHeight;
      return [
        { x: dino.x + 4, y: dy + 4, w: 44, h: 18 }
      ];
    }
    return [
      { x: dino.x + 20, y: dino.y + 2, w: 16, h: 14 }, // head
      { x: dino.x + 6,  y: dino.y + 14, w: 22, h: 16 }, // torso
      { x: dino.x + 10, y: dino.y + 30, w: 14, h: 8 }   // legs
    ];
  }

  function getObstacleBoxes(o) {
    if (o.type === 'ptero') {
      return [
        { x: o.x + 10, y: o.y + 8, w: 26, h: 14 }
      ];
    }
    if (o.type === 'hangingDino') {
      // Extends from ceiling down to y=98: hits standing/jumping dino (top=89), clears ducking dino (top=105)
      return [
        { x: o.x + 6, y: 0, w: 28, h: 98 }
      ];
    }
    // Cactus inset (widens slightly while snapped open)
    const extra = o.openAmount ? Math.round(o.openAmount * 4) : 0;
    return [
      { x: o.x + 4 - extra, y: o.y + 4, w: o.w - 8 + extra * 2, h: o.h - 6 }
    ];
  }

  function boxesOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function checkCollision() {
    const dBoxes = getDinoBoxes();
    for (let i = 0; i < obstacles.length; i++) {
      const oBoxes = getObstacleBoxes(obstacles[i]);
      for (let d = 0; d < dBoxes.length; d++) {
        for (let o = 0; o < oBoxes.length; o++) {
          if (boxesOverlap(dBoxes[d], oBoxes[o])) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Main Update Loop (Delta-Time Normalized to 60 FPS)
  // ---------------------------------------------------------------------------
  function update(dtMs, now) {
    const dt = Math.min(dtMs, 50) / (1000 / FPS);

    if (gameState === STATE.IDLE) {
      dino.blinkTimer += dtMs;
      if (dino.blinkTimer > 2800) {
        dino.blinking = true;
        if (dino.blinkTimer > 2960) {
          dino.blinking = false;
          dino.blinkTimer = 0;
        }
      }
      return;
    }

    if (gameState !== STATE.RUNNING) return;

    // Speed ramp
    if (speed < MAX_SPEED) {
      speed = Math.min(MAX_SPEED, speed + ACCEL * dt);
    }

    // Distance & score
    distance += speed * dt;
    score = Math.floor(distance * 0.025);

    if (score > 0 && Math.floor(score / 100) > lastMilestone) {
      lastMilestone = Math.floor(score / 100);
      milestoneDisplayScore = lastMilestone * 100;
      milestoneFlashTimer = 1500;
      SFX.score();

      // Every 100 points from 1000+: trigger sudden cactus open/close wave (1 second)
      if (milestoneDisplayScore >= 1000) {
        snapWaveRemaining = 3;
        let triggeredNow = false;
        for (let i = 0; i < obstacles.length; i++) {
          const o = obstacles[i];
          if ((o.type === 'cactusSmall' || o.type === 'cactusLarge') && o.x > dino.x + 30) {
            o.snapper = true;
            o.snapTriggered = true;
            o.snapTimer = 0;
            triggeredNow = true;
          }
        }
        if (triggeredNow) SFX.snap();
        if (milestoneDisplayScore === 1200) {
          eventBannerText = 'WATCH UP! CROUCH UNDER HANGING DINOS (1200-2000)';
          eventBannerTimer = 2600;
        } else if (milestoneDisplayScore === 1000) {
          eventBannerText = 'SNAP CACTI ACTIVATED!';
          eventBannerTimer = 2000;
        }
      }
    }

    if (milestoneFlashTimer > 0) {
      milestoneFlashTimer -= dtMs;
    }
    if (eventBannerTimer > 0) {
      eventBannerTimer = Math.max(0, eventBannerTimer - dtMs);
    }

    // Day/Night cycle every 700 points
    const cyclePhase = Math.floor(score / 700) % 2 === 1;
    if (cyclePhase !== isNight) {
      setNight(cyclePhase);
      if (cyclePhase) {
        moonPhase = (moonPhase + 1) % 4;
        moonX = W - 60;
      }
    }

    if (isNight) {
      moonX -= 0.08 * dt;
      if (moonX < -30) moonX = W + 30;
    }

    // Dino physics
    const gravity = 0.62 * sensCfg.gravityBoost;
    if (!dino.onGround) {
      const g = dino.fastDropping ? gravity * sensCfg.fastDropMult : gravity;
      dino.vy += g * dt;
      dino.y += dino.vy * dt;

      if (dino.y >= GROUND_Y - dino.height) {
        dino.y = GROUND_Y - dino.height;
        dino.vy = 0;
        dino.onGround = true;
        dino.fastDropping = false;

        // Instant buffered jump or hold-to-rejump on touchdown
        if (now <= input.jumpBufferUntil || (sensCfg.holdRejump && input.jumpHeld && !input.duckHeld)) {
          executeJump(now);
        } else if (input.duckHeld) {
          dino.ducking = true;
        }
      }
    } else {
      dino.leftGroundAt = now;
      dino.ducking = input.duckHeld;
      if (sensCfg.holdRejump && input.jumpHeld && !input.duckHeld) {
        executeJump(now);
      }
    }

    // Dino run animation
    dino.animTimer += dtMs * (speed / BASE_SPEED);
    if (dino.animTimer >= 95) {
      dino.animFrame = 1 - dino.animFrame;
      dino.animTimer = 0;
    }

    // Ground scroll
    for (let i = 0; i < groundSegments.length; i++) {
      const seg = groundSegments[i];
      seg.x -= speed * dt;
      if (seg.x < -10) {
        seg.x += 40 * 18;
        seg.w = Math.random() < 0.35 ? 4 : 2;
        seg.yOff = Math.random() < 0.5 ? 4 : 7;
      }
    }

    // Clouds scroll
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x -= (c.speed + speed * 0.06) * dt;
      if (c.x < -60) {
        c.x = W + 40 + Math.random() * 140;
        c.y = 18 + Math.random() * 44;
      }
    }

    // Obstacles update & spawn
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.x -= (speed + o.speedOffset) * dt;
      if (o.type === 'ptero') {
        o.animTimer += dtMs;
        if (o.animTimer >= 165) {
          o.frame = 1 - o.frame;
          o.animTimer = 0;
        }
      } else if (o.type === 'hangingDino') {
        o.animTimer += dtMs;
        o.swayPhase += dtMs * 0.006;
        if (o.animTimer >= 150) {
          o.frame = 1 - o.frame;
          o.animTimer = 0;
        }
      } else if (o.snapper) {
        if (!o.snapTriggered && o.x <= o.snapTriggerX) {
          o.snapTriggered = true;
          o.snapTimer = 0;
          SFX.snap();
        }
        if (o.snapTriggered && o.snapTimer < CACTUS_SNAP_MS) {
          o.snapTimer += dtMs;
          const p = Math.min(1, o.snapTimer / CACTUS_SNAP_MS);
          // Snap open fast (0..0.18), stay open (0.18..0.80), snap shut (0.80..1.0)
          if (p < 0.18) o.openAmount = p / 0.18;
          else if (p < 0.80) o.openAmount = 1;
          else o.openAmount = Math.max(0, 1 - (p - 0.80) / 0.20);
        } else {
          o.openAmount = 0;
        }
      }
      if (o.x + o.w < -40) {
        obstacles.splice(i, 1);
      }
    }

    const lastObs = obstacles[obstacles.length - 1];
    if (!lastObs || (W - (lastObs.x + lastObs.w)) >= nextObstacleGap) {
      spawnObstacle();
    }

    // Collision check
    if (checkCollision()) {
      gameState = STATE.GAMEOVER;
      gameOverAt = now;
      SFX.hit();
      if (score > highScore) {
        highScore = score;
        try { localStorage.setItem('dino_hi_score', String(highScore)); } catch (_) {}
      }
      if (window.TrayUpGameOver) {
        window.TrayUpGameOver.show({
          game: 'dino',
          score,
          best: highScore,
          onPlayAgain: () => {
            resetGame();
            executeJump(performance.now());
          }
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Renderer
  // ---------------------------------------------------------------------------
  function render() {
    const fg = isNight ? '#e0e0e0' : '#535353';
    const muted = isNight ? '#767676' : '#a8a8a8';

    ctx.clearRect(0, 0, W, H);

    // Night sky stars & moon
    if (isNight) {
      ctx.fillStyle = muted;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        ctx.fillRect(s.x, s.y, s.size, s.size);
      }
      // Crescent moon
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(moonX, 34, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#171717';
      ctx.beginPath();
      ctx.arc(moonX + 4, 32, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Clouds
    for (let i = 0; i < clouds.length; i++) {
      drawSprite(SPRITES.cloud, clouds[i].x, clouds[i].y, 2, muted);
    }

    // Horizon line & bumps
    ctx.fillStyle = fg;
    ctx.fillRect(0, GROUND_Y, W, 1);
    for (let i = 0; i < groundSegments.length; i++) {
      const seg = groundSegments[i];
      ctx.fillRect(Math.round(seg.x), GROUND_Y + seg.yOff, seg.w, 1);
    }

    // Obstacles
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type === 'ptero') {
        drawSprite(o.frame === 0 ? SPRITES.ptero1 : SPRITES.ptero2, o.x, o.y, 2, fg);
      } else if (o.type === 'hangingDino') {
        const swayX = Math.round(Math.sin(o.swayPhase) * 2);
        const hx = Math.round(o.x) + swayX;
        const hy = o.y;
        // Ceiling vine/rope holding the upside-down dino's feet
        ctx.fillStyle = muted;
        ctx.fillRect(hx + 22, 0, 2, hy + 6);
        ctx.fillRect(hx + 16, 0, 2, hy + 4);
        // Upside-down T-Rex facing left toward player
        const hMat = o.frame === 0 ? SPRITES.dinoRun1 : SPRITES.dinoRun2;
        drawSpriteTransformed(hMat, hx, hy, 2, fg, true, true);
        // Subtle crouch cue chevron underneath
        ctx.fillStyle = isNight ? '#ffd166' : '#d9480f';
        ctx.fillRect(hx + 18, hy + 42, 4, 2);
      } else {
        const mat = o.type === 'cactusLarge' ? SPRITES.cactusLarge : SPRITES.cactusSmall;
        for (let c = 0; c < o.count; c++) {
          drawSnappingCactus(mat, o.x + c * (o.unitW - 2), o.y, 2, fg, o.openAmount || 0);
        }
      }
    }

    if (eventBannerTimer > 0 && eventBannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, eventBannerTimer / 500);
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isNight ? '#ffd166' : '#c92a2a';
      ctx.fillText(eventBannerText, W / 2, 22);
      ctx.restore();
    }

    // Dino
    let dinoMat = SPRITES.dinoIdle;
    let drawY = dino.y;
    if (gameState === STATE.GAMEOVER) {
      dinoMat = SPRITES.dinoDead;
    } else if (gameState === STATE.IDLE) {
      dinoMat = dino.blinking ? SPRITES.dinoBlink : SPRITES.dinoIdle;
    } else if (!dino.onGround) {
      dinoMat = SPRITES.dinoIdle;
    } else if (dino.ducking) {
      dinoMat = dino.animFrame === 0 ? SPRITES.dinoDuck1 : SPRITES.dinoDuck2;
      drawY = GROUND_Y - dino.duckHeight;
    } else {
      dinoMat = dino.animFrame === 0 ? SPRITES.dinoRun1 : SPRITES.dinoRun2;
    }
    drawSprite(dinoMat, dino.x, drawY, 2, fg);

    // Score HUD (HI 00000 00000)
    ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';

    const hiStr = String(highScore).padStart(5, '0');
    const curVal = milestoneFlashTimer > 0 ? milestoneDisplayScore : score;
    const curStr = String(curVal).padStart(5, '0');

    if (highScore > 0) {
      ctx.fillStyle = muted;
      ctx.fillText(`HI ${hiStr}`, W - 70, 22);
    }

    const showScore = milestoneFlashTimer <= 0 || Math.floor(milestoneFlashTimer / 180) % 2 === 0;
    if (showScore) {
      ctx.fillStyle = fg;
      ctx.fillText(curStr, W - 12, 22);
    }

    // Game Over Overlay
    if (gameState === STATE.GAMEOVER && !(window.TrayUpGameOver && window.TrayUpGameOver.isOpen())) {
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText('G A M E   O V E R', W / 2, 62);
      drawSprite(SPRITES.restart, W / 2 - 16, 76, 2, fg);
    }
  }

  // ---------------------------------------------------------------------------

  // RAF Loop
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();
  function loop(now) {
    const dtMs = now - lastTime;
    lastTime = now;
    update(dtMs, now);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
