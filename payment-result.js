// Shown after Razorpay Checkout sends the student back from their UPI app. The backend has
// already verified the payment and set the status in the URL. For a successful payment the
// page shows the confirmation for three seconds, then carries the student on to their order.
(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const params = new URLSearchParams(location.search);
  const outcome = params.get("status");
  const orderId = Number(params.get("order_id"));
  const hasOrder = Number.isInteger(orderId) && orderId > 0;
  const receipt = (params.get("receipt") || "").slice(0, 40);

  const eyebrow = document.getElementById("result-eyebrow");
  const title = document.getElementById("result-title");
  const message = document.getElementById("result-message");
  const receiptLine = document.getElementById("result-receipt");
  const countdown = document.getElementById("result-countdown");
  const primary = document.getElementById("result-primary");
  const secondary = document.getElementById("result-secondary");

  function setLink(link, href, label) {
    link.setAttribute("href", href);
    link.textContent = label;
    link.hidden = false;
  }

  if (outcome === "success" && hasOrder) {
    // The cart and the saved checkout key belong to an order that is now paid.
    trayStorage.remove("trayup-cart");
    window.sessionStorage.removeItem("trayup-checkout-key");

    const target = `./order-placed-animation.html?order_id=${orderId}&receipt=${encodeURIComponent(receipt)}`;
    eyebrow.textContent = "PAYMENT RECEIVED";
    title.textContent = "Payment successful";
    message.textContent = "Thank you. Your order is confirmed.";
    if (receipt) {
      receiptLine.textContent = `Order ${receipt}`;
      receiptLine.hidden = false;
    }
    setLink(primary, target, "View my order now");

    let secondsLeft = 3;
    const tick = () => {
      if (secondsLeft <= 0) {
        location.replace(target);
        return;
      }
      countdown.hidden = false;
      countdown.textContent = `Taking you to your order in ${secondsLeft}…`;
      secondsLeft -= 1;
      setTimeout(tick, 1000);
    };
    tick();
    return;
  }

  if (outcome === "refund") {
    eyebrow.textContent = "PAYMENT RECEIVED";
    title.textContent = "Order not placed";
    message.textContent = "Your payment arrived after this order had expired, so it will be refunded.";
    setLink(primary, "../index.html", "Back to menu");
    return;
  }

  eyebrow.textContent = "PAYMENT";
  title.textContent = "Payment not completed";
  message.textContent = "We could not confirm a payment for this order. If money was taken from your account, "
    + "do not pay again. Keep the transaction ID from your UPI app and contact the canteen.";
  setLink(primary, "../index.html", "Back to menu");
  setLink(secondary, "./checkout.html", "Back to checkout");
})();
