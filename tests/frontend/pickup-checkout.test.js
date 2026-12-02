// Order now and pre-order on the cart, product and checkout pages, and the slide-to-order control.
const { test, describe, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadPage, settle, text } = require("./harness");

const ROOT = process.env.FRONTEND_ROOT || path.resolve(__dirname, "../../frontend");
const open = [];
afterEach(() => { while (open.length) { try { open.pop().close(); } catch (_) {} } });
const load = async (opts) => { const p = await loadPage({ root: ROOT, ...opts }); open.push(p); return p; };

const CART = JSON.stringify([{ id: 1, name: "Samosa", price: 15, qty: 3 }]);
const LIVE_MENU = { "GET /api/menu": { status: 200, body: { items: [
  { id: 1, name: "Samosa", price_paise: 1500, is_available: true },
] } } };

// What GET /api/pickup/status returns. `ordering` is whether the canteen takes orders right now,
// `preorder` whether a pickup window is open, `remaining` the places left for samosa.
function status({ ordering = true, preorder = true, remaining = 10 } = {}) {
  const current = { opens_at: "2026-12-01T04:45:00+00:00", pickup_at: "2026-12-01T05:15:00+00:00", opens_label: "10:15 AM", pickup_label: "10:45 AM" };
  const next = { opens_at: "2026-12-01T06:45:00+00:00", pickup_at: "2026-12-01T07:15:00+00:00", opens_label: "12:15 PM", pickup_label: "12:45 PM" };
  return {
    status: 200,
    body: {
      success: true,
      message: "Pickup status retrieved",
      data: {
        ordering_open: ordering,
        preorder_open: ordering && preorder,
        current_window: preorder && ordering ? current : null,
        next_window: next,
        item_limit: 10,
        places: {
          pickup_at: preorder && ordering ? current.pickup_at : next.pickup_at,
          pickup_label: preorder && ordering ? "10:45 AM" : "12:45 PM",
          items: [{ menu_item_id: 1, name: "Samosa", remaining }],
        },
        ordering_hours: { opens: "08:00", closes: "17:00", opens_label: "8:00 AM", closes_label: "5:00 PM" },
      },
    },
  };
}

const REFUSED = { status: 409, body: { success: false, message: "refused for the test", error: { code: "TEST_REFUSED" } } };
const payButton = (p) => p.doc.getElementById("checkout-submit-btn");
const slider = (p) => p.doc.getElementById("slide-to-order");
const sliderLabel = (p) => p.doc.getElementById("slide-to-order-label").textContent;
const fill = (p) => {
  p.doc.getElementById("name").value = "Asha";
  p.doc.getElementById("phone").value = "9876543210";
};
const submit = (p) => p.doc.getElementById("checkout-form").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
const orderPosts = (p) => p.calls.filter((c) => c.method === "POST" && c.path.endsWith("/api/orders"));
const key = (p, k) => slider(p).dispatchEvent(Object.assign(new p.win.Event("keydown", { cancelable: true, bubbles: true }), { key: k }));

// jsdom has no layout or pointer capture, so the drag tests give the slider and knob a size and stub the capture calls.
function giveSliderASize(p) {
  Object.defineProperty(slider(p), "clientWidth", { value: 300, configurable: true });
  Object.defineProperty(p.doc.getElementById("slide-to-order-knob"), "offsetWidth", { value: 48, configurable: true });
  slider(p).setPointerCapture = () => {};
  slider(p).releasePointerCapture = () => {};
}
function pointer(p, type, clientX) {
  const event = new p.win.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clientX", { value: clientX });
  Object.defineProperty(event, "pointerId", { value: 1 });
  slider(p).dispatchEvent(event);
}

const PREORDER_PAGE = { page: "student/checkout.html", url: "/student/checkout.html?mode=preorder" };
const NOW_PAGE = { page: "student/checkout.html", url: "/student/checkout.html?mode=now" };

describe("pre-order on checkout", () => {
  test("the panel names the open window and the places left for items in the cart", async () => {
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 6 }) } });
    await settle();
    const panel = p.doc.getElementById("pickup-window-panel");
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /Pre-orders are open now for the 10:45 AM pickup/);
    assert.match(panel.textContent, /Samosa: 6 left/);
  });

  test("an item that asks for more places than are left is flagged and cannot be ordered", async () => {
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 2 }) } });
    await settle();
    assert.match(text(p.doc), /Only 2 left for the 10:45 AM pickup/);
    assert.equal(payButton(p).disabled, true);
    assert.equal(slider(p).getAttribute("aria-disabled"), "true");
  });

  test("a cart within the places left can be ordered", async () => {
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 3 }) } });
    await settle();
    assert.equal(payButton(p).disabled, false);
    assert.equal(p.doc.querySelector(".checkout-stock-warning"), null);
  });

  test("between windows the panel says pre-orders are closed for now, and the slider is disabled", async () => {
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ preorder: false }) } });
    await settle();
    assert.match(p.doc.getElementById("pickup-window-panel").textContent, /Pre-orders are closed for now\. Next window: 12:15 PM to 12:45 PM/);
    assert.equal(payButton(p).disabled, true);
  });

  test("a slide is checked against the live status, so a window that just opened is not refused", async () => {
    let calls = 0;
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": () => { calls += 1; return calls === 1 ? status({ preorder: false }) : status({ remaining: 10 }); },
      "POST /api/orders": REFUSED,
    };
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1);
    assert.equal(orderPosts(p)[0].body.order_type, "preorder");
  });

  test("a pre-order is refused without a request when the live status says the window is closed", async () => {
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ preorder: false }) } });
    await settle();
    fill(p);
    submit(p);
    await settle();
    assert.equal(orderPosts(p).length, 0);
    assert.match(text(p.doc), /Pre-orders are closed for now/);
  });

  test("a server refusal about places shows the server's own message", async () => {
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": status({ remaining: 10 }),
      "POST /api/orders": { status: 409, body: { success: false, message: "Only 1 of 'Samosa' left for the 10:45 AM pickup.", error: { code: "PICKUP_LIMIT" } } },
    };
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.match(text(p.doc), /Only 1 of 'Samosa' left for the 10:45 AM pickup\./);
  });

  test("when the status cannot be loaded the page does not block the student itself", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": { status: 500, body: { success: false, message: "down" } } };
    const p = await load({ ...PREORDER_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    assert.equal(p.doc.getElementById("pickup-window-panel").hidden, true);
    assert.equal(payButton(p).disabled, false);
  });
});

describe("order now on checkout", () => {
  test("between pre-order windows an order now still goes through, and says ordering is open", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": status({ preorder: false }), "POST /api/orders": REFUSED };
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    assert.match(p.doc.getElementById("pickup-window-panel").textContent, /Order now\. Ordering is open from 8:00 AM to 5:00 PM\./);
    assert.equal(payButton(p).disabled, false);
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1);
    assert.equal(orderPosts(p)[0].body.order_type, "now");
  });

  test("an order now is not limited by pickup places", async () => {
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ preorder: false, remaining: 0 }) } });
    await settle();
    assert.equal(payButton(p).disabled, false);
    assert.equal(p.doc.querySelector(".checkout-stock-warning"), null);
  });

  test("outside the canteen's hours the order is disabled and says when ordering is open", async () => {
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ ordering: false }) } });
    await settle();
    assert.equal(payButton(p).disabled, true);
    assert.match(text(p.doc), /Ordering is open from 8:00 AM to 5:00 PM/);
  });
});

describe("slide to order", () => {
  test("the slider is shown in place of the plain pay button and names the amount", async () => {
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status() } });
    await settle();
    assert.equal(p.doc.getElementById("slide-to-order-wrap").hidden, false);
    assert.match(sliderLabel(p), /Slide to order · Pay ₹45/);
  });

  test("Enter on the slider sends the order to payment", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": status(), "POST /api/orders": REFUSED };
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    key(p, "Enter");
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1);
  });

  test("a disabled slider does not send anything", async () => {
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ ordering: false }) } });
    await settle();
    fill(p);
    key(p, "Enter");
    await settle();
    assert.equal(orderPosts(p).length, 0);
  });

  test("dragging all the way across sends the order to payment", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": status(), "POST /api/orders": REFUSED };
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    giveSliderASize(p);
    fill(p);
    pointer(p, "pointerdown", 0);
    pointer(p, "pointermove", 280);
    pointer(p, "pointerup", 280);
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1);
  });

  test("letting go part-way does not send the order", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": status(), "POST /api/orders": REFUSED };
    const p = await load({ ...NOW_PAGE, local: { "trayup-cart": CART }, routes });
    await settle();
    giveSliderASize(p);
    fill(p);
    pointer(p, "pointerdown", 0);
    pointer(p, "pointermove", 100);
    pointer(p, "pointerup", 100);
    await settle();
    assert.equal(orderPosts(p).length, 0);
  });
});

describe("order choices on the cart", () => {
  test("Pre-order outside the window shows that pre-orders are closed for now, and does not go on", async () => {
    const p = await load({ page: "student/cart.html", url: "/student/cart.html", local: { "trayup-cart": CART }, routes: { "GET /api/pickup/status": status({ preorder: false }) } });
    await settle();
    p.doc.getElementById("preorder-cart").click();
    await settle(); await settle();
    assert.match(text(p.doc), /Pre-orders are closed for now\./);
    assert.equal(p.navigations.length, 0);
  });

  test("Pre-order inside the window goes on to checkout", async () => {
    const p = await load({ page: "student/cart.html", url: "/student/cart.html", local: { "trayup-cart": CART }, routes: { "GET /api/pickup/status": status() } });
    await settle();
    p.doc.getElementById("preorder-cart").click();
    await settle(); await settle();
    assert.ok(p.navigations.length > 0, "the page moves on to checkout");
  });

  test("Order now is refused with the hours when the canteen is closed", async () => {
    const p = await load({ page: "student/cart.html", url: "/student/cart.html", local: { "trayup-cart": CART }, routes: { "GET /api/pickup/status": status({ ordering: false }) } });
    await settle();
    p.doc.getElementById("order-now-cart").click();
    await settle(); await settle();
    assert.match(text(p.doc), /Ordering is open from 8:00 AM to 5:00 PM/);
    assert.equal(p.navigations.length, 0);
  });
});
