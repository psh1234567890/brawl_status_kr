import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityCatalogMessages } from "../src/i18n/communityCatalogMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k07.test";
const postId = "11111111-1111-4111-8111-000000000001";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/community-catalog.tsx"],
    bundle: true, jsx: "automatic", outdir: "unused-k07-fixture", write: false,
    define: { "process.env": "{}" },
  });
  javascript = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390, brawler = false) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(origin + "/feed?*", route => route.fulfill({ json: { title: "Related catalog post" } }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{max-width:850px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:12px}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale + "&kind=" + (brawler ? "brawler" : "map"));
}

test("map tabs activate manually and preserve the existing recommendation slot", async ({ page }) => {
  const feeds: string[] = [];
  page.on("request", request => { if (new URL(request.url()).pathname === "/feed") feeds.push(request.url()); });
  await open(page, "en", 360);
  const tabs = page.getByRole("tablist", { name: "Map community" });
  const guides = tabs.getByRole("tab", { name: "Guides" });
  const opinions = tabs.getByRole("tab", { name: "Opinions" });
  await guides.focus();
  await page.keyboard.press("ArrowRight");
  await expect(opinions).toBeFocused();
  await expect(guides).toHaveAttribute("aria-selected", "true");
  expect(feeds).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(opinions).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Opinions" }).getByText("Related catalog post")).toBeVisible();
  expect(feeds).toHaveLength(1);
  expect(new URL(feeds[0]).searchParams.get("tab")).toBe("opinion");
  await page.keyboard.press("Home");
  const recommended = tabs.getByRole("tab", { name: "Recommendations" });
  await expect(recommended).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByText("Existing recommendation layout")).toBeVisible();
  await expect(page.getByText("Related catalog post")).toHaveCount(0);
  expect(feeds).toHaveLength(1);
  await page.keyboard.press("End");
  await expect(opinions).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(recommended).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel", { name: "Recommendations" })).toBeFocused();
});

test("patch labels follow the response, IDs deduplicate and pagination keeps the current rows", async ({ page }) => {
  await open(page);
  const panel = page.getByRole("tabpanel", { name: "Guides" });
  const target = panel.getByRole("link", { name: "Central map strategy" });
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute("href", "/en/community/" + postId);
  await expect(panel.getByText("Previous patch")).toHaveCount(1);
  await expect(panel.getByText("Guest", { exact: true })).toBeVisible();
  await expect(panel.getByText("Current guide")).toBeVisible();
  await expect(panel.getByText(/hidden guide|withdrawn guide/i)).toHaveCount(0);
  let release: () => void = () => undefined;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/feed?*", async route => {
    expect(new URL(route.request().url()).searchParams.get("more")).toBe("true");
    await wait;
    await route.fulfill({ json: { title: "Next page post" } });
  });
  await panel.getByRole("button", { name: "Load more" }).click();
  await expect(panel.getByRole("button", { name: "Load more" })).toBeDisabled();
  await expect(target).toBeVisible();
  release();
  await expect(panel.getByRole("link", { name: "Next page post" })).toBeVisible();
  await expect(target).toBeVisible();
  await expect(panel.getByRole("button", { name: "Load more" })).toHaveCount(0);
});

test("a late response for the same map in a different mode cannot repopulate the current tab", async ({ page }) => {
  await open(page, "en", 1280);
  let releaseMode: () => void = () => undefined;
  const mode = new Promise<void>(resolve => { releaseMode = resolve; });
  let releaseBrawler: () => void = () => undefined;
  const brawler = new Promise<void>(resolve => { releaseBrawler = resolve; });
  await page.route(origin + "/feed?*", async route => {
    if (new URL(route.request().url()).searchParams.get("target") === "101-hotZone") {
      await mode;
      await route.fulfill({ json: { title: "Outdated mode post" } });
    } else {
      await brawler;
      await route.fulfill({ json: { title: "Brawler build" } });
    }
  });
  await page.getByRole("button", { name: "Different mode" }).click();
  await expect(page.getByText("Central map strategy")).toHaveCount(0);
  await page.getByRole("button", { name: "Brawler fixture" }).click();
  releaseMode();
  await expect(page.locator("html")).toHaveAttribute("data-last-feed", "101-hotZone");
  const panel = page.getByRole("tabpanel", { name: "Builds" });
  await expect(panel.getByRole("status")).toHaveText(getCommunityMessages("en").loading);
  await expect(panel.getByText("Outdated mode post")).toHaveCount(0);
  releaseBrawler();
  await expect(panel.getByRole("link", { name: "Brawler build" })).toHaveAttribute("href", "/en/community/" + postId);
  await expect(panel.getByRole("button", { name: "Write a comment" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Discussion" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Counters" })).toBeVisible();
});

test("an inline map comment uses the original post ID and closes when it becomes unavailable", async ({ page }) => {
  await open(page);
  const link = page.getByRole("link", { name: "Central map strategy" });
  const row = page.getByRole("listitem").filter({ has: link });
  const button = row.getByRole("button", { name: "Write a comment", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  const form = row.getByRole("form");
  await expect(form).toBeVisible();
  await form.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await form.locator("textarea").fill("My map comment");
  await form.locator("input[type=password]").fill("fixture-only-password");
  await form.getByRole("checkbox").check();
  await page.route(origin + "/comment", route => {
    const { password, ...payload } = route.request().postDataJSON();
    expect(password).toBe("fixture-only-password");
    expect(payload).toEqual({ kind: "comment", postId, alias: "ㅇㅇ", body: "My map comment", acceptRules: true });
    return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
  });
  await form.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByRole("alert")).toHaveText("This post is no longer available.");
  await expect(form).toHaveCount(0);
  await expect(link).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Current guide" })).toBeVisible();
});

test("changing locale hides the previous result and editor, with error retry and empty compose", async ({ page }) => {
  await open(page);
  await page.getByRole("listitem").filter({ hasText: "Central map strategy" })
    .getByRole("button", { name: "Write a comment" }).click();
  let calls = 0;
  await page.route(origin + "/feed?*", route => {
    calls++;
    expect(new URL(route.request().url()).searchParams.get("locale")).toBe("ja");
    return route.fulfill(calls === 1 ? { status: 503, json: { error: "COMMUNITY_UNAVAILABLE" } } : { json: {} });
  });
  await page.getByRole("button", { name: "Japanese locale" }).click();
  const copy = getCommunityCatalogMessages("ja");
  const panel = page.getByRole("tabpanel", { name: copy.guide });
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("form")).toHaveCount(0);
  await expect(page.getByText("Central map strategy")).toHaveCount(0);
  await panel.getByRole("button", { name: "再試行" }).click();
  await expect(panel.getByText(copy.empty)).toBeVisible();
  await panel.getByRole("button", { name: copy.writeFirst }).click();
  await expect(page.getByText("Create in guide")).toBeVisible();
  await page.getByRole("button", { name: "Disconnect actions" }).click();
  await expect(panel.getByRole("button")).toHaveCount(0);
});

test("invalid targets, request limits and account requirements have distinct recovery paths", async ({ page }) => {
  await open(page);
  const board = getCommunityMessages("en");
  let opinionRequests = 0;
  await page.route(origin + "/feed?*", route => {
    const tab = new URL(route.request().url()).searchParams.get("tab");
    if (tab === "team") return route.fulfill({ status: 400, json: { error: "INVALID_BODY" } });
    if (tab === "opinion" && ++opinionRequests === 1) {
      return route.fulfill({ status: 429, json: { error: "RATE_LIMITED" } });
    }
    return route.fulfill({ json: { title: "Recovered post" } });
  });
  await page.getByRole("tab", { name: "Team comps" }).click();
  let panel = page.getByRole("tabpanel", { name: "Team comps" });
  await expect(panel.getByRole("alert")).toHaveText(getCommunityCatalogMessages("en").invalidTarget);
  await expect(panel.getByRole("button")).toHaveCount(0);

  await page.getByRole("tab", { name: "Opinions" }).click();
  panel = page.getByRole("tabpanel", { name: "Opinions" });
  await expect(panel.getByRole("alert")).toHaveText("Too many requests. Try again in a moment.");
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect(panel.getByRole("link", { name: "Recovered post" })).toBeVisible();

  await page.route(origin + "/comment", route => route.fulfill({ status: 428, json: { error: "ONBOARDING_REQUIRED" } }));
  await panel.getByRole("button", { name: "Write a comment" }).click();
  const form = panel.getByRole("form");
  await form.locator("input[type=password]").fill("fixture-only-password");
  await form.locator("textarea").fill("A comment");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Post comment" }).click();
  await expect(form).toHaveCount(0);
  await panel.getByRole("button", { name: board.onboarding }).click();
  await expect(page.getByText("ONBOARDING_REQUIRED", { exact: true })).toBeVisible();
});

test("map and brawler tab layouts fit long translations in all ten locales", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    const brawler = index % 2 === 0;
    await open(page, locale, [360, 390, 1280][index % 3], brawler);
    const copy = getCommunityCatalogMessages(locale);
    const section = page.getByRole("region", { name: brawler ? copy.brawlerCommunity : copy.mapCommunity });
    await expect(section.getByRole("tab", { name: brawler ? copy.setup : copy.guide })).toHaveAttribute("aria-selected", "true");
    await expect(section.getByText(copy.previous, { exact: true })).toHaveCount(1);
    const prefix = locale === "ko" ? "" : "/" + locale;
    await expect(section.getByRole("link", { name: "Central map strategy" })).toHaveAttribute("href", prefix + "/community/" + postId);
    expect(await section.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
