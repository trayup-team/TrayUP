// Wallet and history for the TrayUP arcade hub.
//
// The arcade games are Free Play only. They cannot be re-simulated on the server, so they
// award no tokens. This script still shows a signed-in student's wallet balance, the
// 200-token expiry countdown and the token history, because those balances are real and
// can be spent at checkout. It never switches the hub into a reward mode.
//
// Classic script: runs under the same-origin CSP and in the jsdom test harness.
(function () {
  "use strict";

  var FREE_REASON = "These games are Free Play only and award no tokens. Your wallet balance still works at checkout.";

  // Titles for older token rows that still name a game from the previous arcade.
  var LEGACY_GAME_TITLES = {
    stack_burger: "Stack the Burger",
    order_memory: "Order Memory Rush",
    dino_runner: "Campus Dino Sprint",
    flappy_bird: "Flappy Canteen",
    snake_classic: "Campus Snake",
    hopy_jumper: "Hopy Cyber Jumper"
  };

  var body = document.body;
  if (!body) return;

  var modeBadge = document.getElementById("game-mode-badge");
  var modeReason = document.getElementById("game-mode-reason");
  var dailyProgress = document.getElementById("daily-progress");
  var walletProgress = document.getElementById("wallet-progress");
  var dailyBar = document.getElementById("daily-progress-bar");
  var walletBar = document.getElementById("wallet-progress-bar");
  var discountValue = document.getElementById("discount-value");
  var maxBanner = document.getElementById("max-wallet-banner");
  var countdown = document.getElementById("wallet-countdown");
  var acknowledgeButton = document.getElementById("ack-max-warning");
  var historySection = document.getElementById("wallet-history-section");
  var loadHistoryBtn = document.getElementById("load-wallet-history");
  var historyList = document.getElementById("wallet-history-list");

  var wallet = null;
  var countdownInterval = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch];
    });
  }

  function parseJsonAttr(raw) {
    if (!raw || raw.indexOf("__") === 0) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function readSavedStudent() {
    try {
      var raw = window.localStorage ? window.localStorage.getItem("trayup-user") : null;
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && String(parsed.role || "").toUpperCase() === "STUDENT" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function setFreeMode(reason) {
    if (modeBadge) {
      modeBadge.textContent = "Free Play mode";
      modeBadge.classList.add("is-free");
      modeBadge.classList.remove("is-reward");
    }
    if (modeReason) {
      modeReason.textContent = reason || FREE_REASON;
    }
  }

  function setText(el, value) {
    if (el) el.textContent = value;
  }

  function setBar(el, percent) {
    if (el) el.style.width = percent + "%";
  }

  function stopCountdown() {
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = null;
    setText(countdown, "");
  }

  function startCountdown(expiresAt) {
    stopCountdown();
    if (!countdown) return;
    var target = new Date(expiresAt).getTime();
    var tick = function () {
      var remaining = Math.max(0, target - Date.now());
      var hours = Math.floor(remaining / 3600000);
      var minutes = Math.floor((remaining % 3600000) / 60000);
      var seconds = Math.floor((remaining % 60000) / 1000);
      countdown.textContent = remaining <= 0
        ? "Expiry is due. Refresh your wallet to see the updated balance."
        : hours + "h " + String(minutes).padStart(2, "0") + "m " + String(seconds).padStart(2, "0") + "s";
    };
    tick();
    countdownInterval = setInterval(tick, 1000);
  }

  function renderWallet(data) {
    if (!data) return;
    wallet = data;
    setText(dailyProgress, data.earned_today + " / " + data.daily_cap);
    setText(walletProgress, data.balance + " / " + data.max_cap);
    setText(discountValue, data.discount_percent + "% off");
    setBar(dailyBar, Math.min(100, (data.earned_today / Math.max(1, data.daily_cap)) * 100));
    setBar(walletBar, Math.min(100, (data.balance / Math.max(1, data.max_cap)) * 100));

    var full = Number(data.balance) >= Number(data.max_cap);
    if (maxBanner) maxBanner.hidden = !full;
    if (acknowledgeButton) acknowledgeButton.hidden = !data.show_max_warning;
    if (full && data.expires_at) startCountdown(data.expires_at);
    else stopCountdown();
    if (historySection) historySection.hidden = false;
  }

  function fetchWallet() {
    if (typeof window.trayApi === "undefined") return;
    window.trayApi.get("/games/wallet").then(function (response) {
      renderWallet(response.data);
    }).catch(function (error) {
      setFreeMode(error && error.status === 401
        ? "Sign in as a student to see your token wallet. Free Play is open to everyone."
        : "Your token wallet is unavailable right now. Free Play is still open.");
    });
  }

  function gameTitle(key) {
    return LEGACY_GAME_TITLES[key] || "";
  }

  function renderHistoryRows(items) {
    if (!items.length) {
      historyList.innerHTML = "<p class=\"history-empty\">No token transactions yet.</p>";
      return;
    }
    historyList.innerHTML = items.map(function (tx) {
      var delta = Number(tx.delta || 0);
      var sign = delta > 0 ? "+" + delta : String(delta);
      var cls = delta > 0 ? "is-credit" : "is-debit";
      var label = tx.reason_label || tx.reason || "";
      var when = tx.created_at ? new Date(tx.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";
      var parts = [];
      var title = gameTitle(tx.game_type);
      if (title) parts.push(title);
      if (tx.order_number) parts.push("Order " + tx.order_number);
      if (tx.note) parts.push(tx.note);
      var extra = parts.length ? " · " + escapeHtml(parts.join(" · ")) : "";
      return "<div class=\"history-row\">" +
        "<div><strong>" + escapeHtml(label) + "</strong><small>" + escapeHtml(when) + extra + "</small></div>" +
        "<div class=\"history-amount " + cls + "\"><strong>" + escapeHtml(sign) + " tokens</strong></div>" +
        "</div>";
    }).join("");
  }

  function loadWalletHistory() {
    if (!historyList || typeof window.trayApi === "undefined") return;
    if (!historyList.hidden && historyList.dataset.loaded === "true") {
      historyList.hidden = true;
      loadHistoryBtn.textContent = "View token history";
      return;
    }
    loadHistoryBtn.disabled = true;
    loadHistoryBtn.textContent = "Loading…";
    window.trayApi.get("/games/history?limit=20").then(function (response) {
      if (response && response.data && response.data.wallet) renderWallet(response.data.wallet);
      historyList.dataset.loaded = "true";
      historyList.hidden = false;
      loadHistoryBtn.textContent = "Hide token history";
      renderHistoryRows((response && response.data && response.data.transactions) || []);
    }).catch(function (error) {
      historyList.hidden = false;
      historyList.innerHTML = "<p class=\"history-empty\">" + escapeHtml((error && error.message) || "Could not load token history.") + "</p>";
      loadHistoryBtn.textContent = "View token history";
    }).then(function () {
      loadHistoryBtn.disabled = false;
    });
  }

  // Start-up. The guest path makes no API call. Only a signed-in student, or a page the
  // server marked as a reward page, asks for the wallet.
  var savedStudent = readSavedStudent();
  var serverRenderedWallet = parseJsonAttr(body.getAttribute("data-game-wallet"));
  var rawMode = String(body.getAttribute("data-game-mode") || "");
  var shouldFetchWallet = Boolean(savedStudent) || rawMode === "reward";

  if (loadHistoryBtn) loadHistoryBtn.addEventListener("click", loadWalletHistory);
  if (acknowledgeButton) {
    acknowledgeButton.addEventListener("click", function () {
      if (!wallet || Number(wallet.balance) < 200) return;
      window.trayApi.post("/games/wallet/ack-max-warning", {}).then(function (response) {
        renderWallet(response.data);
      }).catch(function () {
        // The warning stays visible if the acknowledgement fails.
      });
    });
  }
  window.addEventListener("pagehide", stopCountdown);

  setFreeMode();
  if (serverRenderedWallet) renderWallet(serverRenderedWallet);
  if (shouldFetchWallet) fetchWallet();
})();
