/* TrayUP Real-Time WebSocket + Missed-Event Reconciliation Client.
 * - Connects to wss:// (or ws:// in local dev) on /ws/kitchen or /ws/orders.
 * - Maintains heartbeat ping/pong and reconnects with exponential backoff.
 * - Reconciles missed events via /api/realtime/<channel>/events?since_id=<lastId>
 *   on initial connect, on reconnect, and periodically as a resilient fallback.
 * - Deduplicates events by event_id so UI never renders duplicate orders/alerts.
 */
(function () {
  "use strict";

  function buildWsUrl(wsPath) {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}${wsPath}`;
  }

  function createRealtimeClient(options) {
    const channel = options.channel; // "kitchen" or "orders"
    const onEvent = typeof options.onEvent === "function" ? options.onEvent : () => {};
    const onStatus = typeof options.onStatus === "function" ? options.onStatus : () => {};

    const wsPath = channel === "kitchen" ? "/ws/kitchen" : "/ws/orders";
    const eventsApiPath = channel === "kitchen" ? "/realtime/kitchen/events" : "/realtime/orders/events";

    let ws = null;
    let closedByCaller = false;
    let reconnectAttempt = 0;
    let reconnectTimer = null;
    let heartbeatTimer = null;
    let fallbackPollTimer = null;
    let lastEventId = 0;
    const seenEventIds = new Set();

    function rememberEvent(evId) {
      if (!evId) return true;
      if (seenEventIds.has(evId)) return false;
      seenEventIds.add(evId);
      if (seenEventIds.size > 500) {
        const first = seenEventIds.values().next().value;
        seenEventIds.delete(first);
      }
      return true;
    }

    function dispatchEvent(ev) {
      if (!ev || typeof ev !== "object") return;
      if (typeof ev.id === "number" && ev.id > lastEventId) {
        lastEventId = ev.id;
      }
      if (!rememberEvent(ev.event_id)) return;
      try {
        onEvent(ev);
      } catch (_) {
        // Keep stream resilient against consumer errors
      }
    }

    async function reconcileMissed() {
      if (closedByCaller || !window.trayApi || window.trayMode?.isDemo?.()) return;
      try {
        const res = await window.trayApi.get(`${eventsApiPath}?since_id=${lastEventId}`);
        const payload = res && res.data ? res.data : res;
        const events = Array.isArray(payload?.events) ? payload.events : [];
        events.forEach(dispatchEvent);
        if (typeof payload?.last_id === "number" && payload.last_id > lastEventId) {
          lastEventId = payload.last_id;
        }
      } catch (_) {
        // Silent retry on next cycle
      }
    }

    function startHeartbeat() {
      stopHeartbeat();
      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: "ping" }));
          } catch (_) {
            // ignore
          }
        }
      }, 25000);
    }

    function stopHeartbeat() {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    }

    function scheduleReconnect() {
      if (closedByCaller) return;
      const delay = Math.min(30000, 1500 * Math.pow(2, reconnectAttempt));
      reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
      onStatus("reconnecting");
      reconnectTimer = setTimeout(connect, delay);
    }

    function connect() {
      if (closedByCaller || window.trayMode?.isDemo?.()) return;
      if (typeof window.WebSocket !== "function") {
        onStatus("polling");
        return;
      }
      try {
        ws = new WebSocket(buildWsUrl(wsPath));
      } catch (_) {
        scheduleReconnect();
        return;
      }

      ws.addEventListener("open", () => {
        reconnectAttempt = 0;
        onStatus("connected");
        startHeartbeat();
        reconcileMissed();
      });

      ws.addEventListener("message", (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (!msg || msg.type === "connected" || msg.type === "pong") return;
          if (msg.type === "ping") {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "pong" }));
            }
            return;
          }
          dispatchEvent(msg);
        } catch (_) {
          // ignore malformed frames
        }
      });

      ws.addEventListener("close", () => {
        stopHeartbeat();
        if (!closedByCaller) scheduleReconnect();
      });

      ws.addEventListener("error", () => {
        try { ws.close(); } catch (_) {}
      });
    }

    // Start resilient fallback reconciliation every 15s (only fetches deltas since lastEventId)
    fallbackPollTimer = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reconcileMissed();
      }
    }, 15000);

    connect();

    return {
      reconcile: reconcileMissed,
      close: () => {
        closedByCaller = true;
        stopHeartbeat();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (fallbackPollTimer) clearInterval(fallbackPollTimer);
        if (ws) {
          try { ws.close(); } catch (_) {}
        }
      }
    };
  }

  window.trayRealtime = {
    connect: createRealtimeClient
  };
})();
