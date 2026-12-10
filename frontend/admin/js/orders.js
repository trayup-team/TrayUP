(async function () {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const body = document.getElementById("orders-body");
  const detailPanel = document.getElementById("order-detail-panel");
  const search = document.getElementById("order-search");
  const payment = document.getElementById("payment-filter");
  const status = document.getElementById("status-filter");
  let page = 1, pages = 1, busy = false, queuedPage = null, timer = null;
  let currentOrders = [], loadError = "";

  function render(orders = currentOrders) {
    currentOrders = orders;
    if (loadError) {
      body.innerHTML = `<tr><td colspan="6">${esc(loadError)}</td></tr>`;
      return;
    }
    const query = search.value.trim().toLowerCase();
    const filtered = orders.filter((order) => {
      const orderStatus = String(order.order_status || "").toLowerCase();
      const paymentStatus = String(order.payment_status || "").toLowerCase();
      const student = String(order.student?.name || "").toLowerCase();
      const identifier = String(order.order_number || order.id || "").toLowerCase();
      return (!query || student.includes(query) || identifier.includes(query)) &&
        (!status.value || orderStatus === status.value) &&
        (!payment.value || paymentStatus === payment.value);
    });
    body.innerHTML = filtered.length ? filtered.map(order => {
      const student = order.student && order.student.name;
      const amount = Number(order.total_paise || 0) / 100;
      const id = order.id != null ? String(order.id) : "";
      const canCancel = id && !["collected", "cancelled"].includes(String(order.order_status || "").toLowerCase());
      return `<tr><td><strong>${esc(order.order_number || order.id)}</strong></td><td>${esc(student || "Student")}</td>` +
        `<td>₹${amount.toLocaleString("en-IN", {maximumFractionDigits:2})}</td>` +
        `<td><span class="status">${esc(order.order_status || "—")}</span></td>` +
        `<td>${esc(order.payment_status || "—")}</td>` +
        `<td><div style="display:flex;gap:6px;flex-wrap:wrap">` +
        (id ? `<button class="btn btn-secondary" type="button" data-view-order="${esc(id)}">Details</button>` : "") +
        (canCancel ? `<button class="btn btn-secondary" type="button" data-cancel-order="${esc(id)}">Cancel</button>` : "") +
        `</div></td></tr>`;
    }).join("") : '<tr><td colspan="6">No matching orders</td></tr>';

    const pager = document.getElementById("orders-pagination");
    if (pager) pager.innerHTML = `<button class="btn btn-secondary" id="orders-prev" ${page <= 1 || busy ? "disabled" : ""}>Previous</button>` +
      `<span>Page ${page} of ${Math.max(1, pages)}</span>` +
      `<button class="btn btn-secondary" id="orders-next" ${page >= pages || busy ? "disabled" : ""}>Next</button>`;
  }

  async function load(nextPage = 1) {
    // Do not drop a search/filter change just because the previous request is still in flight.
    // Keep only the latest requested page; the next request reads the latest control values.
    if (busy) {
      queuedPage = nextPage;
      return;
    }

    busy = true;
    page = Math.max(1, Number(nextPage) || 1);
    loadError = "";
    body.innerHTML = '<tr><td colspan="6">Loading…</td></tr>';

    const params = new URLSearchParams({page:String(page), per_page:"10"});
    if (search.value.trim()) params.set("search", search.value.trim());
    if (payment.value) params.set("payment_status", payment.value);
    if (status.value) params.set("order_status", status.value);

    try {
      const response = await trayApi.get(`/admin/orders?${params.toString()}`);
      const data = response?.data || {};
      pages = Math.max(1, Number(data.pagination?.pages) || 1);
      currentOrders = Array.isArray(data.orders) ? data.orders : [];
    } catch (error) {
      currentOrders = [];
      loadError = error.status === 401 ? "Please sign in to view administrator orders." :
        error.status === 403 ? "Administrator access is required." :
        `Could not load orders: ${error.message || "Please retry."}`;
      const pager = document.getElementById("orders-pagination");
      if (pager) pager.replaceChildren();
    } finally {
      busy = false;
      if (queuedPage !== null) {
        const requestedPage = queuedPage;
        queuedPage = null;
        void load(requestedPage);
      } else {
        render();
      }
    }
  }

  [payment,status].forEach(input => input.addEventListener("change", () => load(1)));
  search.addEventListener("input", () => {
    render();
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 300);
  });
  document.getElementById("orders-pagination")?.addEventListener("click", event => {
    if (event.target.id === "orders-prev" && page > 1) load(page - 1);
    if (event.target.id === "orders-next" && page < pages) load(page + 1);
  });

  body.addEventListener("click", async (event) => {
    const viewBtn = event.target.closest("[data-view-order]");
    const cancelBtn = event.target.closest("[data-cancel-order]");
    if (viewBtn && detailPanel) {
      const id = Number(viewBtn.dataset.viewOrder);
      if (!Number.isInteger(id) || id < 1) return;
      try {
        const res = await trayApi.get(`/admin/orders/${id}`);
        const ord = res?.data;
        if (!ord) return;
        const itemsHtml = (ord.items || []).map((item) =>
          `<li>${Number(item.quantity) || 1} × ${esc(item.item_name || "Item")} (₹${((Number(item.line_total_paise) || 0) / 100).toLocaleString("en-IN")})</li>`
        ).join("");
        const historyHtml = (ord.status_history || []).map((h) =>
          `<li><strong>${esc(h.from_status || "new")} → ${esc(h.to_status)}</strong>${h.reason ? ` (${esc(h.reason)})` : ""}</li>`
        ).join("");
        detailPanel.innerHTML = `<div class="card" style="padding:16px;margin-bottom:16px">` +
          `<div style="display:flex;justify-content:space-between;align-items:center"><strong>Order ${esc(ord.order_number || ord.id)}</strong>` +
          `<button class="btn btn-secondary" type="button" id="close-order-detail">Close</button></div>` +
<<<<<<< HEAD
          `<p style="margin:8px 0">Student: ${esc(ord.student?.name || ord.customer_name || "Student")} · Status: ${esc(ord.order_status)} · Payment: ${esc(ord.payment_status)}</p>` +
=======
          `<p style="margin:8px 0">Student: ${esc(ord.student?.name || ord.customer_name || "Student")}` +
          (ord.student?.mobile_number ? ` (${esc(ord.student.mobile_number)})` : "") +
          ` · Status: ${esc(ord.order_status)} · Payment: ${esc(ord.payment_status)}` +
          ` · Payment rejections: ${Number(ord.student?.payment_rejection_count || 0)}/4` +
          (ord.student?.is_blocked ? ` · <strong style="color:#d93025">BLOCKED</strong>` : "") + `</p>` +
          (ord.student?.id ? `<div style="margin:8px 0">` + (ord.student.is_blocked
            ? `<button class="btn btn-secondary" type="button" data-admin-unban="${ord.student.id}" data-student-name="${esc(ord.student.name || "Student")}">Unban student</button>`
            : `<button class="btn btn-secondary" type="button" style="color:#d93025;border-color:#d93025" data-admin-block="${ord.student.id}" data-student-name="${esc(ord.student.name || "Student")}">Block student</button>`) + `</div>` : "") +
>>>>>>> 2113144 (Upgraded code)
          (itemsHtml ? `<ul>${itemsHtml}</ul>` : "") +
          (historyHtml ? `<p style="margin-top:8px"><strong>Status history</strong></p><ul>${historyHtml}</ul>` : "") +
          `</div>`;
      } catch (err) {
        window.trayNotify?.(err.message || "Could not load order details.");
      }
    } else if (cancelBtn) {
      const id = Number(cancelBtn.dataset.cancelOrder);
      if (!Number.isInteger(id) || id < 1) return;
      const reason = window.prompt("Reason for cancelling this order:", "Cancelled by administrator");
      if (!reason || !reason.trim()) return;
      cancelBtn.disabled = true;
      try {
        await trayApi.post(`/admin/orders/${id}/cancel`, { reason: reason.trim() });
        window.trayNotify?.("Order cancelled.");
        await load(page);
      } catch (err) {
        cancelBtn.disabled = false;
        window.trayNotify?.(err.message || "Could not cancel order.");
      }
    }
  });

<<<<<<< HEAD
  detailPanel?.addEventListener("click", (event) => {
    if (event.target.id === "close-order-detail") detailPanel.innerHTML = "";
=======
  detailPanel?.addEventListener("click", async (event) => {
    if (event.target.id === "close-order-detail") { detailPanel.innerHTML = ""; return; }
    const blockBtn = event.target.closest("[data-admin-block]");
    const unbanBtn = event.target.closest("[data-admin-unban]");
    if (blockBtn) {
      const uid = Number(blockBtn.dataset.adminBlock);
      const uname = blockBtn.dataset.studentName || "this student";
      const reason = window.prompt(`Block ${uname} and blacklist their phone number? Reason:`, "Repeated rejected payments");
      if (reason === null) return;
      blockBtn.disabled = true;
      try {
        await trayApi.post(`/admin/users/${uid}/block`, { reason: reason.trim() || "Blocked by administrator" });
        window.trayNotify?.(`${uname} has been blocked.`);
        detailPanel.innerHTML = "";
        await load(page);
      } catch (err) {
        blockBtn.disabled = false;
        window.trayNotify?.(err.message || "Could not block user.");
      }
    } else if (unbanBtn) {
      const uid = Number(unbanBtn.dataset.adminUnban);
      const uname = unbanBtn.dataset.studentName || "this student";
      if (!window.confirm(`Unban ${uname} and allow their phone number again?`)) return;
      unbanBtn.disabled = true;
      try {
        await trayApi.post(`/admin/users/${uid}/unban`, {});
        window.trayNotify?.(`${uname} has been unbanned.`);
        detailPanel.innerHTML = "";
        await load(page);
      } catch (err) {
        unbanBtn.disabled = false;
        window.trayNotify?.(err.message || "Could not unban user.");
      }
    }
>>>>>>> 2113144 (Upgraded code)
  });

  await load(1);
})();
