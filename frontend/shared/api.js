/* Client-side script for TrayUP shared (api). */
(function () {
  const baseUrl = window.TRAYUP_CONFIG?.apiBaseUrl || "/api";
  const unsafeMethods = new Set(["POST", "PATCH", "PUT", "DELETE"]);
  const REQUEST_TIMEOUT_MS = 20000;
  let csrfTokenPromise = null;

  function assertLiveMode() {
    if (window.trayMode?.isDemo?.()) {
      const error = new Error("Demo mode cannot access live canteen data.");
      error.code = "DEMO_MODE";
      throw error;
    }
  }

  function requestAbortError() {
    const error = new Error("Request cancelled.");
    error.code = "REQUEST_ABORTED";
    return error;
  }

  function requestTimeoutError() {
    const error = new Error("The server took too long to respond. Check your connection and try again.");
    error.code = "REQUEST_TIMEOUT";
    return error;
  }

  function isGatewayStatus(status) {
    return status === 502 || status === 503 || status === 504;
  }

  function messageForStatus(status) {
    if (isGatewayStatus(status)) {
      return `The canteen server is not responding right now. Wait a moment and try again. (Error ${status})`;
    }
    if (status === 500) {
      return "Something went wrong on the server. Please try again in a moment. (Error 500)";
    }
    return `The request could not be completed. Please try again. (Error ${status})`;
  }

  async function readJson(response) {
    try { return await response.json(); }
    catch (error) {
      if (error && error.name === "AbortError") throw error;
      return null;
    }
  }

  function getCsrfToken() {
    assertLiveMode();
    if (!csrfTokenPromise) {
      csrfTokenPromise = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          const response = await fetch(`${baseUrl}/csrf-token`, {
            credentials: "include",
            headers: { "Accept": "application/json" },
            signal: controller.signal
          });
          const data = await readJson(response);
          if (!response.ok || !data?.csrf_token) throw new Error("Could not load the security token. Please retry.");
          return data.csrf_token;
        } catch (error) {
          if (error && error.name === "AbortError") throw requestTimeoutError();
          throw error;
        } finally {
          clearTimeout(timeout);
        }
      })().catch((error) => {
        csrfTokenPromise = null;
        throw error;
      });
    }
    return csrfTokenPromise;
  }

  async function send(method, path, body, extraHeaders, callerSignal) {
    assertLiveMode();
    if (callerSignal?.aborted) throw requestAbortError();

    const headers = { "Accept": "application/json", ...(extraHeaders || {}) };
    const geoToken = window.trayGeofence?.getToken?.();
    if (geoToken && headers["X-Location-Token"] === undefined) {
      headers["X-Location-Token"] = String(geoToken);
    }
    const geoCoords = window.trayGeofence?.getCoords?.();
    if (geoCoords && Number.isFinite(geoCoords.lat) && Number.isFinite(geoCoords.lng)) {
      if (headers["X-User-Lat"] === undefined) headers["X-User-Lat"] = String(geoCoords.lat);
      if (headers["X-User-Lng"] === undefined) headers["X-User-Lng"] = String(geoCoords.lng);
      if (Number.isFinite(geoCoords.accuracy_m) && headers["X-User-Accuracy"] === undefined) {
        headers["X-User-Accuracy"] = String(geoCoords.accuracy_m);
      }
      if (Number.isFinite(geoCoords.timestamp) && headers["X-User-Location-Ts"] === undefined) {
        headers["X-User-Location-Ts"] = String(geoCoords.timestamp);
      }
    }
    const options = { method, credentials: "include", headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    if (unsafeMethods.has(method)) {
      const csrfToken = await getCsrfToken();
      if (callerSignal?.aborted) throw requestAbortError();
      headers["X-CSRFToken"] = csrfToken;
    }

    const controller = new AbortController();
    const abortFromCaller = () => controller.abort();
    if (callerSignal) callerSignal.addEventListener("abort", abortFromCaller, { once: true });
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    options.signal = controller.signal;

    let response;
    let data = null;
    try {
      response = await fetch(`${baseUrl}${path}`, options);
      data = await readJson(response);
    } catch (error) {
      if (error && error.name === "AbortError") {
        if (callerSignal?.aborted) throw requestAbortError();
        throw requestTimeoutError();
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      if (callerSignal) callerSignal.removeEventListener("abort", abortFromCaller);
    }

    if (!response.ok) {
      const error = new Error(data?.message || messageForStatus(response.status));
      error.status = response.status;
      error.code = data?.error?.code || (isGatewayStatus(response.status) ? "SERVER_UNAVAILABLE" : undefined);
      error.data = data;
      if (
        (response.status === 403 || response.status === 422) &&
        (
          error.code === "LOCATION_REQUIRED" ||
          error.code === "OUTSIDE_GEOFENCE" ||
          error.code === "INVALID_LOCATION" ||
          error.code === "POOR_ACCURACY" ||
          error.code === "STALE_LOCATION"
        )
      ) {
        window.trayGeofence?.forceReverify?.(error.message);
      }
      throw error;
    }
    return data;
  }

  async function request(method, path, body, options) {
    const extraHeaders = options?.headers;
    const callerSignal = options?.signal;
    try {
      return await send(method, path, body, extraHeaders, callerSignal);
    } catch (error) {
      if (unsafeMethods.has(method) && error.code === "CSRF_TOKEN_INVALID" && !callerSignal?.aborted) {
        csrfTokenPromise = null;
        return send(method, path, body, extraHeaders, callerSignal);
      }
      throw error;
    }
  }

  window.trayApi = {
    prefetchCsrf: () => getCsrfToken().catch(() => null),
    get: (path, options) => request("GET", path, undefined, options),
    post: (path, body, options) => request("POST", path, body, options),
    patch: (path, body, options) => request("PATCH", path, body, options),
    put: (path, body, options) => request("PUT", path, body, options),
    del: (path, options) => request("DELETE", path, undefined, options)
  };
})();
