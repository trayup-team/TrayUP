/* Client-side script for TrayUP shared (notifications). */
(function () {
  const STYLE_ID = "trayup-notif-style";
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .tray-toast-stack {
        position: fixed;
        top: 18px;
        right: 18px;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: min(390px, calc(100vw - 28px));
        pointer-events: none;
      }
      .tray-toast-card {
        pointer-events: auto;
        display: grid;
        grid-template-columns: 36px 1fr auto;
        align-items: start;
        gap: 12px;
        padding: 14px 16px;
        border-radius: 14px;
        background: #14281d;
        color: #fff;
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 18px 40px rgba(15, 28, 21, 0.28);
        transform: translateY(-10px) scale(0.97);
        opacity: 0;
        transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
        font-family: var(--sans, Inter, system-ui, sans-serif);
      }
      .tray-toast-card.show {
        transform: translateY(0) scale(1);
        opacity: 1;
      }
      .tray-toast-card.is-payment {
        background: linear-gradient(135deg, #2c1e08 0%, #4b320a 100%);
        border-color: rgba(245, 184, 46, 0.55);
      }
      .tray-toast-card.is-order {
        background: linear-gradient(135deg, #103324 0%, #1b523a 100%);
        border-color: rgba(82, 224, 136, 0.48);
      }
      .tray-toast-card.is-success {
        background: linear-gradient(135deg, #0f3626 0%, #1d6346 100%);
        border-color: rgba(114, 232, 160, 0.52);
      }
      .tray-toast-card.is-warning {
        background: linear-gradient(135deg, #3c1610 0%, #642117 100%);
        border-color: rgba(255, 138, 128, 0.5);
      }
      .tray-toast-ico {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        display: grid;
        place-items: center;
        font-size: 18px;
        background: rgba(255, 255, 255, 0.12);
      }
      .tray-toast-title {
        display: block;
        font-size: 14px;
        font-weight: 800;
        letter-spacing: 0.1px;
        margin-bottom: 2px;
      }
      .tray-toast-body {
        font-size: 13px;
        line-height: 1.4;
        color: rgba(255, 255, 255, 0.88);
      }
      .tray-toast-close {
        border: 0;
        background: transparent;
        color: rgba(255, 255, 255, 0.7);
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 4px;
      }
      .tray-toast-close:hover { color: #fff; }
    `;
    document.head.appendChild(style);
  }

  function playChime(kind) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const notes = kind === "payment"
        ? [784, 1046.5]
        : kind === "order"
          ? [523.25, 659.25, 783.99]
          : [587.33, 880];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
        gain.gain.linearRampToValueAtTime(0.09, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.32);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.34);
      });
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 900);
    } catch (_) {}
  }

  function sendBrowserNotification(title, body) {
    try {
      if (typeof window === "undefined" || !("Notification" in window)) return;
      if (window.Notification.permission === "granted") {
        new window.Notification(title || "TrayUP", { body: String(body || "") });
      }
    } catch (_) {}
  }

  function showRichToast(title, message, options) {
    if (typeof document === "undefined" || !document.body) return;
    ensureStyles();
    const opts = options || {};
    const type = opts.type || "info";
    const duration = Number(opts.duration) || (type === "payment" || type === "order" ? 6500 : 3800);
    let stack = document.querySelector(".tray-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "tray-toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    const icons = { payment: "₹", order: "O", success: "OK", warning: "!", info: "i" };
    const card = document.createElement("div");
    card.className = `tray-toast-card is-${type}`;
    card.setAttribute("role", "status");

    const ico = document.createElement("div");
    ico.className = "tray-toast-ico";
    ico.setAttribute("aria-hidden", "true");
    ico.textContent = icons[type] || "i";

    const content = document.createElement("div");
    if (title) {
      const strong = document.createElement("strong");
      strong.className = "tray-toast-title";
      strong.textContent = title;
      content.appendChild(strong);
    }
    const bodyEl = document.createElement("div");
    bodyEl.className = "tray-toast-body";
    bodyEl.textContent = String(message || "");
    content.appendChild(bodyEl);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tray-toast-close";
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.textContent = "×";
    const dismiss = () => {
      card.classList.remove("show");
      setTimeout(() => card.remove(), 220);
    };
    closeBtn.addEventListener("click", dismiss);

    card.appendChild(ico);
    card.appendChild(content);
    card.appendChild(closeBtn);
    stack.prepend(card);
    while (stack.children.length > 4) {
      stack.lastElementChild.remove();
    }
    requestAnimationFrame(() => card.classList.add("show"));
    setTimeout(dismiss, duration);
  }

  function trayNotify(message, options) {
    if (options && typeof options === "object") {
      if (options.sound) playChime(options.type || "success");
      showRichToast(options.title || "", message, options);
      return;
    }
    // Backwards-compatible legacy toast element for existing tests and simple notices
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  trayNotify.chime = playChime;
  trayNotify.push = function (title, body, options) {
    const opts = Object.assign({ type: "success", sound: true, duration: 6000 }, options || {});
    if (opts.sound) playChime(opts.type);
    showRichToast(title, body, opts);
    sendBrowserNotification(title, body);
  };
  trayNotify.getPermission = function () {
    try {
      if (typeof window !== "undefined" && "Notification" in window) {
        return window.Notification.permission || "default";
      }
    } catch (_) {}
    return "unsupported";
  };
  trayNotify.requestPermission = function () {
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        return Promise.resolve("unsupported");
      }
      const current = window.Notification.permission;
      if (current === "granted" || current === "denied") {
        return Promise.resolve(current);
      }
      const result = window.Notification.requestPermission();
      if (result && typeof result.then === "function") {
        return result.catch(() => "denied");
      }
      return Promise.resolve(result || window.Notification.permission || "default");
    } catch (_) {}
    return Promise.resolve("unsupported");
  };

  window.trayNotify = trayNotify;
})();
