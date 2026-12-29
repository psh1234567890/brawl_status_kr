import { expect, test, type Page } from "@playwright/test";
import { localizedHref, locales } from "../src/i18n/config";
import { getComparisonMessages } from "../src/i18n/playerComparisonMessages";
import { themeKey } from "../src/utils/theme";
import { readContrast } from "./fixtures/theme-contrast";

const alphaTag = "9C82J8YPP";
const betaTag = "2PY";

function makePlayer(tag: string, name: string, trophies: number) {
  return {
    tag: "#" + tag, name, trophies, highestTrophies: trophies + 1000, expLevel: 80,
    "3vs3Victories": Math.floor(trophies / 10), soloVictories: 80, duoVictories: 15,
    rankedRankName: "MYTHIC I", rankedElo: 5200,
    highestAllTimeRankedRankName: "LEGENDARY I", highestAllTimeRankedElo: 8300,
    brawlers: [
      { id: 16000000, name: "SHELLY", power: 11, trophies: 600, highestTrophies: 700,
        gadgets: [], starPowers: [], hyperCharges: [] },
      { id: 16000001, name: "COLT", power: 1, trophies: 500, highestTrophies: 600,
        gadgets: [], starPowers: [], hyperCharges: [] },
    ],
  };
}

async function mockPlayers(page: Page) {
  await page.route(/\/api\/player\?tag=/, async route => {
    const tag = new URL(route.request().url()).searchParams.get("tag");
    if (tag === alphaTag) {
      await route.fulfill({ json: makePlayer(alphaTag, "Alpha User", 50000) });
    } else if (tag === betaTag) {
      await route.fulfill({ json: makePlayer(betaTag, "Beta User", 40000) });
    } else {
      await route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
    }
  });
}

test("compares two accounts at narrow width and provides normalized share URL", async ({ page }) => {
  await mockPlayers(page);
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto("/compare");
  await page.getByRole("textbox", { name: "플레이어 A 태그" }).fill("#" + alphaTag);
  await page.getByRole("textbox", { name: "플레이어 B 태그" }).fill(betaTag);
  await page.getByRole("button", { name: "비교하기" }).click();
  await expect(page.getByRole("heading", { name: "Alpha User" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Beta User" })).toBeVisible();
  await expect(page.getByRole("region", { name: "프로필 비교" })).toContainText("50,000");
  await expect(page.getByRole("region", { name: "프로필 비교" })).toContainText("40,000");
  await expect(page.getByRole("region", { name: "프로필 비교" })).toContainText("7,765");
  await expect(page.getByRole("region", { name: "트로피 상위 브롤러" })).toContainText("쉘리");
  await expect(page.getByRole("button", { name: "비교 링크 복사" })).toBeVisible();
  await expect(page).toHaveURL(/\/compare\?a=9C82J8YPP&b=2PY$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("shared comparison link preloads both players without manual submit", async ({ page }) => {
  await mockPlayers(page);
  await page.goto("/en/compare?a=" + alphaTag + "&b=" + betaTag);
  await expect(page.getByRole("heading", { name: "Alpha User" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Beta User" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Player A tag" })).toHaveValue(alphaTag);
  await expect(page.getByRole("textbox", { name: "Player B tag" })).toHaveValue(betaTag);
});

test("rejects invalid or identical tags without making public API requests", async ({ page }) => {
  let requests = 0;
  await page.route(/\/api\/player\?tag=/, async route => {
    requests++;
    await route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/compare");
  await page.getByRole("textbox", { name: "플레이어 A 태그" }).fill("#2PY");
  await page.getByRole("textbox", { name: "플레이어 B 태그" }).fill("2py");
  await page.getByRole("button", { name: "비교하기" }).click();
  await expect(page.locator("form [role='alert']")).toContainText("서로 다른");
  expect(requests).toBe(0);
});

test("shows partial profile if the other side fails", async ({ page }) => {
  await page.route(/\/api\/player\?tag=/, route => {
    const tag = new URL(route.request().url()).searchParams.get("tag");
    return tag === alphaTag
      ? route.fulfill({ json: makePlayer(alphaTag, "Alpha User", 50000) })
      : route.fulfill({ status: 503, json: { error: "upstream down" } });
  });
  await page.goto("/compare?a=" + alphaTag + "&b=" + betaTag);
  await expect(page.getByRole("heading", { name: "Alpha User" })).toBeVisible();
  await expect(page.getByRole("region", { name: "플레이어 B", exact: true }).getByRole("alert")).toContainText("503");
  await expect(page.getByRole("region", { name: "프로필 비교" })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`comparison keeps both profiles and controls legible in ten locales · ${theme}`, async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: themeKey, value: theme });
    await page.setViewportSize({ width: 320, height: 780 });
    const beta = "VeryLongUnbrokenPlayerName".repeat(3);
    await page.route(/\/api\/player\?tag=/, route => {
      const tag = new URL(route.request().url()).searchParams.get("tag");
      return route.fulfill({
        json: tag === alphaTag ? makePlayer(alphaTag, "Alpha User", 50000) : makePlayer(betaTag, beta, 40000),
      });
    });

    for (const locale of locales) {
      await context.addCookies([{ name: "brawl-locale", value: locale, url: "http://localhost:3020" }]);
      const copy = getComparisonMessages(locale);
      await page.goto(localizedHref(locale, "/compare") + `?a=${alphaTag}&b=${betaTag}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const field = page.getByRole("textbox", { name: copy.first, exact: true });
      const label = page.locator("form label > span").filter({ hasText: copy.first });
      const name = page.getByRole("heading", { name: beta, exact: true });
      const tag = page.getByText("#" + betaTag, { exact: true });
      const stats = page.getByRole("region", { name: copy.stats, exact: true });
      await expect(name).toBeVisible();
      await expect(stats).toContainText("40");
      for (const element of [field, label, name, tag, stats.getByText("B", { exact: true })]) {
        expect(await element.evaluate(readContrast), `${locale} ${theme} ${await element.textContent()}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const width of locale === "ko" ? [320, 360, 390, 412, 1280] : [320]) {
        await page.setViewportSize({ width, height: 780 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (locale === "ko" && theme === "dark" && width === 390) {
          await page.screenshot({ path: test.info().outputPath("k19-compare-dark-390.png"), animations: "disabled" });
        }
      }
      await page.setViewportSize({ width: 320, height: 780 });
    }
  });
}

test("comparison exposes delayed progress, retains the partial result and accepts retry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  let betaRequests = 0;
  let releaseBeta!: () => void;
  const delayed = new Promise<void>(resolve => { releaseBeta = resolve; });
  await page.route(/\/api\/player\?tag=/, async route => {
    const tag = new URL(route.request().url()).searchParams.get("tag");
    if (tag === alphaTag) return route.fulfill({ json: makePlayer(alphaTag, "Alpha User", 50000) });
    if (++betaRequests === 1) {
      await delayed;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: makePlayer(betaTag, "Beta User", 40000) });
  });

  await page.goto("/compare");
  const first = page.getByRole("textbox", { name: "플레이어 A 태그" });
  const second = page.getByRole("textbox", { name: "플레이어 B 태그" });
  const submit = page.getByRole("button", { name: "비교하기", exact: true });
  await first.fill(alphaTag);
  await first.press("Tab");
  await expect(second).toBeFocused();
  await expect(second).toHaveCSS("outline-style", "solid");
  await second.fill(betaTag);
  await submit.click();
  await expect(page.getByRole("status").filter({ hasText: "비교 중…" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "비교 중…" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Alpha User" })).toBeVisible();
  await second.press("Enter");
  expect(betaRequests).toBe(1);
  releaseBeta();

  const error = page.getByRole("region", { name: "플레이어 B", exact: true }).getByRole("alert");
  await expect(error).toHaveText(/프로필을 불러오지 못했어요.*503/);
  expect(await error.evaluate(readContrast)).toBeGreaterThanOrEqual(4.5);
  await submit.click();
  await expect(page.getByRole("heading", { name: "Beta User" })).toBeVisible();
  expect(betaRequests).toBe(2);
});
