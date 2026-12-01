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

  function renderEstimate() {
    totalEl.textContent = rupees(getEstimatedTotal());
    totalNote.textContent = "Estimate. The server confirms the final amount when you place the order.";
    summaryEl.innerHTML = cart.length
      ? cart.map((item) => `<div class="checkout-summary-row"><span>${item.qty} × ${escapeHtml(item.name)}</span><span class="checkout-summary-actions"><strong>${rupees(item.price * item.qty)}</strong><button type="button" class="checkout-remove-item" data-remove-id="${Number(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">Remove</button></span></div>`).join("")
      : `<p style="color:var(--muted)">Your cart is empty</p>`;
    renderFoodImages();
  }

  // Once the server has created the order, show its lines and total: this is what gets charged.
  function renderServerOrder(order) {
    totalEl.textContent = rupees(order.total_paise / 100);
    totalNote.textContent = "Confirmed by the server. This is the amount you will be charged.";
    summaryEl.innerHTML = (order.items || []).map((line) => {
      const itemId = line.menu_item_id ?? cart.find((c) => c.name === line.item_name)?.id;
      const removeBtn = itemId != null
        ? `<button type="button" class="checkout-remove-item" data-remove-id="${Number(itemId)}" aria-label="Remove ${escapeHtml(line.item_name)}">Remove</button>`
        : "";
      return `<div class="checkout-summary-row"><span>${Number(line.quantity)} × ${escapeHtml(line.item_name)}</span><span class="checkout-summary-actions"><strong>${rupees(line.line_total_paise / 100)}</strong>${removeBtn}</span></div>`;
    }).join("");
  }

  renderEstimate();

  const form = document.getElementById("checkout-form");
  const submitButton = document.getElementById("checkout-submit-btn") || form.querySelector('button[type="submit"]');
  const nameInput = document.getElementById("name");
  const phoneInput = document.getElementById("phone");
  const phoneError = document.getElementById("phone-error");
  const pickupSlotSelect = document.getElementById("pickup-slot");
  const pickupSlotNote = document.getElementById("pickup-slot-note");
  const claimButton = document.getElementById("submit-payment-claim");
  const utrInput = document.getElementById("utr-number");
  const paymentMessage = document.getElementById("upi-payment-message");
  const openUpiLink = document.getElementById("open-upi");
  let phoneValidationRequested = false;

  // The server order for this checkout. Once it exists, retrying payment reuses it instead of
  // creating another order.
  let serverOrder = null;
  // Sent as Idempotency-Key. Kept across retries until the order is created, so a double tap or
  // a dropped response cannot create two orders.
  let idempotencyKey = null;
  let submitting = false;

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
    if (details.pickupSlot) base.push(details.pickupSlot);
    return JSON.stringify(base);
  }

  function buildDefaultPickupSlots() {
    const slots = [];
    for (let h = 8; h < 18; h++) {
      for (let m = 0; m < 60; m += 15) {
        const endM = (m + 15) % 60;
        const endH = m + 15 >= 60 ? h + 1 : h;
        const pad = (n) => String(n).padStart(2, "0");
        const slot = `${pad(h)}:${pad(m)} - ${pad(endH)}:${pad(endM)}`;
        slots.push({ slot, label: slot, capacity: 15, booked: 0, remaining: 15, is_full: false });
      }
    }
    return slots;
  }

  function renderPickupSlots(slots, capacity = 15) {
    if (!pickupSlotSelect) return;
    const current = pickupSlotSelect.value;
    const options = [`<option value="">ASAP (Next available — up to ${Number(capacity) || 15} orders/slot)</option>`];
    (Array.isArray(slots) ? slots : []).forEach((s) => {
      const slotVal = String(s.slot || "");
      if (!slotVal) return;
      const rem = Number.isFinite(Number(s.remaining)) ? Number(s.remaining) : capacity;
      const cap = Number.isFinite(Number(s.capacity)) ? Number(s.capacity) : capacity;
      const full = Boolean(s.is_full) || rem <= 0;
      const label = s.label || slotVal;
      const statusText = full ? "FULL — Capacity reached" : `${rem}/${cap} spots available`;
      options.push(
        `<option value="${escapeHtml(slotVal)}" ${full ? "disabled" : ""} ${current === slotVal && !full ? "selected" : ""}>${escapeHtml(label)} (${escapeHtml(statusText)})</option>`
      );
    });
    pickupSlotSelect.innerHTML = options.join("");
  }

  let slotsFetched = false;
  async function refreshLivePickupSlots() {
    if (slotsFetched || !pickupSlotSelect) return;
    slotsFetched = true;
    try {
      const res = await trayApi.get("/canteen/pickup-slots");
      const data = res?.data || res;
      if (Array.isArray(data?.slots) && data.slots.length) {
        renderPickupSlots(data.slots, data.slot_capacity || 15);
      }
    } catch (_) {
      // Keep default generated slots if offline
    }
  }

  if (pickupSlotSelect) {
    renderPickupSlots(buildDefaultPickupSlots(), 15);
    pickupSlotSelect.addEventListener("focus", refreshLivePickupSlots);
    pickupSlotSelect.addEventListener("pointerdown", refreshLivePickupSlots);
    pickupSlotSelect.addEventListener("change", () => {
      if (pickupSlotNote) {
        pickupSlotNote.textContent = pickupSlotSelect.value
          ? `Scheduled collection window: ${pickupSlotSelect.value}. Present your QR receipt during this slot.`
          : "Choose a 15-minute collection time window to avoid counter crowding.";
      }
    });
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
    return cart.every((item) => {
      const liveItem = menuItems.find((entry) => Number(entry.id) === Number(item.id));
      if (!liveItem || liveItem.is_available === false) return false;
      if (String(liveItem.name || "").trim().toLowerCase() !== String(item.name || "").trim().toLowerCase()) return false;
      return !Number.isFinite(Number(liveItem.price_paise)) ||
        Number(liveItem.price_paise) === Math.round(Number(item.price) * 100);
    });
  }

  function updateSubmitButton() {
    submitButton.disabled = submitting || !cart.length;
    const total = serverOrder ? serverOrder.total_paise / 100 : getEstimatedTotal();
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

  function validatePhone(showError) {
    const valid = trayValidation.phone(phoneInput.value);
    phoneError.hidden = valid || !showError;
    phoneInput.setAttribute("aria-invalid", String(!valid && showError));
    return valid;
  }

  let userEditedName = false;
  let userEditedPhone = false;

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
      if (!userEditedName && student.name) nameInput.value = student.name;
      if (!userEditedPhone && student.mobile_number) phoneInput.value = student.mobile_number;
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
  phoneInput.addEventListener("input", () => {
    userEditedPhone = true;
    if (phoneValidationRequested || !phoneError.hidden) validatePhone(true);
  });
  phoneInput.addEventListener("change", () => {
    userEditedPhone = true;
    if (validatePhone(false)) {
      const current = trayStorage.get("trayup-student-profile", {}) || {};
      trayStorage.set("trayup-student-profile", { ...current, phone: phoneInput.value.trim() });
    }
  });

  function completeOrder(order) {
    trayStorage.remove("trayup-cart");
    window.sessionStorage.removeItem("trayup-checkout-key");
    const params = new URLSearchParams();
    if (order.id != null) params.set("order_id", String(order.id));
    if (order.order_number) params.set("receipt", String(order.order_number));
    const paymentStatus = String(order.payment_status || "").toLowerCase();
    const isPaid = ["paid", "captured", "completed", "success"].includes(paymentStatus);
    if (isPaid) {
      window.location.href = `./order-placed-animation.html?${params.toString()}`;
    } else {
      window.location.href = `./confirmation.html?${params.toString()}`;
    }
  }

  async function startRazorpayCheckout(order) {
    const res = await trayPayment.createRazorpayOrder(order.id);
    const data = res?.data || {};
    if (typeof window.Razorpay === "function" && data.key_id && data.razorpay_order_id) {
      const rzp = new window.Razorpay({
        key: data.key_id,
        amount: data.amount_paise,
        currency: data.currency || "INR",
        name: "TrayUP Canteen",
        description: `Order ${data.order_number || order.order_number}`,
        order_id: data.razorpay_order_id,
        prefill: {
          name: nameInput.value.trim(),
          contact: phoneInput.value.trim()
        },
        handler: async (response) => {
          try {
            const verified = await trayPayment.verifyRazorpay({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            completeOrder({ ...order, ...(verified?.data || {}) });
          } catch (err) {
            handleError(err);
          }
        }
      });
      rzp.open();
      return;
    }
    completeOrder(order);
  }

  function showUpiPayment(data) {
    setCheckoutStep(2);
    const amountPaise = data.amount_paise ?? serverOrder.total_paise;
    const amountText = rupees(amountPaise / 100);
    const amountPill = document.getElementById("upi-amount-pill");
    if (amountPill) amountPill.textContent = amountText;
    document.getElementById("upi-order-summary").textContent =
      `Order ${data.order_number || serverOrder.order_number} · ${amountText}`;
    if (openUpiLink) {
      openUpiLink.href = data.upi_uri || data.phonepe_uri || data.gpay_uri || data.paytm_uri || "#";
    }

    const qr = document.getElementById("upi-qr");
    const qrPath = data.qr_svg_url || `/api/payments/${serverOrder.id}/upi-qr.svg`;
    qr.src = new URL(qrPath, window.location.origin).href;
    qr.hidden = false;
    paymentMessage.textContent = "After paying, enter your 12-digit UTR number and tap “I Have Paid”.";
    paymentPanel.hidden = false;
    submitButton.hidden = true;
    nameInput.disabled = true;
    phoneInput.disabled = true;
    if (pickupSlotSelect) pickupSlotSelect.disabled = true;
    document.getElementById("instructions").disabled = true;

    // On mobile phones, automatically trigger the native OS UPI app chooser
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && data.upi_uri) {
      try {
        window.location.href = data.upi_uri;
      } catch (_) {}
    }

    startPaymentStatusPolling();
  }

  let statusPollTimer = null;
  let statusCheckInFlight = false;
  let visibilityHandler = null;

  function stopPaymentStatusPolling() {
    if (statusPollTimer !== null) {
      clearInterval(statusPollTimer);
      statusPollTimer = null;
    }
    if (visibilityHandler) {
      document.removeEventListener("visibilitychange", visibilityHandler);
      visibilityHandler = null;
    }
  }

  async function pollPaymentStatusOnce() {
    if (!serverOrder || statusCheckInFlight || paymentPanel.hidden) return;
    statusCheckInFlight = true;
    try {
      const response = await trayPayment.checkStatus(serverOrder.id);
      const statusData = response?.data;
      if (statusData && String(statusData.payment_status || "").toUpperCase() === "PAID") {
        stopPaymentStatusPolling();
        completeOrder({ ...serverOrder, ...statusData }, {
          ...orderDetails,
          paymentMethod: "upi",
          paymentProvider: "PhonePe / UPI"
        });
      }
    } catch (_) {
      // Silently ignore transient polling errors; UTR fallback remains available.
    } finally {
      statusCheckInFlight = false;
    }
  }

  function startPaymentStatusPolling() {
    stopPaymentStatusPolling();
    const startedAt = Date.now();
    const MAX_POLL_MS = 5 * 60 * 1000;
    statusPollTimer = setInterval(() => {
      if (Date.now() - startedAt > MAX_POLL_MS || paymentPanel.hidden) {
        stopPaymentStatusPolling();
        return;
      }
      pollPaymentStatusOnce();
    }, 3000);

    visibilityHandler = () => {
      if (document.visibilityState === "visible") {
        pollPaymentStatusOnce();
      }
    };
    document.addEventListener("visibilitychange", visibilityHandler);
  }

  function handleError(error) {
    if (error.status === 401) {
      window.location.href = loginUrl;
      return;
    } else if (error.code === "ORDER_EXPIRED" || error.code === "ORDER_NOT_PAYABLE_REFUND_REQUIRED") {
      serverOrder = null;
      renderEstimate();
      trayNotify(error.message);
      window.sessionStorage.removeItem("trayup-checkout-key");
    } else {
      if (error.code === "ORDER_CANCELLED") window.sessionStorage.removeItem("trayup-checkout-key");
      trayNotify(error.message || "The order could not be placed");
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
    const pickupSlot = pickupSlotSelect ? pickupSlotSelect.value.trim() : "";
    const details = {
      name,
      phone,
      instructions,
      pickupSlot,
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

    setBusy(true, "Opening payment…");
    try {
      if (!serverOrder) {
        if (!await cartMatchesLiveMenu()) {
          trayNotify("One or more items are not on the live menu. Refresh your cart.");
          setBusy(false);
          return;
        }
        const fingerprint = checkoutFingerprint(details);
        idempotencyKey = idempotencyKeyFor(fingerprint);
        const orderPayload = {
          items: cart.map((item) => ({ menu_item_id: item.id, quantity: item.qty })),
          customer_name: details.name,
          customer_phone: details.phone,
          instructions: details.instructions,
          payment_method: details.paymentMethod,
          initiate_upi: true
        };
        if (details.pickupSlot) {
          orderPayload.pickup_slot = details.pickupSlot;
        }
        const response = await trayApi.post("/orders", orderPayload, { headers: { "Idempotency-Key": idempotencyKey } });
        serverOrder = response.data;
        renderServerOrder(serverOrder);
      }
      if (["paid", "captured", "completed", "success"].includes(String(serverOrder.payment_status || "").toLowerCase())) {
        completeOrder(serverOrder);
        return;
      }
      setCheckoutStep(2);

      const configuredProvider = String(serverOrder.upi_payment?.payment_provider || "").toLowerCase();
      if (configuredProvider === "razorpay") {
        await startRazorpayCheckout(serverOrder);
      } else if (serverOrder.upi_payment) {
        showUpiPayment(serverOrder.upi_payment);
      } else {
        const response = await trayPayment.initiateUpi(serverOrder.id);
        if (String(response?.data?.payment_provider || "").toLowerCase() === "razorpay") {
          await startRazorpayCheckout(serverOrder);
        } else {
          showUpiPayment(response.data);
        }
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
      serverOrder = null;
      idempotencyKey = null;
      paymentPanel.hidden = true;
      submitButton.hidden = false;
      submitButton.disabled = false;
      nameInput.disabled = false;
      phoneInput.disabled = false;
      if (pickupSlotSelect) pickupSlotSelect.disabled = false;
      document.getElementById("instructions").disabled = false;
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
