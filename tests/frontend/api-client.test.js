const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.resolve(__dirname, "../../frontend/shared/api.js"), "utf8");

test("trayApi accepts an AbortSignal and reports an explicit request-cancelled error", async () => {
  const context = vm.createContext({
    window: {},
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      }, { once: true });
    }),
  });
  vm.runInContext(SOURCE, context);

  const controller = new AbortController();
  const pending = context.window.trayApi.get("/slow", { signal: controller.signal });
  controller.abort();

  await assert.rejects(pending, (error) => error.code === "REQUEST_ABORTED");
});

test("trayApi turns its 20-second request deadline into a REQUEST_TIMEOUT error", async () => {
  const context = vm.createContext({
    window: {},
    AbortController,
    setTimeout: (callback) => setTimeout(callback, 5),
    clearTimeout,
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      }, { once: true });
    }),
  });
  vm.runInContext(SOURCE, context);

  await assert.rejects(context.window.trayApi.get("/slow"), (error) => error.code === "REQUEST_TIMEOUT");
});

test("trayApi preserves payment API errors returned by the server", async () => {
  const context = vm.createContext({
    window: {},
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url) => {
      if (url.endsWith("/csrf-token")) {
        return { ok: true, json: async () => ({ csrf_token: "test-token" }) };
      }
      return {
        ok: false,
        status: 409,
        json: async () => ({
          message: "This order is not waiting for payment.",
          error: { code: "ORDER_NOT_PAYABLE" },
        }),
      };
    },
  });
  vm.runInContext(SOURCE, context);

  await assert.rejects(
    context.window.trayApi.post("/payments/upi/initiate", { order_id: 7 }),
    (error) => {
      assert.equal(error.message, "This order is not waiting for payment.");
      assert.equal(error.code, "ORDER_NOT_PAYABLE");
      assert.equal(error.status, 409);
      return true;
    },
  );
});

test("trayApi reports gateway status when payment proxy returns a non-JSON response", async () => {
  const context = vm.createContext({
    window: {},
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url) => {
      if (url.endsWith("/csrf-token")) {
        return { ok: true, json: async () => ({ csrf_token: "test-token" }) };
      }
      return {
        ok: false,
        status: 502,
        json: async () => { throw new SyntaxError("HTML response"); },
      };
    },
  });
  vm.runInContext(SOURCE, context);

  await assert.rejects(
    context.window.trayApi.post("/payments/upi/initiate", { order_id: 7 }),
    (error) => {
      assert.match(error.message, /Error 502/);
      assert.equal(error.code, "SERVER_UNAVAILABLE");
      assert.equal(error.status, 502);
      return true;
    },
  );
});
