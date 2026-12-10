/**
 * Cloudflare Pages Function: proxies /api/* to the Google Cloud Run Flask backend.
 * Set BACKEND_ORIGIN in Cloudflare Pages -> Settings -> Environment variables
 * (e.g. https://trayup-api-xxxx-el.a.run.app).
 */
export async function onRequest(context) {
  const backend = (context.env && context.env.BACKEND_ORIGIN) || "";
  if (!backend) {
    return new Response(
      JSON.stringify({
        success: false,
        message: "BACKEND_ORIGIN is not configured in Cloudflare Pages environment variables.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  const url = new URL(context.request.url);
  const targetUrl = backend.replace(/\/+$/, "") + url.pathname + url.search;

  const headers = new Headers(context.request.headers);
  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", "https");

  const init = {
    method: context.request.method,
    headers,
    redirect: "manual",
  };
  if (!["GET", "HEAD"].includes(context.request.method)) {
    init.body = context.request.body;
  }

  const resp = await fetch(targetUrl, init);
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: resp.headers,
  });
}
