import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityEngagementMessages } from "../src/i18n/communityEngagementMessages";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k06.test";
const postId = "11111111-1111-4111-8111-000000000001";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/community-engagement.tsx"],
    bundle: true, jsx: "automatic", outdir: "unused-k06-fixture", write: false,
    define: { "process.env": "{}" },
  });
  javascript = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{max-width:800px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap}section{margin:12px 0}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

const actions = (page: Page) => page.getByRole("region", { name: "Detail actions" });

test("home displays published posts up to five, with period, error and empty states", async ({ page }) => {
  await open(page, "en", 360);
  const section = page.getByRole("region", { name: "Popular posts" });
  const links = section.getByRole("link");
  await expect(links).toHaveCount(5);
  await expect(links.first()).toHaveAttribute("href", "/en/community/" + postId);
  await expect(section.getByText("Announcement")).toBeVisible();
  await expect(section.getByText("Guest", { exact: true })).toBeVisible();
  await expect(section.getByText("Hidden headline")).toHaveCount(0);
  await expect(section.getByText("Withdrawn headline")).toHaveCount(0);
  await expect(section.getByText("Sixth headline")).toHaveCount(0);
  const daily = section.getByRole("button", { name: "Daily" });
  await daily.focus();
  await page.keyboard.press("Enter");
  await expect(daily).toBeFocused();
  await expect(daily).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByRole("status")).toHaveText(getCommunityMessages("en").loading);
  await expect(links).toHaveCount(0);
  await page.getByRole("button", { name: "Show list error" }).click();
  await expect(section.getByRole("alert")).toBeVisible();
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(links).toHaveCount(5);
  await page.getByRole("button", { name: "Short list" }).click();
  await expect(links).toHaveCount(1);
  expect(await section.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "Empty list" }).click();
  await expect(links).toHaveCount(0);
  await expect(section.getByText("No popular posts in this period.")).toBeVisible();
});

test("recommend and bookmark commit server results, suppress duplicates and preserve state on errors", async ({ page }) => {
  await open(page);
  const section = actions(page);
  const recommend = section.getByRole("button", { name: "Recommend", exact: true });
  const bookmark = section.getByRole("button", { name: "Bookmark", exact: true });
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  await page.route(origin + "/recommend", async route => {
    requests++;
    expect(route.request().postDataJSON()).toEqual({ next: requests === 1 });
    if (requests === 1) {
      await pending;
      await route.fulfill({ json: { recommended: true, recommendationCount: 13 } });
    } else {
      const retries = requests === 2;
      await route.fulfill({ status: retries ? 429 : 503, json: { error: retries ? "RATE_LIMITED" : "COMMUNITY_UNAVAILABLE" } });
    }
  });
  await page.route(origin + "/bookmark", route => {
    expect(route.request().postDataJSON()).toEqual({ next: false });
    return route.fulfill({ json: { bookmarked: false } });
  });
  await recommend.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(recommend).toBeDisabled();
  await expect(bookmark).toBeDisabled();
  await expect(recommend).toHaveAttribute("aria-pressed", "false");
  release();
  await expect(recommend).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByText("Recommendations 13")).toBeVisible();
  expect(requests).toBe(1);
  await recommend.click();
  await expect(section.getByRole("alert")).toHaveText(getCommunityGuestMessages("en").rateLimited);
  await expect(recommend).toHaveAttribute("aria-pressed", "true");
  await recommend.click();
  await expect(section.getByRole("alert")).toHaveText(getCommunityGuestMessages("en").unavailable);
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Refresh public count" }).click();
  await expect(section.getByText("Recommendations 41")).toBeVisible();
  await expect(recommend).toHaveAttribute("aria-pressed", "true");
});

test("an old member request cannot change the next member or hide their post", async ({ page }) => {
  await open(page, "en", 1280);
  const section = actions(page);
  const recommend = section.getByRole("button", { name: "Recommend", exact: true });
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/recommend", async route => {
    await pending;
    await route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
  });
  await recommend.click();
  await expect(recommend).toBeDisabled();
  await page.getByRole("button", { name: "Switch member" }).click();
  await expect(recommend).toBeEnabled();
  await expect(section.getByRole("button", { name: "Bookmark" })).toHaveAttribute("aria-pressed", "false");
  const response = page.waitForResponse(origin + "/recommend");
  release();
  await response;
  await expect(page.locator("html")).toHaveAttribute("data-fixture-response", "recommend");
  await expect(section.getByText("Recommendations 12")).toBeVisible();
  await expect(recommend).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: "Opening map question" })).toBeVisible();
});

test("permission transitions and an active 404 remove the right controls and item", async ({ page }) => {
  await open(page);
  const section = actions(page);
  const board = getCommunityMessages("en");
  await page.getByRole("button", { name: "Guest viewer" }).click();
  await expect(section.getByRole("button", { name: "Recommend", exact: true })).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Bookmark", exact: true })).toHaveCount(0);
  await section.getByRole("button", { name: board.login, exact: true }).click();
  await expect(section.getByText("Sign in requested")).toBeVisible();
  await page.getByRole("button", { name: "Viewer error" }).click();
  await expect(section.getByRole("alert")).toHaveText(board.unavailable);
  await page.getByRole("button", { name: "Owner viewer" }).click();
  await expect(section.getByText("You can’t recommend your own post.")).toBeVisible();
  await page.route(origin + "/bookmark", route => route.fulfill({ status: 428, json: { error: "ONBOARDING_REQUIRED" } }));
  await section.getByRole("button", { name: "Bookmark" }).click();
  await expect(section.getByRole("button", { name: board.onboarding })).toBeVisible();
  await page.getByRole("button", { name: "Switch member" }).click();
  await page.route(origin + "/recommend", route => route.fulfill({ status: 401, json: { error: "LOGIN_REQUIRED" } }));
  const recommend = section.getByRole("button", { name: "Recommend", exact: true });
  await recommend.click();
  await expect(section.getByRole("button", { name: board.login })).toBeVisible();
  await page.getByRole("button", { name: "Switch member" }).click();
  await page.route(origin + "/recommend", route => route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }));
  await recommend.click();
  await expect(section.getByText("Post hidden")).toBeVisible();
  await expect(page.getByRole("link", { name: "Opening map question" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sixth headline" })).toBeVisible();
});

test("only visible root comments offer replies, without exposing unavailable parents", async ({ page }) => {
  await open(page);
  const section = page.getByRole("region", { name: "Thread fixture" });
  const root = section.getByRole("article").filter({ hasText: "Visible first comment" });
  await expect(section.getByText("Guest", { exact: true })).toBeVisible();
  await expect(section.getByText("Original comment unavailable.")).toHaveCount(3);
  await expect(section.getByText("Previously hidden root")).toHaveCount(0);
  await expect(section.getByText("Alias-22", { exact: true })).toHaveCount(0);
  await expect(section.getByText("Withdrawn reply")).toHaveCount(0);
  await expect(section.getByText("Reply from another post")).toHaveCount(0);
  const reply = section.getByRole("button", { name: "Write a reply" });
  await expect(reply).toHaveCount(1);
  await reply.focus();
  await page.keyboard.press("Enter");
  await expect(root.getByRole("form")).toBeVisible();
  const form = root.getByRole("form");
  await page.route(origin + "/reply", route => {
    expect(route.request().postDataJSON()).toEqual({ next: true });
    return route.fulfill({ status: 201, json: { status: "published" } });
  });
  await form.locator("input[type=password]").fill("fixture-only-password");
  await form.locator("textarea").fill("A reply");
  await form.getByRole("checkbox").check();
  const response = page.waitForResponse(origin + "/reply");
  await form.getByRole("button", { name: "Write a reply" }).click();
  await response;
  await expect(form.locator("input[type=password]")).toHaveValue("");
  await page.getByRole("button", { name: "Block root comment" }).click();
  await expect(root).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Write a reply" })).toHaveCount(0);
  await section.getByRole("button", { name: "Unblock root comment" }).click();
  await expect(root).toBeVisible();
  await page.getByRole("button", { name: "Disconnect actions" }).click();
  await expect(actions(page).getByRole("button")).toHaveCount(0);
});

test("all ten locale layouts support long titles and accessible buttons without overflow", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    await open(page, locale, [360, 390, 1280][index % 3]);
    const copy = getCommunityEngagementMessages(locale);
    await page.getByRole("button", { name: "Short list" }).click();
    const section = page.getByRole("region", { name: copy.title });
    await expect(section.getByRole("button", { name: copy.week })).toHaveAttribute("aria-pressed", "true");
    await expect(section.getByRole("link")).toHaveAttribute("href", (locale === "ko" ? "" : "/" + locale) + "/community/" + postId);
    await expect(actions(page).getByRole("button", { name: copy.recommend, exact: true })).toBeVisible();
    await expect(actions(page).getByRole("button", { name: copy.bookmark, exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Thread fixture" }).getByText(copy.originalUnavailable)).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
