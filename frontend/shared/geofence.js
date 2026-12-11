/* Building-Level Geofence Gate for TrayUP student pages.
 * - Checks GET /api/canteen/geofence on load (privacy-hardened: no coordinates exposed to JS).
 * - When enabled === false (default or emergency override active), exits cleanly with zero UI.
 * - When enabled === true, requires high-accuracy GPS verification inside the SOET Building perimeter.
 * - Accuracy-aware: poor GPS accuracy (422 POOR_ACCURACY) or stale reading (422 STALE_LOCATION)
 *   prompts a clean retry without granting access.
 * - Stores short-lived signed location_token from backend in memory/sessionStorage (never localStorage)
 *   and re-locks immediately if geolocation permission is revoked.
 */
(function () {
  "use strict";

  const SESSION_CACHE_SLOT = "trayup.geo.session";
  const PASS_TTL_MS = 10 * 60 * 1000; // Matches 10-minute signed backend token TTL
  const GATE_ID = "trayup-geofence-gate";
  const STYLE_ID = "trayup-geofence-style";
  const LEAVE_URL = "https://www.google.com";

  const MSG_OUTSIDE =
    "TrayUP is currently available only within the authorized SOET Building area. " +
    "Please enter the permitted location and try again.";
  const MSG_PERMISSION =
    "Location permission is required to verify your access to TrayUP. " +
    "Please enable location access and try again.";
  const MSG_POOR_ACCURACY =
    "We couldn't accurately verify your location. " +
    "Please move to an area with a clearer location signal and retry.";

  let activeConfig = null;
  let verifiedState = null; // { lat, lng, accuracy_m, timestamp, token, version }
  let isLocked = false;
  let gateEl = null;
  let observer = null;
  let permissionWatcherBound = false;
  let prevBodyOverflow = "";
  let hasSavedBodyOverflow = false;

  function getApiBaseUrl() {
    return (window.TRAYUP_CONFIG && window.TRAYUP_CONFIG.apiBaseUrl) || "/api";
  }

  function isDemoMode() {
    return Boolean(window.trayMode && typeof window.trayMode.isDemo === "function" && window.trayMode.isDemo());
  }

  function configKey(cfg) {
    return `v${parseInt(cfg.version || 1, 10)},r${parseInt(cfg.radius_m || 60, 10)},a${parseInt(cfg.max_accuracy_m || 30, 10)}`;
  }

  function readPass(cfg) {
    try {
      const raw = window.sessionStorage.getItem(SESSION_CACHE_SLOT);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (parsed.key !== configKey(cfg)) return null;
      if (typeof parsed.ts !== "number" || Date.now() - parsed.ts > PASS_TTL_MS || parsed.ts > Date.now() + 60000) {
        return null;
      }
      if (!parsed.token || typeof parsed.token !== "string") return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writePass(cfg, data, lat, lng, accuracyM, readingTs) {
    const entry = {
      key: configKey(cfg),
      ts: Date.now(),
      token: data.location_token || null,
      lat: Number(lat),
      lng: Number(lng),
      accuracy_m: Number.isFinite(accuracyM) ? Number(accuracyM) : null,
      reading_ts: Number.isFinite(readingTs) ? Number(readingTs) : Date.now(),
      distance_m: typeof data.distance_m === "number" ? data.distance_m : 0
    };
    verifiedState = entry;
    try {
      window.sessionStorage.setItem(SESSION_CACHE_SLOT, JSON.stringify(entry));
    } catch (_) {
      // sessionStorage may be unavailable in strict private modes; keep in memory
    }
  }

  function clearPass() {
    verifiedState = null;
    try {
      window.sessionStorage.removeItem(SESSION_CACHE_SLOT);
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
      `#${GATE_ID} .tgf-card{width:100%;max-width:440px;background:#111827;border:1px solid rgba(255,255,255,0.12);border-radius:18px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.55);text-align:center;}`,
      `#${GATE_ID} .tgf-icon{width:56px;height:56px;margin:0 auto 14px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;background:rgba(249,115,22,0.16);color:#fb923c;border:1px solid rgba(249,115,22,0.35);}`,
      `#${GATE_ID} .tgf-icon.tgf-denied{background:rgba(239,68,68,0.16);color:#f87171;border-color:rgba(239,68,68,0.4);}`,
      `#${GATE_ID} .tgf-icon.tgf-warn{background:rgba(245,158,11,0.16);color:#fbbf24;border-color:rgba(245,158,11,0.4);}`,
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
      gateEl.setAttribute("aria-label", "Building location verification");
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
    icon.className = opts.tone === "warn"
      ? "tgf-icon tgf-warn"
      : (opts.denied ? "tgf-icon tgf-denied" : "tgf-icon");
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
    const radius = (activeConfig && activeConfig.radius_m) || 60;
    renderCard({
      icon: "\uD83D\uDCCD",
      title: "Verify Building Location",
      description:
        customMessage ||
        `TrayUP is available inside ${placeName} (all floors). Share your location to browse and place orders.`,
      meta: `Authorized area: ${placeName} (within ${radius} m). Location is used only for access verification.`,
      buttons: [
        {
          label: "Verify My Location",
          variant: "tgf-btn-primary",
          onClick: requestAndVerifyLocation
        },
        {
          label: "Leave Website",
          variant: "tgf-btn-ghost",
          onClick: showPermissionDeniedScreen
        }
      ]
    });
  }

  function showVerifying(statusText) {
    renderCard({
      icon: "\uD83D\uDCE1",
      title: "Verifying Your Location...",
      description: statusText || "Obtaining a high-accuracy GPS reading for the SOET Building area.",
      buttons: [
        {
          label: "Checking Location...",
          variant: "tgf-btn-primary",
          disabled: true
        }
      ]
    });
  }

  function showPermissionDeniedScreen() {
    clearPass();
    renderCard({
      icon: "\uD83D\uDEAB",
      denied: true,
      title: "Location Permission Required",
      description: MSG_PERMISSION,
      meta: "Enable location permission in your browser site settings, then tap Retry Location Check.",
      buttons: [
        {
          label: "Retry Location Check",
          variant: "tgf-btn-primary",
          onClick: requestAndVerifyLocation
        },
        {
          label: "Leave Website",
          variant: "tgf-btn-danger",
          onClick: leaveWebsite
        }
      ]
    });
  }

  function showPoorAccuracyScreen(message, accuracyM, maxAccM) {
    clearPass();
    const accText =
      typeof accuracyM === "number" && Number.isFinite(accuracyM)
        ? `Reported GPS accuracy: ±${Math.round(accuracyM)} m (required: ≤${maxAccM || 30} m). Move near a window or corridor for a clearer signal.`
        : "Move near a window or enable High Accuracy / Precise Location in device settings and retry.";
    renderCard({
      icon: "\uD83D\uDCF6",
      tone: "warn",
      title: "Weak Location Signal",
      description: message || MSG_POOR_ACCURACY,
      meta: accText,
      buttons: [
        {
          label: "Retry Location Check",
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

  function showOutsideScreen(message, distanceM, radiusM) {
    clearPass();
    const distText =
      typeof distanceM === "number" && Number.isFinite(distanceM)
        ? `Measured distance: ~${Math.round(distanceM)} m from the authorized SOET Building zone (limit: ${radiusM || 60} m).`
        : "Authorized area: CMR University SOET Building.";
    renderCard({
      icon: "\uD83D\uDEAB",
      denied: true,
      title: "Outside Authorized Building Area",
      description: message || MSG_OUTSIDE,
      meta: distText,
      buttons: [
        {
          label: "Re-check My Location",
          variant: "tgf-btn-primary",
          onClick: requestAndVerifyLocation
        },
        {
          label: "Leave Website",
          variant: "tgf-btn-danger",
          onClick: leaveWebsite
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
      description: message || MSG_POOR_ACCURACY,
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

  async function postVerify(lat, lng, accuracyM, timestampMs, isRetry) {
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
      body: JSON.stringify({
        lat,
        lng,
        accuracy_m: Number.isFinite(accuracyM) ? accuracyM : null,
        timestamp: Number.isFinite(timestampMs) ? timestampMs : Date.now()
      })
    });
    const data = await res.json().catch(() => null);
    if (res.status === 400 && data && data.error && data.error.code === "CSRF_TOKEN_INVALID" && !isRetry) {
      return postVerify(lat, lng, accuracyM, timestampMs, true);
    }
    return { status: res.status, ok: res.ok, data };
  }

  function requestAndVerifyLocation() {
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== "function") {
      showErrorScreen(
        "Geolocation Not Supported",
        "Your browser does not support GPS location verification. Open TrayUP on a modern browser with Location enabled."
      );
      return;
    }

    showVerifying("Waiting for your browser to share high-accuracy location...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos && pos.coords ? pos.coords.latitude : NaN;
        const lng = pos && pos.coords ? pos.coords.longitude : NaN;
        const accuracyM = pos && pos.coords && typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : NaN;
        const readingTs = pos && typeof pos.timestamp === "number" ? pos.timestamp : Date.now();
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          showErrorScreen("Invalid Location Reading", MSG_POOR_ACCURACY);
          return;
        }
        showVerifying("Confirming your position inside the SOET Building area...");
        try {
          const result = await postVerify(lat, lng, accuracyM, readingTs, false);
          const payload = (result.data && result.data.data) || {};
          if (result.ok && payload.allowed) {
            if (payload.enabled === false || payload.override_active) {
              clearPass();
              unmountGate();
              return;
            }
            writePass(activeConfig, payload, lat, lng, accuracyM, readingTs);
            unmountGate();
            return;
          }
          if (result.status === 422) {
            showPoorAccuracyScreen(
              (result.data && result.data.message) || MSG_POOR_ACCURACY,
              payload.accuracy_m,
              payload.max_accuracy_m || (activeConfig && activeConfig.max_accuracy_m)
            );
            return;
          }
          if (result.status === 403) {
            showOutsideScreen(
              (result.data && result.data.message) || MSG_OUTSIDE,
              payload.distance_m,
              payload.radius_m || (activeConfig && activeConfig.radius_m)
            );
            return;
          }
          showErrorScreen(
            "Verification Failed",
            (result.data && result.data.message) || MSG_POOR_ACCURACY
          );
        } catch (_) {
          showErrorScreen(
            "Connection Error",
            "Could not reach the TrayUP server to verify your location. Check your internet connection and retry."
          );
        }
      },
      (err) => {
        if (err && err.code === 1) {
          showPermissionDeniedScreen();
        } else if (err && err.code === 3) {
          showPoorAccuracyScreen(
            "Location lookup timed out before a reliable GPS reading was received. Please move near a window and retry.",
            NaN,
            activeConfig && activeConfig.max_accuracy_m
          );
        } else {
          showErrorScreen("Location Unavailable", MSG_PERMISSION);
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 15000
      }
    );
  }

  function bindPermissionWatcher() {
    if (permissionWatcherBound || !navigator.permissions || typeof navigator.permissions.query !== "function") {
      return;
    }
    permissionWatcherBound = true;
    navigator.permissions.query({ name: "geolocation" }).then((status) => {
      status.addEventListener("change", () => {
        if (status.state === "denied" && activeConfig && activeConfig.enabled) {
          clearPass();
          showPermissionDeniedScreen();
        }
      });
    }).catch(() => {});
  }

  async function init() {
    if (isDemoMode()) return;
    bindPermissionWatcher();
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
        verifiedState = cached;
        return;
      }
      showPrompt();
    } catch (_) {
      // Do not falsely lock out students if offline/static preview without backend
    }
  }

  window.trayGeofence = {
    getCoords: () => (
      verifiedState && Number.isFinite(verifiedState.lat) && Number.isFinite(verifiedState.lng)
        ? {
            lat: verifiedState.lat,
            lng: verifiedState.lng,
            accuracy_m: verifiedState.accuracy_m,
            timestamp: verifiedState.reading_ts
          }
        : null
    ),
    getToken: () => (verifiedState && verifiedState.token ? verifiedState.token : null),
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
