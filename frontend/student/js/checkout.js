(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  let cart = typeof trayStorage.getCart === "function"
    ? trayStorage.getCart()
    : trayStorage.get("trayup-cart", []);
  if (!cart.length) {
    document.getElementById("checkout-empty-state").hidden = false;
    document.getElementById("checkout-layout").hidden = true;
    return;
  }
  const loginUrl = "./login.html?next=checkout.html";
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);
  const rupees = (value) => `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const totalEl = document.getElementById("checkout-total");
  const totalNote = document.getElementById("total-note");
  const summaryEl = document.getElementById("summary");
  const paymentPanel = document.getElementById("upi-payment-panel");
  const checkoutSteps = Array.from(document.querySelectorAll("[data-checkout-step]"));
  const pickupPanel = document.getElementById("pickup-window-panel");
  const tokenPanel = document.getElementById("token-redeem-panel");
  const redeemSlider = document.getElementById("redeem-tokens");
  const tokenWalletAvailable = document.getElementById("token-wallet-available");
  const redeemTokenCount = document.getElementById("redeem-token-count");
  const redeemTokenMax = document.getElementById("redeem-token-max");
  const redeemTokenDiscount = document.getElementById("redeem-token-discount");
  const redeemTokenTotal = document.getElementById("redeem-token-total");
  let tokenWallet = null;
  let redeemTokens = 0;
  // Pre-order windows and places left, from GET /pickup/status. null means unknown. An unknown
  // status never blocks a student by itself, because the server enforces every rule anyway.
  let pickupStatus = null;
  let pickupRefreshTimer = null;
  let paymentPollTimer = null;

  function placesLeftFor(itemId) {
    const row = pickupStatus?.places?.items?.find((entry) => Number(entry.menu_item_id) === Number(itemId));
    return row ? Number(row.remaining) : null;
  }

  function shortItems() {
    return cart.filter((item) => {
      const left = placesLeftFor(item.id);
      return left !== null && Number(item.qty) > left;
    });
  }

  function pickupBlocked() {
    // Temporarily disabled: pre-order window blocking commented out so students can order at any time.
    // return !!pickupStatus && (pickupStatus.preorder_open !== true || shortItems().length > 0);
    return false;
  }

  function pickupBlockedMessage() {
    if (pickupStatus.preorder_open !== true) {
      const next = pickupStatus.next_window;
      return `Pre-orders are closed right now. Next window: ${next.opens_label} to ${next.pickup_label}.`;
    }
    const short = shortItems()[0];
    return `Only ${placesLeftFor(short.id)} of '${short.name}' left for the ${pickupStatus.places.pickup_label} pickup. Reduce the quantity to continue.`;
  }

  // A warning next to a cart line that asks for more places than are left.
  function placesWarning(item) {
    const left = placesLeftFor(item.id);
    if (left === null || Number(item.qty) <= left) return "";
    return `<small class="checkout-stock-warning">Only ${left} left for the ${escapeHtml(pickupStatus.places.pickup_label)} pickup</small>`;
  }

  function renderPickupPanel() {
    // Temporarily disabled: pre-order window banner commented out so students can order at any time.
    pickupPanel.hidden = true;
    pickupPanel.innerHTML = "";
    return;
    /*
    if (!pickupStatus) {
      pickupPanel.hidden = true;
      pickupPanel.innerHTML = "";
      return;
    }
    const { preorder_open: open, current_window: current, next_window: next, places } = pickupStatus;
    const headline = open
      ? `Pre-orders are open now for the ${current.pickup_label} pickup. They close at ${current.pickup_label}.`
      : `Pre-orders are closed right now. Next window: ${next.opens_label} to ${next.pickup_label}.`;
    const counts = cart
      .map((item) => {
        const left = placesLeftFor(item.id);
        return left === null ? null : `${escapeHtml(item.name)}: ${left} left`;
      })
      .filter(Boolean);
    pickupPanel.innerHTML = `<p class="pickup-headline">${escapeHtml(headline)}</p>`
      + (counts.length ? `<p class="pickup-places">Places for the ${escapeHtml(places.pickup_label)} pickup: ${counts.join(" · ")}</p>` : "");
    pickupPanel.hidden = false;
    */
  }

  function setCheckoutStep(currentStep) {
    checkoutSteps.forEach((step) => {
      const stepNumber = Number(step.dataset.checkoutStep);
      step.classList.toggle("is-current", stepNumber === currentStep);
      step.classList.toggle("is-complete", stepNumber < currentStep);
      if (stepNumber === currentStep) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
    });
  }

  const summaryFoodImages = document.getElementById("summary-food-images");
  summaryFoodImages.addEventListener("error", (event) => {
    if (event.target instanceof HTMLImageElement) event.target.style.display = "none";
  }, true);

  function renderFoodImages() {
    summaryFoodImages.innerHTML = cart.map((item) => `
<figure class="checkout-food-image">
 <button type="button" class="checkout-food-remove" data-remove-id="${Number(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
 <img src="${escapeHtml(item.image || "")}" alt="${escapeHtml(item.name)}" loading="eager">
 <figcaption><strong>${escapeHtml(item.name)}</strong><span>Qty ${Number(item.qty) || 1}</span></figcaption>
</figure>`).join("");
  }

  function getEstimatedTotal() {
    return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  }

  function getPreviewTotal() {
    const subtotalPaise = Math.max(0, Math.round(getEstimatedTotal() * 100));
    if (!redeemTokens || redeemTokens < 10) return subtotalPaise / 100;
    const discountPaise = Math.floor((subtotalPaise * redeemTokens + 500) / 1000);
    return Math.max(0, subtotalPaise - discountPaise) / 100;
  }

  function renderTokenPreview() {
    if (!tokenPanel || tokenPanel.hidden) return;
    const maxRedeemable = Math.floor(Number(tokenWallet?.balance || 0) / 10) * 10;
    redeemTokens = Math.min(maxRedeemable, Math.max(0, Number(redeemTokens) || 0));
    const subtotalPaise = Math.max(0, Math.round(getEstimatedTotal() * 100));
    const discountPaise = Math.floor((subtotalPaise * redeemTokens + 500) / 1000);
    const finalPaise = Math.max(0, subtotalPaise - discountPaise);
    redeemTokenCount.textContent = `${redeemTokens} tokens · ${redeemTokens / 10}% off`;
    redeemTokenDiscount.textContent = rupees(discountPaise / 100);
    redeemTokenTotal.textContent = rupees(finalPaise / 100);
  }

  async function loadTokenWallet() {
    if (!tokenPanel || typeof trayApi === "undefined") return;
    try {
      const response = await trayApi.get("/games/wallet");
      tokenWallet = response?.data || null;
      if (!tokenWallet) return;
      const maximum = Math.floor(Number(tokenWallet.balance || 0) / 10) * 10;
      redeemSlider.max = String(maximum);
      redeemSlider.value = "0";
      redeemSlider.disabled = maximum < 10;
      redeemTokens = 0;
      redeemTokenMax.textContent = `${maximum} redeemable`;
      tokenWalletAvailable.textContent = `${tokenWallet.balance} available · ${tokenWallet.discount_percent}% discount value`;
      tokenPanel.hidden = false;
      renderTokenPreview();
    } catch (error) {
      // Guests or students without a wallet simply do not see token redemption.
      tokenPanel.hidden = true;
    }
  }

  if (redeemSlider) {
    redeemSlider.addEventListener("input", () => {
      redeemTokens = Number(redeemSlider.value) || 0;
      renderTokenPreview();
      if (typeof updateSubmitButton === "function") updateSubmitButton();
    });
  }

  function renderEstimate() {
    totalEl.textContent = rupees(getEstimatedTotal());
    const canteenName = cart.find((item) => item.canteenName || item.canteen_name)?.canteenName
      || cart.find((item) => item.canteen_name)?.canteen_name || "";
    totalNote.textContent = canteenName
      ? `${canteenName} · ₹0 extra fee, ₹0 GST added. Final amount is confirmed when you place the order.`
      : "Estimate. ₹0 extra fee. The server confirms the final amount when you place the order.";
    summaryEl.innerHTML = cart.length
      ? cart.map((item) => `<div class="checkout-summary-row"><span>${item.qty} × ${escapeHtml(item.name)}${placesWarning(item)}</span><span class="checkout-summary-actions"><strong>${rupees(item.price * item.qty)}</strong><button type="button" class="checkout-remove-item" data-remove-id="${Number(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">Remove</button></span></div>`).join("")
      : `<p style="color:var(--muted)">Your cart is empty</p>`;
    renderFoodImages();
    renderTokenPreview();
  }

  // Once the server has created the order, show its lines and total: this is what gets charged.
  function renderServerOrder(order) {
    totalEl.textContent = rupees(order.total_paise / 100);
    const vendorLabel = order.canteen_name ? `${order.canteen_name} · ` : "";
    totalNote.textContent = `${vendorLabel}Confirmed by the server. 100% settles directly to the vendor with ₹0 extra charge.`;
    summaryEl.innerHTML = (order.items || []).map((line) => {
      const itemId = line.menu_item_id ?? cart.find((c) => c.name === line.item_name)?.id;
      const removeBtn = itemId != null
        ? `<button type="button" class="checkout-remove-item" data-remove-id="${Number(itemId)}" aria-label="Remove ${escapeHtml(line.item_name)}">Remove</button>`
        : "";
      return `<div class="checkout-summary-row"><span>${Number(line.quantity)} × ${escapeHtml(line.item_name)}</span><span class="checkout-summary-actions"><strong>${rupees(line.line_total_paise / 100)}</strong>${removeBtn}</span></div>`;
    }).join("");
    if (Number(order.tokens_redeemed || 0) > 0) {
      summaryEl.innerHTML += `<div class="checkout-summary-row"><span>TrayUP token discount (${Number(order.tokens_redeemed)} tokens · ${Number(order.tokens_redeemed) / 10}% off)</span><strong>−${rupees(Number(order.token_discount_amount || 0) / 100)}</strong></div>`;
    }
    if (tokenPanel) tokenPanel.hidden = true;
  }

  renderEstimate();
  loadTokenWallet();

  const form = document.getElementById("checkout-form");
  const submitButton = document.getElementById("checkout-submit-btn") || form.querySelector('button[type="submit"]');
  const nameInput = document.getElementById("name");
  const phoneInput = document.getElementById("phone");
  const phoneError = document.getElementById("phone-error");
  const claimButton = document.getElementById("submit-payment-claim");
  const utrInput = document.getElementById("utr-number");
  const paymentMessage = document.getElementById("upi-payment-message");
  const openUpiLink = document.getElementById("open-upi");
  let phoneValidationRequested = false;
  let userEditedName = false;
  let userEditedPhone = false;

  // The server order for this checkout. Once it exists, retrying payment reuses it instead of
  // creating another order.
  let serverOrder = null;
  // Sent as Idempotency-Key. Kept across retries until the order is created, so a double tap or
  // a dropped response cannot create two orders.
  let idempotencyKey = null;
  let submitting = false;

  function stopPaymentPolling() {
    if (paymentPollTimer) {
      clearInterval(paymentPollTimer);
      paymentPollTimer = null;
    }
  }

  async function pollPaymentConfirmation() {
    if (!serverOrder || paymentPanel.hidden || submitting || !window.trayPayment?.getStatus) return;
    try {
      const response = await trayPayment.getStatus(serverOrder.id);
      const status = String(response?.data?.payment_status || "").toLowerCase();
      if (["paid", "captured", "completed", "success"].includes(status)) {
        stopPaymentPolling();
        completeOrder({ ...serverOrder, ...response.data, payment_status: "paid" });
      }
    } catch (_) {
      // Ignore transient status check failures while student is in their UPI app.
    }
  }

  function startPaymentPolling() {
    stopPaymentPolling();
    paymentPollTimer = setInterval(pollPaymentConfirmation, 4000);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && serverOrder && !paymentPanel.hidden) {
      pollPaymentConfirmation();
    }
  });

  function newIdempotencyKey() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function checkoutFingerprint(details) {
    const digits = details.phone.replace(/\D/g, "");
    const phone = digits.length === 10 ? `+91${digits}` : details.phone;
    const base = [cart.map((item) => [Number(item.id), Number(item.qty)]), details.name, phone, details.instructions];
    if (redeemTokens > 0) base.push(redeemTokens);
    return JSON.stringify(base);
  }

  function idempotencyKeyFor(fingerprint) {
    const stored = JSON.parse(window.sessionStorage.getItem("trayup-checkout-key") || "null");
    if (stored?.fingerprint === fingerprint && typeof stored.key === "string" && stored.key) {
      return stored.key;
    }
    const key = newIdempotencyKey();
    window.sessionStorage.setItem("trayup-checkout-key", JSON.stringify({ key, fingerprint }));
    return key;
  }

  async function cartMatchesLiveMenu() {
    const response = await trayApi.get("/menu");
    const menuItems = response?.items || response?.data?.items;
    if (!Array.isArray(menuItems)) throw new Error("Could not verify the live menu. Please try again.");
    const liveCanteens = new Set();
    const matches = cart.every((item) => {
      const liveItem = menuItems.find((entry) => Number(entry.id) === Number(item.id));
      if (!liveItem || liveItem.is_available === false) return false;
      if (String(liveItem.name || "").trim().toLowerCase() !== String(item.name || "").trim().toLowerCase()) return false;
      liveCanteens.add(String(liveItem.canteen_id || "canteen_1"));
      return !Number.isFinite(Number(liveItem.price_paise)) ||
        Number(liveItem.price_paise) === Math.round(Number(item.price) * 100);
    });
    if (!matches) return "mismatch";
    if (liveCanteens.size > 1) return "mixed_canteens";
    return "ok";
  }

  function updateSubmitButton() {
    // Once the server has created the order, payment is no longer subject to the window.
    const blocked = !serverOrder && pickupBlocked();
    submitButton.disabled = submitting || !cart.length || blocked;
    const total = serverOrder ? serverOrder.total_paise / 100 : getPreviewTotal();
    submitButton.textContent = submitting ? "Preparing payment…" : `Pay ${rupees(total)}`;
  }

  function setBusy(busy, busyLabel) {
    submitting = busy;
    submitButton.disabled = busy;
    if (busy) submitButton.textContent = busyLabel;
    else updateSubmitButton();
  }

  updateSubmitButton();
  setCheckoutStep(1);

  async function refreshPickupStatus() {
    if (serverOrder) return;
    try {
      const response = await trayApi.get("/pickup/status");
      pickupStatus = response?.data || null;
    } catch (_) {
      pickupStatus = null;
    }
    renderPickupPanel();
    renderEstimate();
    updateSubmitButton();
  }

  // Temporarily disabled: pre-order status polling commented out so students can order at any time.
  // refreshPickupStatus();
  // A window can open or close while the student is still on this page.
  // pickupRefreshTimer = setInterval(refreshPickupStatus, 30000);
  window.addEventListener("pagehide", () => {
    if (pickupRefreshTimer) clearInterval(pickupRefreshTimer);
    stopPaymentPolling();
  });

  function validatePhone(showError) {
    const valid = trayValidation.phone(phoneInput.value);
    phoneError.hidden = valid || !showError;
    phoneInput.setAttribute("aria-invalid", String(!valid && showError));
    return valid;
  }

  async function prefillStudentDetails() {
    const savedProfile = trayStorage.get("trayup-student-profile", null);
    if (savedProfile && typeof savedProfile === "object") {
      if (!userEditedName && !nameInput.value && savedProfile.name) nameInput.value = savedProfile.name;
      if (!userEditedPhone && !phoneInput.value && savedProfile.phone) {
        phoneInput.value = savedProfile.phone;
        validatePhone(false);
      }
    }
    try {
      const response = await trayAuth.currentUser();
      const student = response?.data;
      if (String(student?.role || "").toUpperCase() !== "STUDENT") return;
      if (!userEditedName && !nameInput.value && student.name) nameInput.value = student.name;
      if (!userEditedPhone && !phoneInput.value && student.mobile_number) phoneInput.value = student.mobile_number;
      trayStorage.set("trayup-student-profile", {
        name: nameInput.value,
        phone: phoneInput.value
      });
      validatePhone(false);
    } catch (error) {
      if (error.status !== 401) {
        trayNotify(error.message || "Could not load your account details.");
      }
    }
  }

  nameInput.addEventListener("input", () => {
    userEditedName = true;
    nameInput.removeAttribute("aria-invalid");
  });
  nameInput.addEventListener("change", () => {
    userEditedName = true;
    const current = trayStorage.get("trayup-student-profile", {}) || {};
    trayStorage.set("trayup-student-profile", { ...current, name: nameInput.value.trim() });
  });
  phoneInput.addEventListener("blur", () => validatePhone(true));
  phoneInput.addEventListener("change", () => {
    userEditedPhone = true;
    if (validatePhone(false)) {
      const current = trayStorage.get("trayup-student-profile", {}) || {};
      trayStorage.set("trayup-student-profile", { ...current, phone: phoneInput.value.trim() });
    }
  });
  phoneInput.addEventListener("input", () => {
    userEditedPhone = true;
    if (phoneValidationRequested || !phoneError.hidden) validatePhone(true);
  });

  function completeOrder(order) {
    stopPaymentPolling();
    trayStorage.remove("trayup-cart");
    window.sessionStorage.removeItem("trayup-checkout-key");
    const params = new URLSearchParams();
    if (order.id != null) params.set("order_id", String(order.id));
    if (order.order_number) params.set("receipt", String(order.order_number));
    const isVerifiedPaid = ["paid", "captured", "completed", "success"].includes(
      String(order.payment_status || "").toLowerCase()
    );
    const destination = isVerifiedPaid ? "./order-placed-animation.html" : "./confirmation.html";
    window.location.href = `${destination}?${params.toString()}`;
  }

  function showUpiPayment(data) {
    setCheckoutStep(2);
    const amountPaise = data.amount_paise ?? serverOrder.total_paise;
    const amountText = rupees(amountPaise / 100);
    const amountPill = document.getElementById("upi-amount-pill");
    if (amountPill) amountPill.textContent = amountText;
    const payeeLabel = data.merchant_display_name ? ` · Direct to ${data.merchant_display_name}` : "";
    document.getElementById("upi-order-summary").textContent =
      `Order ${data.order_number || serverOrder.order_number} · ${amountText} (Fixed)${payeeLabel}`;

    const universalUri = data.upi_uri || data.phonepe_uri || data.gpay_uri || data.paytm_uri || "#";
    if (openUpiLink) {
      openUpiLink.href = universalUri;
    }
    const gpayLink = document.getElementById("open-gpay");
    if (gpayLink) gpayLink.href = data.gpay_uri || universalUri;
    const phonepeLink = document.getElementById("open-phonepe");
    if (phonepeLink) phonepeLink.href = data.phonepe_uri || universalUri;
    const paytmLink = document.getElementById("open-paytm");
    if (paytmLink) paytmLink.href = data.paytm_uri || universalUri;

    const qr = document.getElementById("upi-qr");
    const qrPath = data.qr_svg_url || `/api/payments/${serverOrder.id}/upi-qr.svg`;
    qr.src = data.qr_data_uri || new URL(qrPath, window.location.origin).href;
    qr.hidden = false;

    const qrCaption = document.getElementById("upi-qr-caption");
    if (qrCaption) {
      qrCaption.textContent = `Scan with any UPI app to pay the exact fixed amount (${amountText}). Do not edit the amount.`;
    }
    const payeeVpa = document.getElementById("upi-payee-vpa");
    if (payeeVpa) {
      const vpa = String(data.upi_vpa || "").trim();
      payeeVpa.textContent = vpa ? `UPI ID: ${vpa}` : "";
      payeeVpa.hidden = !vpa;
    }
    paymentMessage.textContent = `Pay the exact amount (${amountText}), then enter your 12-digit UTR number and tap “I Have Paid”.`;
    paymentPanel.hidden = false;
    submitButton.hidden = true;
    nameInput.disabled = true;
    phoneInput.disabled = true;
    document.getElementById("instructions").disabled = true;
    if (redeemSlider) redeemSlider.disabled = true;

    startPaymentPolling();

    // On mobile phones, automatically trigger the native OS UPI app chooser
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && data.upi_uri) {
      try {
        window.location.href = data.upi_uri;
      } catch (_) {}
    }
  }

  function handleError(error) {
    if (error.status === 401) {
      window.location.href = loginUrl;
      return;
    } else if (error.code === "ORDER_EXPIRED" || error.code === "ORDER_NOT_PAYABLE_REFUND_REQUIRED") {
      stopPaymentPolling();
      serverOrder = null;
      renderEstimate();
      trayNotify(error.message);
      window.sessionStorage.removeItem("trayup-checkout-key");
    } else {
      if (error.code === "ORDER_CANCELLED" || error.code === "INSUFFICIENT_TOKENS") {
        window.sessionStorage.removeItem("trayup-checkout-key");
      }
      if (error.code === "INSUFFICIENT_TOKENS") {
        redeemTokens = 0;
        loadTokenWallet();
      }
      trayNotify(error.message || "The order could not be placed");
      if (error.code === "PREORDER_CLOSED" || String(error.code || "").startsWith("PICKUP_")) refreshPickupStatus();
    }

    setBusy(false);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;

    const selectedPaymentMethod = form.querySelector('input[name="payment_method"]:checked');
    if (selectedPaymentMethod && selectedPaymentMethod.value !== "upi") {
      trayNotify("Only UPI payment is supported.");
      return;
    }

    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const instructions = document.getElementById("instructions").value.trim();
    const details = {
      name,
      phone,
      instructions,
      paymentMethod: "upi",
      paymentProvider: "UPI / Soundbox"
    };

    trayStorage.set("trayup-student-profile", { name, phone });

    phoneValidationRequested = true;
    const validPhone = validatePhone(true);
    if (!trayValidation.required(name)) {
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      trayNotify("Please enter your name");
      return;
    }
    if (!validPhone) {
      phoneInput.focus();
      return;
    }
    if (!cart.length) {
      trayNotify("Your cart is empty");
      return;
    }

    // Temporarily disabled: pre-order window check commented out so students can order at any time.
    // if (!serverOrder) {
    //   await refreshPickupStatus();
    //   if (pickupBlocked()) {
    //     trayNotify(pickupBlockedMessage());
    //     return;
    //   }
    // }

    setBusy(true, "Opening payment…");
    try {
      if (!serverOrder) {
        const menuCheck = await cartMatchesLiveMenu();
        if (menuCheck === "mixed_canteens") {
          trayNotify("Items from two different canteens cannot be combined in one payment. Please keep items from one canteen per order.");
          setBusy(false);
          return;
        }
        if (menuCheck !== "ok") {
          trayNotify("One or more items are not on the live menu. Refresh your cart.");
          setBusy(false);
          return;
        }
        const fingerprint = checkoutFingerprint(details);
        idempotencyKey = idempotencyKeyFor(fingerprint);
        const response = await trayApi.post("/orders", {
          items: cart.map((item) => ({ menu_item_id: item.id, quantity: item.qty })),
          customer_name: details.name,
          customer_phone: details.phone,
          instructions: details.instructions,
          payment_method: details.paymentMethod,
          redeem_tokens: redeemTokens,
          initiate_upi: true
        }, { headers: { "Idempotency-Key": idempotencyKey } });
        serverOrder = response.data;
        renderServerOrder(serverOrder);
      }
      if (["paid", "captured", "completed", "success"].includes(String(serverOrder.payment_status || "").toLowerCase())) {
        completeOrder(serverOrder);
        return;
      }
      setCheckoutStep(2);

      if (serverOrder.upi_payment) {
        showUpiPayment(serverOrder.upi_payment);
      } else {
        const response = await trayPayment.initiateUpi(serverOrder.id);
        showUpiPayment(response.data);
      }
      setBusy(false);
    } catch (error) {
      handleError(error);
    }
  });

  claimButton.addEventListener("click", async () => {
    if (!serverOrder || submitting) return;
    const utrNumber = utrInput.value.trim();
    if (!/^\d{12}$/.test(utrNumber)) {
      paymentMessage.textContent = "Enter the 12-digit UTR number from your UPI payment receipt.";
      utrInput.focus();
      return;
    }

    submitting = true;
    claimButton.disabled = true;
    paymentMessage.textContent = "Submitting your payment claim…";
    try {
      const response = await trayPayment.submitUpiClaim(serverOrder.id, utrNumber);
      completeOrder({ ...serverOrder, ...response.data });
    } catch (error) {
      paymentMessage.textContent = error.message || "Could not submit the payment claim.";
      claimButton.disabled = false;
    } finally {
      submitting = false;
    }
  });

  function handleRemoveClick(event) {
    const removeButton = event.target.closest("[data-remove-id]");
    if (!removeButton || submitting) return;
    const removeId = Number(removeButton.dataset.removeId);
    const targetItem = cart.find((item) => Number(item.id) === removeId);
    if (!targetItem) return;

    const currentQty = Number(targetItem.qty) || 1;
    let notice;
    if (currentQty > 1) {
      targetItem.qty = currentQty - 1;
      notice = `Removed 1 × ${targetItem.name}`;
    } else {
      cart = cart.filter((item) => Number(item.id) !== removeId);
      notice = `${targetItem.name} removed from order`;
    }

    if (cart.length) trayStorage.set("trayup-cart", cart);
    else trayStorage.remove("trayup-cart");

    const cartCount = document.getElementById("cart-count");
    if (cartCount) cartCount.textContent = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);

    if (serverOrder) {
      stopPaymentPolling();
      serverOrder = null;
      idempotencyKey = null;
      paymentPanel.hidden = true;
      submitButton.hidden = false;
      submitButton.disabled = false;
      nameInput.disabled = false;
      phoneInput.disabled = false;
      document.getElementById("instructions").disabled = false;
      if (redeemSlider) redeemSlider.disabled = false;
      setCheckoutStep(1);
    }

    if (!cart.length) {
      document.getElementById("checkout-empty-state").hidden = false;
      document.getElementById("checkout-layout").hidden = true;
      trayNotify("Your cart is now empty");
      return;
    }

    renderEstimate();
    updateSubmitButton();
    trayNotify(notice);
  }

  summaryEl.addEventListener("click", handleRemoveClick);
  summaryFoodImages.addEventListener("click", handleRemoveClick);

  prefillStudentDetails();
})();
