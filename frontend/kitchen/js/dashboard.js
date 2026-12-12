/* Client-side script for TrayUP kitchen (dashboard). */
(function () {
  const demoMode = Boolean(window.trayMode?.isDemo?.());
  const statuses = ["received", "preparing", "ready"];
  const DELAY_THRESHOLD_MINUTES = 12;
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
  let activeCanteen = "all";

  const canteenSelect = document.getElementById("kitchen-canteen-filter");
  let soundEnabled = true;
  let unreadNotifs = 0;
  const kitchenFeed = [];
  const knownOrderIds = new Set();
  const knownPendingPaymentIds = new Set();
  let ordersSeeded = false;
  let pendingSeeded = false;

  const notifBtn = document.getElementById("kitchen-notif-btn");
  const notifCountEl = document.getElementById("kitchen-notif-count");
  const notifDrawer = document.getElementById("kitchen-notif-drawer");
  const notifList = document.getElementById("kitchen-notif-list");
  const notifClearBtn = document.getElementById("kitchen-notif-clear");
  const desktopNotifBtn = document.getElementById("kitchen-enable-desktop-notif");
  const soundToggleBtn = document.getElementById("kitchen-sound-toggle");

  function renderKitchenNotifFeed() {
    if (notifCountEl) {
      notifCountEl.hidden = unreadNotifs <= 0;
      notifCountEl.textContent = unreadNotifs > 99 ? "99+" : String(unreadNotifs);
    }
    if (!notifList) return;
    if (!kitchenFeed.length) {
      notifList.innerHTML = '<p class="kitchen-notif-empty">New UPI payment claims and incoming kitchen orders will appear here live.</p>';
      return;
    }
    notifList.innerHTML = kitchenFeed.slice(0, 20).map((item) =>
      `<div class="kitchen-notif-item is-${esc(item.kind)}">` +
      `<div class="kitchen-notif-item-top"><strong>${esc(item.title)}</strong><span>${esc(item.time)}</span></div>` +
      `<p>${esc(item.body)}</p></div>`
    ).join("");
  }

  function pushKitchenNotification(kind, title, body) {
    const time = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    kitchenFeed.unshift({ kind, title, body, time });
    if (kitchenFeed.length > 30) kitchenFeed.pop();
    unreadNotifs += 1;
    renderKitchenNotifFeed();
    if (typeof trayNotify === "function" && typeof trayNotify.push === "function") {
      trayNotify.push(title, body, { type: kind, sound: soundEnabled, duration: 7000 });
    } else if (typeof trayNotify === "function") {
      trayNotify(`${title}: ${body}`);
    }
  }

  notifBtn?.addEventListener("click", () => {
    if (!notifDrawer) return;
    const willOpen = notifDrawer.hidden;
    notifDrawer.hidden = !willOpen;
    notifBtn.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      unreadNotifs = 0;
      renderKitchenNotifFeed();
    }
  });
  notifClearBtn?.addEventListener("click", () => {
    kitchenFeed.length = 0;
    unreadNotifs = 0;
    renderKitchenNotifFeed();
  });
  desktopNotifBtn?.addEventListener("click", () => {
    if (typeof trayNotify?.requestPermission === "function") {
      trayNotify.requestPermission().then((perm) => {
        if (perm === "granted") {
          desktopNotifBtn.textContent = "Alerts enabled";
          desktopNotifBtn.disabled = true;
          trayNotify("Desktop alerts enabled for kitchen payments and orders.", { title: "Alerts Ready", type: "success" });
        }
      });
    }
  });
  soundToggleBtn?.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.classList.toggle("is-on", soundEnabled);
    soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundToggleBtn.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
  });



  function updateTime() {
    document.getElementById("live-time").textContent = new Date().toLocaleString("en-IN", {
      weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    });
  }
  updateTime();
  const clock = setInterval(updateTime, 30000);
  window.addEventListener("pagehide", () => clearInterval(clock));

  function elapsedMinutesFor(order) {
    const raw = order?.created_at;
    if (!raw) return null;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    return Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 60000));
  }

  function formatOrderTimestamp(raw) {
    if (!raw) return "";
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return String(raw);
    return parsed.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }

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
    ["received", "preparing"].forEach((status) => {
      (Array.isArray(queue[status]) ? queue[status] : []).forEach((order) => {
        const mins = elapsedMinutesFor(order);
        if (mins !== null && mins >= DELAY_THRESHOLD_MINUTES) delayedCount += 1;
      });
    });

    document.getElementById("summary").innerHTML =
      (isDemo ? '<div class="metric"><span>Mode</span><strong>Demo · sample data</strong></div>' : "") +
      [["New", counts[0]], ["Preparing", counts[1]], ["Ready for collection", counts[2]]]
        .map(([label, value]) => '<div class="metric"><span>' + label + "</span><strong>" + value + "</strong></div>").join("") +
      (delayedCount > 0 ? '<div class="metric"><span>Delayed (&gt;12m)</span><strong style="color:#d93025">' + delayedCount + "</strong></div>" : "");

    statuses.forEach((status) => {
      const col = document.querySelector(`[data-status="${status}"]`);
      const heading = col.querySelector("h2").outerHTML;
      const orders = Array.isArray(queue[status]) ? queue[status] : [];
      const cards = orders.map((order) => {
        const id = Number(order.id);
        const safeId = Number.isInteger(id) && id > 0 ? String(id) : "";
        const mins = elapsedMinutesFor(order);
        const isDelayed = status !== "ready" && mins !== null && mins >= DELAY_THRESHOLD_MINUTES;
        const totalQty = (order.items || []).reduce((sum, item) => sum + Math.max(1, Number(item.quantity) || 1), 0);
        const isPriority = isDelayed || totalQty >= 4;
        const timerBadge = mins !== null ? ` · ${mins}m elapsed` : "";
        const canteenBadge = order.canteen_name
          ? `<div style="font-size:12px;opacity:.85;margin-top:4px">${esc(order.canteen_name)}` +
            (isDelayed ? ' · <strong style="color:#ff8a80">Delayed</strong>' : isPriority ? " · <strong>Priority</strong>" : "") +
            `</div>`
          : (isDelayed ? '<div style="font-size:12px;color:#ff8a80;margin-top:4px"><strong>Delayed order</strong></div>' : "");
        const items = (order.items || []).map((item) => "<li><span>" + Math.max(1, Number(item.quantity) || 1) + " × " +
          esc(item.item_name || item.name || item.menu_item_name || "Item") + "</span></li>").join("");
        const instructions = order.instructions
          ? `<p style="font-size:12px;margin:6px 0 0;opacity:.9">Note: ${esc(order.instructions)}</p>`
          : "";
        const action = status === "received"
          ? '<button class="btn btn-primary" data-next="preparing">Start preparing</button>'
          : status === "preparing"
            ? '<button class="btn btn-primary" data-next="ready">Mark ready</button>'
            : '<a class="btn btn-secondary" href="./scanner.html">Hand over at the scanner</a>';
        const borderStyle = isDelayed ? ' style="border-left:4px solid #ef5350"' : "";
        return '<article class="order-ticket" data-order="' + safeId + '"' + borderStyle + "><header><span>" + esc(order.order_number || "Order") +
          "</span><span>" + esc(formatOrderTimestamp(order.created_at)) + esc(timerBadge) + "</span></header>" +
          canteenBadge + "<ul>" + items + "</ul>" + instructions + action + "</article>";
      }).join("");
      col.innerHTML = heading + (cards || '<div class="empty-state" style="background:transparent">No orders</div>');
      if (stale) col.querySelectorAll("[data-next]").forEach((button) => { button.disabled = true; });
    });
  }

  function updateCanteenOptions(canteens) {
    if (!canteenSelect || !Array.isArray(canteens) || !canteens.length) return;
    const prev = activeCanteen;
    canteenSelect.innerHTML = '<option value="all">All canteens</option>' +
      canteens.map((c) => `<option value="${esc(c.id)}">${esc(c.name || c.id)}</option>`).join("");
    if (prev !== "all" && canteens.some((c) => String(c.id) === prev)) {
      canteenSelect.value = prev;
    } else {
      activeCanteen = "all";
      canteenSelect.value = "all";
    }
  }

  async function load() {
    if (demoMode) {
      render(demoQueue, true);
      return;
    }
    if (loading) return;
    loading = true;
    try {
      const path = activeCanteen !== "all"
        ? `/kitchen/orders?canteen_id=${encodeURIComponent(activeCanteen)}`
        : "/kitchen/orders";
      const response = await trayApi.get(path);
      if (Array.isArray(response?.data?.canteens)) {
        updateCanteenOptions(response.data.canteens);
      }
      queue = response?.data?.queue || {};
      const receivedList = Array.isArray(queue.received) ? queue.received : [];
      if (!ordersSeeded) {
        statuses.forEach((st) => (Array.isArray(queue[st]) ? queue[st] : []).forEach((o) => knownOrderIds.add(String(o.id))));
        ordersSeeded = true;
      } else {
        receivedList.forEach((o) => {
          const oid = String(o.id);
          if (!knownOrderIds.has(oid)) {
            knownOrderIds.add(oid);
            const qty = (o.items || []).reduce((s, it) => s + Math.max(1, Number(it.quantity) || 1), 0);
            const canteen = o.canteen_name ? ` · ${o.canteen_name}` : "";
            pushKitchenNotification("order", `New Kitchen Order ${o.order_number || "#" + oid}`, `${qty} item${qty === 1 ? "" : "s"}${canteen} ready to prepare.`);
          }
        });
      }
      stale = false;
      lastLoadedAt = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      render(queue, false);
    } catch (error) {
      showError(error);
    } finally {
      loading = false;
    }
  }

  canteenSelect?.addEventListener("change", () => {
    activeCanteen = canteenSelect.value || "all";
    load();
    loadPendingConfirmations();
  });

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
      const path = activeCanteen !== "all"
        ? `/kitchen/orders/pending-confirmation?canteen_id=${encodeURIComponent(activeCanteen)}`
        : "/kitchen/orders/pending-confirmation";
      const response = await trayApi.get(path);
      const orders = Array.isArray(response?.data?.orders) ? response.data.orders : [];
      if (!pendingSeeded) {
        orders.forEach((o) => knownPendingPaymentIds.add(String(o.id)));
        pendingSeeded = true;
      } else {
        orders.forEach((o) => {
          const pid = String(o.id);
          if (!knownPendingPaymentIds.has(pid)) {
            knownPendingPaymentIds.add(pid);
            const amt = (Number(o.total_paise || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
            const canteen = o.canteen_name ? ` (${o.canteen_name})` : "";
            const utrTxt = o.utr_number ? ` · UTR ${o.utr_number}` : "";
            pushKitchenNotification(
              "payment",
              `New UPI Payment — ₹${amt}`,
              `${o.order_number || "#" + pid}${canteen}${o.customer_name ? " · " + o.customer_name : ""}${utrTxt}`
            );
          }
        });
      }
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
          const utr = order.utr_number ? ` · UTR: <code class="utr-pill">${esc(order.utr_number)}</code>` : "";
          const studentContact = order.student_email || order.student_mobile || "";
          const canteenInfo = order.canteen_name ? ` · ${esc(order.canteen_name)}` : "";
          const rejCount = Number(order.student_payment_rejection_count || 0);
          const rejBadge = rejCount > 0 ? ` · <strong style="color:#d93025">Rejections: ${rejCount}/4</strong>` : "";
          const studentId = Number(order.student_id);
          const blockBtn = Number.isInteger(studentId) && studentId > 0 && !order.student_is_blocked
            ? `<button class="btn btn-secondary" type="button" style="color:#d93025;border-color:#d93025" data-block-student="${studentId}" data-student-name="${esc(order.customer_name || "Student")}">Block user</button>`
            : "";
          return `<div class="order-ticket" data-pending-order="${safeId}" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">` +
            `<div><strong>${esc(order.order_number || safeId)}</strong> · ₹${amount}${canteenInfo}` +
            (order.customer_name ? ` · ${esc(order.customer_name)}` : "") +
            (studentContact ? ` (${esc(studentContact)})` : "") + utr + rejBadge + `</div>` +
            `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" type="button" data-confirm-payment="${safeId}">Confirm payment</button>` +
            `<button class="btn btn-secondary" type="button" data-reject-payment="${safeId}">Reject</button>${blockBtn}</div></div>`;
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
        const res = await trayApi.post(`/kitchen/orders/${id}/reject-payment`, { reason: reason.trim() || "Payment not received" });
        const autoBlocked = Boolean(res?.data?.auto_blocked);
        const count = Number(res?.data?.payment_rejection_count || 0);
        trayNotify(
          autoBlocked
            ? `UPI payment rejected (${count} total). User was automatically blocked and their number blacklisted.`
            : `UPI payment rejected (${count}/4 rejections).`
        );
        await Promise.all([load(), loadPendingConfirmations(), loadStudents()]);
      } catch (error) {
        rejectBtn.disabled = false;
        trayNotify(errorMessage(error));
      }
    } else if (event.target.closest("[data-block-student]")) {
      const btn = event.target.closest("[data-block-student]");
      const uid = Number(btn.dataset.blockStudent);
      const uname = btn.dataset.studentName || "this student";
      const reason = window.prompt(`Block ${uname} and blacklist their mobile number? Reason:`, "Repeated fake/rejected UPI payments");
      if (reason === null) return;
      btn.disabled = true;
      try {
        await trayApi.post(`/kitchen/users/${uid}/block`, { reason: reason.trim() || "Blocked by kitchen staff" });
        trayNotify(`${uname} has been blocked. Only an Admin can unban them.`);
        await Promise.all([loadPendingConfirmations(), loadStudents()]);
      } catch (error) {
        btn.disabled = false;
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
  const studentsSection = document.getElementById("kitchen-students");
  let studentSearchTerm = "";
  let studentRows = [];

  function renderStudentsPanel() {
    if (demoMode || !studentsSection) return;
    const rowsHtml = studentRows.length
      ? studentRows.map((u) => {
          const rej = Number(u.payment_rejection_count || 0);
          const statusBadge = u.is_blocked
            ? `<span class="status danger">Blocked</span>`
            : `<span class="status">Active</span>`;
          const actionHtml = u.is_blocked
            ? `<span style="font-size:12px;opacity:.75">Only Admin can unban</span>`
            : `<button class="btn btn-secondary" type="button" style="color:#d93025;border-color:#d93025" data-kitchen-block-user="${u.id}" data-student-name="${esc(u.name)}">Block user</button>`;
          return `<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email || u.mobile_number || "—")}</td>` +
            `<td>${rej} / 4</td><td>${statusBadge}${u.blocked_reason ? `<div style="font-size:11px;opacity:.75">${esc(u.blocked_reason)}</div>` : ""}</td>` +
            `<td>${actionHtml}</td></tr>`;
        }).join("")
      : `<tr><td colspan="5">No matching students.</td></tr>`;

    studentsSection.innerHTML =
      `<div class="card" style="padding:16px">` +
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">` +
      `<div><h2 style="margin:0">Student Payment Moderation</h2>` +
      `<p style="margin:4px 0 0;font-size:12px;opacity:.8">Users are auto-blocked after more than 4 rejected payments. Kitchen can block users; only Admin can unban.</p></div>` +
      `<input id="kitchen-student-search" type="search" value="${esc(studentSearchTerm)}" placeholder="Search name or email…" style="padding:8px 10px;border-radius:8px;min-width:210px">` +
      `</div>` +
      `<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Student</th><th>Email / Contact</th><th>Payment Rejections</th><th>Status</th><th>Action</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>` +
      `</div>`;
  }

  async function loadStudents() {
    if (demoMode || !studentsSection) return;
    try {
      const q = studentSearchTerm.trim() ? `?search=${encodeURIComponent(studentSearchTerm.trim())}` : "";
      const res = await trayApi.get(`/kitchen/students${q}`);
      studentRows = Array.isArray(res?.data?.students) ? res.data.students : [];
      renderStudentsPanel();
    } catch (_) {}
  }

  let studentSearchTimer = null;
  studentsSection?.addEventListener("input", (event) => {
    if (event.target.id === "kitchen-student-search") {
      studentSearchTerm = event.target.value;
      clearTimeout(studentSearchTimer);
      studentSearchTimer = setTimeout(loadStudents, 250);
    }
  });

  studentsSection?.addEventListener("click", async (event) => {
    const btn = event.target.closest("[data-kitchen-block-user]");
    if (!btn) return;
    const uid = Number(btn.dataset.kitchenBlockUser);
    const uname = btn.dataset.studentName || "this student";
    const reason = window.prompt(`Block ${uname} and blacklist their mobile number? Reason:`, "Repeated rejected payments");
    if (reason === null) return;
    btn.disabled = true;
    try {
      await trayApi.post(`/kitchen/users/${uid}/block`, { reason: reason.trim() || "Blocked by kitchen staff" });
      trayNotify(`${uname} has been blocked. Only an Admin can unban them.`);
      await Promise.all([loadPendingConfirmations(), loadStudents()]);
    } catch (error) {
      btn.disabled = false;
      trayNotify(errorMessage(error));
    }
  });

  load();
  loadPendingConfirmations();
  loadStudents();
  if (!demoMode) {
    const rt = window.trayRealtime?.connect?.({
      channel: "kitchen",
      onEvent: (ev) => {
        const d = ev?.data || {};
        if (ev?.type === "payment_claim_submitted") {
          const amt = (Number(d.total_paise || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
          pushKitchenNotification("payment", `Verify UPI Payment (Unpaid) — ₹${amt}`, `${d.order_number || "#" + d.order_id} · ${d.student_name || "Student"} · Do not prepare until confirmed`);
        } else if (ev?.type === "order_paid" || ev?.type === "payment_confirmed") {
          pushKitchenNotification("order", `Confirmed Order ${d.order_number || "#" + d.order_id}`, `${d.student_name || "Student"} · Ready to prepare`);
        }
        load();
        loadPendingConfirmations();
      }
    });
    const poll = setInterval(() => { load(); loadPendingConfirmations(); }, 20000);
    window.addEventListener("pagehide", () => {
      clearInterval(poll);
      rt?.close?.();
    });
  }
})();
