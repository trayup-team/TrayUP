/* Campus Geofence Gate for TrayUP student pages.
 * - Checks GET /api/canteen/geofence on load.
 * - When enabled === false (default), exits immediately with zero UI.
 * - When enabled === true, locks the page behind a full-screen gate until the
 *   student confirms GPS coordinates inside the configured campus perimeter.
 * - Refusing location access or being outside the perimeter keeps the student
 *   blocked and offers a Leave Website exit.
 * - Exposes window.trayGeofence for api.js header attachment & server-driven re-verification.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "trayup_geofence_pass_v1";
  const PASS_TTL_MS = 15 * 60 * 1000; // 15 minutes client cache; server enforces 30 min session TTL
  const GATE_ID = "trayup-geofence-gate";
  const STYLE_ID = "trayup-geofence-style";
  const LEAVE_URL = "https://www.google.com";

  let activeConfig = null;
  let verifiedCoords = null;
  let isLocked = false;
  let gateEl = null;
  let observer = null;
  let prevBodyOverflow = "";
  let hasSavedBodyOverflow = false;

  function getApiBaseUrl() {
    return (window.TRAYUP_CONFIG && window.TRAYUP_CONFIG.apiBaseUrl) || "/api";
  }

  function isDemoMode() {
    return Boolean(window.trayMode && typeof window.trayMode.isDemo === "function" && window.trayMode.isDemo());
  }

  function fingerprint(cfg) {
    return `${Number(cfg.lat).toFixed(6)},${Number(cfg.lng).toFixed(6)},${parseInt(cfg.radius_m, 10)}`;
  }

  function readPass(cfg) {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (parsed.fp !== fingerprint(cfg)) return null;
      if (typeof parsed.ts !== "number" || Date.now() - parsed.ts > PASS_TTL_MS || parsed.ts > Date.now() + 60000) {
        return null;
      }
      if (typeof parsed.lat !== "number" || typeof parsed.lng !== "number") return null;
      if (!Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lng)) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writePass(cfg, lat, lng, distanceM) {
    const entry = {
      fp: fingerprint(cfg),
      ts: Date.now(),
      lat: Number(lat),
      lng: Number(lng),
      distance_m: typeof distanceM === "number" ? distanceM : 0
    };
    verifiedCoords = { lat: entry.lat, lng: entry.lng };
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
    } catch (_) {
      // sessionStorage may be unavailable in strict private modes; keep in memory
    }
  }

  function clearPass() {
    verifiedCoords = null;
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      // ignore
    }
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `#${GATE_ID}{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(10,14,22,0.96);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;}`,
      `#${GATE_ID} *{box-sizing:border-box;}`,
      `#${GATE_ID} .tgf-card{width:100%;max-width:420px;background:#111827;border:1px solid rgba(255,255,255,0.12);border-radius:18px;padding:26px 22px;box-shadow:0 24px 60px rgba(0,0,0,0.55);text-align:center;}`,
      `#${GATE_ID} .tgf-icon{width:56px;height:56px;margin:0 auto 14px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;background:rgba(249,115,22,0.16);color:#fb923c;border:1px solid rgba(249,115,22,0.35);}`,
      `#${GATE_ID} .tgf-icon.tgf-denied{background:rgba(239,68,68,0.16);color:#f87171;border-color:rgba(239,68,68,0.4);}`,
      `#${GATE_ID} .tgf-title{margin:0 0 10px;font-size:20px;font-weight:700;line-height:1.25;color:#ffffff;}`,
      `#${GATE_ID} .tgf-desc{margin:0 0 18px;font-size:14px;line-height:1.55;color:#cbd5e1;}`,
      `#${GATE_ID} .tgf-meta{margin:0 0 18px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.05);font-size:12.5px;line-height:1.45;color:#94a3b8;}`,
      `#${GATE_ID} .tgf-actions{display:flex;flex-direction:column;gap:10px;}`,
      `#${GATE_ID} .tgf-btn{width:100%;padding:13px 16px;border-radius:12px;border:none;font-size:15px;font-weight:600;cursor:pointer;transition:transform 0.12s ease,opacity 0.15s ease;}`,
      `#${GATE_ID} .tgf-btn:active{transform:scale(0.98);}`,
      `#${GATE_ID} .tgf-btn:disabled{opacity:0.6;cursor:wait;}`,
      `#${GATE_ID} .tgf-btn-primary{background:#f97316;color:#ffffff;}`,
      `#${GATE_ID} .tgf-btn-danger{background:#dc2626;color:#ffffff;}`,
      `#${GATE_ID} .tgf-btn-ghost{background:rgba(255,255,255,0.08);color:#e2e8f0;border:1px solid rgba(255,255,255,0.14);}`
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  function startTamperGuard() {
    if (observer || typeof MutationObserver === "undefined") return;
    observer = new MutationObserver(() => {
      if (isLocked && gateEl && !document.documentElement.contains(gateEl)) {
        (document.body || document.documentElement).appendChild(gateEl);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopTamperGuard() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function mountGate() {
    ensureStyles();
    isLocked = true;
    if (!gateEl) {
      gateEl = document.createElement("div");
      gateEl.id = GATE_ID;
      gateEl.setAttribute("role", "dialog");
      gateEl.setAttribute("aria-modal", "true");
      gateEl.setAttribute("aria-label", "Campus location verification");
    }
    const parent = document.body || document.documentElement;
    if (!parent.contains(gateEl)) {
      parent.appendChild(gateEl);
    }
    if (document.body) {
      if (!hasSavedBodyOverflow) {
        prevBodyOverflow = document.body.style.overflow || "";
        hasSavedBodyOverflow = true;
      }
      document.body.style.overflow = "hidden";
    }
    startTamperGuard();
  }

  function unmountGate() {
    isLocked = false;
    stopTamperGuard();
    if (gateEl && gateEl.parentNode) {
      gateEl.parentNode.removeChild(gateEl);
    }
    if (document.body && hasSavedBodyOverflow) {
      document.body.style.overflow = prevBodyOverflow;
      prevBodyOverflow = "";
      hasSavedBodyOverflow = false;
    }
  }

  function leaveWebsite() {
    clearPass();
    try {
      window.location.replace(LEAVE_URL);
    } catch (_) {
      window.location.href = LEAVE_URL;
    }
  }

  function renderCard(opts) {
    mountGate();
    gateEl.textContent = "";

    const card = document.createElement("div");
    card.className = "tgf-card";

    const icon = document.createElement("div");
    icon.className = opts.denied ? "tgf-icon tgf-denied" : "tgf-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = opts.icon || "\uD83D\uDCCD";
    card.appendChild(icon);

    const title = document.createElement("h2");
    title.className = "tgf-title";
    title.textContent = opts.title;
    card.appendChild(title);

    const desc = document.createElement("p");
    desc.className = "tgf-desc";
    desc.textContent = opts.description;
    card.appendChild(desc);

    if (opts.meta) {
      const meta = document.createElement("div");
      meta.className = "tgf-meta";
      meta.textContent = opts.meta;
      card.appendChild(meta);
    }

    const actions = document.createElement("div");
    actions.className = "tgf-actions";
    (opts.buttons || []).forEach((btnDef) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tgf-btn ${btnDef.variant || "tgf-btn-primary"}`;
      btn.textContent = btnDef.label;
      if (btnDef.disabled) btn.disabled = true;
      if (typeof btnDef.onClick === "function") {
        btn.addEventListener("click", btnDef.onClick);
      }
      actions.appendChild(btn);
    });
    card.appendChild(actions);

    gateEl.appendChild(card);
  }

  function showPrompt(customMessage) {
    const placeName = (activeConfig && activeConfig.name) || "CMR University SOET Building";
    const radius = (activeConfig && activeConfig.radius_m) || 200;
    renderCard({
      icon: "\uD83D\uDCCD",
      title: "Confirm Campus Location",
      description:
        customMessage ||
        `TrayUP is only available inside ${placeName}. Confirm your GPS location to access the website and place orders.`,
      meta: `Allowed zone: ${placeName} (within ${radius}m). Refusing location access will block entry to TrayUP.`,
      buttons: [
        {
          label: "Confirm My Location",
          variant: "tgf-btn-primary",
          onClick: requestAndVerifyLocation
        },
        {
          label: "Refuse & Leave Website",
          variant: "tgf-btn-ghost",
          onClick: showRefusedScreen
        }
      ]
    });
  }

  function showVerifying(statusText) {
    renderCard({
      icon: "\uD83D\uDCE1",
      title: "Checking Your Location...",
      description: statusText || "Getting your GPS coordinates and verifying you are inside campus.",
      buttons: [
        {
          label: "Verifying...",
          variant: "tgf-btn-primary",
          disabled: true
        }
      ]
    });
  }

  function showRefusedScreen() {
    clearPass();
    const placeName = (activeConfig && activeConfig.name) || "CMR University SOET Building";
    renderCard({
      icon: "\uD83D\uDEAB",
      denied: true,
      title: "Access Blocked",
      description: `You refused location access. Only students physically inside ${placeName} can use TrayUP.`,
      meta: "If you are inside the building, tap Retry and allow location permission when your browser asks.",
      buttons: [
        {
          label: "Leave Website",
          variant: "tgf-btn-danger",
          onClick: leaveWebsite
        },
        {
          label: "Retry Location Check",
          variant: "tgf-btn-ghost",
          onClick: requestAndVerifyLocation
        }
      ]
    });
  }

  function showOutsideScreen(message, distanceM, radiusM) {
    clearPass();
    const placeName = (activeConfig && activeConfig.name) || "CMR University SOET Building";
    const distText =
      typeof distanceM === "number" && Number.isFinite(distanceM)
        ? `Measured distance: ~${Math.round(distanceM)}m away (allowed radius: ${radiusM || 200}m).`
        : `Allowed zone: ${placeName}.`;
    renderCard({
      icon: "\uD83D\uDEAB",
      denied: true,
      title: "Outside Campus Zone",
      description:
        message ||
        `You are outside ${placeName}. TrayUP can only be accessed and ordered from inside the building.`,
      meta: distText,
      buttons: [
        {
          label: "Leave Website",
          variant: "tgf-btn-danger",
          onClick: leaveWebsite
        },
        {
          label: "Re-check My Location",
          variant: "tgf-btn-ghost",
          onClick: requestAndVerifyLocation
        }
      ]
    });
  }

  function showErrorScreen(title, message) {
    clearPass();
    renderCard({
      icon: "\u26A0\uFE0F",
      denied: true,
      title: title || "Location Check Failed",
      description: message || "Could not verify your GPS location. Please enable Location/GPS on your phone and retry.",
      buttons: [
        {
          label: "Try Again",
          variant: "tgf-btn-primary",
          onClick: requestAndVerifyLocation
        },
        {
          label: "Leave Website",
          variant: "tgf-btn-ghost",
          onClick: leaveWebsite
        }
      ]
    });
  }

  async function fetchCsrfToken() {
    const base = getApiBaseUrl();
    const res = await fetch(`${base}/csrf-token`, {
      credentials: "include",
      headers: { "Accept": "application/json" },
      cache: "no-store"
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.csrf_token) {
      throw new Error("Could not get security token.");
    }
    return data.csrf_token;
  }

  async function postVerify(lat, lng, isRetry) {
    const base = getApiBaseUrl();
    const csrfToken = await fetchCsrfToken();
    const res = await fetch(`${base}/canteen/geofence/verify`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken
      },
      body: JSON.stringify({ lat, lng })
    });
    const data = await res.json().catch(() => null);
    if (res.status === 400 && data && data.error && data.error.code === "CSRF_TOKEN_INVALID" && !isRetry) {
      return postVerify(lat, lng, true);
    }
    return { status: res.status, ok: res.ok, data };
  }

  function requestAndVerifyLocation() {
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== "function") {
      showErrorScreen(
        "Location Unsupported",
        "Your browser does not support GPS location. Open TrayUP on a modern mobile browser with Location enabled."
      );
      return;
    }

    showVerifying("Waiting for your browser to share GPS location...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos && pos.coords ? pos.coords.latitude : NaN;
        const lng = pos && pos.coords ? pos.coords.longitude : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          showErrorScreen("Invalid GPS Reading", "Received an invalid GPS coordinate. Please try again.");
          return;
        }
        showVerifying("Verifying you are inside campus...");
        try {
          const result = await postVerify(lat, lng, false);
          if (result.ok && result.data && result.data.data && result.data.data.allowed) {
            if (result.data.data.enabled === false) {
              clearPass();
              unmountGate();
              return;
            }
            writePass(activeConfig, lat, lng, result.data.data.distance_m);
            unmountGate();
            return;
          }
          if (result.status === 403) {
            const payload = (result.data && result.data.data) || {};
            showOutsideScreen(
              (result.data && result.data.message) || undefined,
              payload.distance_m,
              payload.radius_m || (activeConfig && activeConfig.radius_m)
            );
            return;
          }
          showErrorScreen(
            "Verification Failed",
            (result.data && result.data.message) || "Server could not verify your location. Please try again."
          );
        } catch (_) {
          showErrorScreen(
            "Connection Error",
            "Could not reach the TrayUP server to verify your location. Check your internet and try again."
          );
        }
      },
      (err) => {
        if (err && err.code === 1) {
          showRefusedScreen();
        } else if (err && err.code === 3) {
          showErrorScreen(
            "GPS Timed Out",
            "Your phone took too long to get a GPS lock. Move near a window or turn on High Accuracy Location and retry."
          );
        } else {
          showErrorScreen(
            "Location Unavailable",
            "Could not read your GPS position. Make sure Location / GPS is turned ON in your device settings."
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  }

  async function init() {
    if (isDemoMode()) return;
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/canteen/geofence`, {
        credentials: "include",
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });
      if (!res.ok) return;
      const cfg = await res.json().catch(() => null);
      if (!cfg || !cfg.enabled) {
        activeConfig = cfg || { enabled: false };
        clearPass();
        unmountGate();
        return;
      }
      activeConfig = cfg;
      const cached = readPass(cfg);
      if (cached) {
        verifiedCoords = { lat: cached.lat, lng: cached.lng };
        return;
      }
      showPrompt();
    } catch (_) {
      // Do not falsely lock out students if offline/static preview without backend
    }
  }

  window.trayGeofence = {
    getCoords: () => (verifiedCoords ? { lat: verifiedCoords.lat, lng: verifiedCoords.lng } : null),
    clearPass,
    forceReverify: (message) => {
      clearPass();
      if (activeConfig && activeConfig.enabled) {
        showPrompt(message);
      } else {
        init().then(() => {
          if (activeConfig && activeConfig.enabled) showPrompt(message);
        });
      }
    },
    _initForTest: init
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
