/* Client-side script for TrayUP student (payment). */
(function () {
  window.trayPayment = {
    getMethods: () => trayApi.get("/payments/methods"),
    getStatus: (orderId) => trayApi.get(`/payments/${orderId}/status`),
    initiateUpi: (orderId, returnUrl) => {
      const body = { order_id: orderId };
      if (returnUrl) body.return_url = returnUrl;
      return trayApi.post("/payments/upi/initiate", body);
    },
    submitUpiClaim: (orderId, utrNumber, paymentApp) => {
      const body = { order_id: orderId };
      if (utrNumber) body.utr_number = utrNumber;
      if (paymentApp) body.payment_app = paymentApp;
      return trayApi.post("/payments/upi/submit-claim", body);
    },
    completeSandbox: (orderId) => trayApi.post("/payments/sandbox/complete", { order_id: orderId })
  };
})();
