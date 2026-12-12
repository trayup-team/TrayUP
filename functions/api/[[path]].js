/* Cloudflare Pages Function: proxies /api/* to Render and edge-caches public read routes. */
const RENDER_ORIGIN = "https://trayup.onrender.com";

function getCacheTtlSeconds(pathname) {
  if (
    pathname === "/api/menu" ||
    pathname === "/api/menu/popular" ||
    /^\/api\/menu\/\d+$/.test(pathname)
  ) {
    return 30;
  }
  if (pathname === "/api/canteen/status") {
    return 10;
  }
  if (pathname === "/api/canteen/geofence") {
    return 60;
  }
  return 0;
}

export async function onRequest(context) {
  const { request } = context;
  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, RENDER_ORIGIN);
  const isGet = request.method === "GET";
  const cacheTtl = isGet ? getCacheTtlSeconds(incomingUrl.pathname) : 0;

  const cache = caches.default;
  const cacheKey = new Request(targetUrl.toString(), { method: "GET" });
  if (cacheTtl > 0) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const headers = new Headers(request.headers);
  const clientIp = request.headers.get("CF-Connecting-IP");
  if (clientIp) {
    headers.set("X-Forwarded-For", clientIp);
  } else {
    headers.delete("X-Forwarded-For");
  }
  headers.set("X-Forwarded-Host", incomingUrl.host);
  headers.set("X-Forwarded-Proto", "https");
  headers.delete("host");

  const upstream = await fetch(targetUrl.toString(), {
    method: request.method,
    headers,
    body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
    redirect: "manual",
  });

  const respHeaders = new Headers(upstream.headers);

  if (cacheTtl > 0 && upstream.status === 200) {
    respHeaders.delete("set-cookie");
    respHeaders.set("Cache-Control", `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}`);
    const response = new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}
