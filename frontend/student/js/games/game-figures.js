// Mounts a Hairline line figure on each game card and game page. Each host names its figure in
// data-game-figure. This is a classic script so it works under the same-origin CSP and in the
// browser test harness. The figure module loads on demand. If it cannot load, the art panels are
// hidden and the games still work.
(function () {
  "use strict";

  var hosts = Array.prototype.slice.call(document.querySelectorAll("[data-game-figure]"));
  if (!hosts.length) return;

  var script = document.currentScript;
  var moduleUrl = script
    ? new URL("../../../vendor/hairline/hairline.mjs", script.src)
    : new URL("./vendor/hairline/hairline.mjs", window.location.href);

  try {
    import(moduleUrl.href)
      .then(function (hairline) {
        hosts.forEach(function (host) {
          var mount = hairline[host.getAttribute("data-game-figure")];
          if (typeof mount === "function") mount(host, { play: false });
        });
      })
      .catch(function () {
        hosts.forEach(function (host) { host.hidden = true; });
      });
  } catch (_) {
    hosts.forEach(function (host) { host.hidden = true; });
  }
})();
