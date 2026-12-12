/* Client-side script for TrayUP shared (components). */
(function () {
  const componentScript = Array.from(document.scripts).find((script) =>
    (script.getAttribute("src") || "").includes("shared/components.js")
  );
  const frontendBase = componentScript
    ? new URL("../", new URL(componentScript.getAttribute("src"), document.baseURI))
    : new URL("../", document.baseURI);

  function siteUrl(path) {
    return new URL(path, frontendBase).href;
  }

  function gamesUrl() {
    return frontendBase.pathname === "/" ? new URL("games", frontendBase).href : siteUrl("student/games.html");
  }

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);

  function getAuthenticatedUser() {
    if (typeof trayStorage !== "undefined") {
      const user = trayStorage.get("trayup-user", null);
      if (user && typeof user === "object" && user.name) {
        return user;
      }
    }
    return null;
  }

  function updateNavAuth(user) {
    const existingLink = document.getElementById("nav-auth-link") || document.querySelector(".nav-actions .login-link");
    if (!existingLink) return;

    const loginNext = window.location.pathname.endsWith("/student/checkout.html") ? "?next=checkout.html" : "";
    if (user && user.name) {
      const firstName = user.name.split(" ")[0] || "Profile";
      existingLink.className = "login-link profile-link";
      existingLink.href = siteUrl("student/profile.html");
      existingLink.setAttribute("aria-label", `View your profile (${user.name})`);
      existingLink.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="8" r="3.25"></circle>
          <path d="M5.5 19a6.5 6.5 0 0 1 13 0"></path>
        </svg>
        <span>${escapeHtml(firstName)}</span>
      `;
    } else {
      existingLink.className = "login-link";
      existingLink.href = `${siteUrl("student/login.html")}${loginNext}`;
      existingLink.setAttribute("aria-label", "Log in to your TrayUP account");
      existingLink.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="8" r="3.25"></circle>
          <path d="M5.5 19a6.5 6.5 0 0 1 13 0"></path>
        </svg>
        <span>Log in</span>
      `;
    }
  }

  async function syncAuth() {
    let response;
    try {
      if (typeof trayApi !== "undefined" && trayApi.get) {
        response = await trayApi.get("/auth/me");
      } else if (typeof fetch === "function") {
        const res = await fetch("/api/auth/me", {
          credentials: "include",
          headers: { Accept: "application/json" }
        });
        if (res.status === 401) {
          const err = new Error("Unauthorized");
          err.status = 401;
          throw err;
        }
        if (!res.ok) return;
        response = await res.json();
      } else {
        return;
      }
      const user = response?.data;
      try {
        window.sessionStorage?.setItem("trayup-auth-synced-at", String(Date.now()));
      } catch (_) {}
      if (user && String(user.role || "").toUpperCase() === "STUDENT") {
        if (typeof trayStorage !== "undefined") {
          trayStorage.set("trayup-user", user);
          trayStorage.set("trayup-student-profile", {
            name: user.name,
            email: user.email || "",
            phone: user.mobile_number || ""
          });
        }
        updateNavAuth(user);
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
          try {
            window.dispatchEvent(new CustomEvent("trayup:auth-synced", { detail: { user } }));
          } catch (_) {}
        }
      } else {
        if (typeof trayStorage !== "undefined") trayStorage.remove("trayup-user");
        updateNavAuth(null);
      }
    } catch (error) {
      if (error?.status === 401) {
        if (typeof trayStorage !== "undefined") trayStorage.remove("trayup-user");
        try {
          window.sessionStorage?.removeItem("trayup-auth-synced-at");
        } catch (_) {}
        updateNavAuth(null);
      }
    }
  }

  function consumeGoogleAuthFlag() {
    if (typeof window === "undefined" || !window.location) return false;
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("google_auth") !== "1") return false;
      params.delete("google_auth");
      if (typeof history !== "undefined" && typeof history.replaceState === "function") {
        const cleanQuery = params.toString();
        const nextUrl = window.location.pathname + (cleanQuery ? `?${cleanQuery}` : "") + (window.location.hash || "");
        history.replaceState(null, "", nextUrl);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function autoSyncAuthIfNeeded() {
    const fromGoogleAuth = consumeGoogleAuthFlag();
    if (fromGoogleAuth) {
      try {
        window.sessionStorage?.removeItem("trayup-auth-synced-at");
        window.sessionStorage?.setItem("trayup-post-login-perms", "1");
      } catch (_) {}
      syncAuth();
      return;
    }
    if (!getAuthenticatedUser()) return;
    try {
      const last = Number(window.sessionStorage?.getItem("trayup-auth-synced-at") || 0);
      if (last && Date.now() - last < 60000) return;
    } catch (_) {}
    syncAuth();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        setTimeout(autoSyncAuthIfNeeded, 150);
      });
    } else {
      setTimeout(autoSyncAuthIfNeeded, 150);
    }
  }

  function bindHeaderAutoMinimize() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (window.__trayHeaderScrollBound) return;
    window.__trayHeaderScrollBound = true;
    let ticking = false;
    function syncHeader() {
      ticking = false;
      const host = document.getElementById("app-header");
      if (!host) return;
      const y = window.scrollY || window.pageYOffset || 0;
      const searchFocused = host.contains(document.activeElement) && document.activeElement?.tagName === "INPUT";
      if (y <= 14 || searchFocused) {
        host.classList.remove("header-minimized");
      } else if (y > 64) {
        host.classList.add("header-minimized");
      }
    }
    window.addEventListener("scroll", () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(syncHeader);
      }
    }, { passive: true });
    document.addEventListener("focusin", () => {
      const host = document.getElementById("app-header");
      if (host && host.contains(document.activeElement)) {
        host.classList.remove("header-minimized");
      }
    });
  }
  bindHeaderAutoMinimize();

  window.trayComponents = {
    syncAuth,
    updateNavAuth,
    header(active = "") {
      const wrapSearchField = document.body.classList.contains("student-page") || document.body.classList.contains("home-page");
      const loginNext = window.location.pathname.endsWith("/student/checkout.html") ? "?next=checkout.html" : "";
      const user = getAuthenticatedUser();
      const firstName = user?.name ? user.name.split(" ")[0] : "";
      const authLinkHtml = user
        ? `<a class="login-link profile-link" id="nav-auth-link" href="${siteUrl("student/profile.html")}" aria-label="View your profile (${escapeHtml(user.name)})">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <circle cx="12" cy="8" r="3.25"></circle>
              <path d="M5.5 19a6.5 6.5 0 0 1 13 0"></path>
            </svg>
            <span>${escapeHtml(firstName || "Profile")}</span>
          </a>`
        : `<a class="login-link" id="nav-auth-link" href="${siteUrl("student/login.html")}${loginNext}" aria-label="Log in to your TrayUP account">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <circle cx="12" cy="8" r="3.25"></circle>
              <path d="M5.5 19a6.5 6.5 0 0 1 13 0"></path>
            </svg>
            <span>Log in</span>
          </a>`;
      const cartIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 8.5h15l-1.3 10.2a1.5 1.5 0 0 1-1.5 1.3H7.3a1.5 1.5 0 0 1-1.5-1.3L4.5 8.5z"></path><path d="M8.5 8.5V6.8a3.5 3.5 0 0 1 7 0v1.7"></path></svg>`;
      const searchIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4.5 4.5"></path></svg>`;
      return `
        <header class="top-strip">
          <div class="container nav-main">
            <a class="brand brand-has-logo" href="${siteUrl("index.html")}" aria-label="TrayUP home">
              <img class="brand-logo-navbar" src="${siteUrl("assets/trayup-logo-navbar.png")}" alt="TrayUP" decoding="async">
              <img class="brand-logo-badge" src="${siteUrl("assets/trayup-logo-badge.png")}" alt="" aria-hidden="true" decoding="async">
              <span class="sr-only">TrayUP</span>
            </a>
            <form class="search" role="search">
              ${wrapSearchField ? '<div class="search-field">' : ""}
                <input type="search" placeholder="Search dishes" aria-label="Search menu" autocomplete="off" aria-controls="menu-suggestions">
              ${wrapSearchField ? "</div>" : ""}
              <div class="search-suggestions" id="menu-suggestions" role="listbox" aria-label="Menu suggestions" hidden></div>
              <button type="submit" class="search-submit" aria-label="Search">${searchIcon}</button>
            </form>
            <nav class="nav-actions" aria-label="Account navigation">
              <a class="cart-btn" id="open-cart" href="${siteUrl("student/cart.html")}" aria-label="Open cart">
                ${cartIcon}
                <span>Cart</span>
                <span class="cart-count" id="cart-count">0</span>
              </a>
              ${authLinkHtml}
            </nav>
          </div>
          <nav class="category-nav" aria-label="Main navigation">
            ${["All","Breakfast","Lunch","Snacks","Drinks","Featured","My Orders","Games"].map((item) =>
              `<a class="${active === item ? "active" : ""}" data-nav-category="${item}" href="${item === "My Orders" ? siteUrl("student/tracking.html") : item === "Games" ? gamesUrl() : siteUrl("index.html")}">${item}</a>`
            ).join("")}
          </nav>
        </header>`;
    }
  };
})();
