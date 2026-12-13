/**
 * Zone routes in front of the Pages site.
 *
 * - `www.rickyzhang.me/*` redirects permanently to the apex, path and query
 *   kept.
 * - `rickyzhang.me/_v/*` serves Umami Cloud from our own origin, as Umami's
 *   "Bypass ad blockers" guide describes: `/_v/s.js` is the tracker, and the
 *   tracker (with `data-host-url` set to `/_v`) posts to `/_v/api/send`, which
 *   is forwarded to the Cloud gateway with the visitor's IP and user agent so
 *   location and visitor counts stay right.
 */

const APEX = "https://rickyzhang.me";
const PREFIX = "/_v";
const TRACKER_URL = "https://cloud.umami.is/script.js";
const COLLECT_URL = "https://gateway.umami.is/api/send";
const TRACKER_MAX_AGE = 60 * 60 * 24;

interface WaitUntil {
  waitUntil: (promise: Promise<unknown>) => void;
}

const notFound = () => new Response("Not found", { status: 404 });

async function serveTracker(request: Request, ctx: WaitUntil) {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(new URL(request.url).toString(), { method: "GET" });
  const cached = await cache.match(key);
  if (cached) {
    return cached;
  }
  const upstream = await fetch(TRACKER_URL);
  if (!upstream.ok) {
    return new Response("Tracker unavailable", { status: 502 });
  }
  const response = new Response(upstream.body, {
    headers: {
      "Cache-Control": `public, max-age=${TRACKER_MAX_AGE}`,
      "Content-Type": "application/javascript; charset=utf-8",
    },
  });
  ctx.waitUntil(cache.put(key, response.clone()));
  return response;
}

async function forwardCollect(request: Request) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const headers = new Headers({
    "Content-Type": "application/json",
    "User-Agent": request.headers.get("User-Agent") ?? "",
    "X-Forwarded-For": request.headers.get("CF-Connecting-IP") ?? "",
  });
  for (const name of ["x-umami-cache", "x-umami-website-id"]) {
    const value = request.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }
  const upstream = await fetch(COLLECT_URL, {
    body: await request.text(),
    headers,
    method: "POST",
  });
  return new Response(upstream.body, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type":
        upstream.headers.get("Content-Type") ?? "application/json",
    },
    status: upstream.status,
  });
}

export default {
  fetch(request: Request, _env: unknown, ctx: WaitUntil) {
    const url = new URL(request.url);
    if (url.hostname === "www.rickyzhang.me") {
      return Response.redirect(`${APEX}${url.pathname}${url.search}`, 301);
    }
    if (url.pathname === `${PREFIX}/s.js`) {
      return serveTracker(request, ctx);
    }
    if (url.pathname === `${PREFIX}/api/send`) {
      return forwardCollect(request);
    }
    return notFound();
  },
};
