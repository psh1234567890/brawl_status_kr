import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { locales, type Locale } from "../src/i18n/config";

const origin = "https://k10-listing.test";
let javascript: string;
let css: string;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ["e2e/fixtures/community-listing.tsx"], bundle: true, jsx: "automatic",
    outdir: "unused-k10-listing", write: false, define: { "process.env": "{}" },
  });
  javascript = outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390) {
  await page.setViewportSize({ width, height: 820 });
  await page.route(origin + "/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: javascript }));
  await page.route(origin + "/fixture.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(origin + "/api/community/images/*", route => route.fulfill({ status: 404 }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui}main{max-width:850px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:12px}</style><link rel="stylesheet" href="/fixture.css"><main id="root"></main><script defer src="/fixture.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale);
}

test("the loading and empty messages reuse one live region through errors and retry", async ({ page }) => {
  await open(page);
  const copy = getCommunityMessages("en");
  const live = page.getByRole("status");
  await expect(live).toHaveText(copy.loading);
  const firstRegion = await live.elementHandle();
  await page.getByRole("button", { name: "Show empty" }).click();
  await expect(live).toHaveText(copy.empty);
  expect(await live.evaluate((node, initial) => node === initial, firstRegion)).toBe(true);
  await page.getByRole("button", { name: "Show error" }).click();
  await expect(page.getByRole("alert")).toHaveText(copy.unavailable);
  expect(await firstRegion?.evaluate(node => node.isConnected)).toBe(true);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(live).toHaveText(copy.loading);
});

test("a failed thumbnail becomes a named retry and the failed dialog restores focus", async ({ page }) => {
  await open(page, "en", 360);
  const labels = getCommunityListingMessages("en");
  await page.getByRole("button", { name: "Show rows" }).click();
  const retry = page.getByRole("button", { name: labels.imageUnavailable + " · " + labels.retry + " · Fixture map guide" });
  await expect(retry).toBeVisible();
  await retry.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: labels.zoom });
  await expect(dialog.getByRole("status")).toHaveText(labels.imageUnavailable);
  await expect(dialog.getByRole("button", { name: labels.close })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(retry).toBeFocused();
});

test("the search boundary and focus indicator have visible contrast and color changes respect reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "en", 1280);
  const input = page.getByRole("searchbox");
  await input.focus();
  const ratios = await input.evaluate(element => {
    function luminance(color: string) {
      const parts = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      return parts.map(value => value / 255).map(channel => channel <= 0.04045
        ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    }
    function ratio(a: string, b: string) {
      const [high, low] = [luminance(a), luminance(b)].sort((a, b) => b - a);
      return (high + 0.05) / (low + 0.05);
    }
    const style = getComputedStyle(element);
    return {
      boundary: ratio(style.borderTopColor, style.backgroundColor),
      focus: ratio(style.outlineColor, "rgb(255, 255, 255)"),
      text: ratio(style.color, style.backgroundColor),
      outlineStyle: style.outlineStyle,
      duration: style.transitionDuration,
    };
  });
  expect(ratios.boundary).toBeGreaterThanOrEqual(3);
  expect(ratios.outlineStyle).not.toBe("none");
  expect(ratios.focus).toBeGreaterThanOrEqual(3);
  expect(ratios.text).toBeGreaterThanOrEqual(4.5);
  expect(ratios.duration.split(",").some(duration => Number.parseFloat(duration) > 0)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await input.evaluate(element => getComputedStyle(element).transitionDuration);
  expect(reduced.split(",").every(duration => Number.parseFloat(duration) === 0)).toBe(true);
});

test("removing a post also closes an already open photo", async ({ page }) => {
  await open(page);
  const labels = getCommunityListingMessages("en");
  await page.getByRole("button", { name: "Show rows" }).click();
  await page.getByRole("button", { name: labels.imageUnavailable + " · " + labels.retry + " · Fixture map guide" }).click();
  const dialog = page.getByRole("dialog", { name: labels.zoom });
  await expect(dialog).toBeVisible();
  // The modal makes outside controls inert. Simulate an external list update.
  await page.getByRole("button", { name: "Show empty", includeHidden: true }).dispatchEvent("click");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toHaveText(getCommunityMessages("en").empty);
});

test("the loading and failed photo states fit all ten locale layouts", async ({ page }) => {
  for (const [index, locale] of locales.entries()) {
    await open(page, locale, [360, 390, 1280][index % 3]);
    await expect(page.getByRole("status")).toHaveText(getCommunityMessages(locale).loading);
    await page.getByRole("button", { name: "Show rows" }).click();
    const labels = getCommunityListingMessages(locale);
    await expect(page.getByRole("button", { name: labels.imageUnavailable + " · " + labels.retry + " · Fixture map guide" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
