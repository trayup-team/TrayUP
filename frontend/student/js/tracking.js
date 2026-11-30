(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header("My Orders");
  const target = document.getElementById("tracking");
  const products = window.trayDemoData.products;
  const targetOrderId = new URLSearchParams(window.location.search).get("order_id");
  const ordersById = new Map();
  const collectionTokens = new Map();
  const collectionQrSvgs = new Map();
  const previousOrderStatuses = new Map();
  let orders = [];
  let currentPage = 0;
  let hasNextPage = false;
  let loading = false;
  let loadMoreError = "";

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function statusClass(status) {
    const normalized = String(status).toLowerCase();
    if (normalized === "collected" || normalized === "completed" || normalized === "delivered") return "";
    if (normalized === "cancelled") return "danger";
    return "warning";
  }

  function renderOrderProgress(status) {
    const steps = ["received", "preparing", "ready", "collected"];
    const currentIndex = steps.indexOf(status);
    if (currentIndex < 0) return "";

    const labels = ["Received", "Preparing", "Ready for pickup", "Collected"];
    return `
      <div class="order-progress order-progress-compact" aria-label="Order progress">
        ${labels.map((label, index) => {
          const complete = index < currentIndex || currentIndex === steps.length - 1;
          const active = index === currentIndex && !complete;
          const state = complete ? "complete" : active ? "active" : "";
          return `<div class="progress-step ${state}" ${active ? 'aria-current="step"' : ""}><span class="progress-circle"></span><span>${label}</span></div>`;
        }).join("")}
      </div>`;
  }

  function renderOrders() {
    ordersById.clear();
    orders.forEach((order) => {
      if (order.id != null) ordersById.set(String(order.id), order);
      if (order.order_number) ordersById.set(String(order.order_number), order);
    });
    target.innerHTML = orders.map((order) => {
      const items = (order.items || []).map((entry) => {
        const entryName = entry.item_name || entry.name || entry.menu_item_name || "";
        const product = entryName
          ? products.find((item) => item.name.toLowerCase() === String(entryName).toLowerCase())
          : products.find((item) => item.id === Number(entry.productId || entry.menu_item_id || entry.id));
        const quantity = Number(entry.quantity || entry.qty || 1);
        const price = entry.unit_price_paise != null ? Number(entry.unit_price_paise) / 100 :
          Number(entry.price ?? entry.unit_price ?? product?.price ?? 0);
        return {
          ...product,
          name: entryName || product?.name || "Food item",
          image: product?.image || entry.image || "",
          description: product?.description || entry.description || "",
          price,
          lineTotal: entry.line_total_paise != null ? Number(entry.line_total_paise) / 100 : price * quantity,
          quantity,
          productId: product?.id
        };
      });
      const orderKey = String(order.id || order.order_number || "Order");
      const orderNumber = order.order_number || order.id || "Order";
      const safeKey = escapeHtml(orderKey);
      const safeNumber = escapeHtml(orderNumber);
      const statusKey = String(order.order_status || order.status || "received").toLowerCase().replace(/ /g, "_");
      const status = statusKey
        .replace(/_/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
      const total = order.total_paise != null ? Number(order.total_paise) / 100 :
        Number(order.total ?? order.total_amount ?? order.amount ?? 0);
      const studentName = order.customer_name || order.studentName || order.student_name || "";
      const phoneNumber = order.customer_phone || order.phoneNumber || order.phone_number || order.phone || "";
      const instructions = order.instructions || order.description || "";
      const paymentMethod = String(order.paymentMethod || order.payment_method || "Not selected");
      const paymentStatus = String(order.paymentStatus || order.payment_status || "pending").toLowerCase();
      const paymentProvider = String(order.paymentProvider || order.payment_provider || "");
      const paymentMethodLabels = {
        cash: "Cash on pickup",
        online: "Online",
        upi: "UPI",
        upi_soundbox: "UPI / Soundbox",
        sandbox: "Test Sandbox"
      };
      const paymentMethodLabel = paymentProvider || paymentMethodLabels[paymentMethod.toLowerCase()] || paymentMethod;
      const paymentStatusLabel = paymentStatus === "cash_due" ? "Due in cash" :
        paymentStatus === "demo_pending" || paymentStatus === "online_pending" ? "Pending" :
        paymentStatus === "paid" ? "Paid" :
        paymentStatus.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
      const normalizedStatus = statusKey.replace(/_/g, " ");
      const orderPendingPayment = normalizedStatus === "pending payment";
      const orderCancelled = normalizedStatus === "cancelled";
      const placedDate = order.createdAt || order.created_at;
      const canReorder = !orderCancelled &&
        items.length > 0 && items.every((item) => item.productId != null);
      const isTargetOrder = Boolean(targetOrderId && (String(order.id) === String(targetOrderId) || String(order.order_number) === String(targetOrderId)));
      const isReadyForPickup = statusKey === "ready" && order.id != null;
      const isPaidOrder = paymentStatus === "paid" && order.id != null;
      const tokenValue = collectionTokens.get(String(order.id)) || order.receipt_token;
      const qrSvgValue = collectionQrSvgs.get(String(order.id)) || order.receipt_qr_svg;
      const pickupSlot = order.pickup_slot || "";
      const deliveredDate = order.collected_at || order.delivered_at || "";

      return `
        <article class="order-card${isTargetOrder ? " is-highlighted" : ""}" data-order="${safeKey}">
          <div class="order-card-header">
            <div class="order-card-heading">
              <strong class="receipt-order-number">Receipt ${safeNumber}</strong>
              <p class="order-card-summary">${items.length} item${items.length === 1 ? "" : "s"} · ₹${total.toLocaleString("en-IN")}${pickupSlot ? ` · Slot ${escapeHtml(pickupSlot)}` : ""}</p>
            </div>
            <span class="status order-status ${statusClass(status)}">${escapeHtml(status)}</span>
          </div>
          ${orderCancelled || orderPendingPayment ? "" : renderOrderProgress(statusKey)}
          ${(isReadyForPickup || isPaidOrder) ? `
            <div class="collection-code-box" data-collection-box="${escapeHtml(String(order.id))}">
              ${tokenValue
                ? `<strong>Takeaway Receipt QR Code: <code>${escapeHtml(tokenValue)}</code></strong>` +
                  (qrSvgValue ? `<div style="max-width:180px;margin:10px auto;padding:10px;background:#fff;border-radius:10px;border:1px solid var(--line)">${qrSvgValue}</div>` : "") +
                  `<p>Show this QR code or receipt at the canteen counter scanner to verify your order and pick it up.</p>` +
                  (isReadyForPickup && !collectionQrSvgs.has(String(order.id))
                    ? `<button class="btn btn-secondary" type="button" data-show-collection="${escapeHtml(String(order.id))}">Load live collection QR</button>`
                    : "")
                : `<button class="btn btn-primary" type="button" data-show-collection="${escapeHtml(String(order.id))}">Show collection code</button>`}
            </div>` : ""}
          <div class="order-meta">
            ${placedDate ? `<span><strong>Placed</strong> ${escapeHtml(new Date(placedDate).toLocaleString())}</span>` : ""}
            ${pickupSlot ? `<span><strong>Pickup Slot</strong> ${escapeHtml(pickupSlot)}</span>` : ""}
            ${deliveredDate ? `<span><strong>Delivered</strong> ${escapeHtml(new Date(deliveredDate).toLocaleString())}</span>` : ""}
            <span><strong>Payment</strong> ${escapeHtml(paymentMethodLabel)} · ${escapeHtml(paymentStatusLabel)}</span>
            ${studentName ? `<span><strong>Name</strong> ${escapeHtml(studentName)}</span>` : ""}
            ${phoneNumber ? `<span><strong>Phone</strong> ${escapeHtml(phoneNumber)}</span>` : ""}
            ${instructions ? `<span><strong>Instructions</strong> ${escapeHtml(instructions)}</span>` : ""}
          </div>
          <div class="order-food-carousel">
            <div class="order-food-track" tabindex="0" aria-label="Ordered foods; swipe horizontally to view each item">
              ${items.map((item) => `
                <div class="order-food-slide">
                  <div>
                    <strong>${escapeHtml(item.name)}</strong>
                    <p>Qty ${item.quantity} · ₹${Number(item.price).toLocaleString("en-IN")} each</p>
                    ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}
                    <strong>Item total: ₹${Number(item.lineTotal).toLocaleString("en-IN")}</strong>
                  </div>
                  ${item.image ? `<img class="order-food-image" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">` : ""}
                </div>
              `).join("")}
            </div>
            ${items.length > 1 ? `
              <div class="order-carousel-controls">
                <button type="button" data-carousel-prev aria-label="Previous food">‹</button>
                <span aria-live="polite"><span data-carousel-current>1</span> / ${items.length}</span>
                <button type="button" data-carousel-next aria-label="Next food">›</button>
              </div>
            ` : ""}
          </div>
          <div class="order-details" ${isTargetOrder ? "" : "hidden"}>
            ${placedDate ? `Placed ${escapeHtml(new Date(placedDate).toLocaleString())} · ` : ""}Payment status ${escapeHtml(paymentStatusLabel)} · Order total ₹${total.toLocaleString("en-IN")}
          </div>
          <div class="order-card-actions">
            <button class="btn btn-secondary" type="button" data-view="${safeKey}" aria-expanded="${isTargetOrder ? "true" : "false"}">${isTargetOrder ? "Hide Details" : "View Details"}</button>
            ${order.id != null ? `<a class="btn btn-secondary" href="./confirmation.html?order_id=${escapeHtml(String(order.id))}">View QR Receipt</a>` : ""}
            <button class="btn btn-primary" type="button" data-reorder="${safeKey}" ${canReorder ? "" : "disabled"}>Reorder</button>
          </div>
        </article>`;
    }).join("") +
      (loadMoreError ? `<p role="alert">${escapeHtml(loadMoreError)}</p>` : "") +
      (hasNextPage ? '<button class="btn btn-secondary" type="button" data-load-more>Load more</button>' : "");
    target.querySelectorAll(".order-food-track").forEach((track) => {
      track.addEventListener("scroll", () => {
        const current = track.closest(".order-food-carousel").querySelector("[data-carousel-current]");
        if (current) current.textContent = String(Math.round(track.scrollLeft / track.clientWidth) + 1);
      }, { passive: true });
    });
  }

  async function load(pageNumber) {
    if (loading) return;
    loading = true;
    const page = pageNumber || 1;
    if (page === 1) {
      orders = [];
      currentPage = 0;
      hasNextPage = false;
      loadMoreError = "";
      target.innerHTML = '<div class="empty-state" role="status">Loading your orders…</div>';
    }
    try {
      const response = await trayApi.get(`/orders?page=${page}&per_page=10`);
      const pageOrders = response?.data?.orders;
      if (!Array.isArray(pageOrders)) throw new Error("The orders response was invalid.");
      orders = page === 1 ? pageOrders : orders.concat(pageOrders);
      currentPage = page;
      hasNextPage = Boolean(response?.data?.pagination?.has_next);
      loadMoreError = "";
      if (!orders.length) {
        target.innerHTML = `
          <div class="empty-state">
            <h2>No orders yet</h2>
            <p>Your placed orders will appear here.</p>
            <a class="btn btn-primary" href="../index.html">Browse the menu</a>
          </div>`;
        return;
      }
      renderOrders();
    } catch (error) {
      if (error.status === 401) {
        target.innerHTML = `
          <div class="empty-state" role="status">
            <h2>Sign in to view your orders</h2>
            <p>Your order history is linked to your student account.</p>
            <a class="btn btn-primary" href="./login.html?next=tracking.html">Sign in</a>
          </div>`;
        return;
      }
      if (page > 1 && orders.length) {
        loadMoreError = "We couldn’t load more orders. Please try again.";
        hasNextPage = true;
        renderOrders();
      } else target.innerHTML = `
        <div class="empty-state" role="alert">
          <h2>Could not load your orders</h2>
          <p>Please check your connection and try again.</p>
          <button class="btn btn-secondary" type="button" data-retry-orders>Try again</button>
        </div>`;
    } finally {
      loading = false;
    }
  }

  target.addEventListener("click", (event) => {
    if (event.target.closest("[data-load-more]")) {
      load(currentPage + 1);
      return;
    }
    if (event.target.closest("[data-retry-orders]")) {
      load(1);
      return;
    }
    const previous = event.target.closest("[data-carousel-prev]");
    const next = event.target.closest("[data-carousel-next]");
    if (previous || next) {
      const track = (previous || next).closest(".order-food-carousel").querySelector(".order-food-track");
      track.scrollLeft += (next ? 1 : -1) * track.clientWidth;
      const current = track.closest(".order-food-carousel").querySelector("[data-carousel-current]");
      if (current) current.textContent = String(Math.round(track.scrollLeft / track.clientWidth) + 1);
      return;
    }

    const showCollection = event.target.closest("[data-show-collection]");
    if (showCollection) {
      const id = showCollection.dataset.showCollection;
      showCollection.disabled = true;
      trayApi.get(`/orders/${encodeURIComponent(id)}/collection-qr`).then((res) => {
        const token = res?.data?.qr_payload?.token || res?.data?.token;
        const qrSvg = res?.data?.qr_svg;
        if (token) {
          collectionTokens.set(String(id), token);
          if (qrSvg) collectionQrSvgs.set(String(id), qrSvg);
          renderOrders();
        } else {
          showCollection.disabled = false;
          trayNotify("Collection code is not available yet.");
        }
      }).catch((err) => {
        showCollection.disabled = false;
        trayNotify(err.message || "Could not load collection code.");
      });
      return;
    }

    const view = event.target.closest("[data-view]");
    const reorder = event.target.closest("[data-reorder]");
    if (view) {
      const details = view.closest("[data-order]").querySelector(".order-details");
      details.hidden = !details.hidden;
      view.setAttribute("aria-expanded", String(!details.hidden));
      view.textContent = details.hidden ? "View Details" : "Hide Details";
    }
    if (reorder) {
      const order = ordersById.get(reorder.dataset.reorder);
      if (!order) return;
      const cart = typeof trayStorage.getCart === "function"
        ? trayStorage.getCart()
        : trayStorage.get("trayup-cart", []);
      (order.items || []).forEach((entry) => {
        const entryName = entry.item_name || entry.name || entry.menu_item_name || "";
        const product = entryName
          ? products.find((item) => item.name.toLowerCase() === String(entryName).toLowerCase())
          : products.find((item) => item.id === Number(entry.productId || entry.menu_item_id || entry.id));
        if (!product) return;
        const quantity = Number(entry.quantity || entry.qty || 1);
        const existing = cart.find((item) => item.id === product.id);
        if (existing) existing.qty += quantity;
        else cart.push({ ...product, vegetarian: product.isVeg, available: product.isAvailable, qty: quantity });
      });
      if (!trayStorage.set("trayup-cart", cart)) {
        trayNotify("Could not save items to your cart.");
        return;
      }
      trayNotify("Items added to your cart");
      window.location.href = "../student/cart.html";
    }
  });

  async function pollOrderUpdates() {
    if (loading || !orders.length) return;
    const hasActive = orders.some((o) =>
      !["collected", "cancelled"].includes(String(o.order_status || "").toLowerCase())
    );
    if (!hasActive) return;
    try {
      const response = await trayApi.get("/orders?page=1&per_page=10");
      const fresh = response?.data?.orders;
      if (!Array.isArray(fresh)) return;
      let changed = false;
      fresh.forEach((updated) => {
        const key = String(updated.id ?? updated.order_number);
        const prevStatus = previousOrderStatuses.get(key);
        const nextStatus = String(updated.order_status || "").toLowerCase();
        if (prevStatus && prevStatus !== nextStatus) {
          changed = true;
          if (window.trayNotify) {
            window.trayNotify(`Order ${updated.order_number || updated.id} is now ${nextStatus.replace(/_/g, " ")}!`);
          }
        }
        previousOrderStatuses.set(key, nextStatus);
        const idx = orders.findIndex((o) => String(o.id ?? o.order_number) === key);
        if (idx >= 0) {
          if (orders[idx].order_status !== updated.order_status || orders[idx].payment_status !== updated.payment_status) {
            changed = true;
          }
          orders[idx] = { ...orders[idx], ...updated };
        }
      });
      if (changed) renderOrders();
    } catch (_) {}
  }

  load(1).then(() => {
    orders.forEach((o) => {
      const key = String(o.id ?? o.order_number);
      previousOrderStatuses.set(key, String(o.order_status || "").toLowerCase());
    });
  });
  const liveTrackTimer = setInterval(pollOrderUpdates, 10000);
  window.addEventListener("pagehide", () => clearInterval(liveTrackTimer));
  document.addEventListener("error", (event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.classList.contains("order-food-image")) {
      img.remove();
    }
  }, true);
})();
