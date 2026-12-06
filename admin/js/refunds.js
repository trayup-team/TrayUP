// Refunds are recorded here after an administrator sends the money outside TrayUP.
(function () {
  "use strict";

  const ui = window.trayUI;
  const root = document.querySelector(".admin-content");
  const PAYMENT_LABEL = {
    created: "Not paid",
    paid: "Paid",
    refund_required: "Refund required",
    partially_refunded: "Partly refunded",
    refunded: "Refunded"
  };
  const REFUND_LABEL = { pending: "Pending", processed: "Processed", failed: "Failed" };

  let payments = [];
  let refunds = [];
  let openFor = null;     // payment_id whose refund form is open
  let formError = null;
  let busy = false;
  let notice = null;

  function paymentRow(p) {
    const actions = p.refundable_paise > 0
      ? ui.el("button", { class: "btn btn-secondary", type: "button", dataset: { refund: String(p.payment_id) }, disabled: busy, text: "Refund…" })
      : ui.el("span", { class: "ui-muted", text: "Nothing to refund" });
    const cells = [
      ui.el("td", null, [
        ui.el("strong", { text: p.order_number || "—" }),
        ui.el("div", { class: "ui-muted", style: "font-size:13px", text: `Payment ${p.payment_id}` })
      ]),
      ui.el("td", { class: "ui-num", text: ui.money(p.amount_paise) }),
      ui.el("td", { class: "ui-num", text: ui.money(p.refunded_paise) }),
      ui.el("td", { class: "ui-num", text: ui.money(p.pending_refund_paise) }),
      ui.el("td", { class: "ui-num", text: ui.money(p.refundable_paise) }),
      ui.el("td", { text: PAYMENT_LABEL[p.payment_status] || p.payment_status }),
      ui.el("td", null, [actions])
    ];
    const rows = [ui.el("tr", null, cells)];
    if (openFor === p.payment_id) rows.push(refundForm(p));
    return rows;
  }

  function refundForm(p) {
    const amount = ui.el("input", { name: "amount", inputmode: "decimal", value: (p.refundable_paise / 100).toFixed(2), style: "height:36px;width:140px;border:1px solid var(--line);border-radius:6px;padding:6px 8px" });
    const reason = ui.el("textarea", { name: "reason", maxlength: 255, placeholder: "Why is this refund being made?", style: "width:100%;min-height:60px;border:1px solid var(--line);border-radius:6px;padding:8px" });
    const submit = ui.el("button", { class: "btn btn-primary", type: "submit", disabled: busy, text: busy ? "Sending…" : "Issue refund" });
    const cancel = ui.el("button", { class: "btn btn-secondary", type: "button", dataset: { cancel: "1" }, text: "Cancel" });
    const form = ui.el("form", { dataset: { refundFor: String(p.payment_id) }, style: "display:grid;gap:10px;max-width:520px" }, [
      ui.el("label", { class: "ui-field" }, ["Amount (₹). Up to " + ui.money(p.refundable_paise), amount]),
      ui.el("label", { class: "ui-field" }, ["Reason", reason]),
      formError ? ui.el("div", { class: "status danger", text: formError }) : null,
      ui.el("div", { style: "display:flex;gap:8px" }, [submit, cancel])
    ]);
    return ui.el("tr", null, [ui.el("td", { colspan: 7 }, [form])]);
  }

  function refundRow(r) {
    const process = r.status === "pending"
      ? ui.el("button", { class: "btn btn-secondary", type: "button", dataset: { processRefund: String(r.id) }, disabled: busy, text: "Mark processed" })
      : ui.el("span", { class: "ui-muted", text: "—" });
    return ui.el("tr", null, [
      ui.el("td", { text: r.order_number || "—" }),
      ui.el("td", { class: "ui-num", text: ui.money(r.amount_paise) }),
      ui.el("td", null, [ui.el("span", { class: r.status === "failed" ? "status danger" : "status", text: REFUND_LABEL[r.status] || r.status })]),
      ui.el("td", { text: r.reason || "" }),
      ui.el("td", { text: r.external_reference || "—" }),
      ui.el("td", { text: ui.formatTime(r.created_at) }),
      ui.el("td", { text: r.processed_at ? ui.formatTime(r.processed_at) : "—" }),
      ui.el("td", null, [process])
    ]);
  }

  function render() {
    const paymentRows = [];
    payments.forEach((p) => paymentRow(p).forEach((row) => paymentRows.push(row)));
    root.replaceChildren(
      ui.header("Refunds"),
      ui.el("p", { class: "ui-muted", style: "margin-top:10px", text: "Record a refund here, send the money separately, then mark it processed with the transfer reference. Pending refunds are reserved against the remaining refundable amount." }),
      ...(notice ? [notice] : []),
      ui.el("div", { class: "ui-section" }, [
        ui.el("h2", { text: "Payments" }),
        ui.table(
          [{ label: "Order" }, { label: "Paid", numeric: true }, { label: "Refunded", numeric: true }, { label: "Pending", numeric: true }, { label: "Refundable", numeric: true }, { label: "Status" }, { label: "" }],
          paymentRows
        )
      ]),
      ui.el("div", { class: "ui-section" }, [
        ui.el("h2", { text: "Recent refunds" }),
        ui.table(
          [{ label: "Order" }, { label: "Amount", numeric: true }, { label: "Status" }, { label: "Reason" }, { label: "Reference" }, { label: "Requested" }, { label: "Processed" }, { label: "" }],
          refunds.map(refundRow)
        )
      ])
    );
  }

  function say(text, tone) {
    notice = ui.notice(text, tone);
    render();
    setTimeout(() => { notice = null; render(); }, 6000);
  }

  async function load() {
    try {
      const [paymentList, refundList] = await Promise.all([
        trayApi.get("/admin/payments"),
        trayApi.get("/admin/payments/refunds")
      ]);
      payments = (paymentList.data && paymentList.data.payments) || [];
      refunds = (refundList.data && refundList.data.refunds) || [];
      render();
    } catch (error) {
      root.replaceChildren(ui.header("Refunds"), ui.errorNotice(error));
    }
  }

  async function issueRefund(form) {
    const paymentId = Number(form.dataset.refundFor);
    const payment = payments.find((p) => p.payment_id === paymentId);
    if (!payment) return;

    const data = new FormData(form);
    const paise = ui.rupeesToPaise(data.get("amount"));
    const reason = String(data.get("reason") || "").trim();
    if (paise === null || paise < 1 || paise > payment.refundable_paise) {
      formError = `Enter an amount from ₹0.01 up to ${ui.money(payment.refundable_paise)}.`;
      render();
      return;
    }
    if (!reason) {
      formError = "Enter a reason for the refund.";
      render();
      return;
    }
    if (!window.confirm(`Record a manual refund of ${ui.money(paise)} for ${payment.order_number}? You will need to send the money separately.`)) {
      return;
    }

    busy = true;
    formError = null;
    render();
    try {
      const response = await trayApi.post(`/admin/payments/${paymentId}/refund`, { amount_paise: paise, reason });
      busy = false;
      openFor = null;
      const status = response.data && response.data.status;
      say(status === "processed"
        ? `Refund of ${ui.money(paise)} recorded as processed.`
        : `Manual refund of ${ui.money(paise)} recorded. Send it separately, then mark it processed.`, "ok");
      await load();
    } catch (error) {
      busy = false;
      formError = error.message || ui.describeError(error).text;
      render();
    }
  }

  async function processRefund(refundId) {
    const refund = refunds.find((item) => item.id === refundId);
    if (!refund || refund.status !== "pending") return;
    const reference = String(window.prompt("Enter the transfer reference for this refund:") || "").trim();
    if (!reference) return;
    if (!window.confirm(`Mark the ${ui.money(refund.amount_paise)} refund for ${refund.order_number} as processed?`)) return;

    busy = true;
    render();
    try {
      await trayApi.post(`/admin/payments/refunds/${refundId}/process`, { external_reference: reference });
      busy = false;
      say(`Refund for ${refund.order_number} marked processed.`, "ok");
      await load();
    } catch (error) {
      busy = false;
      say(error.message || ui.describeError(error).text, "error");
    }
  }

  root.addEventListener("click", (event) => {
    const open = event.target.closest("[data-refund]");
    const process = event.target.closest("[data-process-refund]");
    const cancel = event.target.closest("[data-cancel]");
    if (process && !process.disabled) {
      processRefund(Number(process.dataset.processRefund));
    } else if (open && !open.disabled) {
      openFor = Number(open.dataset.refund);
      formError = null;
      render();
    } else if (cancel) {
      openFor = null;
      formError = null;
      render();
    }
  });

  root.addEventListener("submit", (event) => {
    event.preventDefault();
    if (event.target.dataset && event.target.dataset.refundFor) issueRefund(event.target);
  });

  load();
})();
