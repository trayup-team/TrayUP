(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const loadingEl = document.getElementById("profile-loading");
  const contentEl = document.getElementById("profile-content");
  const avatarEl = document.getElementById("profile-avatar");
  const nameEl = document.getElementById("profile-name");
  const mobileEl = document.getElementById("profile-mobile");
  const emailEl = document.getElementById("profile-email");
  const idEl = document.getElementById("profile-id");
  const logoutBtn = document.getElementById("logout-button");

  function getInitials(name) {
    if (!name) return "U";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }

  function displayUser(user) {
    nameEl.textContent = user.name || "Student";
    avatarEl.textContent = getInitials(user.name);
    mobileEl.textContent = user.mobile_number || "—";
    emailEl.textContent = user.email || "Not linked";
    idEl.textContent = user.id ? `#STU-${user.id}` : "—";
    loadingEl.hidden = true;
    contentEl.hidden = false;
  }

  const cartCount = document.getElementById("cart-count");
  if (cartCount && window.trayStorage) {
    const cart = typeof trayStorage.getCart === "function" ? trayStorage.getCart() : trayStorage.get("trayup-cart", []);
    cartCount.textContent = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  }
  document.getElementById("open-cart")?.addEventListener("click", () => {
    window.location.href = "./cart.html";
  });
  document.querySelector(".search")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = document.querySelector(".search input")?.value.trim() || "";
    window.location.href = `../index.html?search=${encodeURIComponent(query)}`;
  });
  document.querySelector(".category-nav")?.addEventListener("click", (event) => {
    const link = event.target.closest("[data-nav-category]");
    if (!link || link.dataset.navCategory === "My Orders") return;
    event.preventDefault();
    window.location.href = `../index.html?category=${encodeURIComponent(link.dataset.navCategory)}`;
  });

  function clearStoredAuth() {
    trayStorage.remove("trayup-user");
    trayStorage.remove("trayup-student-profile");
  }

  async function loadProfile() {
    const cachedUser = trayStorage.get("trayup-user", null);
    if (cachedUser && cachedUser.name) {
      displayUser(cachedUser);
    }

    try {
      const response = await trayAuth.currentUser();
      const user = response?.data;
      if (!user || String(user.role || "").toUpperCase() !== "STUDENT") {
        clearStoredAuth();
        window.location.href = "./login.html?next=profile.html";
        return;
      }
      trayStorage.set("trayup-user", user);
      trayStorage.set("trayup-student-profile", {
        name: user.name,
        phone: user.mobile_number
      });
      displayUser(user);
    } catch (error) {
      if (error?.status === 401 || error?.status === 403 || !cachedUser) {
        clearStoredAuth();
        window.location.href = "./login.html?next=profile.html";
      }
    }
  }

  logoutBtn.addEventListener("click", async () => {
    logoutBtn.disabled = true;
    logoutBtn.textContent = "Logging out…";
    try {
      await trayAuth.logout();
    } catch (_) {}
    clearStoredAuth();
    trayNotify("You have been signed out.");
    setTimeout(() => {
      window.location.href = "../index.html";
    }, 400);
  });

  loadProfile();
})();
