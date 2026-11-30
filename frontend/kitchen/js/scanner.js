(function () {
  const form = document.getElementById("scan-form");
  const tokenInput = document.getElementById("token");
  const result = document.getElementById("scan-result");
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[c]);
  const demoMode = Boolean(window.trayMode?.isDemo?.());
  let stream = null;
  let scanning = false;

  function message(title, detail) {
    result.innerHTML = '<div class="empty-state"><strong>' + escapeHtml(title) +
      "</strong><p>" + escapeHtml(detail) + "</p></div>";
  }

  function stopCamera() {
    scanning = false;
    if (stream) { stream.getTracks().forEach((track) => track.stop()); stream = null; }
    const video = document.getElementById("camera");
    if (video) video.srcObject = null;
  }

  function safeError(error, fallback) {
    if (error && error.code === "DEMO_MODE") return error.message;
    if (error && typeof error.status !== "number") return "Could not reach the server. Nothing was checked.";
    return (error && error.message) || fallback;
  }

  function formatRealDateTime(iso, fallbackNow = false) {
    const raw = iso || (fallbackNow ? new Date().toISOString() : "");
    if (!raw) return "—";
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return String(raw);
    return dt.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function renderOrderReceiptDetails(data, isDelivered = false) {
    const totalPaise = Number(data.total_paise || 0);
    const amountPaid = totalPaise > 0
      ? `₹${(totalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : "Paid";
    const orderedAt = formatRealDateTime(data.created_at);
    const scannedAt = formatRealDateTime(data.verified_at, true);
    const deliveredAt = isDelivered || data.collected_at || data.delivered_at
      ? formatRealDateTime(data.collected_at || data.delivered_at || data.verified_at, true)
      : "Awaiting handover confirmation";
    const pickupSlot = data.pickup_slot || "ASAP (Standard Pickup)";
    const customerName = data.customer_name || "Verified Student";
    const customerPhone = data.customer_phone ? ` · ${escapeHtml(data.customer_phone)}` : "";
    const items = Array.isArray(data.items) ? data.items : [];
    const itemsHtml = items.length
      ? `<ul style="margin:8px 0 0;padding-left:18px">${items.map((item) => {
          const qty = Math.max(1, Number(item.quantity) || 1);
          const name = escapeHtml(item.item_name || item.name || "Food item");
          const linePaise = item.line_total_paise != null ? Number(item.line_total_paise) : (Number(item.unit_price_paise || 0) * qty);
          const priceStr = linePaise > 0 ? ` — ₹${(linePaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
          return `<li><strong>${qty} × ${name}</strong>${escapeHtml(priceStr)}</li>`;
        }).join("")}</ul>`
      : "<p style=\"margin:6px 0 0;color:var(--muted)\">No item breakdown available.</p>";

    return `<div style="margin:12px 0;padding:12px;border-radius:8px;background:rgba(0,0,0,0.03);border:1px solid var(--line);font-size:14px;line-height:1.6">` +
      `<div><strong>Verified Customer:</strong> ${escapeHtml(customerName)}${customerPhone}</div>` +
      `<div><strong>Amount Paid:</strong> ${escapeHtml(amountPaid)} (${escapeHtml(String(data.payment_status || "paid").toUpperCase())})</div>` +
      `<div><strong>Pickup Slot:</strong> ${escapeHtml(pickupSlot)}</div>` +
      `<div><strong>Ordered Date &amp; Time:</strong> ${escapeHtml(orderedAt)}</div>` +
      `<div><strong>Scanned Date &amp; Time:</strong> ${escapeHtml(scannedAt)}</div>` +
      `<div><strong>Delivered Date &amp; Time:</strong> ${escapeHtml(deliveredAt)}</div>` +
      (data.instructions ? `<div><strong>Instructions:</strong> ${escapeHtml(data.instructions)}</div>` : "") +
      `<div style="margin-top:8px"><strong>Ordered Items:</strong>${itemsHtml}</div>` +
      `</div>`;
  }

  async function verify(token) {
    if (!token) return message("Collection not verified", "Enter or scan a collection code.");
    if (demoMode) {
      result.innerHTML = '<div class="card" style="padding:16px"><span class="status">Demo order · not a real order</span>' +
        '<p style="margin:10px 0 14px">This sample collection has not been checked by the server.</p>' +
        '<button class="btn btn-primary" id="confirm-handover" type="button">Confirm handover</button></div>';
      document.getElementById("confirm-handover").addEventListener("click", () => {
        trayNotify("Demo only: nothing was recorded.");
        message("Demo only", "Nothing was recorded or sent to the server.");
      });
      stopCamera();
      return;
    }

    try {
      const response = await trayApi.post("/kitchen/collection/verify", { token });
      const data = response?.data || {};
      if (data.order_status !== "ready") {
        result.innerHTML = '<div class="empty-state"><strong>Collection not ready</strong>' +
          '<p>This order cannot be handed over yet.</p>' +
          renderOrderReceiptDetails(data, false) +
          '</div>';
        return;
      }
      const orderNumber = escapeHtml(data.order_number || "Collection ready");
      result.innerHTML = '<div class="card" style="padding:16px"><span class="status">Valid code · Verified Authentic Receipt</span>' +
        '<p style="margin:10px 0 6px;font-size:18px;font-weight:700">' + orderNumber + '</p>' +
        renderOrderReceiptDetails(data, false) +
        '<button class="btn btn-primary" id="confirm-handover" type="button">Confirm handover</button></div>';
      document.getElementById("confirm-handover").addEventListener("click", () => confirmHandover(token, data));
      stopCamera();
    } catch (error) {
      message("Collection not verified", safeError(error, "Invalid or expired collection code."));
    }
  }

  async function confirmHandover(token, previousData = {}) {
    const button = document.getElementById("confirm-handover");
    if (button) button.disabled = true;
    try {
      const response = await trayApi.post("/kitchen/collection/confirm", { token });
      const confirmedData = { ...previousData, ...(response?.data || {}) };
      trayNotify("Order collected successfully.");
      result.innerHTML = '<div class="card" style="padding:16px"><span class="status">Collection complete</span>' +
        '<p style="margin:10px 0 6px">Handover was confirmed by the server.</p>' +
        renderOrderReceiptDetails(confirmedData, true) +
        '</div>';
    } catch (error) {
      if (button) button.disabled = false;
      const detail = safeError(error, "Unable to confirm collection.");
      trayNotify(error.message || detail);
      message("Handover not confirmed", detail);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    verify(tokenInput.value.trim());
  });

  async function startCamera() {
    if (demoMode || !navigator.mediaDevices?.getUserMedia) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = document.getElementById("camera");
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      document.getElementById("scanner-placeholder").hidden = true;
      if (!("BarcodeDetector" in window)) return;
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      scanning = true;
      const scan = async () => {
        if (!scanning) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length) {
            tokenInput.value = codes[0].rawValue;
            await verify(codes[0].rawValue);
            return;
          }
        } catch (_) {}
        if (scanning) requestAnimationFrame(scan);
      };
      scan();
    } catch (_) {
      document.getElementById("scanner-placeholder").textContent =
        "Camera unavailable — enter the collection token manually.";
      stopCamera();
    }
  }

  window.addEventListener("pagehide", stopCamera);
  startCamera();
})();
