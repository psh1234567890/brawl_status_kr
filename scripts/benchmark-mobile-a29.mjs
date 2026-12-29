// Start two local Next production builds on loopback. No real player or analytics requests.
// node scripts/benchmark-mobile-a29.mjs <baseline-port> <candidate-port> [pairs]
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";

const [before, after, pairs = 8] = process.argv.slice(2).map(Number);
assert([before, after].every(n => Number.isInteger(n) && n > 1024 && n < 65536) && before !== after);
assert(Number.isInteger(pairs) && pairs > 0 && pairs <= 50);
const host = "127.0.0.1";
const history = { totalTrackedGames: 0, trackedDays: 0, totalTrophyDelta: 0, daily: [], topModes: [], topMaps: [] };
const stats = { totalGames: 0, brawlers: [] };
const now = Date.now();
const rotation = { active: [{ slotId: 2, mapId: 15000010, mode: "brawlBall", map: "Triple Dribble",
  startTime: new Date(now - 60000).toISOString(), endTime: new Date(now + 3600000).toISOString() }],
  upcoming: [], fetchedAt: new Date(now).toISOString() };

async function measure(browser, port) {
  const counts = {};
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const proxy = createServer(async (req, res) => {
    const path = new URL(req.url, "http://" + host).pathname;
    if (!path.startsWith("/api/")) {
      const upstream = request({ host, port, path: req.url, method: req.method, headers: req.headers }, reply => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      });
      upstream.on("error", () => res.destroy());
      req.pipe(upstream);
      return;
    }
    req.resume();
    const id = counts[path] = (counts[path] ?? 0) + 1;
    let data = {};
    if (path === "/api/events") data = rotation;
    if (path === "/api/account") data = { state: "guest" };
    if (path === "/api/player") {
      await wait(100);
      data = { tag: "#PYLQ", name: "Test Player " + id, trophies: 12345, highestTrophies: 13000,
        expLevel: 50, "3vs3Victories": 100, soloVictories: 20, duoVictories: 30, brawlers: [] };
    }
    if (path === "/api/player/matches") {
      await gate;
      data = { items: [], storageStatus: "saved", snapshot: id };
    }
    if (path === "/api/player/summary") data = { stats, history };
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
  });
  proxy.listen(0, host);
  await once(proxy, "listening");
  const origin = "http://" + host + ":" + proxy.address().port;
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 360, height: 800 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block" });
  try {
    await context.addCookies([{ name: "brawl-locale", value: "ko", url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.route(url => url.origin !== origin && /^https?:/.test(url.protocol), route => route.abort());
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    const local = new Set();
    let bytes = 0, requests = 0;
    cdp.on("Network.requestWillBeSent", e => {
      if (e.request.url.startsWith(origin + "/")) { local.add(e.requestId); requests++; }
    });
    cdp.on("Network.loadingFinished", e => { if (local.has(e.requestId)) bytes += e.encodedDataLength; });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", r => { if (r.url().startsWith(origin + "/") && r.status() >= 400) errors.push(r.status()); });
    await page.goto(origin);
    await expect.poll(() => counts["/api/events"]).toBe(1);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    await wait(250);
    const nav = await page.evaluate(() => {
      const entry = performance.getEntriesByType("navigation")[0];
      return { ttfb: entry.responseStart, load: entry.loadEventEnd };
    });
    const home = { ...nav, bytes, requests };
    const times = [];
    for (let index = 1; index <= 3; index++) {
      await page.getByRole("textbox", { name: "플레이어 태그" }).fill(index === 2 ? "#pylq" : "PYLQ");
      const start = performance.now();
      await page.getByRole("button", { name: "검색", exact: true }).click();
      await page.getByRole("heading", { level: 1, name: "Test Player " + index }).waitFor();
      times.push(Math.round(performance.now() - start));
      if (index === 1) await expect.poll(() => counts["/api/player/matches"]).toBe(1);
      if (index === 2) release();
      if (index > 1) await expect.poll(() => counts["/api/player/summary"]).toBe(index - 1);
    }
    await wait(350);
    assert.deepEqual(errors, []);
    assert.equal(counts["/api/player"], 3);
    const core = ["/api/events", "/api/player", "/api/player/matches", "/api/player/summary"]
      .reduce((sum, path) => sum + counts[path], 0);
    return { home, bytes, requests, core, counts, times };
  } finally {
    release();
    await context.close();
    proxy.close();
    proxy.closeAllConnections();
  }
}

const browser = await chromium.launch();
try {
  for (let i = 0; i <= pairs; i++) {
    for (const port of (i % 2 ? [after, before] : [before, after])) {
      const sample = await measure(browser, port);
      if (i > 0) console.log(JSON.stringify({ i, build: port === before ? "before" : "after", ...sample }));
    }
  }
} finally {
  await browser.close();
}
