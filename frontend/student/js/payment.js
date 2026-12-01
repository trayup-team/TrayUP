(function () {
  window.trayPayment = {
    getMethods: (orderId) => trayApi.get(orderId ? `/payments/methods?order_id=${encodeURIComponent(orderId)}` : "/payments/methods"),
    createRazorpayOrder: (orderId) => trayApi.post("/payments/create-order", { order_id: orderId }),
    verifyRazorpay: (payload) => trayApi.post("/payments/verify", payload),
    initiateUpi: (orderId) => trayApi.post("/payments/upi/initiate", { order_id: orderId }),
    submitUpiClaim: (orderId, utrNumber) => {
      const body = { order_id: orderId };
      if (utrNumber) body.utr_number = utrNumber;
      return trayApi.post("/payments/upi/submit-claim", body);
    },
    completeSandbox: (orderId) => trayApi.post("/payments/sandbox/complete", { order_id: orderId }),
    checkStatus: (orderId) => trayApi.get(`/payments/${orderId}/status`)
  };
})();
