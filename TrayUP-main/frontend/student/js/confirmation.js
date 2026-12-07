(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const params = new URLSearchParams(window.location.search);
  const orderId = Number(params.get("order_id"));
  const receipt = document.getElementById("receipt-number");
  const trackLink = document.querySelector(".confirmation-actions a");
  const printBtn = document.getElementById("print-receipt-btn");
  const cancelBtn = document.getElementById("cancel-unconfirmed-btn");
  const supportLink = document.getElementById("support-order-link");
  let refreshTimer = null;
  let lastPaymentStatus = null;
  let lastOrderStatus = null;

  if (printBtn) {
    printBtn.addEventListener("click", () => {
      if (typeof window.print === "function") window.print();
    });
  }
  if (cancelBtn) {
    cancelBtn.addEventListener("click", async () => {
      if (!window.confirm("Cancel this order? Your payment has not been confirmed yet.")) return;
      cancelBtn.disabled = true;
      try {
        await trayApi.post(`/orders/${orderId}/cancel`, {});
        if (window.trayNotify) window.trayNotify("Order cancelled.");
        await loadOrder();
      } catch (error) {
        cancelBtn.disabled = false;
        if (window.trayNotify) window.trayNotify(error.message || "Could not cancel the order.");
      }
    });
  }

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value ?? "");
  };

  function formatTimestamp(iso) {
    if (!iso) return "—";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return String(iso);
    return parsed.toLocaleString("en-IN", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  const showNotFound = () => {
    document.getElementById("confirmation-title").textContent = "Order not found";
    document.getElementById("confirmation-copy").textContent = "We couldn’t find this order. Open My Orders to check your order history.";
    receipt.textContent = "Unavailable";
    document.getElementById("confirmation-food-track").textContent = "";
    const qrPanel = document.getElementById("qr-receipt-panel");
    if (qrPanel) qrPanel.hidden = true;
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

      const rawPaymentStatus = String(order.payment_status || "").toLowerCase();
      const orderStatus = String(order.order_status || "").toLowerCase();
      const paid = ["paid", "captured", "completed", "success"].includes(rawPaymentStatus);
      const awaitingConfirmation = rawPaymentStatus === "awaiting_confirmation";
      const wasPaid = lastPaymentStatus !== null && ["paid", "captured", "completed", "success"].includes(lastPaymentStatus);
      if (lastPaymentStatus !== null && !wasPaid && paid && typeof window.trayNotify === "function") {
        window.trayNotify("Payment confirmed! Your order is now being prepared.");
      } else if (
        lastOrderStatus !== null &&
        lastOrderStatus !== "cancelled" &&
        orderStatus === "cancelled" &&
        typeof window.trayNotify === "function"
      ) {
        window.trayNotify("This order was cancelled.");
      }
      lastPaymentStatus = rawPaymentStatus;
      lastOrderStatus = orderStatus;
      const amountRupees = order.total_paise != null
        ? `₹${(Number(order.total_paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
        : "—";
      const customerName = order.customer_name || "Not provided";

      receipt.textContent = order.order_number || `#${order.id}`;
      if (supportLink && order.order_number) {
        supportLink.href = `./support.html?order=${encodeURIComponent(order.order_number)}`;
      }
      if (cancelBtn) {
        const canCancelUnconfirmed = !paid && orderStatus === "pending_payment" && rawPaymentStatus !== "failed";
        cancelBtn.hidden = !canCancelUnconfirmed;
        cancelBtn.disabled = false;
      }
      setText("confirmation-name", customerName);
      setText("confirmation-phone", order.customer_phone || "Not provided");
      setText("confirmation-canteen", order.canteen_name || "Main Canteen");
      setText("confirmation-amount", amountRupees);
      setText("confirmation-ordered-at", formatTimestamp(order.created_at));
      setText("confirmation-instructions", order.instructions || "No special instructions");

      const deliveredCard = document.getElementById("confirmation-delivered-card");
      if (order.delivered_at && deliveredCard) {
        deliveredCard.hidden = false;
        setText("confirmation-delivered-at", formatTimestamp(order.delivered_at));
      } else if (deliveredCard) {
        deliveredCard.hidden = true;
      }

      const paymentProgress = document.getElementById("payment-progress");
      const completionProgress = document.getElementById("completion-progress");

      if (paid) {
        setText("confirmation-payment", "Payment confirmed");
        document.getElementById("confirmation-title").textContent =
          orderStatus === "collected" ? "Order collected" :
          orderStatus === "ready" ? "Order ready for pickup" : "Order confirmed";
        document.getElementById("confirmation-copy").textContent =
          orderStatus === "collected" ? "Your order has been handed over at the counter." :
          orderStatus === "ready" ? "Your food is ready! Show your QR receipt at the canteen counter scanner." :
          "Your payment is verified and the kitchen is preparing your food.";
        paymentProgress.classList.add("complete");
        paymentProgress.classList.remove("active");
        if (orderStatus === "collected") {
          completionProgress.classList.add("complete");
          completionProgress.classList.remove("active");
        } else {
          completionProgress.classList.add("active");
        }
      } else if (awaitingConfirmation) {
        setText("confirmation-payment", "Payment submitted · Verifying");
        document.getElementById("confirmation-title").textContent = "Receipt generated · Verifying payment";
        document.getElementById("confirmation-copy").textContent =
          "Your payment claim has been recorded and your QR receipt is ready below. Canteen staff are verifying your payment — this page updates automatically.";
        paymentProgress.classList.remove("complete");
        paymentProgress.classList.add("active");
      } else if (orderStatus === "cancelled" || rawPaymentStatus === "failed") {
        setText("confirmation-payment", rawPaymentStatus === "failed" ? "Payment not confirmed" : "Cancelled");
        document.getElementById("confirmation-title").textContent = "Order cancelled";
        document.getElementById("confirmation-copy").textContent =
          "This order was cancelled. Any eligible payment or token refund will be processed.";
        paymentProgress.classList.remove("complete", "active");
        completionProgress.classList.remove("complete", "active");
      } else {
        setText("confirmation-payment", "Online payment pending");
        document.getElementById("confirmation-title").textContent = "Payment pending";
        document.getElementById("confirmation-copy").textContent = "Your order is waiting for online payment.";
        paymentProgress.classList.remove("complete");
        paymentProgress.classList.add("active");
      }

      const qrPanel = document.getElementById("qr-receipt-panel");
      const qrContainer = document.getElementById("receipt-qr-container");
      const showReceiptQr = (paid || awaitingConfirmation)
        && (order.receipt_qr_svg || order.receipt_token)
        && orderStatus !== "cancelled";
      if (qrPanel && qrContainer) {
        if (showReceiptQr) {
          qrPanel.hidden = false;
          qrContainer.innerHTML = order.receipt_qr_svg || "";
          setText("receipt-qr-name", customerName);
          setText("receipt-qr-amount", amountRupees);
          setText("receipt-token-code", order.receipt_token || order.order_number || "");
        } else {
          qrPanel.hidden = true;
          qrContainer.innerHTML = "";
        }
      }

      const items = Array.isArray(order.items) ? order.items : [];
      document.getElementById("confirmation-food-track").innerHTML = items.length
        ? items.map((item) => {
          const lineRupees = item.line_total_paise != null
            ? ` · ₹${(Number(item.line_total_paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
            : "";
          return `<article class="confirmation-food-card"><div><strong>${escapeHtml(item.item_name || "Food")}</strong><span>Qty ${Number(item.quantity) || 1}${lineRupees}</span></div></article>`;
        }).join("")
        : '<p style="color:var(--muted)">No food items found.</p>';

      if (orderStatus === "collected" || orderStatus === "cancelled") {
        clearInterval(refreshTimer);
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
  refreshTimer = setInterval(loadOrder, 3000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadOrder();
  });
  window.addEventListener("pagehide", () => clearInterval(refreshTimer));
})();
