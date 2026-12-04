// Order now and pre-order rules, shared by the cart, product and checkout pages.
//
// "now": any time while the canteen takes orders (its opening and closing hours).
// "preorder": only inside a pickup window (the 30 minutes before each pickup), with a limit on
// how many of each item one pickup can take.
//
// The server enforces these rules on every order. This file only gives the student an
// immediate, clear answer before they leave the page.
(function () {
  const ORDER_NOW = "now";
  const PREORDER = "preorder";

  function nextWindowText(status) {
    const next = status.next_window;
    return next ? `Next window: ${next.opens_label} to ${next.pickup_label}.` : "";
  }

  function orderingHoursText(status) {
    const hours = status.ordering_hours || {};
    return `Ordering is open from ${hours.opens_label || "8:00 AM"} to ${hours.closes_label || "5:00 PM"}.`;
  }

  async function fetchStatus() {
    const response = await trayApi.get("/pickup/status");
    return response?.data || null;
  }

  // Resolves to { ok: true, status } when the student may go on, or { ok: false, message }.
  // An unknown status is not treated as open: the student is asked to try again.
  async function checkOrderType(mode) {
    let status;
    try {
      status = await fetchStatus();
    } catch (error) {
      return { ok: false, message: "Could not check the canteen's ordering times. Please try again." };
    }
    if (!status) {
      return { ok: false, message: "Could not check the canteen's ordering times. Please try again." };
    }
    if (status.ordering_open === false) {
      return { ok: false, message: mode === PREORDER
        ? `Pre-orders are closed for now. ${orderingHoursText(status)}`
        : orderingHoursText(status) };
    }
    if (mode === PREORDER && status.preorder_open !== true) {
      return { ok: false, message: `Pre-orders are closed for now. ${nextWindowText(status)}`.trim() };
    }
    return { ok: true, status };
  }

  window.trayPickup = { ORDER_NOW, PREORDER, fetchStatus, checkOrderType, orderingHoursText };
})();
