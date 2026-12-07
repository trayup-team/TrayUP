(function () {
  const SUPPORT_EMAIL = "mrbenny176@gmail.com";
  const headerEl = document.getElementById("app-header");
  if (headerEl && window.trayComponents?.header) {
    headerEl.innerHTML = trayComponents.header("Support");
  }

  const form = document.getElementById("support-form");
  const nameInput = document.getElementById("support-name");
  const orderInput = document.getElementById("support-order");
  const topicInput = document.getElementById("support-topic");
  const messageInput = document.getElementById("support-message");
  const statusEl = document.getElementById("support-status");
  const copyBtn = document.getElementById("copy-support-email");

  const params = new URLSearchParams(window.location.search);
  const prefillOrder = params.get("order") || params.get("order_number");
  if (prefillOrder && orderInput) {
    orderInput.value = prefillOrder;
  }

  if (typeof trayStorage !== "undefined") {
    const profile = trayStorage.get("trayup-student-profile", null);
    if (profile?.name && nameInput && !nameInput.value) {
      nameInput.value = profile.name;
    }
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(SUPPORT_EMAIL);
        }
        if (window.trayNotify) trayNotify(`Support email copied: ${SUPPORT_EMAIL}`);
        if (statusEl) statusEl.textContent = `Copied ${SUPPORT_EMAIL} to clipboard.`;
      } catch (_) {
        if (statusEl) statusEl.textContent = `Email us at ${SUPPORT_EMAIL}.`;
      }
    });
  }

  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = (nameInput?.value || "").trim();
      const orderNum = (orderInput?.value || "").trim();
      const topic = (topicInput?.value || "Support").trim();
      const message = (messageInput?.value || "").trim();

      if (!name || !message) {
        if (statusEl) statusEl.textContent = "Please enter your name and describe your question or issue.";
        if (window.trayNotify) trayNotify("Please fill in your name and message.");
        return;
      }

      const subject = `[TrayUP ${topic}]${orderNum ? ` Order ${orderNum}` : ""} — ${name}`;
      const bodyLines = [
        `Name: ${name}`,
        orderNum ? `Order Number: ${orderNum}` : null,
        `Topic: ${topic}`,
        "",
        "Details:",
        message
      ].filter((line) => line !== null);

      const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
      if (statusEl) {
        statusEl.textContent = `Opening your email app to send to ${SUPPORT_EMAIL}…`;
      }
      window.location.href = mailtoUrl;
    });
  }
})();
