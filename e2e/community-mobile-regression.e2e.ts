import { expect, test, type Locator, type Page } from "@playwright/test";
import { accountDashboardMessages } from "../src/i18n/accountDashboardMessages";
import { getCommunityCatalogMessages } from "../src/i18n/communityCatalogMessages";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getCommunityMemberMessages } from "../src/i18n/communityMemberMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { getComponentMessages } from "../src/i18n/componentMessages";
import { localizedHref, locales, numberLocales, type Locale } from "../src/i18n/config";
import { getMessages } from "../src/i18n/messages";
import { themeKey } from "../src/utils/theme";
import { mockCommunityRegression, playerName, playerTag, postId, title } from "./fixtures/community-regression";

const widths = [360, 390, 1280] as const;
const themeModes = ["light", "dark"] as const;
const mapPath = "/maps/15001356";
const brawlerPath = "/brawlers/16000000";
const postPath = "/community/" + postId;

async function setTheme(page: Page, mode: (typeof themeModes)[number]) {
  const setting = { key: themeKey, mode };
  if (page.url() === "about:blank") {
    await page.addInitScript(({ key, mode }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, mode);
    }, setting);
  } else {
    await page.evaluate(({ key, mode }) => localStorage.setItem(key, mode), setting);
  }
}

async function navigate(page: Page, locale: Locale, path: string) {
  const href = localizedHref(locale, path);
  const response = await page.goto(href, { waitUntil: "domcontentloaded" });
  expect(response?.status(), href).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", numberLocales[locale]);
  await expect(page.locator("main").first()).toBeVisible();
}

async function fit(page: Page, label: string, sizes: readonly number[] = widths) {
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 850 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect.soft(overflow, label + " at " + width + "px").toBeLessThanOrEqual(1);
  }
}

for (const locale of locales) {
  test("K11 integrated mobile and theme matrix · " + locale, async ({ page, context, baseURL }) => {
    test.setTimeout(100_000);
    const view = await mockCommunityRegression(context, baseURL!, locale);
    const board = getCommunityMessages(locale);
    const catalog = getCommunityCatalogMessages(locale);
    const messages = getMessages(locale);
    const failures: string[] = [];
    page.on("pageerror", error => failures.push(error.message));

    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const mode of themeModes) {
      view.member = -1;
      await setTheme(page, mode);
      await navigate(page, locale, "/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
      const tag = page.getByRole("textbox", { name: messages.home.playerTag });
      await expect(tag).toBeVisible();
      await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
      await fit(page, locale + " " + mode + " home");
      await page.setViewportSize({ width: 360, height: 850 });
      await tag.fill(playerTag);
      await tag.press("Enter");
      await expect(page.getByRole("heading", { name: playerName, exact: true })).toBeVisible();
      await page.getByRole("button", { name: messages.home.tabs.matches, exact: true }).click();
      await expect(page.getByRole("region", { name: getComponentMessages(locale).battleLog.title, exact: true })).toBeVisible();
      await fit(page, locale + " " + mode + " search result");

      await navigate(page, locale, "/community");
      await expect(page.getByRole("link", { name: title, exact: true }).first()).toHaveAttribute("href", localizedHref(locale, postPath));
      await fit(page, locale + " " + mode + " board");
      await navigate(page, locale, "/community/new");
      const composition = page.getByRole("form");
      await expect(composition.getByRole("textbox", { name: board.titleLabel, exact: true })).toBeVisible();
      await expect(composition.getByRole("checkbox")).toBeVisible();
      await fit(page, locale + " " + mode + " compose");

      await navigate(page, locale, postPath);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(page.getByText("Synthetic guide content for the regression test.", { exact: true })).toBeVisible();
      await fit(page, locale + " " + mode + " post");

      for (const [path, tab] of [[mapPath, catalog.guide], [brawlerPath, catalog.setup]] as const) {
        await navigate(page, locale, path);
        const targetTab = page.getByRole("tab", { name: tab, exact: true });
        await targetTab.click();
        const panel = page.getByRole("tabpanel", { name: tab, exact: true });
        await expect(panel.getByRole("link", { name: title })).toHaveAttribute("href", localizedHref(locale, postPath));
        await expect(panel.getByText(catalog.previous, { exact: true })).toBeVisible();
        await fit(page, locale + " " + mode + " " + path);
      }

      view.member = 0;
      await navigate(page, locale, "/account");
      const player = page.getByRole("article", { name: accountDashboardMessages[locale].myPlayer, exact: true });
      await expect(player.getByText(playerName, { exact: true })).toBeVisible();
      await fit(page, locale + " " + mode + " account");
      await navigate(page, locale, "/contact");
      await expect(page.locator("main h1")).toBeVisible();
      await fit(page, locale + " " + mode + " contact");
    }
    expect(failures).toEqual([]);
  });
}

async function contrast(element: Locator) {
  return element.evaluate(node => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    function pixels(color: string) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data;
    }
    function luminance(color: Uint8ClampedArray) {
      return [0, 1, 2].map(channel => color[channel] / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    }
    const foreground = luminance(pixels(getComputedStyle(node).color));
    for (let parent: Element | null = node; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const background = pixels(style.backgroundColor);
      if (style.backgroundImage !== "none" || (background[3] > 0 && background[3] < 255)) return null;
      if (background[3] === 255) {
        const light = luminance(background);
        return (Math.max(foreground, light) + 0.05) / (Math.min(foreground, light) + 0.05);
      }
    }
    return null;
  });
}

test("K11 light and dark reading contrast on the integrated screens", async ({ page, context, baseURL }) => {
  test.setTimeout(55_000);
  const locale = "de";
  const view = await mockCommunityRegression(context, baseURL!, locale);
  const board = getCommunityMessages(locale);
  const catalog = getCommunityCatalogMessages(locale);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.emulateMedia({ reducedMotion: "reduce" });

  async function check(locator: Locator, contextLabel: string) {
    await expect(locator).toBeVisible();
    const measured = await contrast(locator);
    expect.soft(measured, contextLabel + " uses a measurable solid surface").not.toBeNull();
    if (measured !== null) expect.soft(measured, contextLabel).toBeGreaterThanOrEqual(4.5);
  }

  for (const mode of themeModes) {
    view.member = -1;
    await setTheme(page, mode);
    await navigate(page, locale, "/community");
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await check(page.locator("main").getByRole("link", { name: title, exact: true }), mode + " board heading");

    await navigate(page, locale, "/community/new");
    const form = page.getByRole("form");
    const field = form.getByRole("textbox", { name: board.titleLabel, exact: true });
    await check(field.locator(".."), mode + " post form label");
    await navigate(page, locale, postPath);
    await check(page.getByText("Synthetic guide content for the regression test.", { exact: true }), mode + " post body");

    for (const [path, tab] of [[mapPath, catalog.guide], [brawlerPath, catalog.setup]] as const) {
      await navigate(page, locale, path);
      await page.getByRole("tab", { name: tab, exact: true }).click();
      await check(page.getByRole("tabpanel", { name: tab }).getByRole("link", { name: title }), mode + " " + path);
    }

    view.member = 0;
    await navigate(page, locale, "/account");
    await check(page.getByRole("article", { name: accountDashboardMessages[locale].myPlayer, exact: true })
      .getByText(playerName, { exact: true }), mode + " account player");
    await navigate(page, locale, "/contact");
    await check(page.locator("main h1"), mode + " contact heading");
  }
});

test("K11 isolated loading, 503 retry, empty results and photo 404 restore focus", async ({ page, context, baseURL }) => {
  const view = await mockCommunityRegression(context, baseURL!, "en");
  view.list = "error";
  view.photo = true;
  await page.setViewportSize({ width: 360, height: 850 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  let release: () => void = () => undefined;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/community/posts?*", async route => { await delayed; await route.fulfill({ status: 503, json: { error: "COMMUNITY_UNAVAILABLE" } }); }, { times: 1 });
  await navigate(page, "en", "/community");
  const board = getCommunityMessages("en");
  const copy = getCommunityListingMessages("en");
  await expect(page.getByRole("status").filter({ hasText: board.loading })).toBeVisible();
  release();
  await expect(page.locator("main").getByRole("alert")).toHaveText(board.unavailable);
  view.list = "empty";
  await page.getByRole("button", { name: copy.retry, exact: true }).click();
  await expect(page.getByText(board.empty, { exact: true })).toBeVisible();
  view.list = "ready";
  await page.reload({ waitUntil: "domcontentloaded" });
  const image = page.getByRole("button", { name: copy.imageUnavailable + " · " + copy.retry + " · " + title });
  await image.scrollIntoViewIfNeeded();
  await image.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: copy.zoom });
  await expect(dialog.getByRole("status")).toHaveText(copy.imageUnavailable);
  await expect(dialog.getByRole("button", { name: copy.close })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(image).toBeFocused();
  const search = page.locator("main").getByRole("searchbox");
  await search.focus();
  const outline = await search.evaluate(node => getComputedStyle(node).outlineStyle);
  expect(outline).not.toBe("none");
  const ratio = await contrast(search);
  expect(ratio).not.toBeNull();
  expect(ratio!).toBeGreaterThanOrEqual(4.5);
});

test("K11 account exchange discards the previous community profile draft", async ({ page, context, baseURL }) => {
  const view = await mockCommunityRegression(context, baseURL!, "en");
  view.member = 0;
  await page.setViewportSize({ width: 390, height: 850 });
  await navigate(page, "en", "/community");
  const copy = getCommunityMemberMessages("en");
  const edit = page.getByRole("button", { name: copy.edit, exact: true });
  await edit.click();
  const profile = page.getByRole("region", { name: copy.edit });
  const bio = profile.getByRole("textbox", { name: copy.bio });
  await expect(bio).toHaveValue("Private draft 0");
  await bio.fill("Unsaved private input");
  view.member = 1;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(profile).toHaveCount(0);
  await edit.click();
  await expect(bio).toHaveValue("Private draft 1");
  await expect(profile.getByRole("textbox", { name: getCommunityGuestMessages("en").alias })).toHaveValue("Fixture member 1");
});

test("K11 a hidden mock post is absent from board, detail, map and brawler", async ({ page, context, baseURL }) => {
  const view = await mockCommunityRegression(context, baseURL!, "ko");
  await page.setViewportSize({ width: 390, height: 850 });
  await navigate(page, "ko", "/community");
  await expect(page.getByRole("link", { name: title, exact: true }).first()).toBeVisible();
  view.hidden = true;
  const catalog = getCommunityCatalogMessages("ko");
  for (const path of ["/community", postPath, mapPath, brawlerPath]) {
    await navigate(page, "ko", path);
    if (path === mapPath) await page.getByRole("tab", { name: catalog.guide }).click();
    if (path === mapPath || path === brawlerPath) await expect(page.getByText(catalog.empty)).toBeVisible();
    if (path === "/community") await expect(page.getByText(getCommunityMessages("ko").empty, { exact: true })).toBeVisible();
    if (path === postPath) await expect(page.locator("main").getByRole("alert")).toHaveText(getCommunityMessages("ko").unavailable);
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  }
});

test("K11 admin statistics and 200 percent root text resize stay in view", async ({ page, context, baseURL }) => {
  await mockCommunityRegression(context, baseURL!, "ko");
  for (const mode of themeModes) {
    await setTheme(page, mode);
    const response = await page.goto("/admin/usage", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    const metric = page.getByRole("region", { name: "오늘 자동화 요청과 참여 세션" });
    await expect(metric.getByText("17건", { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await fit(page, "admin " + mode);
  }
  await navigate(page, "ko", "/community");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(page.getByRole("link", { name: title, exact: true }).first()).toBeVisible();
  await fit(page, "community text resize", [320, 390]);
});
