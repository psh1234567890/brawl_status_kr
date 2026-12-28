import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k16-display.test";
let script: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({ entryPoints: ["e2e/fixtures/community-k16-display.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k16", write: false, define: { "process.env": "{}" } });
  script = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 320, theme = "light", height = 568) {
  await page.setViewportSize({ width, height });
  await page.unrouteAll({ behavior: "wait" });
  await page.route(origin + "/script.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route(origin + "/styles.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:1rem system-ui;color:var(--theme-text);background:var(--theme-surface);margin:8px}main{max-width:850px;margin:auto}nav,output{overflow-wrap:anywhere}form[aria-label=Writer]{display:grid;gap:10px;margin-top:100px}form[aria-label=Writer] label{display:grid;gap:4px}button{min-height:44px}.fixture-actions{display:flex;justify-content:flex-end}.attachment-space{height:400px}</style><link rel="stylesheet" href="/styles.css"><main id="root"></main><script defer src="/script.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale + "&theme=" + theme);
}

test("turning features off removes their controls and normalizes stale preferences on the next search", async ({ page }) => {
  await open(page);
  const sort = page.getByRole("combobox", { name: "Sort", exact: true });
  const popular = page.getByRole("button", { name: "Popular", exact: true });
  await expect(popular).toHaveCount(0);
  await expect(sort.locator('option[value="recommended"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Switch stage" }).click();
  await expect(popular).toBeEnabled();
  await popular.click();
  await expect(sort).toHaveValue("recommended");
  await expect(sort.locator('option[value="recommended"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Load stale preferences" }).click();
  await page.getByRole("button", { name: "Switch stage" }).click();
  await expect(popular).toHaveCount(0);
  await expect(sort).toHaveValue("latest");
  await expect(page.getByRole("button", { name: getCommunityMessages("en").all, exact: true })).toHaveAttribute("aria-pressed", "true");
  const input = page.getByRole("searchbox");
  await input.fill(" example ");
  await input.press("Enter");
  await expect(page.getByLabel("Submitted filters")).toHaveText(
    '{"category":"all","sort":"latest","query":"example","field":"title","page":1,"mine":false,"bookmarks":false}',
  );
});

test("the listing displays the parent’s restored category, sort, search and page", async ({ page }) => {
  await open(page);
  await page.getByRole("searchbox").fill("unsubmitted draft");
  await page.getByRole("button", { name: "Load parent snapshot" }).click();
  await expect(page.getByRole("button", { name: "Guides", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Sort", exact: true })).toHaveValue("byComments");
  await expect(page.getByRole("combobox", { name: "Search by", exact: true })).toHaveValue("body");
  await expect(page.getByRole("searchbox")).toHaveValue("restored phrase");
  await page.getByRole("button", { name: getCommunityMessages("en").previous, exact: true }).click();
  await expect(page.getByLabel("Submitted filters")).toContainText('"page":2');
  await expect(page.getByRole("searchbox")).toHaveValue("restored phrase");
});

test("mobile viewport shrink makes the single submit button reachable and keeps native submission", async ({ page }) => {
  await open(page);
  const writer = page.getByRole("form", { name: "Writer" });
  const field = writer.locator("textarea");
  const button = writer.getByRole("button", { name: getCommunityMessages("en").submitPost, exact: true });
  await field.focus();
  await field.fill("Draft stays while the keyboard is open.");
  const node = await button.elementHandle();
  await page.setViewportSize({ width: 320, height: 318 });
  await expect(writer.locator('[data-keyboard="open"]')).toBeVisible();
  await expect(button).toBeInViewport({ ratio: 1 });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await button.evaluate((current, original) => current === original, node)).toBe(true);
  await button.click();
  await expect(page.getByText("Submissions 1", { exact: true })).toBeVisible();
  await expect(field).toHaveValue("Draft stays while the keyboard is open.");
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(writer.locator("[data-keyboard]")).toHaveCount(0);
  await field.focus();
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(writer.locator("[data-keyboard]")).toHaveCount(0);
});

test("search and sort use two mobile rows at 320px across locales, with desktop and dark coverage", async ({ page }) => {
  test.setTimeout(45_000);
  for (const [index, locale] of locales.entries()) {
    const labels = getCommunityListingMessages(locale);
    const mode = index % 2 === 0 ? "light" : "dark";
    await open(page, locale, 320, mode);
    const field = page.getByRole("combobox", { name: labels.searchBy, exact: true });
    const sort = page.getByRole("combobox", { name: labels.sort, exact: true });
    const search = page.getByRole("searchbox");
    await expect(search).toBeVisible();
    const [first, second, query] = await Promise.all([field.boundingBox(), sort.boundingBox(), search.boundingBox()]);
    expect(first!.y).toBeCloseTo(second!.y, 0);
    expect(query!.y).toBeGreaterThan(first!.y);
    for (const width of [320, 360, 390, 412, 1280]) {
      await page.setViewportSize({ width, height: 760 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect((await sort.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});
