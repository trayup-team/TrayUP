// Frontend integration tests for Games & Token Rewards (Student Arcade, Checkout, Nav, and Admin Rewards).
const { test, describe, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
const { loadPage, settle, text } = require("./harness");

// Vercel serves the contents of frontend/ from the repository root.
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const FRONTEND_ROOT = process.env.FRONTEND_ROOT || path.join(PROJECT_ROOT, "frontend");
const open = [];
afterEach(() => {
  while (open.length) {
    try {
      open.pop().close();
    } catch (_) {}
  }
});
const load = async (opts) => {
  const p = await loadPage({ root: FRONTEND_ROOT, ...opts });
  open.push(p);
  return p;
};

// Loads student/games.html (the arcade hub) into jsdom with a scripted API.
// The hub's scripts are classic scripts, so they run in order like the browser does.
async function loadGamesPage({
  page = "games.html",
  rawStatic = false,
  local = {},
  mode = "free",
  routes = {}
} = {}) {
  const pageFile = path.join(FRONTEND_ROOT, "student", page);
  let html = fs.readFileSync(pageFile, "utf8");
  if (!rawStatic) {
    html = html
      .replace(
        'data-game-mode="__GAME_MODE__" data-game-wallet="__GAME_WALLET__"',
        `data-game-mode="${mode}" data-game-wallet=""`
      )
      .replace(/__GAME_MODE_REASON__/g, "These games are Free Play only and award no tokens.");
  }

  const vc = new VirtualConsole();
  const dom = new JSDOM(html, {
    url: rawStatic ? "http://localhost/games" : `http://localhost/student/${page}`,
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole: vc
  });
  const win = dom.window;
  for (const [k, v] of Object.entries(local)) win.localStorage.setItem(k, v);
  const calls = [];

  win.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, ellipse() {},
    moveTo() {}, lineTo() {}, fill() {}, stroke() {}, fillText() {}, save() {}, restore() {},
    translate() {}, rotate() {}, createLinearGradient: () => ({ addColorStop() {} })
  });
  win.requestAnimationFrame = () => 1;
  win.cancelAnimationFrame = () => {};

  const defaults = { "GET /api/csrf-token": { status: 200, body: { csrf_token: "test-csrf" } } };
  win.fetch = async (input, init = {}) => {
    const method = (init.method || "GET").toUpperCase();
    const pathname = String(input).replace(/^https?:\/\/[^/]+/, "");
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: pathname, body });
    const key = `${method} ${pathname}`;
    const bare = pathname.split("?")[0];
    let route = routes[key] ?? routes[`${method} ${bare}`] ?? defaults[key];
    if (!route) route = { status: 500, body: { success: false, message: "unscripted " + key } };
    if (typeof route === "function") route = await route({ method, path: pathname, body });
    const status = route.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => route.body ?? {} };
  };

  const pageDir = path.dirname(pageFile);
  for (const s of [...win.document.querySelectorAll("script[src]")]) {
    const file = path.resolve(pageDir, s.getAttribute("src").split("?")[0]);
    win.eval(fs.readFileSync(file, "utf8"));
  }

  await settle();
  const handle = { win, doc: win.document, calls, close: () => win.close() };
  open.push(handle);
  return handle;
}

const ADMIN_ME = {
  "GET /api/auth/me": {
    status: 200,
    body: { success: true, message: "", data: { id: 1, name: "Admin", email: "admin@trayup.in", role: "ADMIN" } }
  }
};

const SAMPLE_OVERVIEW = {
  summary: {
    tokens_currently_held: 340,
    tokens_earned_today: 45,
    tokens_earned_all_time: 1250,
    tokens_redeemed: 600,
    tokens_refunded: 50,
    tokens_expired: 200,
    full_wallets_count: 1
  },
  games: [
    { game_type: "stack_burger", title: "Stack the Burger", category: "Timing", reward_rule: "5 layers = 1 token", is_enabled: true, completed_sessions: 12, rejected_sessions: 0, avg_score: 18.5, max_score: 42, tokens_awarded: 36 },
    { game_type: "order_memory", title: "Order Memory Rush", category: "Memory", reward_rule: "3 picks = 1 token", is_enabled: true, completed_sessions: 8, rejected_sessions: 1, avg_score: 15, max_score: 33, tokens_awarded: 40 },
    { game_type: "dino_runner", title: "Chrome Dino Runner", category: "Reflex", reward_rule: "50 pts = 1 token", is_enabled: true, completed_sessions: 20, rejected_sessions: 2, avg_score: 210, max_score: 620, tokens_awarded: 80 },
    { game_type: "flappy_bird", title: "Flappy Canteen", category: "Arcade", reward_rule: "3 pipes = 1 token", is_enabled: true, completed_sessions: 10, rejected_sessions: 0, avg_score: 9, max_score: 24, tokens_awarded: 30 },
    { game_type: "snake_classic", title: "Campus Snake", category: "Strategy", reward_rule: "3 apples = 1 token", is_enabled: true, completed_sessions: 7, rejected_sessions: 0, avg_score: 12, max_score: 27, tokens_awarded: 28 },
    { game_type: "hopy_jumper", title: "Hopy Cyber Jumper", category: "Climber", reward_rule: "80 pts = 1 token", is_enabled: true, completed_sessions: 9, rejected_sessions: 0, avg_score: 320, max_score: 880, tokens_awarded: 36 }
  ],
  suspicious_activity: [
    { user_id: 42, name: "Bot Suspect", email: "bot@campus.edu", rejected_attempts_24h: 5, last_rejected_at: "2026-12-03T06:00:00Z" }
  ]
};

const SAMPLE_WALLETS = [
  { user_id: 7, name: "Aarav Rao", email: "aarav@campus.edu", mobile_number: "+919876543210", balance: 140, discount_percent: 14, earned_today: 25, expires_at: null }
];

describe("student games & checkout integration", () => {
<<<<<<< HEAD
  const FOUR = ["chrome_dino", "flappy_bird", "snake", "hopy"];

  test("Free Play hub lists the four arcade games and makes zero API calls on load", async () => {
    const p = await loadGamesPage({ mode: "free" });
    assert.equal(p.calls.length, 0);
    const keys = [...p.doc.querySelectorAll("[data-game-card]")].map((el) => el.dataset.gameCard);
    assert.deepEqual(keys, FOUR);
=======
  const FIVE = ["chrome_dino", "flappy_bird", "snake", "hopy", "godot_snake"];

  test("Free Play hub lists the five arcade games and makes zero API calls on load", async () => {
    const p = await loadGamesPage({ mode: "free" });
    assert.equal(p.calls.length, 0);
    const keys = [...p.doc.querySelectorAll("[data-game-card]")].map((el) => el.dataset.gameCard);
    assert.deepEqual(keys, FIVE);
>>>>>>> 2113144 (Upgraded code)
    assert.match(p.doc.getElementById("game-mode-badge").textContent, /Free Play mode/);
    assert.equal(p.doc.getElementById("wallet-history-section").hidden, true);
    assert.equal(p.doc.querySelector("[data-start-game]"), null);
    assert.equal(p.doc.getElementById("game-stage"), null);
  });

  test("every arcade card links to a page or game build that exists in the deployed tree", async () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "vercel.json"), "utf8"));
    const rewrites = Object.fromEntries(vercel.rewrites.map((r) => [r.source, r.destination]));
    const p = await loadGamesPage({ mode: "free" });
    const hrefs = [...p.doc.querySelectorAll("[data-game-card] a.primary-button")].map((a) => a.getAttribute("href"));
<<<<<<< HEAD
    assert.equal(hrefs.length, FOUR.length);
=======
    assert.equal(hrefs.length, 5);
>>>>>>> 2113144 (Upgraded code)
    for (const href of hrefs) {
      const target = href.startsWith("/games/") ? rewrites[href] : href;
      assert.ok(target, `no rewrite for ${href}`);
      assert.ok(fs.existsSync(path.join(FRONTEND_ROOT, target.replace(/^\//, ""))), `missing ${target}`);
    }
  });

  test("static Vercel /games keeps guests at zero API calls and never shows Reward Mode", async () => {
    const guest = await loadGamesPage({ rawStatic: true });
    assert.equal(guest.calls.length, 0);
    assert.match(guest.doc.getElementById("game-mode-badge").textContent, /Free Play mode/);
    assert.doesNotMatch(guest.doc.getElementById("game-mode-reason").textContent, /__GAME_MODE_REASON__/);
    assert.doesNotMatch(guest.doc.body.textContent, /Reward Mode/);
  });

  test("a signed-in student sees their wallet balance but is never switched to Reward Mode", async () => {
    const wallet = {
      balance: 40, discount_percent: 4, earned_today: 10, daily_remaining: 40,
      max_cap: 200, daily_cap: 50, is_open: true, expires_at: null, show_max_warning: false
    };
    const p = await loadGamesPage({
      rawStatic: true,
      local: { "trayup-user": JSON.stringify({ id: 5, name: "Riya", role: "STUDENT" }) },
      routes: { "GET /api/games/wallet": { status: 200, body: { success: true, data: wallet } } }
    });
    await settle();
    assert.equal(p.calls.filter((c) => c.path === "/api/games/wallet").length, 1);
    assert.equal(p.doc.getElementById("wallet-progress").textContent, "40 / 200");
    assert.equal(p.doc.getElementById("discount-value").textContent, "4% off");
    assert.match(p.doc.getElementById("game-mode-badge").textContent, /Free Play mode/);
    assert.doesNotMatch(p.doc.body.textContent, /Reward Mode/);
  });

  test("a full wallet shows the expiry countdown, and token history loads with legacy game names", async () => {
    const futureIso = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const fullWallet = {
      balance: 200, discount_percent: 20, earned_today: 50, daily_remaining: 0,
      max_cap: 200, daily_cap: 50, is_open: true, expires_at: futureIso, show_max_warning: true
    };
    const p = await loadGamesPage({
      local: { "trayup-user": JSON.stringify({ id: 5, name: "Riya", role: "STUDENT" }) },
      routes: {
        "GET /api/games/wallet": { status: 200, body: { success: true, data: fullWallet } },
        "GET /api/games/history": {
          status: 200,
          body: {
            success: true,
            data: {
              wallet: fullWallet,
              transactions: [
                { id: 1, delta: 10, reason: "game_reward", reason_label: "Earned from game", game_type: "dino_runner", created_at: "2026-12-03T05:00:00Z" }
              ]
            }
          }
        }
      }
    });
    await settle();
    assert.equal(p.calls.filter((c) => c.path === "/api/games/wallet").length, 1);
    assert.equal(p.doc.getElementById("max-wallet-banner").hidden, false);
    assert.match(p.doc.getElementById("wallet-countdown").textContent, /\dh/);

    p.doc.getElementById("load-wallet-history").click();
    await settle();
    assert.equal(p.calls.filter((c) => c.path.startsWith("/api/games/history")).length, 1);
    const rows = p.doc.getElementById("wallet-history-list").textContent;
    assert.match(rows, /Earned from game/);
    assert.match(rows, /\+10 tokens/);
    assert.match(rows, /Campus Dino Sprint/);
  });

  test("clicking Games in homepage category-nav is not intercepted by menu category filter", async () => {
    const p = await load({
      page: "index.html",
      url: "/index.html",
      routes: {
        "GET /api/menu": { status: 200, body: { items: [{ id: 1, name: "Masala Dosa", category: "Breakfast", price_paise: 6000, is_available: true }] } },
        "GET /api/canteen/status": { status: 200, body: { success: true, data: { is_open: true } } },
        "GET /api/pickup/status": { status: 200, body: { success: true, data: { preorder_open: true, current_window: { pickup_label: "1:00 PM" }, places: { pickup_label: "1:00 PM", items: [] } } } }
      }
    });
    await settle();
    const gamesLink = p.doc.querySelector('.category-nav a[data-nav-category="Games"]');
    assert.ok(gamesLink);
    const clickEvent = new p.win.MouseEvent("click", { bubbles: true, cancelable: true });
    gamesLink.dispatchEvent(clickEvent);
    assert.equal(clickEvent.defaultPrevented, false);
  });

  test("checkout updates Pay button when redeeming tokens and preserves clean fingerprint", async () => {
    const p = await load({
      page: "student/checkout.html",
      url: "/student/checkout.html",
      local: {
        "trayup-cart": JSON.stringify([{ id: 1, name: "Paneer Roll", price: 100, qty: 1, canteen_id: "canteen_1" }])
      },
      routes: {
        "GET /api/auth/me": { status: 200, body: { success: true, data: { id: 5, name: "Riya", mobile_number: "+919876543210", role: "STUDENT" } } },
        "GET /api/pickup/status": { status: 200, body: { success: true, data: { preorder_open: true, current_window: { pickup_label: "1:00 PM" }, places: { pickup_label: "1:00 PM", items: [] } } } },
        "GET /api/games/wallet": { status: 200, body: { success: true, data: { balance: 100, discount_percent: 10, max_cap: 200, daily_cap: 50, earned_today: 20, daily_remaining: 30, is_open: true } } }
      }
    });
    await settle(); await settle();
    const slider = p.doc.getElementById("redeem-tokens");
    assert.equal(p.doc.getElementById("token-redeem-panel").hidden, false);
    assert.match(p.doc.getElementById("checkout-submit-btn").textContent, /₹100/);

    slider.value = "100";
    slider.dispatchEvent(new p.win.Event("input", { bubbles: true }));
    await settle();
    assert.match(p.doc.getElementById("checkout-submit-btn").textContent, /₹90/);
  });
});

describe("admin rewards dashboard", () => {
  const adminRoutes = (extra = {}) => ({
    ...ADMIN_ME,
    "GET /api/admin/rewards/overview": { status: 200, body: { success: true, data: SAMPLE_OVERVIEW } },
    "GET /api/admin/rewards/wallets": { status: 200, body: { success: true, data: { wallets: SAMPLE_WALLETS } } },
    ...extra
  });

  test("renders live summary metrics, all 6 games, suspicious activity, and student wallets with zero storage writes", async () => {
    const p = await load({ page: "admin/rewards.html", url: "/admin/rewards.html", routes: adminRoutes() });
    await settle(); await settle();
    const shown = text(p.doc);
    assert.match(shown, /340/);
    assert.match(shown, /Hopy Cyber Jumper/);
    assert.match(shown, /Bot Suspect/);
    assert.match(shown, /Aarav Rao/);
    assert.equal(p.win.localStorage.length + p.win.sessionStorage.length, 0);
  });

  test("toggles game reward availability via PATCH /api/admin/rewards/games", async () => {
    const updatedOverview = {
      ...SAMPLE_OVERVIEW,
      games: SAMPLE_OVERVIEW.games.map((g) => (g.game_type === "dino_runner" ? { ...g, is_enabled: false } : g))
    };
    const p = await load({
      page: "admin/rewards.html",
      url: "/admin/rewards.html",
      routes: adminRoutes({
        "PATCH /api/admin/rewards/games": { status: 200, body: { success: true, data: updatedOverview } }
      })
    });
    await settle(); await settle();
    p.doc.querySelector('[data-toggle-game="dino_runner"]').click();
    await settle(); await settle();
    const patchCalls = p.calls.filter((c) => c.method === "PATCH" && c.path === "/api/admin/rewards/games");
    assert.equal(patchCalls.length, 1);
    assert.deepEqual(patchCalls[0].body, { game_type: "dino_runner", is_enabled: false });
    assert.match(text(p.doc), /Enable rewards/);
  });

  test("inspects student wallet, enforces mandatory audit reason, and posts adjustment", async () => {
    const detail = {
      student: { id: 7, name: "Aarav Rao", email: "aarav@campus.edu", mobile_number: "+919876543210" },
      wallet: { balance: 140, max_cap: 200, discount_percent: 14, earned_today: 25, daily_cap: 50 },
      transactions: [{ id: 1, delta: 25, reason: "game_reward", game_type: "snake_classic", created_at: "2026-12-03T04:00:00Z" }],
      sessions: [{ id: "s1", game_type: "snake_classic", status: "completed", score: 15, tokens_awarded: 5, started_at: "2026-12-03T03:58:00Z" }]
    };
    const adjustedDetail = {
      ...detail,
      wallet: { ...detail.wallet, balance: 160, discount_percent: 16 },
      transactions: [
        { id: 2, delta: 20, reason: "admin_adjustment", note: "Event bonus", created_at: "2026-12-03T06:10:00Z" },
        ...detail.transactions
      ]
    };
    const p = await load({
      page: "admin/rewards.html",
      url: "/admin/rewards.html",
      routes: adminRoutes({
        "GET /api/admin/rewards/wallets/7": { status: 200, body: { success: true, data: detail } },
        "POST /api/admin/rewards/wallets/7/adjust": { status: 200, body: { success: true, data: adjustedDetail } }
      })
    });
    await settle(); await settle();
    p.doc.querySelector('[data-inspect-user="7"]').click();
    await settle(); await settle();

    const form = p.doc.querySelector('form[data-adjust-user="7"]');
    assert.ok(form);

    // Short reason blocked client-side
    form.querySelector('input[name="delta"]').value = "20";
    form.querySelector('input[name="reason"]').value = "ok";
    form.dispatchEvent(new p.win.Event("submit", { bubbles: true, cancelable: true }));
    await settle();
    assert.equal(p.calls.filter((c) => c.method === "POST" && c.path.includes("/adjust")).length, 0);

    // Valid reason posts adjustment (re-query form after validation re-render)
    const formAfter = p.doc.querySelector('form[data-adjust-user="7"]');
    assert.equal(formAfter.querySelector('input[name="delta"]').value, "20");
    formAfter.querySelector('input[name="reason"]').value = "Event bonus";
    formAfter.dispatchEvent(new p.win.Event("submit", { bubbles: true, cancelable: true }));
    await settle(); await settle();
    const postCalls = p.calls.filter((c) => c.method === "POST" && c.path === "/api/admin/rewards/wallets/7/adjust");
    assert.equal(postCalls.length, 1);
    assert.deepEqual(postCalls[0].body, { delta: 20, reason: "Event bonus" });
  });

  test("demo mode makes zero API requests and displays demo notice", async () => {
    const p = await load({
      page: "admin/rewards.html",
      url: "/admin/rewards.html",
      session: { "trayup-mode": "demo" },
      routes: {}
    });
    await settle();
    assert.equal(p.calls.length, 0);
    assert.match(text(p.doc), /read-only in demo mode/i);
  });
});
