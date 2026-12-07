// Rewards & Arcade administration. Displays live token metrics, per-game verification analytics,
// enable/pause controls, suspicious rejection alerts, student wallet search, and audited adjustments.
(function () {
  "use strict";

  const ui = window.trayUI;
  const root = document.querySelector(".admin-content");

  const REASON_LABEL = {
    game_reward: "Game reward",
    order_discount: "Order discount",
    order_refund: "Order refund restore",
    max_cap_expired: "24h cap expiry",
    admin_adjustment: "Admin adjustment"
  };

  let overview = null;
  let wallets = [];
  let searchQuery = "";
  let selectedDetail = null;
  let draftDelta = "";
  let draftReason = "";
  let adjustError = null;
  let busy = false;
  let notice = null;

  function statCard(label, value, subtext) {
    return ui.el("div", { class: "card", style: "padding:14px 16px" }, [
      ui.el("div", { class: "ui-muted", style: "font-size:12px;text-transform:uppercase;letter-spacing:.04em", text: label }),
      ui.el("strong", { style: "display:block;font-size:24px;margin:6px 0 4px;font-variant-numeric:tabular-nums", text: String(value) }),
      subtext ? ui.el("div", { class: "ui-muted", style: "font-size:12px", text: subtext }) : null
    ]);
  }

  function gameRow(game) {
    const enabled = Boolean(game.is_enabled);
    const toggleBtn = ui.el("button", {
      class: enabled ? "btn btn-secondary" : "btn btn-primary",
      type: "button",
      disabled: busy,
      dataset: {
        toggleGame: game.game_type,
        nextEnabled: enabled ? "false" : "true"
      },
      text: enabled ? "Pause rewards" : "Enable rewards"
    });
    return ui.el("tr", null, [
      ui.el("td", null, [
        ui.el("strong", { text: game.title || game.game_type }),
        ui.el("div", { class: "ui-muted", style: "font-size:12px", text: `${game.category || ""} · ${game.reward_rule || ""}` })
      ]),
      ui.el("td", null, [
        ui.el("span", {
          class: enabled ? "status" : "status warning",
          text: enabled ? "Active" : "Paused"
        })
      ]),
      ui.el("td", { class: "ui-num", text: String(game.completed_sessions || 0) }),
      ui.el("td", { class: "ui-num", text: String(game.rejected_sessions || 0) }),
      ui.el("td", { class: "ui-num", text: `${game.avg_score ?? 0} / ${game.max_score ?? 0}` }),
      ui.el("td", { class: "ui-num", text: String(game.tokens_awarded || 0) }),
      ui.el("td", null, [toggleBtn])
    ]);
  }

  function suspiciousRow(item) {
    return ui.el("tr", null, [
      ui.el("td", null, [
        ui.el("strong", { text: item.name || `Student #${item.user_id}` }),
        ui.el("div", { class: "ui-muted", style: "font-size:12px", text: item.email || "" })
      ]),
      ui.el("td", { class: "ui-num", text: String(item.rejected_attempts_24h || 0) }),
      ui.el("td", { text: item.last_rejected_at ? ui.formatTime(item.last_rejected_at) : "—" }),
      ui.el("td", null, [
        ui.el("button", {
          class: "btn btn-secondary",
          type: "button",
          disabled: busy,
          dataset: { inspectUser: String(item.user_id) },
          text: "Inspect wallet"
        })
      ])
    ]);
  }

  function walletRow(w) {
    const isSelected = selectedDetail && selectedDetail.student && selectedDetail.student.id === w.user_id;
    return ui.el("tr", null, [
      ui.el("td", null, [
        ui.el("strong", { text: w.name || `Student #${w.user_id}` }),
        ui.el("div", { class: "ui-muted", style: "font-size:12px", text: `${w.email || ""}${w.mobile_number ? " · " + w.mobile_number : ""}` })
      ]),
      ui.el("td", { class: "ui-num", text: `${w.balance} / 200` }),
      ui.el("td", { class: "ui-num", text: `${w.discount_percent}%` }),
      ui.el("td", { class: "ui-num", text: `${w.earned_today} / 50` }),
      ui.el("td", { text: w.expires_at ? ui.formatTime(w.expires_at) : "—" }),
      ui.el("td", null, [
        ui.el("button", {
          class: isSelected ? "btn btn-primary" : "btn btn-secondary",
          type: "button",
          disabled: busy,
          dataset: { inspectUser: String(w.user_id) },
          text: isSelected ? "Viewing" : "Inspect / Adjust"
        })
      ])
    ]);
  }

  function renderDetailPanel() {
    if (!selectedDetail) return null;
    const student = selectedDetail.student;
    const wallet = selectedDetail.wallet;
    const transactions = selectedDetail.transactions || [];
    const sessions = selectedDetail.sessions || [];

    const deltaInput = ui.el("input", {
      name: "delta",
      type: "number",
      min: "-200",
      max: "200",
      step: "1",
      required: true,
      value: draftDelta,
      placeholder: "e.g. 20 or -20"
    });
    const reasonInput = ui.el("input", {
      name: "reason",
      type: "text",
      maxlength: "200",
      required: true,
      value: draftReason,
      placeholder: "Mandatory audit note (3–200 chars)"
    });

    const adjustForm = ui.el("form", {
      dataset: { adjustUser: String(student.id) },
      class: "ui-form",
      style: "margin:14px 0 18px;padding:14px;border:1px solid var(--line);border-radius:8px;background:#fafbfa"
    }, [
      ui.el("label", { class: "ui-field" }, [
        "Token delta (+ credit / − debit)",
        deltaInput,
        ui.el("span", { class: "ui-hint", text: `Resulting balance must stay within 0..200 (current: ${wallet.balance}).` })
      ]),
      ui.el("label", { class: "ui-field" }, [
        "Audit reason",
        reasonInput,
        ui.el("span", { class: "ui-hint", text: "Recorded permanently in token_transactions." })
      ]),
      ui.el("div", { class: "ui-row-actions" }, [
        ui.el("button", { class: "btn btn-primary", type: "submit", disabled: busy, text: busy ? "Saving…" : "Apply adjustment" }),
        ui.el("button", { class: "btn btn-secondary", type: "button", dataset: { closeDetail: "1" }, text: "Close" })
      ]),
      adjustError ? ui.el("div", { class: "ui-error", style: "grid-column:1 / -1", text: adjustError }) : null
    ]);

    const txRows = transactions.map((tx) => {
      const sign = tx.delta > 0 ? `+${tx.delta}` : String(tx.delta);
      const contextBits = [];
      if (tx.game_type) contextBits.push(tx.game_type);
      if (tx.order_number) contextBits.push(`Order ${tx.order_number}`);
      if (tx.note) contextBits.push(tx.note);
      return ui.el("tr", null, [
        ui.el("td", { text: ui.formatTime(tx.created_at) || "—" }),
        ui.el("td", { text: REASON_LABEL[tx.reason] || tx.reason }),
        ui.el("td", { class: "ui-num", text: sign }),
        ui.el("td", { text: contextBits.join(" · ") || "—" })
      ]);
    });

    const sessionRows = sessions.map((s) => ui.el("tr", null, [
      ui.el("td", { text: ui.formatTime(s.started_at) || "—" }),
      ui.el("td", { text: s.game_type }),
      ui.el("td", null, [
        ui.el("span", {
          class: s.status === "rejected" ? "status danger" : s.status === "completed" ? "status" : "status warning",
          text: s.status
        })
      ]),
      ui.el("td", { class: "ui-num", text: String(s.score) }),
      ui.el("td", { class: "ui-num", text: String(s.tokens_awarded) })
    ]));

    return ui.el("div", { class: "card", style: "padding:18px;margin-top:20px" }, [
      ui.el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap" }, [
        ui.el("div", null, [
          ui.el("h2", { style: "margin:0;font-size:18px", text: `Student Wallet — ${student.name}` }),
          ui.el("div", { class: "ui-muted", style: "font-size:13px;margin-top:4px", text: `ID #${student.id} · ${student.email}${student.mobile_number ? " · " + student.mobile_number : ""}` })
        ]),
        ui.el("div", { style: "font-weight:700", text: `Balance: ${wallet.balance} / ${wallet.max_cap} tokens (${wallet.discount_percent}% off) · Earned today: ${wallet.earned_today}/${wallet.daily_cap}` })
      ]),
      adjustForm,
      ui.el("div", { style: "display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))" }, [
        ui.el("div", null, [
          ui.el("h3", { style: "font-size:15px;margin:0 0 8px", text: "Recent token ledger" }),
          ui.table(
            [{ label: "When" }, { label: "Reason" }, { label: "Delta", numeric: true }, { label: "Details" }],
            txRows
          )
        ]),
        ui.el("div", null, [
          ui.el("h3", { style: "font-size:15px;margin:0 0 8px", text: "Recent game sessions" }),
          ui.table(
            [{ label: "Started" }, { label: "Game" }, { label: "Status" }, { label: "Score", numeric: true }, { label: "Tokens", numeric: true }],
            sessionRows
          )
        ])
      ])
    ]);
  }

  function render() {
    if (!overview) return;
    const s = overview.summary || {};
    const games = overview.games || [];
    const suspicious = overview.suspicious_activity || [];

    const searchInput = ui.el("input", {
      name: "q",
      type: "search",
      value: searchQuery,
      placeholder: "Search by student name, email, phone, or ID…"
    });
    const searchForm = ui.el("form", { id: "wallet-search-form", class: "ui-toolbar" }, [
      ui.el("label", { class: "ui-field", style: "min-width:260px;flex:1" }, ["Find student wallet", searchInput]),
      ui.el("button", { class: "btn btn-primary", type: "submit", disabled: busy, text: "Search" }),
      searchQuery
        ? ui.el("button", { class: "btn btn-secondary", type: "button", dataset: { clearSearch: "1" }, text: "Clear" })
        : null
    ]);

    const refreshBtn = ui.el("button", {
      class: "btn btn-secondary",
      type: "button",
      disabled: busy,
      dataset: { refreshRewards: "1" },
      text: "Refresh"
    });

    root.replaceChildren(
      ui.header("Rewards & Arcade", refreshBtn),
      ui.el("p", {
        class: "ui-muted",
        style: "margin-top:8px",
        text: "10 tokens = 1% checkout discount (max 50 earned/day, 200 wallet cap with 24-hour auto-expiry). All game scores are re-simulated server-side before crediting tokens."
      }),
      ...(notice ? [notice] : []),
      ui.el("div", { class: "ui-grid", style: "margin-top:18px" }, [
        statCard("Tokens currently held", s.tokens_currently_held || 0, `${s.full_wallets_count || 0} full (200-token) wallets`),
        statCard("Earned today (IST)", s.tokens_earned_today || 0, `${s.tokens_earned_all_time || 0} earned all-time`),
        statCard("Redeemed at checkout", s.tokens_redeemed || 0, "Applied to student orders"),
        statCard("Restored on refunds", s.tokens_refunded || 0, "Cancelled or refunded orders"),
        statCard("Expired at 24h cap", s.tokens_expired || 0, "Unspent full-wallet expiries")
      ]),
      ui.el("div", { class: "ui-section" }, [
        ui.el("h2", { text: "Mini-game verification & availability" }),
        ui.table(
          [
            { label: "Game" },
            { label: "Reward status" },
            { label: "Verified rounds", numeric: true },
            { label: "Rejected rounds", numeric: true },
            { label: "Avg / Max score", numeric: true },
            { label: "Tokens credited", numeric: true },
            { label: "" }
          ],
          games.map(gameRow)
        )
      ]),
      suspicious.length
        ? ui.el("div", { class: "ui-section" }, [
          ui.el("h2", { text: "Suspicious repeated rejections (last 24 hours)" }),
          ui.table(
            [
              { label: "Student" },
              { label: "Rejected submissions", numeric: true },
              { label: "Last rejection" },
              { label: "" }
            ],
            suspicious.map(suspiciousRow)
          )
        ])
        : null,
      ui.el("div", { class: "ui-section" }, [
        ui.el("h2", { text: "Student wallets" }),
        searchForm,
        ui.table(
          [
            { label: "Student" },
            { label: "Balance", numeric: true },
            { label: "Discount", numeric: true },
            { label: "Today", numeric: true },
            { label: "Full-cap expiry" },
            { label: "" }
          ],
          wallets.map(walletRow)
        ),
        renderDetailPanel()
      ])
    );
  }

  function say(text, tone) {
    notice = ui.notice(text, tone);
    render();
    setTimeout(() => {
      notice = null;
      if (overview) render();
    }, 6000);
  }

  async function loadAll() {
    try {
      const [overviewRes, walletsRes] = await Promise.all([
        trayApi.get("/admin/rewards/overview"),
        trayApi.get(`/admin/rewards/wallets?q=${encodeURIComponent(searchQuery)}`)
      ]);
      overview = overviewRes.data || {};
      wallets = (walletsRes.data && walletsRes.data.wallets) || [];
      render();
    } catch (error) {
      root.replaceChildren(ui.header("Rewards & Arcade"), ui.errorNotice(error));
    }
  }

  async function inspectStudent(userId) {
    busy = true;
    adjustError = null;
    draftDelta = "";
    draftReason = "";
    render();
    try {
      const res = await trayApi.get(`/admin/rewards/wallets/${userId}`);
      selectedDetail = res.data || null;
      busy = false;
      render();
    } catch (error) {
      busy = false;
      say(error.message || ui.describeError(error).text, "danger");
    }
  }

  async function toggleGame(gameType, nextEnabled) {
    busy = true;
    render();
    try {
      const res = await trayApi.patch("/admin/rewards/games", {
        game_type: gameType,
        is_enabled: nextEnabled
      });
      overview = res.data || overview;
      busy = false;
      say(nextEnabled ? `Reward Mode enabled for ${gameType}.` : `Reward Mode paused for ${gameType}.`, "ok");
    } catch (error) {
      busy = false;
      say(error.message || ui.describeError(error).text, "danger");
    }
  }

  async function submitAdjustment(form) {
    const userId = Number(form.dataset.adjustUser);
    const data = new FormData(form);
    const rawDelta = String(data.get("delta") || "").trim();
    const delta = Number(rawDelta);
    const reason = String(data.get("reason") || "").trim();
    draftDelta = rawDelta;
    draftReason = reason;

    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 200) {
      adjustError = "Enter a non-zero whole number between -200 and 200.";
      render();
      return;
    }
    if (reason.length < 3 || reason.length > 200) {
      adjustError = "Enter an audit reason between 3 and 200 characters.";
      render();
      return;
    }

    busy = true;
    adjustError = null;
    render();
    try {
      const res = await trayApi.post(`/admin/rewards/wallets/${userId}/adjust`, { delta, reason });
      selectedDetail = res.data || selectedDetail;
      draftDelta = "";
      draftReason = "";
      busy = false;
      say(`Wallet adjusted by ${delta > 0 ? "+" + delta : delta} tokens.`, "ok");
      await loadAll();
    } catch (error) {
      busy = false;
      const fields = ui.fieldErrors(error);
      adjustError = fields.delta || fields.reason || error.message || ui.describeError(error).text;
      render();
    }
  }

  root.addEventListener("click", (event) => {
    const toggleBtn = event.target.closest("[data-toggle-game]");
    const inspectBtn = event.target.closest("[data-inspect-user]");
    const closeBtn = event.target.closest("[data-close-detail]");
    const clearBtn = event.target.closest("[data-clear-search]");
    const refreshBtn = event.target.closest("[data-refresh-rewards]");

    if (toggleBtn && !toggleBtn.disabled) {
      toggleGame(toggleBtn.dataset.toggleGame, toggleBtn.dataset.nextEnabled === "true");
    } else if (inspectBtn && !inspectBtn.disabled) {
      inspectStudent(Number(inspectBtn.dataset.inspectUser));
    } else if (closeBtn) {
      selectedDetail = null;
      adjustError = null;
      render();
    } else if (clearBtn) {
      searchQuery = "";
      loadAll();
    } else if (refreshBtn && !refreshBtn.disabled) {
      loadAll();
    }
  });

  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (form.id === "wallet-search-form") {
      const data = new FormData(form);
      searchQuery = String(data.get("q") || "").trim();
      loadAll();
    } else if (form.dataset && form.dataset.adjustUser) {
      submitAdjustment(form);
    }
  });

  loadAll();
})();
