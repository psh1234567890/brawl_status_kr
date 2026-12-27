import { expect, test, type Page, type Route } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityGrowthMessages } from "../src/i18n/communityGrowthMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { getComponentMessages } from "../src/i18n/componentMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k13.test";
let script: string;
let css: string;

test.beforeAll(async () => {
  const bundled = await build({ entryPoints: ["e2e/fixtures/community-growth-ui.tsx"], bundle: true,
    jsx: "automatic", outdir: "unused-k13-fixture", write: false, define: { "process.env": "{}" } });
  script = bundled.outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = bundled.outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, { locale = "en", state = "", theme = "light", width = 390 }: {
  locale?: Locale; state?: string; theme?: string; width?: number;
} = {}) {
  await page.setViewportSize({ width, height: 860 });
  await page.route(origin + "/script.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route(origin + "/styles.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:1rem system-ui;background:var(--background,#f5f2fa)}main{max-width:900px;margin:auto}nav{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}</style><link rel="stylesheet" href="/styles.css"><main id="root"></main><script defer src="/script.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale + "&theme=" + theme + "&state=" + state);
}

function mockRead(page: Page, handler: (route: Route, query: URLSearchParams) => Promise<void>) {
  return page.route(origin + "/fixture-growth?*", route => handler(route, new URL(route.request().url()).searchParams));
}

test("community activity displays earned titles, achievements and badges separately from battles", async ({ page }) => {
  await open(page, { state: "mentor" });
  const activity = page.getByRole("region", { name: "Community activity" });
  await expect(activity.getByText("Level 5")).toBeVisible();
  await expect(activity.getByText("Mentor")).toBeVisible();
  await expect(activity.getByRole("progressbar")).toHaveAttribute("value", "200");
  await expect(activity.getByRole("progressbar")).toHaveAttribute("max", "250");
  for (const label of ["First approved activity", "Seven active days", "Approved guide", "Guide author", "Moderator"]) {
    await expect(activity.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(activity.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Battle growth" }).getByText(/10 points/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Battle growth" }).getByText(/Friendly battles/)).toBeVisible();
});

test("the chart, comparison and ranks preserve zero, missing results, signs and ties", async ({ page }) => {
  await open(page, { width: 360 });
  const chart = page.getByRole("figure", { name: "Trophy change by period" });
  const rows = chart.getByRole("listitem");
  await expect(rows).toHaveCount(14);
  await expect(rows.nth(0).getByText("-12", { exact: true })).toBeVisible();
  await expect(rows.nth(0).locator("[data-direction=negative]")).toBeVisible();
  await expect(rows.nth(1).getByText("0", { exact: true })).toBeVisible();
  await expect(rows.nth(1).locator("[data-direction=zero]")).toBeVisible();
  await expect(rows.nth(2).getByText("Unavailable")).toBeVisible();
  await expect(rows.nth(7).getByText("+24", { exact: true })).toBeVisible();
  await expect(rows.first().locator("time")).toHaveAttribute("datetime", "2026-12-21");
  await expect(rows.last().locator("time")).toHaveAttribute("datetime", "2027-01-03");

  const comparison = page.getByRole("region", { name: "Win rate comparison" });
  for (const label of ["40%", "60%", "+20 pp", "Unknown results 1", "Missing trophy changes 1"]) {
    await expect(comparison.getByText(label, { exact: label.includes("%") || label.endsWith("pp") })).toBeVisible();
  }
  await expect(comparison.getByText(/Jan 3, 2027/)).toBeVisible();
  await expect(comparison.getByText(/Jan 4/)).toHaveCount(0);
  const brawlers = page.getByRole("region", { name: "Recent results by brawler" });
  await expect(brawlers.getByText("Rank 1", { exact: true })).toHaveCount(2);
  await expect(brawlers.getByText("Rank 2", { exact: true })).toHaveCount(0);
  await expect(brawlers.getByText("Rank 3")).toBeVisible();
  const short = brawlers.getByRole("listitem").filter({ hasText: "A very long synthetic brawler name" });
  await expect(short.getByText("Rank Unavailable")).toBeVisible();
  await expect(short.getByText(/Unknown results 1/)).toBeVisible();
  await expect(page.getByText(/at least 5 known results/)).toBeVisible();
});

test("daily, weekly and monthly controls retain focus and use the response's period boundaries", async ({ page }) => {
  await open(page);
  const queries: string[] = [];
  await mockRead(page, async (route, query) => {
    queries.push(query.get("period") ?? "");
    await route.fulfill({ status: 200 });
  });
  const periods = page.getByRole("combobox", { name: "Period", exact: true });
  await expect(periods).toHaveValue("day");
  await page.keyboard.press("Tab");
  await expect(periods).toBeFocused();
  await periods.selectOption("week");
  const chart = page.getByRole("figure", { name: "Trophy change by period" });
  await expect(chart.getByRole("listitem")).toHaveCount(8);
  await expect(chart.locator("time").first()).toHaveAttribute("datetime", "2026-12-07");
  await expect(chart.locator("time").first()).toContainText(/13/);
  await expect(periods).toBeFocused();
  await periods.selectOption("month");
  await expect(chart.getByRole("listitem")).toHaveCount(6);
  await expect(chart.locator("time").last()).toHaveAttribute("datetime", "2026-12");
  await expect(chart.locator("time").last()).toHaveText("Dec 2026");
  await expect(periods).toBeFocused();
  expect(queries).toEqual(["week", "month"]);
});

test("an unset tag and a complete period with zero battles have distinct empty states", async ({ page }) => {
  await open(page, { state: "no-tag" });
  await expect(page.getByText("Set a default player tag to see recorded battles.")).toBeVisible();
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByText("Newcomer")).toBeVisible();
  await expect(page.getByText("No achievements yet.")).toBeVisible();
  await expect(page.getByText("Badges")).toHaveCount(0);
  await open(page, { state: "empty" });
  await expect(page.getByText("No recorded battles in this period.")).toBeVisible();
  const chart = page.getByRole("figure", { name: "Trophy change by period" });
  await expect(chart.getByText("Unavailable", { exact: true })).toHaveCount(14);
  await expect(chart.locator("[data-direction=zero]")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Win rate comparison" })).toHaveCount(0);
});

test("recoverable failures offer keyboard retry and permission errors hide private information", async ({ page }) => {
  await open(page);
  let reply = { status: 503, error: "COMMUNITY_UNAVAILABLE" };
  await mockRead(page, async route => {
    await route.fulfill({ status: reply.status, json: { error: reply.error } });
  });
  const period = page.getByRole("combobox", { name: "Period", exact: true });
  await period.selectOption("week");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("region", { name: "Community activity" })).toHaveCount(0);
  reply = { status: 200, error: "" };
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Level 2")).toBeVisible();
  for (const error of [
    { status: 429, error: "RATE_LIMITED" }, { status: 401, error: "LOGIN_REQUIRED" },
    { status: 403, error: "ACCOUNT_MISMATCH" }, { status: 428, error: "ONBOARDING_REQUIRED" },
    { status: 404, error: "NOT_FOUND" },
  ]) {
    reply = error;
    await period.selectOption(await period.inputValue() === "week" ? "month" : "week");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("region", { name: "Community activity" })).toHaveCount(0);
    await expect(page.getByRole("figure")).toHaveCount(0);
    await expect(retry).toHaveCount(error.status === 429 ? 1 : 0);
  }
});

test("account switches and late responses cannot render a previous report", async ({ page }) => {
  await open(page);
  let releaseWeek = () => {};
  let releaseOld = () => {};
  const week = new Promise<void>(resolve => { releaseWeek = resolve; });
  const old = new Promise<void>(resolve => { releaseOld = resolve; });
  await mockRead(page, async (route, query) => {
    if (query.get("scope") === "2") {
      await route.fulfill({ headers: { "X-Fixture-State": "empty" } });
    } else if (query.get("period") === "week") {
      await week;
      await route.fulfill({ status: 200 });
    } else {
      await old;
      await route.fulfill({ headers: { "X-Fixture-State": "mentor" } });
    }
  });
  const period = page.getByRole("combobox", { name: "Period", exact: true });
  const loading = getCommunityMessages("en").loading;
  await period.selectOption("week");
  await expect(page.getByRole("status")).toHaveText(loading);
  await expect(page.getByText("Level 2")).toHaveCount(0);
  await period.selectOption("month");
  releaseWeek();
  await expect(page.locator("html")).toHaveAttribute("data-fixture-result", "week-1");
  await expect(page.getByRole("figure")).toHaveCount(0);
  await page.getByRole("button", { name: "Switch fixture account" }).click();
  releaseOld();
  await expect(page.locator("html")).toHaveAttribute("data-fixture-result", "month-1");
  await expect(page.getByText("Level 5")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText(loading);
  await page.getByRole("button", { name: "Load fixture account" }).click();
  await expect(page.getByText("Level 1")).toBeVisible();
  await expect(page.getByRole("figure").getByRole("listitem")).toHaveCount(6);
});

test("all ten translations fit three widths in both themes including enlarged mobile text", async ({ page }) => {
  test.setTimeout(60_000);
  for (const locale of locales) {
    const copy = getCommunityGrowthMessages(locale);
    for (const theme of ["light", "dark"]) {
      await open(page, { locale, state: "mentor", theme });
      await expect(page.getByRole("heading", { name: copy.heading })).toBeVisible();
      const chart = page.getByRole("figure", { name: copy.chart });
      await expect(chart.getByRole("listitem")).toHaveCount(14);
      const modes = page.getByRole("region", { name: copy.byMode });
      await expect(modes.getByText(getComponentMessages(locale).battleLog.winRate)).toHaveCount(2);
      if (locale === "ko") await expect(modes.getByText("젬 그랩")).toBeVisible();
      for (const width of [360, 390, 1280]) {
        await page.setViewportSize({ width, height: 860 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), locale + " " + theme + " " + width).toBe(true);
      }
      await page.setViewportSize({ width: 360, height: 860 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), locale + " " + theme + " enlarged").toBe(true);
    }
  }
});
