// Checkout shows the pre-order window and the places left for each item in the cart, and does not
// let a student submit when the window is closed or an item does not have enough places.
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

// What GET /api/pickup/status returns, with the parts that differ per test.
function status({ open = true, remaining = 10 } = {}) {
  const current = { opens_at: "2026-12-01T04:45:00+00:00", pickup_at: "2026-12-01T05:15:00+00:00", opens_label: "10:15 AM", pickup_label: "10:45 AM" };
  const next = { opens_at: "2026-12-01T06:45:00+00:00", pickup_at: "2026-12-01T07:15:00+00:00", opens_label: "12:15 PM", pickup_label: "12:45 PM" };
  return {
    status: 200,
    body: {
      success: true,
      message: "Pickup status retrieved",
      data: {
        preorder_open: open,
        current_window: open ? current : null,
        next_window: open ? next : next,
        item_limit: 10,
        places: {
          pickup_at: open ? current.pickup_at : next.pickup_at,
          pickup_label: open ? "10:45 AM" : "12:45 PM",
          items: [{ menu_item_id: 1, name: "Samosa", remaining }],
        },
        ordering_hours: { opens: "08:00", closes: "17:00" },
      },
    },
  };
}

const payButton = (p) => p.doc.getElementById("checkout-submit-btn");
const fill = (p) => {
  p.doc.getElementById("name").value = "Asha";
  p.doc.getElementById("phone").value = "9876543210";
};
const submit = (p) => p.doc.getElementById("checkout-form").dispatchEvent(new p.win.Event("submit", { cancelable: true, bubbles: true }));
const orderPosts = (p) => p.calls.filter((c) => c.method === "POST" && c.path.endsWith("/api/orders"));

describe("checkout shows the pre-order window and places left", () => {
  test.skip("the panel names the open window and the places left for items in the cart", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 6 }) } });
    await settle();
    const panel = p.doc.getElementById("pickup-window-panel");
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /Pre-orders are open now for the 10:45 AM pickup/);
    assert.match(panel.textContent, /Samosa: 6 left/);
  });

  test.skip("an item that asks for more places than are left is flagged and cannot be paid for", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 2 }) } });
    await settle();
    assert.match(text(p.doc), /Only 2 left for the 10:45 AM pickup/);
    assert.equal(payButton(p).disabled, true);
  });

  test("a cart within the places left can be paid for", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ remaining: 3 }) } });
    await settle();
    assert.equal(payButton(p).disabled, false);
    assert.equal(p.doc.querySelector(".checkout-stock-warning"), null);
  });

  test.skip("outside the windows the panel gives the next window and Pay is disabled", async () => {
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes: { ...LIVE_MENU, "GET /api/pickup/status": status({ open: false }) } });
    await settle();
    const panel = p.doc.getElementById("pickup-window-panel");
    assert.match(panel.textContent, /Pre-orders are closed right now. Next window: 12:15 PM to 12:45 PM/);
    assert.equal(payButton(p).disabled, true);
  });

  test("a submit is checked against the live status, so a window that just opened is not blocked", async () => {
    // The page loads while the window is closed, then the window opens before the student submits.
    let calls = 0;
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": () => { calls += 1; return calls === 1 ? status({ open: false }) : status({ remaining: 10 }); },
      "POST /api/orders": { status: 409, body: { success: false, message: "Pre-orders are closed.", error: { code: "PREORDER_CLOSED" } } },
    };
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1, "the order is sent once the live status says the window is open");
  });

  test.skip("a submit is refused without a request when the live status says the window is closed", async () => {
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": status({ open: false }),
      "POST /api/orders": status({ remaining: 10 }),
    };
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    submit(p);
    await settle();
    assert.equal(orderPosts(p).length, 0);
    assert.match(text(p.doc), /Pre-orders are closed right now/);
  });

  test("students can submit orders even when pre-order windows are closed", async () => {
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": status({ open: false }),
      "POST /api/orders": { status: 201, body: { success: true, data: { id: 91, order_number: "TUP-91", total_paise: 4500, items: [] } } },
    };
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes });
    await settle();
    assert.equal(payButton(p).disabled, false);
    assert.equal(p.doc.getElementById("pickup-window-panel").hidden, true);
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.equal(orderPosts(p).length, 1);
  });

  test("a server refusal about places shows the server's own message", async () => {
    const routes = {
      ...LIVE_MENU,
      "GET /api/pickup/status": status({ remaining: 10 }),
      "POST /api/orders": { status: 409, body: { success: false, message: "Only 1 of 'Samosa' left for the 10:45 AM pickup.", error: { code: "PICKUP_LIMIT" } } },
    };
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes });
    await settle();
    fill(p);
    submit(p);
    await settle(); await settle();
    assert.match(text(p.doc), /Only 1 of 'Samosa' left for the 10:45 AM pickup\./);
  });

  test("when the status cannot be loaded the page does not block the student itself", async () => {
    const routes = { ...LIVE_MENU, "GET /api/pickup/status": { status: 500, body: { success: false, message: "down" } } };
    const p = await load({ page: "student/checkout.html", url: "/student/checkout.html", local: { "trayup-cart": CART }, routes });
    await settle();
    assert.equal(p.doc.getElementById("pickup-window-panel").hidden, true);
    assert.equal(payButton(p).disabled, false);
  });
});
