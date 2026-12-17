import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const [baselineDirectory, candidateDirectory, beforeUrl, afterUrl] = process.argv.slice(2);
if (!baselineDirectory || !candidateDirectory || !beforeUrl || !afterUrl) {
  throw new Error("Pass baseline and candidate Next build directories followed by their two loopback origins.");
}
for (const url of [beforeUrl, afterUrl].map(value => new URL(value))) {
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Use only explicit local fixture origins.");
  }
}

function measureBuild(root) {
  return Object.fromEntries(["index", "en", "ja", "pt-br", "es", "tr", "de", "fr", "it", "ru", "meta"].map(route => {
    const html = readFileSync(join(root, ".next", "server", "app", route + ".html"), "utf8");
    const files = new Set([...html.matchAll(/src="\/_next\/(static\/chunks\/[^"?]+\.js)"/g)].map(match => match[1]));
    const buffers = [...files].map(file => readFileSync(join(root, ".next", file)));
    return [route, {
      scripts: files.size,
      bytes: buffers.reduce((sum, file) => sum + file.length, 0),
      gzip: buffers.reduce((sum, file) => sum + gzipSync(file).length, 0),
      htmlGzip: gzipSync(html).length,
    }];
  }));
}

const stats = { totalGames: 0, brawlers: [] };
const history = { totalTrackedGames: 0, trackedDays: 0, totalTrophyDelta: 0, daily: [], topModes: [], topMaps: [] };
const tag = "9C82J8YPP";
const profile = {
  tag: "#" + tag, name: "Benchmark Player", trophies: 1250, highestTrophies: 1280, expLevel: 12,
  "3vs3Victories": 20, soloVictories: 2, duoVictories: 3, brawlers: [],
};

function distribution(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a,b) => a-b);
  const middle = sorted.length >> 1;
  const p50 = sorted.length % 2 ? sorted[middle] : (sorted[middle-1] + sorted[middle]) / 2;
  return { n: values.length, mean: values.reduce((a,b) => a+b)/values.length, p50, p95: sorted[Math.ceil(values.length*0.95)-1] };
}

async function browse(browser, origin, scenario) {
  const context = await browser.newContext({ locale: "ko-KR", viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    const calls = [];
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (!/^\/api\/player(?:\/|$)/.test(url.pathname)) {
        return url.pathname === "/api/events"
          ? route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } })
          : route.fulfill({ status: 204 });
      }
      const entry = { path: url.pathname, ended: 0, status: 200 };
      calls.push(entry);
      await delay(url.pathname === "/api/player/matches" ? 45 : 20);
      if (url.searchParams.get("tag") !== tag) {
        entry.status = 400;
        await route.fulfill({ status: 400, json: { error: "올바른 플레이어 태그가 필요합니다." } });
      } else {
        const fixtures = {
          "/api/player": profile,
          "/api/player/matches": { items: [], storageStatus: scenario === "save-failure" ? "unavailable" : "saved" },
          "/api/player/db-stats": stats,
          "/api/player/history": history,
          "/api/player/summary": { stats, history },
        };
        await route.fulfill({ json: fixtures[url.pathname] ?? {} });
      }
      entry.ended = performance.now();
    });
    const startHome = performance.now();
    await page.goto(origin, { waitUntil: "load" });
    const homeMs = performance.now() - startHome;
    const homeTransfer = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource");
      const scripts = entries.filter(entry => entry.initiatorType === "script");
      return {
        scriptBytes: scripts.reduce((sum, entry) => sum + entry.transferSize, 0),
        resourceCount: entries.length,
      };
    });
    if (scenario === "home") return { homeMs, ...homeTransfer };
    async function search(invalid) {
      calls.length = 0;
      await page.getByRole("textbox", { name: "플레이어 태그" }).fill(invalid ? "INVALID" : tag);
      const started = performance.now();
      const summaryResponse = invalid ? null : page.waitForResponse(
        r => /\/api\/player\/(history|summary)\?/.test(r.url()), { timeout: 5_000 },
      );
      await page.getByRole("button", { name: "검색", exact: true }).click();
      let profileMs = null;
      if (invalid) {
        await page.getByText(/태그 형식을 확인해|올바른 플레이어 태그가 필요/).first().waitFor();
      } else {
        await page.getByRole("heading", { name: profile.name, exact: true }).waitFor();
        profileMs = performance.now() - started;
        await summaryResponse;
      }
      const battle = calls.find(result => result.path.endsWith("/matches"));
      return { requests: calls.length, errors: calls.filter(result => result.status >= 400).length, profileMs,
        battleMs: battle?.ended ? battle.ended - started : null, doneMs: performance.now() - started };
    }
    if (scenario === "repeat") await search(false);
    return await search(scenario === "invalid");
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  const builds = { baseline: measureBuild(baselineDirectory), candidate: measureBuild(candidateDirectory) };
  const samples = { baseline: {}, candidate: {} };
  for (const scenario of ["home", "normal", "repeat", "invalid", "save-failure"]) {
    const rows = { baseline: [], candidate: [] };
    for (let i = -1; i < 30; i++) {
      for (const key of i % 2 ? ["baseline", "candidate"] : ["candidate", "baseline"]) {
        const row = await browse(browser, new URL(key === "baseline" ? beforeUrl : afterUrl).origin, scenario);
        if (i >= 0) rows[key].push(row);
        else samples[key][scenario] = { warmup: row };
      }
    }
    for (const key of ["baseline", "candidate"]) {
      samples[key][scenario].measured = Object.fromEntries(Object.keys(rows[key][0]).map(metric =>
        [metric, distribution(rows[key].map(row => row[metric]).filter(value => value !== null))]));
    }
  }
  console.log(JSON.stringify({ node: process.version, chromium: browser.version(), builds, samples }, null, 2));
} finally { await browser.close(); }
