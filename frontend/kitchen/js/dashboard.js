(function () {
  const demoMode = Boolean(window.trayMode?.isDemo?.());
  const statuses = ["received", "preparing", "ready"];
  const demoQueue = {
    received: [
      { id: 101, order_number: "TUP-4821", created_at: "10:24 AM", items: [{ name: "Masala Dosa", quantity: 2 }, { name: "Cold Coffee", quantity: 1 }] },
      { id: 102, order_number: "TUP-4825", created_at: "10:31 AM", items: [{ name: "Grilled Chicken Bowl", quantity: 1 }] }
    ],
    preparing: [{ id: 103, order_number: "TUP-4818", created_at: "10:11 AM", items: [{ name: "Paneer Butter Masala", quantity: 2 }] }],
    ready: [{ id: 104, order_number: "TUP-4809", created_at: "9:58 AM", items: [{ name: "Cheese Chilli Sandwich", quantity: 2 }, { name: "Mango Shake", quantity: 2 }] }]
  };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[c]);
  let queue = null;
  let lastLoadedAt = null;
  let stale = false;
  let loading = false;
  const seenOrderIds = new Set();
  let initialLoadComplete = false;

  const DELAY_THRESHOLD_MINUTES = 10;
  const DUE_SOON_MINUTES = 5;

  function elapsedSecondsFor(order) {
    const raw = order?.preparing_at || order?.paid_at || order?.created_at;
    if (!raw) return 0;
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, Math.floor((Date.now() - parsed) / 1000));
  }

  function formatDuration(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }

  function computePriority(order, status) {
    if (status === "ready") {
      return { label: "READY FOR PICKUP", tone: "normal", delayed: false };
    }
    const elapsedMins = Math.floor(elapsedSecondsFor(order) / 60);
    const totalQty = (order?.items || []).reduce((sum, item) => sum + Math.max(1, Number(item.quantity) || 1), 0);
    const delayed = elapsedMins >= DELAY_THRESHOLD_MINUTES;
    if (delayed) {
      return { label: `HIGH PRIORITY · DELAYED (${elapsedMins}m)`, tone: "danger", delayed: true };
    }
    if (elapsedMins >= DUE_SOON_MINUTES || totalQty >= 5 || order?.pickup_slot) {
      return { label: "MEDIUM PRIORITY · DUE SOON", tone: "warning", delayed: false };
    }
    return { label: "NORMAL PRIORITY", tone: "normal", delayed: false };
  }

  function tickPreparationTimers() {
    document.querySelectorAll("[data-timer-start]").forEach((el) => {
      const raw = el.getAttribute("data-timer-start");
      const parsed = raw ? Date.parse(raw) : NaN;
      if (Number.isNaN(parsed)) return;
      const secs = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
      el.textContent = `⏱ ${formatDuration(secs)}`;
    });
  }

  function updateTime() {
    document.getElementById("live-time").textContent = new Date().toLocaleString("en-IN", {
      weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    });
  }
  updateTime();
  const clock = setInterval(updateTime, 30000);
  const prepTimer = setInterval(tickPreparationTimers, 1000);
  window.addEventListener("pagehide", () => {
    clearInterval(clock);
    clearInterval(prepTimer);
  });

  function errorMessage(error) {
    if (error && error.status === 401) return "You are not signed in as kitchen staff. Sign in to view orders.";
    if (error && error.status === 403) return "This account does not have kitchen access.";
    if (error && typeof error.status !== "number") return "Could not reach the server. Check your connection and try again.";
    return (error && error.message) || "Could not refresh orders.";
  }

  function showError(error) {
    stale = true;
    const message = errorMessage(error);
    if (!queue) {
      document.getElementById("summary").textContent = message;
      statuses.forEach((status) => {
        const col = document.querySelector(`[data-status="${status}"]`);
        const heading = col.querySelector("h2");
        col.replaceChildren(heading);
        const p = document.createElement("p");
        p.className = "empty-state";
        p.textContent = status === "received" ? `${message} No orders are loaded.` : "No orders are loaded.";
        col.appendChild(p);
      });
      return;
    }
    render(queue, false);
    const summary = document.getElementById("summary");
    const warning = document.createElement("p");
    warning.className = "status danger";
    warning.textContent = `Could not refresh orders. Showing orders as of ${lastLoadedAt}.`;
    summary.appendChild(warning);
  }

  function render(nextQueue, isDemo) {
    queue = nextQueue;
    const counts = statuses.map((status) => Array.isArray(queue[status]) ? queue[status].length : 0);
    let delayedCount = 0;
    ["received", "preparing"].forEach((st) => {
      (Array.isArray(queue[st]) ? queue[st] : []).forEach((ord) => {
        if (computePriority(ord, st).delayed) delayedCount += 1;
      });
    });

    document.getElementById("summary").innerHTML =
      (isDemo ? '<div class="metric"><span>Mode</span><strong>Demo · sample data</strong></div>' : "") +
      [["New", counts[0]], ["Preparing", counts[1]], ["Ready for collection", counts[2]], ["Delayed alerts", delayedCount]]
        .map(([label, value]) => '<div class="metric"><span>' + label + '</span><strong>' + value + '</strong></div>').join("");
    statuses.forEach((status) => {
      const col = document.querySelector(`[data-status="${status}"]`);
      const heading = col.querySelector("h2").outerHTML;
      const orders = Array.isArray(queue[status]) ? queue[status] : [];
      const cards = orders.map((order) => {
        const id = Number(order.id);
        const safeId = Number.isInteger(id) && id > 0 ? String(id) : "";
        const items = (order.items || []).map((item) => "<li><span>" + Math.max(1, Number(item.quantity) || 1) + " × " +
          esc(item.item_name || item.name || item.menu_item_name || "Item") + "</span></li>").join("");
        const priority = computePriority(order, status);
        const timerStart = order.preparing_at || order.paid_at || order.created_at || "";
        const elapsedSecs = elapsedSecondsFor(order);
        const timerHtml = !Number.isNaN(Date.parse(timerStart))
          ? `<span class="order-prep-timer" data-timer-start="${esc(timerStart)}" style="font-size:12px;font-weight:700">⏱ ${esc(formatDuration(elapsedSecs))}</span>`
          : "";
        const slotBadge = order.pickup_slot
          ? `<div style="font-size:12px;margin:4px 0;color:var(--muted)">🕒 Pickup slot: <strong>${esc(order.pickup_slot)}</strong></div>`
          : "";
        const priorityBadge = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:4px 0"><span class="status ${esc(priority.tone)}" style="font-size:11px">${esc(priority.label)}</span>${timerHtml}</div>`;
        const delayedBanner = priority.delayed
          ? `<div class="status danger" style="margin:6px 0;display:block;font-size:12px">⚠ Delayed order alert — exceeds ${DELAY_THRESHOLD_MINUTES}m preparation target</div>`
          : "";
        const action = status === "received"
          ? '<button class="btn btn-primary" data-next="preparing">Start preparing</button>'
          : status === "preparing"
            ? '<button class="btn btn-primary" data-next="ready">Mark ready</button>'
            : '<a class="btn btn-secondary" href="./scanner.html">Hand over at the scanner</a>';
        return '<article class="order-ticket" data-order="' + safeId + '"><header><span>' + esc(order.order_number || "Order") +
          "</span><span>" + esc(order.created_at || "") + "</span></header>" +
          priorityBadge + slotBadge + delayedBanner +
          "<ul>" + items + "</ul>" + action + "</article>";
      }).join("");
      col.innerHTML = heading + (cards || '<div class="empty-state" style="background:transparent">No orders</div>');
      if (stale) col.querySelectorAll("[data-next]").forEach((button) => { button.disabled = true; });
    });
  }

  async function load() {
    if (demoMode) {
      render(demoQueue, true);
      return;
    }
    if (loading) return;
    loading = true;
    try {
      const response = await trayApi.get("/kitchen/orders");
      const nextQueue = response?.data?.queue || {};
      const incomingReceived = Array.isArray(nextQueue.received) ? nextQueue.received : [];
      incomingReceived.forEach((ord) => {
        if (ord && ord.id != null) {
          if (initialLoadComplete && !seenOrderIds.has(ord.id) && window.trayNotify) {
            window.trayNotify(`New incoming order: ${ord.order_number || ord.id}`);
          }
          seenOrderIds.add(ord.id);
        }
      });
      initialLoadComplete = true;
      queue = nextQueue;
      stale = false;
      lastLoadedAt = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      render(queue, false);
    } catch (error) {
      showError(error);
    } finally {
      loading = false;
    }
  }

    document.getElementById("kitchen-board").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-next]");
    if (!button || stale) return;
    const ticket = button.closest("[data-order]");
    if (!ticket || !ticket.dataset.order) return;

    if (demoMode) {
      const from = statuses.find((status) => queue[status].some((order) => String(order.id) === ticket.dataset.order));
      const orderIndex = queue[from].findIndex((order) => String(order.id) === ticket.dataset.order);
      const [order] = queue[from].splice(orderIndex, 1);
      queue[button.dataset.next].push(order);
      render(queue, true);
      trayNotify("Demo only: nothing was saved.");
      return;
    }

    button.disabled = true;
    try {
      await trayApi.patch("/kitchen/orders/" + ticket.dataset.order + "/status", { status: button.dataset.next });
      trayNotify("Order status updated.");
      await load();
    } catch (error) {
      trayNotify(errorMessage(error));
      await load();
    }
  });

  const pendingSection = document.getElementById("pending-confirmations");
  async function loadPendingConfirmations() {
    if (demoMode || !pendingSection) return;
    try {
      const response = await trayApi.get("/kitchen/orders/pending-confirmation");
      const orders = Array.isArray(response?.data?.orders) ? response.data.orders : [];
      if (!orders.length) {
        pendingSection.hidden = true;
        pendingSection.innerHTML = "";
        return;
      }
      pendingSection.hidden = false;
      pendingSection.innerHTML = `<div class="card" style="margin:14px 0;padding:16px"><h2>UPI payments awaiting confirmation (${orders.length})</h2>` +
        orders.map((order) => {
          const id = Number(order.id);
          const safeId = Number.isInteger(id) && id > 0 ? String(id) : "";
          const amount = (Number(order.total_paise || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
          return `<div class="order-ticket" data-pending-order="${safeId}" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">` +
            `<div><strong>${esc(order.order_number || safeId)}</strong> · ₹${amount}` +
            (order.customer_name ? ` · ${esc(order.customer_name)}` : "") + `</div>` +
            `<div style="display:flex;gap:8px"><button class="btn btn-primary" type="button" data-confirm-payment="${safeId}">Confirm payment</button>` +
            `<button class="btn btn-secondary" type="button" data-reject-payment="${safeId}">Reject</button></div></div>`;
        }).join("") + `</div>`;
    } catch (_) {}
  }

  pendingSection?.addEventListener("click", async (event) => {
    const confirmBtn = event.target.closest("[data-confirm-payment]");
    const rejectBtn = event.target.closest("[data-reject-payment]");
    if (confirmBtn) {
      const id = confirmBtn.dataset.confirmPayment;
      confirmBtn.disabled = true;
      try {
        await trayApi.post(`/kitchen/orders/${id}/confirm-payment`, {});
        trayNotify("UPI payment confirmed.");
        await Promise.all([load(), loadPendingConfirmations()]);
      } catch (error) {
        confirmBtn.disabled = false;
        trayNotify(errorMessage(error));
      }
    } else if (rejectBtn) {
      const id = rejectBtn.dataset.rejectPayment;
      const reason = window.prompt("Reason for rejecting this UPI payment claim:", "UTR not found in bank statement");
      if (reason === null) return;
      rejectBtn.disabled = true;
      try {
        await trayApi.post(`/kitchen/orders/${id}/reject-payment`, { reason: reason.trim() || "Payment not received" });
        trayNotify("UPI payment rejected.");
        await Promise.all([load(), loadPendingConfirmations()]);
      } catch (error) {
        rejectBtn.disabled = false;
        trayNotify(errorMessage(error));
      }
    }
  });

  document.getElementById("logout").addEventListener("click", async () => {
    const button = document.getElementById("logout");
    button.disabled = true;
    if (demoMode) {
      window.trayMode.exitDemo();
      window.location.href = "./login.html";
      return;
    }
    try {
      await trayAuth.logout();
      window.location.href = "./login.html";
    } catch (_) {
      button.disabled = false;
      trayNotify("Could not sign out. Check your connection and try again.");
    }
  });

    if (!demoMode) {
      trayAuth.currentUser().then((res) => {
        const staffNameEl = document.getElementById("staff-name");
        if (staffNameEl && res?.data?.name) staffNameEl.textContent = res.data.name;
      }).catch(() => {});
    }
    load();
    loadPendingConfirmations();
    if (!demoMode) {
      const poll = setInterval(() => { load(); loadPendingConfirmations(); }, 15000);
      window.addEventListener("pagehide", () => clearInterval(poll));
    }
})();
