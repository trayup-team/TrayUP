// Razorpay Checkout on the student checkout page: Pay opens UPI only (Google Pay, PhonePe, Paytm),
// the order is locked while the payment window is open, and the result page confirms a paid order
// for three seconds before carrying the student on to it.
const { test, describe, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadPage, settle, text, wait } = require("./harness");

const ROOT = process.env.FRONTEND_ROOT || path.resolve(__dirname, "../../frontend");
const open = [];
afterEach(() => { while (open.length) { try { open.pop().close(); } catch (_) {} } });
const load = async (opts) => { const p = await loadPage({ root: ROOT, ...opts }); open.push(p); return p; };

// Options built inside the page come from another JS realm, so compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));

const CART = JSON.stringify([{ id: 1, name: "Samosa", price: 10, qty: 2 }]);
const liveMenu = { "GET /api/menu": { status: 200, body: { items: [{ id: 1, name: "Samosa", price_paise: 1000, is_available: true }] } } };
const created = { status: 201, body: { success: true, message: "", data: { id: 7, order_number: "TU2611270001", total_paise: 2000, order_status: "pending_payment", payment_status: "pending", items: [] } } };
const razorpayOrder = { status: 200, body: { success: true, message: "", data: { key_id: "rzp_test_key", razorpay_order_id: "order_test_7", amount_paise: 2000, currency: "INR", order_id: 7, order_number: "TU2611270001" } } };

// Stands in for checkout.razorpay.com's script and records what the page asks it to open.
function fakeRazorpay(p) {
  const seen = { options: null, opened: 0, listeners: {} };
  p.win.Razorpay = function (options) {
    seen.options = options;
    this.open = () => { seen.opened += 1; };
    this.on = (event, handler) => { seen.listeners[event] = handler; };
  };
  return seen;
}

const fill = (p) => {
  p.doc.getElementById("name").value = "Asha";
  p.doc.getElementById("phone").value = "9876543210";
};
const submit = (p) => p.doc.getElementById("checkout-form").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
const callsTo = (p, pathname) => p.calls.filter((call) => call.path === pathname);

describe("Pay opens Razorpay Checkout for UPI only", () => {
  const checkoutRoutes = { ...liveMenu, "POST /api/orders": created, "POST /api/payments/create-order": razorpayOrder };

  test("the order is saved without UPI links, and Razorpay opens with Google Pay, PhonePe and Paytm first", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: checkoutRoutes });
    const seen = fakeRazorpay(p);
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();

    const orderBody = callsTo(p, "/api/orders")[0].body;
    assert.equal(orderBody.initiate_upi, undefined, "the server is not asked to build UPI links any more");
    assert.equal(callsTo(p, "/api/payments/create-order").length, 1);
    assert.equal(seen.opened, 1, "the Razorpay window opens once");

    const options = plain(seen.options);
    assert.equal(options.key, "rzp_test_key");
    assert.equal(options.order_id, "order_test_7");
    assert.equal(options.amount, 2000);
    assert.equal(options.currency, "INR");
    assert.equal(options.redirect, true, "Razorpay sends the browser back after paying");
    assert.match(options.callback_url, /\/api\/payments\/razorpay\/callback$/);
    assert.deepEqual(options.method, { upi: true, card: false, netbanking: false, wallet: false, emi: false, paylater: false });
    assert.deepEqual(options.prefill, { name: "Asha", contact: "9876543210" });

    const intent = options.config.display.blocks.upi.instruments[0];
    assert.deepEqual(intent.flows, ["intent"]);
    assert.deepEqual(intent.apps, ["google_pay", "phonepe", "paytm"]);
    assert.deepEqual(options.config.display.sequence, ["block.upi"]);
    assert.equal(options.config.display.preferences.show_default_blocks, false, "no cards or netbanking are offered");
  });

  test("the cart is kept and the details are locked while the payment window is open", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: checkoutRoutes });
    fakeRazorpay(p);
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();

    assert.notEqual(p.win.localStorage.getItem("trayup-cart"), null, "the cart is kept until the payment succeeds");
    assert.equal(p.doc.getElementById("name").disabled, true);
    assert.equal(p.doc.getElementById("phone").disabled, true);
  });

  test("closing the Razorpay window re-enables Pay, and paying again reuses the same order", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: checkoutRoutes });
    const seen = fakeRazorpay(p);
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();

    seen.options.modal.ondismiss();
    await settle();
    const button = p.doc.getElementById("checkout-submit-btn");
    assert.equal(button.disabled, false, "Pay can be used again");
    assert.match(button.textContent, /Pay ₹20/);

    submit(p);
    await settle(); await settle();
    assert.equal(callsTo(p, "/api/orders").length, 1, "no second order is created");
    assert.equal(callsTo(p, "/api/payments/create-order").length, 2, "the same order is opened again");
    assert.equal(seen.opened, 2);
  });

  test("a payment the app declines shows Razorpay's reason and leaves the window open", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: checkoutRoutes });
    const seen = fakeRazorpay(p);
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();

    seen.listeners["payment.failed"]({ error: { description: "Payment was declined by the app" } });
    await settle();
    assert.match(text(p.doc), /Payment was declined by the app/);
    assert.equal(seen.opened, 1, "the window is not reopened by the failure");
  });

  test("if Razorpay Checkout cannot load, the page says so and Pay stays usable", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: checkoutRoutes });
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();

    assert.match(text(p.doc), /Payment could not be opened/);
    assert.equal(p.doc.getElementById("checkout-submit-btn").disabled, false);
  });
});

describe("the payment result page", () => {
  test("a paid order clears the cart, shows the confirmation for three seconds, then goes to the order", async () => {
    const p = await load({
      page: "student/payment-result.html", url: "/student/payment-result.html?status=success&order_id=7&receipt=TU2611270001",
      local: { "trayup-cart": CART }, session: { "trayup-checkout-key": JSON.stringify({ key: "k", fingerprint: "f" }) },
    });
    await settle();

    assert.equal(p.win.localStorage.getItem("trayup-cart"), null, "the paid cart is cleared");
    assert.equal(p.win.sessionStorage.getItem("trayup-checkout-key"), null, "the checkout key is cleared");
    assert.match(text(p.doc), /Payment successful/);
    assert.match(text(p.doc), /TU2611270001/);
    assert.equal(p.doc.getElementById("result-countdown").textContent, "Taking you to your order in 3…");

    await wait(2500);
    assert.equal(p.navigations.length, 0, "the confirmation is still on screen after two and a half seconds");
    await wait(1200);
    assert.ok(p.navigations.length > 0, "after three seconds the page carries on to the order");
  });

  test("a payment that could not be confirmed says so and does not move the student on", async () => {
    const p = await load({
      page: "student/payment-result.html", url: "/student/payment-result.html?status=failed",
      local: { "trayup-cart": CART },
    });
    await settle();

    assert.match(text(p.doc), /Payment not completed/);
    assert.match(text(p.doc), /do not pay again/);
    assert.notEqual(p.win.localStorage.getItem("trayup-cart"), null, "the cart is kept so the order can be tried again");
    await wait(3300);
    assert.equal(p.navigations.length, 0, "no automatic redirect for a failed payment");
  });

  test("an order that arrived after it expired is explained as a refund", async () => {
    const p = await load({ page: "student/payment-result.html", url: "/student/payment-result.html?status=refund&order_id=7" });
    await settle();
    assert.match(text(p.doc), /Order not placed/);
    assert.match(text(p.doc), /will be refunded/);
  });
});
