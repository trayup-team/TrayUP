(function () {
  window.trayAuth = {
    async login(email, password) {
      return trayApi.post("/auth/login", { email, password });
    },
    async loginWithMobile(mobile, password) {
      return trayApi.post("/auth/login", { mobile, password });
    },
<<<<<<< HEAD
=======
    async loginWithGoogleToken(credential) {
      return trayApi.post("/auth/google", { credential });
    },
    getGoogleStartUrl(nextPage) {
      const base = (window.TRAYUP_CONFIG && window.TRAYUP_CONFIG.API_BASE_URL) || "/api";
      const cleanBase = base.replace(/\/+$/, "");
      const suffix = nextPage ? ("?next=" + encodeURIComponent(nextPage)) : "";
      return cleanBase + "/auth/google/start" + suffix;
    },
>>>>>>> 2113144 (Upgraded code)
    async currentUser() {
      return trayApi.get("/auth/me");
    },
    async logout() {
      return trayApi.post("/auth/logout", {});
    }
  };
})();
