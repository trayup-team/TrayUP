(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const params = new URLSearchParams(window.location.search);
  const orderId = Number(params.get("order_id"));
  const receipt = document.getElementById("receipt-number");
  const trackLink = document.querySelector(".confirmation-actions a");
  const setText = (id, value) => {
    document.getElementById(id).textContent = String(value ?? "");
  };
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
      const paid = ["paid", "captured", "completed", "success"].includes(paymentStatus);
      const awaitingConfirmation = paymentStatus === "awaiting_confirmation";
      receipt.textContent = order.order_number || `#${order.id}`;
      setText("confirmation-name", order.customer_name || "Not provided");
      setText("confirmation-phone", order.customer_phone || "Not provided");
      setText("confirmation-instructions", order.instructions || "No special instructions");
      setText(
        "confirmation-payment",
        paid
          ? "Payment confirmed"
          : awaitingConfirmation
            ? "Awaiting staff UTR verification"
            : "Online payment pending"
      );
      if (!paid) {
        document.getElementById("confirmation-title").textContent = awaitingConfirmation
          ? "Payment verification pending"
          : "Payment pending";
        document.getElementById("confirmation-copy").textContent = awaitingConfirmation
          ? "Your UTR claim has been submitted. Kitchen staff will verify your payment before preparing your order."
          : "Your order is waiting for online payment.";
        document.getElementById("payment-progress").classList.remove("complete");
        document.getElementById("payment-progress").classList.add("active");
      }

      const items = Array.isArray(order.items) ? order.items : [];
      document.getElementById("confirmation-food-track").innerHTML = items.length
        ? items.map((item) => `<article class="confirmation-food-card"><div><strong>${escapeHtml(item.item_name || "Food")}</strong><span>Qty ${Number(item.quantity) || 1}</span></div></article>`).join("")
        : '<p style="color:var(--muted)">No food items found.</p>';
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
})();
