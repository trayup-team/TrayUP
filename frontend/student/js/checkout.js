/* Client-side script for TrayUP student (checkout). */
(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const pageParams = new URLSearchParams(window.location.search);
  const returnedOrderId = Number(pageParams.get("order_id"));
  const isPaymentReturn = pageParams.get("payment_return") === "1" && Number.isSafeInteger(returnedOrderId) && returnedOrderId > 0;

  let cart = typeof trayStorage.getCart === "function"
    ? trayStorage.getCart()
    : trayStorage.get("trayup-cart", []);
  if (!cart.length && !isPaymentReturn) {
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
  let pickupStatusFetchedAt = 0;
  let pickupRefreshTimer = null;
  let paymentPollTimer = null;
  let latestUpiData = null;
  let selectedUpiApp = "upi";

  const APP_LABELS = {
    gpay: "Google Pay",
    phonepe: "PhonePe",
    paytm: "Paytm",
    bhim: "BHIM UPI",
    upi: "your UPI app"
  };

  function buildPaymentReturnUrl(orderId) {
    try {
      const target = new URL("./checkout.html", window.location.href);
      target.searchParams.set("payment_return", "1");
      if (orderId) target.searchParams.set("order_id", String(orderId));
      return target.href;
    } catch (_) {
      return "";
    }
  }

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
    return pickupStatus?.preorder_open === true && shortItems().length > 0;
  }

  function pickupBlockedMessage() {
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
    if (!pickupStatus || pickupStatus.preorder_open !== true) {
      pickupPanel.hidden = true;
      pickupPanel.innerHTML = "";
      return;
    }
    const { current_window: current, places } = pickupStatus;
    const headline = `Pre-orders are open now for the ${current.pickup_label} pickup. They close at ${current.pickup_label}.`;
    const counts = cart
      .map((item) => {
        const left = placesLeftFor(item.id);
        return left === null ? null : `${escapeHtml(item.name)}: ${left} left`;
      })
      .filter(Boolean);
    pickupPanel.innerHTML = `<p class="pickup-headline">${escapeHtml(headline)}</p>`
      + (counts.length ? `<p class="pickup-places">Places for the ${escapeHtml(places.pickup_label)} pickup: ${counts.join(" · ")}</p>` : "");
    pickupPanel.hidden = false;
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
  if (typeof trayApi !== "undefined" && typeof trayApi.prefetchCsrf === "function") {
    trayApi.prefetchCsrf();
  }

  const form = document.getElementById("checkout-form");
  const submitButton = document.getElementById("checkout-submit-btn") || form.querySelector('button[type="submit"]');
  const nameInput = document.getElementById("name");
  const phoneInput = document.getElementById("phone");
  const phoneError = document.getElementById("phone-error");
  const claimButton = document.getElementById("submit-payment-claim");
  const utrInput = document.getElementById("utr-number");
  const utrDigitStatus = document.getElementById("utr-digit-status");
  const paymentMessage = document.getElementById("upi-payment-message");
  const openUpiLink = document.getElementById("open-upi");
  const openGpayLink = document.getElementById("open-gpay");
  const openPhonepeLink = document.getElementById("open-phonepe");
  const openPaytmLink = document.getElementById("open-paytm");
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

  const statusBadge = document.getElementById("upi-status-badge");
  const retryButton = document.getElementById("upi-retry-btn");
  let paymentPollCount = 0;
  const MAX_PAYMENT_POLLS = 200; // 10 minutes at 3s intervals

  if (retryButton) {
    retryButton.addEventListener("click", () => {
      stopPaymentPolling();
      serverOrder = null;
      latestUpiData = null;
      window.sessionStorage.removeItem("trayup-checkout-key");
      window.sessionStorage.removeItem("trayup-active-payment");
      paymentPanel.hidden = true;
      retryButton.hidden = true;
      submitButton.hidden = false;
      nameInput.disabled = false;
      phoneInput.disabled = false;
      document.getElementById("instructions").disabled = false;
      if (claimButton) claimButton.disabled = false;
      setCheckoutStep(1);
      renderEstimate();
      updateSubmitButton();
    });
  }

  function setPaymentUiState(label, detail, { terminal = false, allowNewOrder = false } = {}) {
    if (statusBadge) {
      statusBadge.textContent = label;
      statusBadge.hidden = !label;
    }
    if (detail) paymentMessage.textContent = detail;
    if (retryButton) retryButton.hidden = !allowNewOrder;
    if (claimButton && terminal) claimButton.disabled = true;
  }

  function stopPaymentPolling() {
    if (paymentPollTimer) {
      clearInterval(paymentPollTimer);
      paymentPollTimer = null;
    }
  }

  async function pollPaymentConfirmation() {
    if (!serverOrder || paymentPanel.hidden || submitting || !window.trayPayment?.getStatus) return;
    paymentPollCount += 1;
    if (paymentPollCount > MAX_PAYMENT_POLLS) {
      stopPaymentPolling();
      setPaymentUiState(
        "Status check timed out",
        "We stopped checking automatically. Refresh this page or check My Orders to see the latest status from the server."
      );
      return;
    }
    try {
      const response = await trayPayment.getStatus(serverOrder.id);
      const data = response?.data || {};
      const status = String(data.payment_status || "").toLowerCase();
      const orderStatus = String(data.order_status || "").toLowerCase();
      if (["paid", "captured", "completed", "success"].includes(status)) {
        stopPaymentPolling();
        setPaymentUiState("Payment verified", "Payment confirmed by the server! Opening your receipt…", { terminal: true });
        completeOrder({ ...serverOrder, ...data, payment_status: "paid" });
      } else if (data.is_expired) {
        stopPaymentPolling();
        window.sessionStorage.removeItem("trayup-checkout-key");
        window.sessionStorage.removeItem("trayup-active-payment");
        setPaymentUiState(
          "Payment expired",
          "This order's payment window has expired without confirmation. Start a new order to try again.",
          { terminal: true, allowNewOrder: true }
        );
      } else if (status === "failed" || orderStatus === "cancelled") {
        stopPaymentPolling();
        window.sessionStorage.removeItem("trayup-checkout-key");
        window.sessionStorage.removeItem("trayup-active-payment");
        setPaymentUiState(
          "Payment failed or cancelled",
          "This order was not confirmed and has been cancelled. You can start a new order below.",
          { terminal: true, allowNewOrder: true }
        );
      } else if (status === "awaiting_confirmation") {
        setPaymentUiState(
          "Awaiting canteen verification",
          "Your payment notification was received. The order will move to the kitchen only after staff or provider verification confirms the exact amount."
        );
      }
    } catch (_) {
      // Ignore transient status check failures while student is in their UPI app.
    }
  }

  function startPaymentPolling() {
    stopPaymentPolling();
    paymentPollCount = 0;
    paymentPollTimer = setInterval(pollPaymentConfirmation, 3000);
  }

  function handleReturnFromPaymentApp() {
    if (!serverOrder || paymentPanel.hidden) return;
    pollPaymentConfirmation();
    try {
      const active = JSON.parse(window.sessionStorage.getItem("trayup-active-payment") || "null");
      if (active && Number(active.order_id) === Number(serverOrder.id)) {
        const appName = APP_LABELS[active.app] || "your UPI app";
        setPaymentUiState(
          "Checking payment status…",
          `Returned from ${appName}. Checking with the server — if you completed payment and automatic confirmation has not appeared, tap “I Have Paid — Notify Canteen for Verification” below.`
        );
      }
    } catch (_) {}
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) handleReturnFromPaymentApp();
  });
  window.addEventListener("focus", handleReturnFromPaymentApp);
  window.addEventListener("pageshow", handleReturnFromPaymentApp);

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
      pickupStatusFetchedAt = Date.now();
    } catch (_) {
      pickupStatus = null;
    }
    renderPickupPanel();
    renderEstimate();
    updateSubmitButton();
  }

  refreshPickupStatus();
  // A window can open or close while the student is still on this page.
  pickupRefreshTimer = setInterval(refreshPickupStatus, 30000);
  window.addEventListener("pagehide", () => {
    clearInterval(pickupRefreshTimer);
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

  if (utrInput) {
    utrInput.addEventListener("input", () => {
      const digits = utrInput.value.replace(/\D/g, "").slice(0, 12);
      if (utrInput.value !== digits) utrInput.value = digits;
      if (utrDigitStatus) {
        utrDigitStatus.textContent = digits.length === 12
          ? "(12/12 Ready)"
          : `(${digits.length}/12 digits)`;
      }
    });
  }

  function completeOrder(order) {
    stopPaymentPolling();
    trayStorage.remove("trayup-cart");
    window.sessionStorage.removeItem("trayup-checkout-key");
    window.sessionStorage.removeItem("trayup-active-payment");
    const params = new URLSearchParams();
    if (order.id != null) params.set("order_id", String(order.id));
    if (order.order_number) params.set("receipt", String(order.order_number));
    // Send directly to the confirmation/receipt page so the student sees their QR receipt
    // (with UTR ID, amount paid, order details, and name) immediately with zero delay.
    window.location.href = `./confirmation.html?${params.toString()}`;
  }

  let appLaunchFallbackTimer = null;

  function clearAppLaunchFallback() {
    if (appLaunchFallbackTimer) {
      clearTimeout(appLaunchFallbackTimer);
      appLaunchFallbackTimer = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearAppLaunchFallback();
  });
  window.addEventListener("pagehide", clearAppLaunchFallback);
  window.addEventListener("blur", clearAppLaunchFallback);

  function isMobileDevice() {
    try {
      if (navigator.userAgentData && navigator.userAgentData.mobile === true) return true;
    } catch (_) {}
    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return true;
    if (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1) return true;
    try {
      if ((navigator.maxTouchPoints || 0) > 0 && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function stripReturnUrlParam(rawUri) {
    if (!rawUri || typeof rawUri !== "string") return "";
    const qIdx = rawUri.indexOf("?");
    if (qIdx === -1) return rawUri;
    const base = rawUri.slice(0, qIdx);
    const hashIdx = rawUri.indexOf("#", qIdx);
    const queryPart = hashIdx === -1 ? rawUri.slice(qIdx + 1) : rawUri.slice(qIdx + 1, hashIdx);
    const hashPart = hashIdx === -1 ? "" : rawUri.slice(hashIdx);
    const kept = queryPart
      .split("&")
      .filter((pair) => pair && !pair.toLowerCase().startsWith("url="));
    return `${base}${kept.length ? "?" + kept.join("&") : ""}${hashPart}`;
  }

  function resolveAppUrl(appKey, data) {
    const ua = navigator.userAgent || "";
    const isAndroid = /Android/i.test(ua);
    const androidIntent = isAndroid ? data?.android_intents?.[appKey] : "";
    const upiFallback = stripReturnUrlParam(data?.upi_uri || "");

    // On Android, prefer validated intent:// URIs with explicit package IDs and browser fallback
    // rather than relying solely on custom URL schemes. Fall back to app URIs on iOS/other browsers.
    if (androidIntent) {
      return androidIntent;
    }
    if (appKey === "upi") {
      return upiFallback || stripReturnUrlParam(data?.gpay_uri || data?.phonepe_uri || data?.paytm_uri || "") || "#";
    }
    if (appKey === "gpay") {
      const primary = isAndroid ? (data?.tez_uri || data?.gpay_uri) : (data?.gpay_uri || data?.tez_uri);
      return stripReturnUrlParam(primary || "") || upiFallback || "#";
    }
    if (appKey === "phonepe") {
      return stripReturnUrlParam(data?.phonepe_uri || "") || upiFallback || "#";
    }
    if (appKey === "paytm") {
      return stripReturnUrlParam(data?.paytm_uri || "") || upiFallback || "#";
    }
    if (appKey === "bhim") {
      return stripReturnUrlParam(data?.bhim_uri || "") || upiFallback || "#";
    }
    return upiFallback || "#";
  }

  function wireUpiAppButton(button, appKey, data) {
    if (!button) return;
    const href = resolveAppUrl(appKey, data);
    const fallbackUpi = stripReturnUrlParam(data?.upi_uri || "");
    button.href = href;
    button.onclick = (event) => {
      selectedUpiApp = appKey;
      const appName = APP_LABELS[appKey] || "your UPI app";
      if (!href || href === "#") {
        event.preventDefault();
        paymentMessage.textContent = "Payment link is not ready yet. Please refresh and try again.";
        return;
      }
      if (serverOrder) {
        try {
          window.sessionStorage.setItem("trayup-active-payment", JSON.stringify({
            order_id: serverOrder.id,
            order_number: serverOrder.order_number,
            app: appKey,
            launched_at: Date.now()
          }));
        } catch (_) {}
      }
      if (!isMobileDevice()) {
        event.preventDefault();
        paymentMessage.textContent = `UPI apps open on mobile phones. Scan the QR code above using ${appName} on your phone, then tap “I Have Paid — Notify Canteen for Verification” below.`;
        const qrEl = document.getElementById("upi-qr");
        if (qrEl && typeof qrEl.scrollIntoView === "function") {
          qrEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }
      paymentMessage.textContent = `Opening ${appName}… Complete the payment in the app, then return here. Payment is only confirmed once verified by the server or canteen staff.`;
      startPaymentPolling();
      clearAppLaunchFallback();
      if (appKey !== "upi" && fallbackUpi && href !== fallbackUpi) {
        appLaunchFallbackTimer = setTimeout(() => {
          appLaunchFallbackTimer = null;
          if (!document.hidden) {
            paymentMessage.textContent = `${appName} didn’t open automatically. Opening your default UPI app chooser…`;
            window.location.href = fallbackUpi;
          }
        }, 1400);
      }
    };
  }

  function showUpiPayment(data) {
    latestUpiData = data;
    setCheckoutStep(2);
    const amountPaise = data.amount_paise ?? serverOrder.total_paise;
    const amountText = rupees(amountPaise / 100);
    const amountPill = document.getElementById("upi-amount-pill");
    if (amountPill) amountPill.textContent = amountText;
    const payeeLabel = data.merchant_display_name ? ` · Direct to ${data.merchant_display_name}` : "";
    document.getElementById("upi-order-summary").textContent =
      `Order ${data.order_number || serverOrder.order_number} · ${amountText}${payeeLabel}`;

    wireUpiAppButton(openGpayLink, "gpay", data);
    wireUpiAppButton(openPhonepeLink, "phonepe", data);
    wireUpiAppButton(openPaytmLink, "paytm", data);
    wireUpiAppButton(openUpiLink, "upi", data);

    const qr = document.getElementById("upi-qr");
    if (qr) {
      const qrPath = data.qr_svg_url || `/api/payments/${serverOrder.id}/upi-qr.svg`;
      const qrUrl = new URL(qrPath, window.location.origin).href;
      let retriedQr = false;
      qr.onerror = () => {
        if (!retriedQr) {
          retriedQr = true;
          setTimeout(() => {
            qr.src = `${qrUrl}${qrUrl.includes("?") ? "&" : "?"}retry=${Date.now()}`;
          }, 1200);
        }
      };
      qr.src = qrUrl;
      qr.hidden = false;
    }
    setPaymentUiState("Payment pending", "Tap Google Pay, PhonePe, Paytm, or scan the QR code to pay the exact server-verified amount.");
    paymentPanel.hidden = false;
    submitButton.hidden = true;
    nameInput.disabled = true;
    phoneInput.disabled = true;
    document.getElementById("instructions").disabled = true;
    if (redeemSlider) redeemSlider.disabled = true;

    startPaymentPolling();
    if (typeof paymentPanel.scrollIntoView === "function") {
      paymentPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function restoreReturnedOrder() {
    if (!isPaymentReturn) return;
    try {
      const response = await trayApi.get(`/orders/${returnedOrderId}`);
      const order = response?.data;
      if (!order) return;
      serverOrder = order;
      renderServerOrder(order);
      const status = String(order.payment_status || "").toLowerCase();
      if (["paid", "captured", "completed", "success", "awaiting_confirmation"].includes(status)) {
        completeOrder(order);
        return;
      }
      const initResp = await trayPayment.initiateUpi(order.id, buildPaymentReturnUrl(order.id));
      showUpiPayment(initResp.data);
      handleReturnFromPaymentApp();
    } catch (error) {
      if (error.status === 401) {
        window.location.href = loginUrl;
      }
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
      trayNotify("Please enter a valid 10-digit mobile number before ordering.");
      return;
    }
    if (!cart.length) {
      trayNotify("Your cart is empty");
      return;
    }

    setBusy(true, "Opening payment…");
    try {
      if (!serverOrder) {
        const pickupFresh = pickupStatusFetchedAt > 0 && (Date.now() - pickupStatusFetchedAt) < 15000;
        const [, menuCheck] = await Promise.all([
          pickupFresh ? Promise.resolve() : refreshPickupStatus(),
          cartMatchesLiveMenu()
        ]);
        if (pickupBlocked()) {
          trayNotify(pickupBlockedMessage());
          setBusy(false);
          return;
        }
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
          initiate_upi: true,
          return_url: buildPaymentReturnUrl()
        }, { headers: { "Idempotency-Key": idempotencyKey } });
        serverOrder = response.data;
        renderServerOrder(serverOrder);
      }

      const currentPayStatus = String(serverOrder.payment_status || "").toLowerCase();
      if (["paid", "captured", "completed", "success", "awaiting_confirmation"].includes(currentPayStatus)) {
        completeOrder(serverOrder);
        return;
      }
      setCheckoutStep(2);

      if (serverOrder.upi_payment) {
        showUpiPayment(serverOrder.upi_payment);
      } else {
        const response = await trayPayment.initiateUpi(serverOrder.id, buildPaymentReturnUrl(serverOrder.id));
        showUpiPayment(response.data);
      }
      setBusy(false);
    } catch (error) {
      handleError(error);
    }
  });

  if (utrInput) {
    utrInput.addEventListener("input", () => {
      const digits = utrInput.value.replace(/\D/g, "").slice(0, 12);
      if (utrInput.value !== digits) utrInput.value = digits;
      if (utrDigitStatus) {
        utrDigitStatus.textContent = digits.length === 12
          ? "12 / 12 digits entered — ready to submit for canteen verification."
          : `${digits.length} / 12 digits entered. Enter the 12-digit UTR / Ref No. from your UPI app.`;
      }
    });
  }

  claimButton.addEventListener("click", async () => {
    if (!serverOrder || submitting) return;
    const utr = String(utrInput?.value || "").replace(/\D/g, "");
    if (utr.length !== 12) {
      const msg = "Please enter the exact 12-digit UPI UTR / Reference Number from your payment app.";
      setPaymentUiState("12-digit UTR required", msg);
      if (utrInput) {
        utrInput.setAttribute("aria-invalid", "true");
        utrInput.focus();
      }
      if (typeof trayNotify === "function") trayNotify(msg);
      return;
    }
    if (utrInput) utrInput.removeAttribute("aria-invalid");
    submitting = true;
    claimButton.disabled = true;
    setPaymentUiState(
      "Submitting verification request…",
      "Sending your 12-digit UTR to canteen staff for verification. Your order stays awaiting verification until confirmed."
    );
    try {
      const response = await trayPayment.submitUpiClaim(serverOrder.id, utr, selectedUpiApp);
      completeOrder({ ...serverOrder, ...response.data });
    } catch (error) {
      paymentMessage.textContent = error.message || "Could not submit the payment notification.";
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

  async function checkCanteenOpenStatus() {
    const banner = document.getElementById("canteen-closed-banner");
    const submitBtn = document.getElementById("checkout-submit-btn");
    if (!banner) return;
    try {
      const status = (typeof trayApi !== "undefined" && trayApi.get)
        ? await trayApi.get("/canteen/status")
        : await fetch("/api/canteen/status", { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null));
      if (!status) return;
      const open = status.is_open !== undefined ? Boolean(status.is_open) : Boolean(status.is_accepting_orders !== false);
      const paymentsOpen = status.effective_payments_enabled !== undefined
        ? Boolean(status.effective_payments_enabled)
        : (open && status.payments_enabled !== false);
      const claimBtn = document.getElementById("submit-payment-claim");
      if (!open || !paymentsOpen) {
        const isClosed = !open;
        const imgH = isClosed ? "/assets/cat-closed-h.jpg" : "/assets/cat-payments-h.jpg";
        const imgV = isClosed ? "/assets/cat-closed-v.jpg" : "/assets/cat-payments-v.jpg";
        const title = isClosed ? "Canteen is closed right now" : "Payments are paused";
        const msg = isClosed
          ? (status.message || status.closed_message || status.closed_reason || "We're not taking new orders, payments, or games at the moment. Check back in a bit.")
          : "UPI payments are turned off for a bit. Try again in a few minutes.";
        const paidNote = isClosed
          ? "Already paid? Your order is still being made and will be ready for pickup as usual."
          : "Already paid earlier? You're all set - your order stays in the kitchen queue.";
        banner.innerHTML = `
          <div class="canteen-status-media">
            <picture>
              <source media="(max-width: 559px)" srcset="${imgV}" />
              <img src="${imgH}" alt="${escapeHtml(title)}" />
            </picture>
          </div>
          <strong class="canteen-status-title">${escapeHtml(title)}</strong>
          <p class="canteen-status-desc">${escapeHtml(msg)}</p>
          <p class="canteen-status-paid">${escapeHtml(paidNote)}</p>
          <div class="canteen-status-actions">
            <a href="/student/tracking.html" class="canteen-status-btn canteen-status-btn-primary">My Orders</a>
            <a href="/index.html" class="canteen-status-btn canteen-status-btn-secondary">Back to Menu</a>
          </div>
        `;
        banner.hidden = false;
        if (submitBtn && !isPaymentReturn) {
          submitBtn.disabled = true;
          submitBtn.textContent = !open ? "Canteen Closed" : "Payments Paused";
        }
        if (claimBtn) {
          claimBtn.disabled = true;
        }
      } else {
        banner.hidden = true;
        banner.innerHTML = "";
      }
    } catch (_) {}
  }

  prefillStudentDetails();
  restoreReturnedOrder();
  checkCanteenOpenStatus();
})();
