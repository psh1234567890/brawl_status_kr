import { expect, test, type Page } from "@playwright/test";
import { locales, localizedHref } from "../src/i18n/config";
import { formatMetaTopWinRate } from "../src/i18n/formatters";
import { getPersonalizedMetaMessages } from "../src/i18n/personalizedMetaMessages";
import { getMessages } from "../src/i18n/messages";
import { statStatusMessages } from "../src/i18n/statStatusMessages";
import { themeKey } from "../src/utils/theme";
import { readContrast } from "./fixtures/theme-contrast";

const data = [{
  mode: "gemGrab", map: "Hard Rock Mine",
  brawlers: [{
    id: 16000000, name: "SHELLY", plays: 25, wins: 15, draws: 0,
    winRate: 60, score: 50, confidence: "HIGH", confidenceScore: 80,
    recentPlays: 6, lastBattleAt: "2026-12-28T05:00:00.000Z",
  }],
}];

async function mockPage(page: Page, baseURL: string) {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/api/account") return route.fulfill({ json: { state: "guest" } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return route.continue();
  });
}

test.beforeEach(async ({ page, baseURL }) => {
  await mockPage(page, baseURL!);
  await page.setViewportSize({ width: 320, height: 780 });
});

for (const locale of ["ko", "en"] as const) {
  const path = localizedHref(locale, "/meta");
  const { meta } = getMessages(locale);
  const retryName = statStatusMessages[locale].retry;

  test(`meta ${locale} retries once, retains map and filters, and clears the error while waiting`, async ({ page }) => {
    const message = "메타 통계 갱신이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.";
    let attempts = 0;
    let resume!: () => void;
    const ready = new Promise<void>(resolve => { resume = resolve; });
    await page.route("**/api/meta", async route => {
      if (++attempts === 1) return route.fulfill({ status: 503, json: { error: message } });
      await ready;
      await route.fulfill({ json: data });
    });
    await page.goto(path + "?map=Hard+Rock+Mine&gameMode=gemGrab&min=20&confidence=HIGH&sort=PLAYS");
    const url = page.url();
    const alert = page.locator('main [role="alert"]');
    await expect(alert).toHaveText(locale === "ko" ? message : meta.error);
    const retry = page.getByRole("button", { name: retryName, exact: true });
    await retry.focus();
    await retry.press("Enter");
    try {
      await expect(alert).toHaveCount(0);
      await expect(retry).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: meta.loading })).toBeVisible();
      await expect.poll(() => attempts).toBe(2);
    } finally { resume(); }
    await expect(page.locator("main article")).toHaveCount(1);
    await expect(page).toHaveURL(url);
    const select = page.locator("main select");
    await expect(select.nth(0)).toHaveValue("20");
    await expect(select.nth(1)).toHaveValue("HIGH");
    await expect(select.nth(2)).toHaveValue("PLAYS");
    await select.first().selectOption("50");
    await expect(page.getByText(meta.noCandidates, { exact: true })).toHaveCount(1);
    await expect(page.locator("main article")).toHaveCount(0);
    await expect(page.getByText(formatMetaTopWinRate(locale, 0), { exact: true })).toHaveCount(0);
    await select.first().selectOption("5");
    await expect(page.locator("main article")).toHaveCount(1);
    expect(attempts).toBe(2);
  });

  test(`meta ${locale} distinguishes an empty rotation from a requested map without a sample`, async ({ page }) => {
    await page.route("**/api/meta", route => route.fulfill({ json: [] }));
    await page.goto(path);
    const status = page.locator('main [role="status"]');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(meta.noMaps);
    await page.goto(path + "?map=NoSampleMap&gameMode=brawlBall");
    await expect(status).toContainText(meta.insufficient);
    await expect(status).toContainText("NoSampleMap");
    await expect(status).toHaveCount(1);
    await expect(page.getByText(meta.noMaps, { exact: true })).toHaveCount(0);
  });
}

test("a measured zero win rate stays visible when a candidate has samples", async ({ page }) => {
  const entry = data[0];
  const stat = { ...entry.brawlers[0], wins: 0, winRate: 0, score: 0 };
  await page.route("**/api/meta", route => route.fulfill({ json: [{ ...entry, brawlers: [stat] }] }));
  await page.goto("/meta");
  await expect(page.locator("main article")).toHaveCount(1);
  await expect(page.getByText(formatMetaTopWinRate("ko", 0), { exact: true })).toBeVisible();
});

test("failed transport and invalid JSON responses use the translated fallback", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/meta", route => {
    if (++requests === 1) return route.abort();
    if (requests === 2) return route.fulfill({ body: "<html>unavailable</html>" });
    if (requests === 3) return route.fulfill({ json: { data: [] } });
    return route.fulfill({ json: data });
  });
  await page.goto("/meta");
  for (const count of [1, 2, 3]) {
    await expect.poll(() => requests).toBe(count);
    await expect(page.locator('main [role="alert"]')).toHaveText(getMessages("ko").meta.error);
    await page.getByRole("button", { name: statStatusMessages.ko.retry, exact: true }).click();
  }
  await expect(page.locator("main article")).toHaveCount(1);
  expect(requests).toBe(4);
});

for (const theme of ["light", "dark"]) {
  test(`personalized meta stays legible at 320px in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: themeKey, value: theme });
    await page.route("**/api/meta", route => route.fulfill({ json: data }));
    await page.route("**/api/player?tag=*", route => route.fulfill({ json: {
      name: "LongPlayerName".repeat(4), tag: "#QQQQ999",
      brawlers: [{ id: 16000000, name: "SHELLY", power: 11, trophies: 500 }],
    } }));
    await page.goto("/meta?tag=QQQQ999&map=Hard+Rock+Mine");
    const copy = getPersonalizedMetaMessages("ko");
    const region = page.getByRole("region", { name: copy.title, exact: true });
    await expect(region.locator("li")).toHaveCount(1);
    const name = region.locator("li p").first();
    const label = region.locator("label span").first();
    for (const element of [name, label, region.locator("li p").last(), region.locator("li dt").first()]) {
      const ratio = await element.evaluate(readContrast);
      console.log(theme, await element.textContent(), ratio.toFixed(2));
      expect.soft(ratio).toBeGreaterThanOrEqual(4.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test(`meta result on the actual route fits ten languages in ${theme} mode`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: themeKey, value: theme });
    await page.route("**/api/meta", route => route.fulfill({ json: data }));
    for (const locale of locales) {
      await page.goto(localizedHref(locale, "/meta"));
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const heading = page.locator("main section > h2").first().locator("span").first();
      const field = page.locator("main select").first();
      await expect(field).toBeVisible();
      await expect(heading).toContainText(getMessages(locale).meta.recommendation);
      for (const element of [heading, field, page.locator("main article dt").first(), page.locator("main article dd").first()]) {
        const contrast = await element.evaluate(readContrast);
        expect(contrast, locale + " " + await element.textContent()).toBeGreaterThanOrEqual(4.5);
        if (locale === "ko") console.log(theme, await element.evaluate(node => node.tagName), contrast.toFixed(2));
      }
      for (const width of locale === "ko" ? [320, 360, 390, 412, 1280] : [320]) {
        await page.setViewportSize({ width, height: 780 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth), locale).toBeLessThanOrEqual(width);
      }
    }
  });
}
