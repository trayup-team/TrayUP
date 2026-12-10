// Mounts the Hairline "riffle" figure in the "Can't decide?" section of the storefront.
// It is a classic script, not a module, so pages keep working under the same-origin CSP and
// the browser test harness can still evaluate it. The figure module loads on demand, and if it
// cannot load, the section works without the figure.
(function () {
  "use strict";

  var host = document.getElementById("roulette-figure");
  if (!host) return;

  var script = document.currentScript;
  var moduleUrl = script
    ? new URL("../../vendor/hairline/hairline.mjs", script.src)
    : new URL("./vendor/hairline/hairline.mjs", window.location.href);

  try {
    import(moduleUrl.href)
      .then(function (hairline) {
        hairline.riffle(host, {
          play: true,
          label: "A tray of cards. Move across them to lift one."
        });
      })
      .catch(function () {
        host.hidden = true;
      });
  } catch (_) {
    host.hidden = true;
  }
})();
