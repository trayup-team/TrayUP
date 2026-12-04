import { createLocalSeed } from "./seeded-rng.js";
import { isSoundEnabled, setSoundEnabled } from "./sound.js";

(() => {
  const GAME_META = {
    stack_burger: {
      title: "Stack the Burger",
      module: "./stack-burger.js",
      exportName: "startStackBurger",
      hint: "Tap the canvas or press Space/Enter to drop each burger layer.",
      mountHtml: `<div class="stack-game"><canvas width="640" height="420" aria-label="Stack the Burger game canvas"></canvas><span class="module-score" data-game-score>0</span><p class="module-hint" data-game-hint>Tap to drop a layer.</p></div>`,
      badgeTitle: "Master Stacker",
      badgeDesc: "Stack 12+ burger layers in one round",
      badgeTarget: 12
    },
    order_memory: {
      title: "Order Memory Rush",
      module: "./order-memory.js",
      exportName: "startOrderMemory",
      hint: "Memorise the canteen sequence, then tap buttons or press keys 1–6 in order.",
      mountHtml: `<div class="memory-game"><p class="memory-round" data-memory-round>Round 1</p><p class="memory-sequence" data-memory-sequence></p><div class="memory-choices" data-memory-choices></div><span class="module-score" data-game-score>0</span><p class="module-hint" data-game-hint>Memorise the order.</p></div>`,
      badgeTitle: "Rush Memoriser",
      badgeDesc: "Recall 12+ canteen items in sequence",
      badgeTarget: 12
    },
    dino_runner: {
      title: "Campus Dino Sprint",
      module: "./dino-runner.js",
      exportName: "startDinoRunner",
      hint: "Press Space/Up to jump and Down to duck (or use the touch controls below).",
      mountHtml: `<div class="arcade-canvas-wrap dino-wrap"><canvas width="600" height="160" aria-label="Campus Dino Sprint canvas"></canvas><div class="touch-controls"><button type="button" class="secondary-button touch-btn" data-dino-jump>Jump</button><button type="button" class="secondary-button touch-btn" data-dino-duck>Duck</button></div></div>`,
      badgeTitle: "Dino Sprinter",
      badgeDesc: "Reach 180+ points in Campus Dino Sprint",
      badgeTarget: 180
    },
    flappy_bird: {
      title: "Flappy Canteen",
      module: "./flappy-bird.js",
      exportName: "startFlappyBird",
      hint: "Tap the canvas or press Space/Up to flap cleanly between pipes.",
      mountHtml: `<div class="arcade-canvas-wrap portrait-wrap"><canvas width="864" height="936" aria-label="Flappy Canteen canvas"></canvas></div>`,
      badgeTitle: "Sky Glider",
      badgeDesc: "Clear 6+ pipes in Flappy Canteen",
      badgeTarget: 6
    },
    snake_classic: {
      title: "Campus Snake",
      module: "./snake-game.js",
      exportName: "startSnakeGame",
      hint: "Use Arrow keys, WASD, swipe gestures, or the directional pad below.",
      mountHtml: `<div class="arcade-canvas-wrap snake-wrap"><canvas width="672" height="448" aria-label="Campus Snake canvas"></canvas><div class="snake-dpad" aria-label="Directional controls"><button type="button" class="secondary-button touch-btn dpad-up" data-snake-dir="0">▲</button><button type="button" class="secondary-button touch-btn dpad-left" data-snake-dir="3">◀</button><button type="button" class="secondary-button touch-btn dpad-down" data-snake-dir="2">▼</button><button type="button" class="secondary-button touch-btn dpad-right" data-snake-dir="1">▶</button></div></div>`,
      badgeTitle: "Snake Charmer",
      badgeDesc: "Collect 9+ apples in Campus Snake",
      badgeTarget: 9
    },
    hopy_jumper: {
      title: "Hopy Cyber Jumper",
      module: "./hopy-jumper.js",
      exportName: "startHopyJumper",
      hint: "Steer Left/Right (Arrow keys, A/D, or touch buttons) to climb neon platforms.",
      mountHtml: `<div class="arcade-canvas-wrap portrait-wrap"><canvas width="540" height="720" aria-label="Hopy Cyber Jumper canvas"></canvas><div class="touch-controls"><button type="button" class="secondary-button touch-btn" data-hopy-left>◀ Left</button><button type="button" class="secondary-button touch-btn" data-hopy-right>Right ▶</button></div></div>`,
      badgeTitle: "Cyber Hopper",
      badgeDesc: "Climb past 300 points in Hopy Jumper",
      badgeTarget: 300
    }
  };

  const ALL_KEYS = Object.keys(GAME_META);
  const body = document.body;
  const rawModeAttr = String(body.dataset.gameMode || "");
  const isStaticEdgePage = !rawModeAttr || rawModeAttr.startsWith("__");

  function readSavedStudent() {
    try {
      const raw = window.localStorage?.getItem("trayup-user");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && String(parsed.role || "").toUpperCase() === "STUDENT" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  const savedStudent = isStaticEdgePage ? readSavedStudent() : null;
  const rewardModeAtPageLoad = rawModeAttr === "reward";
  const shouldFetchWallet = rewardModeAtPageLoad || Boolean(savedStudent);

  function parseJsonAttr(raw, fallback) {
    if (!raw || raw.startsWith("__")) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  const serverRenderedWallet = parseJsonAttr(body.dataset.gameWallet, null);
  let enabledGames = parseJsonAttr(body.dataset.enabledGames, ALL_KEYS);
  if (!Array.isArray(enabledGames)) enabledGames = ALL_KEYS;

  const modeBadge = document.getElementById("game-mode-badge");
  const modeReason = document.getElementById("game-mode-reason");
  const dailyProgress = document.getElementById("daily-progress");
  const walletProgress = document.getElementById("wallet-progress");
  const discountValue = document.getElementById("discount-value");
  const maxBanner = document.getElementById("max-wallet-banner");
  const countdown = document.getElementById("wallet-countdown");
  const acknowledgeButton = document.getElementById("ack-max-warning");
  const gameCards = document.getElementById("game-cards");
  const gameStage = document.getElementById("game-stage");
  const stageModeLabel = document.getElementById("stage-mode-label");
  const stageTitle = document.getElementById("game-stage-title");
  const gameHint = document.getElementById("game-hint");
  const gameScore = document.getElementById("game-score");
  const result = document.getElementById("game-result");
  const returnButton = document.getElementById("return-to-games");
  const restartButton = document.getElementById("restart-game");
  const pauseButton = document.getElementById("pause-game");
  const stageSoundButton = document.getElementById("toggle-game-sound");
  const globalSoundButton = document.getElementById("global-sound-toggle");
  const freeHighScore = document.getElementById("free-high-score");
  const achievementsGrid = document.getElementById("achievements-grid");
  const historySection = document.getElementById("wallet-history-section");
  const loadHistoryBtn = document.getElementById("load-wallet-history");
  const historyList = document.getElementById("wallet-history-list");

  let rewardMode = rewardModeAtPageLoad;
  let wallet = null;
  let activeCleanup = null;
  let activeGameType = null;
  let launchCounter = 0;
  let paused = false;
  let countdownInterval = null;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[ch]);

  function syncSoundButtons() {
    const on = isSoundEnabled();
    [globalSoundButton, stageSoundButton].forEach((btn) => {
      if (!btn) return;
      btn.textContent = on ? "Sound: On" : "Sound: Off";
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  function toggleSound() {
    setSoundEnabled(!isSoundEnabled());
    syncSoundButtons();
  }

  function setPaused(nextPaused) {
    paused = Boolean(nextPaused);
    if (pauseButton) {
      pauseButton.textContent = paused ? "Resume (P)" : "Pause (P)";
      pauseButton.setAttribute("aria-pressed", String(paused));
    }
  }

  function setMode(mode, reason) {
    rewardMode = mode === "reward";
    modeBadge.textContent = rewardMode ? "Reward Mode" : "Free Play Mode";
    modeBadge.classList.toggle("is-reward", rewardMode);
    modeBadge.classList.toggle("is-free", !rewardMode);
    const cleanReason = reason && !String(reason).startsWith("__") ? reason : "";
    modeReason.textContent = cleanReason || (rewardMode
      ? "Verified rounds earn TrayUP tokens for checkout discounts."
      : "Play anywhere for fun. Free Play never makes reward API calls or awards tokens.");
  }

  function renderCardStatuses() {
    ALL_KEYS.forEach((key) => {
      const bestEl = document.querySelector(`[data-local-best="${key}"]`);
      if (bestEl) bestEl.textContent = `Best: ${getLocalBest(key)}`;
      const card = document.querySelector(`[data-game-card="${key}"]`);
      if (!card) return;
      const enabled = enabledGames.includes(key);
      card.classList.toggle("is-reward-paused", !enabled);
      const pill = card.querySelector(".game-rate-pill");
      if (pill && !pill.dataset.defaultLabel) pill.dataset.defaultLabel = pill.textContent;
      if (pill) {
        pill.textContent = enabled ? pill.dataset.defaultLabel : "Free Play only";
      }
    });
  }

  function renderAchievements() {
    if (!achievementsGrid) return;
    let playedCount = 0;
    const items = ALL_KEYS.map((key) => {
      const meta = GAME_META[key];
      const best = getLocalBest(key);
      const played = localStorage.getItem(`trayup-played:${key}`) === "1" || best > 0;
      if (played) playedCount += 1;
      const unlocked = best >= meta.badgeTarget;
      return `<div class="achievement-badge ${unlocked ? "is-unlocked" : ""}">
        <strong>${escapeHtml(meta.badgeTitle)}</strong>
        <span>${escapeHtml(meta.badgeDesc)}</span>
        <small>${unlocked ? `Unlocked (Best: ${best})` : `Progress: ${best} / ${meta.badgeTarget}`}</small>
      </div>`;
    });
    const explorerUnlocked = playedCount >= ALL_KEYS.length;
    items.push(`<div class="achievement-badge ${explorerUnlocked ? "is-unlocked" : ""}">
      <strong>Arcade Explorer</strong>
      <span>Try all ${ALL_KEYS.length} TrayUP mini-games</span>
      <small>${explorerUnlocked ? "Unlocked!" : `${playedCount} / ${ALL_KEYS.length} games tried`}</small>
    </div>`);
    achievementsGrid.innerHTML = items.join("");
  }

  function renderWallet(data) {
    if (!data) return;
    wallet = data;
    if (Array.isArray(data.enabled_games)) {
      enabledGames = data.enabled_games;
      renderCardStatuses();
    }
    dailyProgress.textContent = `${data.earned_today} / ${data.daily_cap}`;
    walletProgress.textContent = `${data.balance} / ${data.max_cap}`;
    discountValue.textContent = `${data.discount_percent}% off`;
    const dailyPercent = Math.min(100, (data.earned_today / Math.max(1, data.daily_cap)) * 100);
    const walletPercent = Math.min(100, (data.balance / Math.max(1, data.max_cap)) * 100);
    document.getElementById("daily-progress-bar").style.width = `${dailyPercent}%`;
    document.getElementById("wallet-progress-bar").style.width = `${walletPercent}%`;

    const full = Number(data.balance) >= Number(data.max_cap);
    maxBanner.hidden = !full;
    acknowledgeButton.hidden = !data.show_max_warning;
    if (full && data.expires_at) startCountdown(data.expires_at);
    else stopCountdown();

    if (historySection) historySection.hidden = false;

    if (!data.is_open || data.balance >= data.max_cap || data.daily_remaining <= 0 || !enabledGames.length) {
      setMode("free", !data.is_open
        ? "The canteen is closed. Continue in Free Play Mode; no tokens will be awarded."
        : data.balance >= data.max_cap
          ? "Your wallet is full (200 tokens). Redeem tokens at checkout to unlock Reward Mode."
          : data.daily_remaining <= 0
            ? "You have reached today's 50-token limit. Continue in Free Play Mode."
            : "Reward games are temporarily paused. Free Play remains open.");
    } else {
      setMode("reward", "Reward Mode is active. Your game result is verified by TrayUP.");
    }
  }

  function startCountdown(expiresAt) {
    stopCountdown();
    const target = new Date(expiresAt).getTime();
    const tick = () => {
      const remaining = Math.max(0, target - Date.now());
      const hours = Math.floor(remaining / 3600000);
      const minutes = Math.floor((remaining % 3600000) / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      countdown.textContent = remaining <= 0
        ? "Expiry is due. Refresh your wallet to see the updated balance."
        : `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
    };
    tick();
    countdownInterval = setInterval(tick, 1000);
  }

  function stopCountdown() {
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = null;
    countdown.textContent = "";
  }

  async function fetchRewardWallet() {
    // Crucial: the Free Play guest path never calls the API.
    if (!shouldFetchWallet || typeof window.trayApi === "undefined") return;
    try {
      const response = await window.trayApi.get("/games/wallet");
      renderWallet(response.data);
    } catch (error) {
      setMode("free", error?.status === 401
        ? "Sign in as a student during canteen hours to earn tokens."
        : "Reward Mode is unavailable right now. Free Play is still available.");
    }
  }

  function highScoreKey(gameType) {
    return `trayup-free-highscore:${gameType}`;
  }

  function getLocalBest(gameType) {
    try {
      return Number(localStorage.getItem(highScoreKey(gameType)) || 0);
    } catch (_) {
      return 0;
    }
  }

  function saveLocalScore(gameType, score) {
    const numeric = Math.max(0, Number(score) || 0);
    const previous = getLocalBest(gameType);
    const best = Math.max(previous, numeric);
    try {
      localStorage.setItem(`trayup-played:${gameType}`, "1");
      if (numeric > previous) localStorage.setItem(highScoreKey(gameType), String(numeric));
    } catch (_) {
      // Ignore storage errors in private browsing.
    }
    freeHighScore.textContent = `Local best: ${best}`;
    renderCardStatuses();
    renderAchievements();
  }

  function cleanupActiveGame() {
    if (activeCleanup) {
      try {
        activeCleanup();
      } catch (_) {}
      activeCleanup = null;
    }
    setPaused(false);
  }

  function openStage(gameType, roundIsReward) {
    const meta = GAME_META[gameType];
    gameCards.hidden = true;
    gameStage.hidden = false;
    result.hidden = true;
    gameScore.textContent = "0";
    if (stageModeLabel) {
      stageModeLabel.textContent = roundIsReward ? "REWARD MODE · VERIFIED ROUND" : "FREE PLAY MODE · LOCAL ROUND";
    }
    gameHint.textContent = meta.hint;
    stageTitle.textContent = meta.title;
    freeHighScore.textContent = `Local best: ${getLocalBest(gameType)}`;
  }

  function closeStage() {
    launchCounter += 1;
    cleanupActiveGame();
    activeGameType = null;
    const mount = document.getElementById("active-game-mount");
    if (mount) mount.innerHTML = "";
    gameStage.hidden = true;
    gameCards.hidden = false;
  }

  async function startGame(gameType) {
    const meta = GAME_META[gameType];
    if (!meta) return;

    cleanupActiveGame();
    activeGameType = gameType;
    const myLaunch = ++launchCounter;

    const gameEnabledForRewards = enabledGames.includes(gameType);
    let roundRewardMode = rewardMode && gameEnabledForRewards;
    openStage(gameType, roundRewardMode);

    let seed = createLocalSeed();
    let sessionId = null;

    if (roundRewardMode) {
      try {
        const response = await window.trayApi.post("/games/sessions", { game_type: gameType });
        if (myLaunch !== launchCounter) return;
        seed = response.data.seed;
        sessionId = response.data.session_id;
      } catch (error) {
        if (myLaunch !== launchCounter) return;
        roundRewardMode = false;
        if (stageModeLabel) stageModeLabel.textContent = "FREE PLAY MODE · LOCAL ROUND";
        if (error?.code === "GAME_DISABLED") {
          enabledGames = enabledGames.filter((g) => g !== gameType);
          renderCardStatuses();
        } else {
          setMode("free", error?.message || "Reward Mode could not start. Playing locally instead.");
        }
      }
    }

    const gameModule = await import(meta.module);
    if (myLaunch !== launchCounter) return;

    const mount = document.getElementById("active-game-mount");
    mount.innerHTML = meta.mountHtml;
    setPaused(false);

    const finish = async (inputs) => {
      if (myLaunch !== launchCounter) return;
      cleanupActiveGame();
      const fallbackScore = Array.isArray(inputs.taps)
        ? inputs.taps.length
        : Array.isArray(inputs.selections)
          ? inputs.selections.length
          : 0;
      const localScore = Number.isInteger(inputs.client_score) ? inputs.client_score : fallbackScore;
      saveLocalScore(gameType, localScore);
      result.hidden = false;
      gameHint.textContent = "Round finished. Press Restart to play again or Back to games.";

      if (sessionId && roundRewardMode) {
        try {
          const response = await window.trayApi.post(`/games/sessions/${encodeURIComponent(sessionId)}/submit`, inputs);
          const data = response.data;
          gameScore.textContent = String(data.score);
          saveLocalScore(gameType, data.score);
          result.innerHTML = `<strong>+${Number(data.tokens_awarded)} tokens earned</strong><span>Verified score: ${Number(data.score)}. Wallet: ${Number(data.wallet.balance)}/${Number(data.wallet.max_cap)} tokens (${Number(data.wallet.discount_percent)}% off).</span>`;
          renderWallet(data.wallet);
        } catch (error) {
          result.textContent = error?.message || "The result could not be verified. No tokens were awarded.";
        }
      } else {
        gameScore.textContent = String(localScore);
        result.innerHTML = `<strong>Free Play complete</strong><span>Score: ${localScore}. Free Play stays on your device and awards 0 tokens.</span>`;
      }
    };

    const startFn = gameModule[meta.exportName];
    activeCleanup = startFn(mount, {
      seed,
      onGameOver: finish,
      onScore: (liveScore) => {
        if (myLaunch === launchCounter) gameScore.textContent = String(liveScore);
      },
      isPaused: () => paused
    });
  }

  async function loadWalletHistory() {
    if (!historyList || typeof window.trayApi === "undefined") return;
    if (!historyList.hidden && historyList.dataset.loaded === "true") {
      historyList.hidden = true;
      loadHistoryBtn.textContent = "View Token History";
      return;
    }
    loadHistoryBtn.disabled = true;
    loadHistoryBtn.textContent = "Loading…";
    try {
      const response = await window.trayApi.get("/games/history?limit=20");
      if (response?.data?.wallet) renderWallet(response.data.wallet);
      const items = response?.data?.transactions || [];
      historyList.dataset.loaded = "true";
      historyList.hidden = false;
      loadHistoryBtn.textContent = "Hide Token History";
      if (!items.length) {
        historyList.innerHTML = `<p class="history-empty">No token transactions yet. Play a Reward Mode round during canteen open hours to earn your first tokens!</p>`;
      } else {
        historyList.innerHTML = items.map((tx) => {
          const delta = Number(tx.delta || 0);
          const sign = delta > 0 ? `+${delta}` : String(delta);
          const cls = delta > 0 ? "is-credit" : "is-debit";
          const label = tx.reason_label || tx.reason;
          const when = tx.created_at ? new Date(tx.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";
          const contextParts = [];
          if (tx.game_type && GAME_META[tx.game_type]) contextParts.push(GAME_META[tx.game_type].title);
          if (tx.order_number) contextParts.push(`Order ${tx.order_number}`);
          if (tx.note) contextParts.push(tx.note);
          const extra = contextParts.length ? ` · ${escapeHtml(contextParts.join(" · "))}` : "";
          return `<div class="history-row">
            <div><strong>${escapeHtml(label)}</strong><small>${escapeHtml(when)}${extra}</small></div>
            <div class="history-amount ${cls}"><strong>${escapeHtml(sign)} tokens</strong></div>
          </div>`;
        }).join("");
      }
    } catch (error) {
      historyList.hidden = false;
      historyList.innerHTML = `<p class="history-empty">${escapeHtml(error?.message || "Could not load token history.")}</p>`;
      loadHistoryBtn.textContent = "View Token History";
    } finally {
      loadHistoryBtn.disabled = false;
    }
  }

  gameCards?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-start-game]");
    if (!button) return;
    startGame(button.dataset.startGame);
  });

  returnButton?.addEventListener("click", closeStage);
  restartButton?.addEventListener("click", () => {
    if (activeGameType) startGame(activeGameType);
  });
  pauseButton?.addEventListener("click", () => {
    if (activeCleanup) setPaused(!paused);
  });
  globalSoundButton?.addEventListener("click", toggleSound);
  stageSoundButton?.addEventListener("click", toggleSound);
  loadHistoryBtn?.addEventListener("click", loadWalletHistory);

  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyP" && !gameStage.hidden && activeCleanup) {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
      event.preventDefault();
      setPaused(!paused);
    }
  });

  window.addEventListener("pagehide", () => {
    cleanupActiveGame();
    stopCountdown();
  });

  acknowledgeButton?.addEventListener("click", async () => {
    if (!wallet || Number(wallet.balance) < 200) return;
    try {
      const response = await window.trayApi.post("/games/wallet/ack-max-warning", {});
      renderWallet(response.data);
    } catch (_) {
      // The warning remains visible if acknowledgement fails.
    }
  });

  syncSoundButtons();
  renderCardStatuses();
  renderAchievements();

  setMode(rewardMode ? "reward" : "free", body.dataset.gameModeReason);
  if (shouldFetchWallet) {
    if (historySection) historySection.hidden = false;
    fetchRewardWallet();
  } else if (serverRenderedWallet) {
    // Closed/capped authenticated students receive wallet stats from the HTML response;
    // the Free Play browser path still makes zero JSON API calls on load.
    renderWallet(serverRenderedWallet);
  } else {
    dailyProgress.textContent = "Reward Mode only";
    walletProgress.textContent = "—";
    discountValue.textContent = "—";
  }
})();
