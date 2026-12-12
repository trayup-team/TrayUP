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
  const SESSION_LOC_GRANTED_KEY = "trayup.loc.granted";
  const POST_LOGIN_PERMS_KEY = "trayup-post-login-perms";
  const PASS_TTL_MS = 10 * 60 * 1000; // Matches 10-minute signed backend token TTL
  const GATE_ID = "trayup-geofence-gate";
  const STYLE_ID = "trayup-geofence-style";
  const LEAVE_URL = "https://www.google.com";
  let kickTimer = null;
  let notifPromptOpen = false;

  function getCatAssetUrl() {
    try {
      const script = Array.from(document.scripts || []).find((s) =>
        (s.getAttribute("src") || "").includes("shared/geofence.js")
      );
      if (script && script.getAttribute("src")) {
        return new URL("../assets/cat-point-yes.jpg", new URL(script.getAttribute("src"), document.baseURI)).href;
      }
    } catch (_) {}
    return "/assets/cat-point-yes.jpg";
  }

  function needsPostLoginPermissions() {
    try {
      return window.sessionStorage.getItem(POST_LOGIN_PERMS_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function clearPostLoginPermissionsFlag() {
    try {
      window.sessionStorage.removeItem(POST_LOGIN_PERMS_KEY);
    } catch (_) {}
  }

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
      window.sessionStorage.removeItem(SESSION_LOC_GRANTED_KEY);
    } catch (_) {
      // ignore
    }
  }

  function hasSessionLocationGrant() {
    try {
      return window.sessionStorage.getItem(SESSION_LOC_GRANTED_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function markSessionLocationGranted() {
    try {
      window.sessionStorage.setItem(SESSION_LOC_GRANTED_KEY, "1");
    } catch (_) {}
  }

  function requestNotificationPermissionSoft() {
    try {
      if (window.trayNotify && typeof window.trayNotify.requestPermission === "function") {
        window.trayNotify.requestPermission();
        return;
      }
      if (typeof window !== "undefined" && "Notification" in window && window.Notification.permission === "default") {
        const res = window.Notification.requestPermission();
        if (res && typeof res.catch === "function") res.catch(() => {});
      }
    } catch (_) {}
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `#${GATE_ID}{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(10,14,22,0.96);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;}`,
      `#${GATE_ID} *{box-sizing:border-box;}`,
      `#${GATE_ID} .tgf-card{width:100%;max-width:440px;background:#111827;border:1px solid rgba(255,255,255,0.12);border-radius:18px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,0.55);text-align:center;}`,
      `#${GATE_ID} .tgf-media{width:100%;aspect-ratio:3/2;background:#000;border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,0.16);margin:0 auto 14px;}`,
      `#${GATE_ID} .tgf-media img{width:100%;height:100%;object-fit:cover;object-position:center bottom;display:block;}`,
      `@media (max-width:559px){#${GATE_ID} .tgf-media{aspect-ratio:4/5;max-width:260px;}}`,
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
      `#${GATE_ID} .tgf-btn-ghost{background:rgba(255,255,255,0.08);color:#e2e8f0;border:1px solid rgba(255,255,255,0.14);}`,
      `#${GATE_ID} .tgf-cat-wrap{width:184px;height:184px;margin:0 auto 14px;border-radius:18px;overflow:hidden;border:2px solid rgba(255,255,255,0.16);background:#1f2937;transition:transform 0.25s cubic-bezier(0.34,1.56,0.64,1);}`,
      `#${GATE_ID} .tgf-cat-img{width:100%;height:100%;object-fit:cover;display:block;}`,
      `#${GATE_ID} .tgf-notif-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:12px;margin-top:6px;}`,
      `#${GATE_ID} .tgf-yes-btn{border:none;border-radius:14px;background:linear-gradient(135deg,#166534,#14532d);color:#ffffff;font-weight:800;font-size:17px;padding:13px 32px;cursor:pointer;box-shadow:0 10px 24px rgba(20,83,45,0.38);transition:transform 0.25s ease,font-size 0.25s ease,padding 0.25s ease,width 0.32s ease,height 0.32s ease,border-radius 0.32s ease;line-height:1.1;display:inline-flex;align-items:center;justify-content:center;}`,
      `#${GATE_ID} .tgf-yes-btn.is-fullscreen{position:fixed;inset:0;width:100vw!important;height:100vh!important;border-radius:0!important;font-size:clamp(54px,14vw,128px)!important;padding:0!important;z-index:2147483647;box-shadow:none;}`,
      `#${GATE_ID} .tgf-no-btn{border:1px solid rgba(248,113,113,0.45);border-radius:14px;background:rgba(220,38,38,0.16);color:#fecaca;font-weight:700;font-size:16px;padding:12px 24px;cursor:pointer;transition:transform 0.24s ease,opacity 0.24s ease;}`,
      `#${GATE_ID} .tgf-no-btn.is-gone{opacity:0;transform:scale(0);pointer-events:none;width:0;padding:0;margin:0;border-width:0;overflow:hidden;}`,
      `#${GATE_ID} .tgf-good-word{margin:8px 0 6px;font-size:48px;font-weight:900;color:#86efac;letter-spacing:-0.02em;}`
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
    if (kickTimer) {
      clearTimeout(kickTimer);
      kickTimer = null;
    }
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

    if (opts.imageHoriz) {
      const media = document.createElement("div");
      media.className = "tgf-media";
      const pic = document.createElement("picture");
      if (opts.imageVert) {
        const src = document.createElement("source");
        src.media = "(max-width: 559px)";
        src.srcset = opts.imageVert;
        pic.appendChild(src);
      }
      const img = document.createElement("img");
      img.src = opts.imageHoriz;
      img.alt = opts.title || "TrayUP notice";
      pic.appendChild(img);
      media.appendChild(pic);
      card.appendChild(media);
    } else {
      const icon = document.createElement("div");
      icon.className = opts.tone === "warn"
        ? "tgf-icon tgf-warn"
        : (opts.denied ? "tgf-icon tgf-denied" : "tgf-icon");
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = opts.icon || "LOC";
      card.appendChild(icon);
    }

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

  function showNotificationCatPrompt() {
    if (notifPromptOpen) return;
    const notifSupported = typeof window !== "undefined" && "Notification" in window;
    if (!notifSupported || window.Notification.permission === "granted") {
      clearPostLoginPermissionsFlag();
      unmountGate();
      return;
    }
    notifPromptOpen = true;
    const MAX_NO = 7;
    const HINTS = [
      "Allow TrayUP notifications for live order and pickup updates.",
      "Are you sure?",
      "Come on, think again...",
      "Really? Look at the Yes button.",
      "No is getting pretty small...",
      "Almost no room left for No!",
      "Last chance before Yes takes over!",
      "Only one choice left!"
    ];
    let noClicks = 0;

    mountGate();
    gateEl.textContent = "";

    const card = document.createElement("div");
    card.className = "tgf-card";

    const catWrap = document.createElement("div");
    catWrap.className = "tgf-cat-wrap";
    const catImg = document.createElement("img");
    catImg.className = "tgf-cat-img";
    catImg.src = getCatAssetUrl();
    catImg.alt = "Black cat pointing at the Yes button";
    catWrap.appendChild(catImg);
    card.appendChild(catWrap);

    const title = document.createElement("h2");
    title.className = "tgf-title";
    title.textContent = "Enable notifications?";
    card.appendChild(title);

    const desc = document.createElement("p");
    desc.className = "tgf-desc";
    desc.textContent = HINTS[0];
    card.appendChild(desc);

    const actions = document.createElement("div");
    actions.className = "tgf-notif-actions";

    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "tgf-yes-btn";
    yesBtn.textContent = "Yes";

    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "tgf-no-btn";
    noBtn.textContent = "No";

    actions.appendChild(yesBtn);
    actions.appendChild(noBtn);
    card.appendChild(actions);
    gateEl.appendChild(card);

    function syncSizes() {
      const c = Math.min(noClicks, MAX_NO);
      desc.textContent = HINTS[c] || HINTS[HINTS.length - 1];
      catWrap.style.transform = c > 0
        ? `scale(${(1 + c * 0.025).toFixed(3)}) rotate(${c % 2 === 0 ? 1.5 : -2}deg)`
        : "";
      if (c >= MAX_NO) {
        yesBtn.classList.add("is-fullscreen");
        yesBtn.style.fontSize = "";
        yesBtn.style.padding = "";
        noBtn.classList.add("is-gone");
        return;
      }
      yesBtn.style.fontSize = `${17 + c * 11}px`;
      yesBtn.style.padding = `${13 + c * 10}px ${32 + c * 20}px`;
      const noScale = Math.max(0.32, 1 - c * 0.11);
      const noOpacity = Math.max(0.45, 1 - c * 0.08);
      noBtn.style.transform = `scale(${noScale.toFixed(2)})`;
      noBtn.style.opacity = noOpacity.toFixed(2);
    }

    noBtn.addEventListener("click", () => {
      noClicks += 1;
      syncSizes();
    });

    yesBtn.addEventListener("click", () => {
      yesBtn.classList.remove("is-fullscreen");
      clearPostLoginPermissionsFlag();
      requestNotificationPermissionSoft();
      card.textContent = "";
      const good = document.createElement("div");
      good.className = "tgf-good-word";
      good.textContent = "Good!";
      const sub = document.createElement("p");
      sub.className = "tgf-desc";
      sub.textContent = "Notifications enabled for your TrayUP orders.";
      card.appendChild(good);
      card.appendChild(sub);
      setTimeout(() => {
        notifPromptOpen = false;
        unmountGate();
      }, 1100);
    });
  }

  function finishLocationStep() {
    if (needsPostLoginPermissions()) {
      showNotificationCatPrompt();
      return;
    }
    unmountGate();
  }

  function handleAllowPermissions() {
    requestAndVerifyLocation();
  }

  function showPrompt(customMessage) {
    const geofenceEnforced = Boolean(activeConfig && activeConfig.enabled);
    const placeName = (activeConfig && activeConfig.name) || "CMR University SOET Building";
    const radius = (activeConfig && activeConfig.radius_m) || 60;
    const notifSupported = typeof window !== "undefined" && "Notification" in window;
    const notifLabel = notifSupported && window.Notification.permission === "default"
      ? "Allow Location & Notifications"
      : "Allow Location Access";
    renderCard({
      icon: "LOC",
      title: geofenceEnforced ? "Location & Notification Access" : "Allow Location & Notifications",
      description:
        customMessage ||
        (geofenceEnforced
          ? `TrayUP requires location access inside ${placeName} (all floors) and notifications for live order updates.`
          : "TrayUP requires location access to use this website, plus notifications for live order updates."),
      meta: geofenceEnforced
        ? `Authorized area: ${placeName} (within ${radius} m). Denying location access will remove you from the website.`
        : "Location permission is required. If location access is denied, you will be removed from the website.",
      buttons: [
        {
          label: notifLabel,
          variant: "tgf-btn-primary",
          onClick: handleAllowPermissions
        },
        {
          label: "Deny & Leave Website",
          variant: "tgf-btn-danger",
          onClick: () => kickForDeniedLocation("Location access was denied. Removing you from TrayUP...")
        }
      ]
    });
  }

  function showVerifying(statusText) {
    renderCard({
      icon: "GPS",
      title: "Verifying Your Location...",
      description: statusText || "Obtaining a high-accuracy GPS reading for your access check.",
      buttons: [
        {
          label: "Checking Location...",
          variant: "tgf-btn-primary",
          disabled: true
        }
      ]
    });
  }

  function kickForDeniedLocation(reasonText) {
    clearPass();
    renderCard({
      icon: "X",
      denied: true,
      title: "Location Access Denied",
      description: reasonText || "Location permission is required to use TrayUP. You are being removed from the website.",
      meta: "Redirecting away from TrayUP now...",
      buttons: [
        {
          label: "Leave Website Now",
          variant: "tgf-btn-danger",
          onClick: leaveWebsite
        }
      ]
    });
    if (kickTimer) clearTimeout(kickTimer);
    kickTimer = setTimeout(leaveWebsite, 1200);
  }

  function showPermissionDeniedScreen() {
    kickForDeniedLocation();
  }

  function showPoorAccuracyScreen(message, accuracyM, maxAccM) {
    clearPass();
    const accText =
      typeof accuracyM === "number" && Number.isFinite(accuracyM)
        ? `Reported GPS accuracy: ±${Math.round(accuracyM)} m (required: ≤${maxAccM || 30} m). Move near a window or corridor for a clearer signal.`
        : "Move near a window or enable High Accuracy / Precise Location in device settings and retry.";
    renderCard({
      icon: "SIG",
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
      icon: "X",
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
      icon: "!",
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
        markSessionLocationGranted();
        if (!activeConfig || !activeConfig.enabled) {
          verifiedState = {
            key: "loc-only",
            ts: Date.now(),
            token: null,
            lat: Number(lat),
            lng: Number(lng),
            accuracy_m: Number.isFinite(accuracyM) ? Number(accuracyM) : null,
            reading_ts: Number.isFinite(readingTs) ? Number(readingTs) : Date.now(),
            distance_m: 0
          };
          finishLocationStep();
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
            finishLocationStep();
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
          kickForDeniedLocation("Location permission was denied. Removing you from TrayUP...");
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

  function hasBrowserGeolocation() {
    return Boolean(typeof navigator !== "undefined" && navigator.geolocation && typeof navigator.geolocation.getCurrentPosition === "function");
  }

  function queryGeoPermissionState() {
    if (typeof navigator === "undefined" || !navigator.permissions || typeof navigator.permissions.query !== "function") {
      return Promise.resolve("unknown");
    }
    return navigator.permissions.query({ name: "geolocation" })
      .then((status) => status.state || "unknown")
      .catch(() => "unknown");
  }

  function bindPermissionWatcher() {
    if (permissionWatcherBound || typeof navigator === "undefined" || !navigator.permissions || typeof navigator.permissions.query !== "function") {
      return;
    }
    permissionWatcherBound = true;
    navigator.permissions.query({ name: "geolocation" }).then((status) => {
      status.addEventListener("change", () => {
        if (status.state === "denied") {
          kickForDeniedLocation("Location permission was revoked. Removing you from TrayUP...");
        }
      });
    }).catch(() => {});
  }

  async function checkGamesDisabledGate() {
    if (typeof window === "undefined" || !window.location) return false;
    const p = window.location.pathname || "";
    if (!p.includes("/games/") && !p.endsWith("/games") && !p.endsWith("/games.html")) return false;
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/canteen/status`, {
        credentials: "include",
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });
      if (!res.ok) return false;
      const st = await res.json().catch(() => null);
      if (!st) return false;
      const gamesAllowed = st.effective_games_enabled !== undefined
        ? Boolean(st.effective_games_enabled)
        : (st.is_accepting_orders !== false && st.games_enabled !== false);
      if (!gamesAllowed) {
        const isClosed = st.is_accepting_orders === false;
        const reason = isClosed
          ? (st.message || "We're not taking new orders, payments, or games at the moment. Check back in a bit.")
          : "Games are turned off right now, but you can still order food from the menu.";
        renderCard({
          imageHoriz: isClosed ? "/assets/cat-closed-h.jpg" : "/assets/cat-games-h.jpg",
          imageVert: isClosed ? "/assets/cat-closed-v.jpg" : "/assets/cat-games-v.jpg",
          denied: true,
          title: isClosed ? "Canteen is closed right now" : "Games are on a break",
          description: reason,
          meta: isClosed
            ? "Already paid? Your order is still being made and will be ready for pickup as usual."
            : "",
          buttons: [
            {
              label: isClosed ? "Check My Order" : "Back to Menu",
              variant: "tgf-btn-primary",
              onClick: () => { window.location.href = isClosed ? "/student/tracking.html" : "/index.html"; }
            },
            {
              label: "Reload",
              variant: "tgf-btn-secondary",
              onClick: () => { window.location.reload(); }
            }
          ]
        });
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function init() {
    if (isDemoMode()) return;
    if (await checkGamesDisabledGate()) return;
    const browserHasGeo = hasBrowserGeolocation();
    if (browserHasGeo) {
      bindPermissionWatcher();
      const initialPerm = await queryGeoPermissionState();
      if (initialPerm === "denied") {
        kickForDeniedLocation("Location access is blocked for TrayUP. Removing you from the website...");
        return;
      }
    }
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/canteen/geofence`, {
        credentials: "include",
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });
      if (!res.ok) {
        if (browserHasGeo && !hasSessionLocationGrant()) {
          activeConfig = { enabled: false };
          const permState = await queryGeoPermissionState();
          if (permState === "granted") {
            markSessionLocationGranted();
          } else {
            showPrompt();
          }
        }
        return;
      }
      const cfg = await res.json().catch(() => null);
      if (!cfg || !cfg.enabled) {
        activeConfig = cfg || { enabled: false };
        if (!browserHasGeo) {
          unmountGate();
          return;
        }
        const permState = await queryGeoPermissionState();
        if (permState === "denied") {
          kickForDeniedLocation("Location access is blocked for TrayUP. Removing you from the website...");
          return;
        }
        if (permState === "granted" || hasSessionLocationGrant()) {
          markSessionLocationGranted();
          finishLocationStep();
          return;
        }
        showPrompt();
        return;
      }
      activeConfig = cfg;
      const cached = readPass(cfg);
      if (cached) {
        verifiedState = cached;
        markSessionLocationGranted();
        if (needsPostLoginPermissions()) showNotificationCatPrompt();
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

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("trayup:auth-synced", () => {
      if (isDemoMode() || !hasBrowserGeolocation()) return;
      if (!needsPostLoginPermissions()) return;
      if (hasSessionLocationGrant() || (verifiedState && verifiedState.lat)) {
        showNotificationCatPrompt();
      } else {
        showPrompt();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
