import { expect, test, type Locator, type Page } from "@playwright/test";
import { accountDashboardMessages } from "../src/i18n/accountDashboardMessages";
import { getBrawlerBrowserMessages } from "../src/i18n/brawlerBrowserMessages";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getMessages } from "../src/i18n/messages";
import { getComparisonMessages } from "../src/i18n/playerComparisonMessages";
import { themeKey } from "../src/utils/theme";
import { adminUsageResponse, examples } from "./fixtures/admin-search-panel-data";
import { mockCommunityRegression, playerName, playerTag, postId, title } from "./fixtures/community-regression";

test.use({ hasTouch: true });
test.describe.configure({ mode: "parallel" });

const screens = [[320, 568], [360, 780], [390, 844], [412, 915], [1280, 900]] as const;
const home = getMessages("ko").home;
const compare = getComparisonMessages("ko");
const account = accountDashboardMessages.ko;
const listing = getCommunityListingMessages("ko");

async function fit(page: Page, width: number) {
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), page.url()).toBeLessThanOrEqual(width + 1);
}

async function touchTarget(control: Locator, label: string) {
  await expect(control, label).toBeVisible();
  expect.soft(Math.round((await control.boundingBox())!.height), label).toBeGreaterThanOrEqual(44);
}

for (const [width, height] of screens) {
  test("K21 Korean touch flows at " + width + "px", async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(80_000);
    const state = await mockCommunityRegression(context, baseURL!, "ko");
    state.member = 0;
    await page.setViewportSize({ width, height });
    const theme = width === 320 || width === 412 ? "dark" : "light";
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: themeKey, value: theme });
    await context.route("**/api/meta", route => route.fulfill({ json: [{
      mode: "gemGrab", map: "Hard Rock Mine",
      brawlers: [{ id: 16000000, name: "SHELLY", plays: 25, wins: 15, draws: 0, winRate: 60, score: 50, confidence: "HIGH", confidenceScore: 80 }],
    }] }));
    await context.route("**/api/admin/usage", route => route.fulfill({ json: adminUsageResponse(examples.example) }));

    await test.step("search, open battle log, compare players", async () => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const search = page.getByRole("textbox", { name: home.playerTag, exact: true });
      const submit = page.locator("form").filter({ has: search }).getByRole("button", { name: home.search, exact: true });
      await touchTarget(search, "home tag field");
      await touchTarget(submit, "home search");
      await search.fill(playerTag);
      await submit.tap();
      await expect(page.getByRole("heading", { name: playerName, exact: true })).toBeVisible();
      await page.getByRole("button", { name: home.tabs.matches, exact: true }).tap();
      await expect(page.getByRole("button").filter({ hasText: "+8 트로피" }).first()).toBeVisible();
      await fit(page, width);

      await page.goto("/compare");
      await page.getByRole("textbox", { name: compare.first, exact: true }).fill(playerTag);
      await page.getByRole("textbox", { name: compare.second, exact: true }).fill("QQQQ999");
      const compareButton = page.getByRole("button", { name: compare.action, exact: true });
      await touchTarget(compareButton, "comparison submit");
      await compareButton.tap();
      await expect(page.getByRole("region", { name: compare.stats, exact: true })).toBeVisible();
      await fit(page, width);
    });

    await test.step("filter recommendation and use catalog FAQ", async () => {
      await page.goto("/meta?map=Hard+Rock+Mine&gameMode=gemGrab");
      const minimum = page.getByRole("combobox", { name: getMessages("ko").meta.minimumSample, exact: true });
      await touchTarget(minimum, "recommendation filter");
      await minimum.selectOption("50");
      await expect(page.getByText(getMessages("ko").meta.noCandidates, { exact: true })).toBeVisible();
      await minimum.selectOption("5");
      await expect(page.locator("main article").first()).toBeVisible();
      await fit(page, width);

      await page.goto("/brawlers");
      const field = page.getByRole("searchbox", { name: getBrawlerBrowserMessages("ko").searchAria, exact: true });
      await touchTarget(field, "catalog search");
      const faq = page.locator("#brawler-guide-title").locator("..").locator("summary").first();
      await touchTarget(faq, "catalog question");
      await faq.tap();
      await expect(faq.locator("..")).toHaveAttribute("open", "");
      await faq.press("Enter");
      await expect(faq.locator("..")).not.toHaveAttribute("open");
      await fit(page, width);
    });

    await test.step("return to community filter, switch account and admin periods", async () => {
      await page.goto("/community");
      const guide = page.getByRole("button", { name: listing.guide, exact: true });
      await guide.tap();
      const post = page.getByRole("link", { name: title, exact: true }).first();
      await post.tap();
      await expect(page).toHaveURL(new RegExp("/community/" + postId + "$"));
      await page.goBack();
      await expect(guide).toHaveAttribute("aria-pressed", "true");
      await fit(page, width);

      await page.goto("/account");
      const period = page.getByRole("group", { name: account.rankings }).getByRole("button", { name: account.week, exact: true });
      await touchTarget(period, "account period");
      await period.tap();
      await expect(period).toHaveAttribute("aria-pressed", "true");
      await fit(page, width);
      if (width === 320) {
        await period.scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath("account-period-320.png") });
      }

      await page.goto("/admin/usage");
      const adminPeriod = page.getByRole("region", { name: "플레이어 검색 요약" }).getByRole("button", { name: "최근 7일", exact: true });
      await touchTarget(adminPeriod, "admin period");
      await adminPeriod.tap();
      await expect(page.getByRole("region", { name: "태그별 검색 횟수 순위" })).toContainText("91");
      await fit(page, width);
    });
  });
}

test("K21 Chromium reserves injected safe-area space in navigation and keyboard actions", async ({ page, context, baseURL, browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "The injected safe area uses Chromium DevTools.");
  await mockCommunityRegression(context, baseURL!, "ko");
  await page.setViewportSize({ width: 320, height: 568 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 12, right: 12, bottom: 34 } });

  await page.goto("/");
  const nav = page.getByRole("navigation", { name: home.mobileNav, exact: true });
  await expect(nav).toHaveCSS("padding-bottom", "34px");
  await expect(nav).toHaveCSS("padding-left", "12px");
  await expect(nav).toHaveCSS("padding-right", "12px");
  for (const link of await nav.getByRole("link").all()) await touchTarget(link, "bottom navigation");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect.poll(() => nav.evaluate(node => {
    const slot = node.parentElement!.getBoundingClientRect();
    return slot.height >= node.getBoundingClientRect().height;
  })).toBe(true);
  await fit(page, 320);
  await page.screenshot({ path: testInfo.outputPath("safe-area-320.png") });

  await page.goto("/compare");
  const field = page.getByRole("textbox", { name: compare.second, exact: true });
  await field.focus();
  await page.setViewportSize({ width: 320, height: 318 });
  const action = page.getByRole("button", { name: compare.action, exact: true });
  await expect(page.locator('[data-keyboard="open"]')).toBeVisible();
  await expect(action).toBeInViewport({ ratio: 1 });
  const actionBar = action.locator("..");
  await expect(actionBar).toHaveCSS("padding-bottom", "34px");
  await expect(field).toBeFocused();
  await expect.poll(async () => {
    const [inputBox, barBox] = await Promise.all([field.boundingBox(), actionBar.boundingBox()]);
    return !!inputBox && !!barBox && inputBox.y >= 0 && inputBox.y + inputBox.height <= barBox.y;
  }, { message: "the focused input remains above the pinned action bar" }).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("keyboard-320.png") });
});
