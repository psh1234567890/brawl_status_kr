// Run against a local production build. No credentials or remote browsers.
import { chromium, devices } from "@playwright/test";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const port = 3127;
const origin = "http://127.0.0.1:" + port;
const sitemap = readFileSync(".next/server/app/sitemap.xml.body", "utf8");
const paths = Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), m => new URL(m[1]).pathname);
const detail = paths.filter(p => /\/(brawlers|maps|gamemodes)\/\d+$/.test(p));
const samples = ["brawlers", "maps", "gamemodes"].flatMap(kind => {
  const path = detail.find(p => p.startsWith("/" + kind + "/"));
  assert(path, "Missing " + kind);
  return [path, "/en" + path, "/ja" + path];
});
const manifest = JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8"));
const generated = detail.filter(p => manifest.routes[p]);
const stats = { details: detail.length, generated: generated.length, samples };
if (generated.length) {
  assert.equal(generated.length, detail.length, "Only part of the sitemap was built");
  for (const path of generated) {
    const ttl = path.includes("/brawlers/") ? 86400 : 21600;
    assert.equal(manifest.routes[path].initialRevalidateSeconds, ttl, path);
  }
}
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
  { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    assert(server.exitCode === null, "Server exited");
    if (await fetch(origin + "/robots.txt").then(r => r.ok).catch(() => false)) break;
    await delay(100);
  }
  const ms = [];
  const headers = new Set();
  for (let i = 0; i <= 6; i++) {
    for (const path of samples) {
      const start = performance.now();
      const response = await fetch(origin + path, { redirect: "manual", headers: { cookie: "brawl-locale=ko" } });
      const html = await response.text();
      const elapsed = performance.now() - start;
      assert.equal(response.status, 200, path);
      assert(html.includes("<h1") && html.includes('rel="canonical" href="https://www.brawl-o1.site' + path + '"'), path);
      headers.add(response.headers.get("x-nextjs-cache"));
      if (i) ms.push(elapsed);
    }
  }
  ms.sort((a, b) => a - b);
  stats.http = { n: ms.length, p50: ms[Math.ceil(ms.length * .5)-1], p90: ms[Math.ceil(ms.length * .9)-1], cache: [...headers] };
  browser = await chromium.launch();
  stats.views = {};
  for (const path of ["/", "/ja/brawlers", "/maps", "/minigames", samples[0], "/events"]) {
    const page = await browser.newPage({ ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } });
    await page.context().addCookies([{ name: "brawl-locale", value: "ko", url: origin }]);
    const rsc = new Set();
    let n = 0;
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/account") return route.fulfill({ json: { state: "guest", syncEnabled: false } });
      if (url.pathname === "/api/events") return route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } });
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
      if (route.request().headers().rsc === "1") { n++; rsc.add(url.pathname); }
      return route.continue();
    });
    await page.goto(origin + path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    const js = await page.evaluate(() => performance.getEntriesByType("resource")
      .filter(r => r.name.includes("/_next/") && r.name.includes(".js"))
      .reduce((sum, r) => sum + r.encodedBodySize, 0));
    stats.views[path] = { rsc: n, routes: rsc.size, js };
    if (path === "/maps") {
      // The first page has 48 entries. The sitemap covers the 80 most recent.
      const links = page.locator('main article a[href^="/maps/"]');
      await page.locator("main button").last().click();
      await links.nth(80).waitFor({ state: "attached", timeout: 5000 });
      const extra = await links.nth(80).getAttribute("href");
      assert(extra && !detail.includes(extra));
      const response = await fetch(origin + extra);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /<meta name="robots"[^>]*noindex/);
      stats.unlistedMap = extra;
    }
    await page.close();
  }
  console.log(JSON.stringify(stats, null, 2));
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) {
    const closed = once(server, "exit");
    server.kill();
    await closed;
  }
}
