// Canteen settings are persisted on the server. The ordering switch controls order acceptance;
// the opening and closing times are reference information and do not automatically close ordering.
(function () {
  "use strict";

  const ui = window.trayUI;
  const root = document.querySelector(".admin-content");

  let settings = null;
  let account = null;
  let formErrors = {};
  let paymentErrors = {};
  let secondCanteenErrors = {};
  let statusErrors = {};
  let accountErrors = {};
  let notice = null;

  function unwrapSettings(response) {
    return response?.settings || response?.data?.settings || response?.data || response;
  }

  function makeField(errorsObj, label, input, key, hint) {
    return ui.el("label", { class: "ui-field" }, [
      label,
      input,
      hint ? ui.el("span", { class: "ui-hint", text: hint }) : null,
      errorsObj[key] ? ui.el("span", { class: "ui-error", text: errorsObj[key] }) : null
    ]);
  }

  function detailsForm() {
    return ui.el("form", { id: "details-form", class: "card", style: "padding:18px;margin-top:18px;max-width:720px" }, [
      ui.el("h2", { style: "font-size:18px;margin:0 0 12px", text: "Name and hours (Canteen 1)" }),
      ui.el("div", { class: "ui-form" }, [
        makeField(formErrors, "Canteen name", ui.el("input", { name: "canteen_name", required: true, maxlength: 120, value: settings.canteen_name || "" }), "canteen_name"),
        makeField(formErrors, "Opens", ui.el("input", { name: "opens_at", type: "time", required: true, value: settings.opens_at || "" }), "opens_at"),
        makeField(formErrors, "Closes", ui.el("input", { name: "closes_at", type: "time", required: true, value: settings.closes_at || "" }), "closes_at", "Closing time must be after opening time.")
      ]),
      formErrors.unknown_fields || formErrors.body ? ui.el("div", { class: "ui-error", style: "margin-top:8px", text: formErrors.unknown_fields || formErrors.body }) : null,
      ui.el("div", { style: "margin-top:14px" }, [ui.el("button", { class: "btn btn-primary", type: "submit", text: "Save name and hours" })])
    ]);
  }

  function paymentForm() {
    const currentProvider = settings.payment_provider || "upi";
    const providerSelect = ui.el("select", { name: "payment_provider" }, [
      ui.el("option", { value: "upi", text: "Direct UPI / Soundbox (Zero fee, 100% direct to vendor)" }),
      ui.el("option", { value: "phonepe", text: "PhonePe Business UPI Webhook (Zero MDR)" }),
      ui.el("option", { value: "sandbox", text: "Test sandbox (Non-production testing only)" })
    ]);
    providerSelect.value = ["upi", "phonepe", "sandbox"].includes(currentProvider) ? currentProvider : "upi";

    return ui.el("form", { id: "payment-form", class: "card", style: "padding:18px;margin-top:18px;max-width:720px" }, [
      ui.el("h2", { style: "font-size:18px;margin:0 0 8px", text: "Primary canteen UPI settlement (Canteen 1)" }),
      ui.el("p", { class: "ui-muted", text: "Payments for Canteen 1 settle 100% directly to this vendor UPI ID with ₹0 deduction and ₹0 GST surcharge." }),
      ui.el("div", { class: "ui-form" }, [
        makeField(paymentErrors, "Settlement mode", providerSelect, "payment_provider"),
        makeField(paymentErrors, "Vendor 1 payee display name", ui.el("input", { name: "merchant_display_name", maxlength: 120, value: settings.merchant_display_name || "", placeholder: "e.g. North Block Canteen" }), "merchant_display_name"),
        makeField(paymentErrors, "Vendor 1 UPI ID (VPA)", ui.el("input", { name: "upi_vpa", maxlength: 120, value: settings.upi_vpa || "", placeholder: "e.g. vendor1@okicici" }), "upi_vpa", "Must be the merchant's direct bank or Soundbox UPI VPA.")
      ]),
      paymentErrors.body ? ui.el("div", { class: "ui-error", style: "margin-top:8px", text: paymentErrors.body }) : null,
      ui.el("div", { style: "margin-top:14px" }, [ui.el("button", { class: "btn btn-primary", type: "submit", text: "Save Canteen 1 payment" })])
    ]);
  }

  function secondCanteenForm() {
    const enabledSelect = ui.el("select", { name: "second_canteen_enabled" }, [
      ui.el("option", { value: "false", text: "Disabled (Single canteen)" }),
      ui.el("option", { value: "true", text: "Enabled (Show Canteen 2 on TrayUP)" })
    ]);
    enabledSelect.value = settings.second_canteen_enabled ? "true" : "false";

    return ui.el("form", { id: "second-canteen-form", class: "card", style: "padding:18px;margin-top:18px;max-width:720px" }, [
      ui.el("h2", { style: "font-size:18px;margin:0 0 8px", text: "Second canteen counter & direct UPI (Canteen 2)" }),
      ui.el("p", { class: "ui-muted", text: "Merge a second campus canteen under TrayUP. Orders for Canteen 2 items route directly to Vendor 2's own UPI ID so funds are never pooled." }),
      ui.el("div", { class: "ui-form" }, [
        makeField(secondCanteenErrors, "Second canteen status", enabledSelect, "second_canteen_enabled"),
        makeField(secondCanteenErrors, "Canteen 2 name", ui.el("input", { name: "second_canteen_name", maxlength: 120, value: settings.second_canteen_name || "", placeholder: "e.g. South Block Cafe" }), "second_canteen_name"),
        makeField(secondCanteenErrors, "Vendor 2 payee display name", ui.el("input", { name: "second_merchant_display_name", maxlength: 120, value: settings.second_merchant_display_name || "", placeholder: "e.g. South Block Food Counter" }), "second_merchant_display_name"),
        makeField(secondCanteenErrors, "Vendor 2 UPI ID (VPA)", ui.el("input", { name: "second_upi_vpa", maxlength: 120, value: settings.second_upi_vpa || "", placeholder: "e.g. vendor2@oksbi" }), "second_upi_vpa", "Every Canteen 2 order settles 100% directly to this VPA.")
      ]),
      secondCanteenErrors.body ? ui.el("div", { class: "ui-error", style: "margin-top:8px", text: secondCanteenErrors.body }) : null,
      ui.el("div", { style: "margin-top:14px" }, [ui.el("button", { class: "btn btn-primary", type: "submit", text: "Save Canteen 2 settings" })])
    ]);
  }

  function statusCard() {
    const open = settings.is_accepting_orders;
    const message = ui.el("input", { name: "closed_message", maxlength: 200, value: settings.closed_message || "", placeholder: "Shown to students when ordering is closed, e.g. Closed for exams" });
    return ui.el("form", { id: "status-form", class: "card", style: "padding:18px;margin-top:18px;max-width:720px" }, [
      ui.el("h2", { style: "font-size:18px;margin:0 0 8px", text: "Ordering" }),
      ui.el("p", { class: "ui-muted", text: open ? "Students can place orders right now." : "Students cannot place orders right now." }),
      ui.el("label", { class: "ui-field" }, ["Message when closed", message, statusErrors.closed_message ? ui.el("span", { class: "ui-error", text: statusErrors.closed_message }) : null]),
      ui.el("div", { class: "ui-row-actions", style: "margin-top:14px" }, [
        ui.el("button", { class: "btn btn-primary", type: "submit", name: "is_accepting_orders", value: open ? "false" : "true", text: open ? "Stop taking orders" : "Start taking orders" })
      ]),
      statusErrors.body ? ui.el("div", { class: "ui-error", style: "margin-top:8px", text: statusErrors.body }) : null
    ]);
  }

  function accountCard() {
    return ui.el("section", { class: "card", style: "padding:18px;margin-top:18px;max-width:720px" }, [
      ui.el("h2", { style: "font-size:18px;margin:0 0 8px", text: "Account security" }),
      ui.el("p", { class: "ui-muted", text: `Signed in as ${account.name} (${account.email})` }),
      ui.el("form", { id: "email-form", class: "ui-form" }, [
        ui.el("label", { class: "ui-field" }, ["New email", ui.el("input", { name: "new_email", type: "email", required: true })]),
        ui.el("label", { class: "ui-field" }, ["Current password", ui.el("input", { name: "current_password", type: "password", required: true, autocomplete: "current-password" })]),
        ui.el("button", { class: "btn btn-secondary", type: "submit", text: "Change email" })
      ]),
      ui.el("form", { id: "password-form", class: "ui-form", style: "margin-top:12px" }, [
        ui.el("label", { class: "ui-field" }, ["Current password", ui.el("input", { name: "current_password", type: "password", required: true, autocomplete: "current-password" })]),
        ui.el("label", { class: "ui-field" }, ["New password", ui.el("input", { name: "new_password", type: "password", required: true, autocomplete: "new-password" })]),
        ui.el("button", { class: "btn btn-secondary", type: "submit", text: "Change password" })
      ]),
      ui.el("div", { class: "ui-row-actions", style: "margin-top:12px" }, [
        ui.el("button", { class: "btn btn-secondary", id: "revoke-sessions", type: "button", text: "Sign out other sessions" })
      ]),
      accountErrors.body ? ui.el("div", { class: "ui-error", style: "margin-top:8px", text: accountErrors.body }) : null
    ]);
  }

  function render() {
    root.replaceChildren(
      ui.header("Canteen settings"),
      ui.el("p", { class: "ui-muted", style: "margin-top:10px", text: "Opening hours are saved as reference information. Use the ordering switch to control whether students can place orders." }),
      notice,
      detailsForm(),
      paymentForm(),
      secondCanteenForm(),
      statusCard(),
      account ? accountCard() : null
    );
  }

  function say(text, tone) {
    notice = ui.notice(text, tone);
    render();
    setTimeout(() => { notice = null; }, 5000);
  }

  async function load() {
    try {
      const response = await trayApi.get("/admin/canteen/settings");
      settings = unwrapSettings(response);
      render();
    } catch (error) {
      root.replaceChildren(ui.header("Canteen settings"), ui.errorNotice(error));
      return;
    }

    try {
      const response = await trayApi.get("/account");
      account = response.data || response;
      render();
    } catch (error) {
      notice = ui.errorNotice(error);
      render();
    }
  }

  async function saveDetails(form) {
    formErrors = {};
    const data = new FormData(form);
    try {
      const response = await trayApi.patch("/admin/canteen/settings", {
        canteen_name: String(data.get("canteen_name") || ""),
        opens_at: String(data.get("opens_at") || ""),
        closes_at: String(data.get("closes_at") || "")
      });
      settings = unwrapSettings(response);
      say("Name and hours saved", "ok");
    } catch (error) {
      formErrors = ui.fieldErrors(error);
      if (!Object.keys(formErrors).length) formErrors = { body: ui.describeError(error).text };
      render();
    }
  }

  async function savePayment(form) {
    paymentErrors = {};
    const data = new FormData(form);
    const displayName = String(data.get("merchant_display_name") || "").trim();
    const vpa = String(data.get("upi_vpa") || "").trim();
    try {
      const response = await trayApi.patch("/admin/canteen/settings", {
        payment_provider: String(data.get("payment_provider") || "upi"),
        merchant_display_name: displayName || null,
        upi_vpa: vpa || null
      });
      settings = unwrapSettings(response);
      say("Primary canteen UPI settings saved", "ok");
    } catch (error) {
      paymentErrors = ui.fieldErrors(error);
      if (!Object.keys(paymentErrors).length) paymentErrors = { body: ui.describeError(error).text };
      render();
    }
  }

  async function saveSecondCanteen(form) {
    secondCanteenErrors = {};
    const data = new FormData(form);
    const enabled = String(data.get("second_canteen_enabled") || "false") === "true";
    const name = String(data.get("second_canteen_name") || "").trim();
    const displayName = String(data.get("second_merchant_display_name") || "").trim();
    const vpa = String(data.get("second_upi_vpa") || "").trim();
    try {
      const response = await trayApi.patch("/admin/canteen/settings", {
        second_canteen_enabled: enabled,
        second_canteen_name: name || null,
        second_merchant_display_name: displayName || null,
        second_upi_vpa: vpa || null
      });
      settings = unwrapSettings(response);
      say("Second canteen settings saved", "ok");
    } catch (error) {
      secondCanteenErrors = ui.fieldErrors(error);
      if (!Object.keys(secondCanteenErrors).length) secondCanteenErrors = { body: ui.describeError(error).text };
      render();
    }
  }

  async function saveStatus(form, submitter) {
    statusErrors = {};
    const wantOpen = submitter.value === "true";
    const body = { is_accepting_orders: wantOpen };
    const message = String(new FormData(form).get("closed_message") || "").trim();
    if (!wantOpen) body.closed_message = message || null;
    try {
      await trayApi.patch("/admin/canteen/status", body);
      // The status endpoint returns only the ordering fields, so reload the full settings.
      settings = unwrapSettings(await trayApi.get("/admin/canteen/settings"));
      say(wantOpen ? "Students can order again." : "Ordering is closed for students.", "ok");
    } catch (error) {
      statusErrors = ui.fieldErrors(error);
      if (!Object.keys(statusErrors).length) statusErrors = { body: ui.describeError(error).text };
      render();
    }
  }

  root.addEventListener("submit", (event) => {
    event.preventDefault();
    if (event.target.id === "details-form") saveDetails(event.target);
    else if (event.target.id === "payment-form") savePayment(event.target);
    else if (event.target.id === "second-canteen-form") saveSecondCanteen(event.target);
    else if (event.target.id === "status-form") saveStatus(event.target, event.submitter || event.target.querySelector("button[type=submit]"));
    else if (event.target.id === "email-form") saveAccountChange(event.target, "/account/email", "Email address changed.");
    else if (event.target.id === "password-form") saveAccountChange(event.target, "/account/password", "Password changed.");
  });

  async function saveAccountChange(form, path, message) {
    accountErrors = {};
    const data = Object.fromEntries(new FormData(form));
    try {
      await trayApi.post(path, data);
      form.reset();
      account = (await trayApi.get("/account")).data;
      say(message, "ok");
    } catch (error) {
      const details = ui.fieldErrors(error);
      accountErrors = { body: Object.values(details)[0] || ui.describeError(error).text };
      render();
    }
  }

  root.addEventListener("click", async (event) => {
    if (event.target.id !== "revoke-sessions") return;
    event.target.disabled = true;
    try {
      const response = await trayApi.post("/account/sessions/revoke-others", {});
      say(`${response.data.revoked} other session(s) signed out.`, "ok");
    } catch (error) {
      statusErrors = { body: ui.describeError(error).text };
      render();
    }
  });

  load();
})();
