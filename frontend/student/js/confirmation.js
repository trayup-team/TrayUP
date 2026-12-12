/* Client-side script for TrayUP student (confirmation). */
(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const params = new URLSearchParams(window.location.search);
  const orderId = Number(params.get("order_id"));
  const receipt = document.getElementById("receipt-number");
  const trackLink = document.querySelector(".confirmation-actions a");
  const printBtn = document.getElementById("print-receipt-btn");
  let refreshTimer = null;

  if (printBtn) {
    printBtn.addEventListener("click", () => {
      if (typeof window.print === "function") window.print();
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

  let celebrated = false;
  let waitOrbCard = null;
  let notifiedConfirmed = false;
  let notifiedReady = false;
  function triggerOrderCelebration() {
    if (celebrated) return;
    celebrated = true;
    const hero = document.querySelector(".confirmation-hero");
    if (!hero) return;
    hero.classList.add("is-celebrating");
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const layer = document.createElement("div");
    layer.className = "order-celebrate-confetti";
    layer.setAttribute("aria-hidden", "true");
    const colors = ["#1d7a4f", "#f4c430", "#e76f51", "#2a9d8f", "#f4a261", "#4caf50"];
    for (let i = 0; i < 18; i += 1) {
      const dot = document.createElement("span");
      dot.className = "order-celebrate-dot";
      const angle = (Math.PI * 2 * i) / 18 + (i % 3) * 0.12;
      const dist = 56 + (i % 4) * 24;
      const tx = Math.round(Math.cos(angle) * dist);
      const ty = Math.round(Math.sin(angle) * dist * 0.7 - 12);
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty("--tx", `${tx}px`);
      dot.style.setProperty("--ty", `${ty}px`);
      dot.style.setProperty("--rot", `${(i % 2 ? 1 : -1) * (180 + i * 18)}deg`);
      dot.style.setProperty("--d", `${(i % 5) * 0.04}s`);
      if (i % 3 === 0) dot.style.borderRadius = "50%";
      layer.appendChild(dot);
    }
    hero.appendChild(layer);
    setTimeout(() => layer.remove(), 1700);
  }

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
      const amountRupees = order.total_paise != null
        ? `₹${(Number(order.total_paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
        : "—";
      const customerName = order.customer_name || "Not provided";
      const utrNumber = order.utr_number || "";

      receipt.textContent = order.order_number || `#${order.id}`;
      setText("confirmation-name", customerName);
      setText("confirmation-phone", order.customer_phone || "Not provided");
      setText("confirmation-canteen", order.canteen_name || "Charts and Juice");
      setText("confirmation-amount", amountRupees);
      setText("confirmation-ordered-at", formatTimestamp(order.created_at));
      setText("confirmation-instructions", order.instructions || "No special instructions");

      const utrCard = document.getElementById("confirmation-utr-card");
      if (utrCard) {
        if (utrNumber) {
          utrCard.hidden = false;
          setText("confirmation-utr", utrNumber);
        } else {
          utrCard.hidden = true;
        }
      }

      const deliveredCard = document.getElementById("confirmation-delivered-card");
      if (order.delivered_at && deliveredCard) {
        deliveredCard.hidden = false;
        setText("confirmation-delivered-at", formatTimestamp(order.delivered_at));
      } else if (deliveredCard) {
        deliveredCard.hidden = true;
      }

      const paymentProgress = document.getElementById("payment-progress");
      const completionProgress = document.getElementById("completion-progress");

      const waitHost = document.getElementById("waiting-orb-host");
      if (awaitingConfirmation && waitHost && window.trayWaitOrb) {
        waitOrbCard = window.trayWaitOrb.mountWaitingCard(waitHost, order);
      } else if (paid) {
        if (waitOrbCard) {
          waitOrbCard.markConfirmed();
        } else if (waitHost) {
          waitHost.hidden = true;
        }
        if (window.trayWaitOrb) window.trayWaitOrb.clearState(orderId);
      } else if (rawPaymentStatus === "failed" || orderStatus === "cancelled") {
        if (waitOrbCard) { waitOrbCard.destroy(); waitOrbCard = null; }
        if (waitHost) waitHost.hidden = true;
        if (window.trayWaitOrb) window.trayWaitOrb.clearState(orderId);
      }
      if (paid) { triggerOrderCelebration(); }
      if (paid && !notifiedConfirmed) {
        notifiedConfirmed = true;
        if (window.trayNotify && typeof trayNotify.push === "function") {
          trayNotify.push(
            "Order Confirmed!",
            `${order.order_number || "#" + order.id} (${order.canteen_name || "Charts and Juice"}) is confirmed. The kitchen is preparing your food.`,
            { type: "success", sound: true, duration: 6500 }
          );
        }
      }
      if (orderStatus === "ready" && !notifiedReady) {
        notifiedReady = true;
        if (window.trayNotify && typeof trayNotify.push === "function") {
          trayNotify.push(
            "Order Ready for Pickup!",
            `${order.order_number || "#" + order.id} is ready at ${order.canteen_name || "the counter"}. Show your QR receipt.`,
            { type: "order", sound: true, duration: 7500 }
          );
        }
      }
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
      } else if (rawPaymentStatus === "failed" || orderStatus === "cancelled") {
        setText("confirmation-payment", "Payment not confirmed");
        document.getElementById("confirmation-title").textContent = "Payment failed or cancelled";
        document.getElementById("confirmation-copy").textContent =
          "This order was not confirmed as paid and has been cancelled. Return to the menu to place a new order.";
        paymentProgress.classList.remove("complete", "active");
      } else if (awaitingConfirmation) {
        setText("confirmation-payment", "Awaiting verification (not yet paid)");
        document.getElementById("confirmation-title").textContent = "Awaiting payment verification";
        document.getElementById("confirmation-copy").textContent =
          "Your payment notification was sent. Canteen staff are verifying the exact amount received — your order will move to the kitchen and unlock your pickup QR as soon as it is confirmed.";
        paymentProgress.classList.remove("complete");
        paymentProgress.classList.add("active");
      } else {
        setText("confirmation-payment", "Online payment pending");
        document.getElementById("confirmation-title").textContent = "Payment pending";
        document.getElementById("confirmation-copy").textContent = "Your order is waiting for online payment verification.";
        paymentProgress.classList.remove("complete");
        paymentProgress.classList.add("active");
      }

      const qrPanel = document.getElementById("qr-receipt-panel");
      const qrContainer = document.getElementById("receipt-qr-container");
      const showReceiptQr = paid
        && (order.receipt_qr_svg || order.receipt_token)
        && orderStatus !== "cancelled";
      if (qrPanel && qrContainer) {
        if (showReceiptQr) {
          qrPanel.hidden = false;
          qrContainer.innerHTML = order.receipt_qr_svg || "";
          setText("receipt-qr-name", customerName);
          setText("receipt-qr-amount", amountRupees);
          setText("receipt-token-code", order.receipt_token || order.order_number || "");
          const qrUtrRow = document.getElementById("receipt-qr-utr-row");
          if (qrUtrRow) {
            if (utrNumber) {
              qrUtrRow.hidden = false;
              setText("receipt-qr-utr", utrNumber);
            } else {
              qrUtrRow.hidden = true;
            }
          }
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
