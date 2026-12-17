import assert from "node:assert/strict";
import { test } from "vitest";

// Offline acceptance criteria for the proposed edge rule. These tests check
// our contract, they do not emulate Cloudflare's network or Ruleset Engine.
function shareable(request, response) {
  const { hostname, pathname, search } = new URL(request.url);
  const cacheControl = response.headers.get("Cache-Control") ?? "";
  return ["www.brawl-o1.site", "brawl-o1.site"].includes(hostname) &&
    request.method === "GET" && search === "" &&
    pathname.startsWith("/_next/static/") && /\.(js|css|woff2)$/.test(pathname) &&
    !["Cookie", "Authorization", "RSC", "Next-Router-State-Tree", "Range"]
      .some(header => request.headers.has(header)) &&
    response.status === 200 && !response.headers.has("Set-Cookie") &&
    !response.headers.has("Vary") &&
    /(?:^|,\s*)public(?:,|$)/i.test(cacheControl) &&
    /(?:^|,\s*)immutable(?:,|$)/i.test(cacheControl) &&
    /(?:^|,\s*)max-age=[1-9][0-9]*(?:,|$)/i.test(cacheControl) &&
    !/(?:^|,\s*)(?:private|no-store|no-cache)\b/i.test(cacheControl);
}

const host = "https://www.brawl-o1.site";
const asset = host + "/_next/static/chunks/synthetic.js";
const immutable = new Response("", { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });

test("ordinary immutable Next asset and no other resource are eligible", () => {
  assert.equal(shareable(new Request(asset), immutable), true);
  for (const suffix of ["/", "/privacy", "/api/events", "/api/meta", "/api/player/summary", "/api/community/images/a"]) {
    assert.equal(shareable(new Request(host + suffix), immutable), false);
  }
  for (const headers of [{ RSC: "1" }, { Range: "bytes=0-8" }, { Authorization: "fixture" }, { Cookie: "brawl-locale=ko" }]) {
    assert.equal(shareable(new Request(asset, { headers }), immutable), false);
  }
  assert.equal(shareable(new Request(asset + "?variant=x"), immutable), false);
  assert.equal(shareable(new Request(asset, { method: "POST" }), immutable), false);
  assert.equal(shareable(new Request(asset), new Response("", { status: 404, headers: immutable.headers })), false);
  assert.equal(shareable(new Request(asset), new Response("", { headers: { Vary: "RSC", "Cache-Control": immutable.headers.get("Cache-Control") } })), false);
});

test("two synthetic sessions and guest cannot seed a shared cache with private responses", () => {
  for (const headers of [{ Cookie: "fixture=A" }, { Cookie: "fixture=B" }, {}]) {
    for (const path of ["/account", "/admin/usage", "/api/auth/callback/google", "/api/account", "/api/community/images/private"]) {
      assert.equal(shareable(new Request(host + path, { headers }), immutable), false);
    }
  }
  for (const cacheControl of ["private, no-store", "public, max-age=31536000, immutable, no-cache"]) {
    assert.equal(shareable(new Request(asset), new Response("", { headers: { "Cache-Control": cacheControl } })), false);
  }
  assert.equal(shareable(new Request(asset), new Response("", { headers: {
    "Cache-Control": immutable.headers.get("Cache-Control"), "Set-Cookie": "fixture=A",
  } })), false);
});
