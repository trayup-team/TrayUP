// Mounts the shared TrayUP header on the games hub and game pages, the same way the storefront
// and cart pages do. Classic script, so it runs under the same-origin CSP.
(function () {
  "use strict";

  var mount = document.getElementById("app-header");
  if (!mount || !window.trayComponents) return;

  mount.innerHTML = window.trayComponents.header("Games");
})();
