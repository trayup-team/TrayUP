/* Admin Building-Level Geofence Dashboard (CMR University SOET Building).
 * - Renders interactive Leaflet + OpenStreetMap map (with clean SVG fallback if offline).
 * - Synced slider (40–200m, default 60m) + numeric input + preset chips + max accuracy control.
 * - Protected SOET Building centre coordinate editing with explicit confirmation modal.
 * - Time-limited audited Emergency Override controls.
 * - Immutable Geofence Audit Log table (read-only).
 */
(function () {
  "use strict";

  const root = document.getElementById("geofence-root");
  if (!root) return;

  const MIN_RADIUS = 40;
  const MAX_RADIUS = 200;
  const PRESETS = [40, 60, 100, 150, 200];

  let state = null;
  let auditLogs = [];
  let map = null;
  let marker = null;
  let circle = null;

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === "text") node.textContent = String(v);
      else if (k === "class") node.className = String(v);
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, String(v));
    });
    (children || []).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function formatTs(iso) {
    if (!iso) return "Never";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("en-IN", {
      day: "numeric", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata"
    });
  }

  function notify(msg, tone) {
    if (window.adminPanel && typeof window.adminPanel.toast === "function") {
      window.adminPanel.toast(msg, tone);
    } else if (window.trayNotify) {
      window.trayNotify(msg);
    }
  }

  function updateMapVisual(lat, lng, radiusM) {
    if (map && marker && circle) {
      const pos = [lat, lng];
      marker.setLatLng(pos);
      circle.setLatLng(pos);
      circle.setRadius(radiusM);
      map.panTo(pos, { animate: true });
      return;
    }
    const fallbackCircle = document.getElementById("gf-fallback-circle");
    const fallbackLabel = document.getElementById("gf-fallback-label");
    if (fallbackCircle) {
      const px = Math.round(28 + ((radiusM - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS)) * 78);
      fallbackCircle.setAttribute("r", String(px));
    }
    if (fallbackLabel) {
      fallbackLabel.textContent = `${radiusM} m radius • ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }
  }

  function mountMap(container, lat, lng, radiusM) {
    if (typeof window.L !== "undefined" && typeof window.L.map === "function") {
      try {
        map = window.L.map(container, { scrollWheelZoom: false }).setView([lat, lng], 18);
        window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap contributors"
        }).addTo(map);
        marker = window.L.marker([lat, lng]).addTo(map).bindPopup("CMR University SOET Building");
        circle = window.L.circle([lat, lng], {
          radius: radiusM,
          color: "#f97316",
          fillColor: "#fb923c",
          fillOpacity: 0.22,
          weight: 2.5
        }).addTo(map);
        return;
      } catch (_) {
        map = null;
      }
    }
    // Offline/CSP-safe SVG schematic fallback
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 360 240");
    svg.setAttribute("style", "width:100%;height:100%;background:#0f172a;border-radius:12px;display:block;");
    const r = Math.round(28 + ((radiusM - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS)) * 78);
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("id", "gf-fallback-circle");
    c.setAttribute("cx", "180");
    c.setAttribute("cy", "120");
    c.setAttribute("r", String(r));
    c.setAttribute("fill", "rgba(249,115,22,0.22)");
    c.setAttribute("stroke", "#f97316");
    c.setAttribute("stroke-width", "2.5");
    const pin = document.createElementNS(ns, "circle");
    pin.setAttribute("cx", "180");
    pin.setAttribute("cy", "120");
    pin.setAttribute("r", "6");
    pin.setAttribute("fill", "#ffffff");
    pin.setAttribute("stroke", "#f97316");
    pin.setAttribute("stroke-width", "3");
    const txt = document.createElementNS(ns, "text");
    txt.setAttribute("id", "gf-fallback-label");
    txt.setAttribute("x", "180");
    txt.setAttribute("y", "224");
    txt.setAttribute("text-anchor", "middle");
    txt.setAttribute("fill", "#cbd5e1");
    txt.setAttribute("font-size", "12");
    txt.textContent = `${radiusM} m radius • ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    svg.appendChild(c);
    svg.appendChild(pin);
    svg.appendChild(txt);
    container.replaceChildren(svg);
  }

  function render() {
    if (!state) return;
    map = null;
    marker = null;
    circle = null;

    let draftRadius = Number(state.radius_m || 60);
    let draftMaxAcc = Number(state.max_accuracy_m || 30);
    let draftEnabled = Boolean(state.enabled);
    let draftLat = Number(state.lat);
    let draftLng = Number(state.lng);
    let draftName = String(state.name || "CMR University SOET Building");

    const statusTone = state.override_active
      ? "Emergency Override Active"
      : (state.enabled ? "Active (Enforced)" : "Disabled");

    const statusGrid = el("div", {
      style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-top:14px;"
    }, [
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "Geofence Status" }),
        el("strong", { text: statusTone, style: "display:block;margin-top:4px;font-size:16px;" })
      ]),
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "Active Radius" }),
        el("strong", { text: `${state.radius_m} m`, style: "display:block;margin-top:4px;font-size:16px;" })
      ]),
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "Max GPS Accuracy" }),
        el("strong", { text: `≤ ${state.max_accuracy_m} m`, style: "display:block;margin-top:4px;font-size:16px;" })
      ]),
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "Config Version" }),
        el("strong", { text: `v${state.version}`, style: "display:block;margin-top:4px;font-size:16px;" })
      ]),
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "SOET Centre Coordinates" }),
        el("strong", {
          text: `${Number(state.lat).toFixed(5)}, ${Number(state.lng).toFixed(5)}`,
          style: "display:block;margin-top:4px;font-size:14px;"
        })
      ]),
      el("div", { class: "card", style: "padding:14px" }, [
        el("div", { class: "muted", text: "Last Updated" }),
        el("strong", {
          text: `${formatTs(state.updated_at)}${state.updated_by_name ? " by " + state.updated_by_name : ""}`,
          style: "display:block;margin-top:4px;font-size:13px;"
        })
      ])
    ]);

    const mapBox = el("div", {
      id: "geofence-map",
      style: "width:100%;height:320px;border-radius:12px;overflow:hidden;border:1px solid rgba(148,163,184,0.28);margin-top:12px;"
    });

    const radiusBadge = el("strong", { text: `${draftRadius} m`, style: "font-size:18px;color:#f97316;" });
    const slider = el("input", {
      type: "range",
      min: String(MIN_RADIUS),
      max: String(MAX_RADIUS),
      step: "1",
      value: String(draftRadius),
      "aria-label": "Geofence radius in metres",
      style: "width:100%;margin:10px 0;"
    });
    const numericInput = el("input", {
      type: "number",
      min: String(MIN_RADIUS),
      max: String(MAX_RADIUS),
      step: "1",
      value: String(draftRadius),
      style: "width:110px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });

    function syncRadius(val) {
      const n = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, Math.round(Number(val) || 60)));
      draftRadius = n;
      slider.value = String(n);
      numericInput.value = String(n);
      radiusBadge.textContent = `${n} m`;
      updateMapVisual(draftLat, draftLng, draftRadius);
    }

    slider.addEventListener("input", () => syncRadius(slider.value));
    numericInput.addEventListener("change", () => syncRadius(numericInput.value));

    const presetRow = el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;" },
      PRESETS.map((p) => el("button", {
        type: "button",
        class: "btn btn-secondary",
        text: `${p}m${p === 60 ? " (Default)" : ""}`,
        onclick: () => syncRadius(p)
      }))
    );

    const enabledCheckbox = el("input", { type: "checkbox", checked: draftEnabled });
    enabledCheckbox.addEventListener("change", () => { draftEnabled = enabledCheckbox.checked; });

    const maxAccInput = el("input", {
      type: "number",
      min: "10",
      max: "150",
      step: "1",
      value: String(draftMaxAcc),
      style: "width:110px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });
    maxAccInput.addEventListener("change", () => {
      draftMaxAcc = Math.max(10, Math.min(150, Math.round(Number(maxAccInput.value) || 30)));
      maxAccInput.value = String(draftMaxAcc);
    });

    const saveBtn = el("button", { type: "button", class: "btn btn-primary", text: "Save Changes" });
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true;
      try {
        const res = await trayApi.patch("/admin/geofence", {
          enabled: draftEnabled,
          name: draftName,
          radius_m: draftRadius,
          max_accuracy_m: draftMaxAcc
        });
        state = res.data || res;
        notify("Geofence configuration saved.", "success");
        await loadAll();
      } catch (err) {
        notify(err.message || "Could not save geofence settings.", "danger");
      } finally {
        saveBtn.disabled = false;
      }
    });

    const controlsCard = el("div", { class: "card", style: "margin-top:18px;padding:22px;" }, [
      el("h2", { text: "SOET Building Perimeter & Radius Control", style: "margin:0 0 6px;" }),
      el("p", {
        class: "muted",
        text: "Adjust the horizontal radius around the CMR University SOET Building (40 m minimum, 200 m maximum, 60 m default). Applies equally to all floors (Ground–5th)."
      }),
      mapBox,
      el("div", { style: "margin-top:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;" }, [
        el("label", { style: "display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;" }, [
          enabledCheckbox,
          el("span", { text: "Enforce Building-Level Geofencing for Students" })
        ]),
        el("div", { style: "display:flex;align-items:center;gap:10px;" }, [
          el("span", { class: "muted", text: "Selected radius:" }),
          radiusBadge
        ])
      ]),
      slider,
      el("div", { style: "display:flex;align-items:center;gap:14px;flex-wrap:wrap;" }, [
        el("label", { style: "display:flex;align-items:center;gap:8px;" }, [
          el("span", { text: "Radius (m):" }),
          numericInput
        ]),
        el("label", { style: "display:flex;align-items:center;gap:8px;" }, [
          el("span", { text: "Max GPS Accuracy (m):" }),
          maxAccInput
        ]),
        saveBtn
      ]),
      presetRow
    ]);

    // Protected Centre Coordinates Card
    const latInput = el("input", {
      type: "number", step: "0.00001", value: String(draftLat),
      style: "width:150px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });
    const lngInput = el("input", {
      type: "number", step: "0.00001", value: String(draftLng),
      style: "width:150px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });
    const nameInput = el("input", {
      type: "text", value: draftName, maxlength: "120",
      style: "width:280px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });
    const updateCentreBtn = el("button", { type: "button", class: "btn btn-secondary", text: "Update Centre Pin (Requires Confirmation)" });
    updateCentreBtn.addEventListener("click", async () => {
      const nextLat = Number(latInput.value);
      const nextLng = Number(lngInput.value);
      const nextName = nameInput.value.trim();
      if (!Number.isFinite(nextLat) || !Number.isFinite(nextLng)) {
        notify("Enter valid numeric latitude and longitude values.", "danger");
        return;
      }
      const ok = window.adminPanel && typeof window.adminPanel.confirmAction === "function"
        ? await window.adminPanel.confirmAction({
            title: "Confirm Building Centre Change",
            message: `Move the authoritative SOET Building centre pin to ${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}? All existing student location tokens will be invalidated immediately.`,
            confirmLabel: "Confirm Coordinate Change",
            danger: true
          })
        : window.confirm(`Move authoritative centre pin to ${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}?`);
      if (!ok) return;
      updateCentreBtn.disabled = true;
      try {
        const res = await trayApi.patch("/admin/geofence", {
          name: nextName || draftName,
          lat: nextLat,
          lng: nextLng,
          confirm_centre_change: true
        });
        state = res.data || res;
        notify("Building centre coordinates updated and logged.", "success");
        await loadAll();
      } catch (err) {
        notify(err.message || "Could not update coordinates.", "danger");
      } finally {
        updateCentreBtn.disabled = false;
      }
    });

    const centreCard = el("div", { class: "card", style: "margin-top:18px;padding:22px;" }, [
      el("h2", { text: "Protected Building Centre Coordinates", style: "margin:0 0 6px;" }),
      el("p", {
        class: "muted",
        text: "Locked against accidental edits. Changing the SOET Building pin requires explicit confirmation and is recorded in the audit log."
      }),
      el("div", { style: "display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-top:12px;" }, [
        el("label", { style: "display:flex;flex-direction:column;gap:4px;" }, [el("span", { text: "Building Name" }), nameInput]),
        el("label", { style: "display:flex;flex-direction:column;gap:4px;" }, [el("span", { text: "Latitude" }), latInput]),
        el("label", { style: "display:flex;flex-direction:column;gap:4px;" }, [el("span", { text: "Longitude" }), lngInput]),
        updateCentreBtn
      ])
    ]);

    // Emergency Override Card
    const durSelect = el("select", { style: "padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;" }, [
      el("option", { value: "15", text: "15 minutes" }),
      el("option", { value: "30", text: "30 minutes", selected: true }),
      el("option", { value: "60", text: "60 minutes" }),
      el("option", { value: "120", text: "120 minutes (max)" })
    ]);
    const reasonInput = el("input", {
      type: "text",
      placeholder: "Reason (e.g. Heavy indoor GPS outage during exam week)",
      maxlength: "200",
      style: "flex:1;min-width:240px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;"
    });
    const activateOverrideBtn = el("button", { type: "button", class: "btn btn-secondary", text: "Activate Emergency Override" });
    activateOverrideBtn.addEventListener("click", async () => {
      const reason = reasonInput.value.trim();
      if (reason.length < 5) {
        notify("Provide a clear reason (at least 5 characters) for emergency override.", "danger");
        return;
      }
      activateOverrideBtn.disabled = true;
      try {
        await trayApi.post("/admin/geofence/override", {
          duration_minutes: Number(durSelect.value),
          reason
        });
        notify("Time-limited emergency override activated and audited.", "success");
        await loadAll();
      } catch (err) {
        notify(err.message || "Could not activate override.", "danger");
      } finally {
        activateOverrideBtn.disabled = false;
      }
    });

    const clearOverrideBtn = state.override_active
      ? el("button", {
          type: "button",
          class: "btn btn-primary",
          text: "End Override Now",
          onclick: async () => {
            try {
              await trayApi.post("/admin/geofence/override", { clear: true });
              notify("Emergency override ended. Geofencing restored.", "success");
              await loadAll();
            } catch (err) {
              notify(err.message || "Could not clear override.", "danger");
            }
          }
        })
      : null;

    const overrideCard = el("div", { class: "card", style: "margin-top:18px;padding:22px;" }, [
      el("h2", { text: "Time-Limited Emergency Override", style: "margin:0 0 6px;" }),
      el("p", {
        class: "muted",
        text: state.override_active
          ? `Override is ACTIVE until ${formatTs(state.override_until)} — Reason: ${state.override_reason || "—"}`
          : "Temporarily suspend geofence blocking during GPS outages or campus emergencies (max 120 minutes, fully audited)."
      }),
      el("div", { style: "display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px;" }, [
        durSelect,
        reasonInput,
        activateOverrideBtn,
        clearOverrideBtn
      ])
    ]);

    // Immutable Audit Log Table
    const auditRows = auditLogs.length
      ? auditLogs.map((log) => el("tr", null, [
          el("td", { text: formatTs(log.created_at) }),
          el("td", { text: log.admin_name || "System" }),
          el("td", { text: log.action }),
          el("td", { text: log.status }),
          el("td", {
            text: log.previous_radius_m !== null && log.new_radius_m !== null
              ? `${log.previous_radius_m}m → ${log.new_radius_m}m`
              : "—"
          }),
          el("td", {
            text: log.new_lat !== null && log.new_lng !== null
              ? `${Number(log.new_lat).toFixed(5)}, ${Number(log.new_lng).toFixed(5)}`
              : "—"
          })
        ]))
      : [el("tr", null, [el("td", { colspan: "6", class: "muted", text: "No geofence audit events recorded yet." })])];

    const auditCard = el("div", { class: "card", style: "margin-top:18px;padding:22px;" }, [
      el("h2", { text: "Immutable Geofence Audit Log", style: "margin:0 0 6px;" }),
      el("p", { class: "muted", text: "Append-only security record of configuration changes, overrides, and rejected/suspicious attempts." }),
      el("div", { style: "overflow-x:auto;margin-top:12px;" }, [
        el("table", { class: "data-table", style: "width:100%;border-collapse:collapse;" }, [
          el("thead", null, [
            el("tr", null, [
              el("th", { text: "Timestamp" }),
              el("th", { text: "Admin" }),
              el("th", { text: "Action" }),
              el("th", { text: "Status" }),
              el("th", { text: "Radius Change" }),
              el("th", { text: "Centre Change" })
            ])
          ]),
          el("tbody", null, auditRows)
        ])
      ])
    ]);

    root.replaceChildren(
      el("h1", { class: "admin-title", text: "Building Geofence Settings" }),
      el("p", { class: "muted", text: "CMR University — School of Engineering and Technology (SOET Building), Bengaluru" }),
      statusGrid,
      controlsCard,
      centreCard,
      overrideCard,
      auditCard
    );

    mountMap(mapBox, draftLat, draftLng, draftRadius);
  }

  async function loadAll() {
    try {
      const [cfgRes, auditRes] = await Promise.all([
        trayApi.get("/admin/geofence"),
        trayApi.get("/admin/geofence/audit?limit=40")
      ]);
      state = cfgRes.data || cfgRes;
      auditLogs = (auditRes.data && auditRes.data.logs) || [];
      render();
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        window.location.replace("./login.html");
        return;
      }
      root.replaceChildren(
        el("h1", { class: "admin-title", text: "Building Geofence Settings" }),
        el("div", { class: "card", style: "padding:22px;margin-top:16px;" }, [
          el("p", { text: err.message || "Could not load geofence settings." })
        ])
      );
    }
  }

  loadAll();
})();
