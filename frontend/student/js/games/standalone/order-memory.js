/* Client-side script for TrayUP student (order memory). */
(function () {
  "use strict";

  const CUSTOMERS = [
    { name: "Aarav (3rd Floor)", bg: "#ffd166", shirt: "#2a9d8f" },
    { name: "Diya (CS Lab)", bg: "#ffadad", shirt: "#e76f51" },
    { name: "Rohan (5th Floor)", bg: "#a8dadc", shirt: "#457b9d" },
    { name: "Meera (Library)", bg: "#cdb4db", shirt: "#6d597a" },
    { name: "Karthik (ECE)", bg: "#caffbf", shirt: "#2b9348" },
    { name: "Ananya (Dean's Rush)", bg: "#fdffb6", shirt: "#d94e2a" }
  ];

  const ITEMS = [
    {
      name: "Chai",
      bg: "#ffe5b4",
      freq: 330,
      svg: '<svg viewBox="0 0 48 48"><path d="M12 18h18l-2 20H14z" fill="#c97a40" stroke="#2c1d14" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="21" cy="18" rx="9" ry="3" fill="#e6a15c" stroke="#2c1d14" stroke-width="2.2"/><path d="M30 22h4a4 4 0 0 1 0 8h-4.5" fill="none" stroke="#2c1d14" stroke-width="2.5"/><path d="M17 12c0-2 2-3 2-5M24 12c0-2 2-3 2-5" fill="none" stroke="#2c1d14" stroke-width="2.2" stroke-linecap="round"/></svg>'
    },
    {
      name: "Samosa",
      bg: "#ffd6a5",
      freq: 392,
      svg: '<svg viewBox="0 0 48 48"><path d="M24 9L8 35a3 3 0 0 0 2.6 4.5h26.8A3 3 0 0 0 40 35L24 9z" fill="#e89838" stroke="#2c1d14" stroke-width="2.5" stroke-linejoin="round"/><path d="M16 30l8-5 8 5" fill="none" stroke="#b5651d" stroke-width="2.2" stroke-linecap="round"/><circle cx="35" cy="36" r="5" fill="#52b788" stroke="#2c1d14" stroke-width="2"/></svg>'
    },
    {
      name: "Maggi",
      bg: "#fff0a6",
      freq: 440,
      svg: '<svg viewBox="0 0 48 48"><path d="M8 22h32a16 16 0 0 1-32 0z" fill="#e63946" stroke="#2c1d14" stroke-width="2.5" stroke-linejoin="round"/><path d="M11 22c3-5 6-5 9 0s6-5 9 0 6-5 8 0" fill="#ffd166" stroke="#2c1d14" stroke-width="2.2"/><path d="M26 11l12 8M29 9l10 7" stroke="#2c1d14" stroke-width="2.3" stroke-linecap="round"/><circle cx="20" cy="18" r="2" fill="#2a9d5c"/><circle cx="28" cy="18" r="2" fill="#f77f00"/></svg>'
    },
    {
      name: "Dosa",
      bg: "#f7d4b2",
      freq: 494,
      svg: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="32" rx="18" ry="8" fill="#74c69d" stroke="#2c1d14" stroke-width="2.3"/><path d="M9 32L37 16l-5 19H12a3 3 0 0 1-3-3z" fill="#e09145" stroke="#2c1d14" stroke-width="2.5" stroke-linejoin="round"/><circle cx="34" cy="35" r="4" fill="#d94e2a" stroke="#2c1d14" stroke-width="2"/><circle cx="25" cy="37" r="3.5" fill="#fffdf8" stroke="#2c1d14" stroke-width="2"/></svg>'
    },
    {
      name: "Idli",
      bg: "#d8f3dc",
      freq: 523,
      svg: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="34" rx="18" ry="7" fill="#52b788" stroke="#2c1d14" stroke-width="2.3"/><ellipse cx="18" cy="27" rx="9" ry="6" fill="#fffdf8" stroke="#2c1d14" stroke-width="2.4"/><ellipse cx="30" cy="31" rx="9" ry="6" fill="#fffdf8" stroke="#2c1d14" stroke-width="2.4"/><circle cx="31" cy="21" r="4.5" fill="#e76f51" stroke="#2c1d14" stroke-width="2"/></svg>'
    },
    {
      name: "Coffee",
      bg: "#e6ccb2",
      freq: 587,
      svg: '<svg viewBox="0 0 48 48"><path d="M13 16h22l-2.5 23h-17z" fill="#7f4f24" stroke="#2c1d14" stroke-width="2.5" stroke-linejoin="round"/><rect x="11" y="12" width="26" height="5" rx="2.5" fill="#fffdf8" stroke="#2c1d14" stroke-width="2.4"/><rect x="15" y="23" width="18" height="8" rx="2" fill="#ddb892" stroke="#2c1d14" stroke-width="2"/><path d="M24 6v6" stroke="#2c1d14" stroke-width="2.5" stroke-linecap="round"/></svg>'
    }
  ];

  const ROUNDS = [3, 4, 5, 6, 7, 8];

  const shelfEl = document.getElementById("shelf");
  const slotsEl = document.getElementById("ticket-slots");
  const trayEl = document.getElementById("steel-tray");
  const msgEl = document.getElementById("counter-msg");
  const streakEl = document.getElementById("streak-badge");
  const tokensEl = document.getElementById("hud-tokens");
  const roundTagEl = document.getElementById("round-tag");
  const custNameEl = document.getElementById("customer-name");
  const custAvatarEl = document.getElementById("customer-avatar");
  const goBtn = document.getElementById("go-btn");
  const soundBtn = document.getElementById("sound-btn");

  if (!shelfEl || !slotsEl || !trayEl || !goBtn) return;

  let soundOn = true;
  let audioCtx = null;
  let phase = "idle";
  let roundIdx = 0;
  let sequence = [];
  let inputIdx = 0;
  let score = 0;
  let best = 0;
  try {
    best = Number(window.localStorage.getItem("trayup_canteen_memory_best") || 0);
  } catch (_) {
    best = 0;
  }
  let timers = [];

  function renderAvatar(cust) {
    custAvatarEl.style.background = cust.bg;
    custNameEl.textContent = cust.name;
    custAvatarEl.innerHTML =
      `<svg viewBox="0 0 36 36">` +
      `<path d="M6 34c1-7 6-10 12-10s11 3 12 10" fill="${cust.shirt}" stroke="#2c1d14" stroke-width="2.2"/>` +
      `<circle cx="18" cy="14" r="7.5" fill="#ffe0bd" stroke="#2c1d14" stroke-width="2.2"/>` +
      `<circle cx="15.5" cy="13.5" r="1.2" fill="#2c1d14"/><circle cx="20.5" cy="13.5" r="1.2" fill="#2c1d14"/>` +
      `<path d="M15.5 17c1.5 1.5 3.5 1.5 5 0" fill="none" stroke="#2c1d14" stroke-width="1.8" stroke-linecap="round"/>` +
      `</svg>`;
  }

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function sfx(freq, dur, wave) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave || "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.11, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.14));
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (dur || 0.14));
    } catch (_) {}
  }

  const cards = ITEMS.map((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "food-card";
    btn.disabled = true;
    btn.innerHTML =
      `<span class="key-cap">${idx + 1}</span>` +
      `<div class="icon-badge" style="background:${item.bg}">${item.svg}</div>` +
      `<span class="food-label">${item.name}</span>`;
    btn.addEventListener("click", () => pick(idx));
    shelfEl.appendChild(btn);
    return btn;
  });

  function setEnabled(flag) {
    cards.forEach((c) => {
      c.disabled = !flag;
    });
  }

  function updateHud() {
    tokensEl.textContent = String(Math.min(10, Math.floor(score / 3)));
    if (score > best) {
      best = score;
      try {
        window.localStorage.setItem("trayup_canteen_memory_best", String(best));
      } catch (_) {}
    }
    streakEl.textContent = `Score: ${score} · Best: ${best}`;
  }

  function renderSlots(mode, activePos) {
    slotsEl.textContent = "";
    sequence.forEach((itemIdx, pos) => {
      const span = document.createElement("span");
      if (mode === "show") {
        span.className = "t-chip" + (pos === activePos ? " lit" : "");
        span.textContent = ITEMS[itemIdx].name;
      } else if (mode === "play") {
        if (pos < inputIdx) {
          span.className = "t-chip done";
          span.textContent = `OK ${ITEMS[itemIdx].name}`;
        } else {
          span.className = "t-chip mystery" + (pos === inputIdx ? " next" : "");
          span.textContent = `#${pos + 1}`;
        }
      } else if (mode === "over") {
        span.className = "t-chip" + (pos < inputIdx ? " done" : (pos === inputIdx ? " wrong" : ""));
        span.textContent = ITEMS[itemIdx].name;
      }
      slotsEl.appendChild(span);
    });
  }

  function renderTray(pickedIndices) {
    trayEl.classList.remove("served");
    if (!pickedIndices.length) {
      trayEl.innerHTML = '<span class="tray-empty">Tap items below to place them on the tray</span>';
      return;
    }
    trayEl.innerHTML = pickedIndices
      .map((idx) => `<span class="tray-plate">${ITEMS[idx].svg}<span>${ITEMS[idx].name}</span></span>`)
      .join("");
  }

  function startRound() {
    clearTimers();
    phase = "show";
    inputIdx = 0;
    const len = ROUNDS[roundIdx];
    sequence = Array.from({ length: len }, () => Math.floor(Math.random() * ITEMS.length));
    setEnabled(false);
    updateHud();
    renderAvatar(CUSTOMERS[roundIdx % CUSTOMERS.length]);

    roundTagEl.className = "round-tag watch";
    roundTagEl.textContent = `Round ${roundIdx + 1}/6 · Watch`;
    msgEl.textContent = `Listen up! ${len} items on this order...`;
    trayEl.innerHTML = '<span class="tray-empty">Memorizing order...</span>';
    renderSlots("show", -1);

    const displayMs = Math.max(1600, 2600 - roundIdx * 120);
    const stepMs = Math.floor(displayMs / len);

    sequence.forEach((itemIdx, pos) => {
      timers.push(
        setTimeout(() => {
          cards.forEach((c) => c.classList.remove("lit"));
          cards[itemIdx].classList.add("lit");
          renderSlots("show", pos);
          sfx(ITEMS[itemIdx].freq, 0.14, "triangle");
        }, pos * stepMs + 220)
      );
    });

    timers.push(
      setTimeout(() => {
        cards.forEach((c) => c.classList.remove("lit"));
        phase = "play";
        roundTagEl.className = "round-tag play";
        roundTagEl.textContent = `Round ${roundIdx + 1}/6 · Serve!`;
        msgEl.textContent = `Build the tray in exact order (${len} items).`;
        renderSlots("play");
        renderTray([]);
        setEnabled(true);
      }, len * stepMs + 550)
    );
  }

  function pick(idx) {
    if (phase !== "play") return;
    const expected = sequence[inputIdx];
    const card = cards[idx];

    if (idx !== expected) {
      phase = "over";
      setEnabled(false);
      card.classList.add("bad");
      sfx(155, 0.28, "sawtooth");
      roundTagEl.className = "round-tag over";
      roundTagEl.textContent = "Wrong Order!";
      msgEl.textContent = `Oops! Put ${ITEMS[idx].name}, customer asked for ${ITEMS[expected].name}.`;
      renderSlots("over");
      goBtn.textContent = "Try Next Shift";
      goBtn.hidden = false;
      setTimeout(() => card.classList.remove("bad"), 380);
      if (window.TrayUpGameOver) {
        setTimeout(() => {
          window.TrayUpGameOver.show({
            game: "memory",
            score: score,
            best: best,
            onPlayAgain: () => {
              score = 0;
              roundIdx = 0;
              goBtn.hidden = true;
              startRound();
            }
          });
        }, 420);
      }
      return;
    }

    score += 1;
    inputIdx += 1;
    card.classList.add("good");
    sfx(ITEMS[idx].freq + 75, 0.11, "sine");
    setTimeout(() => card.classList.remove("good"), 180);
    updateHud();
    renderSlots("play");
    renderTray(sequence.slice(0, inputIdx));

    if (inputIdx >= sequence.length) {
      setEnabled(false);
      trayEl.classList.add("served");
      if (roundIdx + 1 >= ROUNDS.length) {
        phase = "won";
        roundTagEl.className = "round-tag play";
        roundTagEl.textContent = "Shift Complete!";
        msgEl.textContent = `All 6 students served! Score ${score} · +${Math.min(10, Math.floor(score / 3))} Tokens!`;
        sfx(660, 0.12, "triangle");
        setTimeout(() => sfx(880, 0.24, "triangle"), 130);
        goBtn.textContent = "Play Again";
        goBtn.hidden = false;
      } else {
        roundIdx += 1;
        phase = "show";
        msgEl.textContent = "Order up! Sliding tray to counter...";
        sfx(587, 0.12, "sine");
        timers.push(setTimeout(startRound, 800));
      }
    }
  }

  renderAvatar(CUSTOMERS[0]);
  updateHud();

  goBtn.addEventListener("click", () => {
    score = 0;
    roundIdx = 0;
    goBtn.hidden = true;
    startRound();
  });

  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      soundOn = !soundOn;
      soundBtn.textContent = soundOn ? "SFX On" : "Muted";
    });
  }

  document.addEventListener("keydown", (e) => {
    if (phase !== "play") return;
    const n = Number(e.key);
    if (n >= 1 && n <= ITEMS.length) pick(n - 1);
  });
})();
