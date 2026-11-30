(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const params = new URLSearchParams(window.location.search);
  const orderId = Number(params.get("order_id"));
  const receipt = document.getElementById("receipt-number");
  const trackLink = document.querySelector(".confirmation-actions a");
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value ?? "");
  };
  const formatDateTime = (iso) => {
    if (!iso) return "—";
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  };
  let lastKnownStatus = null;
  let pollTimer = null;
  const showNotFound = () => {
    document.getElementById("confirmation-title").textContent = "Order not found";
    document.getElementById("confirmation-copy").textContent = "We couldn’t find this order. Open My Orders to check your order history.";
    receipt.textContent = "Unavailable";
    document.getElementById("confirmation-food-track").textContent = "";
  };

  if (!Number.isSafeInteger(orderId) || orderId < 1) {
    showNotFound();
    return;
  }

  trackLink.href = `./tracking.html?order_id=${orderId}`;

  async function loadOrder() {
    try {
      const response = await trayApi.get(`/orders/${orderId}`);
      const order = response?.data;
      if (!order || Number(order.id) !== orderId) {
        showNotFound();
        return;
      }

      const paymentStatus = String(order.payment_status || "").toLowerCase();
      const orderStatus = String(order.order_status || "").toLowerCase();
      const paid = ["paid", "captured", "completed", "success"].includes(paymentStatus);
      const awaitingConfirmation = paymentStatus === "awaiting_confirmation";
      if (lastKnownStatus && lastKnownStatus !== orderStatus && window.trayNotify) {
        window.trayNotify(`Order ${order.order_number || order.id} status updated to ${orderStatus.replace(/_/g, " ")}`);
      }
      lastKnownStatus = orderStatus;

      receipt.textContent = order.order_number || `#${order.id}`;
      setText("confirmation-name", order.customer_name || "Not provided");
      setText("confirmation-phone", order.customer_phone || "Not provided");
      setText("confirmation-instructions", order.instructions || "No special instructions");
      const totalRupees = Number(order.total_paise || 0) / 100;
      setText("confirmation-amount", `₹${totalRupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
      setText("confirmation-ordered-at", formatDateTime(order.created_at));
      setText("confirmation-pickup-slot", order.pickup_slot || "ASAP (Standard Pickup)");
      setText(
        "confirmation-delivered-at",
        order.collected_at || order.delivered_at
          ? formatDateTime(order.collected_at || order.delivered_at)
          : orderStatus === "ready"
            ? "Ready for pickup — scan QR at counter"
            : "Awaiting counter scan"
      );
      setText(
        "confirmation-payment",
        paid
          ? "Payment confirmed"
          : awaitingConfirmation
            ? "Awaiting staff UTR verification"
            : "Online payment pending"
      );
      const completionStep = document.getElementById("completion-progress");
      if (completionStep) {
        completionStep.classList.toggle("complete", orderStatus === "collected");
        completionStep.classList.toggle("active", paid && orderStatus !== "collected");
      }
      if (!paid) {
        document.getElementById("confirmation-title").textContent = awaitingConfirmation
          ? "Payment verification pending"
          : "Payment pending";
        document.getElementById("confirmation-copy").textContent = awaitingConfirmation
          ? "Your UTR claim has been submitted. Kitchen staff will verify your payment before preparing your order."
          : "Your order is waiting for online payment.";
        document.getElementById("payment-progress").classList.remove("complete");
        document.getElementById("payment-progress").classList.add("active");
      } else {
        document.getElementById("confirmation-title").textContent =
          orderStatus === "collected" ? "Order delivered" : "Order confirmed";
        document.getElementById("confirmation-copy").textContent =
          orderStatus === "collected"
            ? `Delivered on ${formatDateTime(order.collected_at || order.delivered_at || order.updated_at)}.`
            : "Your digital takeaway receipt is ready. Show the QR code below at the kitchen scanner to pick up your order.";
        document.getElementById("payment-progress").classList.add("complete");
        document.getElementById("payment-progress").classList.remove("active");
      }

      const qrSection = document.getElementById("receipt-qr-section");
      const qrBox = document.getElementById("receipt-qr-box");
      const qrTokenEl = document.getElementById("receipt-qr-token");
      if (qrSection && paid && order.receipt_token) {
        qrSection.hidden = false;
        if (qrTokenEl) qrTokenEl.textContent = order.receipt_token;
        if (qrBox && order.receipt_qr_svg) {
          qrBox.innerHTML = order.receipt_qr_svg;
        }
      } else if (qrSection) {
        qrSection.hidden = true;
      }

      const items = Array.isArray(order.items) ? order.items : [];
      document.getElementById("confirmation-food-track").innerHTML = items.length
        ? items.map((item) => {
            const qty = Number(item.quantity) || 1;
            const linePaise = item.line_total_paise != null ? Number(item.line_total_paise) : (Number(item.unit_price_paise || 0) * qty);
            const priceLabel = linePaise > 0 ? ` · ₹${(linePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "";
            return `<article class="confirmation-food-card"><div><strong>${escapeHtml(item.item_name || "Food")}</strong><span>Qty ${qty}${escapeHtml(priceLabel)}</span></div></article>`;
          }).join("")
        : '<p style="color:var(--muted)">No food items found.</p>';

      if (["collected", "cancelled"].includes(orderStatus) && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    } catch (error) {
      if (error.status === 401) {
        const next = `confirmation.html?order_id=${orderId}`;
        window.location.href = `./login.html?next=${encodeURIComponent(next)}`;
        return;
      }
      if (error.status === 404) {
        showNotFound();
        return;
      }
      document.getElementById("confirmation-title").textContent = "Could not load this order";
      document.getElementById("confirmation-copy").textContent = error.message || "Check your connection and try again.";
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  loadOrder();
  pollTimer = setInterval(loadOrder, 10000);
  window.addEventListener("pagehide", () => {
    if (pollTimer) clearInterval(pollTimer);
  });
})();
